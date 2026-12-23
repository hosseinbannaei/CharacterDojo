import * as THREE from 'three';
import type { AnatomyPack } from './anatomyData';
import type { AnatomyConfig } from './anatomySchema';
import { evaluateAnatomy, type EvaluatedAnatomy } from './anatomyBuilder';
import { buildVesperBrowsAndLashes, buildVesperHairGroom } from './vesperHairGroom';
import {
  createVesperEyeMaterial,
  createVesperHeadSkinMaterial,
  createVesperLashMaterial,
  createVesperSkinMaterial,
} from './vesperMaterials';
import {
  buildBlenderHeadGeometry,
  createDefaultBlenderHeadParams,
  getCachedBlenderHeadPack,
  getCachedShibuHairTemplate,
  type BlenderHeadParams,
} from '../head/blenderHeadRuntime';
import { buildVesperOutfit } from './vesperOutfit';
import { syncAnatomyFromCanonicalRig } from './vesperPose';
import type { CanonicalRig } from '../rig/canonicalRig';
import type { MotionState } from '../schema/characterSchema';

export interface AnatomyCharacterHandle {
  group: THREE.Group;
  anatomy: EvaluatedAnatomy;
  setClayMode(clay: boolean): void;
  setPose(pose: 'rest' | 'contrapposto' | 'vesper_cast'): void;
  update(dt: number, rig: CanonicalRig, motionState?: MotionState): void;
  dispose(): void;
}

/**
 * Assemble a complete customizable reference-driven character directly inside
 * CharacterDojo's CanonicalRig rootGroup (shared by Editor, Playtest, and Player!).
 */
