import * as THREE from 'three';
import type { CanonicalRig } from '../rig/canonicalRig';
import type { CanonicalBoneName, ProceduralMotionConfig } from '../schema/characterSchema';

// Deterministic smooth multi-harmonic signal (from ProceduralFactory's smoothNoise)
export function smoothSignal(seed: number, t: number): number {
  const s1 = Math.sin(t * 1.0 + seed * 1.7);
  const s2 = Math.sin(t * 2.13 + seed * 3.1) * 0.5;
  const s3 = Math.sin(t * 3.77 + seed * 5.3) * 0.25;
  return (s1 + s2 + s3) / 1.75;
}

const _euler = new THREE.Euler();
const _deltaQ = new THREE.Quaternion();

function applyBoneDelta(
  rig: CanonicalRig,
  boneName: CanonicalBoneName,
  rx: number,
  ry: number,
  rz: number,
): void {
  const bone = rig.bones[boneName];
  const rest = rig.restQuaternions[boneName];
  if (!bone || !rest) return;
  _euler.set(rx, ry, rz, 'XYZ');
  _deltaQ.setFromEuler(_euler);
  bone.quaternion.copy(rest).multiply(_deltaQ);
}

export function resetRigToRest(rig: CanonicalRig): void {
  for (const name of Object.keys(rig.bones) as CanonicalBoneName[]) {
    rig.bones[name].quaternion.copy(rig.restQuaternions[name]);
    rig.bones[name].position.copy(rig.restPositions[name]);
  }
}

export function evaluateProceduralMotion(
  rig: CanonicalRig,
  cfg: ProceduralMotionConfig,
  rawTime: number,
): void {
  const t = cfg.quantizeHz > 0 ? Math.floor(rawTime * cfg.quantizeHz) / cfg.quantizeHz : rawTime;
  resetRigToRest(rig);

  switch (cfg.activeState) {
    case 'idle':
      evalIdle(rig, cfg, t);
      break;
    case 'walk':
      evalWalk(rig, cfg, t);
      break;
    case 'run':
      evalRun(rig, cfg, t);
      break;
    case 'melee':
      evalMelee(rig, cfg, t);
      break;
    case 'cast':
      evalCast(rig, cfg, t);
      break;
    case 'ranged':
      evalRanged(rig, cfg, t);
      break;
    case 'twitch':
      evalTwitch(rig, cfg, t);
      break;
  }
}

function evalIdle(rig: CanonicalRig, cfg: ProceduralMotionConfig, t: number): void {
  const { breathing, sway, stanceWidth, armRelax } = cfg.idle;
  const breath = Math.sin(t * 2.1) * 0.045 * breathing + Math.sin(t * 4.2) * 0.012 * breathing;
  const hipSway = smoothSignal(1.2, t * 0.9) * 0.03 * sway;
  const headDrift = smoothSignal(4.7, t * 0.7) * 0.06 * sway;

  rig.bones.hips.position.y = rig.restPositions.hips.y + Math.sin(t * 2.1) * 0.012 * breathing;
  rig.bones.hips.position.x = hipSway * 0.5;
  applyBoneDelta(rig, 'hips', 0, hipSway * 0.6, hipSway * 0.35);
  applyBoneDelta(rig, 'spine', breath * 0.4, 0, -hipSway * 0.25);
  applyBoneDelta(rig, 'chest', breath * 0.8, 0, 0);
  applyBoneDelta(rig, 'head', -breath * 0.35, headDrift, headDrift * 0.25);

  const legSpread = (stanceWidth - 1.0) * 0.14;
  applyBoneDelta(rig, 'upperLeg.L', -0.04, 0, 0.04 + legSpread);
  applyBoneDelta(rig, 'upperLeg.R', -0.04, 0, -0.04 - legSpread);
  applyBoneDelta(rig, 'lowerLeg.L', 0.08, 0, 0);
  applyBoneDelta(rig, 'lowerLeg.R', 0.08, 0, 0);

  applyBoneDelta(rig, 'upperArm.L', 0.05 * armRelax, 0, -0.08 * armRelax + breath * 0.5);
  applyBoneDelta(rig, 'upperArm.R', 0.05 * armRelax, 0, 0.08 * armRelax - breath * 0.5);
  applyBoneDelta(rig, 'lowerArm.L', -0.22 * armRelax, 0, 0);
  applyBoneDelta(rig, 'lowerArm.R', -0.22 * armRelax, 0, 0);
}

