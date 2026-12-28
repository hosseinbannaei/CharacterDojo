import * as THREE from 'three';
import type { BodyCompileOptions } from '../body/compiler';
import { createDollArmModules, DOLL_HIDDEN_ARM_REGION_IDS, makeDollSkirtGeometry } from '../body/doll';
import { createHairRuntime } from '../hair/runtime';
import {
  createMidnightDuchessLayeredBobRecipe,
  isUntouchedMidnightDuchessBaseRecipe,
  type HairRecipe,
} from '../hair/recipe';
import { resetRigToRest } from '../motion/proceduralMotion';
import { WEAPON_PRESETS } from '../parts/proceduralWeapons';
import { applyProportions, computeBoneRestWorldPositions, type CanonicalRig } from '../rig/canonicalRig';
import type { CharacterProjectV1 } from '../schema/characterSchema';
import {
  applyStylizedMaterialToObject,
  createBodyMotifShader,
  setShaderSurfaceClass,
  syncCustomShaderFromBundle,
  type HairShadingOptions,
  type StylizedMaterialBundle,
} from '../shaders/noirToonMaterial';
import { createProceduralAttachments } from './attachments';
import { getCachedAnatomyPack } from '../anatomy/anatomyData';
import { assembleAnatomyCharacter } from '../anatomy/anatomyRuntime';
import { bindProceduralBody, compileProceduralBody, getProceduralHeadScale } from './body';
import { createProceduralFace, type ProceduralFaceOptions } from './face';
import { createFittedArmor } from './fittedWardrobe';
import { createRuffleCostume } from './costume';
import { createTwinTails } from './twinTails';
import { compileWardrobeLayers } from './wardrobe';

const SKIN_REGION_IDS = new Set([
  'head',
  'neck',
  'shoulder.L',
  'shoulder.R',
  'upperArm.L',
  'upperArm.R',
  'lowerArm.L',
  'lowerArm.R',
  'hand.L',
  'hand.R',
  'upperLeg.L',
  'upperLeg.R',
  'lowerLeg.L',
  'lowerLeg.R',
  'foot.L',
  'foot.R',
]);

const CLOTH_OVERLAY_IDS = new Set([
  'duchess_choker_band',
  'duchess_waist_ribbon',
]);

const DUCHESS_ALL_HAIR_IDS = new Set([
  'midnight_duchess_bob_v1',
  'midnight_duchess_hair_v1',
  'midnight_duchess_layered_bob_v1',
]);

export const RECOMMENDED_HAIR_SHADING: Required<HairShadingOptions> = {
  rootDarkening: 1,
  anisotropicHighlight: 1,
};

export interface ProceduralHairOptions {
  /** Substitute the opt-in 11A layered bob recipe on Midnight Duchess hair recipes. */
  useLayeredDuchessBob?: boolean;
  /** Opt-in 11B root darkening and Kajiya-Kay anisotropic highlight shading. */
  shading?: HairShadingOptions;
}

