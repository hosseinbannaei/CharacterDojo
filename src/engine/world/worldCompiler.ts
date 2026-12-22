/**
 * Pure TypeScript deterministic chunk compiler.
 * Zero React and zero Three.js dependencies.
 */

import { createRng, deriveStreamSeed, fbm2D, fnv1a32 } from './seededRandom';

export const WORLD_CHUNK_SIZE = 16;

export type ChunkStream = 'terrain' | 'placements' | 'dressing';

export interface ChunkEntity {
  id: string;
  kind: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  stream: ChunkStream;
  pinned: boolean;
}

export type AuthoredEntityOverride = Partial<ChunkEntity> & { id: string };

export interface WorldZoneSpec {
  id: string;
  seed?: string | number;
  generatorVersion: string | number;
  chunkSize?: number;
  terrainAmplitude?: number;
  roadWidth?: number;
  baseHeight?: number;
  pinnedLandmarks?: readonly ChunkEntity[];
  authoredOverrides?: readonly AuthoredEntityOverride[];
  tombstones?: readonly string[];
}

export interface CompiledChunk {
  zoneId: string;
  generatorVersion: string | number;
  seed: string | number;
  cx: number;
  cz: number;
  size: number;
  heightGrid: number[];
  placements: ChunkEntity[];
  dressing: ChunkEntity[];
  digest: string;
}

export interface ChunkParityResult {
  ok: boolean;
  reason?: string;
}

const PLACEMENT_KINDS = ['tree', 'rock', 'crate', 'post'] as const;
const DRESSING_KINDS = ['grass', 'pebble', 'flower', 'tuft'] as const;

/**
 * Quantizes a number to the given step size and normalizes -0 to 0.
 */
export function quantize(n: number, step = 0.01): number {
  if (!Number.isFinite(n)) return 0;
  if (!Number.isFinite(step) || step <= 0) return n === 0 ? 0 : n;
  const rounded = Math.round(n / step) * step;
  const fixed = Number(rounded.toFixed(6));
  return fixed === 0 ? 0 : fixed;
}

function quantizeEntity(entity: ChunkEntity): ChunkEntity {
  return {
    id: entity.id,
    kind: entity.kind,
    x: quantize(entity.x),
    y: quantize(entity.y),
    z: quantize(entity.z),
    yaw: quantize(entity.yaw),
    scale: quantize(entity.scale),
    stream: entity.stream,
    pinned: Boolean(entity.pinned),
  };
}

function sampleTerrainHeight(
  wx: number,
  wz: number,
  terrainSeed: number,
  baseHeight: number,
  amplitude: number,
  roadWidth: number
): number {
  const n = fbm2D(wx * 0.06, wz * 0.06, terrainSeed, 4);
  let raw = baseHeight + (n - 0.5) * 2 * amplitude;

  if (roadWidth > 0) {
    const distToRoad = Math.abs(wx);
    const half = roadWidth * 0.5;
    if (distToRoad < half) {
      const t = distToRoad / half;
      const flatten = t * t * (3 - 2 * t);
      raw = baseHeight + (raw - baseHeight) * flatten;
    }
  }

  return quantize(raw);
}

function belongsToChunk(entity: ChunkEntity, cx: number, cz: number, size: number): boolean {
  return Math.floor(entity.x / size) === cx && Math.floor(entity.z / size) === cz;
}

function applyOverride(base: ChunkEntity, override: AuthoredEntityOverride | undefined): ChunkEntity {
  if (!override) return base;
  return quantizeEntity({
    id: base.id,
    kind: override.kind ?? base.kind,
    x: override.x ?? base.x,
    y: override.y ?? base.y,
    z: override.z ?? base.z,
    yaw: override.yaw ?? base.yaw,
    scale: override.scale ?? base.scale,
    stream: override.stream ?? base.stream,
    pinned: override.pinned ?? base.pinned,
  });
}

function finalizeEntityList(
  candidates: readonly ChunkEntity[],
  overrideMap: ReadonlyMap<string, AuthoredEntityOverride>,
  tombstoneSet: ReadonlySet<string>
): ChunkEntity[] {
  const out: ChunkEntity[] = [];
  for (const raw of candidates) {
    const merged = applyOverride(raw, overrideMap.get(raw.id));
    if (tombstoneSet.has(merged.id) && !merged.pinned) {
      continue;
    }
    out.push(quantizeEntity(merged));
  }
  out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return out;
}

/**
 * Compiles a single deterministic chunk with isolated terrain, placements, and dressing streams.
 */
