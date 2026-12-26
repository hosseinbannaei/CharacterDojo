import * as THREE from 'three';
import type { CanonicalBoneName, ProportionsConfig } from '../schema/characterSchema';

export interface BoneDef {
  name: CanonicalBoneName;
  parent: CanonicalBoneName | null;
  pos: [number, number, number];
  rotZ?: number;
}

export interface SlotBoneTarget {
  axis: [number, number, number];
  length: number;
  thickerAtStart: boolean;
  defaultSkinMode: 'auto' | 'rigid';
}

export const SLOT_BONE_TARGETS: Record<string, SlotBoneTarget> = {
  head: { axis: [0, 1, 0], length: 0.22, thickerAtStart: false, defaultSkinMode: 'rigid' },
  hair: { axis: [0, 1, 0], length: 0.25, thickerAtStart: false, defaultSkinMode: 'rigid' },
  neck: { axis: [0, 1, 0], length: 0.11, thickerAtStart: true, defaultSkinMode: 'rigid' },
  torso: { axis: [0, 1, 0], length: 0.36, thickerAtStart: false, defaultSkinMode: 'auto' },
  pelvis: { axis: [0, 1, 0], length: 0.26, thickerAtStart: true, defaultSkinMode: 'auto' },
  accessory: { axis: [0, 1, 0], length: 0.25, thickerAtStart: false, defaultSkinMode: 'rigid' },
  upperArm: { axis: [0, -1, 0], length: 0.26, thickerAtStart: true, defaultSkinMode: 'auto' },
  lowerArm: { axis: [0, -1, 0], length: 0.23, thickerAtStart: true, defaultSkinMode: 'auto' },
  hand: { axis: [0, -1, 0], length: 0.16, thickerAtStart: true, defaultSkinMode: 'rigid' },
  upperLeg: { axis: [0, -1, 0], length: 0.46, thickerAtStart: true, defaultSkinMode: 'auto' },
  lowerLeg: { axis: [0, -1, 0], length: 0.41, thickerAtStart: true, defaultSkinMode: 'auto' },
  foot: { axis: [0, 0, 1], length: 0.21, thickerAtStart: true, defaultSkinMode: 'rigid' },
};

/**
 * Canonical 19-bone game skeleton (plus root = 20 nodes).
 * No finger bones, no toe bones, no face rig.
 * Y-up, meters-scale (~1.82m tall).
 */
export const CANONICAL_BONE_DEFS: BoneDef[] = [
  { name: 'root', parent: null, pos: [0, 0, 0] },
  { name: 'hips', parent: 'root', pos: [0, 0.96, 0] },
  { name: 'spine', parent: 'hips', pos: [0, 0.14, 0] },
  { name: 'chest', parent: 'spine', pos: [0, 0.22, 0] },
  { name: 'neck', parent: 'chest', pos: [0, 0.22, 0] },
  { name: 'head', parent: 'neck', pos: [0, 0.11, 0] },

  // Left Arm (A-pose ~15 deg outward)
  { name: 'shoulder.L', parent: 'chest', pos: [0.06, 0.17, 0] },
  { name: 'upperArm.L', parent: 'shoulder.L', pos: [0.13, -0.02, 0], rotZ: 0.24 },
  { name: 'lowerArm.L', parent: 'upperArm.L', pos: [0, -0.26, 0] },
  { name: 'hand.L', parent: 'lowerArm.L', pos: [0, -0.23, 0] },

  // Right Arm (A-pose ~15 deg outward)
  { name: 'shoulder.R', parent: 'chest', pos: [-0.06, 0.17, 0] },
  { name: 'upperArm.R', parent: 'shoulder.R', pos: [-0.13, -0.02, 0], rotZ: -0.24 },
  { name: 'lowerArm.R', parent: 'upperArm.R', pos: [0, -0.26, 0] },
  { name: 'hand.R', parent: 'lowerArm.R', pos: [0, -0.23, 0] },

  // Left Leg
  { name: 'upperLeg.L', parent: 'hips', pos: [0.10, -0.04, 0] },
  { name: 'lowerLeg.L', parent: 'upperLeg.L', pos: [0, -0.46, 0] },
  { name: 'foot.L', parent: 'lowerLeg.L', pos: [0, -0.41, 0] },

  // Right Leg
  { name: 'upperLeg.R', parent: 'hips', pos: [-0.10, -0.04, 0] },
  { name: 'lowerLeg.R', parent: 'upperLeg.R', pos: [0, -0.46, 0] },
  { name: 'foot.R', parent: 'lowerLeg.R', pos: [0, -0.41, 0] },
];

