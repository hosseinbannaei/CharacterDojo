import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createCanonicalRig } from '../../rig/canonicalRig';
import type { ProceduralMotionConfig } from '../../schema/characterSchema';
import {
  PERSONALITY_PROFILES,
  REFERENCE_MOTION_METRICS,
  createResponsiveMotionState,
  evaluateResponsiveMotion,
} from '../responsiveMotion';

const TEST_MOTION_CFG: ProceduralMotionConfig = {
  activeState: 'walk',
  quantizeHz: 0,
  idle: { breathing: 1, sway: 1, stanceWidth: 1, armRelax: 1 },
  walk: { speed: 1, stride: 1, bounce: 1, armSwing: 1, lean: 0.08 },
  run: { speed: 1, stride: 1, forwardLean: 0.22, armPump: 1, armsBack: false },
  attack: { speed: 1, windup: 0.32, power: 1, torsoTwist: 1 },
};

function getLowestFootWorldY(rig: ReturnType<typeof createCanonicalRig>): number {
  const l = new THREE.Vector3();
  const r = new THREE.Vector3();
  rig.rootGroup.updateMatrixWorld(true);
  rig.bones['foot.L'].getWorldPosition(l);
  rig.bones['foot.R'].getWorldPosition(r);
  return Math.min(l.y, r.y);
}

