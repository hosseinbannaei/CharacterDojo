import { describe, expect, it } from 'vitest';
import {
  computeEnvironmentReactivity,
  createEnvironmentReactivityState,
  probeObstaclesProximity,
} from '../environmentReactivity';

describe('environmentReactivity', () => {
  it('detects left, right, and front wall distances in actor local frame', () => {
    const obstacles = [
      { x: 0.9, z: 0, radius: 0.3 }, // left side (+X) when yaw = 0
      { x: 0, z: 1.0, radius: 0.3 }, // front (+Z) when yaw = 0
    ];
    const probe = probeObstaclesProximity(0, 0, 0, obstacles);
    expect(probe.leftWallDist).toBeCloseTo(0.6, 3);
    expect(probe.frontWallDist).toBeCloseTo(0.7, 3);
    expect(probe.rightWallDist).toBeUndefined();
  });

  it('triggers wall-brace arm lift and lean-away when close to a wall', () => {
    const state = createEnvironmentReactivityState();
    let off = computeEnvironmentReactivity({ leftWallDist: 0.3 }, state, 0.05);
    for (let i = 0; i < 8; i += 1) {
      off = computeEnvironmentReactivity({ leftWallDist: 0.3 }, state, 0.05);
    }
    expect(off.wallBracing).toBe(true);
    expect(off.leftArmRaise).toBeGreaterThan(0.25);
    expect(off.spineRoll).toBeLessThan(0); // lean away from left wall
  });

  it('crouches smoothly under low ceilings and leans forward on acceleration', () => {
    const state = createEnvironmentReactivityState();
    let off = computeEnvironmentReactivity({ ceilingHeight: 1.5, actorHeight: 1.82, forwardAccel: 10 }, state, 0.05);
    for (let i = 0; i < 12; i += 1) {
      off = computeEnvironmentReactivity({ ceilingHeight: 1.5, actorHeight: 1.82, forwardAccel: 10 }, state, 0.05);
    }
    expect(off.ceilingCrouching).toBe(true);
    expect(off.hipsDrop).toBeGreaterThan(0.15);
    expect(off.spinePitch).toBeGreaterThan(0.15);
  });
});
