import * as THREE from 'three';
import { createDollArmModules, DOLL_HIDDEN_ARM_REGION_IDS, makeDollSkirtGeometry } from '../body/doll';
import { createHairRuntime } from '../hair/runtime';
import { resetRigToRest } from '../motion/proceduralMotion';
import { WEAPON_PRESETS } from '../parts/proceduralWeapons';
import { applyProportions, computeBoneRestWorldPositions, type CanonicalRig } from '../rig/canonicalRig';
import type { CharacterProjectV1 } from '../schema/characterSchema';
import {
  applyStylizedMaterialToObject,
  createBodyMotifShader,
  type StylizedMaterialBundle,
} from '../shaders/noirToonMaterial';
import { createProceduralAttachments } from './attachments';
import { bindProceduralBody, compileProceduralBody, getProceduralHeadScale } from './body';
import { createProceduralFace } from './face';
import { createFittedArmor } from './fittedWardrobe';
import { createRuffleCostume } from './costume';
import { createTwinTails } from './twinTails';
import { compileWardrobeLayers } from './wardrobe';

/** Build the same procedural character in the editor and game scene. Owns generated resources. */
export function assembleProceduralCharacter(
  rig: CanonicalRig,
  project: CharacterProjectV1,
  bundle: StylizedMaterialBundle,
  silhouetteMode = false,
) {
  applyProportions(rig, project.proportions);
  resetRigToRest(rig);
  rig.rootGroup.updateMatrixWorld(true);
  rig.skeleton.calculateInverses();

  const rawBatch = compileProceduralBody(project.proceduralBody, project.proportions);
  const hasDollArms = Boolean(project.proceduralBody.guideRecipe?.dollArms);
  const hiddenArmRegions = new Set<string>(DOLL_HIDDEN_ARM_REGION_IDS);
  const batch = hasDollArms
    ? rawBatch.filter((part) => {
        if (part.regionId && hiddenArmRegions.has(part.regionId)) {
          part.geometry.dispose();
          return false;
        }
        return true;
      })
    : rawBatch;
  const dollArmModules = hasDollArms
    ? createDollArmModules(project.proceduralBody.guideRecipe!, project.proportions, rig)
    : null;
  const customMaterials: THREE.ShaderMaterial[] = [];
  const meshes: THREE.Mesh[] = batch.map((part) => {
    const mesh = bindProceduralBody(part, rig);
    if (part.regionId) mesh.userData.regionId = part.regionId;
    if (part.layerId) mesh.userData.layerId = part.layerId;
    if (part.pieceId) mesh.userData.pieceId = part.pieceId;
    if (part.materialRole) mesh.userData.materialRole = part.materialRole;
    rig.skinnedRoot.add(mesh);

    const isTentacle = Boolean(part.pieceId && project.proceduralBody.guideRecipe?.regions[part.regionId!]?.overlays.some(
      (ov) => ov.id === part.layerId && ov.type === 'tentacle',
    ));

    if (!silhouetteMode && (part.motif || isTentacle || part.materialRole === 'interior' || part.hasInteriorGroup)) {
      const motifCfg = part.materialRole === 'interior'
        ? { kind: 'solid' as const, valueA: project.material.accentColor, valueB: project.material.accentColor, scale: 1 }
        : part.motif ?? { kind: 'solid' as const, valueA: project.material.secondaryColor, valueB: project.material.secondaryColor, scale: 1 };
      const customMat = createBodyMotifShader(
        { ...motifCfg, tentacleWave: isTentacle },
        project.material,
      );
      const syncMat = () => {
        const src = bundle.primary.uniforms;
        customMat.uniforms.uLightDir.value.copy(src.uLightDir.value);
        customMat.uniforms.uKeyColor.value.copy(src.uKeyColor.value);
        customMat.uniforms.uKeyIntensity.value = src.uKeyIntensity.value;
        customMat.uniforms.uHemiSky.value.copy(src.uHemiSky.value);
        customMat.uniforms.uHemiGround.value.copy(src.uHemiGround.value);
        customMat.uniforms.uHemiIntensity.value = src.uHemiIntensity.value;
        customMat.uniforms.uRimBoost.value = src.uRimBoost.value;
        customMat.uniforms.uClayMode.value = src.uClayMode.value;
        customMat.uniforms.uPainterlyMode.value = src.uPainterlyMode.value;
        customMat.uniforms.uToonBands.value = src.uToonBands.value;
      };
      syncMat();
      customMat.userData.syncLighting = syncMat;
      customMaterials.push(customMat);

      if (part.hasInteriorGroup) {
        const isSecondary = part.slot === 'torso' || part.slot === 'pelvis' || part.slot === 'hair' || part.slot === 'accessory';
        const baseMat = isSecondary ? bundle.secondary : bundle.primary;
        const capMat = createBodyMotifShader(
          { kind: 'solid', valueA: project.material.accentColor, valueB: project.material.accentColor, scale: 1 },
          project.material,
        );
        capMat.userData.syncLighting = () => {
          const src = bundle.primary.uniforms;
          capMat.uniforms.uLightDir.value.copy(src.uLightDir.value);
          capMat.uniforms.uKeyColor.value.copy(src.uKeyColor.value);
          capMat.uniforms.uKeyIntensity.value = src.uKeyIntensity.value;
          capMat.uniforms.uHemiSky.value.copy(src.uHemiSky.value);
          capMat.uniforms.uHemiGround.value.copy(src.uHemiGround.value);
          capMat.uniforms.uHemiIntensity.value = src.uHemiIntensity.value;
          capMat.uniforms.uRimBoost.value = src.uRimBoost.value;
          capMat.uniforms.uClayMode.value = src.uClayMode.value;
          capMat.uniforms.uPainterlyMode.value = src.uPainterlyMode.value;
          capMat.uniforms.uToonBands.value = src.uToonBands.value;
        };
        capMat.userData.syncLighting();
        customMaterials.push(capMat);
        mesh.material = [baseMat, capMat];
        customMat.dispose();
        customMaterials.splice(customMaterials.indexOf(customMat), 1);
      } else {
        mesh.material = customMat;
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (project.material.outlineWidth > 0.0005) {
        const outlineMesh = new THREE.SkinnedMesh(mesh.geometry, bundle.outline);
        outlineMesh.bind(mesh.skeleton, mesh.bindMatrix);
        outlineMesh.frustumCulled = false;
        outlineMesh.userData.isOutline = true;
        mesh.add(outlineMesh);
        mesh.userData.hasOutline = true;
      }
    } else {
      applyStylizedMaterialToObject(mesh, part.slot, bundle, project.material, silhouetteMode);
    }
    return mesh;
  });

  const face = createProceduralFace(batch, project);
  rig.bones.head.add(face.group);
  const { proceduralBody } = project;
  const headScale = getProceduralHeadScale(proceduralBody, project.proportions);
  const scalpFrame = batch.find(({ slot }) => slot === 'head')?.scalpFrame;
  const authoredHair = scalpFrame && proceduralBody.hairRecipe
    ? createHairRuntime(proceduralBody.hairRecipe, proceduralBody.detail === 'isometric' ? 'low' : 'high')
    : null;
    if (authoredHair && scalpFrame) {
      const headRest = computeBoneRestWorldPositions(project.proportions).head;
      authoredHair.group.name = 'procedural_authored_hair';
      authoredHair.group.position.copy(scalpFrame.center).sub(headRest);
      authoredHair.group.scale.copy(scalpFrame.scale);
      authoredHair.group.traverse((c) => {
        if (c instanceof THREE.Mesh && c.material instanceof THREE.ShaderMaterial) {
          const hMat = c.material;
          const syncHairLighting = () => {
            const src = bundle.primary.uniforms;
            if (hMat.uniforms.uLightDir) hMat.uniforms.uLightDir.value.copy(src.uLightDir.value);
            if (hMat.uniforms.uKeyColor) hMat.uniforms.uKeyColor.value.copy(src.uKeyColor.value);
            if (hMat.uniforms.uKeyIntensity) hMat.uniforms.uKeyIntensity.value = src.uKeyIntensity.value;
            if (hMat.uniforms.uHemiSky) hMat.uniforms.uHemiSky.value.copy(src.uHemiSky.value);
            if (hMat.uniforms.uHemiGround) hMat.uniforms.uHemiGround.value.copy(src.uHemiGround.value);
            if (hMat.uniforms.uHemiIntensity) hMat.uniforms.uHemiIntensity.value = src.uHemiIntensity.value;
            if (hMat.uniforms.uRimBoost) hMat.uniforms.uRimBoost.value = src.uRimBoost.value;
            if (hMat.uniforms.uClayMode) hMat.uniforms.uClayMode.value = src.uClayMode.value;
            if (hMat.uniforms.uPainterlyMode) hMat.uniforms.uPainterlyMode.value = src.uPainterlyMode.value;
            if (hMat.uniforms.uToonBands) hMat.uniforms.uToonBands.value = src.uToonBands.value;
          };
          syncHairLighting();
          hMat.userData.syncLighting = syncHairLighting;
          customMaterials.push(hMat);
        }
      });
      rig.bones.head.add(authoredHair.group);
    }
  const headForward = new THREE.Vector3();
  const headRotation = new THREE.Quaternion();
  let previousYaw: number | undefined;
  const twinTails = proceduralBody.hair === 'twin-tails' ? createTwinTails(rig, headScale, {
    length: proceduralBody.hairLength,
    dark: project.material.primaryColor,
    fringe: proceduralBody.fringeColor,
    spread: proceduralBody.hairSpread,
    flow: proceduralBody.hairFlow,
    sheen: proceduralBody.hairSheen,
    detail: proceduralBody.detail,
  }) : null;
  const costume = proceduralBody.costume ? createRuffleCostume(rig, project, proceduralBody.costume) : null;
  const attachments = createProceduralAttachments(rig, {
    hair: proceduralBody.hair === 'twin-tails' || proceduralBody.hair === 'authored' ? 'none' : proceduralBody.hair,
    cape: project.proceduralBody.cape,
    color: project.material.secondaryColor,
    headScale,
  });
  if (project.proceduralBody.armor) {
    const armor = createFittedArmor(batch, project);
    rig.bones.chest.add(armor);
    applyStylizedMaterialToObject(armor, 'accessory', bundle, project.material, silhouetteMode);
    meshes.push(armor);
  }
  const dollSkirt = proceduralBody.guideRecipe?.dollSkirt;
  if (dollSkirt) {
    const skirt = new THREE.Mesh(
      makeDollSkirtGeometry(dollSkirt, project.proportions, proceduralBody.detail !== 'isometric'),
      bundle.secondary,
    );
    skirt.name = 'doll_skirt';
    skirt.userData.regionId = 'pelvis';
    rig.bones.hips.add(skirt);
    applyStylizedMaterialToObject(skirt, 'pelvis', bundle, project.material, silhouetteMode);
    meshes.push(skirt);
  }
  const wardrobeParts = compileWardrobeLayers(proceduralBody.wardrobe, proceduralBody, project.proportions);
  for (const wPart of wardrobeParts) {
    const wMesh = new THREE.SkinnedMesh(wPart.geometry);
    wMesh.name = `wardrobe_${wPart.pieceId}`;
    wMesh.frustumCulled = false;
    wMesh.userData.wardrobeLayerId = wPart.layerId;
    wMesh.userData.pieceId = wPart.pieceId;
    wMesh.userData.wardrobeKind = wPart.kind;
    wMesh.bind(rig.skeleton, rig.skinnedRoot.matrixWorld);
    rig.skinnedRoot.add(wMesh);
    if (silhouetteMode) {
      wMesh.material = bundle.silhouette;
    } else {
      const wMat = createBodyMotifShader(wPart.motif, project.material);
      const syncMat = () => {
        const src = bundle.primary.uniforms;
        wMat.uniforms.uLightDir.value.copy(src.uLightDir.value);
        wMat.uniforms.uKeyColor.value.copy(src.uKeyColor.value);
        wMat.uniforms.uKeyIntensity.value = src.uKeyIntensity.value;
        wMat.uniforms.uHemiSky.value.copy(src.uHemiSky.value);
        wMat.uniforms.uHemiGround.value.copy(src.uHemiGround.value);
        wMat.uniforms.uHemiIntensity.value = src.uHemiIntensity.value;
        wMat.uniforms.uRimBoost.value = src.uRimBoost.value;
        wMat.uniforms.uClayMode.value = src.uClayMode.value;
        wMat.uniforms.uPainterlyMode.value = src.uPainterlyMode.value;
        wMat.uniforms.uToonBands.value = src.uToonBands.value;
      };
      syncMat();
      wMat.userData.syncLighting = syncMat;
      customMaterials.push(wMat);
      wMesh.material = wMat;
      wMesh.castShadow = true;
      wMesh.receiveShadow = true;
      if (project.material.outlineWidth > 0.0005) {
        const outlineMesh = new THREE.SkinnedMesh(wMesh.geometry, bundle.outline);
        outlineMesh.bind(wMesh.skeleton, wMesh.bindMatrix);
        outlineMesh.frustumCulled = false;
        outlineMesh.userData.isOutline = true;
        wMesh.add(outlineMesh);
        wMesh.userData.hasOutline = true;
      }
    }
    meshes.push(wMesh);
  }
  const equipment = WEAPON_PRESETS.find(({ id }) => id === project.parts.weapon && id !== 'weapon/none');
  if (equipment && !dollArmModules) {
    const mesh = new THREE.Mesh(equipment.createGeometry(), bundle.accent);
    mesh.name = 'procedural_weapon';
    applyStylizedMaterialToObject(mesh, 'weapon', bundle, project.material, silhouetteMode);
    rig.sockets['weapon.R'].add(mesh);
    meshes.push(mesh);
  }
  return {
    update(dt: number) {
      attachments.update(dt);
      twinTails?.update(dt);
      costume?.update(dt);
      for (const mat of customMaterials) {
        if (typeof mat.userData.syncLighting === 'function') mat.userData.syncLighting();
        if (Number.isFinite(dt) && dt > 0 && mat.uniforms.uWaveTime) {
          mat.uniforms.uWaveTime.value += dt;
        }
      }
      if (authoredHair && Number.isFinite(dt) && dt > 0) {
        rig.bones.head.getWorldQuaternion(headRotation);
        headForward.set(0, 0, 1).applyQuaternion(headRotation);
        const yaw = Math.atan2(headForward.x, headForward.z);
        const difference = previousYaw === undefined ? 0 : yaw - previousYaw;
        const speed = Math.atan2(Math.sin(difference), Math.cos(difference)) / dt;
        authoredHair.update(dt, THREE.MathUtils.clamp(speed, -12, 12));
        previousYaw = yaw;
      }
    },
    dispose() {
      face.dispose();
      attachments.dispose();
      twinTails?.dispose();
      authoredHair?.dispose();
      costume?.dispose();
      dollArmModules?.dispose();
      for (const mat of customMaterials) mat.dispose();
      for (const mesh of meshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
    },
  };
}
