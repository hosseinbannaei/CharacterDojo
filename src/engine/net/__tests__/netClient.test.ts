import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNetClient, type WebSocketLike } from '../netClient';
import { PROTOCOL_VERSION } from '../protocol';

class MockWebSocket implements WebSocketLike {
  readyState = 0; // CONNECTING
  sent: Record<string, unknown>[] = [];
  closed = false;
  closeCalls = 0;
  private listeners = new Map<string, Set<(event: unknown) => void>>();

  constructor(public readonly url: string) {}

  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }

  close(): void {
    this.closed = true;
    this.closeCalls += 1;
    this.readyState = 3; // CLOSED
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }

  totalListenerCount(): number {
    let total = 0;
    for (const set of this.listeners.values()) {
      total += set.size;
    }
    return total;
  }

  emitOpen(): void {
    this.readyState = 1; // OPEN
    this.emit('open', {});
  }

  emitServer(msg: Record<string, unknown>): void {
    this.emit('message', { data: JSON.stringify(msg) });
  }

  emitClose(): void {
    this.readyState = 3;
    this.emit('close', {});
  }

  private emit(type: string, event: unknown): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const listener of [...set]) {
      listener(event);
    }
  }
}

function makeOptions(sockets: MockWebSocket[]) {
  return {
    url: 'ws://localhost:8080',
    handshake: {
      protocolVersion: PROTOCOL_VERSION,
      generatorVersion: '1.0.0',
    },
    playerId: 'p1',
    displayName: 'Hero',
    interpolationDelayMs: 100,
    wsFactory: (url: string) => {
      const ws = new MockWebSocket(url);
      sockets.push(ws);
      return ws;
    },
  };
}

