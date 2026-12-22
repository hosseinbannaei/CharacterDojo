import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, type ServerMessage } from '../../src/engine/net/protocol';
import { startRoomServer, type RunningRoomServer } from '../roomServer';

interface TestClient {
  ws: WebSocket;
  messages: ServerMessage[];
  send(msg: Record<string, unknown>): void;
  waitFor<T extends ServerMessage['type']>(
    type: T,
    predicate?: (msg: Extract<ServerMessage, { type: T }>) => boolean,
    timeoutMs?: number,
  ): Promise<Extract<ServerMessage, { type: T }>>;
  close(): Promise<void>;
}

function connectClient(wsUrl: string): Promise<TestClient> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const messages: ServerMessage[] = [];
    const waiters: Array<{
      check: (msg: ServerMessage) => boolean;
      resolve: (msg: ServerMessage) => void;
    }> = [];

    ws.addEventListener('message', (event) => {
      const parsed = JSON.parse(String(event.data)) as ServerMessage;
      messages.push(parsed);
      for (let i = waiters.length - 1; i >= 0; i--) {
        const waiter = waiters[i]!;
        if (waiter.check(parsed)) {
          waiters.splice(i, 1);
          waiter.resolve(parsed);
        }
      }
    });

    ws.addEventListener('open', () => {
      resolve({
        ws,
        messages,
        send(msg) {
          ws.send(JSON.stringify(msg));
        },
        waitFor(type, predicate, timeoutMs = 4000) {
          const check = (msg: ServerMessage) =>
            msg.type === type &&
            (!predicate || predicate(msg as Extract<ServerMessage, { type: typeof type }>));
          const existing = messages.find(check);
          if (existing) {
            return Promise.resolve(existing as Extract<ServerMessage, { type: typeof type }>);
          }
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              rej(new Error(`Timed out waiting for message type "${type}"`));
            }, timeoutMs);
            waiters.push({
              check,
              resolve: (msg) => {
                clearTimeout(timer);
                res(msg as Extract<ServerMessage, { type: typeof type }>);
              },
            });
          });
        },
        close() {
          return new Promise((res) => {
            if (ws.readyState === WebSocket.CLOSED) {
              res();
              return;
            }
            ws.addEventListener('close', () => res(), { once: true });
            ws.close();
          });
        },
      });
    });

    ws.addEventListener('error', () => {
      reject(new Error(`WebSocket failed to connect to ${wsUrl}`));
    });
  });
}

async function handshake(
  client: TestClient,
  playerId: string,
  generatorVersion = 'character-dojo-v1',
  protocolVersion: number = PROTOCOL_VERSION,
) {
  client.send({
    type: 'handshake',
    seq: 1,
    payload: {
      protocolVersion,
      generatorVersion,
      playerId,
      displayName: playerId,
    },
  });
  return client;
}

