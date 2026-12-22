import { describe, expect, it } from 'vitest';
import { fbm2D, valueNoise2D } from '../seededRandom';
import {
  WORLD_CHUNK_SIZE,
  compileChunk,
  computeChunkDigest,
  quantize,
  verifyChunkParity,
  type ChunkEntity,
  type WorldZoneSpec,
} from '../worldCompiler';

const BASE_SPEC: WorldZoneSpec = {
  id: 'meadow',
  seed: 'alpha-seed',
  generatorVersion: '1.0.0',
  chunkSize: WORLD_CHUNK_SIZE,
  terrainAmplitude: 3,
  roadWidth: 4,
  baseHeight: 0,
};

describe('worldCompiler determinism', () => {
  it('handles negative coordinates cleanly for noise and chunks', () => {
    const n = valueNoise2D(-12.5, -3.25, 42);
    const f = fbm2D(-12.5, -3.25, 42, 4);
    expect(n).toBeGreaterThanOrEqual(0);
    expect(n).toBeLessThanOrEqual(1);
    expect(f).toBeGreaterThanOrEqual(0);
    expect(f).toBeLessThanOrEqual(1);

    const chunk = compileChunk(BASE_SPEC, 'alpha-seed', '1.0.0', -3, -2);
    expect(chunk.cx).toBe(-3);
    expect(chunk.cz).toBe(-2);
    expect(chunk.heightGrid.length).toBe((WORLD_CHUNK_SIZE + 1) * (WORLD_CHUNK_SIZE + 1));
    expect(chunk.heightGrid.every((h) => Number.isFinite(h))).toBe(true);
    expect(chunk.placements.length).toBeGreaterThan(0);
    expect(chunk.placements.every((p) => p.x < -32 && p.z < -16)).toBe(true);
  });

  it('produces identical digest on same-seed rebuild', () => {
    const a = compileChunk(BASE_SPEC, 'alpha-seed', '1.0.0', 2, -1);
    const b = compileChunk(BASE_SPEC, 'alpha-seed', '1.0.0', 2, -1);
    expect(a.digest).toBe(b.digest);
    expect(a.digest).toBe(computeChunkDigest(a));
    expect(verifyChunkParity(a, b)).toEqual({ ok: true });
    expect(quantize(-0.001)).toBe(0);
  });

  it('produces identical digests regardless of chunk load order', () => {
    const coords: Array<[number, number]> = [
      [-2, -1],
      [0, 0],
      [1, 3],
      [-1, 2],
    ];
    const forward = new Map<string, string>();
    for (const [cx, cz] of coords) {
      const c = compileChunk(BASE_SPEC, 'alpha-seed', '1.0.0', cx, cz);
      forward.set(`${cx},${cz}`, c.digest);
    }

    const reverse = new Map<string, string>();
    for (const [cx, cz] of [...coords].reverse()) {
      const c = compileChunk(BASE_SPEC, 'alpha-seed', '1.0.0', cx, cz);
      reverse.set(`${cx},${cz}`, c.digest);
    }

    for (const [key, digest] of forward.entries()) {
      expect(reverse.get(key)).toBe(digest);
    }
  });

  it('detects generatorVersion mismatch', () => {
    const v1 = compileChunk(BASE_SPEC, 'alpha-seed', '1.0.0', 0, 0);
    const v2 = compileChunk(BASE_SPEC, 'alpha-seed', '2.0.0', 0, 0);
    const parity = verifyChunkParity(v1, v2);
    expect(parity.ok).toBe(false);
    expect(parity.reason).toContain('generatorVersion');
  });

  it('applies authored overrides above generated props', () => {
    const base = compileChunk(BASE_SPEC, 'alpha-seed', '1.0.0', 0, 0);
    const target = base.placements[0];
    expect(target).toBeDefined();

    const overriddenSpec: WorldZoneSpec = {
      ...BASE_SPEC,
      authoredOverrides: [
        {
          id: target.id,
          kind: 'shrine',
          scale: 2.5,
          y: 4.25,
        },
      ],
    };
    const updated = compileChunk(overriddenSpec, 'alpha-seed', '1.0.0', 0, 0);
    const found = updated.placements.find((p) => p.id === target.id);
    expect(found).toBeDefined();
    expect(found?.kind).toBe('shrine');
    expect(found?.scale).toBe(2.5);
    expect(found?.y).toBe(4.25);
    expect(updated.digest).not.toBe(base.digest);
  });

  it('respects tombstones for non-pinned props while preserving pinned landmarks', () => {
    const landmark: ChunkEntity = {
      id: 'landmark:obelisk',
      kind: 'obelisk',
      x: 8,
      y: 1,
      z: 8,
      yaw: 0,
      scale: 1,
      stream: 'placements',
      pinned: true,
    };

    const withLandmark = compileChunk(
      { ...BASE_SPEC, pinnedLandmarks: [landmark] },
      'alpha-seed',
      '1.0.0',
      0,
      0
    );
    const generatedProp = withLandmark.placements.find((p) => !p.pinned);
    expect(generatedProp).toBeDefined();

    const tombstoned = compileChunk(
      {
        ...BASE_SPEC,
        pinnedLandmarks: [landmark],
        tombstones: [generatedProp!.id, landmark.id],
      },
      'alpha-seed',
      '1.0.0',
      0,
      0
    );

    expect(tombstoned.placements.some((p) => p.id === generatedProp!.id)).toBe(false);
    expect(tombstoned.placements.some((p) => p.id === landmark.id)).toBe(true);
  });
});
