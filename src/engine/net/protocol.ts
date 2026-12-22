import { z } from 'zod';

export const PROTOCOL_VERSION = 1 as const;
export const COOP_MAX_PLAYERS = 4 as const;
export const HUB_MAX_PLAYERS = 16 as const;
export const DEFAULT_RECONNECT_GRACE_MS = 30_000 as const;

export const RoomModeSchema = z.enum(['coop', 'hub']);
export type RoomMode = z.infer<typeof RoomModeSchema>;

export const Vec3Schema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
});
export type Vec3 = z.infer<typeof Vec3Schema>;

export const HandshakePayloadSchema = z.object({
  protocolVersion: z.number().int().positive(),
  generatorVersion: z.string().min(1),
  clientBuildId: z.string().min(1).optional(),
  playerId: z.string().min(1).optional(),
  displayName: z.string().min(1).max(32).optional(),
});
export type HandshakePayload = z.infer<typeof HandshakePayloadSchema>;

export const ServerPinSchema = z.object({
  protocolVersion: z.number().int().positive(),
  generatorVersion: z.string().min(1),
  minClientBuildId: z.string().min(1).optional(),
});
export type ServerPin = z.infer<typeof ServerPinSchema>;

export const CompatibilityResultSchema = z.object({
  compatible: z.boolean(),
  reason: z.string(),
  code: z
    .enum([
      'PROTOCOL_VERSION_MISMATCH',
      'GENERATOR_VERSION_MISMATCH',
    ])
    .optional(),
});
export type CompatibilityResult = z.infer<typeof CompatibilityResultSchema>;

export const PlayerNetStateSchema = z.object({
  playerId: z.string().min(1),
  displayName: z.string().min(1).max(32),
  zoneId: z.string().min(1),
  position: Vec3Schema,
  velocity: Vec3Schema.optional(),
  yaw: z.number().finite(),
  ready: z.boolean().default(false),
  connected: z.boolean().default(true),
  lastInputSeq: z.number().int().nonnegative().default(0),
});
export type PlayerNetState = z.infer<typeof PlayerNetStateSchema>;

export const WorldDeltaRecordSchema = z.object({
  id: z.string().min(1),
  zoneId: z.string().min(1),
  kind: z.string().min(1),
  seq: z.number().int().nonnegative(),
  timestamp: z.number().finite(),
  payload: z.record(z.unknown()),
});
export type WorldDeltaRecord = z.infer<typeof WorldDeltaRecordSchema>;

export const RoomSnapshotSchema = z.object({
  roomId: z.string().min(1),
  mode: RoomModeSchema,
  zoneId: z.string().min(1),
  maxPlayers: z.union([z.literal(COOP_MAX_PLAYERS), z.literal(HUB_MAX_PLAYERS)]),
  seq: z.number().int().nonnegative(),
  serverTime: z.number().finite(),
  players: z.array(PlayerNetStateSchema),
  ackInputSeq: z.record(z.number().int().nonnegative()).optional(),
});
export type RoomSnapshot = z.infer<typeof RoomSnapshotSchema>;

