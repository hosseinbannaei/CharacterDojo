import * as THREE from 'three';
import type { EvaluatedAnatomy } from './anatomyBuilder';
import type { CanonicalRig } from '../rig/canonicalRig';
import type { MotionState } from '../schema/characterSchema';

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();

function setBoneLocalDelta(
  anatomy: EvaluatedAnatomy,
  boneName: string,
  rx: number,
  ry: number,
  rz: number,
  order: THREE.EulerOrder = 'XYZ',
): void {
  const b = anatomy.boneByName.get(boneName);
  if (!b) return;
  const idx = anatomy.bones.indexOf(b);
  if (idx < 0) return;
  _e.set(rx, ry, rz, order);
  _q.setFromEuler(_e);
  b.quaternion.copy(anatomy.boneRestLocalQuats[idx]).multiply(_q);
}

/**
 * Rotate a bone so its rest direction toward its child points along a desired target direction
 * in character world space — guarantees rock-solid arm/leg poses regardless of rest A-pose angle!
 */
function aimBoneTowardWorldDir(
  anatomy: EvaluatedAnatomy,
  boneName: string,
  childName: string,
  desiredWorldDir: THREE.Vector3,
  slerpAlpha = 1.0,
): void {
  const bone = anatomy.boneByName.get(boneName);
  const child = anatomy.boneByName.get(childName);
  if (!bone || !child) return;

  bone.updateWorldMatrix(true, false);
  const bWorldPos = _vA;
  const cWorldPos = _vB;
  bone.getWorldPosition(bWorldPos);
  child.getWorldPosition(cWorldPos);

  const curDir = cWorldPos.sub(bWorldPos).normalize();
  const targetDir = _vC.copy(desiredWorldDir).normalize();
  if (curDir.lengthSq() < 1e-6 || targetDir.lengthSq() < 1e-6) return;

  _q.setFromUnitVectors(curDir, targetDir);
  if (slerpAlpha < 1.0) {
    _q2.identity().slerp(_q, slerpAlpha);
  } else {
    _q2.copy(_q);
  }

  // Convert world delta rotation to bone's local space
  const parentWorldQ = new THREE.Quaternion();
  if (bone.parent) {
    bone.parent.getWorldQuaternion(parentWorldQ);
  }
  const boneWorldQ = new THREE.Quaternion();
  bone.getWorldQuaternion(boneWorldQ);
  const newWorldQ = _q2.multiply(boneWorldQ);
  bone.quaternion.copy(parentWorldQ.invert().multiply(newWorldQ));
  bone.updateWorldMatrix(false, true);
}

export function resetAnatomyPose(anatomy: EvaluatedAnatomy): void {
  for (let i = 0; i < anatomy.bones.length; i++) {
    anatomy.bones[i].quaternion.copy(anatomy.boneRestLocalQuats[i]);
    anatomy.bones[i].position.copy(anatomy.boneRestLocalPos[i]);
  }
  anatomy.rootBone.updateMatrixWorld(true);
}

/**
 * Natural finger curl articulation for all 5 fingers on either hand.
 */
