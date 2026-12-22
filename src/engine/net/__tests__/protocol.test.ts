import { describe, expect, it } from 'vitest';
import {
  COOP_MAX_PLAYERS,
  DEFAULT_RECONNECT_GRACE_MS,
  HUB_MAX_PLAYERS,
  PROTOCOL_VERSION,
  checkCompatibility,
  computeInterestSet,
  validateClientMessage,
  validateServerMessage,
  type PlayerNetState,
} from '../protocol';

function makePlayer(
  playerId: string,
  zoneId: string,
  x: number,
  y = 0,
  z = 0,
): PlayerNetState {
  return {
    playerId,
    displayName: playerId,
    zoneId,
    position: { x, y, z },
    yaw: 0,
    ready: true,
    connected: true,
    lastInputSeq: 1,
  };
}

describe('net protocol', () => {
  it('exports PROTOCOL_VERSION = 1 and room caps', () => {
    expect(PROTOCOL_VERSION).toBe(1);
    expect(COOP_MAX_PLAYERS).toBe(4);
    expect(HUB_MAX_PLAYERS).toBe(16);
  });

  it('validates client messages and rejects invalid payloads', () => {
    expect(
      validateClientMessage({
        type: 'handshake',
        seq: 0,
        payload: { protocolVersion: 1, generatorVersion: 'gen-1' },
      }).success,
    ).toBe(true);

    expect(
      validateClientMessage({
        type: 'create_room',
        seq: 1,
        mode: 'coop',
        zoneId: 'town',
        maxPlayers: 4,
      }).success,
    ).toBe(true);

    expect(
      validateClientMessage({
        type: 'input',
        seq: 2,
        inputSeq: 10,
        moveX: 0.5,
        moveZ: -1,
        yaw: 1.2,
      }).success,
    ).toBe(true);

    expect(
      validateClientMessage({
        type: 'reconnect',
        seq: 3,
        roomId: 'r1',
        playerId: 'p1',
        reconnectToken: 'tok-123',
        lastAckSeq: 9,
      }).success,
    ).toBe(true);

    expect(
      validateClientMessage({
        type: 'input',
        seq: 2,
        inputSeq: 10,
        moveX: 2, // out of [-1, 1]
        moveZ: 0,
        yaw: 0,
      }).success,
    ).toBe(false);

    expect(
      validateClientMessage({
        type: 'unknown',
        seq: 0,
      }).success,
    ).toBe(false);
  });

  it('validates server messages including snapshot, delta, and reward_ack', () => {
    expect(
      validateServerMessage({
        type: 'welcome',
        seq: 0,
        playerId: 'p1',
        protocolVersion: 1,
        generatorVersion: 'gen-1',
        reconnectToken: 'tok-abc',
        reconnectGraceMs: DEFAULT_RECONNECT_GRACE_MS,
        serverTime: 1000,
      }).success,
    ).toBe(true);

    expect(
      validateServerMessage({
        type: 'snapshot',
        seq: 5,
        snapshot: {
          roomId: 'hub-1',
          mode: 'hub',
          zoneId: 'plaza',
          maxPlayers: 16,
          seq: 5,
          serverTime: 2000,
          players: [makePlayer('p1', 'plaza', 0)],
          ackInputSeq: { p1: 42 },
        },
      }).success,
    ).toBe(true);

    expect(
      validateServerMessage({
        type: 'delta',
        seq: 6,
        roomId: 'hub-1',
        baseSeq: 5,
        records: [
          {
            id: 'd1',
            zoneId: 'plaza',
            kind: 'loot_spawn',
            seq: 6,
            timestamp: 2050,
            payload: { itemId: 'sword-1' },
          },
        ],
        ackInputSeq: { p1: 43 },
      }).success,
    ).toBe(true);

    expect(
      validateServerMessage({
        type: 'reward_ack',
        seq: 7,
        rewardResultId: 'rew-once-001',
        granted: false,
        duplicate: true,
      }).success,
    ).toBe(true);

    expect(
      validateServerMessage({
        type: 'snapshot',
        seq: 1,
        snapshot: {
          roomId: 'bad',
          mode: 'coop',
          zoneId: 'town',
          maxPlayers: 8, // invalid cap (only 4 or 16)
          seq: 1,
          serverTime: 0,
          players: [],
        },
      }).success,
    ).toBe(false);
  });

  it('checks protocol and generator compatibility with actionable errors', () => {
    expect(
      checkCompatibility(
        { protocolVersion: 1, generatorVersion: 'gen-1' },
        { protocolVersion: 1, generatorVersion: 'gen-1' },
      ),
    ).toEqual({ compatible: true, reason: 'Compatible.' });

    const protoMismatch = checkCompatibility(
      { protocolVersion: 2, generatorVersion: 'gen-1' },
      { protocolVersion: 1, generatorVersion: 'gen-1' },
    );
    expect(protoMismatch.compatible).toBe(false);
    expect(protoMismatch.code).toBe('PROTOCOL_VERSION_MISMATCH');
    expect(protoMismatch.reason).toContain('v2');
    expect(protoMismatch.reason).toContain('v1');

    const genMismatch = checkCompatibility(
      { protocolVersion: 1, generatorVersion: 'gen-old' },
      { protocolVersion: 1, generatorVersion: 'gen-2' },
    );
    expect(genMismatch.compatible).toBe(false);
    expect(genMismatch.code).toBe('GENERATOR_VERSION_MISMATCH');
    expect(genMismatch.reason).toContain('gen-old');
    expect(genMismatch.reason).toContain('gen-2');
  });

  it('filters interest set by same zoneId and distance radius', () => {
    const observer = makePlayer('p1', 'plaza', 0, 0, 0);
    const players = [
      observer,
      makePlayer('p2', 'plaza', 3, 0, 4), // distance 5 (in radius 10)
      makePlayer('p3', 'plaza', 11, 0, 0), // distance 11 (outside)
      makePlayer('p4', 'dungeon', 1, 0, 0), // different zone
    ];

    const result = computeInterestSet(observer, players, 10);
    expect(result.map((p) => p.playerId)).toEqual(['p1', 'p2']);
  });
});