export function assembleAnatomyCharacter(
  pack: AnatomyPack,
  config: AnatomyConfig,
  rig: CanonicalRig,
  options?: {
    overrideSubdiv?: 0 | 1;
    clayMode?: boolean;
    silhouetteMode?: boolean;
    headPreset?: 'generic' | 'planar';
    blenderHeadParams?: Partial<BlenderHeadParams>;
    showHair?: boolean;
    hairSource?: 'procedural' | 'shibu_cc0';
  },
): AnatomyCharacterHandle {
  const group = new THREE.Group();
  group.name = 'anatomy_character_root';
  group.userData.anatomyPack = config.basePack;

  const anatomy = evaluateAnatomy(pack, config, options?.overrideSubdiv);
  group.add(anatomy.rootBone);

  const isDoll2D = (config.faceStyle ?? 'doll_2d') === 'doll_2d';
  const noirMood = config.noirMood ?? 0.88;

  const skinMat = createVesperSkinMaterial(config.skin, anatomy.landmarks, {
    faceStyle: config.faceStyle ?? 'doll_2d',
    noirMood,
  });
  const eyeMatL = createVesperEyeMaterial(config.skin, anatomy.landmarks.eyeL, anatomy.landmarks.eyeRadius);
  const eyeMatR = createVesperEyeMaterial(config.skin, anatomy.landmarks.eyeR, anatomy.landmarks.eyeRadius);
  const lashMat = createVesperLashMaterial(config.skin.eyelinerColor);
  // Keep 2D face projection disabled for now so the smoothed underlying MPFB2 head is directly visible
  skinMat.uniforms.uIsDoll2D.value = 0.0;
  const teethMat = new THREE.MeshStandardMaterial({ color: '#e6ddd4', roughness: 0.35, metalness: 0.0 });
  const mouthInnerMat = new THREE.MeshStandardMaterial({ color: '#3b0e18', roughness: 0.65, metalness: 0.0 });

  const allShaderMats: THREE.ShaderMaterial[] = [skinMat, eyeMatL, eyeMatR, lashMat];
  const allStdMats: THREE.Material[] = [teethMat, mouthInnerMat];

  // 1. Primary anatomical body SkinnedMesh
  const bodyMesh = new THREE.SkinnedMesh(anatomy.bodyGeometry, skinMat);
  bodyMesh.name = 'anatomy_body';
  bodyMesh.frustumCulled = false;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.bind(anatomy.skeleton, bodyMesh.matrixWorld);
  group.add(bodyMesh);

  // 2. Interior & facial anatomy submeshes (hidden in doll_2d mode — 2D illustrated face replaces them!)
  const submeshMeshes: THREE.SkinnedMesh[] = [];
  for (const [smName, smGeo] of anatomy.submeshGeometries.entries()) {
    let mat: THREE.Material = skinMat;
    if (smName === 'eye_l') mat = eyeMatL;
    else if (smName === 'eye_r') mat = eyeMatR;
    else if (smName === 'eyelash_l' || smName === 'eyelash_r') mat = lashMat;
    else if (smName === 'teeth_upper' || smName === 'teeth_lower') mat = teethMat;
    else if (smName === 'tongue') mat = mouthInnerMat;

    const m = new THREE.SkinnedMesh(smGeo, mat);
    m.name = `anatomy_${smName}`;
    m.frustumCulled = false;
    if (isDoll2D || smName === 'eyelash_l' || smName === 'eyelash_r') {
      m.visible = false;
    }
    m.castShadow = false;
    m.bind(anatomy.skeleton, m.matrixWorld);
    group.add(m);
    submeshMeshes.push(m);
  }

  // 3. Attach standalone procedural HeadMesh (Option 1!) directly onto MPFB2's exact 50-vertex neck ring!
  const headBone = anatomy.boneByName.get('head');
  const headIdx = pack.boneIndexByName.get('head') ?? 0;
  const headRestWorldPos = anatomy.landmarks.boneWorldHeads[headIdx].clone();
  const dollShellGeos: THREE.BufferGeometry[] = [];

  // Compute exact centroid of the deformed 50-vertex neck->head boundary loop for a dead-center seat!
  const neckRingCentroid = new THREE.Vector3();
  let neckRingCount = 0;
  const isHeadVert = new Uint8Array(pack.bodyVertCount);
  for (let i = 0; i < pack.bodyVertCount; i++) {
    let hw = 0;
    for (let k = 0; k < 4; k++) {
      if (pack.bodyBoneIndices[i * 4 + k] === headIdx) hw += pack.bodyBoneWeights[i * 4 + k];
    }
    if (hw > 128) isHeadVert[i] = 1;
  }
  const seenNeckV = new Uint8Array(pack.bodyVertCount);
  const qCount = pack.bodyQuadCount;
  for (let q = 0; q < qCount; q++) {
    const i0 = pack.bodyQuadsWeld[q * 4];
    const i1 = pack.bodyQuadsWeld[q * 4 + 1];
    const i2 = pack.bodyQuadsWeld[q * 4 + 2];
    const i3 = pack.bodyQuadsWeld[q * 4 + 3];
    const hc = isHeadVert[i0] + isHeadVert[i1] + isHeadVert[i2] + isHeadVert[i3];
    if (hc > 0 && hc < 4) {
      for (const vi of [i0, i1, i2, i3]) {
        if (!isHeadVert[vi] && !seenNeckV[vi]) {
          seenNeckV[vi] = 1;
          neckRingCentroid.x += anatomy.bodyPositions[vi * 3];
          neckRingCentroid.y += anatomy.bodyPositions[vi * 3 + 1];
          neckRingCentroid.z += anatomy.bodyPositions[vi * 3 + 2];
          neckRingCount++;
        }
      }
    }
  }
  if (neckRingCount > 0) {
    neckRingCentroid.divideScalar(neckRingCount);
  } else {
    neckRingCentroid.set(0, anatomy.landmarks.neckTopY, anatomy.landmarks.headCenter.z);
  }

  const blenderHeadPack = getCachedBlenderHeadPack();
  const shibuHairTemplate = getCachedShibuHairTemplate();
  const headMat = createVesperHeadSkinMaterial(config.skin, noirMood);
  allShaderMats.push(headMat);

  let headCenterWorld = neckRingCentroid.clone().add(new THREE.Vector3(0, 0.085, 0.015));
  let headHeightWorld = anatomy.landmarks.headHeight;

  if (blenderHeadPack) {
    const activeDetail = config.detailLevel ?? 0.5;
    const defaultSubdiv: 0 | 1 | 2 = activeDetail < 0.25 ? 0 : activeDetail < 0.75 ? 1 : 2;
    const hp: BlenderHeadParams = {
      ...createDefaultBlenderHeadParams(),
      ...(options?.blenderHeadParams ?? {}),
      mode: options?.headPreset ?? options?.blenderHeadParams?.mode ?? 'generic',
      subdivLevel: options?.blenderHeadParams?.subdivLevel ?? defaultSubdiv,
      faceting: options?.blenderHeadParams?.faceting ?? (config.lowPolyFaceting ?? 0),
    };
    const built = buildBlenderHeadGeometry(blenderHeadPack, hp);
    dollShellGeos.push(built.geometry);

    const srcH = Math.max(0.05, built.bounds.max.y - built.bounds.min.y);
    const scale = (anatomy.landmarks.headHeight * 0.96) / srcH;
    headHeightWorld = srcH * scale;

    const headMesh = new THREE.Mesh(built.geometry, headMat);
    headMesh.name = `blender_cc0_head_${hp.mode}`;
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    headMesh.scale.setScalar(scale);

    // Seat the Blender head cleanly over MPFB2's exact 50-vertex neck ring!
    const headWorldPos = new THREE.Vector3(
      neckRingCentroid.x,
      neckRingCentroid.y - built.neckSeatY * scale - 0.017,
      neckRingCentroid.z + 0.007,
    );
    headCenterWorld.copy(headWorldPos);
    headMesh.position.copy(headWorldPos).sub(headRestWorldPos);

    if (headBone) headBone.add(headMesh);
    else group.add(headMesh);
  }

  const hairRuntime = buildVesperHairGroom(
    anatomy.landmarks,
    config.hair,
    headRestWorldPos,
    noirMood,
    config.detailLevel ?? 0.5,
  );
  allShaderMats.push(hairRuntime.material);

  const browsRuntime = buildVesperBrowsAndLashes(anatomy.landmarks, config.skin, headRestWorldPos);
  const useShibu = options?.showHair && options?.hairSource === 'shibu_cc0' && Boolean(shibuHairTemplate);
  hairRuntime.group.visible = Boolean(options?.showHair) && !useShibu;
  browsRuntime.group.visible = false;
  allShaderMats.push(...browsRuntime.materials);

  if (headBone) {
    headBone.add(hairRuntime.group);
    headBone.add(browsRuntime.group);
  } else {
    group.add(hairRuntime.group);
    group.add(browsRuntime.group);
  }

  // Optional CC0 VRoid beta Darkness_Shibu bob hair (alpha-masked artist strands!)
  let shibuHairClone: THREE.Object3D | null = null;
  if (useShibu && shibuHairTemplate) {
    shibuHairClone = shibuHairTemplate.clone(true);
    shibuHairClone.name = 'darkness_shibu_cc0_bob_hair';
    const hairScale = headHeightWorld * 1.12;
    shibuHairClone.scale.setScalar(hairScale);
    // Align VRoid beta bob bounds (Z=[-0.719..0.329], centered back at -0.195) forward over Blender head forehead!
    shibuHairClone.position
      .copy(headCenterWorld)
      .sub(headRestWorldPos)
      .add(new THREE.Vector3(0, headHeightWorld * 0.018, headHeightWorld * 0.165));
    // Tint subtly to Vesper's dark blue-black bob while preserving crisp alpha cards
    shibuHairClone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        const orig = child.material as THREE.MeshStandardMaterial;
        if (orig && 'color' in orig) {
          const cloned = orig.clone();
          cloned.color.set('#141c2c');
          cloned.roughness = 0.45;
          cloned.metalness = 0.12;
          cloned.alphaTest = 0.25;
          cloned.side = THREE.DoubleSide;
          child.material = cloned;
          allStdMats.push(cloned);
        }
      }
    });
    if (headBone) headBone.add(shibuHairClone);
    else group.add(shibuHairClone);
  }

  // 4. Attach topology-derived glossy crimson outfit, organic ridges, gloves & stilettos
  const outfitRuntime = buildVesperOutfit(
    pack,
    anatomy,
    config.outfit,
    noirMood,
    config.detailLevel ?? 0.5,
  );
  allShaderMats.push(...outfitRuntime.materials);
  group.add(outfitRuntime.group);
  group.add(outfitRuntime.vfx.group);

  let currentPose: 'rest' | 'contrapposto' | 'vesper_cast' = config.pose;
  let elapsed = 0;
  const heelH = config.outfit.enabled ? config.outfit.heelHeight : config.elongation.heelHeight;
  const rightHandBone = anatomy.boneByName.get('hand_r');

  const setClayMode = (clay: boolean) => {
    const val = clay ? 1.0 : 0.0;
    for (const m of allShaderMats) {
      if (m.uniforms.uClayMode) m.uniforms.uClayMode.value = val;
    }
    teethMat.color.set(clay ? '#9a9a9e' : '#e6ddd4');
    mouthInnerMat.color.set(clay ? '#66666a' : '#3b0e18');
  };

  if (options?.clayMode) setClayMode(true);

  // Apply initial pose immediately so single-frame captures match the pose on frame 0!
  syncAnatomyFromCanonicalRig(anatomy, rig, heelH, 'idle', currentPose, 0);
  outfitRuntime.vfx.setVisible(
    config.outfit.enabled && config.outfit.showBloodVfx && currentPose === 'vesper_cast',
  );
  outfitRuntime.vfx.update(0, rightHandBone);

  // Head-velocity secondary hair motion state
  const prevHeadPos = new THREE.Vector3();
  const curHeadPos = new THREE.Vector3();
  let hasPrevHead = false;
  let swaySmoothed = 0;

  return {
    group,
    anatomy,
    setClayMode,
    setPose(pose) {
      currentPose = pose;
      syncAnatomyFromCanonicalRig(anatomy, rig, heelH, 'idle', currentPose, elapsed);
      outfitRuntime.vfx.setVisible(
        config.outfit.enabled && config.outfit.showBloodVfx && currentPose === 'vesper_cast',
      );
      outfitRuntime.vfx.update(elapsed, rightHandBone);
    },
    update(dt: number, activeRig: CanonicalRig, motionState: MotionState = 'idle') {
      if (Number.isFinite(dt) && dt > 0) elapsed += dt;
      syncAnatomyFromCanonicalRig(anatomy, activeRig, heelH, motionState, currentPose, elapsed);
      const showVfx =
        config.outfit.enabled &&
        config.outfit.showBloodVfx &&
        (currentPose === 'vesper_cast' || motionState === 'cast');
      outfitRuntime.vfx.setVisible(showVfx);
      if (showVfx) {
        outfitRuntime.vfx.update(elapsed, rightHandBone);
      }

      // Update hair sway from head motion
      hairRuntime.material.uniforms.uSwayTime.value = elapsed;
      if (headBone && dt > 1e-4) {
        headBone.getWorldPosition(curHeadPos);
        if (hasPrevHead) {
          const vx = (curHeadPos.x - prevHeadPos.x) / dt;
          const vz = (curHeadPos.z - prevHeadPos.z) / dt;
          const speed = Math.min(1.5, Math.hypot(vx, vz) * 0.28) * config.hair.physicsStrength;
          swaySmoothed = THREE.MathUtils.lerp(swaySmoothed, speed, Math.min(1, dt * 8));
          hairRuntime.material.uniforms.uSwayAmount.value = swaySmoothed * 0.028;
          hairRuntime.material.uniforms.uSwayDir.value.set(-vx * 0.08, -vz * 0.08);
        }
        prevHeadPos.copy(curHeadPos);
        hasPrevHead = true;
      }
    },
    dispose() {
      group.removeFromParent();
      anatomy.bodyGeometry.dispose();
      for (const g of anatomy.submeshGeometries.values()) g.dispose();
      for (const g of dollShellGeos) g.dispose();
      hairRuntime.dispose();
      browsRuntime.dispose();
      outfitRuntime.dispose();
      for (const m of allShaderMats) m.dispose();
      for (const m of allStdMats) m.dispose();
      anatomy.skeleton.dispose();
    },
  };
}