function applyFingerPose(
  anatomy: EvaluatedAnatomy,
  side: 'l' | 'r',
  mode: 'relaxed' | 'cast_claw' | 'fist',
  breath = 0,
): void {
  const s = side === 'l' ? 1 : -1;
  const fingers = ['index', 'middle', 'ring', 'pinky'] as const;

  if (mode === 'cast_claw') {
    // Graceful splayed, gently upturned spell-casting fingers matching the Vesper reference!
    const spreadZ: Record<string, number> = { index: 0.22, middle: 0.04, ring: -0.14, pinky: -0.34 };
    const curl1: Record<string, number> = { index: 0.42, middle: 0.56, ring: 0.68, pinky: 0.78 };
    const curl2: Record<string, number> = { index: 0.55, middle: 0.62, ring: 0.68, pinky: 0.72 };
    const curl3: Record<string, number> = { index: 0.38, middle: 0.42, ring: 0.46, pinky: 0.48 };
    for (const f of fingers) {
      setBoneLocalDelta(anatomy, `${f}_01_${side}`, curl1[f] + breath * 0.04, 0, s * spreadZ[f]);
      setBoneLocalDelta(anatomy, `${f}_02_${side}`, curl2[f], 0, 0);
      setBoneLocalDelta(anatomy, `${f}_03_${side}`, curl3[f], 0, 0);
    }
    setBoneLocalDelta(anatomy, `thumb_01_${side}`, 0.22, s * 0.32, s * -0.45);
    setBoneLocalDelta(anatomy, `thumb_02_${side}`, 0.32, 0, 0);
    setBoneLocalDelta(anatomy, `thumb_03_${side}`, 0.25, 0, 0);
  } else if (mode === 'fist') {
    for (const f of fingers) {
      setBoneLocalDelta(anatomy, `${f}_01_${side}`, 1.25, 0, 0);
      setBoneLocalDelta(anatomy, `${f}_02_${side}`, 1.45, 0, 0);
      setBoneLocalDelta(anatomy, `${f}_03_${side}`, 1.1, 0, 0);
    }
    setBoneLocalDelta(anatomy, `thumb_01_${side}`, 0.65, 0, s * 0.3);
    setBoneLocalDelta(anatomy, `thumb_02_${side}`, 0.75, 0, 0);
  } else {
    // Graceful, relaxed, slightly curled fashion hand
    const c = [0.18, 0.28, 0.38, 0.48];
    fingers.forEach((f, idx) => {
      setBoneLocalDelta(anatomy, `${f}_01_${side}`, c[idx] + breath * 0.02, 0, s * (idx - 1.5) * -0.04);
      setBoneLocalDelta(anatomy, `${f}_02_${side}`, c[idx] * 0.9, 0, 0);
      setBoneLocalDelta(anatomy, `${f}_03_${side}`, c[idx] * 0.55, 0, 0);
    });
    setBoneLocalDelta(anatomy, `thumb_01_${side}`, 0.14, s * 0.15, s * -0.14);
    setBoneLocalDelta(anatomy, `thumb_02_${side}`, 0.16, 0, 0);
    setBoneLocalDelta(anatomy, `thumb_03_${side}`, 0.10, 0, 0);
  }
}

/**
 * Ground character feet (or high-heel ball + stiletto tip) strictly onto y = 0.
 */
function groundHeelsToZero(anatomy: EvaluatedAnatomy, heelHeight: number): void {
  const pelvis = anatomy.boneByName.get('pelvis');
  if (!pelvis) return;
  anatomy.rootBone.updateMatrixWorld(true);
  const footL = anatomy.boneByName.get('foot_l');
  const footR = anatomy.boneByName.get('foot_r');
  const ballL = anatomy.boneByName.get('ball_l');
  const ballR = anatomy.boneByName.get('ball_r');
  const p = new THREE.Vector3();
  let lowestY = Infinity;
  for (const b of [ballL, ballR]) {
    if (!b) continue;
    b.getWorldPosition(p);
    // Ball joint is ~2.2cm above bare toe bottom
    lowestY = Math.min(lowestY, p.y - 0.022);
  }
  for (const b of [footL, footR]) {
    if (!b) continue;
    b.getWorldPosition(p);
    // Heel bottom sits at ankle height minus heel drop
    const ankleToFloor = Math.max(0.055, heelHeight + 0.025);
    lowestY = Math.min(lowestY, p.y - ankleToFloor);
  }
  if (Number.isFinite(lowestY)) {
    pelvis.position.y -= lowestY;
    anatomy.rootBone.updateMatrixWorld(true);
  }
}

/**
 * Apply high-heel plantarflexion on ankle and counter-extension on ball/toes.
 */
