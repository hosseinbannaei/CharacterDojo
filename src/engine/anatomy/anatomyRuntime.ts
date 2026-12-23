import * as THREE from 'three';
import type { AnatomyPack } from './anatomyData';
import type { AnatomyConfig } from './anatomySchema';
import { evaluateAnatomy, type EvaluatedAnatomy } from './anatomyBuilder';
import { buildVesperBrowsAndLashes, buildVesperHairGroom } from './vesperHairGroom';
import {
  createVesperEyeMaterial,
  createVesperLashMaterial,
  createVesperSkinMaterial,
} from './vesperMaterials';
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
  options?: { overrideSubdiv?: 0 | 1; clayMode?: boolean; silhouetteMode?: boolean },
): AnatomyCharacterHandle {
  const group = new THREE.Group();
  group.name = 'anatomy_character_root';
  group.userData.anatomyPack = config.basePack;

  const anatomy = evaluateAnatomy(pack, config, options?.overrideSubdiv);
  group.add(anatomy.rootBone);

  const skinMat = createVesperSkinMaterial(config.skin, anatomy.landmarks);
  const eyeMatL = createVesperEyeMaterial(config.skin, anatomy.landmarks.eyeL, anatomy.landmarks.eyeRadius);
  const eyeMatR = createVesperEyeMaterial(config.skin, anatomy.landmarks.eyeR, anatomy.landmarks.eyeRadius);
  const lashMat = createVesperLashMaterial(config.skin.eyelinerColor);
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

  // 2. Interior & facial anatomy submeshes (eyes, lashes, teeth, tongue)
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
    // Hide MPFB2's heavy opaque lower-eyelash helper strips so our painted winged liner & 3D upper lashes look crisp & alluring!
    if (smName === 'eyelash_l' || smName === 'eyelash_r') {
      m.visible = false;
    }
    m.castShadow = false;
    m.bind(anatomy.skeleton, m.matrixWorld);
    group.add(m);
    submeshMeshes.push(m);
  }

  // 3. Attach sculpted 3D hair groom, eyebrows, and winged eyelashes to head bone
  const headBone = anatomy.boneByName.get('head');
  const headIdx = pack.boneIndexByName.get('head') ?? 0;
  const headRestWorldPos = anatomy.landmarks.boneWorldHeads[headIdx].clone();

  const hairRuntime = buildVesperHairGroom(anatomy.landmarks, config.hair, headRestWorldPos);
  allShaderMats.push(hairRuntime.material);

  const browsRuntime = buildVesperBrowsAndLashes(anatomy.landmarks, config.skin, headRestWorldPos);
  allShaderMats.push(...browsRuntime.materials);

  if (headBone) {
    headBone.add(hairRuntime.group);
    headBone.add(browsRuntime.group);
  } else {
    group.add(hairRuntime.group);
    group.add(browsRuntime.group);
  }

  // 4. Attach topology-derived glossy crimson outfit, organic ridges, gloves & stilettos
  const outfitRuntime = buildVesperOutfit(pack, anatomy, config.outfit);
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
      hairRuntime.dispose();
      browsRuntime.dispose();
      outfitRuntime.dispose();
      for (const m of allShaderMats) m.dispose();
      for (const m of allStdMats) m.dispose();
      anatomy.skeleton.dispose();
    },
  };
}