const ClientSeqField = z.number().int().nonnegative();
const ServerSeqField = z.number().int().nonnegative();

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('handshake'),
    seq: ClientSeqField,
    payload: HandshakePayloadSchema,
  }),
  z.object({
    type: z.literal('create_room'),
    seq: ClientSeqField,
    mode: RoomModeSchema,
    zoneId: z.string().min(1),
    maxPlayers: z.union([z.literal(COOP_MAX_PLAYERS), z.literal(HUB_MAX_PLAYERS)]).optional(),
  }),
  z.object({
    type: z.literal('join_room'),
    seq: ClientSeqField,
    roomId: z.string().min(1),
  }),
  z.object({
    type: z.literal('ready'),
    seq: ClientSeqField,
    ready: z.boolean(),
  }),
  z.object({
    type: z.literal('input'),
    seq: ClientSeqField,
    inputSeq: z.number().int().nonnegative(),
    moveX: z.number().finite().min(-1).max(1),
    moveZ: z.number().finite().min(-1).max(1),
    yaw: z.number().finite(),
    jump: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('action'),
    seq: ClientSeqField,
    actionId: z.string().min(1),
    targetId: z.string().min(1).optional(),
    payload: z.record(z.unknown()).optional(),
  }),
  z.object({
    type: z.literal('zone_travel'),
    seq: ClientSeqField,
    targetZoneId: z.string().min(1),
    targetRoomId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('reconnect'),
    seq: ClientSeqField,
    roomId: z.string().min(1),
    playerId: z.string().min(1),
    reconnectToken: z.string().min(1),
    lastAckSeq: z.number().int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal('ping'),
    seq: ClientSeqField,
    clientTime: z.number().finite(),
  }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export const ServerMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('welcome'),
    seq: ServerSeqField,
    playerId: z.string().min(1),
    protocolVersion: z.number().int().positive(),
    generatorVersion: z.string().min(1),
    reconnectToken: z.string().min(1),
    reconnectGraceMs: z.number().int().positive(),
    serverTime: z.number().finite(),
  }),
  z.object({
    type: z.literal('incompatible'),
    seq: ServerSeqField,
    code: z.enum(['PROTOCOL_VERSION_MISMATCH', 'GENERATOR_VERSION_MISMATCH']),
    reason: z.string().min(1),
    expectedProtocolVersion: z.number().int().positive(),
    expectedGeneratorVersion: z.string().min(1),
  }),
  z.object({
    type: z.literal('room_state'),
    seq: ServerSeqField,
    roomId: z.string().min(1),
    mode: RoomModeSchema,
    zoneId: z.string().min(1),
    maxPlayers: z.union([z.literal(COOP_MAX_PLAYERS), z.literal(HUB_MAX_PLAYERS)]),
    players: z.array(PlayerNetStateSchema),
  }),
  z.object({
    type: z.literal('snapshot'),
    seq: ServerSeqField,
    snapshot: RoomSnapshotSchema,
  }),
  z.object({
    type: z.literal('delta'),
    seq: ServerSeqField,
    roomId: z.string().min(1),
    baseSeq: z.number().int().nonnegative(),
    records: z.array(WorldDeltaRecordSchema),
    ackInputSeq: z.record(z.number().int().nonnegative()).optional(),
  }),
  z.object({
    type: z.literal('event'),
    seq: ServerSeqField,
    eventType: z.string().min(1),
    zoneId: z.string().min(1),
    payload: z.record(z.unknown()),
  }),
  z.object({
    type: z.literal('travel_reserved'),
    seq: ServerSeqField,
    reservationId: z.string().min(1),
    targetZoneId: z.string().min(1),
    targetRoomId: z.string().min(1),
    expiresAt: z.number().finite(),
  }),
  z.object({
    type: z.literal('travel_failed'),
    seq: ServerSeqField,
    targetZoneId: z.string().min(1),
    reason: z.string().min(1),
    code: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('reward_ack'),
    seq: ServerSeqField,
    rewardResultId: z.string().min(1),
    granted: z.boolean(),
    duplicate: z.boolean(),
  }),
  z.object({
    type: z.literal('pong'),
    seq: ServerSeqField,
    clientTime: z.number().finite(),
    serverTime: z.number().finite(),
  }),
  z.object({
    type: z.literal('error'),
    seq: ServerSeqField,
    code: z.string().min(1),
    message: z.string().min(1),
    recoverable: z.boolean().default(true),
  }),
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;

export function validateClientMessage(raw: unknown) {
  return ClientMessageSchema.safeParse(raw);
}

export function validateServerMessage(raw: unknown) {
  return ServerMessageSchema.safeParse(raw);
}

export function checkCompatibility(
  clientHandshake: HandshakePayload,
  serverPin: ServerPin,
): CompatibilityResult {
  if (clientHandshake.protocolVersion !== serverPin.protocolVersion) {
    return {
      compatible: false,
      code: 'PROTOCOL_VERSION_MISMATCH',
      reason: `Protocol mismatch: client v${clientHandshake.protocolVersion}, server requires v${serverPin.protocolVersion}. Update the client to continue.`,
    };
  }
  if (clientHandshake.generatorVersion !== serverPin.generatorVersion) {
    return {
      compatible: false,
      code: 'GENERATOR_VERSION_MISMATCH',
      reason: `Generator mismatch: client "${clientHandshake.generatorVersion}", server requires "${serverPin.generatorVersion}". Sync character generator version to continue.`,
    };
  }
  return {
    compatible: true,
    reason: 'Compatible.',
  };
}

export function computeInterestSet(
  observer: Pick<PlayerNetState, 'playerId' | 'zoneId' | 'position'>,
  players: readonly PlayerNetState[],
  radius: number,
): PlayerNetState[] {
  const maxDistSq = Math.max(0, radius) ** 2;
  return players.filter((p) => {
    if (p.zoneId !== observer.zoneId) return false;
    if (p.playerId === observer.playerId) return true;
    const dx = p.position.x - observer.position.x;
    const dy = p.position.y - observer.position.y;
    const dz = p.position.z - observer.position.z;
    return dx * dx + dy * dy + dz * dz <= maxDistSq;
  });
}
