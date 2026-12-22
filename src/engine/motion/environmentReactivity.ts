import * as THREE from 'three';
import type { CanonicalRig } from '../rig/canonicalRig';

/**
 * Local-space spatial proximity probes around the character capsule.
 * Used for Mafia 2 / Uncharted-style body reactivity against nearby walls, pillars, and ceilings.
 */
export interface EnvironmentProximityProbe {
  /** Distance (m) to nearest wall/obstacle on character's left side (+X in rig local). */
  leftWallDist?: number;
  /** Distance (m) to nearest wall/obstacle on character's right side (-X in rig local). */
  rightWallDist?: number;
  /** Distance (m) to nearest wall/obstacle directly ahead (+Z). */
  frontWallDist?: number;
  /** Overhead ceiling clearance above the actor's feet (m). */
  ceilingHeight?: number;
  /** Current actor height (m). */
  actorHeight?: number;
  /** Current forward acceleration (m/s^2, positive = speeding up, negative = braking). */
  forwardAccel?: number;
  /** Current lateral acceleration (m/s^2, positive = turning/strafing right). */
  lateralAccel?: number;
  /** Current speed (m/s). */
  moveSpeed?: number;
  /** True when the actor is airborne (reduces wall brace, keeps momentum lean). */
  airborne?: boolean;
}

export interface ReactivityOffsets {
  hipsDrop: number;
  spinePitch: number;
  spineRoll: number;
  chestPitch: number;
  chestRoll: number;
  leftArmRaise: number;
  leftArmOut: number;
  leftElbowBend: number;
  rightArmRaise: number;
  rightArmOut: number;
  rightElbowBend: number;
  wallBracing: boolean;
  ceilingCrouching: boolean;
}

export interface EnvironmentReactivityState {
  prevVelX: number;
  prevVelZ: number;
  smoothedAccelForward: number;
  smoothedAccelLateral: number;
  smoothedLeftBrace: number;
  smoothedRightBrace: number;
  smoothedFrontBrace: number;
  smoothedCrouch: number;
}

const WALL_BRACE_RADIUS = 0.92;
const FRONT_BRACE_RADIUS = 0.95;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function expBlend(current: number, target: number, lambda: number, dt: number): number {
  const alpha = 1 - Math.exp(-lambda * Math.max(0, dt));
  return current + (target - current) * alpha;
}

export function createEnvironmentReactivityState(): EnvironmentReactivityState {
  return {
    prevVelX: 0,
    prevVelZ: 0,
    smoothedAccelForward: 0,
    smoothedAccelLateral: 0,
    smoothedLeftBrace: 0,
    smoothedRightBrace: 0,
    smoothedFrontBrace: 0,
    smoothedCrouch: 0,
  };
}

/**
 * Computes pure environment proximity & Mafia 2-style inertial weight-shift pose offsets.
 */
export function computeEnvironmentReactivity(
  probe: EnvironmentProximityProbe,
  state: EnvironmentReactivityState,
  dt: number,
): ReactivityOffsets {
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
  const actorHeight = probe.actorHeight ?? 1.82;
  const airborneScale = probe.airborne ? 0.35 : 1.0;

  const targetLeftBrace =
    probe.leftWallDist !== undefined && probe.leftWallDist < WALL_BRACE_RADIUS
      ? clamp(1 - probe.leftWallDist / WALL_BRACE_RADIUS, 0, 1) * airborneScale
      : 0;
  const targetRightBrace =
    probe.rightWallDist !== undefined && probe.rightWallDist < WALL_BRACE_RADIUS
      ? clamp(1 - probe.rightWallDist / WALL_BRACE_RADIUS, 0, 1) * airborneScale
      : 0;
  const targetFrontBrace =
    probe.frontWallDist !== undefined && probe.frontWallDist < FRONT_BRACE_RADIUS
      ? clamp(1 - probe.frontWallDist / FRONT_BRACE_RADIUS, 0, 1) * airborneScale
      : 0;
  const targetCrouch =
    probe.ceilingHeight !== undefined && probe.ceilingHeight < actorHeight + 0.14
      ? clamp((actorHeight + 0.14 - probe.ceilingHeight) / 0.55, 0, 1)
      : 0;

  const targetFwdAccel = clamp((probe.forwardAccel ?? 0) / 14, -1, 1);
  const targetLatAccel = clamp((probe.lateralAccel ?? 0) / 14, -1, 1);

  state.smoothedLeftBrace = expBlend(state.smoothedLeftBrace, targetLeftBrace, 12, safeDt);
  state.smoothedRightBrace = expBlend(state.smoothedRightBrace, targetRightBrace, 12, safeDt);
  state.smoothedFrontBrace = expBlend(state.smoothedFrontBrace, targetFrontBrace, 14, safeDt);
  state.smoothedCrouch = expBlend(state.smoothedCrouch, targetCrouch, 10, safeDt);
  state.smoothedAccelForward = expBlend(state.smoothedAccelForward, targetFwdAccel, 10, safeDt);
  state.smoothedAccelLateral = expBlend(state.smoothedAccelLateral, targetLatAccel, 10, safeDt);

  const l = state.smoothedLeftBrace;
  const r = state.smoothedRightBrace;
  const f = state.smoothedFrontBrace;
  const c = state.smoothedCrouch;

  // Mafia 2-style torso lean into acceleration & lean back on braking / front wall stop
  const spinePitch = clamp(
    state.smoothedAccelForward * 0.18 + c * 0.34 - f * 0.16,
    -0.28,
    0.45,
  );
  // Lean away from encroaching side wall + bank into lateral cornering acceleration
  const spineRoll = clamp(
    (r - l) * 0.18 - state.smoothedAccelLateral * 0.16,
    -0.26,
    0.26,
  );
  const chestPitch = clamp(state.smoothedAccelForward * 0.1 + c * 0.18 - f * 0.08, -0.18, 0.28);
  const chestRoll = clamp((r - l) * 0.12 - state.smoothedAccelLateral * 0.08, -0.18, 0.18);

  return {
    hipsDrop: c * 0.32,
    spinePitch,
    spineRoll,
    chestPitch,
    chestRoll,
    // Hand wall-touch / bracing lifts the closest arm slightly toward the wall surface
    leftArmRaise: Math.max(l * 0.55, f * 0.72),
    leftArmOut: l * 0.42,
    leftElbowBend: Math.max(l * 0.48, f * 0.65),
    rightArmRaise: Math.max(r * 0.55, f * 0.42),
    rightArmOut: r * 0.42,
    rightElbowBend: Math.max(r * 0.48, f * 0.4),
    wallBracing: l > 0.15 || r > 0.15 || f > 0.2,
    ceilingCrouching: c > 0.15,
  };
}

