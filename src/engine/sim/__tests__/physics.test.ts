import { describe, expect, it } from 'vitest';
import {
  PHYSICS_DEFAULTS,
  clampHorizontalToBounds,
  createCharacterPhysicsState,
  requestJump,
  stepCharacterPhysics,
} from '../physics';

describe('physics module', () => {
  it('reaches expected apex height on jump', () => {
    let state = createCharacterPhysicsState(0);
    state = requestJump(state);

    let maxY = state.y;
    const dt = 1 / 120;
    for (let i = 0; i < 120; i++) {
      state = stepCharacterPhysics(state, dt, 0);
      if (state.y > maxY) maxY = state.y;
    }

    // Semi-implicit Euler apex is slightly below v^2 / (2|g|) = 9.6^2 / 52 ≈ 1.772
    const theoreticalApex =
      (PHYSICS_DEFAULTS.jumpVelocity * PHYSICS_DEFAULTS.jumpVelocity) /
      (2 * Math.abs(PHYSICS_DEFAULTS.gravity));
    expect(maxY).toBeGreaterThan(theoreticalApex - 0.12);
    expect(maxY).toBeLessThanOrEqual(theoreticalApex + 0.02);
  });

  it('pulls actor back cleanly to floorHeight with isGrounded=true', () => {
    let state = createCharacterPhysicsState(0);
    state = requestJump(state);

    const dt = 1 / 60;
    for (let i = 0; i < 90; i++) {
      state = stepCharacterPhysics(state, dt, 0);
    }

    expect(state.isGrounded).toBe(true);
    expect(state.y).toBe(0);
    expect(state.vy).toBe(0);
  });

  it('never penetrates floor on large dt', () => {
    let state = createCharacterPhysicsState(5);
    state.isGrounded = false;
    state.vy = -20;

    // Single large dt is clamped to 0.05s, so fall distance stays bounded and >= 0
    state = stepCharacterPhysics(state, 10, 0);
    expect(state.y).toBeGreaterThanOrEqual(0);
    expect(state.y).toBeLessThan(5);
    expect(state.y).toBeGreaterThan(3.5);

    // Stepping repeatedly lands cleanly on the floor without penetration
    for (let i = 0; i < 20 && !state.isGrounded; i++) {
      state = stepCharacterPhysics(state, 10, 0);
      expect(state.y).toBeGreaterThanOrEqual(0);
    }
    expect(state.y).toBe(0);
    expect(state.isGrounded).toBe(true);
    expect(state.vy).toBe(0);
  });

  it('allows late jump during coyote time after walking off a ledge', () => {
    let state = createCharacterPhysicsState(2);
    // Walk off ledge (floor drops from 2 to 0)
    state = stepCharacterPhysics(state, 0.016, 0);
    expect(state.isGrounded).toBe(false);
    expect(state.coyoteTimer).toBeGreaterThan(0);

    // Wait briefly within coyote window and jump
    state = stepCharacterPhysics(state, 0.05, 0);
    state = requestJump(state);
    state = stepCharacterPhysics(state, 0.016, 0);

    expect(state.justJumped).toBe(true);
    expect(state.vy).toBeGreaterThan(0);
  });

  it('executes buffered jump immediately on landing', () => {
    let state = createCharacterPhysicsState(0.15);
    state.isGrounded = false;
    state.coyoteTimer = 0;
    state.vy = -10;

    state = requestJump(state, 0.12);
    state = stepCharacterPhysics(state, 0.05, 0);

    expect(state.landedThisFrame).toBe(true);
    expect(state.justJumped).toBe(true);
    expect(state.vy).toBe(PHYSICS_DEFAULTS.jumpVelocity);
    expect(state.isGrounded).toBe(false);
  });

  it('fires landedThisFrame once with positive normalized landingImpact', () => {
    let state = createCharacterPhysicsState(0);
    state = requestJump(state);

    let landedCount = 0;
    let recordedImpact = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 90; i++) {
      state = stepCharacterPhysics(state, dt, 0);
      if (state.landedThisFrame) {
        landedCount++;
        recordedImpact = state.landingImpact;
      }
    }

    expect(landedCount).toBe(1);
    expect(recordedImpact).toBeGreaterThan(0);
    expect(recordedImpact).toBeLessThanOrEqual(1);
  });

  it('pushes actor out cleanly from obstacle circles and maxRadius bounds', () => {
    const insideCircle = clampHorizontalToBounds(0.5, 0, 10, [
      { x: 0, z: 0, radius: 2 },
    ]);
    expect(insideCircle.collided).toBe(true);
    expect(Math.hypot(insideCircle.x, insideCircle.z)).toBeCloseTo(2, 5);

    const outsideBounds = clampHorizontalToBounds(12, 0, 10);
    expect(outsideBounds.collided).toBe(true);
    expect(Math.hypot(outsideBounds.x, outsideBounds.z)).toBeCloseTo(10, 5);

    const clear = clampHorizontalToBounds(4, 3, 10, [
      { x: 0, z: 0, radius: 2 },
    ]);
    expect(clear.collided).toBe(false);
    expect(clear.x).toBe(4);
    expect(clear.z).toBe(3);
  });
});