export interface CanonicalRig {
  rootGroup: THREE.Group;
  skeleton: THREE.Skeleton;
  bones: Record<CanonicalBoneName, THREE.Bone>;
  restQuaternions: Record<CanonicalBoneName, THREE.Quaternion>;
  restPositions: Record<CanonicalBoneName, THREE.Vector3>;
  baseRestPositions: Record<CanonicalBoneName, THREE.Vector3>;
  skinnedRoot: THREE.Group;
  sockets: Record<string, THREE.Group>;
  helper: THREE.SkeletonHelper;
}

export function createCanonicalRig(): CanonicalRig {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'CharacterRoot';

  const bones = {} as Record<CanonicalBoneName, THREE.Bone>;
  const restQuaternions = {} as Record<CanonicalBoneName, THREE.Quaternion>;
  const restPositions = {} as Record<CanonicalBoneName, THREE.Vector3>;
  const baseRestPositions = {} as Record<CanonicalBoneName, THREE.Vector3>;
  const boneList: THREE.Bone[] = [];

  for (const def of CANONICAL_BONE_DEFS) {
    const bone = new THREE.Bone();
    bone.name = def.name;
    bone.position.set(def.pos[0], def.pos[1], def.pos[2]);
    if (def.rotZ) {
      bone.rotation.z = def.rotZ;
    }
    bone.updateMatrix();
    bones[def.name] = bone;
    restQuaternions[def.name] = bone.quaternion.clone();
    restPositions[def.name] = bone.position.clone();
    baseRestPositions[def.name] = bone.position.clone();
    boneList.push(bone);

    if (def.parent) {
      bones[def.parent].add(bone);
    } else {
      rootGroup.add(bone);
    }
  }

  rootGroup.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(boneList);

  // Create attachment sockets on key bones so modular parts pivot cleanly
  const sockets: Record<string, THREE.Group> = {};
  const socketDefs: Array<{ id: string; bone: CanonicalBoneName; offset: [number, number, number] }> = [
    { id: 'pelvis', bone: 'hips', offset: [0, 0.0, 0] },
    { id: 'torso', bone: 'chest', offset: [0, 0.02, 0] },
    { id: 'neck', bone: 'neck', offset: [0, 0.04, 0] },
    { id: 'head', bone: 'head', offset: [0, 0.10, 0] },
    { id: 'hair', bone: 'head', offset: [0, 0.13, 0] },
    { id: 'faceMask', bone: 'head', offset: [0, 0.10, 0.095] },
    { id: 'accessory', bone: 'chest', offset: [0, 0.12, 0] },
    { id: 'upperArm.L', bone: 'upperArm.L', offset: [0, -0.13, 0] },
    { id: 'upperArm.R', bone: 'upperArm.R', offset: [0, -0.13, 0] },
    { id: 'lowerArm.L', bone: 'lowerArm.L', offset: [0, -0.11, 0] },
    { id: 'lowerArm.R', bone: 'lowerArm.R', offset: [0, -0.11, 0] },
    { id: 'hand.L', bone: 'hand.L', offset: [0, -0.06, 0] },
    { id: 'hand.R', bone: 'hand.R', offset: [0, -0.06, 0] },
    { id: 'weapon.R', bone: 'hand.R', offset: [0, -0.08, 0.04] },
    { id: 'upperLeg.L', bone: 'upperLeg.L', offset: [0, -0.23, 0] },
    { id: 'upperLeg.R', bone: 'upperLeg.R', offset: [0, -0.23, 0] },
    { id: 'lowerLeg.L', bone: 'lowerLeg.L', offset: [0, -0.20, 0] },
    { id: 'lowerLeg.R', bone: 'lowerLeg.R', offset: [0, -0.20, 0] },
    { id: 'foot.L', bone: 'foot.L', offset: [0, -0.04, 0.03] },
    { id: 'foot.R', bone: 'foot.R', offset: [0, -0.04, 0.03] },
  ];

  for (const s of socketDefs) {
    const grp = new THREE.Group();
    grp.name = `socket_${s.id}`;
    grp.position.set(s.offset[0], s.offset[1], s.offset[2]);
    bones[s.bone].add(grp);
    sockets[s.id] = grp;
  }

  const skinnedRoot = new THREE.Group();
  skinnedRoot.name = 'skinnedParts';
  rootGroup.add(skinnedRoot);

  const helper = new THREE.SkeletonHelper(bones.root);
  helper.visible = false;
  rootGroup.add(helper);

  return {
    rootGroup,
    skeleton,
    bones,
    restQuaternions,
    restPositions,
    baseRestPositions,
    skinnedRoot,
    sockets,
    helper,
  };
}

