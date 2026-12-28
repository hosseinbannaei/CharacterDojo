import { createPortraitSurface } from './portraitSurface';
import * as THREE from 'three';
import type { AnatomyPack } from './anatomyData';
import type { AnatomyConfig, AnatomyHeadParams, GraphicLookControls, GraphicLookId, PartShaderOverride, StudioLightingId } from './anatomySchema';
import { evaluateAnatomy, type EvaluatedAnatomy } from './anatomyBuilder';
import { GRAPHIC_LOOKS, resolveEffectiveLookControls } from './graphicLooks';
import { attachBodySkinRegionWeights, attachHeadSkinRegionWeights } from './skinRegionWeights';
import { compileAnatomyWardrobeLayers, type CompiledAnatomyWardrobe } from './anatomyWardrobe';
import { buildVioletHarlequinOutfit, type VioletHarlequinOutfitRuntime } from './violetHarlequinOutfit';
import {
  buildLandmarkOverlayGroup,
  resolveHeadLandmarks,
  type HeadFamilyMode,
  type HeadLandmarkMapData,
  type HeadLandmarkName,
  type HeadSurfaceMap,
} from '../head/headLandmarks';
import {
  bindFaceDocumentToHeadLandmarks,
  type LandmarkPinRecord,
} from '../face/dynamicFaceLandmarks';
import { buildVesperBrowsAndLashes, buildVesperHairGroom } from './vesperHairGroom';
import {
  applyStudioLightingToShaderMaterial,
  createVesperEyeMaterial,
  createVesperHeadSkinMaterial,
  createVesperLashMaterial,
  createVesperSkinMaterial,
} from './vesperMaterials';
import { createPartShaderMaterial, STUDIO_LIGHTING_PRESETS } from './shaderLibrary';
import {
  applyFaceExpressionPreset,
  createFaceRuntimeState,
  evaluateFaceFrame,
  type FaceControlInput,
  type FaceRuntimeState,
} from '../face/dynamicFaceCore';
import { DYNAMIC_FACE_PRESETS } from '../face/dynamicFacePresets';
import { attachDynamicFace, type DynamicFaceView } from '../face/dynamicFaceRenderer';
import type { FaceDocument, FaceExpressionPreset } from '../face/dynamicFaceSchema';
import {
  buildFittedScalpCapGeometry,
  compileHairMeshProject,
  createSweptSideBobPreset,
  createTwinTailsPreset,
  createVesperBobHairMeshProject,
  createVioletTwinTailsHairMeshProject,
  groupToBufferGeometry,
} from '../hairmesh';
import {
  buildBlenderHeadGeometry,
  createDefaultBlenderHeadParams,
  getCachedBlenderHeadPack,
  getCachedShibuHairTemplate,
  type BlenderHeadParams,
  type BuiltBlenderHead,
} from '../head/blenderHeadRuntime';
import {
  measureFaceProportions,
  type FaceCageTopologyInfo,
  type FaceProportionMetrics,
  type MeshSafetyReport,
} from '../head/faceCageTopology';
import { buildVesperOutfit } from './vesperOutfit';
import { syncAnatomyFromCanonicalRig } from './vesperPose';
import type { CanonicalRig } from '../rig/canonicalRig';
import type { MotionState, WardrobeLayer } from '../schema/characterSchema';
import type { ProceduralFaceHandle, ProceduralFaceStats } from '../procedural/face';
import type { FaceExpressionState } from '../face/faceExpression';

export interface AnatomyFaceController extends ProceduralFaceHandle {
  group: THREE.Group;
  setExpressionPreset: (preset: FaceExpressionPreset, immediate?: boolean) => void;
  setExpressionWeight: (weight: number) => void;
  setControls: (patch: Partial<FaceControlInput>) => void;
  setDocument: (doc: FaceDocument, immediate?: boolean) => void;
  setDiagnosticOverlay: (enabled: boolean) => void;
  update: (dt: number) => void;
  dispose: () => void;
  stats: () => { meshes: number; tris: number } | null;
}

export interface HeadCageState {
  mode: HeadFamilyMode;
  cagePositions: Float32Array;
  topologyInfo: FaceCageTopologyInfo;
  safety: MeshSafetyReport;
  proportions: FaceProportionMetrics | null;
  appliedDeltaCount: number;
  editWarnings: string[];
  headScale: number;
}

