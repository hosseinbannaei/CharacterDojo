import * as THREE from 'three';
import type { CanonicalRig } from '../rig/canonicalRig';
import type { CanonicalBoneName, ProceduralMotionConfig } from '../schema/characterSchema';
import { evaluateProceduralMotion, resetRigToRest } from './proceduralMotion';
import { applyFootGroundIKToRig, type FootIKSample } from './footGroundIK';
import {
  applyEnvironmentReactivityToRig,
  createEnvironmentReactivityState,
  type EnvironmentReactivityState,
} from './environmentReactivity';

export const REFERENCE_MOTION_METRICS = {
  walkStanceFraction: 0.62,
  runStanceFraction: 0.34,
  walkStrideToHeight: 0.86,
  runStrideToHeight: 1.28,
  meleeAnticipation: 0.32,
  meleeActive: 0.18,
  meleeRecovery: 0.50,
  dodgeBurst: 0.45,
  dodgeRecovery: 0.55,
} as const;

export type PersonalityId = 'poised' | 'spry' | 'stoic';

export interface PersonalityProfile {
  id: PersonalityId;
  label: string;
  torsoLean: number;
  chestOpen: number;
  shoulderDrop: number;
  bounceScale: number;
  strideScale: number;
  armSwingScale: number;
  headTilt: number;
  stanceWidthOffset: number;
  tempoScale: number;
}

export const PERSONALITY_PROFILES: Record<PersonalityId, PersonalityProfile> = {
  poised: {
    id: 'poised',
    label: 'Poised',
    torsoLean: -0.04,
    chestOpen: 0.08,
    shoulderDrop: 0.02,
    bounceScale: 0.72,
    strideScale: 1.0,
    armSwingScale: 0.85,
    headTilt: 0.02,
    stanceWidthOffset: -0.04,
    tempoScale: 0.96,
  },
  spry: {
    id: 'spry',
    label: 'Spry',
    torsoLean: 0.1,
    chestOpen: 0.04,
    shoulderDrop: -0.02,
    bounceScale: 1.32,
    strideScale: 1.12,
    armSwingScale: 1.25,
    headTilt: -0.05,
    stanceWidthOffset: 0.06,
    tempoScale: 1.18,
  },
  stoic: {
    id: 'stoic',
    label: 'Stoic',
    torsoLean: 0.02,
    chestOpen: -0.05,
    shoulderDrop: 0.05,
    bounceScale: 0.45,
    strideScale: 0.9,
    armSwingScale: 0.6,
    headTilt: 0.0,
    stanceWidthOffset: 0.12,
    tempoScale: 0.84,
  },
};

export type ResponsiveMotionAction =
  | 'idle'
  | 'walk'
  | 'run'
  | 'melee'
  | 'cast'
  | 'ranged'
  | 'twitch'
  | 'dodge'
  | 'guard'
  | 'counter'
  | 'hit'
  | 'telegraph'
  | 'jump'
  | 'fall'
  | 'land';

export interface Vec3Input {
  x: number;
  y: number;
  z: number;
}

export type DodgeStyle = 'dive' | 'cartwheel-left' | 'cartwheel-right' | 'backflip';

export interface MotionIntent {
  action?: ResponsiveMotionAction;
  moveSpeed?: number;
  facingYaw?: number;
  lookTarget?: Vec3Input | null;
  actionProgress?: number;
  comboStep?: 0 | 1 | 2 | 3;
  dodgeStyle?: DodgeStyle;
  jumpFlip?: boolean;
  aiming?: boolean;
  aimTarget?: Vec3Input | null;
  aimStrength?: number;
  turnRate?: number;
  blendInstant?: boolean;
}

export interface MotionEnvironment {
  floorHeight?: number;
  floorNormal?: Vec3Input;
  leftFoot?: FootIKSample;
  rightFoot?: FootIKSample;
  leftWallDist?: number;
  rightWallDist?: number;
  frontWallDist?: number;
  ceilingHeight?: number;
  forwardAccel?: number;
  lateralAccel?: number;
  actorHeight?: number;
  worldPos?: Vec3Input;
}

export interface ResponsiveMotionState {
  phase: number;
  distanceTravelled: number;
  time: number;
  actionTime: number;
  prevWorldPos: { x: number; z: number } | null;
  prevQuats?: Partial<Record<CanonicalBoneName, THREE.Quaternion>>;
  prevHipsPos?: THREE.Vector3 | null;
  prevAction?: ResponsiveMotionAction | null;
  envState?: EnvironmentReactivityState;
}

export function createResponsiveMotionState(): ResponsiveMotionState {
  return {
    phase: 0,
    distanceTravelled: 0,
    time: 0,
    actionTime: 0,
    prevWorldPos: null,
    prevQuats: {},
    prevHipsPos: null,
    prevAction: null,
  };
}

const SNAPPY_ACTIONS = new Set<ResponsiveMotionAction>([
  'melee',
  'dodge',
  'hit',
  'counter',
  'jump',
  'land',
]);

function getBlendLambda(action: ResponsiveMotionAction): number {
  return SNAPPY_ACTIONS.has(action) ? 28 : 14;
}

const _euler = new THREE.Euler();
const _deltaQ = new THREE.Quaternion();
const _targetQ = new THREE.Quaternion();
const _footPosL = new THREE.Vector3();
const _footPosR = new THREE.Vector3();
const _headPos = new THREE.Vector3();
const _chestPos = new THREE.Vector3();