function evalWalk(rig: CanonicalRig, cfg: ProceduralMotionConfig, t: number): void {
  const { speed, stride, bounce, armSwing, lean } = cfg.walk;
  const phase = t * speed * 4.2;
  const sinP = Math.sin(phase);
  const cosP = Math.cos(phase);

  // Double-frequency vertical bob: peak at Passing (cosP = ±1), dip at Heel Strike / Toe-Off (sinP = ±1)
  const legDrop = Math.max(0, 1 - Math.cos(Math.abs(sinP) * 0.52 * stride));
  const hipDrop = legDrop * rig.restPositions.hips.y * 0.45;
  const bob = (Math.abs(cosP) - 1) * 0.022 * bounce;
  rig.bones.hips.position.y = rig.restPositions.hips.y + 0.002 - Math.max(hipDrop, -bob);
  rig.bones.hips.position.x = cosP * 0.025;

  applyBoneDelta(rig, 'hips', lean * 0.3, sinP * 0.09 * stride, cosP * 0.04);
  applyBoneDelta(rig, 'spine', lean * 0.5, -sinP * 0.06 * stride, -cosP * 0.03);
  applyBoneDelta(rig, 'chest', lean * 0.4, -sinP * 0.12 * stride, 0);
  applyBoneDelta(rig, 'head', -lean * 0.4, sinP * 0.05, 0);

  // Legs (L/R 180 deg out of phase)
  const legAmp = 0.52 * stride;
  const lLeg = sinP * legAmp;
  const rLeg = -sinP * legAmp;
  const lKnee = Math.max(0, -cosP) * 0.72 * stride + 0.1;
  const rKnee = Math.max(0, cosP) * 0.72 * stride + 0.1;

  // Ankle pitch: dorsiflex (-X, toes up) on heel strike (leg < 0), flat at passing, plantarflex (+X) on toe-off (leg > 0)
  applyBoneDelta(rig, 'upperLeg.L', lLeg, 0, 0.03);
  applyBoneDelta(rig, 'lowerLeg.L', lKnee, 0, 0);
  applyBoneDelta(rig, 'foot.L', lLeg * 0.35 - lKnee * 0.25, 0, 0);

  applyBoneDelta(rig, 'upperLeg.R', rLeg, 0, -0.03);
  applyBoneDelta(rig, 'lowerLeg.R', rKnee, 0, 0);
  applyBoneDelta(rig, 'foot.R', rLeg * 0.35 - rKnee * 0.25, 0, 0);

  // Counter-swinging arms
  const armAmp = 0.48 * armSwing;
  applyBoneDelta(rig, 'upperArm.L', -sinP * armAmp, 0, -0.06);
  applyBoneDelta(rig, 'lowerArm.L', -0.25 - Math.max(0, -sinP) * 0.3 * armSwing, 0, 0);

  applyBoneDelta(rig, 'upperArm.R', sinP * armAmp, 0, 0.06);
  applyBoneDelta(rig, 'lowerArm.R', -0.25 - Math.max(0, sinP) * 0.3 * armSwing, 0, 0);
}

