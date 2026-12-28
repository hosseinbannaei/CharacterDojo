import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Camera, Sun, Bone, RotateCcw } from 'lucide-react';
import {
  createCanonicalRig,
  applyProportions,
  syncRigRestProportions,
  computeBoneRestWorldPositions,
  type CanonicalRig,
} from '../engine/rig/canonicalRig';
import { buildCapsuleSkinnedPart, shouldUseAutoSkin } from '../engine/rig/autoSkinner';
import { loadCachedGlb } from '../engine/parts/glbLoaderCache';
import {
  DEFAULT_MATERIAL_ENHANCEMENTS,
  RECOMMENDED_MATERIAL_ENHANCEMENTS,
  createStylizedMaterialBundle,
  applyStylizedMaterialToObject,
  createBackdropTexture,
  syncCustomShaderFromBundle,
  VIEWPORT_LIGHTING_PRESETS,
  type StylizedMaterialBundle,
  type ViewportLightingMode,
} from '../engine/shaders/noirToonMaterial';
import { evaluateProceduralMotion, resetRigToRest } from '../engine/motion/proceduralMotion';
import { createFaceMaskController, type FaceMaskController } from '../engine/face/svgFaceMask';
import { WEAPON_PRESETS } from '../engine/parts/proceduralWeapons';
import { assembleProceduralCharacter, RECOMMENDED_HAIR_SHADING } from '../engine/procedural/assemble';
import { getCachedAnatomyPack, loadAnatomyPack } from '../engine/anatomy/anatomyData';
import { getCachedAnatomyLodPack, loadAnatomyLodPack } from '../engine/anatomy/anatomyLod';
import { STUDIO_LIGHTING_PRESETS } from '../engine/anatomy/shaderLibrary';
import { createPortraitStudioEnvMap } from '../engine/anatomy/vesperMaterials';
import {
  getCachedBlenderHeadPack,
  getCachedShibuHairTemplate,
  loadBlenderHeadPack,
  loadShibuHairTemplate,
} from '../engine/head/blenderHeadRuntime';
import { RECOMMENDED_BODY_OPTIONS } from '../engine/procedural/runtime';
import { setProceduralCoverage } from '../engine/procedural/transition';
import { getCoveredSlotOwners, useCharacterStore, type CameraPreset, type PartEntry } from '../store/useCharacterStore';
import { createHairGuideHandles } from './HairGuideHandles';
import { createGarmentRingHandles } from './GarmentRingHandles';
import { createFaceVertexHandles } from './FaceVertexHandles';

interface Viewport3DProps {
  onRigReady?: (rig: CanonicalRig) => void;
}

const CAMERA_PRESETS: Record<Exclude<CameraPreset, 'hair' | 'face'>, { pos: [number, number, number]; target: [number, number, number] }> = {
  isometric: { pos: [2.8, 3.3, 2.8], target: [0, 0.95, 0] },
  third_person: { pos: [0.45, 1.75, -2.5], target: [0, 1.15, 0.4] },
  front: { pos: [0, 1.06, 3.72], target: [0, 0.96, 0] },
  profile: { pos: [3.45, 1.04, 0], target: [0, 0.96, 0] },
  three_quarter: { pos: [2.35, 1.18, 2.55], target: [0, 0.96, 0] },
};