function applyHighHeelFootPitch(anatomy: EvaluatedAnatomy, heelHeight: number): void {
  if (heelHeight < 0.01) return;
  const pitch = Math.min(0.68, heelHeight * 5.8);
  setBoneLocalDelta(anatomy, 'foot_l', pitch, 0, 0);
  setBoneLocalDelta(anatomy, 'foot_r', pitch, 0, 0);
  setBoneLocalDelta(anatomy, 'ball_l', -pitch * 0.92, 0, 0);
  setBoneLocalDelta(anatomy, 'ball_r', -pitch * 0.92, 0, 0);
}

/**
 * Apply the iconic reference-matching Vesper casting pose (contrapposto stance,
 * slightly crossed front leg in pointed stilettos, raised right hand casting blood
 * energy, relaxed left arm by hip, head tilted with knowing side-eye confidence).
 */
export function applyVesperCastPose(
  anatomy: EvaluatedAnatomy,
  heelHeight: number,
  time = 0,
): void {
  resetAnatomyPose(anatomy);
  const breath = Math.sin(time * 2.0) * 0.022;
  const sway = Math.sin(time * 1.1) * 0.015;

  // Pelvis & spine S-curve contrapposto (hip shifted subtly right / viewer's left!)
  setBoneLocalDelta(anatomy, 'pelvis', 0.02, 0.12 + sway * 0.4, -0.078);
  setBoneLocalDelta(anatomy, 'spine_01', -0.02 + breath * 0.35, -0.05, 0.045);
  setBoneLocalDelta(anatomy, 'spine_02', -0.02 + breath * 0.5, -0.05, 0.040);
  setBoneLocalDelta(anatomy, 'spine_03', -0.02 + breath * 0.65, -0.03, 0.022);
  setBoneLocalDelta(anatomy, 'neck_01', 0.08 - breath * 0.3, -0.04, -0.025);
  // Confident slightly downward chin tilt + subtle side-eye turn toward camera
  setBoneLocalDelta(anatomy, 'head', 0.15 + breath * 0.2, 0.08, -0.065 + sway * 0.3);

  // Subtle clavicle lift on casting side (character's right arm = viewer's left!)
  setBoneLocalDelta(anatomy, 'clavicle_r', 0, 0, -0.04);
  setBoneLocalDelta(anatomy, 'clavicle_l', 0, 0, 0.02);

  // Legs: sleek crossed-ankle runway stance matching the reference image!
  aimBoneTowardWorldDir(anatomy, 'thigh_r', 'calf_r', new THREE.Vector3(-0.04, -0.98, -0.07));
  aimBoneTowardWorldDir(anatomy, 'calf_r', 'foot_r', new THREE.Vector3(0.08, -0.96, -0.14));
  aimBoneTowardWorldDir(anatomy, 'thigh_l', 'calf_l', new THREE.Vector3(-0.10, -0.96, 0.17));
  aimBoneTowardWorldDir(anatomy, 'calf_l', 'foot_l', new THREE.Vector3(-0.08, -0.96, 0.12));

  // High-heel foot pitch & slight outward angle
  applyHighHeelFootPitch(anatomy, heelHeight);
  setBoneLocalDelta(anatomy, 'foot_r', Math.min(0.65, heelHeight * 5.4), -0.42, 0.05);
  setBoneLocalDelta(anatomy, 'foot_l', Math.min(0.68, heelHeight * 5.8), 0.15, -0.04);

  // RIGHT ARM (viewer's left): graceful S-curve raised hand casting blood blades
  aimBoneTowardWorldDir(
    anatomy,
    'upperarm_r',
    'lowerarm_r',
    new THREE.Vector3(-0.68, -0.62 + breath * 0.4, 0.20),
  );
  aimBoneTowardWorldDir(
    anatomy,
    'lowerarm_r',
    'hand_r',
    new THREE.Vector3(-0.56, 0.78 + breath * 0.6, 0.24),
  );
  setBoneLocalDelta(anatomy, 'hand_r', -0.42, 0.22, 0.20);
  applyFingerPose(anatomy, 'r', 'cast_claw', breath);

  // LEFT ARM (viewer's right): relaxed elegantly close to outer thigh
  aimBoneTowardWorldDir(
    anatomy,
    'upperarm_l',
    'lowerarm_l',
    new THREE.Vector3(0.11, -0.98, 0.02),
  );
  aimBoneTowardWorldDir(
    anatomy,
    'lowerarm_l',
    'hand_l',
    new THREE.Vector3(0.05, -0.94, 0.26),
  );
  setBoneLocalDelta(anatomy, 'hand_l', 0.18, 0.0, -0.10);
  applyFingerPose(anatomy, 'l', 'relaxed', breath);

  groundHeelsToZero(anatomy, heelHeight);
}

