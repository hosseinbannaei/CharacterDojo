import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  COOP_MAX_PLAYERS,
  DEFAULT_RECONNECT_GRACE_MS,
  HUB_MAX_PLAYERS,
  PROTOCOL_VERSION,
  checkCompatibility,
  computeInterestSet,
  validateClientMessage,
  type PlayerNetState,
  type RoomMode,
  type ServerMessage,
  type WorldDeltaRecord as NetWorldDeltaRecord,
} from '../src/engine/net/protocol';
import { createCombatSim, stepCombatSim, type CombatSimState } from '../src/engine/sim/combatSim';
import { createDurableStore, type DurableStore } from './durableStore';
import { attachWsServer, type WsSocket } from './wsCodec';

export interface RoomServerOptions {
  port?: number;
  host?: string;
  dbPath: string;
  buildPin: string;
  generatorVersion?: string;
  tickHz?: number;
  hubCap?: number;
  coopCap?: number;
  reconnectGraceMs?: number;
  staticDir?: string;
  availableZones?: string[];
  interestRadius?: number;
}

export interface RoomServerMetrics {
  uptimeMs: number;
  tickHz: number;
  tickCount: number;
  tickAvgMs: number;
  tickP95Ms: number;
  tickMaxMs: number;
  connections: number;
  rooms: number;
  messagesIn: number;
  messagesOut: number;
  playersOnline: number;
}

export interface RunningRoomServer {
  url: string;
  wsUrl: string;
  port: number;
  store: DurableStore;
  getMetrics(): RoomServerMetrics;
  close(): Promise<void>;
}

interface PlayerSession {
  playerId: string;
  displayName: string;
  reconnectToken: string;
  roomId: string | null;
  ws: WsSocket | null;
  disconnectedAt: number | null;
  lastInputTimeMs: number;
  inputCountWindow: number;
  inputWindowStartMs: number;
  pendingMoveX: number;
  pendingMoveZ: number;
  pendingYaw: number;
  pendingAttack: boolean;
  seqOut: number;
  state: PlayerNetState;
}

interface RoomInstance {
  roomId: string;
  inviteCode: string;
  mode: RoomMode;
  zoneId: string;
  maxPlayers: typeof COOP_MAX_PLAYERS | typeof HUB_MAX_PLAYERS;
  players: Map<string, PlayerSession>;
  seq: number;
  combat: CombatSimState | null;
  deltaRevision: number;
  deltas: NetWorldDeltaRecord[];
}