describe('responsiveMotion', () => {
  it('exposes the required reference motion metrics', () => {
    expect(REFERENCE_MOTION_METRICS.walkStanceFraction).toBe(0.62);
    expect(REFERENCE_MOTION_METRICS.runStanceFraction).toBe(0.34);
    expect(REFERENCE_MOTION_METRICS.walkStrideToHeight).toBe(0.86);
    expect(REFERENCE_MOTION_METRICS.runStrideToHeight).toBe(1.28);
    expect(REFERENCE_MOTION_METRICS.meleeAnticipation).toBe(0.32);
    expect(REFERENCE_MOTION_METRICS.meleeActive).toBe(0.18);
    expect(REFERENCE_MOTION_METRICS.meleeRecovery).toBe(0.5);
    expect(REFERENCE_MOTION_METRICS.dodgeBurst).toBe(0.45);
    expect(REFERENCE_MOTION_METRICS.dodgeRecovery).toBe(0.55);
  });

  it('keeps planted foot Y within 0.025m of floorHeight on flat and +/-15deg slopes', () => {
    const deg15 = (15 * Math.PI) / 180;
    const cases = [
      { label: 'flat', floorHeight: 0, normal: { x: 0, y: 1, z: 0 } },
      { label: 'uphill +15deg', floorHeight: 0.25, normal: { x: 0, y: Math.cos(deg15), z: -Math.sin(deg15) } },
      { label: 'downhill -15deg', floorHeight: -0.15, normal: { x: 0, y: Math.cos(deg15), z: Math.sin(deg15) } },
    ];

    for (const c of cases) {
      const rig = createCanonicalRig();
      const state = createResponsiveMotionState();
      evaluateResponsiveMotion(
        rig,
        TEST_MOTION_CFG,
        { action: 'walk', moveSpeed: 1.4, facingYaw: 0 },
        { floorHeight: c.floorHeight, floorNormal: c.normal, actorHeight: 1.82 },
        PERSONALITY_PROFILES.poised,
        state,
        0.18,
      );
      const lowestY = getLowestFootWorldY(rig);
      expect(Math.abs(lowestY - c.floorHeight), c.label).toBeLessThanOrEqual(0.025);
    }
  });

  it('produces distinct poses for poised vs spry personalities', () => {
    const rigPoised = createCanonicalRig();
    const rigSpry = createCanonicalRig();

    evaluateResponsiveMotion(
      rigPoised,
      TEST_MOTION_CFG,
      { action: 'walk', moveSpeed: 1.2 },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.poised,
      createResponsiveMotionState(),
      0.2,
    );
    evaluateResponsiveMotion(
      rigSpry,
      TEST_MOTION_CFG,
      { action: 'walk', moveSpeed: 1.2 },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.spry,
      createResponsiveMotionState(),
      0.2,
    );

    const spineDiff = rigPoised.bones.spine.quaternion.angleTo(rigSpry.bones.spine.quaternion);
    expect(spineDiff).toBeGreaterThan(0.04);
  });

  it('turns the head toward lookTarget', () => {
    const rigNeutral = createCanonicalRig();
    const rigLooking = createCanonicalRig();

    evaluateResponsiveMotion(
      rigNeutral,
      TEST_MOTION_CFG,
      { action: 'idle', facingYaw: 0, lookTarget: null },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.stoic,
      createResponsiveMotionState(),
      0.1,
    );
    evaluateResponsiveMotion(
      rigLooking,
      TEST_MOTION_CFG,
      { action: 'idle', facingYaw: 0, lookTarget: { x: 2.5, y: 1.9, z: 2.0 } },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.stoic,
      createResponsiveMotionState(),
      0.1,
    );

    const headDelta = rigNeutral.bones.head.quaternion.angleTo(rigLooking.bones.head.quaternion);
    expect(headDelta).toBeGreaterThan(0.1);
  });

  it('produces distinct upperArm and chest rotations for comboStep 1, 2, and 3 at progress=0.5', () => {
    const evalStep = (step: 1 | 2 | 3) => {
      const rig = createCanonicalRig();
      evaluateResponsiveMotion(
        rig,
        TEST_MOTION_CFG,
        { action: 'melee', comboStep: step, actionProgress: 0.5 },
        { floorHeight: 0, actorHeight: 1.82 },
        PERSONALITY_PROFILES.poised,
        createResponsiveMotionState(),
        0.1,
      );
      return rig;
    };

    const r1 = evalStep(1);
    const r2 = evalStep(2);
    const r3 = evalStep(3);

    expect(r1.bones['upperArm.R'].quaternion.angleTo(r2.bones['upperArm.R'].quaternion)).toBeGreaterThan(0.15);
    expect(r2.bones['upperArm.R'].quaternion.angleTo(r3.bones['upperArm.R'].quaternion)).toBeGreaterThan(0.15);
    expect(r1.bones.chest.quaternion.angleTo(r3.bones.chest.quaternion)).toBeGreaterThan(0.15);
  });

  it('aims upperArm.R/L forward toward aimTarget while legs keep walking stride', () => {
    const rigWalk = createCanonicalRig();
    const rigAim = createCanonicalRig();

    evaluateResponsiveMotion(
      rigWalk,
      TEST_MOTION_CFG,
      { action: 'walk', moveSpeed: 1.6, facingYaw: 0, aiming: false },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.spry,
      createResponsiveMotionState(),
      0.22,
    );
    evaluateResponsiveMotion(
      rigAim,
      TEST_MOTION_CFG,
      {
        action: 'walk',
        moveSpeed: 1.6,
        facingYaw: 0,
        aiming: true,
        aimTarget: { x: 0.6, y: 1.4, z: 4.0 },
        aimStrength: 1,
      },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.spry,
      createResponsiveMotionState(),
      0.22,
    );

    expect(rigWalk.bones['upperArm.R'].quaternion.angleTo(rigAim.bones['upperArm.R'].quaternion)).toBeGreaterThan(0.4);
    expect(rigWalk.bones['upperArm.L'].quaternion.angleTo(rigAim.bones['upperArm.L'].quaternion)).toBeGreaterThan(0.4);
    expect(rigWalk.bones['upperLeg.L'].quaternion.angleTo(rigAim.bones['upperLeg.L'].quaternion)).toBeLessThan(1e-4);
    expect(rigWalk.bones['upperLeg.R'].quaternion.angleTo(rigAim.bones['upperLeg.R'].quaternion)).toBeLessThan(1e-4);
  });

  it('telegraph pose differs measurably from idle', () => {
    const rigIdle = createCanonicalRig();
    const rigTelegraph = createCanonicalRig();

    evaluateResponsiveMotion(
      rigIdle,
      TEST_MOTION_CFG,
      { action: 'idle' },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.poised,
      createResponsiveMotionState(),
      0.1,
    );
    evaluateResponsiveMotion(
      rigTelegraph,
      TEST_MOTION_CFG,
      { action: 'telegraph', actionProgress: 0.5 },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.poised,
      createResponsiveMotionState(),
      0.1,
    );

    expect(rigIdle.bones.chest.quaternion.angleTo(rigTelegraph.bones.chest.quaternion)).toBeGreaterThan(0.2);
    expect(rigIdle.bones['upperArm.R'].quaternion.angleTo(rigTelegraph.bones['upperArm.R'].quaternion)).toBeGreaterThan(0.5);
  });

  it('produces distinct poses for jump, fall, and land', () => {
    const evalAction = (action: 'jump' | 'fall' | 'land') => {
      const rig = createCanonicalRig();
      evaluateResponsiveMotion(
        rig,
        TEST_MOTION_CFG,
        { action, actionProgress: 0.5 },
        { floorHeight: 0, actorHeight: 1.82 },
        PERSONALITY_PROFILES.poised,
        createResponsiveMotionState(),
        0.1,
      );
      return rig;
    };

    const rJump = evalAction('jump');
    const rFall = evalAction('fall');
    const rLand = evalAction('land');

    expect(rJump.bones['upperLeg.R'].quaternion.angleTo(rFall.bones['upperLeg.R'].quaternion)).toBeGreaterThan(0.2);
    expect(rFall.bones['upperLeg.L'].quaternion.angleTo(rLand.bones['upperLeg.L'].quaternion)).toBeGreaterThan(0.2);
    expect(rJump.bones['upperArm.L'].quaternion.angleTo(rFall.bones['upperArm.L'].quaternion)).toBeGreaterThan(0.15);
    expect(rJump.bones.hips.position.y).toBeGreaterThan(rLand.bones.hips.position.y);
  });

  it('does not clamp airborne jump hips down to floorHeight', () => {
    const rigJump = createCanonicalRig();
    const restHipY = rigJump.restPositions.hips.y;

    evaluateResponsiveMotion(
      rigJump,
      TEST_MOTION_CFG,
      { action: 'jump', actionProgress: 0.5 },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.poised,
      createResponsiveMotionState(),
      0.1,
    );

    expect(rigJump.bones.hips.position.y).toBeGreaterThan(restHipY);
    expect(getLowestFootWorldY(rigJump)).toBeGreaterThan(0.1);
  });

  it('banks spine and chest cleanly when turnRate is non-zero', () => {
    const rigStraight = createCanonicalRig();
    const rigTurning = createCanonicalRig();

    evaluateResponsiveMotion(
      rigStraight,
      TEST_MOTION_CFG,
      { action: 'run', moveSpeed: 3.5, turnRate: 0 },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.poised,
      createResponsiveMotionState(),
      0.15,
    );
    evaluateResponsiveMotion(
      rigTurning,
      TEST_MOTION_CFG,
      { action: 'run', moveSpeed: 3.5, turnRate: 4.5 },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.poised,
      createResponsiveMotionState(),
      0.15,
    );

    expect(rigStraight.bones.spine.quaternion.angleTo(rigTurning.bones.spine.quaternion)).toBeGreaterThan(0.05);
    expect(rigStraight.bones.chest.quaternion.angleTo(rigTurning.bones.chest.quaternion)).toBeGreaterThan(0.05);
  });

  it('interpolates smoothly when switching idle -> melee over dt=0.016s instead of snapping', () => {
    const rig = createCanonicalRig();
    const state = createResponsiveMotionState();

    // First frame: settle into idle
    evaluateResponsiveMotion(
      rig,
      TEST_MOTION_CFG,
      { action: 'idle' },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.poised,
      state,
      0.016,
    );
    const idleArmQ = rig.bones['upperArm.R'].quaternion.clone();

    // Compute exact target melee pose using blendInstant
    const rigTarget = createCanonicalRig();
    evaluateResponsiveMotion(
      rigTarget,
      TEST_MOTION_CFG,
      { action: 'melee', comboStep: 1, actionProgress: 0.5, blendInstant: true },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.poised,
      createResponsiveMotionState(),
      0,
    );
    const targetArmQ = rigTarget.bones['upperArm.R'].quaternion.clone();

    // Next frame: switch idle -> melee with dt=0.016s (no blendInstant)
    evaluateResponsiveMotion(
      rig,
      TEST_MOTION_CFG,
      { action: 'melee', comboStep: 1, actionProgress: 0.5 },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.poised,
      state,
      0.016,
    );
    const blendedArmQ = rig.bones['upperArm.R'].quaternion.clone();

    const fullDelta = idleArmQ.angleTo(targetArmQ);
    const stepDelta = idleArmQ.angleTo(blendedArmQ);
    expect(fullDelta).toBeGreaterThan(0.3);
    expect(stepDelta).toBeGreaterThan(fullDelta * 0.15);
    expect(stepDelta).toBeLessThan(fullDelta * 0.85);
  });

  it('uses true full-cycle human stride length so 1m walk advances phase < 4.5 rad', () => {
    const rig = createCanonicalRig();
    const state = createResponsiveMotionState();

    evaluateResponsiveMotion(
      rig,
      TEST_MOTION_CFG,
      { action: 'walk', moveSpeed: 1.0 },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.poised,
      state,
      1.0,
    );

    expect(state.phase).toBeGreaterThan(3.0);
    expect(state.phase).toBeLessThan(4.5);
  });

  it('snaps immediately to target pose when blendInstant is true', () => {
    const rig = createCanonicalRig();
    const state = createResponsiveMotionState();

    evaluateResponsiveMotion(
      rig,
      TEST_MOTION_CFG,
      { action: 'idle' },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.poised,
      state,
      0.016,
    );

    const rigTarget = createCanonicalRig();
    evaluateResponsiveMotion(
      rigTarget,
      TEST_MOTION_CFG,
      { action: 'melee', comboStep: 2, actionProgress: 0.5, blendInstant: true },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.poised,
      createResponsiveMotionState(),
      0,
    );

    evaluateResponsiveMotion(
      rig,
      TEST_MOTION_CFG,
      { action: 'melee', comboStep: 2, actionProgress: 0.5, blendInstant: true },
      { floorHeight: 0, actorHeight: 1.82 },
      PERSONALITY_PROFILES.poised,
      state,
      0.016,
    );

    expect(rig.bones['upperArm.R'].quaternion.angleTo(rigTarget.bones['upperArm.R'].quaternion)).toBeLessThan(1e-5);
    expect(rig.bones.chest.quaternion.angleTo(rigTarget.bones.chest.quaternion)).toBeLessThan(1e-5);
  });
});
