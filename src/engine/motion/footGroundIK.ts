import * as THREE from 'three';
import type { CanonicalRig } from '../rig/canonicalRig';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface FootIKSample {
  /** World-space floor height directly under the foot. */
  height: number;
  /** Unit surface normal at the foot contact point (default +Y). */
  normal?: Vec3;
}

export interface FootGroundIKInput {
  /** Ground height under actor center. */
  centerFloorHeight: number;
  /** Sampled terrain height & normal under left foot. */
  leftFoot: FootIKSample;
  /** Sampled terrain height & normal under right foot. */
  rightFoot: FootIKSample;
  /** Optional world-space locomotion phase (0..2π). Used for stance anti-skate locking. */
  gaitPhase?: number;
  /** 0..1 weight for foot grounding blend (0 = airborne/flip, 1 = full grounded IK). */
  weight: number;
  /** Actor upper leg length (meters). */
  upperLegLen?: number;
  /** Actor lower leg length (meters). */
  lowerLegLen?: number;
  /** Maximum slope ankle alignment tilt (radians). */
  maxSlopeTilt?: number;
  /** Maximum pelvis vertical drop to reach uneven ground (meters). */
  maxPelvisDrop?: number;
}

export interface TwoBoneIKResult {
  /** Flexion angle at the hip relative to vertical-forward plane (radians). */
  hipAngle: number;
  /** Flexion angle at the knee (0 = straight, >0 = bent backward). */
  kneeAngle: number;
  /** Clamped reach ratio (distance / maxReach). */
  reachRatio: number;
  /** True when target exceeded straight-leg length and was clamped. */
  clamped: boolean;
}

export interface FootLockState {
  leftLocked: boolean;
  rightLocked: boolean;
  leftWorldPos: Vec3 | null;
  rightWorldPos: Vec3 | null;
}

export interface FootGroundIKResult {
  pelvisDrop: number;
  leftHipDeltaX: number;
  leftKneeDeltaX: number;
  leftFootPitch: number;
  leftFootRoll: number;
  rightHipDeltaX: number;
  rightKneeDeltaX: number;
  rightFootPitch: number;
  rightFootRoll: number;
}

const DEFAULT_UPPER_LEG = 0.44;
const DEFAULT_LOWER_LEG = 0.43;
const DEFAULT_MAX_TILT = 0.49; // ~28 deg
const DEFAULT_MAX_PELVIS_DROP = 0.24;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createFootLockState(): FootLockState {
  return {
    leftLocked: false,
    rightLocked: false,
    leftWorldPos: null,
    rightWorldPos: null,
  };
}

/**
 * Analytic closed-form Two-Bone IK solver (Law of Cosines, Daniel Holden method).
 * Computes hip flexion and knee bend angles for a planar leg reach of `distance`
 * with optional forward/back target offset `forwardOffset`.
 */
export function solveTwoBoneIK(
  distance: number,
  upperLen = DEFAULT_UPPER_LEG,
  lowerLen = DEFAULT_LOWER_LEG,
  forwardOffset = 0,
): TwoBoneIKResult {
  const l1 = Math.max(0.05, upperLen);
  const l2 = Math.max(0.05, lowerLen);
  const maxReach = (l1 + l2) * 0.995;
  const minReach = Math.max(0.06, Math.abs(l1 - l2) + 0.04);
  const safeDist = Number.isFinite(distance) ? distance : l1 + l2;
  const d = clamp(safeDist, minReach, maxReach);
  const clamped = safeDist > maxReach || safeDist < minReach;

  // Law of cosines for interior knee angle (180 deg - beta = flexion)
  const cosKnee = clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1);
  const interiorKnee = Math.acos(cosKnee);
  const kneeAngle = Math.PI - interiorKnee;

  // Interior hip offset angle from straight-line vector to target
  const cosHip = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const hipOffset = Math.acos(cosHip);
  const targetDirAngle = Math.atan2(forwardOffset, Math.max(0.05, d));

  // Negative X rotation raises thigh forward in CharacterDojo's Three.js rig coordinates
  const hipAngle = -(hipOffset + targetDirAngle);

  return {
    hipAngle,
    kneeAngle,
    reachRatio: d / (l1 + l2),
    clamped,
  };
}

