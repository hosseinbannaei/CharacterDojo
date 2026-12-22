/**
 * Pure TypeScript deterministic PRNG and 2D noise utilities.
 * Zero React and zero Three.js dependencies.
 */

export interface SeededRng {
  /** Returns a float in [0, 1). */
  next(): number;
  /** Returns an integer in [min, max] (inclusive). */
  int(min: number, max: number): number;
  /** Returns a float in [min, max). */
  range(min: number, max: number): number;
  /** Picks a deterministic element from a non-empty array. */
  pick<T>(arr: readonly T[]): T;
}

/**
 * 32-bit FNV-1a hash returned as an unsigned 32-bit integer.
 */
export function fnv1a32(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Derives an isolated 32-bit stream seed for a given chunk and logical stream.
 */
export function deriveStreamSeed(
  baseSeed: string | number,
  generatorVersion: string | number,
  streamId: string,
  cx: number,
  cz: number
): number {
  const key = `${String(baseSeed)}|v${String(generatorVersion)}|${streamId}|${cx | 0}|${cz | 0}`;
  return fnv1a32(key);
}

/**
 * Creates a deterministic Mulberry32 PRNG seeded with a 32-bit integer.
 */
export function createRng(seed: number): SeededRng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (min: number, max: number): number => {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    return lo + Math.floor(next() * (hi - lo + 1));
  };

  const range = (min: number, max: number): number => min + next() * (max - min);

  const pick = <T>(arr: readonly T[]): T => {
    if (arr.length === 0) {
      throw new Error('Cannot pick from an empty array.');
    }
    return arr[Math.floor(next() * arr.length)] as T;
  };

  return { next, int, range, pick };
}

function hashLattice2D(ix: number, iz: number, seed: number): number {
  let h = seed >>> 0;
  h ^= Math.imul(ix | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= Math.imul(iz | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Deterministic 2D value noise in [0, 1]. Supports negative coordinates.
 */
export function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fz = smoothstep(z - iz);

  const n00 = hashLattice2D(ix, iz, seed);
  const n10 = hashLattice2D(ix + 1, iz, seed);
  const n01 = hashLattice2D(ix, iz + 1, seed);
  const n11 = hashLattice2D(ix + 1, iz + 1, seed);

  const nx0 = lerp(n00, n10, fx);
  const nx1 = lerp(n01, n11, fx);
  return lerp(nx0, nx1, fz);
}

/**
 * Deterministic 2D fractal Brownian motion in [0, 1]. Supports negative coordinates.
 */
export function fbm2D(x: number, z: number, seed: number, octaves = 4): number {
  const count = Math.max(1, Math.floor(octaves));
  let total = 0;
  let amplitude = 1;
  let frequency = 1;
  let norm = 0;

  for (let i = 0; i < count; i += 1) {
    const octaveSeed = (seed + Math.imul(i + 1, 0x9e3779b1)) >>> 0;
    total += valueNoise2D(x * frequency, z * frequency, octaveSeed) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }

  return norm > 0 ? total / norm : 0;
}