export function syncRigRestProportions(rig: CanonicalRig, p: ProportionsConfig): void {
  const base = rig.baseRestPositions;
  const rest = rig.restPositions;
  const prevHipsRestY = rest.hips.y;

  rest.hips.y = 0.09 + 0.87 * p.legLength;
  rest.spine.y = base.spine.y * p.torsoLength;
  rest.chest.y = base.chest.y * p.torsoLength;
  rest.neck.y = base.neck.y * p.torsoLength;
  rest['shoulder.L'].x = base['shoulder.L'].x * p.shoulderWidth;
  rest['shoulder.R'].x = base['shoulder.R'].x * p.shoulderWidth;
  rest['upperArm.L'].x = base['upperArm.L'].x * p.shoulderWidth;
  rest['upperArm.R'].x = base['upperArm.R'].x * p.shoulderWidth;
  rest['lowerArm.L'].y = base['lowerArm.L'].y * p.armLength;
  rest['lowerArm.R'].y = base['lowerArm.R'].y * p.armLength;
  rest['hand.L'].y = base['hand.L'].y * p.armLength;
  rest['hand.R'].y = base['hand.R'].y * p.armLength;
  rest['upperLeg.L'].x = base['upperLeg.L'].x * p.hipWidth;
  rest['upperLeg.R'].x = base['upperLeg.R'].x * p.hipWidth;
  rest['lowerLeg.L'].y = base['lowerLeg.L'].y * p.legLength;
  rest['lowerLeg.R'].y = base['lowerLeg.R'].y * p.legLength;
  rest['foot.L'].y = base['foot.L'].y * p.legLength;
  rest['foot.R'].y = base['foot.R'].y * p.legLength;

  for (const b of Object.keys(rig.bones) as CanonicalBoneName[]) {
    if (b !== 'hips') {
      rig.bones[b].position.copy(rest[b]);
    }
  }

  rig.bones.hips.position.y += rest.hips.y - prevHipsRestY;
}