/**
 * Helper to derive wall proximity probes from simple circular world obstacles
 * (trees, pillars, rocks, enemies) without requiring a full physics engine.
 */
export function probeObstaclesProximity(
  actorX: number,
  actorZ: number,
  actorYaw: number,
  obstacles: ReadonlyArray<{ x: number; z: number; radius: number }>,
  maxDist = 1.35,
): Pick<EnvironmentProximityProbe, 'leftWallDist' | 'rightWallDist' | 'frontWallDist'> {
  let leftWallDist = Infinity;
  let rightWallDist = Infinity;
  let frontWallDist = Infinity;

  const sinY = Math.sin(actorYaw);
  const cosY = Math.cos(actorYaw);

  for (const obs of obstacles) {
    const dx = obs.x - actorX;
    const dz = obs.z - actorZ;
    const centerDist = Math.hypot(dx, dz);
    const surfaceDist = Math.max(0, centerDist - obs.radius);
    if (surfaceDist > maxDist || centerDist < 1e-4) continue;

    // Project into actor local frame (forward = (sinY, cosY), left = (cosY, -sinY))
    const fwdDot = (dx * sinY + dz * cosY) / centerDist;
    const leftDot = (dx * cosY - dz * sinY) / centerDist;

    if (fwdDot > 0.55) {
      frontWallDist = Math.min(frontWallDist, surfaceDist);
    }
    if (leftDot > 0.4) {
      leftWallDist = Math.min(leftWallDist, surfaceDist);
    } else if (leftDot < -0.4) {
      rightWallDist = Math.min(rightWallDist, surfaceDist);
    }
  }

  return {
    leftWallDist: Number.isFinite(leftWallDist) ? leftWallDist : undefined,
    rightWallDist: Number.isFinite(rightWallDist) ? rightWallDist : undefined,
    frontWallDist: Number.isFinite(frontWallDist) ? frontWallDist : undefined,
  };
}

const _envEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _envQuat = new THREE.Quaternion();

function addBoneEuler(
  rig: CanonicalRig,
  name: keyof CanonicalRig['bones'],
  rx: number,
  ry: number,
  rz: number,
): void {
  const bone = rig.bones[name];
  if (!bone || (Math.abs(rx) < 1e-5 && Math.abs(ry) < 1e-5 && Math.abs(rz) < 1e-5)) return;
  _envEuler.set(rx, ry, rz, 'YXZ');
  _envQuat.setFromEuler(_envEuler);
  bone.quaternion.multiply(_envQuat);
}

/**
 * Applies Mafia 2-style wall bracing, ceiling crouch, and inertial momentum lean to `rig`.
 */
export function applyEnvironmentReactivityToRig(
  rig: CanonicalRig,
  probe: EnvironmentProximityProbe,
  state: EnvironmentReactivityState,
  dt: number,
): ReactivityOffsets {
  const off = computeEnvironmentReactivity(probe, state, dt);

  rig.bones.hips.position.y -= off.hipsDrop;
  addBoneEuler(rig, 'spine', off.spinePitch, 0, off.spineRoll);
  addBoneEuler(rig, 'chest', off.chestPitch, 0, off.chestRoll);

  // Subtle knee bend when ducking under low ceilings
  if (off.hipsDrop > 0.01) {
    const k = clamp(off.hipsDrop / 0.32, 0, 1);
    addBoneEuler(rig, 'upperLeg.L', -0.42 * k, 0, 0.06 * k);
    addBoneEuler(rig, 'lowerLeg.L', 0.78 * k, 0, 0);
    addBoneEuler(rig, 'upperLeg.R', -0.42 * k, 0, -0.06 * k);
    addBoneEuler(rig, 'lowerLeg.R', 0.78 * k, 0, 0);
  }

  // Hand wall-brace & obstacle arm tuck
  if (off.leftArmRaise > 0.01 || off.leftArmOut > 0.01) {
    addBoneEuler(rig, 'upperArm.L', -off.leftArmRaise, 0, -off.leftArmOut);
    addBoneEuler(rig, 'lowerArm.L', -off.leftElbowBend, 0, 0);
  }
  if (off.rightArmRaise > 0.01 || off.rightArmOut > 0.01) {
    addBoneEuler(rig, 'upperArm.R', -off.rightArmRaise, 0, off.rightArmOut);
    addBoneEuler(rig, 'lowerArm.R', -off.rightElbowBend, 0, 0);
  }

  return off;
}
