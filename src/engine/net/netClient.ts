import {
  type HandshakePayload,
  type PlayerNetState,
  type RoomMode,
  type RoomSnapshot,
  type ServerMessage,
  type Vec3,
  validateServerMessage,
} from './protocol';

export type NetClientStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'incompatible';

export interface WebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: string, listener: (event: unknown) => void): void;
  removeEventListener(type: string, listener: (event: unknown) => void): void;
}

export interface NetClientOptions {
  url: string;
  handshake: HandshakePayload;
  playerId: string;
  displayName: string;
  wsFactory?: (url: string) => WebSocketLike;
  interpolationDelayMs?: number;
  onEvent?: (event: NetClientEvent) => void;
}

export type NetClientEvent =
  | { type: 'status'; status: NetClientStatus }
  | { type: 'welcome'; reconnectToken: string; reconnectGraceMs: number; serverTime: number }
  | {
      type: 'incompatible';
      code: 'PROTOCOL_VERSION_MISMATCH' | 'GENERATOR_VERSION_MISMATCH';
      reason: string;
      expectedProtocolVersion: number;
      expectedGeneratorVersion: string;
    }
  | { type: 'room_state'; roomId: string; mode: RoomMode; zoneId: string; players: PlayerNetState[] }
  | { type: 'snapshot'; snapshot: RoomSnapshot }
  | { type: 'message'; message: ServerMessage }
  | { type: 'error'; message: string };

export interface PendingInput {
  inputSeq: number;
  moveX: number;
  moveZ: number;
  yaw: number;
  dt: number;
}

export interface InterpolatedPlayer {
  playerId: string;
  displayName: string;
  zoneId: string;
  position: Vec3;
  yaw: number;
  ready: boolean;
  connected: boolean;
}

export interface NetClientState {
  status: NetClientStatus;
  playerId: string;
  roomId: string | null;
  zoneId: string | null;
  mode: RoomMode | null;
  reconnectToken: string | null;
  reconnectGraceMs: number | null;
  lastAckedSeq: number;
  pendingInputCount: number;
  localPosition: Vec3;
  localYaw: number;
  players: PlayerNetState[];
  incompatible: {
    code: 'PROTOCOL_VERSION_MISMATCH' | 'GENERATOR_VERSION_MISMATCH';
    reason: string;
    expectedProtocolVersion: number;
    expectedGeneratorVersion: string;
  } | null;
}

export interface NetClientMetrics {
  rttMs: number;
  lastReconciliationError: number;
  pendingInputs: number;
  sentCount: number;
  receivedCount: number;
  reconnectAttempts: number;
  lastAckedSeq: number;
}

export interface NetClient {
  connect(): void;
  disconnect(): void;
  createRoom(mode: RoomMode, zoneId: string): void;
  joinRoom(roomId: string, inviteCode?: string): void;
  setReady(ready: boolean): void;
  sendInput(dx: number, dz: number, attack?: boolean, dodge?: boolean, yaw?: number): void;
  sendAction(kind: string, targetId?: string, payload?: Record<string, unknown>): void;
  requestZoneTravel(targetZoneId: string): void;
  ping(): void;
  getState(): NetClientState;
  getInterpolatedPlayers(nowMs: number): InterpolatedPlayer[];
  getMetrics(): NetClientMetrics;
}

interface RemoteSample {
  timeMs: number;
  position: Vec3;
  yaw: number;
  zoneId: string;
  displayName: string;
  ready: boolean;
  connected: boolean;
}