function evalRun(rig: CanonicalRig, cfg: ProceduralMotionConfig, t: number): void {
  const { speed, stride, forwardLean, armPump, armsBack } = cfg.run;
  const phase = t * speed * 6.8;
  const sinP = Math.sin(phase);
  const cosP = Math.cos(phase);

  const bob = Math.abs(sinP) * 0.085;
  rig.bones.hips.position.y = rig.restPositions.hips.y - 0.06 + bob;

  applyBoneDelta(rig, 'hips', forwardLean * 0.4, sinP * 0.14 * stride, cosP * 0.05);
  applyBoneDelta(rig, 'spine', forwardLean * 0.7, -sinP * 0.1 * stride, 0);
  applyBoneDelta(rig, 'chest', forwardLean * 0.6, -sinP * 0.16 * stride, 0);
  applyBoneDelta(rig, 'head', -forwardLean * 0.7, sinP * 0.06, 0);

  const legAmp = 0.85 * stride;
  const lLeg = sinP * legAmp;
  const rLeg = -sinP * legAmp;
  const lKnee = Math.max(0, -cosP) * 1.15 * stride + 0.18;
  const rKnee = Math.max(0, cosP) * 1.15 * stride + 0.18;

  applyBoneDelta(rig, 'upperLeg.L', lLeg, 0, 0.04);
  applyBoneDelta(rig, 'lowerLeg.L', lKnee, 0, 0);
  applyBoneDelta(rig, 'foot.L', -lLeg * 0.35 - lKnee * 0.25, 0, 0);

  applyBoneDelta(rig, 'upperLeg.R', rLeg, 0, -0.04);
  applyBoneDelta(rig, 'lowerLeg.R', rKnee, 0, 0);
  applyBoneDelta(rig, 'foot.R', -rLeg * 0.35 - rKnee * 0.25, 0, 0);

  if (armsBack) {
    applyBoneDelta(rig, 'upperArm.L', -0.75 - sinP * 0.12, 0, 0.18);
    applyBoneDelta(rig, 'upperArm.R', -0.75 + sinP * 0.12, 0, -0.18);
    applyBoneDelta(rig, 'lowerArm.L', -0.25, 0, 0);
    applyBoneDelta(rig, 'lowerArm.R', -0.25, 0, 0);
  } else {
    const pump = 0.78 * armPump;
    applyBoneDelta(rig, 'upperArm.L', -sinP * pump, 0, -0.08);
    applyBoneDelta(rig, 'lowerArm.L', -1.05 - Math.max(0, -sinP) * 0.35, 0, 0);
    applyBoneDelta(rig, 'upperArm.R', sinP * pump, 0, 0.08);
    applyBoneDelta(rig, 'lowerArm.R', -1.05 - Math.max(0, sinP) * 0.35, 0, 0);
  }
}

function evalMelee(rig: CanonicalRig, cfg: ProceduralMotionConfig, t: number): void {
  const { speed, windup, power, torsoTwist } = cfg.attack;
  // Normalized 0..1 attack cycle
  const p = (t * speed * 1.15) % 1;
  let swing = 0; // -1 = windup, +1 = follow-through
  if (p < windup) {
    const u = p / windup;
    swing = -Math.sin(u * Math.PI * 0.5);
  } else if (p < windup + 0.22) {
    const u = (p - windup) / 0.22;
    swing = -1 + 2.1 * (1 - Math.pow(1 - u, 3));
  } else {
    const u = (p - (windup + 0.22)) / (1 - (windup + 0.22));
    swing = 1.1 * Math.cos(u * Math.PI * 0.5);
  }

  // Combat stance
  rig.bones.hips.position.y = rig.restPositions.hips.y - 0.07;
  applyBoneDelta(rig, 'hips', 0.08, -swing * 0.32 * torsoTwist, 0);
  applyBoneDelta(rig, 'spine', 0.12, -swing * 0.25 * torsoTwist, 0);
  applyBoneDelta(rig, 'chest', 0.15, -swing * 0.42 * torsoTwist, swing * 0.1);
  applyBoneDelta(rig, 'head', -0.15, swing * 0.35 * torsoTwist, 0);

  // Staggered combat legs
  applyBoneDelta(rig, 'upperLeg.L', -0.28, 0, 0.12);
  applyBoneDelta(rig, 'lowerLeg.L', 0.42, 0, 0);
  applyBoneDelta(rig, 'upperLeg.R', 0.22, 0, -0.12);
  applyBoneDelta(rig, 'lowerLeg.R', 0.30, 0, 0);

  // Weapon arm (Right) heavy slash arc
  applyBoneDelta(rig, 'upperArm.R', -0.85 * power + swing * 0.95 * power, swing * 0.65, 0.45 - swing * 0.55);
  applyBoneDelta(rig, 'lowerArm.R', -0.55 - Math.max(0, -swing) * 0.45, 0, 0);

  // Off-hand balance (Left)
  applyBoneDelta(rig, 'upperArm.L', 0.25 - swing * 0.35, 0, -0.35);
  applyBoneDelta(rig, 'lowerArm.L', -0.65, 0, 0);
}