describe('roomServer', () => {
  const servers: RunningRoomServer[] = [];
  const tempDirs: string[] = [];

  function makeTempDb(name: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `dojo-room-${name}-`));
    tempDirs.push(dir);
    return path.join(dir, 'world.sqlite');
  }

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) await s.close();
    }
    while (tempDirs.length > 0) {
      const d = tempDirs.pop();
      if (d) fs.rmSync(d, { recursive: true, force: true });
    }
  });

  it('rejects incompatible handshake versions', async () => {
    const server = await startRoomServer({
      dbPath: makeTempDb('compat'),
      buildPin: 'build-1',
    });
    servers.push(server);

    const client = await connectClient(server.wsUrl);
    await handshake(client, 'bad-client', 'wrong-gen', PROTOCOL_VERSION + 1);
    const incompat = await client.waitFor('incompatible');
    expect(incompat.code).toBe('PROTOCOL_VERSION_MISMATCH');
    await client.close();
  });

  it('supports 4-client co-op with reconnect and once-only SQLite reward', async () => {
    const server = await startRoomServer({
      dbPath: makeTempDb('coop'),
      buildPin: 'build-coop',
      tickHz: 20,
    });
    servers.push(server);

    const clients: TestClient[] = [];
    const tokens: string[] = [];
    for (let i = 0; i < 4; i++) {
      const c = await connectClient(server.wsUrl);
      await handshake(c, `coop-${i}`);
      const welcome = await c.waitFor('welcome');
      tokens.push(welcome.reconnectToken);
      clients.push(c);
    }

    clients[0]!.send({ type: 'create_room', seq: 2, mode: 'coop', zoneId: 'arena' });
    const created = await clients[0]!.waitFor('room_state');
    const roomId = created.roomId;

    for (let i = 1; i < 4; i++) {
      clients[i]!.send({ type: 'join_room', seq: 2, roomId });
      await clients[i]!.waitFor('room_state', (m) => m.players.length >= i + 1);
    }

    // Reconnect player 1 before claiming reward
    await clients[1]!.close();
    const reconnected = await connectClient(server.wsUrl);
    reconnected.send({
      type: 'reconnect',
      seq: 3,
      roomId,
      playerId: 'coop-1',
      reconnectToken: tokens[1]!,
    });
    await reconnected.waitFor('welcome');
    clients[1] = reconnected;

    // Claim reward twice -> first granted, second duplicate
    clients[1]!.send({
      type: 'action',
      seq: 4,
      actionId: 'claim_reward',
      payload: { resultId: 'coop-win-test', itemId: 'trophy', count: 1 },
    });
    const firstAck = await clients[1]!.waitFor('reward_ack', (m) => m.granted === true);
    expect(firstAck.duplicate).toBe(false);

    clients[1]!.send({
      type: 'action',
      seq: 5,
      actionId: 'claim_reward',
      payload: { resultId: 'coop-win-test', itemId: 'trophy', count: 1 },
    });
    const secondAck = await clients[1]!.waitFor('reward_ack', (m) => m.duplicate === true);
    expect(secondAck.granted).toBe(false);

    const claimed = server.store.getClaimedRewards('coop-1');
    expect(claimed).toHaveLength(1);

    for (const c of clients) await c.close();
  });

  it('handles 16-client persistent hub with p95 tick < 25ms', async () => {
    const server = await startRoomServer({
      dbPath: makeTempDb('hub'),
      buildPin: 'build-hub',
      tickHz: 20,
      hubCap: 16,
    });
    servers.push(server);

    const clients: TestClient[] = [];
    for (let i = 0; i < 16; i++) {
      const c = await connectClient(server.wsUrl);
      await handshake(c, `hub-${i}`);
      await c.waitFor('welcome');
      clients.push(c);
    }

    clients[0]!.send({ type: 'create_room', seq: 2, mode: 'hub', zoneId: 'hub' });
    const created = await clients[0]!.waitFor('room_state');
    const roomId = created.roomId;

    for (let i = 1; i < 16; i++) {
      clients[i]!.send({ type: 'join_room', seq: 2, roomId });
    }

    await clients[15]!.waitFor('room_state', (m) => m.players.length === 16);
    // Let a few ticks execute
    await new Promise((r) => setTimeout(r, 250));

    const metrics = server.getMetrics();
    expect(metrics.playersOnline).toBe(16);
    expect(metrics.tickP95Ms).toBeLessThan(25);

    for (const c of clients) await c.close();
  });

  it('recovers from unavailable zone travel', async () => {
    const server = await startRoomServer({
      dbPath: makeTempDb('travel'),
      buildPin: 'build-travel',
      availableZones: ['hub'],
    });
    servers.push(server);

    const client = await connectClient(server.wsUrl);
    await handshake(client, 'traveler');
    await client.waitFor('welcome');

    client.send({ type: 'zone_travel', seq: 2, targetZoneId: 'offline-zone' });
    const failed = await client.waitFor('travel_failed');
    expect(failed.code).toBe('ZONE_UNAVAILABLE');
    await client.close();
  });

  it('isolates separate co-op room instances', async () => {
    const server = await startRoomServer({
      dbPath: makeTempDb('isolation'),
      buildPin: 'build-iso',
    });
    servers.push(server);

    const a = await connectClient(server.wsUrl);
    const b = await connectClient(server.wsUrl);
    await handshake(a, 'alice');
    await handshake(b, 'bob');
    await a.waitFor('welcome');
    await b.waitFor('welcome');

    a.send({ type: 'create_room', seq: 2, mode: 'coop', zoneId: 'arena' });
    b.send({ type: 'create_room', seq: 2, mode: 'coop', zoneId: 'arena' });
    const roomA = await a.waitFor('room_state');
    const roomB = await b.waitFor('room_state');

    expect(roomA.roomId).not.toBe(roomB.roomId);
    expect(roomA.players).toHaveLength(1);
    expect(roomB.players).toHaveLength(1);

    await a.close();
    await b.close();
  });

  it('persists world deltas across server restart', async () => {
    const dbPath = makeTempDb('restart');
    const server1 = await startRoomServer({
      dbPath,
      buildPin: 'build-restart-1',
    });

    const c1 = await connectClient(server1.wsUrl);
    await handshake(c1, 'builder-1');
    await c1.waitFor('welcome');
    c1.send({ type: 'create_room', seq: 2, mode: 'hub', zoneId: 'hub' });
    await c1.waitFor('room_state');
    c1.send({
      type: 'action',
      seq: 3,
      actionId: 'world_delta',
      targetId: 'gate-1',
      payload: { open: true },
    });
    await c1.waitFor('delta', (m) => m.records.some((r) => r.id === 'gate-1'));
    await c1.close();
    await server1.close();

    const server2 = await startRoomServer({
      dbPath,
      buildPin: 'build-restart-2',
    });
    servers.push(server2);

    const c2 = await connectClient(server2.wsUrl);
    await handshake(c2, 'builder-2');
    await c2.waitFor('welcome');
    c2.send({ type: 'create_room', seq: 2, mode: 'hub', zoneId: 'hub' });
    const replay = await c2.waitFor('delta', (m) => m.records.some((r) => r.id === 'gate-1'));
    expect(replay.records.find((r) => r.id === 'gate-1')?.payload).toEqual({ open: true });
    await c2.close();
  });
});