/**
 * Elegant neutral contrapposto showcase pose.
 */
export function applyContrappostoPose(
  anatomy: EvaluatedAnatomy,
  heelHeight: number,
  time = 0,
): void {
  resetAnatomyPose(anatomy);
  const breath = Math.sin(time * 1.8) * 0.018;
  setBoneLocalDelta(anatomy, 'pelvis', 0.02, 0.08, -0.07);
  setBoneLocalDelta(anatomy, 'spine_01', -0.01 + breath * 0.3, -0.03, 0.04);
  setBoneLocalDelta(anatomy, 'spine_02', -0.02 + breath * 0.5, -0.04, 0.03);
  setBoneLocalDelta(anatomy, 'spine_03', -0.01 + breath * 0.6, 0, 0.015);
  setBoneLocalDelta(anatomy, 'head', 0.04, 0.05, -0.04);

  aimBoneTowardWorldDir(anatomy, 'thigh_r', 'calf_r', new THREE.Vector3(-0.04, -0.99, -0.04));
  aimBoneTowardWorldDir(anatomy, 'calf_r', 'foot_r', new THREE.Vector3(0.02, -0.99, -0.08));
  aimBoneTowardWorldDir(anatomy, 'thigh_l', 'calf_l', new THREE.Vector3(0.03, -0.97, 0.16));
  aimBoneTowardWorldDir(anatomy, 'calf_l', 'foot_l', new THREE.Vector3(-0.02, -0.98, 0.06));
  applyHighHeelFootPitch(anatomy, heelHeight);

  aimBoneTowardWorldDir(anatomy, 'upperarm_r', 'lowerarm_r', new THREE.Vector3(-0.18, -0.96, 0.03));
  aimBoneTowardWorldDir(anatomy, 'lowerarm_r', 'hand_r', new THREE.Vector3(-0.10, -0.93, 0.22));
  aimBoneTowardWorldDir(anatomy, 'upperarm_l', 'lowerarm_l', new THREE.Vector3(0.18, -0.96, 0.03));
  aimBoneTowardWorldDir(anatomy, 'lowerarm_l', 'hand_l', new THREE.Vector3(0.10, -0.93, 0.22));
  applyFingerPose(anatomy, 'l', 'relaxed', breath);
  applyFingerPose(anatomy, 'r', 'relaxed', breath);
  groundHeelsToZero(anatomy, heelHeight);
}

/**
 * Transfer CharacterDojo's CanonicalRig animation (idle/walk/run/melee/cast/ranged/twitch)
 * onto the 53-bone MPFB2 skeleton so Playtest & Editor share 100% live motion!
 */