function multiplyBoneDelta(
  rig: CanonicalRig,
  boneName: CanonicalBoneName,
  rx: number,
  ry: number,
  rz: number,
): void {
  const bone = rig.bones[boneName];
  if (!bone) return;
  _euler.set(rx, ry, rz, 'XYZ');
  _deltaQ.setFromEuler(_euler);
  bone.quaternion.multiply(_deltaQ);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeAngle(angle: number): number {
  let a = (angle + Math.PI) % (Math.PI * 2);
  if (a <= 0) a += Math.PI * 2;
  return a - Math.PI;
}

function computeSlopePitch(
  normal: Vec3Input | undefined,
  facingYaw: number,
): number {
  if (!normal) return 0;
  const ny = Math.max(1e-4, normal.y);
  const fx = Math.sin(facingYaw);
  const fz = Math.cos(facingYaw);
  // Project floor normal onto actor's forward axis.
  // An uphill slope (+Z up) has normal tilted toward -Z (nz < 0), requiring dorsiflexion (-X).
  const nForward = normal.x * fx + normal.z * fz;
  return Math.atan2(nForward, ny);
}

function evalDodgePose(rig: CanonicalRig, p: number, style: DodgeStyle = 'dive'): void {
  const cp = clamp(p, 0, 1);
  const eased = cp < 0.5 ? 2 * cp * cp : 1 - Math.pow(-2 * cp + 2, 2) / 2;
  const arc = Math.sin(cp * Math.PI);

  if (style === 'backflip') {
    const pitch = -eased * Math.PI * 2;
    rig.bones.hips.position.y = rig.restPositions.hips.y + 0.52 * arc;
    multiplyBoneDelta(rig, 'hips', pitch, 0, 0);
    multiplyBoneDelta(rig, 'spine', 0.28 * arc, 0, 0);
    multiplyBoneDelta(rig, 'chest', 0.22 * arc, 0, 0);
    multiplyBoneDelta(rig, 'head', 0.35 * arc, 0, 0);
    multiplyBoneDelta(rig, 'upperLeg.L', -1.25 * arc, 0, 0.14 * arc);
    multiplyBoneDelta(rig, 'lowerLeg.L', 1.65 * arc, 0, 0);
    multiplyBoneDelta(rig, 'upperLeg.R', -1.08 * arc, 0, -0.14 * arc);
    multiplyBoneDelta(rig, 'lowerLeg.R', 1.48 * arc, 0, 0);
    multiplyBoneDelta(rig, 'upperArm.L', -1.45 * arc, 0, -0.45 * arc);
    multiplyBoneDelta(rig, 'lowerArm.L', -0.95 * arc, 0, 0);
    multiplyBoneDelta(rig, 'upperArm.R', -1.45 * arc, 0, 0.45 * arc);
    multiplyBoneDelta(rig, 'lowerArm.R', -0.95 * arc, 0, 0);
    return;
  }

  if (style === 'cartwheel-left' || style === 'cartwheel-right') {
    const dir = style === 'cartwheel-left' ? -1 : 1;
    const roll = dir * eased * Math.PI * 2;
    rig.bones.hips.position.y = rig.restPositions.hips.y + 0.42 * arc;
    multiplyBoneDelta(rig, 'hips', 0.18 * arc, dir * 0.28 * arc, roll);
    multiplyBoneDelta(rig, 'spine', 0.22 * arc, dir * 0.18 * arc, 0);
    multiplyBoneDelta(rig, 'chest', 0.14 * arc, -dir * 0.15 * arc, 0);
    multiplyBoneDelta(rig, 'head', -0.18 * arc, -dir * 0.22 * arc, 0);
    multiplyBoneDelta(rig, 'upperLeg.L', -0.58 * arc, 0, 0.46 * arc);
    multiplyBoneDelta(rig, 'lowerLeg.L', 0.65 * arc, 0, 0);
    multiplyBoneDelta(rig, 'upperLeg.R', 0.42 * arc, 0, -0.46 * arc);
    multiplyBoneDelta(rig, 'lowerLeg.R', 0.55 * arc, 0, 0);
    multiplyBoneDelta(rig, 'upperArm.L', -0.45 * arc, 0, -1.35 * arc);
    multiplyBoneDelta(rig, 'lowerArm.L', -0.35 * arc, 0, 0);
    multiplyBoneDelta(rig, 'upperArm.R', -0.45 * arc, 0, 1.35 * arc);
    multiplyBoneDelta(rig, 'lowerArm.R', -0.35 * arc, 0, 0);
    return;
  }

  // Forward 360° dive-roll somersault
  const pitch = eased * Math.PI * 2;
  rig.bones.hips.position.y = rig.restPositions.hips.y + 0.34 * arc - 0.16 * (1 - arc) * (cp > 0.72 ? 1 : 0);
  multiplyBoneDelta(rig, 'hips', pitch, 0.12 * arc, -0.16 * arc);
  multiplyBoneDelta(rig, 'spine', 0.45 * arc, 0, 0);
  multiplyBoneDelta(rig, 'chest', 0.35 * arc, 0, 0);
  multiplyBoneDelta(rig, 'head', 0.42 * arc, 0, 0);
  multiplyBoneDelta(rig, 'upperLeg.L', -1.28 * arc, 0, 0.14 * arc);
  multiplyBoneDelta(rig, 'lowerLeg.L', 1.72 * arc, 0, 0);
  multiplyBoneDelta(rig, 'upperLeg.R', -1.16 * arc, 0, -0.14 * arc);
  multiplyBoneDelta(rig, 'lowerLeg.R', 1.6 * arc, 0, 0);
  multiplyBoneDelta(rig, 'upperArm.L', -1.05 * arc, 0.25 * arc, -0.48 * arc);
  multiplyBoneDelta(rig, 'lowerArm.L', -1.25 * arc, 0, 0);
  multiplyBoneDelta(rig, 'upperArm.R', -1.05 * arc, -0.25 * arc, 0.48 * arc);
  multiplyBoneDelta(rig, 'lowerArm.R', -1.25 * arc, 0, 0);
}

function evalTelegraphPose(rig: CanonicalRig, p: number): void {
  const cp = clamp(p, 0, 1);
  // Dramatic coiled windup that ramps quickly into a held tension peak
  const coil = 0.78 + 0.22 * Math.sin(cp * Math.PI * 0.5);
  const pulse = Math.sin(cp * Math.PI * 4) * 0.025;

  // Deep crouch drop
  rig.bones.hips.position.y = rig.restPositions.hips.y - 0.26 * coil;
  multiplyBoneDelta(rig, 'hips', 0.22 * coil, -0.42 * coil, -0.06 * coil);
  // Torso twisted far back to wind up the strike
  multiplyBoneDelta(rig, 'spine', 0.2 * coil + pulse, -0.38 * coil, -0.08 * coil);
  multiplyBoneDelta(rig, 'chest', 0.16 * coil + pulse, -0.52 * coil, -0.12 * coil);
  multiplyBoneDelta(rig, 'head', -0.32 * coil, 0.76 * coil, 0.06 * coil);

  // Coiled lunge stance
  multiplyBoneDelta(rig, 'upperLeg.L', -0.58 * coil, 0, 0.18 * coil);
  multiplyBoneDelta(rig, 'lowerLeg.L', 0.86 * coil, 0, 0);
  multiplyBoneDelta(rig, 'upperLeg.R', 0.44 * coil, 0, -0.16 * coil);
  multiplyBoneDelta(rig, 'lowerLeg.R', 0.62 * coil, 0, 0);

  // Right arm cocked high behind the head
  multiplyBoneDelta(rig, 'upperArm.R', -2.25 * coil, -0.68 * coil, 0.82 * coil);
  multiplyBoneDelta(rig, 'lowerArm.R', -0.92 * coil, 0, 0);
  // Left arm tucked low across chest for counterbalance
  multiplyBoneDelta(rig, 'upperArm.L', -0.55 * coil, 0.62 * coil, -0.38 * coil);
  multiplyBoneDelta(rig, 'lowerArm.L', -1.05 * coil, 0, 0);
}

function evalMeleeComboPose(rig: CanonicalRig, step: 1 | 2 | 3, p: number): void {
  const cp = clamp(p, 0, 1);
  // Fast anticipation -> snappy active slash -> crisp follow-through
  let swing = 0;
  if (cp < 0.22) {
    swing = -Math.sin((cp / 0.22) * Math.PI * 0.5);
  } else if (cp < 0.58) {
    const u = (cp - 0.22) / 0.36;
    swing = -1 + 2 * (1 - Math.pow(1 - u, 3));
  } else {
    const u = (cp - 0.58) / 0.42;
    swing = 1 - 0.45 * (u * u);
  }
  const active = cp >= 0.22 ? Math.sin(clamp((cp - 0.22) / 0.78, 0, 1) * Math.PI) : 0;

  if (step === 1) {
    // Step 1: Crisp right-to-left horizontal slash
    rig.bones.hips.position.y = rig.restPositions.hips.y - 0.14 * Math.max(0.25, active);
    multiplyBoneDelta(rig, 'hips', 0.12, -0.28 * swing, 0);
    multiplyBoneDelta(rig, 'spine', 0.14, 0.42 * swing, 0);
    multiplyBoneDelta(rig, 'chest', 0.1, 0.62 * swing, -0.08 * swing);
    multiplyBoneDelta(rig, 'head', -0.18, -0.55 * swing, 0);

    multiplyBoneDelta(rig, 'upperLeg.L', -0.42, 0, 0.16);
    multiplyBoneDelta(rig, 'lowerLeg.L', 0.64, 0, 0);
    multiplyBoneDelta(rig, 'upperLeg.R', 0.3, 0, -0.14);
    multiplyBoneDelta(rig, 'lowerLeg.R', 0.42, 0, 0);

    multiplyBoneDelta(rig, 'upperArm.R', -1.25, 0.95 * swing, 0.55 - 0.35 * swing);
    multiplyBoneDelta(rig, 'lowerArm.R', -0.35 - 0.3 * (1 - active), 0, 0);
    multiplyBoneDelta(rig, 'upperArm.L', -0.48, -0.32 * swing, -0.42);
    multiplyBoneDelta(rig, 'lowerArm.L', -0.92, 0, 0);
  } else if (step === 2) {
    // Step 2: Rising left-to-right cross-slash
    rig.bones.hips.position.y = rig.restPositions.hips.y - 0.18 * (1 - 0.5 * active);
    multiplyBoneDelta(rig, 'hips', 0.16 - 0.12 * active, 0.24 * swing, 0.06 * swing);
    multiplyBoneDelta(rig, 'spine', 0.18 - 0.24 * active, -0.38 * swing, 0.12 * swing);
    multiplyBoneDelta(rig, 'chest', 0.1 - 0.28 * active, -0.58 * swing, 0.14 * swing);
    multiplyBoneDelta(rig, 'head', -0.14 + 0.1 * active, 0.48 * swing, -0.06 * swing);

    multiplyBoneDelta(rig, 'upperLeg.L', -0.32, 0, 0.18);
    multiplyBoneDelta(rig, 'lowerLeg.L', 0.5, 0, 0);
    multiplyBoneDelta(rig, 'upperLeg.R', -0.46, 0, -0.18);
    multiplyBoneDelta(rig, 'lowerLeg.R', 0.68, 0, 0);

    multiplyBoneDelta(rig, 'upperArm.L', -0.65 - 1.15 * (0.5 + 0.5 * swing), -0.92 * swing, -0.48);
    multiplyBoneDelta(rig, 'lowerArm.L', -0.4, 0, 0);
    multiplyBoneDelta(rig, 'upperArm.R', -0.82 - 0.65 * (0.5 + 0.5 * swing), 0.72 * swing, 0.42);
    multiplyBoneDelta(rig, 'lowerArm.R', -0.58, 0, 0);
  } else {
    // Step 3: Leaping spin/overhead finisher with wide torso twist and snappy follow-through
    const leap = Math.sin(clamp((cp - 0.12) / 0.62, 0, 1) * Math.PI);
    const spinYaw = cp < 0.15 ? -0.9 * (cp / 0.15) : -0.9 + 2.15 * clamp((cp - 0.15) / 0.6, 0, 1);
    const overhead = cp < 0.35 ? -2.2 * (cp / 0.35) : -2.2 + 2.65 * clamp((cp - 0.35) / 0.4, 0, 1);

    rig.bones.hips.position.y = rig.restPositions.hips.y + 0.24 * leap - 0.16 * (1 - leap);
    multiplyBoneDelta(rig, 'hips', 0.22 * active, spinYaw * 0.65, 0);
    multiplyBoneDelta(rig, 'spine', 0.3 * active, spinYaw * 0.55, -0.1 * swing);
    multiplyBoneDelta(rig, 'chest', 0.34 * active, spinYaw * 0.75, -0.12 * swing);
    multiplyBoneDelta(rig, 'head', -0.3 * active, -spinYaw * 0.45, 0);

    multiplyBoneDelta(rig, 'upperLeg.L', -0.64 * Math.max(0.3, leap), 0, 0.2);
    multiplyBoneDelta(rig, 'lowerLeg.L', 0.96 * Math.max(0.3, leap), 0, 0);
    multiplyBoneDelta(rig, 'upperLeg.R', 0.48 * Math.max(0.3, leap), 0, -0.18);
    multiplyBoneDelta(rig, 'lowerLeg.R', 0.72 * Math.max(0.3, leap), 0, 0);

    multiplyBoneDelta(rig, 'upperArm.R', overhead, -0.38 * swing, 0.46);
    multiplyBoneDelta(rig, 'lowerArm.R', -0.32, 0, 0);
    multiplyBoneDelta(rig, 'upperArm.L', overhead * 0.85, 0.42 * swing, -0.46);
    multiplyBoneDelta(rig, 'lowerArm.L', -0.38, 0, 0);
  }
}

function applyUpperBodyGunAimLayer(
  rig: CanonicalRig,
  aimTarget: Vec3Input | null | undefined,
  facingYaw: number,
  aimStrength: number,
): void {
  if (!aimTarget) return;
  const w = clamp(aimStrength, 0, 1);
  if (w <= 1e-4) return;

  rig.rootGroup.updateMatrixWorld(true);
  rig.bones.chest.getWorldPosition(_chestPos);

  const dx = aimTarget.x - _chestPos.x;
  const dy = aimTarget.y - _chestPos.y;
  const dz = aimTarget.z - _chestPos.z;
  const horiz = Math.hypot(dx, dz);
  if (horiz < 1e-4) return;

  const worldYaw = Math.atan2(dx, dz);
  const relYaw = clamp(normalizeAngle(worldYaw - facingYaw), -1.25, 1.25);
  const pitch = clamp(-Math.atan2(dy, horiz), -0.65, 0.65);

  // Rotate chest, head, and BOTH arms forward toward aimTarget while leaving hips/legs/feet untouched
  multiplyBoneDelta(rig, 'chest', pitch * 0.25 * w, relYaw * 0.45 * w, 0);
  multiplyBoneDelta(rig, 'head', pitch * 0.55 * w, relYaw * 0.55 * w, 0);

  const armPitch = (-Math.PI * 0.48 + pitch * 0.85) * w;
  const armYaw = relYaw * 0.35 * w;
  multiplyBoneDelta(rig, 'upperArm.R', armPitch, armYaw, 0.14 * w);
  multiplyBoneDelta(rig, 'lowerArm.R', -0.18 * w, 0, 0);
  multiplyBoneDelta(rig, 'upperArm.L', armPitch, armYaw, -0.14 * w);
  multiplyBoneDelta(rig, 'lowerArm.L', -0.18 * w, 0, 0);
}

function evalGuardPose(rig: CanonicalRig, t: number): void {
  const breath = Math.sin(t * 2.4) * 0.015;
  rig.bones.hips.position.y = rig.restPositions.hips.y - 0.08 + breath * 0.3;
  multiplyBoneDelta(rig, 'hips', 0.08, -0.22, 0);
  multiplyBoneDelta(rig, 'spine', 0.14 + breath, 0.12, 0);
  multiplyBoneDelta(rig, 'chest', 0.16 + breath, 0.18, 0);
  multiplyBoneDelta(rig, 'head', -0.24, -0.08, 0);

  multiplyBoneDelta(rig, 'upperLeg.L', -0.24, 0, 0.14);
  multiplyBoneDelta(rig, 'lowerLeg.L', 0.38, 0, 0);
  multiplyBoneDelta(rig, 'upperLeg.R', 0.2, 0, -0.14);
  multiplyBoneDelta(rig, 'lowerLeg.R', 0.32, 0, 0);

  // Arms raised tight in front of torso/face
  multiplyBoneDelta(rig, 'upperArm.L', -1.05, 0.42, -0.25);
  multiplyBoneDelta(rig, 'lowerArm.L', -1.15, 0, 0);
  multiplyBoneDelta(rig, 'upperArm.R', -1.1, -0.38, 0.25);
  multiplyBoneDelta(rig, 'lowerArm.R', -1.1, 0, 0);
}

function evalCounterPose(rig: CanonicalRig, p: number): void {
  const snap = Math.sin(clamp(p, 0, 1) * Math.PI);
  rig.bones.hips.position.y = rig.restPositions.hips.y - 0.1;
  multiplyBoneDelta(rig, 'hips', 0.12, 0.32 * snap, 0);
  multiplyBoneDelta(rig, 'spine', 0.18, 0.28 * snap, 0);
  multiplyBoneDelta(rig, 'chest', 0.2, 0.38 * snap, -0.08 * snap);
  multiplyBoneDelta(rig, 'head', -0.22, -0.52 * snap, 0);

  multiplyBoneDelta(rig, 'upperLeg.L', -0.36, 0, 0.16);
  multiplyBoneDelta(rig, 'lowerLeg.L', 0.56, 0, 0);
  multiplyBoneDelta(rig, 'upperLeg.R', 0.26, 0, -0.14);
  multiplyBoneDelta(rig, 'lowerLeg.R', 0.36, 0, 0);

  multiplyBoneDelta(rig, 'upperArm.R', -1.25 * snap, -0.45 * snap, 0.32);
  multiplyBoneDelta(rig, 'lowerArm.R', -0.45, 0, 0);
  multiplyBoneDelta(rig, 'upperArm.L', 0.32 * snap, 0, -0.4);
  multiplyBoneDelta(rig, 'lowerArm.L', -0.75, 0, 0);
}

function evalHitPose(rig: CanonicalRig, p: number): void {
  const recoil = Math.exp(-clamp(p, 0, 1) * 3.5);
  rig.bones.hips.position.y = rig.restPositions.hips.y - 0.05 * recoil;
  multiplyBoneDelta(rig, 'hips', -0.12 * recoil, -0.1 * recoil, 0.08 * recoil);
  multiplyBoneDelta(rig, 'spine', -0.24 * recoil, -0.12 * recoil, 0.1 * recoil);
  multiplyBoneDelta(rig, 'chest', -0.28 * recoil, -0.16 * recoil, 0.12 * recoil);
  multiplyBoneDelta(rig, 'head', -0.3 * recoil, 0.2 * recoil, 0.15 * recoil);

  multiplyBoneDelta(rig, 'upperLeg.L', -0.12 * recoil, 0, 0.1);
  multiplyBoneDelta(rig, 'lowerLeg.L', 0.22 * recoil, 0, 0);
  multiplyBoneDelta(rig, 'upperLeg.R', 0.18 * recoil, 0, -0.1);
  multiplyBoneDelta(rig, 'lowerLeg.R', 0.26 * recoil, 0, 0);

  multiplyBoneDelta(rig, 'upperArm.L', -0.35 * recoil, 0, -0.42 * recoil);
  multiplyBoneDelta(rig, 'upperArm.R', -0.28 * recoil, 0, 0.42 * recoil);
}

function evalJumpPose(rig: CanonicalRig, p: number, flip = false): void {
  const cp = clamp(p, 0, 1);
  const tuck = Math.sin(cp * Math.PI * 0.5);
  const arc = Math.sin(cp * Math.PI);

  if (flip) {
    const eased = cp < 0.5 ? 2 * cp * cp : 1 - Math.pow(-2 * cp + 2, 2) / 2;
    rig.bones.hips.position.y = rig.restPositions.hips.y + 0.32 * arc;
    multiplyBoneDelta(rig, 'hips', eased * Math.PI * 2, 0.12 * arc, 0);
    multiplyBoneDelta(rig, 'spine', 0.42 * arc, 0, 0);
    multiplyBoneDelta(rig, 'chest', 0.36 * arc, 0, 0);
    multiplyBoneDelta(rig, 'head', 0.38 * arc, 0, 0);
    multiplyBoneDelta(rig, 'upperLeg.R', -1.32 * arc, 0, -0.1 * arc);
    multiplyBoneDelta(rig, 'lowerLeg.R', 1.72 * arc, 0, 0);
    multiplyBoneDelta(rig, 'upperLeg.L', -1.2 * arc, 0, 0.1 * arc);
    multiplyBoneDelta(rig, 'lowerLeg.L', 1.62 * arc, 0, 0);
    multiplyBoneDelta(rig, 'upperArm.L', -1.15 * arc, 0, -0.52 * arc);
    multiplyBoneDelta(rig, 'lowerArm.L', -1.1 * arc, 0, 0);
    multiplyBoneDelta(rig, 'upperArm.R', -1.15 * arc, 0, 0.52 * arc);
    multiplyBoneDelta(rig, 'lowerArm.R', -1.1 * arc, 0, 0);
    return;
  }

  // Parkour vault leap: coiled knee drive, angled athletic lean, soaring trailing leg, wide arm sweep
  rig.bones.hips.position.y = rig.restPositions.hips.y + 0.28 * (0.35 + 0.65 * tuck);
  multiplyBoneDelta(rig, 'hips', 0.26 * tuck, -0.16 * tuck, 0.08 * tuck);
  multiplyBoneDelta(rig, 'spine', 0.28 * tuck, 0.18 * tuck, -0.06 * tuck);
  multiplyBoneDelta(rig, 'chest', 0.18 * tuck, 0.2 * tuck, 0);
  multiplyBoneDelta(rig, 'head', -0.32 * tuck, -0.12 * tuck, 0);

  multiplyBoneDelta(rig, 'upperLeg.R', -1.28 * tuck, 0, -0.12 * tuck);
  multiplyBoneDelta(rig, 'lowerLeg.R', 1.62 * tuck, 0, 0);
  multiplyBoneDelta(rig, 'foot.R', -0.35 * tuck, 0, 0);

  multiplyBoneDelta(rig, 'upperLeg.L', 0.46 * tuck, 0, 0.12 * tuck);
  multiplyBoneDelta(rig, 'lowerLeg.L', 0.58 * tuck, 0, 0);
  multiplyBoneDelta(rig, 'foot.L', 0.42 * tuck, 0, 0);

  multiplyBoneDelta(rig, 'upperArm.L', -1.08 * tuck, 0.15 * tuck, -0.58 * tuck);
  multiplyBoneDelta(rig, 'lowerArm.L', -0.92 * tuck, 0, 0);
  multiplyBoneDelta(rig, 'upperArm.R', 0.58 * tuck, -0.15 * tuck, 0.58 * tuck);
  multiplyBoneDelta(rig, 'lowerArm.R', -0.68 * tuck, 0, 0);
}

function evalFallPose(rig: CanonicalRig, p: number): void {
  const cp = clamp(p, 0, 1);
  const settle = 0.65 + 0.35 * Math.sin(cp * Math.PI * 0.5);

  // Controlled mid-air extension with slight float lift
  rig.bones.hips.position.y = rig.restPositions.hips.y + 0.14;
  multiplyBoneDelta(rig, 'hips', -0.06 * settle, 0, 0);
  multiplyBoneDelta(rig, 'spine', 0.08 * settle, 0, 0);
  multiplyBoneDelta(rig, 'chest', 0.06 * settle, 0, 0);
  multiplyBoneDelta(rig, 'head', 0.14 * settle, 0, 0);

  // Legs slightly parted and extended downward ready to absorb landing
  multiplyBoneDelta(rig, 'upperLeg.L', -0.18 * settle, 0, 0.14 * settle);
  multiplyBoneDelta(rig, 'lowerLeg.L', 0.28 * settle, 0, 0);
  multiplyBoneDelta(rig, 'upperLeg.R', -0.26 * settle, 0, -0.14 * settle);
  multiplyBoneDelta(rig, 'lowerLeg.R', 0.42 * settle, 0, 0);
  multiplyBoneDelta(rig, 'foot.L', 0.18 * settle, 0, 0);
  multiplyBoneDelta(rig, 'foot.R', 0.14 * settle, 0, 0);

  // Arms slightly raised outward for mid-air balance
  multiplyBoneDelta(rig, 'upperArm.L', -0.34 * settle, 0, -0.68 * settle);
  multiplyBoneDelta(rig, 'lowerArm.L', -0.45 * settle, 0, 0);
  multiplyBoneDelta(rig, 'upperArm.R', -0.28 * settle, 0, 0.68 * settle);
  multiplyBoneDelta(rig, 'lowerArm.R', -0.42 * settle, 0, 0);
}

function evalLandPose(rig: CanonicalRig, p: number): void {
  const cp = clamp(p, 0, 1);
  // Crisp knee-bend compression recoil that peaks quickly and recovers
  const recoil = Math.sin(Math.pow(cp, 0.65) * Math.PI);

  rig.bones.hips.position.y = rig.restPositions.hips.y - 0.24 * recoil;
  multiplyBoneDelta(rig, 'hips', 0.18 * recoil, 0, 0);
  multiplyBoneDelta(rig, 'spine', 0.26 * recoil, 0, 0);
  multiplyBoneDelta(rig, 'chest', 0.18 * recoil, 0, 0);
  multiplyBoneDelta(rig, 'head', -0.32 * recoil, 0, 0);

  multiplyBoneDelta(rig, 'upperLeg.L', -0.62 * recoil, 0, 0.14 * recoil);
  multiplyBoneDelta(rig, 'lowerLeg.L', 0.96 * recoil, 0, 0);
  multiplyBoneDelta(rig, 'upperLeg.R', -0.58 * recoil, 0, -0.14 * recoil);
  multiplyBoneDelta(rig, 'lowerLeg.R', 0.92 * recoil, 0, 0);

  multiplyBoneDelta(rig, 'upperArm.L', -0.42 * recoil, 0, -0.38 * recoil);
  multiplyBoneDelta(rig, 'lowerArm.L', -0.75 * recoil, 0, 0);
  multiplyBoneDelta(rig, 'upperArm.R', -0.42 * recoil, 0, 0.38 * recoil);
  multiplyBoneDelta(rig, 'lowerArm.R', -0.75 * recoil, 0, 0);
}

function applyTurnBank(rig: CanonicalRig, turnRate: number | undefined): void {
  if (!turnRate || Math.abs(turnRate) < 1e-4) return;
  const clamped = clamp(turnRate, -6, 6);
  const norm = clamped / 6;

  // Subtle athletic torso/spine/head bank & yaw lead when rotating
  multiplyBoneDelta(rig, 'hips', 0, norm * 0.06, -norm * 0.06);
  multiplyBoneDelta(rig, 'spine', 0, norm * 0.14, -norm * 0.12);
  multiplyBoneDelta(rig, 'chest', 0, norm * 0.18, -norm * 0.1);
  multiplyBoneDelta(rig, 'head', 0, norm * 0.16, norm * 0.05);
}

function applyPersonalityOffsets(rig: CanonicalRig, personality: PersonalityProfile): void {
  multiplyBoneDelta(rig, 'spine', personality.torsoLean * 0.6, 0, 0);
  multiplyBoneDelta(rig, 'chest', personality.torsoLean * 0.4 - personality.chestOpen * 0.5, 0, 0);
  multiplyBoneDelta(rig, 'head', -personality.torsoLean * 0.5, 0, personality.headTilt);
  multiplyBoneDelta(rig, 'shoulder.L', 0, 0, -personality.shoulderDrop);
  multiplyBoneDelta(rig, 'shoulder.R', 0, 0, personality.shoulderDrop);
  if (personality.stanceWidthOffset !== 0) {
    multiplyBoneDelta(rig, 'upperLeg.L', 0, 0, personality.stanceWidthOffset);
    multiplyBoneDelta(rig, 'upperLeg.R', 0, 0, -personality.stanceWidthOffset);
  }
}

function applyLookTargetGaze(
  rig: CanonicalRig,
  lookTarget: Vec3Input | null | undefined,
  facingYaw: number,
): void {
  if (!lookTarget) return;
  rig.rootGroup.updateMatrixWorld(true);
  rig.bones.head.getWorldPosition(_headPos);
  rig.bones.chest.getWorldPosition(_chestPos);

  const dx = lookTarget.x - _headPos.x;
  const dy = lookTarget.y - _headPos.y;
  const dz = lookTarget.z - _headPos.z;
  const horiz = Math.hypot(dx, dz);
  if (horiz < 1e-4) return;

  const worldYaw = Math.atan2(dx, dz);
  const relYaw = clamp(normalizeAngle(worldYaw - facingYaw), -1.15, 1.15);
  const pitch = clamp(-Math.atan2(dy, horiz), -0.55, 0.55);

  multiplyBoneDelta(rig, 'chest', pitch * 0.25, relYaw * 0.3, 0);
  multiplyBoneDelta(rig, 'head', pitch * 0.75, relYaw * 0.7, 0);
}

/**
 * Evaluates stride-locked, terrain-aware, personality-driven procedural motion on `rig`.
 */
export function evaluateResponsiveMotion(
  rig: CanonicalRig,
  cfg: ProceduralMotionConfig,
  intent: MotionIntent,
  env: MotionEnvironment,
  personality: PersonalityProfile,
  state: ResponsiveMotionState,
  dt: number,
): ResponsiveMotionState {
  const safeDt = Math.max(0, dt);
  const action = intent.action ?? cfg.activeState;
  const actorHeight = env.actorHeight ?? 1.82;
  const floorHeight = env.floorHeight ?? 0;
  const facingYaw = intent.facingYaw ?? rig.rootGroup.rotation.y;

  // Stride-locked phase accumulation from horizontal travel distance
  let deltaDist = 0;
  if (env.worldPos) {
    if (state.prevWorldPos) {
      deltaDist = Math.hypot(
        env.worldPos.x - state.prevWorldPos.x,
        env.worldPos.z - state.prevWorldPos.z,
      );
    }
    state.prevWorldPos = { x: env.worldPos.x, z: env.worldPos.z };
  }
  if (deltaDist === 0 && (intent.moveSpeed ?? 0) > 0) {
    deltaDist = (intent.moveSpeed ?? 0) * safeDt;
  }

  const isRun = action === 'run';
  const strideRatio = isRun
    ? REFERENCE_MOTION_METRICS.runStrideToHeight
    : REFERENCE_MOTION_METRICS.walkStrideToHeight;
  const strideLength = Math.max(0.2, actorHeight * strideRatio * personality.strideScale);

  state.distanceTravelled += deltaDist;
  const rawPhaseDelta = (deltaDist / strideLength) * Math.PI * 2;
  const clampedPhaseDelta = clamp(rawPhaseDelta, 0, Math.PI * 1.5);
  state.phase = (state.phase + clampedPhaseDelta) % (Math.PI * 2);
  state.time += safeDt * personality.tempoScale;
  state.actionTime += safeDt;

  // Evaluate base procedural motion using stride-locked time for locomotion
  const isLocomotion = action === 'walk' || action === 'run';
  const isCustomPose =
    action === 'dodge' ||
    action === 'guard' ||
    action === 'counter' ||
    action === 'hit' ||
    action === 'telegraph' ||
    action === 'jump' ||
    action === 'fall' ||
    action === 'land';
  const isComboMelee =
    action === 'melee' &&
    (intent.comboStep === 1 || intent.comboStep === 2 || intent.comboStep === 3);

  const baseCfg: ProceduralMotionConfig = {
    ...cfg,
    activeState: isCustomPose || isComboMelee ? 'idle' : action,
    walk: {
      ...cfg.walk,
      stride: cfg.walk.stride * personality.strideScale,
      bounce: cfg.walk.bounce * personality.bounceScale,
      armSwing: cfg.walk.armSwing * personality.armSwingScale,
    },
    run: {
      ...cfg.run,
      stride: cfg.run.stride * personality.strideScale,
      armPump: cfg.run.armPump * personality.armSwingScale,
    },
  };

  if (isCustomPose) {
    resetRigToRest(rig);
    const p = intent.actionProgress ?? (state.actionTime % 1);
    if (action === 'dodge') evalDodgePose(rig, p, intent.dodgeStyle ?? 'dive');
    else if (action === 'guard') evalGuardPose(rig, state.time);
    else if (action === 'counter') evalCounterPose(rig, p);
    else if (action === 'telegraph') evalTelegraphPose(rig, p);
    else if (action === 'jump') evalJumpPose(rig, p, Boolean(intent.jumpFlip));
    else if (action === 'fall') evalFallPose(rig, p);
    else if (action === 'land') evalLandPose(rig, p);
    else evalHitPose(rig, p);
  } else if (isComboMelee && intent.comboStep) {
    resetRigToRest(rig);
    const p = intent.actionProgress ?? (state.actionTime % 1);
    evalMeleeComboPose(rig, intent.comboStep, p);
  } else if (action === 'melee' && intent.actionProgress !== undefined) {
    // Frame-accurate combat sync: map combatSim normalized progress (0..1) directly to attack cycle
    const p = clamp(intent.actionProgress, 0, 0.999);
    const attackRate = Math.max(0.01, baseCfg.attack.speed * 1.15);
    evaluateProceduralMotion(rig, baseCfg, p / attackRate);
  } else {
    const evalTime = isLocomotion
      ? state.phase / Math.max(0.01, (isRun ? baseCfg.run.speed * 6.8 : baseCfg.walk.speed * 4.2))
      : state.time;
    evaluateProceduralMotion(rig, baseCfg, evalTime);
  }

  // Personality posture offsets
  applyPersonalityOffsets(rig, personality);

  // Athletic torso/spine/head bank & lead during turning
  applyTurnBank(rig, intent.turnRate);

  // Analytical slope ankle pitch or full Two-Bone Foot Ground IK when foot samples are supplied
  const isAirborne = action === 'jump' || action === 'fall' || action === 'dodge';
  if (!isAirborne && env.leftFoot && env.rightFoot) {
    applyFootGroundIKToRig(
      rig,
      {
        centerFloorHeight: floorHeight,
        leftFoot: env.leftFoot,
        rightFoot: env.rightFoot,
        gaitPhase: state.phase,
        weight: 1.0,
      },
      facingYaw,
    );
  } else {
    const slopePitch = computeSlopePitch(env.floorNormal, facingYaw);
    if (Math.abs(slopePitch) > 1e-4) {
      multiplyBoneDelta(rig, 'foot.L', slopePitch, 0, 0);
      multiplyBoneDelta(rig, 'foot.R', slopePitch, 0, 0);
    }
  }

  // Mafia 2-style environment proximity reactivity & inertial weight-shift lean
  if (
    env.leftWallDist !== undefined ||
    env.rightWallDist !== undefined ||
    env.frontWallDist !== undefined ||
    env.ceilingHeight !== undefined ||
    env.forwardAccel !== undefined ||
    env.lateralAccel !== undefined
  ) {
    const envState = state.envState ?? (state.envState = createEnvironmentReactivityState());
    applyEnvironmentReactivityToRig(
      rig,
      {
        leftWallDist: env.leftWallDist,
        rightWallDist: env.rightWallDist,
        frontWallDist: env.frontWallDist,
        ceilingHeight: env.ceilingHeight,
        forwardAccel: env.forwardAccel,
        lateralAccel: env.lateralAccel,
        moveSpeed: intent.moveSpeed,
        actorHeight,
        airborne: isAirborne,
      },
      envState,
      safeDt,
    );
  }

  // Look-target gaze tracking (head + chest)
  applyLookTargetGaze(rig, intent.lookTarget, facingYaw);

  // Upper-body dual-pistol gun aim layer (leaves hips/legs/feet stride-locked)
  if (intent.aiming && intent.aimTarget) {
    applyUpperBodyGunAimLayer(rig, intent.aimTarget, facingYaw, intent.aimStrength ?? 1);
  }

  // Hip height lock so planted (lowest) foot stays flush on floorHeight (skipped when airborne/flipping)
  rig.rootGroup.updateMatrixWorld(true);
  if (action !== 'jump' && action !== 'fall' && action !== 'dodge') {
    rig.bones['foot.L'].getWorldPosition(_footPosL);
    rig.bones['foot.R'].getWorldPosition(_footPosR);
    const plantedFootY = Math.min(_footPosL.y, _footPosR.y);
    rig.bones.hips.position.y += floorHeight - plantedFootY;
  }

  // Inertialized per-bone quaternion SLERP & hip Y damping
  const prevQuats = state.prevQuats ?? (state.prevQuats = {});
  const hasPrevPose = Object.keys(prevQuats).length > 0;
  const shouldBlend = safeDt > 0 && !intent.blendInstant && hasPrevPose;
  const alpha = shouldBlend ? 1 - Math.exp(-getBlendLambda(action) * safeDt) : 1;

  for (const boneName of Object.keys(rig.bones) as CanonicalBoneName[]) {
    const bone = rig.bones[boneName];
    if (!bone) continue;
    const prevQ = prevQuats[boneName];
    if (shouldBlend && prevQ) {
      _targetQ.copy(bone.quaternion);
      bone.quaternion.copy(prevQ).slerp(_targetQ, alpha);
    }
    if (prevQ) {
      prevQ.copy(bone.quaternion);
    } else {
      prevQuats[boneName] = bone.quaternion.clone();
    }
  }

  if (shouldBlend && state.prevHipsPos) {
    rig.bones.hips.position.lerpVectors(state.prevHipsPos, rig.bones.hips.position, alpha);
  }
  if (state.prevHipsPos) {
    state.prevHipsPos.copy(rig.bones.hips.position);
  } else {
    state.prevHipsPos = rig.bones.hips.position.clone();
  }
  state.prevAction = action;

  rig.rootGroup.updateMatrixWorld(true);
  if (action !== 'jump' && action !== 'fall' && action !== 'dodge') {
    rig.bones['foot.L'].getWorldPosition(_footPosL);
    rig.bones['foot.R'].getWorldPosition(_footPosR);
    const plantedFootY = Math.min(_footPosL.y, _footPosR.y);
    rig.bones.hips.position.y += floorHeight - plantedFootY;
    rig.rootGroup.updateMatrixWorld(true);
  }

  return state;
}
