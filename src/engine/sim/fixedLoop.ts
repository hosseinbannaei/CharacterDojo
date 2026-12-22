export interface FixedLoop {
  step(deltaSec: number, onTick: (tickDt: number, tickIndex: number) => void): number;
  reset(): void;
  getAlpha(): number;
  getTickCount(): number;
  getTickDt(): number;
}

/**
 * Creates a deterministic fixed-timestep accumulator loop.
 * Uses integer-safe epsilon clamping on frame delta so identical total time
 * yields identical tick counts across variable refresh rates (e.g. 30/60/144 Hz).
 */
export function createFixedLoop(tickHz = 20, maxSubSteps = 5): FixedLoop {
  const safeHz = tickHz > 0 && Number.isFinite(tickHz) ? tickHz : 20;
  const safeMaxSubSteps = maxSubSteps >= 1 ? Math.floor(maxSubSteps) : 1;
  const tickDt = 1 / safeHz;
  const epsilon = 1e-9;

  let accumulator = 0;
  let tickCount = 0;

  return {
    step(deltaSec: number, onTick: (dt: number, tickIndex: number) => void): number {
      if (!Number.isFinite(deltaSec) || deltaSec <= 0) {
        return 0;
      }

      const maxAccumulated = tickDt * safeMaxSubSteps;
      accumulator = Math.min(accumulator + deltaSec, maxAccumulated);

      let steps = 0;
      while (accumulator + epsilon >= tickDt && steps < safeMaxSubSteps) {
        accumulator = Math.max(0, accumulator - tickDt);
        tickCount += 1;
        steps += 1;
        onTick(tickDt, tickCount);
      }

      return steps;
    },

    reset(): void {
      accumulator = 0;
      tickCount = 0;
    },

    getAlpha(): number {
      const ratio = accumulator / tickDt;
      if (ratio <= 0) return 0;
      if (ratio >= 1) return 1;
      return ratio;
    },

    getTickCount(): number {
      return tickCount;
    },

    getTickDt(): number {
      return tickDt;
    },
  };
}