/**
 * Computes pelvis drop needed so the lowest grounded foot remains reachable
 * without hyperextending either leg on slopes or stairs.
 */
export function computePelvisDrop(
  centerFloorHeight: number,
  leftFloorHeight: number,
  rightFloorHeight: number,
  maxDrop = DEFAULT_MAX_PELVIS_DROP,
): number {
  const lowest = Math.min(leftFloorHeight, rightFloorHeight);
  const delta = centerFloorHeight - lowest;
  if (delta <= 0.005) return 0;
  return clamp(delta, 0, Math.max(0, maxDrop));
}

/**
 * Projects a world-space surface normal into actor-local ankle pitch & roll angles,
 * ignoring vertical stair risers (normal.y < 0.5) to eliminate stair jitter.
 */
export function computeSlopeFootTilt(
  normal: Vec3 | undefined,
  actorYaw = 0,
  maxTilt = DEFAULT_MAX_TILT,
): { pitch: number; roll: number } {
  if (!normal) return { pitch: 0, roll: 0 };
  const len = Math.hypot(normal.x, normal.y, normal.z);
  if (len < 1e-4) return { pitch: 0, roll: 0 };
  const nx = normal.x / len;
  const ny = normal.y / len;
  const nz = normal.z / len;

  // Ignore steep vertical risers/walls so feet only conform to walkable treads/slopes
  if (ny < 0.5) return { pitch: 0, roll: 0 };

  const cosY = Math.cos(actorYaw);
  const sinY = Math.sin(actorYaw);
  // Rotate world normal into actor local space (forward = +Z, right = +X)
  const localX = nx * cosY - nz * sinY;
  const localZ = nx * sinY + nz * cosY;

  const pitch = clamp(Math.atan2(localZ, ny), -maxTilt, maxTilt);
  const roll = clamp(-Math.atan2(localX, ny), -maxTilt, maxTilt);
  return { pitch, roll };
}

/**
 * Updates stance foot anti-skate lock state from the normalized gait phase (0..2π).
 * Left foot is in stance around [0, π), right foot around [π, 2π).
 */