function evalCast(rig: CanonicalRig, cfg: ProceduralMotionConfig, t: number): void {
  const { speed, windup, power, torsoTwist } = cfg.attack;
  const p = (t * speed * 0.95) % 1;
  const charge = p < windup ? p / windup : Math.max(0, 1 - (p - windup) / 0.35);
  const thrust = p >= windup && p < windup + 0.45 ? Math.sin(((p - windup) / 0.45) * Math.PI) : 0;

  rig.bones.hips.position.y = rig.restPositions.hips.y - 0.03 + charge * 0.04;
  applyBoneDelta(rig, 'spine', -0.12 * charge + 0.25 * thrust, 0, 0);
  applyBoneDelta(rig, 'chest', -0.18 * charge + 0.3 * thrust, Math.sin(t * 6) * 0.05 * torsoTwist, 0);
  applyBoneDelta(rig, 'head', -0.15 * charge, 0, 0);

  // Both arms raise during charge, then thrust forward
  const raise = charge * 1.1 * power;
  const push = thrust * 1.3 * power;
  applyBoneDelta(rig, 'upperArm.L', -0.6 - raise * 0.7 - push * 0.5, 0.2 * thrust, -0.45 * charge);
  applyBoneDelta(rig, 'upperArm.R', -0.6 - raise * 0.7 - push * 0.5, -0.2 * thrust, 0.45 * charge);
  applyBoneDelta(rig, 'lowerArm.L', -0.85 + thrust * 0.65, 0, 0);
  applyBoneDelta(rig, 'lowerArm.R', -0.85 + thrust * 0.65, 0, 0);
}

function evalRanged(rig: CanonicalRig, cfg: ProceduralMotionConfig, t: number): void {
  const { speed, power } = cfg.attack;
  const cycle = (t * speed * 1.6) % 1;
  const recoil = cycle < 0.2 ? Math.sin((cycle / 0.2) * Math.PI) * 0.25 * power : 0;

  rig.bones.hips.position.y = rig.restPositions.hips.y - 0.06;
  applyBoneDelta(rig, 'hips', 0.05, 0.28, 0);
  applyBoneDelta(rig, 'spine', 0.08 - recoil * 0.3, 0.15, 0);
  applyBoneDelta(rig, 'chest', 0.06 - recoil * 0.4, 0.15, 0);
  applyBoneDelta(rig, 'head', -0.08, -0.45, 0);

  applyBoneDelta(rig, 'upperLeg.L', -0.22, 0, 0.14);
  applyBoneDelta(rig, 'lowerLeg.L', 0.35, 0, 0);
  applyBoneDelta(rig, 'upperLeg.R', 0.22, 0, -0.14);
  applyBoneDelta(rig, 'lowerLeg.R', 0.28, 0, 0);

  // Aiming arms forward
  applyBoneDelta(rig, 'upperArm.R', -1.35 - recoil, -0.15, 0.15);
  applyBoneDelta(rig, 'lowerArm.R', -0.35 + recoil * 0.5, 0, 0);
  applyBoneDelta(rig, 'upperArm.L', -1.15 - recoil * 0.6, 0.45, -0.2);
  applyBoneDelta(rig, 'lowerArm.L', -0.85, 0, 0);
}

/** Deterministic crooked hover/twitch loop for the Broken Shadow starter. */
function evalTwitch(rig: CanonicalRig, _cfg: ProceduralMotionConfig, t: number): void {
  const loop = t % 2.0;
  const hover = Math.sin((loop / 2.0) * Math.PI * 2) * 0.045;
  const snap = Math.pow(Math.max(0, Math.sin(loop * Math.PI * 3.0)), 6);

  rig.bones.hips.position.y = rig.restPositions.hips.y + 0.06 + hover;
  applyBoneDelta(rig, 'hips', 0.06, Math.sin(loop * Math.PI) * 0.14, 0.06);
  applyBoneDelta(rig, 'spine', 0.14, -0.18 + snap * 0.12, -0.14);
  applyBoneDelta(rig, 'chest', 0.18, 0.22 - snap * 0.28, -0.12);
  applyBoneDelta(rig, 'head', -0.22, -0.35 + snap * 0.55, 0.32 - snap * 0.42);

  applyBoneDelta(rig, 'upperLeg.L', 0.18, 0, 0.08);
  applyBoneDelta(rig, 'lowerLeg.L', 0.45, 0, 0);
  applyBoneDelta(rig, 'foot.L', 0.35, 0, 0);
  applyBoneDelta(rig, 'upperLeg.R', -0.12, 0, -0.08);
  applyBoneDelta(rig, 'lowerLeg.R', 0.28, 0, 0);
  applyBoneDelta(rig, 'foot.R', 0.22, 0, 0);

  applyBoneDelta(rig, 'upperArm.L', -0.35 - snap * 0.45, 0.15, -0.45);
  applyBoneDelta(rig, 'lowerArm.L', -0.95 + snap * 0.35, 0, 0);
  applyBoneDelta(rig, 'upperArm.R', 0.28 + snap * 0.22, -0.12, 0.32);
  applyBoneDelta(rig, 'lowerArm.R', -0.55, 0, 0);
}