export const Viewport3D: React.FC<Viewport3DProps> = ({ onRigReady }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<CanonicalRig | null>(null);
  const matBundleRef = useRef<StylizedMaterialBundle | null>(null);
  const faceMaskRef = useRef<FaceMaskController | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const proceduralRef = useRef<ReturnType<typeof assembleProceduralCharacter> | null>(null);
  const hairHandlesRef = useRef<ReturnType<typeof createHairGuideHandles> | null>(null);
  const garmentHandlesRef = useRef<ReturnType<typeof createGarmentRingHandles> | null>(null);
  const faceVertexHandlesRef = useRef<ReturnType<typeof createFaceVertexHandles> | null>(null);
  const transitionRef = useRef<{
    rig: CanonicalRig;
    actor: ReturnType<typeof assembleProceduralCharacter>;
  } | null>(null);

  const appMode = useCharacterStore((s) => s.appMode);
  const assetPoseMode = useCharacterStore((s) => s.assetPoseMode);
  const project = useCharacterStore((s) => s.project);
  const manifest = useCharacterStore((s) => s.manifest);
  const silhouetteParts = useCharacterStore((s) => s.silhouetteParts);
  const portraitYaw = useCharacterStore((s) => s.portraitYaw);
  const cameraPreset = useCharacterStore((s) => s.cameraPreset);
  const lightingMode = useCharacterStore((s) => s.lightingMode);
  const transitionSource = useCharacterStore((s) => s.transitionSource);
  const transitionProgress = useCharacterStore((s) => s.transitionProgress);
  const showSkeleton = useCharacterStore((s) => s.showSkeleton);
  const wireframeMode = useCharacterStore((s) => s.wireframeMode);
  const duchessPreview = useCharacterStore((s) => s.duchessPreview);
  const expressionWeight = useCharacterStore((s) => s.expressionWeight);
  const anatomyHairVisible = useCharacterStore((s) => s.anatomyHairVisible);
  const anatomyPreviewExpression = useCharacterStore((s) => s.anatomyPreviewExpression);
  const anatomyGazePreview = useCharacterStore((s) => s.anatomyGazePreview);
  const anatomyBlinkPreview = useCharacterStore((s) => s.anatomyBlinkPreview);
  const anatomyDiagOverlay = useCharacterStore((s) => s.anatomyDiagOverlay);

  const [assetStatus, setAssetStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [assetError, setAssetError] = useState<string | null>(null);
  const [assetRetryNonce, setAssetRetryNonce] = useState(0);

  const setCameraPreset = useCharacterStore((s) => s.setCameraPreset);
  const setLightingMode = useCharacterStore((s) => s.setLightingMode);
  const setShowSkeleton = useCharacterStore((s) => s.setShowSkeleton);
  const setWireframeMode = useCharacterStore((s) => s.setWireframeMode);
  const silhouetteMode = lightingMode === 'silhouette';

  // Initialize Three.js Scene
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c0d12');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(40, container.clientWidth / container.clientHeight, 0.1, 100);
    camera.position.set(...CAMERA_PRESETS.isometric.pos);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(...CAMERA_PRESETS.isometric.target);
    controls.update();
    controlsRef.current = controls;

    // Ground Grid + MOBA Selection Ring
    const grid = new THREE.GridHelper(8, 16, 0x27272a, 0x18181b);
    scene.add(grid);

    const ringGeo = new THREE.RingGeometry(0.46, 0.52, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.45 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.004;
    scene.add(ring);

    // Shadow-catching floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(3.5, 32),
      new THREE.ShadowMaterial({ opacity: 0.35 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
    dirLight.position.set(3, 6, 4);
    dirLight.castShadow = true;
    scene.add(dirLight);
    const groomFill = new THREE.HemisphereLight('#f6ebff', '#222033', 1.4);
    const groomRim = new THREE.DirectionalLight('#b9c9ff', 2.25);
    groomRim.position.set(-2.4, 3.2, -3.5);
    const groomSoftbox = new THREE.DirectionalLight('#fff4e7', 2.05);
    groomSoftbox.position.set(-.9, 2.9, 3.2);
    scene.add(groomFill, groomRim, groomSoftbox);

    // Canonical 19-bone rig
    const rig = createCanonicalRig();
    scene.add(rig.rootGroup);
    rigRef.current = rig;
    onRigReady?.(rig);

    // Material bundle
    const initialState = useCharacterStore.getState();
    const matBundle = createStylizedMaterialBundle(
      initialState.project.material,
      initialState.duchessPreview ? RECOMMENDED_MATERIAL_ENHANCEMENTS : DEFAULT_MATERIAL_ENHANCEMENTS,
    );
    matBundleRef.current = matBundle;

    // 2D SVG Face Mask
    const clock = new THREE.Clock();
    let rafId = 0;
    let previousTime = 0;
    let portraitLighting = false;
    const portraitEnvMap = createPortraitStudioEnvMap(renderer);
    const defaultExposure = renderer.toneMappingExposure;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const state = useCharacterStore.getState();
      const grooming = state.cameraPreset === 'hair';
      const usePortraitLighting =
        state.project.anatomy?.enabled === true &&
        state.project.anatomy.studioLighting === 'portrait_studio' &&
        state.lightingMode !== 'neutral_clay' &&
        state.lightingMode !== 'silhouette' &&
        !grooming;
      if (usePortraitLighting !== portraitLighting) {
        portraitLighting = usePortraitLighting;
        const portrait = STUDIO_LIGHTING_PRESETS.portrait_studio;
        dirLight.color.set(portraitLighting ? portrait.keyColor : '#ffffff');
        dirLight.intensity = portraitLighting ? portrait.keyIntensity : 1.5;
        if (portraitLighting) dirLight.position.set(...portrait.keyDir).multiplyScalar(5);
        else dirLight.position.set(3, 6, 4);
        groomFill.color.set(portraitLighting ? portrait.hemiSky : '#f6ebff');
        groomFill.groundColor.set(portraitLighting ? portrait.hemiGround : '#222033');
        groomFill.intensity = portraitLighting ? portrait.hemiIntensity : 1.4;
        groomRim.color.set(portraitLighting ? portrait.rimColor : '#b9c9ff');
        groomRim.intensity = portraitLighting ? portrait.rimIntensity : 2.25;
        if (portraitLighting) groomRim.position.set(...portrait.rimDir).multiplyScalar(5);
        else groomRim.position.set(-2.4, 3.2, -3.5);
        groomSoftbox.color.set(portraitLighting ? portrait.fillColor : '#fff4e7');
        groomSoftbox.intensity = portraitLighting ? portrait.fillIntensity : 2.05;
        if (portraitLighting) groomSoftbox.position.set(...portrait.fillDir).multiplyScalar(5);
        else groomSoftbox.position.set(-0.9, 2.9, 3.2);
        renderer.toneMapping = portraitLighting ? THREE.NeutralToneMapping : THREE.NoToneMapping;
        renderer.toneMappingExposure = portraitLighting ? portrait.exposure : defaultExposure;
        scene.environment = portraitLighting ? portraitEnvMap : null;
        dirLight.shadow.map?.dispose();
        dirLight.shadow.map = null;
        dirLight.shadow.mapSize.setScalar(portraitLighting ? 2048 : 512);
        dirLight.shadow.normalBias = portraitLighting ? 0.006 : 0;
      }
      const editingRings =
        state.wardrobeRingEditMode &&
        state.appMode === 'forge' &&
        state.project.buildMode === 'procedural' &&
        state.cameraPreset !== 'hair' &&
        state.lightingMode !== 'silhouette';

      syncRigRestProportions(rig, state.project.proportions);
      if (
        grooming ||
        editingRings ||
        state.lightingMode === 'neutral_clay' ||
        (state.appMode === 'assets' && state.assetPoseMode === 'a_pose')
      ) {
        resetRigToRest(rig);
      } else {
        evaluateProceduralMotion(rig, state.project.motion, t);
      }
      const baseElev = state.project.proceduralBody.rootElevation ?? 0;
      if (baseElev > 0) {
        const floatBob = state.lightingMode === 'neutral_clay' ? 0 : Math.sin(t * 2.0) * 0.045;
        rig.bones.root.position.y = (baseElev + floatBob) / Math.max(0.5, state.project.proportions.height);
      }
      applyProportions(rig, state.project.proportions);
      proceduralRef.current?.update(Math.min(t - previousTime, 0.05));
      const transition = transitionRef.current;
      if (transition?.rig.rootGroup.visible) {
        evaluateProceduralMotion(transition.rig, state.project.motion, t);
        transition.actor.update(Math.min(t - previousTime, 0.05));
      }
      previousTime = t;
      rig.helper.visible = state.showSkeleton || state.appMode === 'assets';
      groomFill.visible = groomRim.visible = groomSoftbox.visible = grooming || portraitLighting;
      ring.visible = grid.visible = floor.visible = !grooming;
      hairHandlesRef.current?.sync();
      garmentHandlesRef.current?.sync();
      faceVertexHandlesRef.current?.sync();
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    const dollPicker = new THREE.Raycaster();
    let clickStart: { x: number; y: number } | undefined;
    const markDollClick = (event: PointerEvent) => {
      clickStart = event.button === 0 ? { x: event.clientX, y: event.clientY } : undefined;
    };
    const pickDollArm = (event: PointerEvent) => {
      const start = clickStart;
      clickStart = undefined;
      const state = useCharacterStore.getState();
      if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5 ||
          state.appMode !== 'forge' || state.project.buildMode !== 'procedural' ||
          !state.project.proceduralBody.guideRecipe?.dollArms) return;
      const candidates = (['L', 'R'] as const).flatMap((side) =>
        ['socket.', 'arm.'].flatMap((prefix) => {
          const node = rig.rootGroup.getObjectByName(prefix + side);
          return node ? [node] : [];
        }),
      );
      const rect = renderer.domElement.getBoundingClientRect();
      dollPicker.setFromCamera(new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((event.clientY - rect.top) / rect.height) * 2,
      ), camera);
      let hit: THREE.Object3D | undefined = dollPicker.intersectObjects(candidates, true)[0]?.object;
      while (hit && !candidates.includes(hit)) hit = hit.parent ?? undefined;
      if (hit) state.selectDollArm(hit.name.endsWith('.L') ? 'L' : 'R');
    };
    const hairHandles = createHairGuideHandles({
      domElement: renderer.domElement,
      camera,
      controls,
      getHairGroup: () => {
        const s = useCharacterStore.getState();
        if (s.cameraPreset !== 'hair' || s.project.proceduralBody.hair !== 'authored') return null;
        return rig.bones.head.getObjectByName('procedural_authored_hair') ?? null;
      },
      getRecipe: () => useCharacterStore.getState().project.proceduralBody.hairRecipe,
      getSelectedGuideId: () => useCharacterStore.getState().hairSelectedGuideId,
      getDragPlane: () => useCharacterStore.getState().hairDragPlane,
      onSelectGuide: (id) => useCharacterStore.getState().setHairSelectedGuideId(id),
      onCommitRecipe: (committed) =>
        useCharacterStore.getState().commitHairRecipe(committed),
    });
    hairHandlesRef.current = hairHandles;

    const garmentHandles = createGarmentRingHandles({
      domElement: renderer.domElement,
      camera,
      controls,
      getRootGroup: () => {
        const s = useCharacterStore.getState();
        if (
          !s.wardrobeRingEditMode ||
          s.appMode !== 'forge' ||
          s.project.buildMode !== 'procedural' ||
          s.cameraPreset === 'hair' ||
          s.lightingMode === 'silhouette'
        ) {
          return null;
        }
        return rig.skinnedRoot;
      },
      getWardrobe: () => useCharacterStore.getState().project.proceduralBody.wardrobe,
      getProportions: () => useCharacterStore.getState().project.proportions,
      getBody: () => useCharacterStore.getState().project.proceduralBody,
      getSelection: () => {
        const s = useCharacterStore.getState();
        return {
          layerId: s.wardrobeSelectedLayerId,
          ringId: s.wardrobeSelectedRingId,
          pointId: s.wardrobeSelectedPointId,
        };
      },
      getDragPlane: () => useCharacterStore.getState().wardrobeDragPlane,
      onSelect: (sel) => useCharacterStore.getState().setWardrobeSelection(sel),
      onCommitWardrobe: (next) => useCharacterStore.getState().commitWardrobe(next),
    });
    garmentHandlesRef.current = garmentHandles;

    const faceVertexHandles = createFaceVertexHandles({
      domElement: renderer.domElement,
      camera,
      controls,
      getAnatomyHandle: () => proceduralRef.current?.anatomyHandle ?? null,
      getAnatomyConfig: () => useCharacterStore.getState().project.anatomy,
      getState: () => {
        const s = useCharacterStore.getState();
        return {
          enabled: s.faceVertexEditEnabled && !s.project.anatomy?.portrait && Boolean(s.project.anatomy?.enabled),
          showWireframe: s.faceVertexShowWireframe,
          regionFilter: s.faceVertexRegionFilter,
          selectedVertexIds: s.faceVertexSelectedIds,
          dragAxis: s.faceVertexDragAxis,
          softRadiusMm: s.faceVertexSoftRadiusMm,
        };
      },
      onSelectVertices: (ids) => useCharacterStore.getState().setFaceVertexSelectedIds(ids),
      onCommitAnatomy: (next, recordUndo) => useCharacterStore.getState().commitAnatomy(next, recordUndo),
    });
    faceVertexHandlesRef.current = faceVertexHandles;

    renderer.domElement.addEventListener('pointerdown', markDollClick);
    renderer.domElement.addEventListener('pointerup', pickDollArm);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', markDollClick);
      renderer.domElement.removeEventListener('pointerup', pickDollArm);
      hairHandles.dispose();
      hairHandlesRef.current = null;
      garmentHandles.dispose();
      garmentHandlesRef.current = null;
      faceVertexHandles.dispose();
      faceVertexHandlesRef.current = null;
      controls.dispose();
      matBundle.dispose();
      faceMaskRef.current?.dispose();
      faceMaskRef.current = null;
      proceduralRef.current?.dispose();
      proceduralRef.current = null;
      ringGeo.dispose();
      ringMat.dispose();
      floor.geometry.dispose();
      floor.material.dispose();
      grid.geometry.dispose();
      grid.material.dispose();
      portraitEnvMap.dispose();
      scene.environment = null;
      dirLight.shadow.dispose();
      sceneRef.current = null;
      rigRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [onRigReady]);

  // Camera preset transitions
  const resetCamera = useCallback(() => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    if (cameraPreset === 'hair') {
      const proportions = useCharacterStore.getState().project.proportions;
      const headY = computeBoneRestWorldPositions(proportions).head.y * proportions.height;
      cam.position.set(.36, headY + .08, 1.53);
      ctrl.target.set(0, headY - .045, 0);
    } else if (cameraPreset === 'face') {
      const ah = proceduralRef.current?.anatomyHandle;
      if (ah?.headMesh) {
        const wp = new THREE.Vector3();
        ah.headMesh.getWorldPosition(wp);
        framePortrait(cam, wp, portraitYaw);
        ctrl.target.set(wp.x, wp.y - 0.015, wp.z + 0.02);
      } else {
        const proportions = useCharacterStore.getState().project.proportions;
        const headY = computeBoneRestWorldPositions(proportions).head.y * proportions.height;
        cam.position.set(0, headY + 0.06, 0.72);
        ctrl.target.set(0, headY + 0.04, 0.02);
      }
    } else {
      const p = CAMERA_PRESETS[cameraPreset];
      cam.position.set(...p.pos);
      ctrl.target.set(...p.target);
    }
    ctrl.update();
  }, [cameraPreset, portraitYaw]);
  useEffect(() => { resetCamera(); }, [resetCamera]);

  // Lighting backdrop & shader uniforms
  useEffect(() => {
    const scene = sceneRef.current;
    if (scene) {
      const prevBg = scene.background;
      if (prevBg instanceof THREE.Texture) {
        prevBg.dispose();
      }
      scene.background = cameraPreset === 'hair' ? new THREE.Color('#39343f') : createBackdropTexture(lightingMode);
    }
    matBundleRef.current?.setEnhancements(
      duchessPreview ? RECOMMENDED_MATERIAL_ENHANCEMENTS : DEFAULT_MATERIAL_ENHANCEMENTS,
    );
    matBundleRef.current?.update(project.material, lightingMode);
  }, [lightingMode, project.material, cameraPreset, duchessPreview]);

  // Diagnostic wireframe & neutral-clay material overrides
  useEffect(() => {
    const rig = rigRef.current;
    const bundle = matBundleRef.current;
    if (!rig || !bundle) return;
    const isClay = lightingMode === 'neutral_clay';
    for (const mat of [bundle.primary, bundle.secondary, bundle.accent]) {
      mat.wireframe = wireframeMode;
    }
    rig.rootGroup.traverse((child) => {
      if (child.name === 'procedural_face') {
        child.visible = !isClay;
      }
      if (!(child instanceof THREE.Mesh) || child.userData.isOutline) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m && 'wireframe' in m) {
          (m as THREE.Material & { wireframe: boolean }).wireframe = wireframeMode;
        }
        if (m instanceof THREE.ShaderMaterial) {
          if (m !== bundle.primary && m !== bundle.secondary && m !== bundle.accent) {
            syncCustomShaderFromBundle(m, bundle.primary);
          }
          if (m.uniforms.uClayMode) {
            m.uniforms.uClayMode.value = isClay ? 1.0 : 0.0;
          }
          if (m.uniforms.uPainterlyMode) {
            m.uniforms.uPainterlyMode.value = project.material.preset === 'painterly_anime' ? 1.0 : 0.0;
          }
          if (m.uniforms.uLightDir) {
            const p = VIEWPORT_LIGHTING_PRESETS[lightingMode];
            m.uniforms.uLightDir.value.set(...p.keyDir).normalize();
            if (m.uniforms.uKeyColor) m.uniforms.uKeyColor.value.set(p.keyColor);
            if (m.uniforms.uKeyIntensity) m.uniforms.uKeyIntensity.value = p.keyIntensity;
            if (m.uniforms.uHemiSky) m.uniforms.uHemiSky.value.set(p.hemiSky);
            if (m.uniforms.uHemiGround) m.uniforms.uHemiGround.value.set(p.hemiGround);
            if (m.uniforms.uHemiIntensity) m.uniforms.uHemiIntensity.value = p.hemiIntensity;
            if (m.uniforms.uRimBoost) m.uniforms.uRimBoost.value = p.rimBoost;
            if (m.uniforms.uToonBands) {
              m.uniforms.uToonBands.value = isClay ? 5 : project.material.toonBands;
            }
          }
        }
      }
    });
    const outlineVis = !isClay && !silhouetteMode && project.material.outlineWidth > 0.0005;
    rig.rootGroup.traverse((child) => {
      if (child instanceof THREE.Mesh && child.userData.isOutline) {
        child.visible = outlineVis;
      }
    });
  }, [wireframeMode, lightingMode, silhouetteMode, project, duchessPreview]);

  // Update Face Mask
  useEffect(() => {
    const rig = rigRef.current;
    if (!rig || project.buildMode === 'procedural') return;
    const faceMask = createFaceMaskController();
    rig.sockets.faceMask.add(faceMask.mesh);
    faceMask.update(project.faceMask);
    faceMaskRef.current = faceMask;
    return () => {
      faceMask.mesh.removeFromParent();
      if (faceMaskRef.current === faceMask) {
        faceMask.dispose();
        faceMaskRef.current = null;
      }
    };
  }, [project.buildMode, project.faceMask, onRigReady]);

  const isReferenceLowPolyTarget =
    project.buildMode === 'procedural' &&
    Boolean(project.proceduralBody.guideRecipe?.id?.startsWith('reference_low_poly'));
  const syncMaterialDep = isReferenceLowPolyTarget
    ? `${project.material.preset}|${project.material.outlineWidth}|${project.material.outlineColor}|${project.material.flatShading}|${Boolean(project.material.referenceLighting)}`
    : project.material;

  // Separate geometry-affecting body config from live head shape & dynamicFace edits
  // so face-proportion sliders and direct vertex drags NEVER rebuild the body!
  const anatomyRebuildKey = project.anatomy
    ? JSON.stringify({
        ...project.anatomy,
        dynamicFace: undefined,
        head: project.anatomy.head ? { mode: project.anatomy.head.mode } : undefined,
      })
    : null;
  const anatomyHeadKey = project.anatomy?.head
    ? JSON.stringify(project.anatomy.head)
    : null;
  const anatomyDynamicFaceKey = project.anatomy?.dynamicFace
    ? `${project.anatomy.dynamicFace.enabled}|${project.anatomy.dynamicFace.presetId}`
    : 'none';

  // Sync Modular Parts or Silhouette-Reconstructed Parts onto Rig Sockets
  useEffect(() => {
    const rig = rigRef.current;
    const matBundle = matBundleRef.current;
    if (!rig || !matBundle) return;

    let cancelled = false;

    const clearSocket = (socketName: string) => {
      const sock = rig.sockets[socketName];
      if (!sock) return;
      for (let i = sock.children.length - 1; i >= 0; i--) {
        const child = sock.children[i];
        if (child.name === 'svg_face_mask') continue;
        sock.remove(child);
      }
    };

    const clearAllEquipped = () => {
      const allSockets = Object.keys(rig.sockets).filter((k) => k !== 'faceMask');
      for (const s of allSockets) clearSocket(s);
      while (rig.skinnedRoot.children.length > 0) {
        rig.skinnedRoot.remove(rig.skinnedRoot.children[0]);
      }
    };

    const syncParts = async () => {
      if (project.buildMode === 'procedural') {
        if (project.anatomy?.enabled) {
          const needsLoad =
            !getCachedAnatomyPack() ||
            !getCachedAnatomyLodPack() ||
            !getCachedBlenderHeadPack() ||
            !getCachedShibuHairTemplate();
          if (needsLoad) {
            setAssetStatus('loading');
            setAssetError(null);
            try {
              const [p, _lod, _head] = await Promise.all([
                loadAnatomyPack(),
                loadAnatomyLodPack(),
                loadBlenderHeadPack(),
                loadShibuHairTemplate(),
              ]);
              if (cancelled) return;
              if (!p) {
                throw new Error('Could not load anatomy pack (/anatomy/mpfb_anatomy.cdmp).');
              }
              setAssetStatus('idle');
            } catch (err) {
              if (cancelled) return;
              setAssetStatus('error');
              setAssetError(err instanceof Error ? err.message : 'Failed to load character assets.');
              return;
            }
          } else {
            setAssetStatus('idle');
            setAssetError(null);
          }
          if (cancelled) return;
        } else {
          setAssetStatus('idle');
          setAssetError(null);
        }
        proceduralRef.current?.dispose();
        proceduralRef.current = null;
        clearAllEquipped();
        matBundle.setEnhancements(
          duchessPreview ? RECOMMENDED_MATERIAL_ENHANCEMENTS : DEFAULT_MATERIAL_ENHANCEMENTS,
        );
        const faceOptions = duchessPreview ? { animate: true } : undefined;
        const bodyOptions = duchessPreview ? RECOMMENDED_BODY_OPTIONS : undefined;
        const hairOptions = duchessPreview
          ? { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING }
          : undefined;
        proceduralRef.current = assembleProceduralCharacter(
          rig,
          project,
          matBundle,
          silhouetteMode,
          faceOptions,
          bodyOptions,
          hairOptions,
        );
        const storeState = useCharacterStore.getState();
        const ah = proceduralRef.current.anatomyHandle;
        if (ah) {
          ah.setHairVisible(storeState.anatomyHairVisible);
          ah.setClayMode(storeState.lightingMode === 'neutral_clay');
          const expr =
            storeState.anatomyPreviewExpression ??
            project.anatomy?.dynamicFace?.defaultExpression ??
            'neutral';
          ah.face.setExpressionPreset(expr, true);
          ah.face.setControls({
            gazeX: storeState.anatomyGazePreview.x,
            gazeY: storeState.anatomyGazePreview.y,
            blinkLeft: storeState.anatomyBlinkPreview.left,
            blinkRight: storeState.anatomyBlinkPreview.right,
          });
          ah.face.setDiagnosticOverlay(storeState.anatomyDiagOverlay);
          if (storeState.cameraPreset === 'face' && ah.headMesh && cameraRef.current && controlsRef.current) {
            const wp = new THREE.Vector3();
            ah.headMesh.getWorldPosition(wp);
            framePortrait(cameraRef.current, wp, storeState.portraitYaw);
            controlsRef.current.target.set(wp.x, wp.y - 0.015, wp.z + 0.02);
            controlsRef.current.update();
          }
        } else {
          const exprWeight = duchessPreview ? storeState.expressionWeight : 0;
          proceduralRef.current.face.setExpressionWeight?.(exprWeight);
        }
        setProceduralCoverage(rig.rootGroup, storeState.transitionProgress);
        return;
      } else if (project.buildMode === 'silhouette' && silhouetteParts) {
        proceduralRef.current?.dispose();
        proceduralRef.current = null;
        clearAllEquipped();
        const map: Array<[string, THREE.BufferGeometry, string]> = [
          ['head', silhouetteParts.head, 'head'],
          ['torso', silhouetteParts.torso, 'torso'],
          ['pelvis', silhouetteParts.pelvis, 'pelvis'],
          ['upperArm.L', silhouetteParts.upperArmL, 'upperArm'],
          ['upperArm.R', silhouetteParts.upperArmR, 'upperArm'],
          ['upperLeg.L', silhouetteParts.upperLegL, 'upperLeg'],
          ['upperLeg.R', silhouetteParts.upperLegR, 'upperLeg'],
        ];
        for (const [sockName, geo, slot] of map) {
          const mesh = new THREE.Mesh(geo);
          mesh.name = `sil_${sockName}`;
          applyStylizedMaterialToObject(mesh, slot, matBundle, project.material, silhouetteMode);
          rig.sockets[sockName]?.add(mesh);
        }
      } else if (manifest) {
        const pairedSlots: Record<string, string[]> = {
          head: ['head'],
          neck: ['neck'],
          torso: ['torso'],
          pelvis: ['pelvis'],
          hair: ['hair'],
          accessory: ['accessory'],
          upperArm: ['upperArm.L', 'upperArm.R'],
          lowerArm: ['lowerArm.L', 'lowerArm.R'],
          hand: ['hand.L', 'hand.R'],
          upperLeg: ['upperLeg.L', 'upperLeg.R'],
          lowerLeg: ['lowerLeg.L', 'lowerLeg.R'],
          foot: ['foot.L', 'foot.R'],
        };

        const coveredSlots = getCoveredSlotOwners(project.parts, manifest);
        const loadedList: Array<{
          slot: string;
          targetSockets: string[];
          entry: PartEntry;
          scene: THREE.Group;
        }> = [];

        for (const [slot, targetSockets] of Object.entries(pairedSlots)) {
          if (coveredSlots[slot]) continue;
          const partId = project.parts[slot];
          if (!partId) continue;
          const entry = manifest.slots[slot]?.find((e) => e.id === partId);
          if (!entry) continue;
          try {
            const scene = await loadCachedGlb(entry.file);
            if (cancelled) return;
            loadedList.push({ slot, targetSockets, entry, scene });
          } catch (err) {
            console.warn('Failed to load part', entry.file, err);
          }
        }

        if (cancelled) return;
        clearAllEquipped();

        // Snapshot proportioned rest bind pose cleanly before binding SkinnedMeshes
        resetRigToRest(rig);
        applyProportions(rig, project.proportions);
        rig.rootGroup.updateMatrixWorld(true);
        rig.skeleton.calculateInverses();
        const skinnedBindMatrix = rig.skinnedRoot.matrixWorld.clone();

        for (const { slot, targetSockets, entry, scene } of loadedList) {
          const useAutoSkin = shouldUseAutoSkin(slot, entry);
          for (const sockName of targetSockets) {
            if (useAutoSkin) {
              const side: 'L' | 'R' | 'C' = sockName.endsWith('.R')
                ? 'R'
                : sockName.endsWith('.L')
                  ? 'L'
                  : 'C';
              const skinnedGroup = buildCapsuleSkinnedPart(
                scene,
                slot,
                side,
                entry,
                rig,
                project.proportions,
                matBundle,
                project.material,
                silhouetteMode,
                skinnedBindMatrix,
              );
              rig.skinnedRoot.add(skinnedGroup);
            } else {
              const inst = scene.clone(true);
              inst.name = `${slot}_${sockName}`;
              if (entry.defaultTransform) {
                const { position, rotation, scale } = entry.defaultTransform;
                inst.position.set(position[0], position[1], position[2]);
                inst.rotation.set(
                  THREE.MathUtils.degToRad(rotation[0]),
                  THREE.MathUtils.degToRad(rotation[1]),
                  THREE.MathUtils.degToRad(rotation[2]),
                );
                inst.scale.set(scale[0], scale[1], scale[2]);
              }
              applyStylizedMaterialToObject(inst, slot, matBundle, project.material, silhouetteMode);
              rig.sockets[sockName]?.add(inst);
            }
          }
        }
      } else {
        clearAllEquipped();
      }

      // Attach Procedural Weapon
      const weaponId = project.parts.weapon;
      if (weaponId && weaponId !== 'weapon/none') {
        const preset = WEAPON_PRESETS.find((w) => w.id === weaponId);
        if (preset) {
          const geo = preset.createGeometry();
          const mesh = new THREE.Mesh(geo);
          mesh.name = 'weapon_mesh';
          applyStylizedMaterialToObject(mesh, 'weapon', matBundle, project.material, silhouetteMode);
          rig.sockets['weapon.R']?.add(mesh);
        }
      }
    };

    syncParts();
    return () => {
      cancelled = true;
      proceduralRef.current?.dispose();
      proceduralRef.current = null;
    };
  }, [
    project.buildMode,
    project.parts,
    project.proportions,
    project.proceduralBody,
    project.faceMask,
    anatomyRebuildKey,
    anatomyDynamicFaceKey,
    assetRetryNonce,
    syncMaterialDep,
    manifest,
    silhouetteParts,
    silhouetteMode,
    duchessPreview,
  ]);

  // Live non-rebuilding Head Sculpt + FaceShape + Vertex Deltas update (keeps body/skeleton intact!)
  useEffect(() => {
    const ah = proceduralRef.current?.anatomyHandle;
    if (!ah || !project.anatomy?.head) return;
    const activeHeadMode = project.anatomy.head.mode ?? 'generic';
    const storedMap = project.anatomy.head.landmarkMaps?.[activeHeadMode] as
      | import('../engine/head/headLandmarks').HeadLandmarkMapData
      | undefined;
    ah.updateHeadShape(project.anatomy.head, storedMap ?? null);
    faceVertexHandlesRef.current?.sync();
  }, [anatomyHeadKey]);

  // Live non-rebuilding DynamicFace document, landmarks, expression, graphic look, hair-visibility, gaze, blink & clay updates!
  useEffect(() => {
    const ah = proceduralRef.current?.anatomyHandle;
    if (!ah || !project.anatomy) return;
    ah.setHairVisible(anatomyHairVisible);
    ah.setClayMode(lightingMode === 'neutral_clay');
    ah.setGraphicLook(project.anatomy.graphicLook ?? 'standard', project.anatomy.lookControls);
    ah.setWardrobeLayers(project.proceduralBody.wardrobe);
    const activeHeadMode = project.anatomy.head?.mode ?? 'generic';
    const storedMap = project.anatomy.head?.landmarkMaps?.[activeHeadMode] as
      | import('../engine/head/headLandmarks').HeadLandmarkMapData
      | undefined;
    if (project.anatomy.dynamicFace?.enabled && project.anatomy.dynamicFace.document) {
      ah.face.setDocument(project.anatomy.dynamicFace.document, false);
    }
    ah.setLandmarkMap(storedMap ?? null);
    const expr =
      anatomyPreviewExpression ?? project.anatomy.dynamicFace?.defaultExpression ?? 'neutral';
    ah.face.setExpressionPreset(expr, false);
    ah.face.setControls({
      gazeX: anatomyGazePreview.x,
      gazeY: anatomyGazePreview.y,
      blinkLeft: anatomyBlinkPreview.left,
      blinkRight: anatomyBlinkPreview.right,
    });
    ah.face.setDiagnosticOverlay(anatomyDiagOverlay);
    ah.setLandmarkOverlay(anatomyDiagOverlay);
  }, [
    project.anatomy?.dynamicFace,
    project.anatomy?.head?.landmarkMaps,
    project.anatomy?.head?.mode,
    project.anatomy?.graphicLook,
    project.anatomy?.lookControls,
    project.proceduralBody.wardrobe,
    anatomyHairVisible,
    anatomyPreviewExpression,
    anatomyGazePreview,
    anatomyBlinkPreview,
    anatomyDiagOverlay,
    lightingMode,
  ]);

  useEffect(() => {
    proceduralRef.current?.face.setExpressionWeight?.(duchessPreview ? expressionWeight : 0);
  }, [duchessPreview, expressionWeight]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !transitionSource || project.buildMode !== 'procedural') return;
    const bundle = createStylizedMaterialBundle(
      transitionSource.material,
      duchessPreview ? RECOMMENDED_MATERIAL_ENHANCEMENTS : DEFAULT_MATERIAL_ENHANCEMENTS,
    );
    bundle.update(transitionSource.material, lightingMode);
    const rig = createCanonicalRig();
    rig.helper.visible = false;
    scene.add(rig.rootGroup);
    const faceOptions = duchessPreview ? { animate: true } : undefined;
    const bodyOptions = duchessPreview ? RECOMMENDED_BODY_OPTIONS : undefined;
    const hairOptions = duchessPreview
      ? { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING }
      : undefined;
    const actor = assembleProceduralCharacter(
      rig,
      transitionSource,
      bundle,
      silhouetteMode,
      faceOptions,
      bodyOptions,
      hairOptions,
    );
    transitionRef.current = { rig, actor };
    const progress = useCharacterStore.getState().transitionProgress;
    rig.rootGroup.visible = progress < 1;
    setProceduralCoverage(rig.rootGroup, 1 - progress, true);
    return () => {
      transitionRef.current = null;
      actor.dispose();
      rig.rootGroup.removeFromParent();
      rig.helper.dispose();
      rig.skeleton.dispose();
      bundle.dispose();
    };
  }, [transitionSource, project.buildMode, lightingMode, silhouetteMode, duchessPreview]);

  useEffect(() => {
    const source = transitionRef.current;
    const target = rigRef.current;
    if (!target || !source) return;
    target.skinnedRoot.visible = transitionProgress > 0;
    source.rig.rootGroup.visible = transitionProgress < 1;
    setProceduralCoverage(target.rootGroup, transitionProgress);
    setProceduralCoverage(source.rig.rootGroup, 1 - transitionProgress, true);
    return () => {
      target.skinnedRoot.visible = true;
      setProceduralCoverage(target.rootGroup, 1);
    };
  }, [transitionSource, transitionProgress, project.buildMode, lightingMode]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-zinc-950">
      <div ref={containerRef} className="h-full w-full" />

      {/* Minimal Top-Right Viewport Controls */}
      <div className="absolute top-4 right-4 flex max-w-[calc(100%-2rem)] flex-wrap items-center justify-end gap-1.5 rounded-xl border border-zinc-800/80 bg-zinc-900/85 p-1.5 backdrop-blur-md">
        <div className="flex items-center gap-1 border-r border-zinc-800 pr-2">
          <Camera className="ml-1 h-3.5 w-3.5 text-zinc-400" />
          {(
            [
              ['isometric', 'Isometric'],
              ['third_person', 'Follow'],
              ['front', 'Front'],
              ['face', 'Face'],
              ['profile', 'Profile'],
              ['three_quarter', '3/4'],
              ['hair', 'Hair'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setCameraPreset(id)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                cameraPreset === id
                  ? 'bg-amber-500 text-zinc-950'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 border-r border-zinc-800 pr-2">
          <Sun className="ml-1 h-3.5 w-3.5 text-zinc-400" />
          {(Object.keys(VIEWPORT_LIGHTING_PRESETS) as ViewportLightingMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setLightingMode(mode)}
              className={`rounded-lg px-2 py-1 text-xs font-medium transition ${
                lightingMode === mode
                  ? mode === 'silhouette'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
              }`}
            >
              {VIEWPORT_LIGHTING_PRESETS[mode].label}
            </button>
          ))}
        </div>

        <button
          onClick={() => setWireframeMode(!wireframeMode)}
          title="Toggle Wireframe Topology"
          className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
            wireframeMode
              ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
              : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
          }`}
        >
          Wire
        </button>

        <button
          onClick={() => setShowSkeleton(!showSkeleton)}
          title="Show Canonical 19-Bone Skeleton"
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
            showSkeleton
              ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
              : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
          }`}
        >
          <Bone className="h-3.5 w-3.5" />
          Rig
        </button>

        <button
          onClick={resetCamera}
          title="Reset Camera"
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Recoverable cold-start loading / error banner */}
      {assetStatus === 'loading' && (
        <div
          role="status"
          className="absolute inset-0 z-20 flex items-center justify-center bg-zinc-950/60 backdrop-blur-sm"
        >
          <div className="rounded-xl border border-zinc-700 bg-zinc-900/95 px-5 py-3 text-xs font-medium text-zinc-200 shadow-xl">
            Loading anatomy, head &amp; hair assets…
          </div>
        </div>
      )}
      {assetStatus === 'error' && (
        <div
          role="alert"
          className="absolute inset-0 z-20 flex items-center justify-center bg-zinc-950/75 backdrop-blur-sm"
        >
          <div className="max-w-sm space-y-2.5 rounded-xl border border-rose-500/50 bg-zinc-900/95 p-4 text-xs text-rose-100 shadow-xl">
            <div className="font-semibold text-rose-300">Character assets failed to load</div>
            <p className="text-zinc-300">{assetError}</p>
            <button
              type="button"
              onClick={() => setAssetRetryNonce((n) => n + 1)}
              className="rounded-md bg-rose-500 px-3 py-1.5 font-semibold text-zinc-950 hover:bg-rose-400"
            >
              Retry loading
            </button>
          </div>
        </div>
      )}

      {/* Bottom-Left Subtle Status Badge */}
      <div className="pointer-events-none absolute bottom-4 left-4 flex items-center gap-3 rounded-lg border border-zinc-800/60 bg-zinc-900/70 px-3 py-1.5 text-xs text-zinc-400 backdrop-blur-sm">
        <span className="font-semibold text-zinc-200">{project.name}</span>
        <span>•</span>
        <span>Skeleton: 19 bones (0 face / 0 finger)</span>
        <span>•</span>
        <span className="capitalize text-amber-400">
          {appMode === 'assets' && assetPoseMode === 'a_pose' ? 'A-Pose' : project.motion.activeState}
        </span>
      </div>
    </div>
  );
};

function framePortrait(camera: THREE.Camera, center: THREE.Vector3, degrees: number) {
  const yaw = THREE.MathUtils.degToRad(degrees);
  camera.position.set(center.x + .6 * Math.sin(yaw), center.y - .015, center.z + .02 + .6 * Math.cos(yaw));
}