export function applyProportions(rig: CanonicalRig, p: ProportionsConfig): void {
  syncRigRestProportions(rig, p);
  rig.rootGroup.scale.setScalar(p.height);

  // Midpoint socket offsets
  rig.sockets['upperArm.L'].position.y = -0.13 * p.armLength;
  rig.sockets['upperArm.R'].position.y = -0.13 * p.armLength;
  rig.sockets['lowerArm.L'].position.y = -0.11 * p.armLength;
  rig.sockets['lowerArm.R'].position.y = -0.11 * p.armLength;
  rig.sockets['upperLeg.L'].position.y = -0.23 * p.legLength;
  rig.sockets['upperLeg.R'].position.y = -0.23 * p.legLength;
  rig.sockets['lowerLeg.L'].position.y = -0.20 * p.legLength;
  rig.sockets['lowerLeg.R'].position.y = -0.20 * p.legLength;
  rig.sockets.torso.position.y = 0.02 * p.torsoLength;

  // Separate socket length vs thickness scales (mirror .R on X)
  const bulk = p.bulk;
  if (rig.sockets.torso) rig.sockets.torso.scale.set(bulk * p.torsoBulk, p.torsoLength, bulk * p.torsoBulk);
  if (rig.sockets.pelvis) rig.sockets.pelvis.scale.set(bulk * p.torsoBulk, p.torsoLength, bulk * p.torsoBulk);
  for (const limb of ['upperArm.L', 'upperArm.R', 'lowerArm.L', 'lowerArm.R']) {
    const sign = limb.includes('.R') ? -1 : 1;
    if (rig.sockets[limb]) {
      rig.sockets[limb].scale.set(sign * bulk * p.armThickness, p.armLength, bulk * p.armThickness);
    }
  }
  for (const limb of ['upperLeg.L', 'upperLeg.R', 'lowerLeg.L', 'lowerLeg.R']) {
    const sign = limb.includes('.R') ? -1 : 1;
    if (rig.sockets[limb]) {
      rig.sockets[limb].scale.set(sign * bulk * p.legThickness, p.legLength, bulk * p.legThickness);
    }
  }
  if (rig.sockets['hand.L']) rig.sockets['hand.L'].scale.set(p.handScale, p.handScale, p.handScale);
  if (rig.sockets['hand.R']) rig.sockets['hand.R'].scale.set(-p.handScale, p.handScale, p.handScale);
  if (rig.sockets['foot.L']) rig.sockets['foot.L'].scale.set(p.footScale, p.footScale, p.footScale);
  if (rig.sockets['foot.R']) rig.sockets['foot.R'].scale.set(-p.footScale, p.footScale, p.footScale);
  if (rig.sockets.head) rig.sockets.head.scale.setScalar(p.headScale);
  if (rig.sockets.hair) rig.sockets.hair.scale.setScalar(p.headScale);
  if (rig.sockets['weapon.R']) rig.sockets['weapon.R'].scale.setScalar(p.weaponScale);
}

export function computeBoneRestWorldPositions(
  p?: Partial<ProportionsConfig>,
): Record<CanonicalBoneName, THREE.Vector3> {
  const worldPositions = {} as Record<CanonicalBoneName, THREE.Vector3>;
  const worldQuats = {} as Record<CanonicalBoneName, THREE.Quaternion>;

  for (const def of CANONICAL_BONE_DEFS) {
    const localPos = new THREE.Vector3(def.pos[0], def.pos[1], def.pos[2]);
    if (p) {
      if (def.name === 'hips') localPos.y = 0.09 + 0.87 * (p.legLength ?? 1);
      else if (def.name === 'spine' || def.name === 'chest' || def.name === 'neck') localPos.y *= p.torsoLength ?? 1;
      else if (def.name === 'shoulder.L' || def.name === 'shoulder.R') localPos.x *= p.shoulderWidth ?? 1;
      else if (def.name === 'upperArm.L' || def.name === 'upperArm.R') localPos.x *= p.shoulderWidth ?? 1;
      else if (def.name === 'lowerArm.L' || def.name === 'lowerArm.R') localPos.y *= p.armLength ?? 1;
      else if (def.name === 'hand.L' || def.name === 'hand.R') localPos.y *= p.armLength ?? 1;
      else if (def.name === 'upperLeg.L' || def.name === 'upperLeg.R') localPos.x *= p.hipWidth ?? 1;
      else if (def.name === 'lowerLeg.L' || def.name === 'lowerLeg.R') localPos.y *= p.legLength ?? 1;
      else if (def.name === 'foot.L' || def.name === 'foot.R') localPos.y *= p.legLength ?? 1;
    }

    const localQuat = new THREE.Quaternion();
    if (def.rotZ) {
      localQuat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), def.rotZ);
    }

    if (def.parent) {
      const parentPos = worldPositions[def.parent];
      const parentQuat = worldQuats[def.parent];
      worldPositions[def.name] = localPos.clone().applyQuaternion(parentQuat).add(parentPos);
      worldQuats[def.name] = parentQuat.clone().multiply(localQuat);
    } else {
      worldPositions[def.name] = localPos;
      worldQuats[def.name] = localQuat;
    }
  }

  return worldPositions;
}
