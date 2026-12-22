import { describe, expect, it } from 'vitest';
import {
  computeFootGroundIK,
  computePelvisDrop,
  computeSlopeFootTilt,
  createFootLockState,
  solveTwoBoneIK,
  updateFootLockState,
} from '../footGroundIK';

describe('footGroundIK', () => {
  it('solves closed-form two-bone IK without NaNs and bends knee when compressed', () => {
    const bent = solveTwoBoneIK(0.68, 0.44, 0.43);
    expect(Number.isFinite(bent.hipAngle)).toBe(true);
    expect(Number.isFinite(bent.kneeAngle)).toBe(true);
    expect(bent.kneeAngle).toBeGreaterThan(0.5);
    expect(bent.clamped).toBe(false);

    const over = solveTwoBoneIK(2.5, 0.44, 0.43);
    expect(over.clamped).toBe(true);
    expect(Number.isFinite(over.kneeAngle)).toBe(true);
    expect(over.reachRatio).toBeLessThanOrEqual(1);
  });

  it('drops pelvis on uneven terrain and clamps to maxPelvisDrop', () => {
    expect(computePelvisDrop(1.0, 1.0, 1.0)).toBe(0);
    expect(computePelvisDrop(1.0, 0.85, 1.0)).toBeCloseTo(0.15, 5);
    expect(computePelvisDrop(1.0, 0.2, 1.0, 0.24)).toBeCloseTo(0.24, 5);
  });

  it('aligns ankle pitch/roll to walkable slopes and ignores vertical stair risers', () => {
    const slope = computeSlopeFootTilt({ x: 0, y: Math.cos(0.3), z: Math.sin(0.3) }, 0);
    expect(slope.pitch).toBeCloseTo(0.3, 3);
    expect(slope.roll).toBeCloseTo(0, 3);

    const riser = computeSlopeFootTilt({ x: 0, y: 0.1, z: 0.99 }, 0);
    expect(riser.pitch).toBe(0);
    expect(riser.roll).toBe(0);
  });

  it('locks stance foot world position across stance phase to prevent sliding', () => {
    const lock = createFootLockState();
    updateFootLockState(lock, 0.4, { x: 1, y: 0, z: 2 }, { x: 1, y: 0, z: 2.5 });
    expect(lock.leftLocked).toBe(true);
    expect(lock.rightLocked).toBe(false);
    // Moving candidate while locked preserves original planted coordinate
    updateFootLockState(lock, 0.9, { x: 1.4, y: 0, z: 2.3 }, { x: 1.4, y: 0, z: 2.8 });
    expect(lock.leftWorldPos).toEqual({ x: 1, y: 0, z: 2 });
  });

  it('returns zeroed IK offsets when airborne (weight = 0)', () => {
    const res = computeFootGroundIK({
      centerFloorHeight: 0,
      leftFoot: { height: 0.2 },
      rightFoot: { height: -0.2 },
      weight: 0,
    });
    expect(res.pelvisDrop).toBe(0);
    expect(res.leftKneeDeltaX).toBe(0);
  });
});