const WS_OPEN = 1;
const PREDICT_SPEED = 5;
const PREDICT_DT = 1 / 60;
const MAX_REMOTE_SAMPLES = 32;
const RECONNECT_DELAY_MS = 250;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function cloneVec3(v: Vec3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

function distance3(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function applyStep(pos: Vec3, moveX: number, moveZ: number, dt: number): Vec3 {
  return {
    x: pos.x + moveX * PREDICT_SPEED * dt,
    y: pos.y,
    z: pos.z + moveZ * PREDICT_SPEED * dt,
  };
}

export function createNetClient(options: NetClientOptions): NetClient {
  const {
    url,
    handshake,
    playerId,
    displayName,
    wsFactory = (targetUrl: string) => new WebSocket(targetUrl) as unknown as WebSocketLike,
    interpolationDelayMs = 100,
    onEvent,
  } = options;

  let socket: WebSocketLike | null = null;
  let status: NetClientStatus = 'disconnected';
  let clientSeq = 0;
  let inputSeq = 0;
  let lastAckedSeq = 0;
  let roomId: string | null = null;
  let zoneId: string | null = null;
  let mode: RoomMode | null = null;
  let reconnectToken: string | null = null;
  let reconnectGraceMs: number | null = null;
  let reconnectDeadlineMs: number | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let manualDisconnect = false;
  let isReconnecting = false;

  let localPosition: Vec3 = { x: 0, y: 0, z: 0 };
  let localYaw = 0;
  let players: PlayerNetState[] = [];
  let pendingInputs: PendingInput[] = [];
  let incompatible: NetClientState['incompatible'] = null;

  const remoteBuffers = new Map<string, RemoteSample[]>();

  let rttMs = 0;
  let lastReconciliationError = 0;
  let sentCount = 0;
  let receivedCount = 0;
  let reconnectAttempts = 0;

  let onOpenListener: ((event: unknown) => void) | null = null;
  let onMessageListener: ((event: unknown) => void) | null = null;
  let onCloseListener: ((event: unknown) => void) | null = null;
  let onErrorListener: ((event: unknown) => void) | null = null;

  function setStatus(next: NetClientStatus): void {
    if (status === next) return;
    status = next;
    onEvent?.({ type: 'status', status: next });
  }

  function clearReconnectTimer(): void {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function detachSocketListeners(ws: WebSocketLike): void {
    if (onOpenListener) ws.removeEventListener('open', onOpenListener);
    if (onMessageListener) ws.removeEventListener('message', onMessageListener);
    if (onCloseListener) ws.removeEventListener('close', onCloseListener);
    if (onErrorListener) ws.removeEventListener('error', onErrorListener);
    onOpenListener = null;
    onMessageListener = null;
    onCloseListener = null;
    onErrorListener = null;
  }

  function sendRaw(message: Record<string, unknown>): boolean {
    if (!socket || socket.readyState !== WS_OPEN) return false;
    socket.send(JSON.stringify(message));
    sentCount += 1;
    return true;
  }

  function nextClientSeq(): number {
    clientSeq += 1;
    return clientSeq;
  }

  function pushRemoteSample(p: PlayerNetState, serverTime: number): void {
    if (p.playerId === playerId) return;
    let buf = remoteBuffers.get(p.playerId);
    if (!buf) {
      buf = [];
      remoteBuffers.set(p.playerId, buf);
    }
    buf.push({
      timeMs: serverTime,
      position: cloneVec3(p.position),
      yaw: p.yaw,
      zoneId: p.zoneId,
      displayName: p.displayName,
      ready: p.ready,
      connected: p.connected,
    });
    if (buf.length > MAX_REMOTE_SAMPLES) {
      buf.splice(0, buf.length - MAX_REMOTE_SAMPLES);
    }
  }

  function reconcileLocal(snapshot: RoomSnapshot): void {
    const localPlayer = snapshot.players.find((p) => p.playerId === playerId);
    if (!localPlayer) return;

    const acked = snapshot.ackInputSeq?.[playerId] ?? localPlayer.lastInputSeq;
    if (acked > lastAckedSeq) {
      lastAckedSeq = acked;
    }
    pendingInputs = pendingInputs.filter((inp) => inp.inputSeq > lastAckedSeq);

    let reconciled = cloneVec3(localPlayer.position);
    for (const inp of pendingInputs) {
      reconciled = applyStep(reconciled, inp.moveX, inp.moveZ, inp.dt);
    }

    lastReconciliationError = distance3(localPosition, reconciled);
    localPosition = reconciled;
  }

  function handleServerMessage(rawData: unknown): void {
    let parsedJson: unknown = rawData;
    if (typeof rawData === 'string') {
      try {
        parsedJson = JSON.parse(rawData);
      } catch {
        onEvent?.({ type: 'error', message: 'Invalid JSON from server.' });
        return;
      }
    }

    const result = validateServerMessage(parsedJson);
    if (!result.success) {
      onEvent?.({ type: 'error', message: 'Invalid server message schema.' });
      return;
    }

    receivedCount += 1;
    const msg = result.data;
    onEvent?.({ type: 'message', message: msg });

    switch (msg.type) {
      case 'welcome': {
        reconnectToken = msg.reconnectToken;
        reconnectGraceMs = msg.reconnectGraceMs;
        reconnectDeadlineMs = null;
        isReconnecting = false;
        incompatible = null;
        setStatus('connected');
        onEvent?.({
          type: 'welcome',
          reconnectToken: msg.reconnectToken,
          reconnectGraceMs: msg.reconnectGraceMs,
          serverTime: msg.serverTime,
        });
        break;
      }
      case 'incompatible': {
        incompatible = {
          code: msg.code,
          reason: msg.reason,
          expectedProtocolVersion: msg.expectedProtocolVersion,
          expectedGeneratorVersion: msg.expectedGeneratorVersion,
        };
        isReconnecting = false;
        clearReconnectTimer();
        setStatus('incompatible');
        onEvent?.({
          type: 'incompatible',
          code: msg.code,
          reason: msg.reason,
          expectedProtocolVersion: msg.expectedProtocolVersion,
          expectedGeneratorVersion: msg.expectedGeneratorVersion,
        });
        if (socket) {
          const ws = socket;
          socket = null;
          detachSocketListeners(ws);
          ws.close(1000, 'incompatible');
        }
        break;
      }
      case 'room_state': {
        roomId = msg.roomId;
        mode = msg.mode;
        zoneId = msg.zoneId;
        players = msg.players;
        onEvent?.({
          type: 'room_state',
          roomId: msg.roomId,
          mode: msg.mode,
          zoneId: msg.zoneId,
          players: msg.players,
        });
        break;
      }
      case 'snapshot': {
        roomId = msg.snapshot.roomId;
        mode = msg.snapshot.mode;
        zoneId = msg.snapshot.zoneId;
        players = msg.snapshot.players;
        reconcileLocal(msg.snapshot);
        for (const p of msg.snapshot.players) {
          pushRemoteSample(p, msg.snapshot.serverTime);
        }
        onEvent?.({ type: 'snapshot', snapshot: msg.snapshot });
        break;
      }
      case 'delta': {
        const acked = msg.ackInputSeq?.[playerId];
        if (typeof acked === 'number' && acked > lastAckedSeq) {
          lastAckedSeq = acked;
          pendingInputs = pendingInputs.filter((inp) => inp.inputSeq > lastAckedSeq);
        }
        break;
      }
      case 'pong': {
        rttMs = Math.max(0, Date.now() - msg.clientTime);
        break;
      }
      case 'error': {
        onEvent?.({ type: 'error', message: msg.message });
        break;
      }
      default:
        break;
    }
  }

  function openSocket(reconnect: boolean): void {
    if (socket) {
      const prev = socket;
      socket = null;
      detachSocketListeners(prev);
      prev.close();
    }

    isReconnecting = reconnect;
    setStatus(reconnect ? 'reconnecting' : 'connecting');

    const ws = wsFactory(url);
    socket = ws;

    onOpenListener = () => {
      if (isReconnecting && reconnectToken && roomId) {
        sendRaw({
          type: 'reconnect',
          seq: nextClientSeq(),
          roomId,
          playerId,
          reconnectToken,
          lastAckSeq: lastAckedSeq,
        });
      } else {
        sendRaw({
          type: 'handshake',
          seq: nextClientSeq(),
          payload: {
            ...handshake,
            playerId,
            displayName,
          },
        });
      }
    };

    onMessageListener = (event: unknown) => {
      const data =
        event && typeof event === 'object' && 'data' in event
          ? (event as { data: unknown }).data
          : event;
      handleServerMessage(data);
    };

    onCloseListener = () => {
      if (socket === ws) {
        detachSocketListeners(ws);
        socket = null;
      }
      if (manualDisconnect || status === 'incompatible') {
        if (status !== 'incompatible') setStatus('disconnected');
        return;
      }
      if (reconnectToken && roomId && reconnectGraceMs) {
        const now = Date.now();
        if (reconnectDeadlineMs === null) {
          reconnectDeadlineMs = now + reconnectGraceMs;
        }
        if (now < reconnectDeadlineMs) {
          setStatus('reconnecting');
          reconnectAttempts += 1;
          clearReconnectTimer();
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            if (!manualDisconnect && status !== 'incompatible') {
              openSocket(true);
            }
          }, RECONNECT_DELAY_MS);
          return;
        }
      }
      setStatus('disconnected');
    };

    onErrorListener = () => {
      onEvent?.({ type: 'error', message: 'WebSocket error.' });
    };

    ws.addEventListener('open', onOpenListener);
    ws.addEventListener('message', onMessageListener);
    ws.addEventListener('close', onCloseListener);
    ws.addEventListener('error', onErrorListener);
  }

  return {
    connect(): void {
      manualDisconnect = false;
      incompatible = null;
      clearReconnectTimer();
      openSocket(false);
    },

    disconnect(): void {
      manualDisconnect = true;
      isReconnecting = false;
      reconnectDeadlineMs = null;
      clearReconnectTimer();
      if (socket) {
        const ws = socket;
        socket = null;
        detachSocketListeners(ws);
        ws.close(1000, 'client_disconnect');
      }
      setStatus('disconnected');
    },

    createRoom(nextMode: RoomMode, nextZoneId: string): void {
      sendRaw({
        type: 'create_room',
        seq: nextClientSeq(),
        mode: nextMode,
        zoneId: nextZoneId,
      });
    },

    joinRoom(targetRoomId: string, _inviteCode?: string): void {
      sendRaw({
        type: 'join_room',
        seq: nextClientSeq(),
        roomId: targetRoomId,
      });
    },

    setReady(ready: boolean): void {
      sendRaw({
        type: 'ready',
        seq: nextClientSeq(),
        ready,
      });
    },

    sendInput(dx: number, dz: number, attack?: boolean, dodge?: boolean, yaw?: number): void {
      const moveX = clamp(dx, -1, 1);
      const moveZ = clamp(dz, -1, 1);
      const nextYaw = yaw ?? localYaw;
      inputSeq += 1;

      const entry: PendingInput = {
        inputSeq,
        moveX,
        moveZ,
        yaw: nextYaw,
        dt: PREDICT_DT,
      };
      pendingInputs.push(entry);
      localPosition = applyStep(localPosition, moveX, moveZ, PREDICT_DT);
      localYaw = nextYaw;

      const msg: Record<string, unknown> = {
        type: 'input',
        seq: nextClientSeq(),
        inputSeq,
        moveX,
        moveZ,
        yaw: nextYaw,
      };
      if (dodge !== undefined) {
        msg.jump = dodge;
      }
      sendRaw(msg);

      if (attack) {
        sendRaw({
          type: 'action',
          seq: nextClientSeq(),
          actionId: 'attack',
        });
      }
    },

    sendAction(kind: string, targetId?: string, payload?: Record<string, unknown>): void {
      const msg: Record<string, unknown> = {
        type: 'action',
        seq: nextClientSeq(),
        actionId: kind,
      };
      if (targetId !== undefined) msg.targetId = targetId;
      if (payload !== undefined) msg.payload = payload;
      sendRaw(msg);
    },

    requestZoneTravel(targetZoneId: string): void {
      sendRaw({
        type: 'zone_travel',
        seq: nextClientSeq(),
        targetZoneId,
      });
    },

    ping(): void {
      sendRaw({
        type: 'ping',
        seq: nextClientSeq(),
        clientTime: Date.now(),
      });
    },

    getState(): NetClientState {
      return {
        status,
        playerId,
        roomId,
        zoneId,
        mode,
        reconnectToken,
        reconnectGraceMs,
        lastAckedSeq,
        pendingInputCount: pendingInputs.length,
        localPosition: cloneVec3(localPosition),
        localYaw,
        players: players.map((p) => ({ ...p, position: cloneVec3(p.position) })),
        incompatible: incompatible ? { ...incompatible } : null,
      };
    },

    getInterpolatedPlayers(nowMs: number): InterpolatedPlayer[] {
      const renderTime = nowMs - interpolationDelayMs;
      const result: InterpolatedPlayer[] = [];

      for (const [id, samples] of remoteBuffers.entries()) {
        if (samples.length === 0) continue;

        let chosenPos: Vec3;
        let chosenYaw: number;
        const latest = samples[samples.length - 1]!;

        if (samples.length === 1 || renderTime >= latest.timeMs) {
          chosenPos = cloneVec3(latest.position);
          chosenYaw = latest.yaw;
        } else if (renderTime <= samples[0]!.timeMs) {
          chosenPos = cloneVec3(samples[0]!.position);
          chosenYaw = samples[0]!.yaw;
        } else {
          let a = samples[0]!;
          let b = samples[1]!;
          for (let i = 0; i < samples.length - 1; i += 1) {
            const cur = samples[i]!;
            const next = samples[i + 1]!;
            if (cur.timeMs <= renderTime && renderTime <= next.timeMs) {
              a = cur;
              b = next;
              break;
            }
          }
          const span = b.timeMs - a.timeMs;
          const t = span > 0 ? clamp((renderTime - a.timeMs) / span, 0, 1) : 1;
          chosenPos = {
            x: lerp(a.position.x, b.position.x, t),
            y: lerp(a.position.y, b.position.y, t),
            z: lerp(a.position.z, b.position.z, t),
          };
          chosenYaw = lerp(a.yaw, b.yaw, t);
        }

        result.push({
          playerId: id,
          displayName: latest.displayName,
          zoneId: latest.zoneId,
          position: chosenPos,
          yaw: chosenYaw,
          ready: latest.ready,
          connected: latest.connected,
        });
      }

      return result;
    },

    getMetrics(): NetClientMetrics {
      return {
        rttMs,
        lastReconciliationError,
        pendingInputs: pendingInputs.length,
        sentCount,
        receivedCount,
        reconnectAttempts,
        lastAckedSeq,
      };
    },
  };
}