export function compileChunk(
  spec: WorldZoneSpec,
  seed: string | number,
  generatorVersion: string | number,
  cx: number,
  cz: number
): CompiledChunk {
  const size = Math.max(1, Math.floor(spec.chunkSize ?? WORLD_CHUNK_SIZE));
  const amplitude = spec.terrainAmplitude ?? 2.5;
  const roadWidth = spec.roadWidth ?? 0;
  const baseHeight = spec.baseHeight ?? 0;

  const terrainSeed = deriveStreamSeed(seed, generatorVersion, 'terrain', 0, 0);
  const placementSeed = deriveStreamSeed(seed, generatorVersion, 'placements', cx, cz);
  const dressingSeed = deriveStreamSeed(seed, generatorVersion, 'dressing', cx, cz);

  const originX = cx * size;
  const originZ = cz * size;

  const stride = size + 1;
  const heightGrid: number[] = new Array(stride * stride);
  for (let lz = 0; lz < stride; lz += 1) {
    for (let lx = 0; lx < stride; lx += 1) {
      const wx = originX + lx;
      const wz = originZ + lz;
      heightGrid[lz * stride + lx] = sampleTerrainHeight(
        wx,
        wz,
        terrainSeed,
        baseHeight,
        amplitude,
        roadWidth
      );
    }
  }

  const overrideMap = new Map<string, AuthoredEntityOverride>();
  if (spec.authoredOverrides) {
    for (const entry of spec.authoredOverrides) {
      overrideMap.set(entry.id, entry);
    }
  }
  const tombstoneSet = new Set<string>(spec.tombstones ?? []);

  const placementRng = createRng(placementSeed);
  const placementCount = placementRng.int(3, 6);
  const placementCandidates: ChunkEntity[] = [];

  for (let i = 0; i < placementCount; i += 1) {
    const x = quantize(originX + placementRng.range(0.5, size - 0.5));
    const z = quantize(originZ + placementRng.range(0.5, size - 0.5));
    const y = sampleTerrainHeight(x, z, terrainSeed, baseHeight, amplitude, roadWidth);
    placementCandidates.push({
      id: `${spec.id}:p:${cx}:${cz}:${i}`,
      kind: placementRng.pick(PLACEMENT_KINDS),
      x,
      y,
      z,
      yaw: quantize(placementRng.range(0, Math.PI * 2)),
      scale: quantize(placementRng.range(0.85, 1.35)),
      stream: 'placements',
      pinned: false,
    });
  }

  if (spec.pinnedLandmarks) {
    for (const landmark of spec.pinnedLandmarks) {
      if (belongsToChunk(landmark, cx, cz, size)) {
        placementCandidates.push(
          quantizeEntity({
            ...landmark,
            stream: 'placements',
            pinned: true,
          })
        );
      }
    }
  }

  const dressingRng = createRng(dressingSeed);
  const dressingCount = dressingRng.int(4, 10);
  const dressingCandidates: ChunkEntity[] = [];

  for (let i = 0; i < dressingCount; i += 1) {
    const x = quantize(originX + dressingRng.range(0.1, size - 0.1));
    const z = quantize(originZ + dressingRng.range(0.1, size - 0.1));
    const y = sampleTerrainHeight(x, z, terrainSeed, baseHeight, amplitude, roadWidth);
    dressingCandidates.push({
      id: `${spec.id}:d:${cx}:${cz}:${i}`,
      kind: dressingRng.pick(DRESSING_KINDS),
      x,
      y,
      z,
      yaw: quantize(dressingRng.range(0, Math.PI * 2)),
      scale: quantize(dressingRng.range(0.6, 1.2)),
      stream: 'dressing',
      pinned: false,
    });
  }

  const placements = finalizeEntityList(placementCandidates, overrideMap, tombstoneSet);
  const dressing = finalizeEntityList(dressingCandidates, overrideMap, tombstoneSet);

  const partial: Omit<CompiledChunk, 'digest'> = {
    zoneId: spec.id,
    generatorVersion,
    seed,
    cx,
    cz,
    size,
    heightGrid,
    placements,
    dressing,
  };

  return {
    ...partial,
    digest: computeChunkDigest(partial),
  };
}

/**
 * Computes a stable 8-character hex FNV-1a digest for a compiled chunk.
 */
export function computeChunkDigest(chunk: Omit<CompiledChunk, 'digest'> | CompiledChunk): string {
  const canonical = JSON.stringify({
    zoneId: chunk.zoneId,
    generatorVersion: chunk.generatorVersion,
    seed: chunk.seed,
    cx: chunk.cx,
    cz: chunk.cz,
    size: chunk.size,
    heightGrid: chunk.heightGrid,
    placements: chunk.placements,
    dressing: chunk.dressing,
  });
  return fnv1a32(canonical).toString(16).padStart(8, '0');
}

/**
 * Verifies deterministic parity between two compiled chunks.
 */
export function verifyChunkParity(a: CompiledChunk, b: CompiledChunk): ChunkParityResult {
  if (a.zoneId !== b.zoneId) {
    return { ok: false, reason: `zoneId mismatch: ${a.zoneId} vs ${b.zoneId}` };
  }
  if (a.generatorVersion !== b.generatorVersion) {
    return {
      ok: false,
      reason: `generatorVersion mismatch: ${String(a.generatorVersion)} vs ${String(b.generatorVersion)}`,
    };
  }
  if (a.seed !== b.seed) {
    return { ok: false, reason: `seed mismatch: ${String(a.seed)} vs ${String(b.seed)}` };
  }
  if (a.cx !== b.cx || a.cz !== b.cz) {
    return { ok: false, reason: `coords mismatch: (${a.cx},${a.cz}) vs (${b.cx},${b.cz})` };
  }
  if (a.size !== b.size) {
    return { ok: false, reason: `size mismatch: ${a.size} vs ${b.size}` };
  }
  if (a.digest !== b.digest) {
    return { ok: false, reason: `digest mismatch: ${a.digest} vs ${b.digest}` };
  }
  return { ok: true };
}