export function syncAnatomyFromCanonicalRig(
  anatomy: EvaluatedAnatomy,
  rig: CanonicalRig,
  heelHeight: number,
  motionState: MotionState,
  preferredStaticPose: 'rest' | 'contrapposto' | 'vesper_cast',
  time: number,
): void {
  // In editor idle with vesper_cast / contrapposto selected, show the full signature stance!
  if (motionState === 'idle' && preferredStaticPose === 'vesper_cast') {
    applyVesperCastPose(anatomy, heelHeight, time);
    return;
  }
  if (motionState === 'idle' && preferredStaticPose === 'contrapposto') {
    applyContrappostoPose(anatomy, heelHeight, time);
    return;
  }
  if (motionState === 'idle' && preferredStaticPose === 'rest') {
    resetAnatomyPose(anatomy);
    applyHighHeelFootPitch(anatomy, heelHeight);
    applyFingerPose(anatomy, 'l', 'relaxed');
    applyFingerPose(anatomy, 'r', 'relaxed');
    groundHeelsToZero(anatomy, heelHeight);
    return;
  }

  // Extract relative delta rotations from CanonicalRig bones
  const boneDelta = (name: keyof CanonicalRig['bones']): THREE.Quaternion => {
    const b = rig.bones[name];
    const r = rig.restQuaternions[name];
    return r.clone().invert().multiply(b.quaternion);
  };

  resetAnatomyPose(anatomy);

  const applyDeltaQ = (mpfbName: string, dq: THREE.Quaternion, weight = 1.0) => {
    const b = anatomy.boneByName.get(mpfbName);
    if (!b) return;
    const idx = anatomy.bones.indexOf(b);
    if (idx < 0) return;
    _q.identity().slerp(dq, weight);
    b.quaternion.copy(anatomy.boneRestLocalQuats[idx]).multiply(_q);
  };

  applyDeltaQ('pelvis', boneDelta('hips'), 1.0);
  const spineD = boneDelta('spine');
  const chestD = boneDelta('chest');
  applyDeltaQ('spine_01', spineD, 0.55);
  applyDeltaQ('spine_02', spineD, 0.45);
  applyDeltaQ('spine_03', chestD, 1.0);
  applyDeltaQ('neck_01', boneDelta('neck'), 0.65);
  applyDeltaQ('head', boneDelta('head'), 1.0);

  applyDeltaQ('clavicle_l', boneDelta('shoulder.L'), 0.6);
  applyDeltaQ('clavicle_r', boneDelta('shoulder.R'), 0.6);
  applyDeltaQ('upperarm_l', boneDelta('upperArm.L'), 1.0);
  applyDeltaQ('upperarm_r', boneDelta('upperArm.R'), 1.0);
  applyDeltaQ('lowerarm_l', boneDelta('lowerArm.L'), 1.0);
  applyDeltaQ('lowerarm_r', boneDelta('lowerArm.R'), 1.0);
  applyDeltaQ('hand_l', boneDelta('hand.L'), 1.0);
  applyDeltaQ('hand_r', boneDelta('hand.R'), 1.0);

  applyDeltaQ('thigh_l', boneDelta('upperLeg.L'), 1.0);
  applyDeltaQ('thigh_r', boneDelta('upperLeg.R'), 1.0);
  applyDeltaQ('calf_l', boneDelta('lowerLeg.L'), 1.0);
  applyDeltaQ('calf_r', boneDelta('lowerLeg.R'), 1.0);
  applyDeltaQ('foot_l', boneDelta('foot.L'), 0.6);
  applyDeltaQ('foot_r', boneDelta('foot.R'), 0.6);

  // Subtle vertical hip bob from canonical rig
  const pelvis = anatomy.boneByName.get('pelvis');
  if (pelvis) {
    const hipYDelta = rig.bones.hips.position.y - rig.restPositions.hips.y;
    pelvis.position.y += hipYDelta;
    pelvis.position.x += rig.bones.hips.position.x - rig.restPositions.hips.x;
  }

  applyHighHeelFootPitch(anatomy, heelHeight);
  const fMode = motionState === 'cast' ? 'cast_claw' : motionState === 'melee' ? 'fist' : 'relaxed';
  applyFingerPose(anatomy, 'l', motionState === 'cast' ? 'relaxed' : fMode);
  applyFingerPose(anatomy, 'r', fMode);

  groundHeelsToZero(anatomy, heelHeight);
}