/** Build the same procedural character in the editor and game scene. Owns generated resources. */
export function assembleProceduralCharacter(
  rig: CanonicalRig,
  project: CharacterProjectV1,
  bundle: StylizedMaterialBundle,
  silhouetteMode = false,
  faceOptions?: ProceduralFaceOptions,
  bodyOptions?: BodyCompileOptions,
  hairOptions?: ProceduralHairOptions,
) {
  applyProportions(rig, project.proportions);
  resetRigToRest(rig);
  rig.rootGroup.updateMatrixWorld(true);
  rig.skeleton.calculateInverses();

  if (project.anatomy?.enabled) {
    const anatomyPack = getCachedAnatomyPack();
    if (!anatomyPack) {
      throw new Error(
        `Anatomy pack is not loaded for "${project.name}". Load anatomy assets before assembling instead of falling back to the legacy body.`,
      );
    }
    const anatomyHandle = assembleAnatomyCharacter(anatomyPack, project.anatomy, rig, {
      overrideSubdiv: project.proceduralBody.detail === 'isometric' ? 0 : project.anatomy.subdivisionLevel,
      clayMode: bundle.primary.uniforms?.uClayMode?.value > 0.5,
      silhouetteMode,
      wardrobeLayers: project.proceduralBody.wardrobe,
    });
    rig.rootGroup.add(anatomyHandle.group);
    return {
      face: anatomyHandle.face,
      anatomyHandle,
      syncLighting() {
        const isClay = Boolean(bundle.primary.uniforms?.uClayMode && bundle.primary.uniforms.uClayMode.value > 0.5);
        anatomyHandle.setClayMode(isClay);
      },
      update(dt: number) {
        anatomyHandle.update(dt, rig, project.motion.activeState);
      },
      dispose() {
        anatomyHandle.dispose();
      },
    };
  }

  const resolvedBodyOptions: BodyCompileOptions | undefined = project.material.referenceLighting
    ? {
        continuousKnees: 'both',
        continuousElbows: 'both',
        sculptedFeet: true,
        ...bodyOptions,
      }
    : bodyOptions;
  const resolvedFaceOptions: ProceduralFaceOptions | undefined = project.material.referenceLighting
    ? { animate: true, ...faceOptions }
    : faceOptions;
  const resolvedHairInput: ProceduralHairOptions | undefined = project.material.referenceLighting
    ? { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING, ...hairOptions }
    : hairOptions;

  const rawBatch = compileProceduralBody(project.proceduralBody, project.proportions, resolvedBodyOptions);
  const hasDollArms = Boolean(project.proceduralBody.guideRecipe?.dollArms);
  const isVesper =
    project.id === 'vesper_v1' ||
    project.proceduralBody.guideRecipe?.id === 'vesper_v1';
  const isDollOrSpecter =
    hasDollArms ||
    project.proceduralBody.profile === 'specter' ||
    Boolean(project.proceduralBody.guideRecipe?.dollSkirt);
  if (!isDollOrSpecter) {
    setShaderSurfaceClass(bundle.primary, 'skin');
    setShaderSurfaceClass(bundle.secondary, 'dark_cloth');
  } else {
    setShaderSurfaceClass(bundle.primary, 'default');
    setShaderSurfaceClass(bundle.secondary, 'default');
  }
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

    const isClothOverlay = Boolean(part.layerId && CLOTH_OVERLAY_IDS.has(part.layerId));
    const isSkinOutlineMesh = () =>
      !isDollOrSpecter &&
      !isClothOverlay &&
      (mesh.material === bundle.primary ||
        (Array.isArray(mesh.material) && mesh.material[0] === bundle.primary) ||
        (part.regionId ? SKIN_REGION_IDS.has(part.regionId) : false));

    if (!silhouetteMode && (part.motif || isTentacle || part.materialRole === 'interior' || part.hasInteriorGroup)) {
      const motifCfg = part.materialRole === 'interior'
        ? { kind: 'solid' as const, valueA: project.material.accentColor, valueB: project.material.accentColor, scale: 1 }
        : part.motif ?? { kind: 'solid' as const, valueA: project.material.secondaryColor, valueB: project.material.secondaryColor, scale: 1 };
      const customSurfaceClass = !isDollOrSpecter && isClothOverlay ? 'dark_cloth' : 'default';
      const customMat = createBodyMotifShader(
        { ...motifCfg, tentacleWave: isTentacle, surfaceClass: customSurfaceClass },
        project.material,
      );
      const syncMat = () => {
        syncCustomShaderFromBundle(customMat, bundle.primary);
      };
      syncMat();
      customMat.userData.syncLighting = syncMat;
      customMaterials.push(customMat);

      if (part.hasInteriorGroup) {
        const isSecondary =
          !isVesper &&
          (part.slot === 'torso' || part.slot === 'pelvis' || part.slot === 'hair' || part.slot === 'accessory');
        const baseMat = isSecondary ? bundle.secondary : bundle.primary;
        const capMat = createBodyMotifShader(
          { kind: 'solid', valueA: project.material.accentColor, valueB: project.material.accentColor, scale: 1 },
          project.material,
        );
        capMat.userData.syncLighting = () => {
          syncCustomShaderFromBundle(capMat, bundle.primary);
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
        const outlineMesh = new THREE.SkinnedMesh(
          mesh.geometry,
          isSkinOutlineMesh() ? bundle.outlineSkin : bundle.outline,
        );
        outlineMesh.bind(mesh.skeleton, mesh.bindMatrix);
        outlineMesh.frustumCulled = false;
        outlineMesh.userData.isOutline = true;
        mesh.add(outlineMesh);
        mesh.userData.hasOutline = true;
      }
    } else {
      const materialSlot =
        isVesper && (part.slot === 'torso' || part.slot === 'pelvis')
          ? 'arm'
          : part.slot;
      applyStylizedMaterialToObject(mesh, materialSlot, bundle, project.material, silhouetteMode);
      if (isSkinOutlineMesh()) {
        for (const child of mesh.children) {
          if (child instanceof THREE.Mesh && child.userData.isOutline) {
            child.material = bundle.outlineSkin;
          }
        }
      }
    }
    return mesh;
  });

  const face = createProceduralFace(batch, project, resolvedFaceOptions);
  if (silhouetteMode) face.group.visible = false;
  rig.bones.head.add(face.group);
  const { proceduralBody } = project;
  const headScale = getProceduralHeadScale(proceduralBody, project.proportions);
  const scalpFrame = batch.find(({ slot }) => slot === 'head')?.scalpFrame;
  const authoredRecipe = proceduralBody.hairRecipe;
  const isDuchessHair = Boolean(authoredRecipe && DUCHESS_ALL_HAIR_IDS.has(authoredRecipe.id));
  const shouldSubstituteLayered = Boolean(
    resolvedHairInput?.useLayeredDuchessBob &&
    authoredRecipe &&
    isUntouchedMidnightDuchessBaseRecipe(authoredRecipe),
  );
  const resolvedHairRecipe: HairRecipe | undefined = authoredRecipe
    ? shouldSubstituteLayered
      ? createMidnightDuchessLayeredBobRecipe()
      : authoredRecipe
    : undefined;
  const resolvedHairOptions =
    !isDollOrSpecter && isDuchessHair && resolvedHairInput?.shading
      ? { shading: resolvedHairInput.shading }
      : undefined;
  // Do not pass headWidth into compileHairRecipe here: authoredHair.group.scale already
  // applies scalpFrame.scale, preventing double-scaling of skull width.
  const authoredHair = scalpFrame && resolvedHairRecipe
    ? createHairRuntime(
        resolvedHairRecipe,
        proceduralBody.detail === 'isometric' ? 'low' : 'high',
        resolvedHairOptions,
      )
    : null;
    if (authoredHair && scalpFrame && resolvedHairRecipe) {
      const headRest = computeBoneRestWorldPositions(project.proportions).head;
      authoredHair.group.name = 'procedural_authored_hair';
      authoredHair.group.userData.hairRecipeId = resolvedHairRecipe.id;
      authoredHair.group.userData.hairDetail = proceduralBody.detail === 'isometric' ? 'low' : 'high';
      authoredHair.group.position.copy(scalpFrame.center).sub(headRest);
      authoredHair.group.scale.copy(scalpFrame.scale);
      authoredHair.group.traverse((c) => {
        if (!(c instanceof THREE.Mesh)) return;
        if (silhouetteMode) {
          c.material = bundle.silhouette;
          return;
        }
        if (c.material instanceof THREE.ShaderMaterial) {
          const hMat = c.material;
          const syncHairLighting = () => {
            syncCustomShaderFromBundle(hMat, bundle.primary);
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
  const headWorldPos = new THREE.Vector3();
  const previousHeadPos = new THREE.Vector3();
  let hasPreviousHeadPos = false;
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
  const wardrobeParts = compileWardrobeLayers(proceduralBody.wardrobe, proceduralBody, project.proportions, resolvedBodyOptions);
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
      const wMat = createBodyMotifShader(
        { ...wPart.motif, surfaceClass: !isDollOrSpecter ? 'dark_cloth' : 'default' },
        project.material,
      );
      const syncMat = () => {
        syncCustomShaderFromBundle(wMat, bundle.primary);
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
    if (!silhouetteMode && project.material.referenceLighting && equipment.id === 'weapon/pistol') {
      const pistolMat = createBodyMotifShader(
        { kind: 'solid', valueA: '#26282e', valueB: '#3a3d46', scale: 1, surfaceClass: 'accent' },
        project.material,
      );
      const syncPistol = () => {
        syncCustomShaderFromBundle(pistolMat, bundle.primary);
      };
      syncPistol();
      pistolMat.userData.syncLighting = syncPistol;
      customMaterials.push(pistolMat);
      mesh.material = pistolMat;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    } else {
      applyStylizedMaterialToObject(mesh, 'weapon', bundle, project.material, silhouetteMode);
    }
    rig.sockets['weapon.R'].add(mesh);
    meshes.push(mesh);
  }
  return {
    face,
    syncLighting() {
      for (const mat of customMaterials) {
        if (typeof mat.userData.syncLighting === 'function') mat.userData.syncLighting();
      }
    },
    update(dt: number) {
      face.update?.(dt);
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
        rig.bones.head.getWorldPosition(headWorldPos);
        if (hasPreviousHeadPos && headWorldPos.distanceToSquared(previousHeadPos) > 1.0) {
          authoredHair.reset();
          previousYaw = undefined;
        }
        previousHeadPos.copy(headWorldPos);
        hasPreviousHeadPos = true;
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
