import { describe, expect, it } from 'vitest';
import { createXpbdSimulation, makeDistanceConstraint } from './xpbd';

describe('fixed-step attachment simulation', () => {
  it('holds pins, bounds stretch, replays at different render rates, and resets', () => {
    const rest = new Float32Array([0, 0, 0, 0, -0.15, 0, 0, -0.30, 0]);
    const options = {
      rest,
      inverseMass: new Float32Array([0, 1, 1]),
      constraints: [makeDistanceConstraint(rest, 0, 1, 0.000001),
        makeDistanceConstraint(rest, 1, 2, 0.000001)],
      acceleration(_particle: number, time: number, output: Float32Array) {
        output.set([Math.sin(time) * 8, -9.81, 0]);
      },
    };
    const slow = createXpbdSimulation(options);
    const fast = createXpbdSimulation(options);
    for (let i = 0; i < 120; i++) slow.update(1 / 30);
    for (let i = 0; i < 480; i++) fast.update(1 / 120);
    expect(slow.positions).toEqual(fast.positions);
    expect(Array.from(slow.positions.slice(0, 3))).toEqual([0, 0, 0]);
    expect(Math.hypot(slow.positions[3], slow.positions[4])).toBeLessThan(0.154);
    expect(slow.positions.some((coordinate, i) => Math.abs(coordinate - rest[i]) > 0.01)).toBe(true);
    slow.reset();
    expect(slow.positions).toEqual(rest);
  });
});