export interface AnatomyCharacterHandle {
  group: THREE.Group;
  anatomy: EvaluatedAnatomy;
  headMesh: THREE.Mesh | null;
  face: AnatomyFaceController;
  setClayMode(clay: boolean): void;
  setHairVisible(visible: boolean): void;
  setStudioLighting(id: StudioLightingId): void;
  setGraphicLook(id: GraphicLookId, controls?: Partial<GraphicLookControls> | null): void;
  setWardrobeLayers(layers: ReadonlyArray<WardrobeLayer> | undefined): void;
  setLandmarkOverlay(enabled: boolean, selectedName?: HeadLandmarkName | null): void;
  setLandmarkMap(map?: HeadLandmarkMapData | null): void;
  updateHeadShape(headParams: AnatomyHeadParams, landmarkMap?: HeadLandmarkMapData | null): boolean;
  getHeadCageState(): HeadCageState | null;
  getHeadSurfaceMap(): HeadSurfaceMap | null;
  getHeadGeometry(): THREE.BufferGeometry | null;
  getEvaluatedLandmarks(): LandmarkPinRecord | null;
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
    headPreset?: HeadFamilyMode;
    blenderHeadParams?: Partial<BlenderHeadParams>;
    showHair?: boolean;
    hairSource?: 'hairmesh' | 'hairmesh_side' | 'hairmesh_twins' | 'hairmesh_violet' | 'procedural' | 'shibu_cc0' | 'off';
    studioLighting?: StudioLightingId;
    graphicLook?: GraphicLookId;
    lookControls?: Partial<GraphicLookControls> | null;
    wardrobeLayers?: ReadonlyArray<WardrobeLayer>;
    dynamicFaceDoc?: FaceDocument | null;
    dynamicFaceExpression?: FaceExpressionPreset;
    landmarkMap?: HeadLandmarkMapData | null;
    partShaders?: {
      body?: PartShaderOverride;
      head?: PartShaderOverride;
      hair?: PartShaderOverride;
    };
  },
): AnatomyCharacterHandle {
  const group = new THREE.Group();
  group.name = 'anatomy_character_root';
  group.userData.anatomyPack = config.basePack;

  const anatomy = evaluateAnatomy(pack, config, options?.overrideSubdiv);
  group.add(anatomy.rootBone);

  const portrait = config.portrait;
  const showIllustration = !portrait || portrait.mask;
  const isDoll2D = portrait ? portrait.mask : (config.faceStyle ?? 'doll_2d') === 'doll_2d';
  const noirMood = config.noirMood ?? 0.88;
  const activeLightingId: StudioLightingId =
    options?.studioLighting ?? config.studioLighting ?? 'midnight_noir';
  const studioLighting = STUDIO_LIGHTING_PRESETS[activeLightingId] ?? STUDIO_LIGHTING_PRESETS.midnight_noir;
  const bodyShaderOverride = options?.partShaders?.body ?? config.partShaders?.body;
  const headShaderOverride = options?.partShaders?.head ?? config.partShaders?.head;
  const hairShaderOverride = options?.partShaders?.hair ?? config.partShaders?.hair;

  const skinMat = bodyShaderOverride
    ? createPartShaderMaterial({
        baseColor: config.skin.baseColor,
        secondaryColor: config.skin.subsurfaceColor,
        override: bodyShaderOverride,
        lighting: studioLighting,
        skinned: true,
        isHair: false,
      })
    : createVesperSkinMaterial(config.skin, anatomy.landmarks, {
        faceStyle: portrait ? 'sculpted_3d' : config.faceStyle ?? 'doll_2d',
        portrait,
        noirMood,
      });
  if (!bodyShaderOverride) {
    applyStudioLightingToShaderMaterial(skinMat, studioLighting, false);
  }
  const eyeMatL = createVesperEyeMaterial(config.skin, anatomy.landmarks.eyeL, anatomy.landmarks.eyeRadius, Boolean(portrait));
  const eyeMatR = createVesperEyeMaterial(config.skin, anatomy.landmarks.eyeR, anatomy.landmarks.eyeRadius, Boolean(portrait));
  if (portrait) {
    // Relaxed neutral gaze: gentle natural convergence with level vertical alignment
    // so the lowered upper eyelid naturally occludes the top ~25-30% of the iris.
    for (const mat of [eyeMatL, eyeMatR]) {
      const center: THREE.Vector3 = mat.uniforms.uEyeCenter.value;
      center.y += 0.0004;
      center.x *= 0.968;
    }
  }
  const lashMat = createVesperLashMaterial(config.skin.eyelinerColor);
  // Keep 2D face projection disabled for now so the underlying sculpted head is directly visible
  if (skinMat.uniforms.uIsDoll2D) skinMat.uniforms.uIsDoll2D.value = 0.0;
  const teethMat = new THREE.MeshStandardMaterial({ color: '#e6ddd4', roughness: 0.35, metalness: 0.0 });
  const mouthInnerMat = new THREE.MeshStandardMaterial({ color: '#3b0e18', roughness: 0.65, metalness: 0.0 });

  const allShaderMats: THREE.ShaderMaterial[] = [skinMat, eyeMatL, eyeMatR, lashMat];
  const allStdMats: THREE.Material[] = [teethMat, mouthInnerMat];
  const savedStdColors = new Map<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial, THREE.Color>();

  // 1. Primary anatomical body SkinnedMesh
  attachBodySkinRegionWeights(anatomy.bodyGeometry, anatomy.landmarks);
  const bodyMesh = new THREE.SkinnedMesh(anatomy.bodyGeometry, skinMat);
  bodyMesh.name = 'anatomy_body';
  bodyMesh.frustumCulled = false;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.bind(anatomy.skeleton, bodyMesh.matrixWorld);
  group.add(bodyMesh);

  const blenderHeadPack = portrait ? null : getCachedBlenderHeadPack();
  const shibuHairTemplate = getCachedShibuHairTemplate();
  const hasBlenderHead = Boolean(blenderHeadPack);

  // 2. Interior & facial anatomy submeshes (always hide orphaned MPFB2 face parts when Blender head or doll_2d is active!)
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
    if (isDoll2D || hasBlenderHead || smName === 'eyelash_l' || smName === 'eyelash_r') {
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

  const headMat = headShaderOverride
    ? createPartShaderMaterial({
        baseColor: config.skin.baseColor,
        secondaryColor: config.skin.subsurfaceColor,
        override: headShaderOverride,
        lighting: studioLighting,
        skinned: false,
        isHair: false,
      })
    : createVesperHeadSkinMaterial(config.skin, noirMood);
  if (!headShaderOverride) {
    applyStudioLightingToShaderMaterial(headMat, studioLighting, true);
  }
  const syncStylizedFaceUniforms = (headParams?: AnatomyHeadParams | null) => {
    const faceNormalSmooth = (headParams as any)?.faceNormalSmooth ?? 0.42;
    const cheekBlush = (headParams as any)?.cheekBlush ?? 0.28;
    const comicShading = headParams?.comicShading ?? 0.38;
    const apply = (mat: THREE.ShaderMaterial) => {
      if (mat.uniforms.uFaceNormalSmooth) mat.uniforms.uFaceNormalSmooth.value = faceNormalSmooth;
      if (mat.uniforms.uCheekBlush) mat.uniforms.uCheekBlush.value = cheekBlush;
      if (mat.uniforms.uComicShading) mat.uniforms.uComicShading.value = comicShading;
    };
    if (!bodyShaderOverride) apply(skinMat);
    if (!headShaderOverride) apply(headMat);
  };
  syncStylizedFaceUniforms(config.head);
  allShaderMats.push(headMat);

  let headCenterWorld = neckRingCentroid.clone().add(new THREE.Vector3(0, 0.085, 0.015));
  let headHeightWorld = anatomy.landmarks.headHeight;
  let headGeoRef: THREE.BufferGeometry | null = null;
  let headMeshRef: THREE.Mesh | null = null;
  let headScaleRef = 1;
  let headLocalPosRef = new THREE.Vector3();
  let lastBuiltHead: BuiltBlenderHead | null = null;
  let activeSubdivLevel: 0 | 1 | 2 = 1;
  let activeFaceting = config.lowPolyFaceting ?? 0;

  if (portrait) {
    const surface = createPortraitSurface(pack, anatomy, isHeadVert, portrait.mask, {
      maskTightness: portrait.maskTightness,
      maskClearanceMm: portrait.maskClearanceMm,
    });
    headCenterWorld.copy(surface.center);
    headLocalPosRef.copy(surface.center).sub(headRestWorldPos);
    headGeoRef = surface.geometry;
    dollShellGeos.push(headGeoRef);
    // Native skin stays on the continuous skinned body. This local surface only anchors
    // camera, scalp, and DynamicFace, so it must not draw a second copy of the skin.
    const anchor = new THREE.MeshBasicMaterial({ visible: false });
    allStdMats.push(anchor);
    headMeshRef = new THREE.Mesh(headGeoRef, anchor);
    headMeshRef.name = 'mpfb_portrait_anchor';
    headMeshRef.position.copy(headLocalPosRef);
    (headBone ?? group).add(headMeshRef);
    if (surface.cover) {
      dollShellGeos.push(surface.cover);
      attachBodySkinRegionWeights(surface.cover, anatomy.landmarks);
      const cover = new THREE.SkinnedMesh(surface.cover, skinMat);
      cover.name = 'mpfb_fitted_mask';
      cover.frustumCulled = false;
      cover.bind(anatomy.skeleton, bodyMesh.bindMatrix);
      group.add(cover);
    }
  } else if (blenderHeadPack) {
    const activeDetail = config.detailLevel ?? 0.5;
    const defaultSubdiv: 0 | 1 | 2 = activeDetail < 0.25 ? 0 : activeDetail < 0.75 ? 1 : 2;
    const savedHead = config.head;
    const savedSubdiv =
      savedHead && savedHead.subdivLevel >= 0 ? (savedHead.subdivLevel as 0 | 1 | 2) : undefined;
    // Precedence: built-in defaults -> saved config.head -> explicit options override
    const hp: BlenderHeadParams = {
      ...createDefaultBlenderHeadParams(),
      ...(savedHead
        ? {
            mode: savedHead.mode,
            feminine: savedHead.feminine,
            jawWidth: savedHead.jawWidth,
            chinWidth: savedHead.chinWidth,
            chinLength: savedHead.chinLength,
            cheekbone: savedHead.cheekbone,
            noseScale: savedHead.noseScale,
            browRidge: savedHead.browRidge,
            lipFullness: savedHead.lipFullness,
            upperLipVolume: savedHead.upperLipVolume,
            lowerLipVolume: savedHead.lowerLipVolume,
            craniumWidth: savedHead.craniumWidth,
            craniumDepth: savedHead.craniumDepth,
            vLine: savedHead.vLine ?? 0.72,
            faceSmooth: savedHead.faceSmooth ?? 0.85,
            faceShape: savedHead.faceShape,
          }
        : {}),
      ...(options?.blenderHeadParams ?? {}),
      mode: options?.headPreset ?? options?.blenderHeadParams?.mode ?? savedHead?.mode ?? 'generic',
      subdivLevel: options?.blenderHeadParams?.subdivLevel ?? savedSubdiv ?? defaultSubdiv,
      faceting: options?.blenderHeadParams?.faceting ?? (config.lowPolyFaceting ?? 0),
    };
    activeSubdivLevel = hp.subdivLevel;
    activeFaceting = hp.faceting;
    const built = buildBlenderHeadGeometry(blenderHeadPack, hp);
    lastBuiltHead = built;
    attachHeadSkinRegionWeights(built.geometry);
    dollShellGeos.push(built.geometry);
    headGeoRef = built.geometry;

    const srcH = Math.max(0.05, built.bounds.max.y - built.bounds.min.y);
    const scale = (anatomy.landmarks.headHeight * 0.96) / srcH;
    headHeightWorld = srcH * scale;
    headScaleRef = scale;

    const headMesh = new THREE.Mesh(built.geometry, headMat);
    headMesh.name = `blender_cc0_head_${hp.mode}`;
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    headMesh.scale.setScalar(scale);
    headMeshRef = headMesh;

    // Seat the Blender head cleanly over MPFB2's exact 50-vertex neck ring!
    const headWorldPos = new THREE.Vector3(
      neckRingCentroid.x,
      neckRingCentroid.y - built.neckSeatY * scale - 0.017,
      neckRingCentroid.z + 0.007,
    );
    headCenterWorld.copy(headWorldPos);
    headLocalPosRef.copy(headWorldPos).sub(headRestWorldPos);
    headMesh.position.copy(headLocalPosRef);

    if (headBone) headBone.add(headMesh);
    else group.add(headMesh);
  }

  const resolvedHairSource =
    options?.showHair === false
      ? 'off'
      : (options?.hairSource ?? config.hair.source ?? 'shibu_cc0');
  const useShibu = resolvedHairSource === 'shibu_cc0' && Boolean(shibuHairTemplate);
  const useHairMesh =
    resolvedHairSource === 'hairmesh' ||
    resolvedHairSource === 'hairmesh_side' ||
    resolvedHairSource === 'hairmesh_twins' ||
    resolvedHairSource === 'hairmesh_violet';

  // Only build legacy procedural hair/brows when actually visible (saves assembly time & memory!)
  const hairRuntime =
    resolvedHairSource === 'procedural'
      ? buildVesperHairGroom(
          anatomy.landmarks,
          config.hair,
          headRestWorldPos,
          noirMood,
          config.detailLevel ?? 0.5,
        )
      : null;
  if (hairRuntime) {
    allShaderMats.push(hairRuntime.material);
    if (headBone) headBone.add(hairRuntime.group);
    else group.add(hairRuntime.group);
  }

  const browsRuntime =
    !portrait && !hasBlenderHead && config.faceStyle === 'sculpted_3d'
      ? buildVesperBrowsAndLashes(anatomy.landmarks, config.skin, headRestWorldPos)
      : null;
  if (browsRuntime) {
    allShaderMats.push(...browsRuntime.materials);
    if (headBone) headBone.add(browsRuntime.group);
    else group.add(browsRuntime.group);
  }

  // Track hair objects so setHairVisible toggles cleanly without rebuilding body/head!
  const hairObjects: THREE.Object3D[] = [];
  if (hairRuntime) hairObjects.push(hairRuntime.group);

  // Fitted dark scalp cap seals bare forehead/temple gaps under both shibu_cc0 AND hairmesh!
  if ((useShibu || useHairMesh) && headGeoRef) {
    const capGeo = buildFittedScalpCapGeometry(
      headGeoRef,
      0.0014,
      useShibu ? 0.060 : 0.066,
      useShibu ? -0.062 : -0.056,
    );
    dollShellGeos.push(capGeo);
    const capColor = useShibu ? '#111829' : (config.hair.baseColor || '#0f1422');
    const capMat = new THREE.MeshStandardMaterial({
      color: capColor,
      roughness: 0.72,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    allStdMats.push(capMat);
    savedStdColors.set(capMat, new THREE.Color(capColor));
    const capMesh = new THREE.Mesh(capGeo, capMat);
    capMesh.name = 'hair_fitted_scalp_cap';
    capMesh.scale.setScalar(headScaleRef);
    capMesh.position.copy(headLocalPosRef);
    hairObjects.push(capMesh);
    if (headBone) headBone.add(capMesh);
    else group.add(capMesh);
  }

  // Live clean-room HairMesh system mounted directly in Blender CC0 head space!
  const hairMeshGroupMeshes: THREE.Mesh[] = [];
  if (useHairMesh && headGeoRef) {
    const hmProj =
      resolvedHairSource === 'hairmesh_side'
        ? createSweptSideBobPreset()
        : resolvedHairSource === 'hairmesh_twins'
          ? createTwinTailsPreset()
          : resolvedHairSource === 'hairmesh_violet'
            ? createVioletTwinTailsHairMeshProject()
            : createVesperBobHairMeshProject();
    const keepGroupColors = resolvedHairSource === 'hairmesh_violet';
    const compiled = compileHairMeshProject(hmProj);
    const hmGroup = new THREE.Group();
    hmGroup.name = `hairmesh_${resolvedHairSource}`;
    hmGroup.scale.setScalar(headScaleRef);
    hmGroup.position.copy(headLocalPosRef);
    if (portrait) {
      hmGroup.scale.setScalar(config.elongation.headScale / .94);
      hmGroup.position.y += .008 * hmGroup.scale.y;
    }
    for (const g of compiled.groups) {
      const geo = groupToBufferGeometry(g);
      dollShellGeos.push(geo);
      const groupColor = keepGroupColors ? g.color : (config.hair.baseColor || g.color);
      let mat: THREE.Material;
      if (hairShaderOverride) {
        const sm = createPartShaderMaterial({
          baseColor: groupColor,
          secondaryColor: config.hair.highlightColor,
          override: hairShaderOverride,
          lighting: studioLighting,
          skinned: false,
          isHair: true,
          waveBands: config.hair.waveBands ?? 0.9,
        });
        sm.side = THREE.DoubleSide;
        allShaderMats.push(sm);
        mat = sm;
      } else {
        const pm = new THREE.MeshPhysicalMaterial({
          color: groupColor,
          roughness: keepGroupColors ? 0.64 : 0.56,
          metalness: 0.04,
          clearcoat: keepGroupColors ? 0.06 : 0.16,
          clearcoatRoughness: keepGroupColors ? 0.52 : 0.45,
          sheen: keepGroupColors ? 0.16 : 0.58,
          sheenColor: new THREE.Color(config.hair.secondaryHighlightColor || '#9ab0e8'),
          sheenRoughness: 0.44,
          side: THREE.DoubleSide,
        });
        allStdMats.push(pm);
        savedStdColors.set(pm, pm.color.clone());
        mat = pm;
      }
      const m = new THREE.Mesh(geo, mat);
      m.name = `hm_${g.groupId}`;
      m.castShadow = true;
      m.receiveShadow = true;
      hmGroup.add(m);
      hairMeshGroupMeshes.push(m);
    }
    hairObjects.push(hmGroup);
    if (headBone) headBone.add(hmGroup);
    else group.add(hmGroup);
  }

  // Optional CC0 VRoid beta Darkness_Shibu bob hair (alpha-masked artist strands!)
  let shibuHairClone: THREE.Object3D | null = null;
  if (useShibu && shibuHairTemplate) {
    shibuHairClone = shibuHairTemplate.clone(true);
    shibuHairClone.name = 'darkness_shibu_cc0_bob_hair';
    const hairScale = headHeightWorld * 1.12;
    shibuHairClone.scale.setScalar(hairScale);
    shibuHairClone.rotation.x = -0.055;
    shibuHairClone.position
      .copy(headCenterWorld)
      .sub(headRestWorldPos)
      .add(new THREE.Vector3(0, headHeightWorld * 0.004, headHeightWorld * 0.160));
    shibuHairClone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        const orig = child.material as THREE.MeshStandardMaterial;
        if (orig && 'color' in orig) {
          const cloned = orig.clone();
          const tint = new THREE.Color(config.hair.baseColor || '#141c2c');
          tint.lerp(new THREE.Color('#273959'), 0.42);
          cloned.color.copy(tint);
          cloned.roughness = 0.42;
          cloned.metalness = 0.16;
          cloned.alphaTest = 0.25;
          cloned.side = THREE.DoubleSide;
          child.material = cloned;
          allStdMats.push(cloned);
          savedStdColors.set(cloned, cloned.color.clone());
        }
      }
    });
    hairObjects.push(shibuHairClone);
    if (headBone) headBone.add(shibuHairClone);
    else group.add(shibuHairClone);
  }

  // 4. Mount shared DynamicFaceEngine directly on the built Blender head!
  const keyLightDir = new THREE.Vector3(...studioLighting.keyDir).normalize();
  let activeHeadMode: HeadFamilyMode = headMeshRef?.name.endsWith('stylized')
    ? 'stylized'
    : headMeshRef?.name.endsWith('planar')
      ? 'planar'
      : 'generic';
  let activeLandmarkMap: HeadLandmarkMapData | null | undefined =
    options?.landmarkMap !== undefined
      ? options.landmarkMap
      : (config.head?.landmarkMaps?.[activeHeadMode] as HeadLandmarkMapData | undefined);

  const syncHeadShaderLandmarks = () => {
    if (!headMat?.uniforms?.uEyeCenterR || !activeEvaluatedLandmarks) return;
    const lm = activeEvaluatedLandmarks;
    const eyeMid = (side: 'l' | 'r', target: THREE.Vector3) => {
      const iP = lm[`eye_${side}_inner` as HeadLandmarkName].surfacePoint;
      const oP = lm[`eye_${side}_outer` as HeadLandmarkName].surfacePoint;
      const uP = lm[`eye_${side}_upper` as HeadLandmarkName].surfacePoint;
      const lP = lm[`eye_${side}_lower` as HeadLandmarkName].surfacePoint;
      target.set(
        (iP.x + oP.x) * 0.5,
        (iP.y + oP.y + uP.y + lP.y) * 0.25,
        (iP.z + oP.z + uP.z + lP.z) * 0.25,
      );
    };
    eyeMid('r', headMat.uniforms.uEyeCenterR.value as THREE.Vector3);
    eyeMid('l', headMat.uniforms.uEyeCenterL.value as THREE.Vector3);
    const eW = Math.hypot(
      lm.eye_r_outer.surfacePoint.x - lm.eye_r_inner.surfacePoint.x,
      lm.eye_r_outer.surfacePoint.y - lm.eye_r_inner.surfacePoint.y,
    ) * 0.5;
    const eH = Math.abs(lm.eye_r_upper.surfacePoint.y - lm.eye_r_lower.surfacePoint.y) * 0.5;
    (headMat.uniforms.uEyeHalfSize.value as THREE.Vector2).set(Math.max(0.008, eW), Math.max(0.004, eH));
    (headMat.uniforms.uNoseTipPos.value as THREE.Vector3).copy(lm.nose_tip.surfacePoint);
    (headMat.uniforms.uNoseBasePos.value as THREE.Vector3).copy(lm.nose_base.surfacePoint);
    (headMat.uniforms.uMouthCenterPos.value as THREE.Vector3).copy(lm.mouth_center.surfacePoint);
  };

  // Cache baseline rest landmark coordinates per head mode so switching between generic/planar/stylized
  // always binds against the matching baseQuadId topology and zero-override defaults keep exact pixels.
  const restLandmarksCache = new Map<HeadFamilyMode, LandmarkPinRecord>();
  const getRestLandmarks = (mode: HeadFamilyMode): LandmarkPinRecord | null => {
    const cached = restLandmarksCache.get(mode);
    if (cached) return cached;
    if (!blenderHeadPack) return null;
    const restBuilt = buildBlenderHeadGeometry(blenderHeadPack, {
      ...createDefaultBlenderHeadParams(),
      mode,
      subdivLevel: mode === 'stylized' ? 0 : 1,
      faceting: 0,
    });
    const restRes = resolveHeadLandmarks(restBuilt.geometry, mode, null);
    restBuilt.geometry.dispose();
    restLandmarksCache.set(mode, restRes.pins);
    return restRes.pins;
  };
  let restLandmarks: LandmarkPinRecord | null = null;
  let activeEvaluatedLandmarks: LandmarkPinRecord | null = null;
  if (blenderHeadPack && headGeoRef) {
    restLandmarks = getRestLandmarks(activeHeadMode);
    activeEvaluatedLandmarks = resolveHeadLandmarks(headGeoRef, activeHeadMode, activeLandmarkMap).pins;
    syncHeadShaderLandmarks();
  }

  // Keep un-bound base document separate so re-binding when a pin moves never accumulates drift!
  let baseFaceDoc: FaceDocument | null = null;
  if (options?.dynamicFaceDoc !== undefined) {
    baseFaceDoc = options.dynamicFaceDoc ? structuredClone(options.dynamicFaceDoc) : null;
  } else if (config.dynamicFace) {
    if (config.dynamicFace.enabled) {
      if (config.dynamicFace.document) {
        baseFaceDoc = structuredClone(config.dynamicFace.document);
      } else {
        const entry = DYNAMIC_FACE_PRESETS.find((p) => p.id === config.dynamicFace!.presetId);
        baseFaceDoc = entry ? structuredClone(entry.create()) : null;
      }
    }
  }

  const bindDoc = (doc: FaceDocument | null): FaceDocument | null => {
    if (!doc) return null;
    if (portrait?.mask) {
      const fitted = structuredClone(doc);
      fitted.anchorOffset[1] += .009;
      return fitted;
    }
    if (activeEvaluatedLandmarks && restLandmarks) {
      return bindFaceDocumentToHeadLandmarks(doc, activeEvaluatedLandmarks, restLandmarks).document;
    }
    return structuredClone(doc);
  };
  let activeFaceDoc: FaceDocument | null = bindDoc(baseFaceDoc);
  const initialExpression: FaceExpressionPreset =
    options?.dynamicFaceExpression ?? config.dynamicFace?.defaultExpression ?? 'neutral';

  let faceView: DynamicFaceView | null = null;
  let faceState: FaceRuntimeState | null = null;
  const faceControls: FaceControlInput = {
    gazeX: 0,
    gazeY: 0,
    blinkLeft: 0,
    blinkRight: 0,
    viseme: 'rest',
    speechStrength: 0.75,
    scrubbing: false,
  };
  let isClayActive = Boolean(options?.clayMode);

  if (showIllustration && headMeshRef && activeFaceDoc) {
    faceState = createFaceRuntimeState(activeFaceDoc, initialExpression);
    faceView = attachDynamicFace(headMeshRef, activeFaceDoc);
    const frame0 = evaluateFaceFrame(activeFaceDoc, faceState, faceControls, 0);
    faceView.sync(frame0, activeFaceDoc, keyLightDir);
    faceView.group.visible = !isClayActive;
  }

  let facePaused = false;
  let lastFaceUpdateMs = 0;

  const syncNativeGaze = () => {
    if (!portrait || portrait.mask) return;
    for (const mat of [eyeMatL, eyeMatR]) {
      mat.uniforms.uGaze.value.set(faceControls.gazeX, faceControls.gazeY);
    }
  };

  const faceController: AnatomyFaceController = {
    group: faceView?.group ?? new THREE.Group(),
    setExpression(state: Partial<FaceExpressionState>) {
      if (state.blinkL !== undefined) faceControls.blinkLeft = state.blinkL;
      if (state.blinkR !== undefined) faceControls.blinkRight = state.blinkR;
      if (state.gazeX !== undefined) faceControls.gazeX = state.gazeX;
      if (state.gazeY !== undefined) faceControls.gazeY = state.gazeY;
      syncNativeGaze();
      if (state.expression !== undefined && faceState) {
        const w = Number.isFinite(state.expression) ? Math.max(0, Math.min(1, state.expression)) : 0;
        faceState.targetSmirkWeight = w;
        faceState.smirkWeight = w;
      }
      if (faceState && activeFaceDoc && faceView) {
        const fr = evaluateFaceFrame(activeFaceDoc, faceState, faceControls, 0);
        faceView.sync(fr, activeFaceDoc, keyLightDir);
      }
    },
    setExpressionPreset(preset: FaceExpressionPreset, immediate = false) {
      if (!faceState || !activeFaceDoc || !faceView) return;
      applyFaceExpressionPreset(faceState, preset, immediate);
      const fr = evaluateFaceFrame(activeFaceDoc, faceState, faceControls, 0);
      faceView.sync(fr, activeFaceDoc, keyLightDir);
    },
    setExpressionWeight(weight: number) {
      if (!faceState || !activeFaceDoc || !faceView) return;
      const w = Number.isFinite(weight) ? Math.max(0, Math.min(1, weight)) : 0;
      faceState.targetSmirkWeight = w;
      faceState.smirkWeight = w;
      const fr = evaluateFaceFrame(activeFaceDoc, faceState, faceControls, 0);
      faceView.sync(fr, activeFaceDoc, keyLightDir);
    },
    resetExpression() {
      faceControls.blinkLeft = 0;
      faceControls.blinkRight = 0;
      faceControls.gazeX = 0;
      faceControls.gazeY = 0;
      syncNativeGaze();
      faceController.setExpressionPreset(initialExpression, true);
    },
    setPaused(paused: boolean) {
      facePaused = paused;
    },
    setTime(timeSeconds: number) {
      if (!faceState || !activeFaceDoc || !faceView) return;
      faceState.time = Math.max(0, timeSeconds);
      const fr = evaluateFaceFrame(activeFaceDoc, faceState, faceControls, 0);
      faceView.sync(fr, activeFaceDoc, keyLightDir);
    },
    getExpression(): Readonly<FaceExpressionState> {
      return {
        blinkL: faceControls.blinkLeft,
        blinkR: faceControls.blinkRight,
        gazeX: faceControls.gazeX,
        gazeY: faceControls.gazeY,
        expression: faceState?.smirkWeight ?? 0,
      };
    },
    getStats(): ProceduralFaceStats {
      return {
        meshCount: faceView?.stats().meshes ?? 0,
        lastUpdateMs: lastFaceUpdateMs,
        animated: !facePaused && Boolean(faceView),
      };
    },
    setControls(patch: Partial<FaceControlInput>) {
      Object.assign(faceControls, patch);
      syncNativeGaze();
      if (faceState && activeFaceDoc && faceView) {
        const fr = evaluateFaceFrame(activeFaceDoc, faceState, faceControls, 0);
        faceView.sync(fr, activeFaceDoc, keyLightDir);
      }
    },
    setDocument(doc: FaceDocument, immediate = true) {
      baseFaceDoc = structuredClone(doc);
      activeFaceDoc = bindDoc(baseFaceDoc);
      if (!showIllustration || !headMeshRef || !activeFaceDoc) return;
      if (!faceView) {
        faceView = attachDynamicFace(headMeshRef, activeFaceDoc);
        faceController.group = faceView.group;
      } else {
        faceView.setDocument(activeFaceDoc);
      }
      if (!faceState) {
        faceState = createFaceRuntimeState(activeFaceDoc, initialExpression);
      }
      if (immediate) {
        const fr = evaluateFaceFrame(activeFaceDoc, faceState, faceControls, 0);
        faceView.sync(fr, activeFaceDoc, keyLightDir);
      }
      faceView.group.visible = !isClayActive;
    },
    setDiagnosticOverlay(enabled: boolean) {
      faceView?.setDiagnosticOverlay?.(enabled);
    },
    update(dt: number) {
      if (facePaused || !faceView || !activeFaceDoc || !faceState || isClayActive) return;
      const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
      const fr = evaluateFaceFrame(activeFaceDoc, faceState, faceControls, dt);
      faceView.sync(fr, activeFaceDoc, keyLightDir);
      if (typeof performance !== 'undefined') lastFaceUpdateMs = performance.now() - t0;
    },
    dispose() {
      faceView?.dispose();
      faceView = null;
      faceState = null;
    },
    stats() {
      return faceView?.stats() ?? null;
    },
  };

  // 5. Attach character outfit: Violet Harlequin (R2) OR Vesper glossy crimson lacquer (R3/R4)
  const useVioletOutfit = config.outfit.enabled && config.outfit.style === 'violet_harlequin';
  const violetOutfitRuntime: VioletHarlequinOutfitRuntime | null = useVioletOutfit
    ? buildVioletHarlequinOutfit(pack, anatomy, {
        diamondDarkColor: config.outfit.baseColor,
        diamondLightColor: config.outfit.ridgeColor,
        accentVioletColor: config.outfit.rimGlintColor,
        heelHeight: config.outfit.heelHeight,
      })
    : null;
  if (violetOutfitRuntime) {
    group.add(violetOutfitRuntime.group);
  }

  const useVesperOutfit = config.outfit.enabled && config.outfit.style === 'vesper_lacquer';
  const outfitRuntime = useVesperOutfit
    ? buildVesperOutfit(
        pack,
        anatomy,
        config.outfit,
        noirMood,
        config.detailLevel ?? 0.5,
      )
    : null;
  if (outfitRuntime) {
    for (const m of outfitRuntime.materials) {
      applyStudioLightingToShaderMaterial(m, studioLighting, false);
    }
    allShaderMats.push(...outfitRuntime.materials);
    group.add(outfitRuntime.group);
    group.add(outfitRuntime.vfx.group);
  }

  // 6. Compile shared editable WardrobePanel layers directly onto the anatomy skeleton!
  let wardrobeRuntime: CompiledAnatomyWardrobe = compileAnatomyWardrobeLayers(
    options?.wardrobeLayers,
    anatomy,
    pack,
    {
      baseOutfitEnabled: config.outfit.enabled && config.outfit.style !== 'none',
      baseOutfitStyle: config.outfit.style,
    },
  );
  group.add(wardrobeRuntime.group);

  let landmarkOverlayGroup: THREE.Group | null = null;
  let overlayEnabled = false;
  let overlaySelectedPin: HeadLandmarkName | null | undefined = undefined;
  const setLandmarkOverlay = (enabled: boolean, selectedName?: HeadLandmarkName | null) => {
    overlayEnabled = enabled;
    overlaySelectedPin = selectedName;
    if (landmarkOverlayGroup) {
      landmarkOverlayGroup.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
          o.geometry.dispose();
          if (o.material instanceof THREE.Material) o.material.dispose();
        }
      });
      landmarkOverlayGroup.removeFromParent();
      landmarkOverlayGroup = null;
    }
    if (portrait || !enabled || !headMeshRef || !headGeoRef) return;
    const resolved = resolveHeadLandmarks(headGeoRef, activeHeadMode, activeLandmarkMap);
    activeEvaluatedLandmarks = resolved.pins;
    landmarkOverlayGroup = buildLandmarkOverlayGroup(resolved.pins, selectedName);
    headMeshRef.add(landmarkOverlayGroup);
  };

  const setLandmarkMap = (map?: HeadLandmarkMapData | null) => {
    activeLandmarkMap = map;
    if (portrait || !headGeoRef) return;
    activeEvaluatedLandmarks = resolveHeadLandmarks(headGeoRef, activeHeadMode, activeLandmarkMap).pins;
    syncHeadShaderLandmarks();
    if (baseFaceDoc) {
      activeFaceDoc = bindDoc(baseFaceDoc);
      if (faceView && activeFaceDoc) {
        faceView.setDocument(activeFaceDoc);
        const def = GRAPHIC_LOOKS[activeGraphicLook] ?? GRAPHIC_LOOKS.standard;
        faceView.setLookOverrides?.({
          eclipseFace: def.palette.eclipseFace,
          monochrome: def.palette.monochrome,
          softPortrait: activeGraphicLook === 'painterly_skin',
        });
        if (faceState) {
          const fr = evaluateFaceFrame(activeFaceDoc, faceState, faceControls, 0);
          faceView.sync(fr, activeFaceDoc, keyLightDir);
        }
      }
    }
    if (overlayEnabled) {
      setLandmarkOverlay(true, overlaySelectedPin);
    }
  };

  let activeGraphicLook: GraphicLookId =
    options?.graphicLook ?? config.graphicLook ?? 'standard';
  let activeLookControls: Partial<GraphicLookControls> | null | undefined =
    options?.lookControls ?? config.lookControls;
  let activeStudio = studioLighting;

  let portraitOutline: THREE.Mesh | undefined;
  const setPortraitOutline = (visible: boolean) => {
    if (!portrait && !portraitOutline && visible && headMeshRef) {
      const ink = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        uniforms: { uInk: { value: new THREE.Color('#2c2036') } },
        vertexShader: `
          varying float vHeight;
          varying float vAbsX;
          varying float vZ;
          varying vec3 vNormalW;
          varying vec3 vViewDir;
          void main() {
            vHeight = position.y;
            vAbsX = abs(position.x);
            vZ = position.z;
            // Suppress hull thickness at ear helix & neck opening so no jagged seam shows
            float neckFade = smoothstep(-0.106, -0.082, position.y);
            float earSuppress = 1.0 - smoothstep(0.064, 0.082, abs(position.x)) * (1.0 - smoothstep(0.025, 0.045, abs(position.y + 0.024)));
            float width = 0.00055 * neckFade * (0.25 + 0.75 * earSuppress);
            vec3 expanded = position + normalize(normal) * width;
            vec4 wp = modelMatrix * vec4(expanded, 1.0);
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vViewDir = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uInk;
          varying float vHeight;
          varying float vAbsX;
          varying float vZ;
          varying vec3 vNormalW;
          varying vec3 vViewDir;
          void main() {
            if (vHeight < -0.104) discard;
            // Fade softly on ears & grazing folds for delicate selective R11 ink
            float earFade = 1.0 - smoothstep(0.066, 0.080, vAbsX) * (1.0 - smoothstep(0.032, 0.050, abs(vHeight + 0.024)));
            float neckFade = smoothstep(-0.104, -0.086, vHeight);
            float rimAlpha = smoothstep(0.0, 0.25, abs(dot(normalize(vNormalW), normalize(vViewDir)))) * 0.78;
            float alpha = earFade * neckFade * rimAlpha;
            if (alpha < 0.04) discard;
            gl_FragColor = vec4(uInk, alpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      });
      portraitOutline = new THREE.Mesh(headMeshRef.geometry, ink);
      portraitOutline.name = 'portrait_head_outline';
      portraitOutline.raycast = () => {};
      headMeshRef.add(portraitOutline);
      allShaderMats.push(ink);
    }
    if (portraitOutline) portraitOutline.visible = visible;
  };

  const applyGraphicLook = (lookId: GraphicLookId, controlsPatch?: Partial<GraphicLookControls> | null) => {
    activeGraphicLook = lookId;
    if (controlsPatch !== undefined) activeLookControls = controlsPatch;
    const def = GRAPHIC_LOOKS[lookId] ?? GRAPHIC_LOOKS.standard;
    const eff = resolveEffectiveLookControls(lookId, activeLookControls);
    const isPainterly = lookId === 'painterly_skin';
    const isGraphic = lookId !== 'standard' && !isPainterly;
    const p = def.palette;
    setPortraitOutline(isPainterly && !isClayActive);

    // Apply head & body skin graphic uniforms (preserve authored charcoal skin on Violet Harlequin & dark skins!)
    const skinLuma = new THREE.Color(config.skin.baseColor).getHSL({ h: 0, s: 0, l: 0 }).l;
    const preserveOwnSkin =
      Boolean(p.preserveCharSkin) &&
      (config.outfit.style === 'violet_harlequin' || skinLuma < 0.50);
    const authoredSkin = new THREE.Color(config.skin.baseColor);
    const litSkin = new THREE.Color(p.litSkin);
    if (preserveOwnSkin) litSkin.copy(authoredSkin);
    else if (!p.eclipseFace && p.monochrome === 0) litSkin.lerp(authoredSkin, 0.58);
    const shadowTint = preserveOwnSkin
      ? (activeLookControls?.shadowTint ?? '#2f2f3d')
      : (activeLookControls?.shadowTint ?? p.shadowSkin);
    const shadowSkin = new THREE.Color(shadowTint);
    if (!activeLookControls?.shadowTint && !preserveOwnSkin && !p.eclipseFace && p.monochrome === 0) {
      shadowSkin.lerp(authoredSkin.multiplyScalar(0.52), 0.28);
    }

    const setSkinLook = (mat: THREE.ShaderMaterial, isHead: boolean) => {
      const u = mat.uniforms;
      if (u.uGraphicMode) u.uGraphicMode.value = isGraphic ? 1.0 : 0.0;
      if (u.uPainterlySkin) u.uPainterlySkin.value = isPainterly ? 1.0 : 0.0;
      if (u.uLitColor) (u.uLitColor.value as THREE.Color).copy(litSkin);
      if (u.uShadowColor) (u.uShadowColor.value as THREE.Color).copy(shadowSkin);
      if (u.uRimColor && (isGraphic || isPainterly)) (u.uRimColor.value as THREE.Color).set(p.rimColor);
      if (u.uBandThreshold) u.uBandThreshold.value = eff.bandThreshold;
      if (u.uEdgeSharpness) u.uEdgeSharpness.value = eff.edgeSharpness;
      if (u.uRimAmount) u.uRimAmount.value = eff.rimAmount;
      if (u.uEclipseMode) u.uEclipseMode.value = p.eclipseFace ? 1.0 : 0.0;
      if (u.uMonochrome) u.uMonochrome.value = p.monochrome;
      if (u.uKeyDir) (u.uKeyDir.value as THREE.Vector3).set(...(isGraphic ? p.keyDir : activeStudio.keyDir)).normalize();
      if (isHead && u.uFacePlaneSimplify) u.uFacePlaneSimplify.value = eff.facePlaneSimplify;
    };
    if (!headShaderOverride) setSkinLook(headMat, true);
    if (!bodyShaderOverride) setSkinLook(skinMat, false);
    syncStylizedFaceUniforms(config.head);

    // Apply outfit graphic uniforms
    if (outfitRuntime) {
      for (const m of outfitRuntime.materials) {
        const u = m.uniforms;
        if (u.uGraphicMode) u.uGraphicMode.value = isGraphic ? 1.0 : 0.0;
        if (u.uFabricHalftone) u.uFabricHalftone.value = p.fabricHalftone;
        if (u.uEclipseMode) u.uEclipseMode.value = p.eclipseFace ? 1.0 : 0.0;
        if (u.uMonochrome) u.uMonochrome.value = p.monochrome;
        if (u.uBandThreshold) u.uBandThreshold.value = eff.bandThreshold;
        if (u.uEdgeSharpness) u.uEdgeSharpness.value = eff.edgeSharpness;
        if (u.uRimAmount) u.uRimAmount.value = eff.rimAmount;
        if (u.uInkDensity) u.uInkDensity.value = eff.inkDensity;
        if (u.uKeyDir) (u.uKeyDir.value as THREE.Vector3).set(...(isGraphic ? p.keyDir : activeStudio.keyDir)).normalize();
        if (isGraphic && u.uBaseColor && u.uIsRidge?.value < 0.5) {
          (u.uBaseColor.value as THREE.Color).set(p.outfitBase);
        }
        if (isGraphic && u.uRidgeColor) (u.uRidgeColor.value as THREE.Color).set(p.outfitRidge);
        if (isGraphic && u.uRimGlintColor) (u.uRimGlintColor.value as THREE.Color).set(p.outfitGlint);
        if (isGraphic && u.uRimLightColor) (u.uRimLightColor.value as THREE.Color).set(p.rimColor);
      }
    }

    // Apply hair color/rim adjustment for R1 monochrome looks without destroying saved hair color!
    if (hairMeshGroupMeshes.length > 0 && resolvedHairSource !== 'hairmesh_violet') {
      for (const hm of hairMeshGroupMeshes) {
        const mat = hm.material;
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          const baseCol = isGraphic
            ? new THREE.Color(p.hairBase)
            : isPainterly
              ? new THREE.Color(p.hairBase).lerp(savedStdColors.get(mat) ?? new THREE.Color(config.hair.baseColor), 0.35)
              : (savedStdColors.get(mat) ?? new THREE.Color(config.hair.baseColor));
          mat.color.copy(baseCol);
          mat.sheenColor.set(p.hairRim);
          mat.clearcoat = isPainterly ? 0.16 : Math.min(0.24, p.hairGlintSharp * 0.28);
          mat.sheen = isPainterly ? 0.58 : 0.32;
        }
      }
    }

    // Drive DynamicFaceEngine Eclipse white almond openings / Monochrome ink values live!
    if (faceView) {
      faceView.setLookOverrides?.({
        eclipseFace: p.eclipseFace,
        monochrome: p.monochrome,
        softPortrait: isPainterly,
      });
      keyLightDir.set(...(isGraphic ? p.keyDir : activeStudio.keyDir)).normalize();
      if (faceState && activeFaceDoc) {
        const fr = evaluateFaceFrame(activeFaceDoc, faceState, faceControls, 0);
        faceView.sync(fr, activeFaceDoc, keyLightDir);
      }
    }
  };

  // Apply initial graphic look immediately!
  if (activeGraphicLook !== 'standard') {
    applyGraphicLook(activeGraphicLook, activeLookControls);
  }

  let currentPose: 'rest' | 'contrapposto' | 'vesper_cast' = config.pose;
  let elapsed = 0;
  const heelH = config.outfit.enabled ? config.outfit.heelHeight : config.elongation.heelHeight;
  const rightHandBone = anatomy.boneByName.get('hand_r');

  const setClayMode = (clay: boolean) => {
    isClayActive = clay;
    setPortraitOutline(!clay && activeGraphicLook === 'painterly_skin');
    const val = clay ? 1.0 : 0.0;
    for (const m of allShaderMats) {
      if (m.uniforms.uClayMode) m.uniforms.uClayMode.value = val;
    }
    teethMat.color.set(clay ? '#9a9a9e' : '#e6ddd4');
    mouthInnerMat.color.set(clay ? '#66666a' : '#3b0e18');
    for (const [mat, origCol] of savedStdColors.entries()) {
      mat.color.copy(clay ? new THREE.Color('#6f7178') : origCol);
    }
    if (faceView) faceView.group.visible = !clay;
    if (!clay && activeGraphicLook !== 'standard') {
      applyGraphicLook(activeGraphicLook, activeLookControls);
    }
  };

  const setHairVisible = (visible: boolean) => {
    for (const obj of hairObjects) obj.visible = visible;
  };

  const setStudioLighting = (id: StudioLightingId) => {
    const cfg = STUDIO_LIGHTING_PRESETS[id] ?? STUDIO_LIGHTING_PRESETS.sculpt_studio;
    activeStudio = cfg;
    keyLightDir.set(...cfg.keyDir).normalize();
    if (!bodyShaderOverride) applyStudioLightingToShaderMaterial(skinMat, cfg, false);
    if (!headShaderOverride) applyStudioLightingToShaderMaterial(headMat, cfg, true);
    if (outfitRuntime) {
      for (const m of outfitRuntime.materials) {
        applyStudioLightingToShaderMaterial(m, cfg, false);
      }
    }
    if (activeGraphicLook !== 'standard') {
      applyGraphicLook(activeGraphicLook, activeLookControls);
    }
    if (faceView && activeFaceDoc && faceState) {
      const fr = evaluateFaceFrame(activeFaceDoc, faceState, faceControls, 0);
      faceView.sync(fr, activeFaceDoc, keyLightDir);
    }
  };

  const setWardrobeLayers = (layers: ReadonlyArray<WardrobeLayer> | undefined) => {
    wardrobeRuntime.dispose();
    wardrobeRuntime = compileAnatomyWardrobeLayers(layers, anatomy, pack, {
      baseOutfitEnabled: config.outfit.enabled && config.outfit.style !== 'none',
      baseOutfitStyle: config.outfit.style,
    });
    group.add(wardrobeRuntime.group);
  };

  if (options?.clayMode) setClayMode(true);

  // Apply initial pose immediately so single-frame captures match the pose on frame 0!
  syncAnatomyFromCanonicalRig(anatomy, rig, heelH, 'idle', currentPose, 0);
  if (outfitRuntime) {
    outfitRuntime.vfx.setVisible(
      config.outfit.enabled && config.outfit.showBloodVfx && currentPose === 'vesper_cast',
    );
    outfitRuntime.vfx.update(0, rightHandBone);
  }

  // Head-velocity secondary hair motion state
  const prevHeadPos = new THREE.Vector3();
  const curHeadPos = new THREE.Vector3();
  let hasPrevHead = false;
  let swaySmoothed = 0;

  const updateHeadShape = (
    headParams: AnatomyHeadParams,
    landmarkMapOverride?: HeadLandmarkMapData | null,
  ): boolean => {
    if (!blenderHeadPack || !headMeshRef) return false;
    const nextMode: HeadFamilyMode = headParams.mode ?? activeHeadMode;
    const modeChanged = nextMode !== activeHeadMode;
    if (modeChanged) {
      activeHeadMode = nextMode;
      headMeshRef.name = `blender_cc0_head_${nextMode}`;
      restLandmarks = getRestLandmarks(nextMode);
      activeLandmarkMap =
        landmarkMapOverride !== undefined
          ? landmarkMapOverride
          : (config.head?.landmarkMaps?.[nextMode] as HeadLandmarkMapData | undefined);
    }
    const activeDetail = config.detailLevel ?? 0.5;
    const defaultSubdiv: 0 | 1 | 2 = activeDetail < 0.25 ? 0 : activeDetail < 0.75 ? 1 : 2;
    const nextSubdiv = (headParams.subdivLevel >= 0 ? headParams.subdivLevel : defaultSubdiv) as 0 | 1 | 2;
    const hp: BlenderHeadParams = {
      ...createDefaultBlenderHeadParams(),
      mode: nextMode,
      feminine: headParams.feminine,
      jawWidth: headParams.jawWidth,
      chinWidth: headParams.chinWidth,
      chinLength: headParams.chinLength,
      cheekbone: headParams.cheekbone,
      noseScale: headParams.noseScale,
      browRidge: headParams.browRidge,
      lipFullness: headParams.lipFullness,
      upperLipVolume: headParams.upperLipVolume,
      lowerLipVolume: headParams.lowerLipVolume,
      craniumWidth: headParams.craniumWidth,
      craniumDepth: headParams.craniumDepth,
      vLine: headParams.vLine ?? 0.72,
      faceSmooth: headParams.faceSmooth ?? 0.85,
      faceShape: headParams.faceShape,
      subdivLevel: nextSubdiv,
      faceting: activeFaceting,
    };
    activeSubdivLevel = nextSubdiv;
    const built = buildBlenderHeadGeometry(blenderHeadPack, hp);
    attachHeadSkinRegionWeights(built.geometry);
    const oldGeo = headGeoRef;
    headMeshRef.geometry = built.geometry;
    headGeoRef = built.geometry;
    lastBuiltHead = built;
    if (portraitOutline) {
      portraitOutline.geometry = built.geometry;
    }
    if (oldGeo) {
      const idx = dollShellGeos.indexOf(oldGeo);
      if (idx >= 0) dollShellGeos.splice(idx, 1);
      oldGeo.dispose();
    }
    dollShellGeos.push(built.geometry);

    if (landmarkMapOverride !== undefined) activeLandmarkMap = landmarkMapOverride;
    activeEvaluatedLandmarks = resolveHeadLandmarks(headGeoRef, activeHeadMode, activeLandmarkMap).pins;
    syncHeadShaderLandmarks();
    syncStylizedFaceUniforms(headParams);

    if (baseFaceDoc && faceView) {
      activeFaceDoc = bindDoc(baseFaceDoc);
      if (activeFaceDoc) {
        faceView.refreshSurfaceProxy?.(headMeshRef);
        faceView.setDocument(activeFaceDoc);
        const def = GRAPHIC_LOOKS[activeGraphicLook] ?? GRAPHIC_LOOKS.standard;
        faceView.setLookOverrides?.({
          eclipseFace: def.palette.eclipseFace,
          monochrome: def.palette.monochrome,
          softPortrait: activeGraphicLook === 'painterly_skin',
        });
        if (faceState) {
          const fr = evaluateFaceFrame(activeFaceDoc, faceState, faceControls, 0);
          faceView.sync(fr, activeFaceDoc, keyLightDir);
        }
      }
    }
    if (overlayEnabled) {
      setLandmarkOverlay(true, overlaySelectedPin);
    }
    return true;
  };

  const getHeadCageState = (): HeadCageState | null => {
    if (!lastBuiltHead) return null;
    return {
      mode: activeHeadMode,
      cagePositions: lastBuiltHead.cagePositions,
      topologyInfo: lastBuiltHead.topologyInfo,
      safety: lastBuiltHead.safety,
      proportions: activeEvaluatedLandmarks
        ? measureFaceProportions(lastBuiltHead.cagePositions, activeEvaluatedLandmarks)
        : null,
      appliedDeltaCount: lastBuiltHead.appliedDeltaCount,
      editWarnings: lastBuiltHead.editWarnings,
      headScale: headScaleRef,
    };
  };

  void activeSubdivLevel;

  return {
    group,
    anatomy,
    headMesh: headMeshRef,
    face: faceController,
    setClayMode,
    setHairVisible,
    setStudioLighting,
    setGraphicLook: applyGraphicLook,
    setWardrobeLayers,
    setLandmarkOverlay,
    setLandmarkMap,
    updateHeadShape,
    getHeadCageState,
    getHeadSurfaceMap: () => (headGeoRef?.userData.headSurfaceMap as HeadSurfaceMap | undefined) ?? null,
    getHeadGeometry: () => headGeoRef,
    getEvaluatedLandmarks: () => activeEvaluatedLandmarks,
    setPose(pose) {
      currentPose = pose;
      syncAnatomyFromCanonicalRig(anatomy, rig, heelH, 'idle', currentPose, elapsed);
      if (outfitRuntime) {
        outfitRuntime.vfx.setVisible(
          config.outfit.enabled && config.outfit.showBloodVfx && currentPose === 'vesper_cast',
        );
        outfitRuntime.vfx.update(elapsed, rightHandBone);
      }
    },
    update(dt: number, activeRig: CanonicalRig, motionState: MotionState = 'idle') {
      if (Number.isFinite(dt) && dt > 0) elapsed += dt;
      syncAnatomyFromCanonicalRig(anatomy, activeRig, heelH, motionState, currentPose, elapsed);
      faceController.update(dt);
      if (outfitRuntime) {
        const showVfx =
          config.outfit.enabled &&
          config.outfit.showBloodVfx &&
          (currentPose === 'vesper_cast' || motionState === 'cast');
        outfitRuntime.vfx.setVisible(showVfx);
        if (showVfx) {
          outfitRuntime.vfx.update(elapsed, rightHandBone);
        }
      }

      // Update hair sway from head motion (only when legacy procedural groom is built)
      if (hairRuntime) {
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
      }
    },
    dispose() {
      group.removeFromParent();
      setLandmarkOverlay(false);
      wardrobeRuntime.dispose();
      violetOutfitRuntime?.dispose();
      faceController.dispose();
      anatomy.bodyGeometry.dispose();
      for (const g of anatomy.submeshGeometries.values()) g.dispose();
      for (const g of dollShellGeos) g.dispose();
      hairRuntime?.dispose();
      browsRuntime?.dispose();
      outfitRuntime?.dispose();
      for (const m of allShaderMats) m.dispose();
      for (const m of allStdMats) m.dispose();
      anatomy.skeleton.dispose();
    },
  };
}