describe('createNetClient', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('completes handshake welcome and tracks RTT via ping/pong', () => {
    const sockets: MockWebSocket[] = [];
    const client = createNetClient(makeOptions(sockets));

    client.connect();
    const ws = sockets[0]!;
    ws.emitOpen();

    expect(ws.sent[0]).toMatchObject({
      type: 'handshake',
      payload: {
        protocolVersion: PROTOCOL_VERSION,
        generatorVersion: '1.0.0',
        playerId: 'p1',
        displayName: 'Hero',
      },
    });

    ws.emitServer({
      type: 'welcome',
      seq: 1,
      playerId: 'p1',
      protocolVersion: PROTOCOL_VERSION,
      generatorVersion: '1.0.0',
      reconnectToken: 'tok-abc',
      reconnectGraceMs: 30_000,
      serverTime: 1000,
    });

    expect(client.getState().status).toBe('connected');
    expect(client.getState().reconnectToken).toBe('tok-abc');

    const sentAt = Date.now();
    client.ping();
    vi.advanceTimersByTime(42);
    ws.emitServer({
      type: 'pong',
      seq: 2,
      clientTime: sentAt,
      serverTime: sentAt + 21,
    });

    expect(client.getMetrics().rttMs).toBe(42);
  });

  it('handles incompatible handshake and closes without reconnecting', () => {
    const sockets: MockWebSocket[] = [];
    const client = createNetClient(makeOptions(sockets));

    client.connect();
    const ws = sockets[0]!;
    ws.emitOpen();

    ws.emitServer({
      type: 'incompatible',
      seq: 1,
      code: 'PROTOCOL_VERSION_MISMATCH',
      reason: 'Update required',
      expectedProtocolVersion: 2,
      expectedGeneratorVersion: '2.0.0',
    });

    expect(client.getState().status).toBe('incompatible');
    expect(client.getState().incompatible?.code).toBe('PROTOCOL_VERSION_MISMATCH');
    expect(ws.closed).toBe(true);

    vi.advanceTimersByTime(1000);
    expect(sockets.length).toBe(1);
  });

  it('predicts local movement and reconciles residual error against lastAckedSeq', () => {
    const sockets: MockWebSocket[] = [];
    const client = createNetClient(makeOptions(sockets));

    client.connect();
    const ws = sockets[0]!;
    ws.emitOpen();
    ws.emitServer({
      type: 'welcome',
      seq: 1,
      playerId: 'p1',
      protocolVersion: PROTOCOL_VERSION,
      generatorVersion: '1.0.0',
      reconnectToken: 'tok-1',
      reconnectGraceMs: 30_000,
      serverTime: 1000,
    });

    client.sendInput(1, 0, false, false, 0.5);
    client.sendInput(1, 0, false, false, 0.5);

    expect(client.getState().pendingInputCount).toBe(2);
    const predictedBefore = client.getState().localPosition.x;
    expect(predictedBefore).toBeGreaterThan(0);

    // Server acks input 1 with a different authoritative x=1.0 (residual error > 0).
    ws.emitServer({
      type: 'snapshot',
      seq: 2,
      snapshot: {
        roomId: 'room-1',
        mode: 'coop',
        zoneId: 'hub',
        maxPlayers: 4,
        seq: 10,
        serverTime: 1100,
        ackInputSeq: { p1: 1 },
        players: [
          {
            playerId: 'p1',
            displayName: 'Hero',
            zoneId: 'hub',
            position: { x: 1.0, y: 0, z: 0 },
            yaw: 0.5,
            ready: true,
            connected: true,
            lastInputSeq: 1,
          },
        ],
      },
    });

    const state = client.getState();
    expect(state.lastAckedSeq).toBe(1);
    expect(state.pendingInputCount).toBe(1);
    expect(client.getMetrics().lastReconciliationError).toBeGreaterThan(0);
    // Reconciled position = authoritative 1.0 + 1 replayed step (5 * 1/60).
    expect(state.localPosition.x).toBeCloseTo(1.0 + 5 / 60, 5);
  });

  it('interpolates remote players at nowMs - interpolationDelayMs', () => {
    const sockets: MockWebSocket[] = [];
    const client = createNetClient(makeOptions(sockets));

    client.connect();
    const ws = sockets[0]!;
    ws.emitOpen();
    ws.emitServer({
      type: 'welcome',
      seq: 1,
      playerId: 'p1',
      protocolVersion: PROTOCOL_VERSION,
      generatorVersion: '1.0.0',
      reconnectToken: 'tok-1',
      reconnectGraceMs: 30_000,
      serverTime: 1000,
    });

    ws.emitServer({
      type: 'snapshot',
      seq: 2,
      snapshot: {
        roomId: 'room-1',
        mode: 'coop',
        zoneId: 'hub',
        maxPlayers: 4,
        seq: 1,
        serverTime: 1000,
        players: [
          {
            playerId: 'p2',
            displayName: 'Ally',
            zoneId: 'hub',
            position: { x: 0, y: 0, z: 0 },
            yaw: 0,
            ready: true,
            connected: true,
            lastInputSeq: 0,
          },
        ],
      },
    });

    ws.emitServer({
      type: 'snapshot',
      seq: 3,
      snapshot: {
        roomId: 'room-1',
        mode: 'coop',
        zoneId: 'hub',
        maxPlayers: 4,
        seq: 2,
        serverTime: 1200,
        players: [
          {
            playerId: 'p2',
            displayName: 'Ally',
            zoneId: 'hub',
            position: { x: 10, y: 0, z: 4 },
            yaw: 1,
            ready: true,
            connected: true,
            lastInputSeq: 0,
          },
        ],
      },
    });

    // interpolationDelayMs is 100, so nowMs=1200 renders at 1100 (midpoint).
    const interpolated = client.getInterpolatedPlayers(1200);
    expect(interpolated).toHaveLength(1);
    expect(interpolated[0]!.playerId).toBe('p2');
    expect(interpolated[0]!.position.x).toBeCloseTo(5, 5);
    expect(interpolated[0]!.position.z).toBeCloseTo(2, 5);
    expect(interpolated[0]!.yaw).toBeCloseTo(0.5, 5);
  });

  it('automatically reconnects within grace window using reconnectToken', () => {
    const sockets: MockWebSocket[] = [];
    const client = createNetClient(makeOptions(sockets));

    client.connect();
    const ws1 = sockets[0]!;
    ws1.emitOpen();
    ws1.emitServer({
      type: 'welcome',
      seq: 1,
      playerId: 'p1',
      protocolVersion: PROTOCOL_VERSION,
      generatorVersion: '1.0.0',
      reconnectToken: 'tok-grace',
      reconnectGraceMs: 30_000,
      serverTime: 1000,
    });
    ws1.emitServer({
      type: 'room_state',
      seq: 2,
      roomId: 'room-42',
      mode: 'coop',
      zoneId: 'hub',
      maxPlayers: 4,
      players: [],
    });

    // Unexpected drop.
    ws1.emitClose();
    expect(client.getState().status).toBe('reconnecting');
    expect(client.getMetrics().reconnectAttempts).toBe(1);

    vi.advanceTimersByTime(250);
    expect(sockets).toHaveLength(2);

    const ws2 = sockets[1]!;
    ws2.emitOpen();
    expect(ws2.sent[0]).toMatchObject({
      type: 'reconnect',
      roomId: 'room-42',
      playerId: 'p1',
      reconnectToken: 'tok-grace',
      lastAckSeq: 0,
    });
  });

  it('cleans up listeners, timers, and socket on disconnect', () => {
    const sockets: MockWebSocket[] = [];
    const client = createNetClient(makeOptions(sockets));

    client.connect();
    const ws = sockets[0]!;
    expect(ws.totalListenerCount()).toBe(4);
    ws.emitOpen();

    ws.emitServer({
      type: 'welcome',
      seq: 1,
      playerId: 'p1',
      protocolVersion: PROTOCOL_VERSION,
      generatorVersion: '1.0.0',
      reconnectToken: 'tok-clean',
      reconnectGraceMs: 30_000,
      serverTime: 1000,
    });
    ws.emitServer({
      type: 'room_state',
      seq: 2,
      roomId: 'room-99',
      mode: 'hub',
      zoneId: 'hub',
      maxPlayers: 16,
      players: [],
    });

    // Trigger pending reconnect timer, then disconnect before it fires.
    ws.emitClose();
    expect(ws.totalListenerCount()).toBe(0);
    expect(client.getState().status).toBe('reconnecting');

    client.disconnect();
    expect(client.getState().status).toBe('disconnected');

    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(1);
  });
});