export function updateFootLockState(
  lock: FootLockState,
  gaitPhase: number,
  leftCandidateWorld: Vec3,
  rightCandidateWorld: Vec3,
  stanceFraction = 0.56,
): FootLockState {
  const p = ((gaitPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const stanceSpan = Math.PI * 2 * clamp(stanceFraction, 0.25, 0.75);
  const leftShouldLock = p < stanceSpan;
  const rightShouldLock = p >= Math.PI && p < Math.PI + stanceSpan;

  if (leftShouldLock) {
    if (!lock.leftLocked || !lock.leftWorldPos) {
      lock.leftWorldPos = { ...leftCandidateWorld };
    }
    lock.leftLocked = true;
  } else {
    lock.leftLocked = false;
    lock.leftWorldPos = null;
  }

  if (rightShouldLock) {
    if (!lock.rightLocked || !lock.rightWorldPos) {
      lock.rightWorldPos = { ...rightCandidateWorld };
    }
    lock.rightLocked = true;
  } else {
    lock.rightLocked = false;
    lock.rightWorldPos = null;
  }
  return lock;
}

/**
 * Pure computation of foot-ground IK deltas (pelvis drop, leg bends, ankle slope alignment).
 */
export function computeFootGroundIK(
  input: FootGroundIKInput,
  actorYaw = 0,
): FootGroundIKResult {
  const w = clamp(input.weight, 0, 1);
  if (w <= 1e-4) {
    return {
      pelvisDrop: 0,
      leftHipDeltaX: 0,
      leftKneeDeltaX: 0,
      leftFootPitch: 0,
      leftFootRoll: 0,
      rightHipDeltaX: 0,
      rightKneeDeltaX: 0,
      rightFootPitch: 0,
      rightFootRoll: 0,
    };
  }

  const l1 = input.upperLegLen ?? DEFAULT_UPPER_LEG;
  const l2 = input.lowerLegLen ?? DEFAULT_LOWER_LEG;
  const maxTilt = input.maxSlopeTilt ?? DEFAULT_MAX_TILT;
  const maxDrop = input.maxPelvisDrop ?? DEFAULT_MAX_PELVIS_DROP;

  const pelvisDrop = computePelvisDrop(
    input.centerFloorHeight,
    input.leftFoot.height,
    input.rightFoot.height,
    maxDrop,
  );
  const hipWorldHeight = input.centerFloorHeight - pelvisDrop + (l1 + l2) * 0.96;

  const leftReach = hipWorldHeight - input.leftFoot.height;
  const rightReach = hipWorldHeight - input.rightFoot.height;

  const leftIK = solveTwoBoneIK(leftReach, l1, l2);
  const rightIK = solveTwoBoneIK(rightReach, l1, l2);

  // Only add extra flexion when ground pushes a foot UP relative to resting reach
  const leftBendWeight = clamp((input.leftFoot.height - (input.centerFloorHeight - pelvisDrop)) / 0.25, 0, 1);
  const rightBendWeight = clamp((input.rightFoot.height - (input.centerFloorHeight - pelvisDrop)) / 0.25, 0, 1);

  const leftTilt = computeSlopeFootTilt(input.leftFoot.normal, actorYaw, maxTilt);
  const rightTilt = computeSlopeFootTilt(input.rightFoot.normal, actorYaw, maxTilt);

  return {
    pelvisDrop: pelvisDrop * w,
    leftHipDeltaX: leftIK.hipAngle * leftBendWeight * w,
    leftKneeDeltaX: leftIK.kneeAngle * leftBendWeight * w,
    leftFootPitch: leftTilt.pitch * w,
    leftFootRoll: leftTilt.roll * w,
    rightHipDeltaX: rightIK.hipAngle * rightBendWeight * w,
    rightKneeDeltaX: rightIK.kneeAngle * rightBendWeight * w,
    rightFootPitch: rightTilt.pitch * w,
    rightFootRoll: rightTilt.roll * w,
  };
}

const _ikEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _ikQuat = new THREE.Quaternion();

function addBoneEuler(
  rig: CanonicalRig,
  name: keyof CanonicalRig['bones'],
  rx: number,
  ry: number,
  rz: number,
): void {
  const bone = rig.bones[name];
  if (!bone || (Math.abs(rx) < 1e-5 && Math.abs(ry) < 1e-5 && Math.abs(rz) < 1e-5)) return;
  _ikEuler.set(rx, ry, rz, 'YXZ');
  _ikQuat.setFromEuler(_ikEuler);
  bone.quaternion.multiply(_ikQuat);
}

/**
 * Applies analytical foot-ground IK adjustments directly onto a CanonicalRig.
 * Safe to invoke every frame after base locomotion pose evaluation and before inertialization.
 */
export function applyFootGroundIKToRig(
  rig: CanonicalRig,
  input: FootGroundIKInput,
  actorYaw = 0,
): FootGroundIKResult {
  const res = computeFootGroundIK(input, actorYaw);
  if (input.weight <= 1e-4) return res;

  rig.bones.hips.position.y -= res.pelvisDrop;
  addBoneEuler(rig, 'upperLeg.L', res.leftHipDeltaX, 0, 0);
  addBoneEuler(rig, 'lowerLeg.L', res.leftKneeDeltaX, 0, 0);
  addBoneEuler(rig, 'foot.L', res.leftFootPitch, 0, res.leftFootRoll);

  addBoneEuler(rig, 'upperLeg.R', res.rightHipDeltaX, 0, 0);
  addBoneEuler(rig, 'lowerLeg.R', res.rightKneeDeltaX, 0, 0);
  addBoneEuler(rig, 'foot.R', res.rightFootPitch, 0, res.rightFootRoll);

  return res;
}
