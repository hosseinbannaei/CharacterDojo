import { describe, expect, it } from 'vitest';
import { createChunkStreamer } from '../chunkStreamer';
import type { WorldZoneSpec } from '../worldCompiler';

const TEST_SPEC: WorldZoneSpec = {
  id: 'test-zone',
  generatorVersion: '1.0.0',
  chunkSize: 16,
  terrainAmplitude: 2,
  roadWidth: 4,
};

describe('createChunkStreamer', () => {
  it('loads chunks nearby-first when budget is limited', () => {
    const streamer = createChunkStreamer(TEST_SPEC, 1337, '1.0.0', {
      radius: 1,
      maxLoadsPerUpdate: 3,
      maxCachedChunks: 16,
    });

    const first = streamer.update(0, 0);
    expect(first.center).toEqual({ cx: 0, cz: 0 });
    expect(first.loaded.length).toBe(3);
    // Center chunk (0,0) must load first, followed by orthogonal neighbors (distSq = 1).
    expect(first.loaded[0]).toMatchObject({ cx: 0, cz: 0 });
    for (const chunk of first.loaded.slice(1)) {
      const distSq = chunk.cx * chunk.cx + chunk.cz * chunk.cz;
      expect(distSq).toBe(1);
    }
    expect(first.pending).toBe(6);

    const second = streamer.update(0, 0);
    expect(second.loaded.length).toBe(3);
    expect(second.pending).toBe(3);

    streamer.dispose();
  });

  it('evicts least-recently-used chunks when cache exceeds maxCachedChunks', () => {
    const streamer = createChunkStreamer(TEST_SPEC, 1337, '1.0.0', {
      radius: 0,
      maxCachedChunks: 2,
    });

    streamer.update(0, 0); // loads (0,0)
    streamer.update(16, 0); // loads (1,0)
    expect(streamer.getLoadedChunks().length).toBe(2);

    // Touch (0,0) so (1,0) becomes the oldest LRU entry.
    expect(streamer.getChunk(0, 0)).toBeDefined();

    const third = streamer.update(32, 0); // loads (2,0), evicts (1,0)
    expect(third.evicted).toEqual(['1,0']);
    expect(streamer.getChunk(1, 0)).toBeUndefined();
    expect(streamer.getChunk(0, 0)).toBeDefined();
    expect(streamer.getChunk(2, 0)).toBeDefined();
    expect(streamer.getStats().evictedCount).toBe(1);

    streamer.dispose();
  });

  it('streams negative chunk coordinates cleanly across 2 boundaries', () => {
    const streamer = createChunkStreamer(TEST_SPEC, 42, '1.0.0', {
      radius: 0,
      maxCachedChunks: 4,
    });

    const a = streamer.update(-1, -1);
    expect(a.center).toEqual({ cx: -1, cz: -1 });
    expect(streamer.getChunk(-1, -1)).toBeDefined();

    const b = streamer.update(-17, -17);
    expect(b.center).toEqual({ cx: -2, cz: -2 });
    expect(streamer.getChunk(-2, -2)).toBeDefined();

    const c = streamer.update(-33, -33);
    expect(c.center).toEqual({ cx: -3, cz: -3 });
    expect(streamer.getChunk(-3, -3)).toBeDefined();

    streamer.dispose();
  });

  it('cancels pending stale jobs on center change, cancelPending, and dispose', () => {
    const streamer = createChunkStreamer(TEST_SPEC, 99, '1.0.0', {
      radius: 1,
      maxLoadsPerUpdate: 2,
      maxCachedChunks: 20,
    });

    const first = streamer.update(0, 0);
    expect(first.pending).toBe(7);

    // Moving to a new center cancels the stale pending queue.
    const moved = streamer.update(48, 0);
    expect(moved.cancelled).toBe(7);
    expect(moved.center).toEqual({ cx: 3, cz: 0 });
    expect(moved.generation).toBeGreaterThan(first.generation);

    const cancelled = streamer.cancelPending();
    expect(cancelled).toBe(7);
    expect(streamer.getStats().pendingCount).toBe(0);

    streamer.dispose();
    const stats = streamer.getStats();
    expect(stats.disposed).toBe(true);
    expect(stats.loadedCount).toBe(0);
    expect(streamer.update(0, 0).loaded).toEqual([]);
  });
});