const DEFAULT_GENERATOR_VERSION = 'character-dojo-v1';
const DEFAULT_WORLD_ID = 'default';
const DEFAULT_INTEREST_RADIUS = 24;
const MAX_INPUTS_PER_SEC = 60;
const PLAYER_MOVE_SPEED = 5.0;
const TICK_SAMPLES_MAX = 256;

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function computeP95(samples: number[]): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return sorted[idx] ?? 0;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function makeInviteCode(): string {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

export async function startRoomServer(options: RoomServerOptions): Promise<RunningRoomServer> {
  const host = options.host ?? '127.0.0.1';
  const requestedPort = options.port ?? 0;
  const generatorVersion = options.generatorVersion ?? DEFAULT_GENERATOR_VERSION;
  const tickHz = options.tickHz ?? 20;
  const hubCap = Math.min(HUB_MAX_PLAYERS, options.hubCap ?? HUB_MAX_PLAYERS);
  const coopCap = Math.min(COOP_MAX_PLAYERS, options.coopCap ?? COOP_MAX_PLAYERS);
  const reconnectGraceMs = options.reconnectGraceMs ?? DEFAULT_RECONNECT_GRACE_MS;
  const interestRadius = options.interestRadius ?? DEFAULT_INTEREST_RADIUS;
  const availableZones = new Set(options.availableZones ?? ['hub', 'arena', 'dojo', 'courtyard']);

  const store = createDurableStore(options.dbPath);
  store.init();
  store.setBuildPin(options.buildPin);

  const startedAt = Date.now();
  const rooms = new Map<string, RoomInstance>();
  const inviteToRoom = new Map<string, string>();
  const sessions = new Map<string, PlayerSession>();
  const wsToSession = new WeakMap<WsSocket, PlayerSession>();

  let tickCount = 0;
  let tickSumMs = 0;
  let tickMaxMs = 0;
  const tickSamples: number[] = [];
  let messagesIn = 0;
  let messagesOut = 0;
  let connections = 0;

  function loadPersistedDeltasForZone(zoneId: string): { deltas: NetWorldDeltaRecord[]; maxRev: number } {
    const rows = store.getWorldDeltas(DEFAULT_WORLD_ID, zoneId);
    let maxRev = 0;
    const deltas: NetWorldDeltaRecord[] = rows.map((row) => {
      if (row.revision > maxRev) maxRev = row.revision;
      let payload: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(row.patchJson) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          payload = parsed as Record<string, unknown>;
        }
      } catch {
        payload = { raw: row.patchJson };
      }
      return {
        id: row.entityId,
        zoneId: row.zoneId,
        kind: 'world_delta',
        seq: row.revision,
        timestamp: row.updatedAt,
        payload,
      };
    });
    return { deltas, maxRev };
  }

  function createRoomInstance(
    mode: RoomMode,
    zoneId: string,
    customRoomId?: string,
    requestedMax?: typeof COOP_MAX_PLAYERS | typeof HUB_MAX_PLAYERS,
  ): RoomInstance {
    const roomId = customRoomId ?? `${mode}-${crypto.randomBytes(4).toString('hex')}`;
    const inviteCode = makeInviteCode();
    const maxPlayers =
      mode === 'hub'
        ? (Math.min(HUB_MAX_PLAYERS, requestedMax ?? hubCap) as typeof HUB_MAX_PLAYERS)
        : (Math.min(COOP_MAX_PLAYERS, requestedMax ?? coopCap) as typeof COOP_MAX_PLAYERS);

    const persisted = loadPersistedDeltasForZone(zoneId);
    const room: RoomInstance = {
      roomId,
      inviteCode,
      mode,
      zoneId,
      maxPlayers,
      players: new Map(),
      seq: persisted.maxRev,
      combat:
        mode === 'coop'
          ? createCombatSim({
              mode: 'action',
              tickHz,
              ringRadius: 8,
              enemyId: 'sentinel',
              rewardResultId: `coop-win-${roomId}`,
              maxRounds: 1,
            })
          : null,
      deltaRevision: persisted.maxRev,
      deltas: persisted.deltas,
    };

    rooms.set(roomId, room);
    inviteToRoom.set(inviteCode, roomId);
    return room;
  }

  function sendTo(session: PlayerSession, msg: ServerMessage): void {
    const ws = session.ws;
    if (!ws || ws.readyState !== 'open') return;
    session.seqOut += 1;
    messagesOut += 1;
    ws.send(JSON.stringify(msg));
  }

  function broadcastRoomState(room: RoomInstance): void {
    const players = Array.from(room.players.values()).map((p) => p.state);
    for (const member of room.players.values()) {
      sendTo(member, {
        type: 'room_state',
        seq: member.seqOut + 1,
        roomId: room.roomId,
        mode: room.mode,
        zoneId: room.zoneId,
        maxPlayers: room.maxPlayers,
        players,
      });
    }
  }

  function leaveCurrentRoom(session: PlayerSession): void {
    if (!session.roomId) return;
    const room = rooms.get(session.roomId);
    if (room) {
      room.players.delete(session.playerId);
      if (room.players.size === 0 && room.mode === 'coop') {
        rooms.delete(room.roomId);
        inviteToRoom.delete(room.inviteCode);
      } else {
        broadcastRoomState(room);
      }
    }
    session.roomId = null;
  }

  function handleMessage(ws: WsSocket, rawText: string): void {
    messagesIn += 1;
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      ws.send(
        JSON.stringify({
          type: 'error',
          seq: 1,
          code: 'INVALID_JSON',
          message: 'Message must be valid JSON.',
          recoverable: true,
        } satisfies ServerMessage),
      );
      messagesOut += 1;
      return;
    }

    const validated = validateClientMessage(parsedJson);
    if (!validated.success) {
      ws.send(
        JSON.stringify({
          type: 'error',
          seq: 1,
          code: 'INVALID_MESSAGE',
          message: validated.error.issues[0]?.message ?? 'Invalid protocol message.',
          recoverable: true,
        } satisfies ServerMessage),
      );
      messagesOut += 1;
      return;
    }

    const msg = validated.data;

    if (msg.type === 'handshake') {
      const compat = checkCompatibility(msg.payload, {
        protocolVersion: PROTOCOL_VERSION,
        generatorVersion,
      });

      if (!compat.compatible) {
        ws.send(
          JSON.stringify({
            type: 'incompatible',
            seq: 1,
            code: compat.code ?? 'PROTOCOL_VERSION_MISMATCH',
            reason: compat.reason,
            expectedProtocolVersion: PROTOCOL_VERSION,
            expectedGeneratorVersion: generatorVersion,
          } satisfies ServerMessage),
        );
        messagesOut += 1;
        ws.close(4001, compat.code ?? 'INCOMPATIBLE');
        return;
      }

      const playerId = msg.payload.playerId ?? `p-${crypto.randomBytes(4).toString('hex')}`;
      const displayName = msg.payload.displayName ?? playerId;
      store.getOrCreateProfile(playerId, displayName);

      const reconnectToken = crypto.randomBytes(12).toString('hex');
      const session: PlayerSession = {
        playerId,
        displayName,
        reconnectToken,
        roomId: null,
        ws,
        disconnectedAt: null,
        lastInputTimeMs: 0,
        inputCountWindow: 0,
        inputWindowStartMs: Date.now(),
        pendingMoveX: 0,
        pendingMoveZ: 0,
        pendingYaw: 0,
        pendingAttack: false,
        seqOut: 0,
        state: {
          playerId,
          displayName,
          zoneId: 'hub',
          position: { x: 0, y: 0, z: 0 },
          velocity: { x: 0, y: 0, z: 0 },
          yaw: 0,
          ready: false,
          connected: true,
          lastInputSeq: 0,
        },
      };

      sessions.set(playerId, session);
      wsToSession.set(ws, session);

      sendTo(session, {
        type: 'welcome',
        seq: session.seqOut + 1,
        playerId,
        protocolVersion: PROTOCOL_VERSION,
        generatorVersion,
        reconnectToken,
        reconnectGraceMs,
        serverTime: Date.now(),
      });
      return;
    }

    if (msg.type === 'reconnect') {
      const existing = sessions.get(msg.playerId);
      if (!existing || existing.reconnectToken !== msg.reconnectToken) {
        ws.send(
          JSON.stringify({
            type: 'error',
            seq: 1,
            code: 'RECONNECT_INVALID',
            message: 'Invalid reconnect token.',
            recoverable: false,
          } satisfies ServerMessage),
        );
        messagesOut += 1;
        return;
      }
      if (
        existing.disconnectedAt !== null &&
        Date.now() - existing.disconnectedAt > reconnectGraceMs
      ) {
        ws.send(
          JSON.stringify({
            type: 'error',
            seq: 1,
            code: 'RECONNECT_EXPIRED',
            message: 'Reconnect grace window expired.',
            recoverable: false,
          } satisfies ServerMessage),
        );
        messagesOut += 1;
        return;
      }

      existing.ws = ws;
      existing.disconnectedAt = null;
      existing.state.connected = true;
      wsToSession.set(ws, existing);

      sendTo(existing, {
        type: 'welcome',
        seq: existing.seqOut + 1,
        playerId: existing.playerId,
        protocolVersion: PROTOCOL_VERSION,
        generatorVersion,
        reconnectToken: existing.reconnectToken,
        reconnectGraceMs,
        serverTime: Date.now(),
      });

      const room = existing.roomId ? rooms.get(existing.roomId) : undefined;
      if (room) {
        broadcastRoomState(room);
      }
      return;
    }

    const session = wsToSession.get(ws);
    if (!session) {
      ws.send(
        JSON.stringify({
          type: 'error',
          seq: 1,
          code: 'NOT_AUTHENTICATED',
          message: 'Send handshake first.',
          recoverable: true,
        } satisfies ServerMessage),
      );
      messagesOut += 1;
      return;
    }

    if (msg.type === 'ping') {
      sendTo(session, {
        type: 'pong',
        seq: session.seqOut + 1,
        clientTime: msg.clientTime,
        serverTime: Date.now(),
      });
      return;
    }

    if (msg.type === 'create_room') {
      if (!availableZones.has(msg.zoneId)) {
        sendTo(session, {
          type: 'error',
          seq: session.seqOut + 1,
          code: 'ZONE_UNAVAILABLE',
          message: `Zone "${msg.zoneId}" is unavailable.`,
          recoverable: true,
        });
        return;
      }
      leaveCurrentRoom(session);
      const room = createRoomInstance(msg.mode, msg.zoneId, undefined, msg.maxPlayers);
      session.roomId = room.roomId;
      session.state.zoneId = room.zoneId;
      session.state.ready = false;
      room.players.set(session.playerId, session);
      broadcastRoomState(room);
      if (room.deltas.length > 0) {
        sendTo(session, {
          type: 'delta',
          seq: session.seqOut + 1,
          roomId: room.roomId,
          baseSeq: 0,
          records: room.deltas,
        });
      }
      return;
    }

    if (msg.type === 'join_room') {
      const targetId = inviteToRoom.get(msg.roomId) ?? msg.roomId;
      const room = rooms.get(targetId);
      if (!room) {
        sendTo(session, {
          type: 'error',
          seq: session.seqOut + 1,
          code: 'ROOM_NOT_FOUND',
          message: `Room "${msg.roomId}" not found.`,
          recoverable: true,
        });
        return;
      }
      if (!room.players.has(session.playerId) && room.players.size >= room.maxPlayers) {
        sendTo(session, {
          type: 'error',
          seq: session.seqOut + 1,
          code: 'ROOM_FULL',
          message: `Room "${msg.roomId}" is full.`,
          recoverable: true,
        });
        return;
      }
      leaveCurrentRoom(session);
      session.roomId = room.roomId;
      session.state.zoneId = room.zoneId;
      session.state.ready = false;
      room.players.set(session.playerId, session);
      broadcastRoomState(room);
      if (room.deltas.length > 0) {
        sendTo(session, {
          type: 'delta',
          seq: session.seqOut + 1,
          roomId: room.roomId,
          baseSeq: 0,
          records: room.deltas,
        });
      }
      return;
    }

    if (msg.type === 'ready') {
      session.state.ready = msg.ready;
      const room = session.roomId ? rooms.get(session.roomId) : undefined;
      if (room) {
        broadcastRoomState(room);
      }
      return;
    }

    if (msg.type === 'input') {
      const now = Date.now();
      if (now - session.inputWindowStartMs >= 1000) {
        session.inputWindowStartMs = now;
        session.inputCountWindow = 0;
      }
      session.inputCountWindow += 1;
      if (session.inputCountWindow > MAX_INPUTS_PER_SEC) {
        sendTo(session, {
          type: 'error',
          seq: session.seqOut + 1,
          code: 'RATE_LIMITED',
          message: 'Input rate limit exceeded.',
          recoverable: true,
        });
        return;
      }

      session.lastInputTimeMs = now;
      session.pendingMoveX = msg.moveX;
      session.pendingMoveZ = msg.moveZ;
      session.pendingYaw = msg.yaw;
      if (msg.jump) {
        session.pendingAttack = true;
      }
      session.state.lastInputSeq = Math.max(session.state.lastInputSeq, msg.inputSeq);
      return;
    }

    if (msg.type === 'action') {
      const room = session.roomId ? rooms.get(session.roomId) : undefined;
      if (msg.actionId === 'claim_reward') {
        const resultId = String(msg.payload?.resultId ?? msg.targetId ?? 'default-reward');
        const itemId = String(msg.payload?.itemId ?? 'dojo_token');
        const count = Number(msg.payload?.count ?? 1);
        const result = store.grantRewardOnce(session.playerId, resultId, itemId, count);
        sendTo(session, {
          type: 'reward_ack',
          seq: session.seqOut + 1,
          rewardResultId: resultId,
          granted: result.granted,
          duplicate: !result.granted,
        });
        return;
      }

      if (msg.actionId === 'attack' && room && room.combat) {
        session.pendingAttack = true;
        return;
      }

      if (msg.actionId === 'world_delta' && room) {
        const entityId = msg.targetId ?? `entity-${crypto.randomBytes(3).toString('hex')}`;
        room.deltaRevision += 1;
        const payload = msg.payload ?? {};
        const saved = store.recordWorldDelta(
          DEFAULT_WORLD_ID,
          room.zoneId,
          entityId,
          JSON.stringify(payload),
          room.deltaRevision,
        );
        const deltaRecord: NetWorldDeltaRecord = {
          id: saved.entityId,
          zoneId: saved.zoneId,
          kind: 'world_delta',
          seq: saved.revision,
          timestamp: saved.updatedAt,
          payload,
        };
        const existingIdx = room.deltas.findIndex((d) => d.id === deltaRecord.id);
        if (existingIdx >= 0) {
          room.deltas[existingIdx] = deltaRecord;
        } else {
          room.deltas.push(deltaRecord);
        }
        for (const member of room.players.values()) {
          sendTo(member, {
            type: 'delta',
            seq: member.seqOut + 1,
            roomId: room.roomId,
            baseSeq: Math.max(0, saved.revision - 1),
            records: [deltaRecord],
          });
        }
      }
      return;
    }

    if (msg.type === 'zone_travel') {
      if (!availableZones.has(msg.targetZoneId)) {
        sendTo(session, {
          type: 'travel_failed',
          seq: session.seqOut + 1,
          targetZoneId: msg.targetZoneId,
          code: 'ZONE_UNAVAILABLE',
          reason: `Zone "${msg.targetZoneId}" is currently unavailable.`,
        });
        return;
      }

      let targetRoom: RoomInstance | undefined;
      if (msg.targetRoomId) {
        targetRoom = rooms.get(msg.targetRoomId);
      } else {
        targetRoom = Array.from(rooms.values()).find(
          (r) => r.zoneId === msg.targetZoneId && r.players.size < r.maxPlayers,
        );
        if (!targetRoom) {
          targetRoom = createRoomInstance('hub', msg.targetZoneId);
        }
      }

      if (!targetRoom) {
        sendTo(session, {
          type: 'travel_failed',
          seq: session.seqOut + 1,
          targetZoneId: msg.targetZoneId,
          code: 'ROOM_NOT_FOUND',
          reason: `Target room "${msg.targetRoomId}" was not found.`,
        });
        return;
      }

      if (targetRoom.players.size >= targetRoom.maxPlayers) {
        sendTo(session, {
          type: 'travel_failed',
          seq: session.seqOut + 1,
          targetZoneId: msg.targetZoneId,
          code: 'ZONE_FULL',
          reason: `Zone "${msg.targetZoneId}" is at capacity.`,
        });
        return;
      }

      sendTo(session, {
        type: 'travel_reserved',
        seq: session.seqOut + 1,
        reservationId: `res-${crypto.randomBytes(4).toString('hex')}`,
        targetZoneId: msg.targetZoneId,
        targetRoomId: targetRoom.roomId,
        expiresAt: Date.now() + 10_000,
      });
    }
  }

  function runTick(): void {
    const t0 = performance.now();
    const dt = 1 / tickHz;
    const now = Date.now();

    for (const room of rooms.values()) {
      room.seq += 1;
      const ackInputSeq: Record<string, number> = {};
      let anyAttack = false;

      for (const member of room.players.values()) {
        if (
          !member.state.connected &&
          member.disconnectedAt !== null &&
          now - member.disconnectedAt > reconnectGraceMs
        ) {
          room.players.delete(member.playerId);
          sessions.delete(member.playerId);
          continue;
        }

        const vx = member.pendingMoveX * PLAYER_MOVE_SPEED;
        const vz = member.pendingMoveZ * PLAYER_MOVE_SPEED;
        member.state.position.x += vx * dt;
        member.state.position.z += vz * dt;
        member.state.velocity = { x: vx, y: 0, z: vz };
        member.state.yaw = member.pendingYaw;
        ackInputSeq[member.playerId] = member.state.lastInputSeq;
        if (member.pendingAttack) {
          anyAttack = true;
          member.pendingAttack = false;
        }
      }

      if (room.combat && room.combat.phase === 'active' && anyAttack) {
        stepCombatSim(room.combat, { light: true, moveX: 1, moveZ: 0 }, {});
        if (room.combat.phase === 'match_over' && room.combat.outcome === 'player_win') {
          const resultId = room.combat.config.rewardResultId ?? `coop-win-${room.roomId}`;
          for (const member of room.players.values()) {
            const rewardRes = store.grantRewardOnce(member.playerId, resultId, 'coop_trophy', 1);
            sendTo(member, {
              type: 'event',
              seq: member.seqOut + 1,
              eventType: 'combat_victory',
              zoneId: room.zoneId,
              payload: { rewardResultId: resultId, outcome: room.combat.outcome },
            });
            sendTo(member, {
              type: 'reward_ack',
              seq: member.seqOut + 1,
              rewardResultId: resultId,
              granted: rewardRes.granted,
              duplicate: !rewardRes.granted,
            });
          }
        }
      }

      const allPlayers = Array.from(room.players.values()).map((p) => p.state);
      for (const member of room.players.values()) {
        if (!member.ws || member.ws.readyState !== 'open') continue;
        const visiblePlayers =
          room.mode === 'hub'
            ? computeInterestSet(member.state, allPlayers, interestRadius)
            : allPlayers;

        sendTo(member, {
          type: 'snapshot',
          seq: member.seqOut + 1,
          snapshot: {
            roomId: room.roomId,
            mode: room.mode,
            zoneId: room.zoneId,
            maxPlayers: room.maxPlayers,
            seq: room.seq,
            serverTime: now,
            players: visiblePlayers,
            ackInputSeq,
          },
        });
      }
    }

    const elapsedMs = performance.now() - t0;
    tickCount += 1;
    tickSumMs += elapsedMs;
    if (elapsedMs > tickMaxMs) tickMaxMs = elapsedMs;
    tickSamples.push(elapsedMs);
    if (tickSamples.length > TICK_SAMPLES_MAX) {
      tickSamples.shift();
    }
  }

  function getMetrics(): RoomServerMetrics {
    let playersOnline = 0;
    for (const s of sessions.values()) {
      if (s.state.connected) playersOnline += 1;
    }
    return {
      uptimeMs: Date.now() - startedAt,
      tickHz,
      tickCount,
      tickAvgMs: tickCount > 0 ? tickSumMs / tickCount : 0,
      tickP95Ms: computeP95(tickSamples),
      tickMaxMs,
      connections,
      rooms: rooms.size,
      messagesIn,
      messagesOut,
      playersOnline,
    };
  }

  function serveStatic(req: http.IncomingMessage, res: http.ServerResponse, pathname: string): boolean {
    if (!options.staticDir) return false;
    const baseDir = path.resolve(options.staticDir);
    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const resolved = path.resolve(baseDir, relPath);
    if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) {
      sendJson(res, 403, { error: 'Forbidden' });
      return true;
    }

    const acceptEncoding = String(req.headers['accept-encoding'] ?? '');
    const gzPath = `${resolved}.gz`;
    let filePath = resolved;
    let isGzip = false;
    if (acceptEncoding.includes('gzip') && fs.existsSync(gzPath) && fs.statSync(gzPath).isFile()) {
      filePath = gzPath;
      isGzip = true;
    } else if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      return false;
    }

    const ext = path.extname(resolved).toLowerCase();
    const mime = MIME_TYPES[ext] ?? 'application/octet-stream';
    const headers: http.OutgoingHttpHeaders = {
      'Content-Type': mime,
      'Cache-Control': 'public, max-age=31536000, immutable',
    };
    if (isGzip) {
      headers['Content-Encoding'] = 'gzip';
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
    return true;
  }

  const httpServer = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'GET' && reqUrl.pathname === '/health') {
      sendJson(res, 200, {
        ok: true,
        buildPin: options.buildPin,
        protocolVersion: PROTOCOL_VERSION,
        generatorVersion,
        uptimeMs: Date.now() - startedAt,
        rooms: rooms.size,
      });
      return;
    }
    if (req.method === 'GET' && reqUrl.pathname === '/metrics') {
      sendJson(res, 200, getMetrics());
      return;
    }
    if (req.method === 'GET' && reqUrl.pathname === '/manifest') {
      sendJson(res, 200, {
        buildPin: options.buildPin,
        protocolVersion: PROTOCOL_VERSION,
        generatorVersion,
        tickHz,
        coopCap,
        hubCap,
        reconnectGraceMs,
        zones: Array.from(availableZones),
      });
      return;
    }
    if (req.method === 'GET' && serveStatic(req, res, reqUrl.pathname)) {
      return;
    }
    sendJson(res, 404, { error: 'Not Found' });
  });

  const detachWs = attachWsServer(httpServer, (ws) => {
    connections += 1;
    ws.on('message', (text) => handleMessage(ws, text));
    ws.on('close', () => {
      connections = Math.max(0, connections - 1);
      const session = wsToSession.get(ws);
      if (session) {
        session.ws = null;
        session.disconnectedAt = Date.now();
        session.state.connected = false;
        const room = session.roomId ? rooms.get(session.roomId) : undefined;
        if (room) {
          broadcastRoomState(room);
        }
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(requestedPort, host, () => {
      httpServer.off('error', reject);
      resolve();
    });
  });

  const address = httpServer.address();
  const port = typeof address === 'object' && address ? address.port : requestedPort;
  const tickInterval = setInterval(runTick, Math.max(5, Math.round(1000 / tickHz)));
  tickInterval.unref?.();

  let closed = false;
  return {
    url: `http://${host}:${port}`,
    wsUrl: `ws://${host}:${port}/ws`,
    port,
    store,
    getMetrics,
    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      clearInterval(tickInterval);
      detachWs();
      for (const s of sessions.values()) {
        if (s.ws && s.ws.readyState === 'open') {
          s.ws.close(1001, 'Server shutting down');
        }
      }
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
      store.close();
    },
  };
}
