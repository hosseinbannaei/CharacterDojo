/**
 * Pure TypeScript deterministic chunk streaming manager.
 * Zero React and zero Three.js dependencies.
 */

import {
  compileChunk,
  WORLD_CHUNK_SIZE,
  type CompiledChunk,
  type WorldZoneSpec,
} from './worldCompiler';

export interface ChunkCoord {
  cx: number;
  cz: number;
}

export interface ChunkStreamerOptions {
  /** Radius in chunks around the player chunk to keep loaded. Default: 1 (3x3). */
  radius?: number;
  /** Maximum number of chunks retained in the LRU cache. Default: 25. */
  maxCachedChunks?: number;
  /** Maximum number of pending chunks compiled per update() call. Default: Infinity. */
  maxLoadsPerUpdate?: number;
}

export interface ChunkStreamerStats {
  loadedCount: number;
  pendingCount: number;
  evictedCount: number;
  cancelledCount: number;
  compiledCount: number;
  cacheHits: number;
  center: ChunkCoord | null;
  generation: number;
  disposed: boolean;
}

export interface ChunkStreamerUpdateResult {
  center: ChunkCoord;
  loaded: CompiledChunk[];
  evicted: string[];
  cancelled: number;
  pending: number;
  generation: number;
}

export interface ChunkStreamer {
  update(x: number, z: number): ChunkStreamerUpdateResult;
  getLoadedChunks(): CompiledChunk[];
  getChunk(cx: number, cz: number): CompiledChunk | undefined;
  cancelPending(): number;
  getStats(): ChunkStreamerStats;
  dispose(): void;
}

interface PendingJob {
  key: string;
  cx: number;
  cz: number;
  distSq: number;
  generation: number;
}

function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function worldToChunkCoord(value: number, chunkSize: number): number {
  const c = Math.floor(value / chunkSize);
  return c === 0 ? 0 : c;
}

export function createChunkStreamer(
  spec: WorldZoneSpec,
  seed: string | number,
  generatorVersion: string | number,
  options: ChunkStreamerOptions = {},
): ChunkStreamer {
  const chunkSize = Math.max(1, Math.floor(spec.chunkSize ?? WORLD_CHUNK_SIZE));
  const radius = Math.max(0, Math.floor(options.radius ?? 1));
  const minWindow = (radius * 2 + 1) * (radius * 2 + 1);
  const maxCachedChunks = Math.max(1, Math.floor(options.maxCachedChunks ?? Math.max(25, minWindow)));
  const maxLoadsPerUpdate =
    options.maxLoadsPerUpdate !== undefined
      ? Math.max(0, Math.floor(options.maxLoadsPerUpdate))
      : Number.POSITIVE_INFINITY;

  // Map insertion order tracks LRU: oldest at front, most recently used at back.
  const cache = new Map<string, CompiledChunk>();
  let pending: PendingJob[] = [];
  let center: ChunkCoord | null = null;
  let generation = 0;
  let evictedCount = 0;
  let cancelledCount = 0;
  let compiledCount = 0;
  let cacheHits = 0;
  let disposed = false;

  function touchLru(key: string, chunk: CompiledChunk): void {
    cache.delete(key);
    cache.set(key, chunk);
  }

  function evictIfNeeded(): string[] {
    const evicted: string[] = [];
    while (cache.size > maxCachedChunks) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
      evicted.push(oldestKey);
      evictedCount += 1;
    }
    return evicted;
  }

  function cancelPending(): number {
    if (pending.length === 0) return 0;
    const count = pending.length;
    pending = [];
    cancelledCount += count;
    generation += 1;
    return count;
  }

  function buildDesiredCoords(ccx: number, ccz: number): PendingJob[] {
    const desired: PendingJob[] = [];
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const cx = ccx + dx;
        const cz = ccz + dz;
        const key = chunkKey(cx, cz);
        const distSq = dx * dx + dz * dz;
        desired.push({ key, cx, cz, distSq, generation });
      }
    }
    desired.sort((a, b) => {
      if (a.distSq !== b.distSq) return a.distSq - b.distSq;
      if (a.cz !== b.cz) return a.cz - b.cz;
      return a.cx - b.cx;
    });
    return desired;
  }

  function update(x: number, z: number): ChunkStreamerUpdateResult {
    if (disposed) {
      return {
        center: center ?? { cx: 0, cz: 0 },
        loaded: [],
        evicted: [],
        cancelled: 0,
        pending: 0,
        generation,
      };
    }

    const nextCenter: ChunkCoord = {
      cx: worldToChunkCoord(x, chunkSize),
      cz: worldToChunkCoord(z, chunkSize),
    };

    let cancelled = 0;
    const centerChanged =
      center === null || center.cx !== nextCenter.cx || center.cz !== nextCenter.cz;

    if (centerChanged) {
      if (pending.length > 0) {
        cancelled = pending.length;
        cancelledCount += cancelled;
      }
      pending = [];
      generation += 1;
      center = nextCenter;
      const desired = buildDesiredCoords(nextCenter.cx, nextCenter.cz);
      for (const job of desired) {
        const existing = cache.get(job.key);
        if (existing) {
          touchLru(job.key, existing);
          cacheHits += 1;
        } else {
          pending.push(job);
        }
      }
    } else {
      // Refresh LRU order for already-cached desired chunks near the current center.
      const desired = buildDesiredCoords(nextCenter.cx, nextCenter.cz);
      for (const job of desired) {
        const existing = cache.get(job.key);
        if (existing) {
          touchLru(job.key, existing);
          cacheHits += 1;
        }
      }
    }

    const loaded: CompiledChunk[] = [];
    const activeGeneration = generation;
    let loadBudget = maxLoadsPerUpdate;

    while (pending.length > 0 && loadBudget > 0) {
      const job = pending.shift()!;
      if (job.generation !== activeGeneration) {
        cancelledCount += 1;
        cancelled += 1;
        continue;
      }
      const existing = cache.get(job.key);
      if (existing) {
        touchLru(job.key, existing);
        cacheHits += 1;
        continue;
      }
      const compiled = compileChunk(spec, seed, generatorVersion, job.cx, job.cz);
      cache.set(job.key, compiled);
      compiledCount += 1;
      loaded.push(compiled);
      loadBudget -= 1;
    }

    const evicted = evictIfNeeded();

    return {
      center: nextCenter,
      loaded,
      evicted,
      cancelled,
      pending: pending.length,
      generation: activeGeneration,
    };
  }

  function getLoadedChunks(): CompiledChunk[] {
    return Array.from(cache.values());
  }

  function getChunk(cx: number, cz: number): CompiledChunk | undefined {
    const key = chunkKey(cx, cz);
    const existing = cache.get(key);
    if (!existing) return undefined;
    touchLru(key, existing);
    cacheHits += 1;
    return existing;
  }

  function getStats(): ChunkStreamerStats {
    return {
      loadedCount: cache.size,
      pendingCount: pending.length,
      evictedCount,
      cancelledCount,
      compiledCount,
      cacheHits,
      center: center ? { ...center } : null,
      generation,
      disposed,
    };
  }

  function dispose(): void {
    if (disposed) return;
    if (pending.length > 0) {
      cancelledCount += pending.length;
    }
    pending = [];
    cache.clear();
    center = null;
    generation += 1;
    disposed = true;
  }

  return {
    update,
    getLoadedChunks,
    getChunk,
    cancelPending,
    getStats,
    dispose,
  };
}
