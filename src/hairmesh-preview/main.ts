import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import {
  buildFittedScalpCapGeometry,
  cloneProject,
  compileHairMeshProject,
  createEmptyHairMeshProject,
  createSweptSideBobPreset,
  createTwinTailsPreset,
  createVesperBobHairMeshProject,
  extrudeWallToVolumeLock,
  groupToBufferGeometry,
  HairMeshProjectSchema,
  type HairMeshProject,
  type HairMeshProfileModifier,
  type ProfileShape,
} from '../engine/hairmesh';
import {
  buildBlenderHeadGeometry,
  createDefaultBlenderHeadParams,
  loadBlenderHeadPack,
  type BlenderHeadPack,
} from '../engine/head/blenderHeadRuntime';
import { createVesperHeadSkinMaterial } from '../engine/anatomy/vesperMaterials';
import { createVesperAnatomyConfig } from '../engine/anatomy/vesperPreset';
import type {
  PartShaderOverride,
  ProceduralPatternId,
  ShaderPresetId,
  StudioLightingId,
} from '../engine/anatomy/anatomySchema';
import {
  createPartShaderMaterial,
  createStudioBackdropTexture,
  PATTERN_PRESET_META,
  SHADER_PRESET_META,
  STUDIO_LIGHTING_PRESETS,
} from '../engine/anatomy/shaderLibrary';

const STORAGE_KEY = 'character-dojo.hairmesh.studio.v1';

type ToolMode = 'select' | 'draw';
type ViewMode = 'both' | 'baked' | 'live';
type ShadeMode = 'noir' | 'clay';
type PresetId = 'vesper_bob' | 'swept_side_bob' | 'twin_tails' | 'empty';

declare global {
  interface Window {
    __HAIRMESH_LAB__?: {
      ready: boolean;
      setCamera: (preset: string) => void;
      setState: (patch: {
        viewMode?: ViewMode;
        shadeMode?: ShadeMode;
        wireframe?: boolean;
        headMode?: 'generic' | 'planar';
        preset?: PresetId;
        scalpCap?: boolean;
        lighting?: StudioLightingId;
        shader?: ShaderPresetId;
        pattern?: ProceduralPatternId;
        patternStrength?: number;
      }) => void;
      getStats: () => Record<string, unknown>;
    };
  }
}

const isHeadless = new URLSearchParams(window.location.search).get('headless') === '1';

const app = document.getElementById('app')!;
const statusEl = document.getElementById('status')!;
const toolBar = document.getElementById('tool-bar')!;
const camBar = document.getElementById('cam-bar')!;
const panel = document.getElementById('panel')!;

if (isHeadless) {
  panel.style.display = 'none';
  camBar.style.display = 'none';
}

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth || 1280, window.innerHeight || 720);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0b1020');

const camera = new THREE.PerspectiveCamera(32, (window.innerWidth || 1280) / (window.innerHeight || 720), 0.01, 20);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = !isHeadless;
controls.dampingFactor = 0.08;
controls.minDistance = 0.16;
controls.maxDistance = 1.8;

// Subtle dark studio grid below head
const grid = new THREE.GridHelper(0.9, 18, 0x334155, 0x1e293b);
grid.position.y = -0.14;
(grid.material as THREE.Material).transparent = true;
(grid.material as THREE.Material).opacity = 0.35;
scene.add(grid);

// Lighting (warm key + cool cyan rim + soft fill matching CharacterDojo Noir look)
const keyLight = new THREE.DirectionalLight('#fff2e6', 2.4);
keyLight.position.set(0.8, 1.0, 1.1);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight('#60a5fa', 0.95);
fillLight.position.set(-1.1, 0.35, 0.8);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight('#67e8f9', 2.6);
rimLight.position.set(-0.5, 0.65, -1.2);
scene.add(rimLight);

const hemi = new THREE.HemisphereLight('#b8d4f8', '#0d1022', 0.65);
scene.add(hemi);

// State
let headPack: BlenderHeadPack | null = null;
let headMesh: THREE.Mesh | null = null;
let headGeo: THREE.BufferGeometry | null = null;
let headMode: 'generic' | 'planar' = 'generic';
let headFaceting = 0.0;

let project: HairMeshProject = loadSavedProject() ?? createVesperBobHairMeshProject();
let historyPast: HairMeshProject[] = [];
let historyFuture: HairMeshProject[] = [];

let toolMode: ToolMode = 'select';
let viewMode: ViewMode = 'baked';
let shadeMode: ShadeMode = 'noir';
let showWireframe = false;

let lightingId: StudioLightingId = 'midnight_noir';
let backdropTex: THREE.CanvasTexture | null = null;
const hairShaderOverride: PartShaderOverride = {
  preset: 'noir_porcelain',
  pattern: 'none',
  patternColor: '#67e8f9',
  patternScale: 8,
  patternStrength: 0.45,
  outlineStrength: 0.35,
  ditherStrength: 0.0,
  rimIntensity: 0.85,
  rimColor: '#67e8f9',
  roughness: 0.48,
  toonBands: 3,
};

function applyLightingPreset(id: StudioLightingId) {
  lightingId = id;
  const cfg = STUDIO_LIGHTING_PRESETS[id];
  keyLight.position.set(cfg.keyDir[0] * 1.6, cfg.keyDir[1] * 1.6, cfg.keyDir[2] * 1.6);
  keyLight.color.set(cfg.keyColor);
  keyLight.intensity = cfg.keyIntensity;
  fillLight.position.set(cfg.fillDir[0] * 1.6, cfg.fillDir[1] * 1.6, cfg.fillDir[2] * 1.6);
  fillLight.color.set(cfg.fillColor);
  fillLight.intensity = cfg.fillIntensity;
  rimLight.position.set(cfg.rimDir[0] * 1.6, cfg.rimDir[1] * 1.6, cfg.rimDir[2] * 1.6);
  rimLight.color.set(cfg.rimColor);
  rimLight.intensity = cfg.rimIntensity;
  hemi.color.set(cfg.hemiSky);
  hemi.groundColor.set(cfg.hemiGround);
  hemi.intensity = cfg.hemiIntensity;
  grid.visible = cfg.showGrid;
  renderer.toneMappingExposure = cfg.exposure;
  const nextTex = createStudioBackdropTexture(cfg);
  if (backdropTex) backdropTex.dispose();
  backdropTex = nextTex;
  scene.background = nextTex;
}
applyLightingPreset(lightingId);

let activeGroupId = project.groups[0]?.id ?? 'bob_back';
let selectedAnchorIds = new Set<string>();
let selectedCurveIds = new Set<string>();
let selectedWallId: string | null = null;
let drawingCurveId: string | null = null;

// Scene groups
const hairRoot = new THREE.Group();
hairRoot.name = 'hairmesh_baked_root';
scene.add(hairRoot);

const scalpCapGroup = new THREE.Group();
scalpCapGroup.name = 'hairmesh_scalp_cap';
scene.add(scalpCapGroup);

const liveGroup = new THREE.Group();
liveGroup.name = 'hairmesh_live_overlay';
scene.add(liveGroup);

const anchorHandleMap = new Map<string, THREE.Mesh>();
const curveLineMap = new Map<string, THREE.Line>();
const wallPickMeshes: Array<{ mesh: THREE.Mesh; wallId: string }> = [];

let lastStats: Record<string, unknown> = {};

function loadSavedProject(): HairMeshProject | null {
  if (isHeadless) return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return HairMeshProjectSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

function persistProject() {
  if (isHeadless) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch {}
}

function pushUndo() {
  historyPast.push(cloneProject(project));
  if (historyPast.length > 40) historyPast.shift();
  historyFuture = [];
}

function undo() {
  const prev = historyPast.pop();
  if (!prev) return;
  historyFuture.push(cloneProject(project));
  project = prev;
  drawingCurveId = null;
  rebuildAll();
  rebuildPanel();
}

function redo() {
  const next = historyFuture.pop();
  if (!next) return;
  historyPast.push(cloneProject(project));
  project = next;
  drawingCurveId = null;
  rebuildAll();
  rebuildPanel();
}

function makeHairMaterial(hexColor: string, isClay: boolean): THREE.Material {
  if (isClay) {
    return new THREE.MeshPhysicalMaterial({
      color: '#cbd5e1',
      roughness: 0.72,
      metalness: 0.0,
      clearcoat: 0.0,
      side: THREE.DoubleSide,
    });
  }
  const mat = createPartShaderMaterial({
    baseColor: hexColor,
    secondaryColor: '#7dd3fc',
    override: hairShaderOverride,
    lighting: STUDIO_LIGHTING_PRESETS[lightingId],
    skinned: false,
    isHair: true,
    waveBands: 0.0,
  });
  mat.side = THREE.DoubleSide;
  return mat;
}

function rebuildHead() {
  if (!headPack) return;
  if (headMesh) {
    headMesh.removeFromParent();
    (headMesh.material as THREE.Material).dispose();
    headGeo?.dispose();
    headMesh = null;
    headGeo = null;
  }
  const params = {
    ...createDefaultBlenderHeadParams(),
    mode: headMode,
    subdivLevel: (headMode === 'planar' ? 1 : 2) as 0 | 1 | 2,
    faceting: headMode === 'planar' ? Math.max(0.65, headFaceting) : headFaceting,
  };
  const built = buildBlenderHeadGeometry(headPack, params);
  headGeo = built.geometry;
  const skinCfg = createVesperAnatomyConfig().skin;
  const mat = createVesperHeadSkinMaterial(skinCfg, 0.72);
  mat.uniforms.uClayMode.value = shadeMode === 'clay' ? 1.0 : 0.0;
  headMesh = new THREE.Mesh(headGeo, mat);
  headMesh.name = `head_${headMode}`;
  scene.add(headMesh);
}

function disposeGroupChildren(grp: THREE.Group) {
  while (grp.children.length > 0) {
    const c = grp.children.pop()!;
    c.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        obj.geometry.dispose();
        const m = obj.material;
        if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
        else m.dispose();
      }
    });
  }
}

function rebuildHairAndOverlay() {
  disposeGroupChildren(hairRoot);
  disposeGroupChildren(scalpCapGroup);
  disposeGroupChildren(liveGroup);
  anchorHandleMap.clear();
  curveLineMap.clear();
  wallPickMeshes.length = 0;

  // 1. Fitted dark scalp cap
  if (headGeo && project.scalpCap.enabled) {
    const capGeo = buildFittedScalpCapGeometry(
      headGeo,
      project.scalpCap.offset,
      project.scalpCap.frontCutY,
      project.scalpCap.backCutY,
    );
    const capMat = new THREE.MeshStandardMaterial({
      color: shadeMode === 'clay' ? '#475569' : project.scalpCap.color,
      roughness: 0.85,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const capMesh = new THREE.Mesh(capGeo, capMat);
    capMesh.name = 'scalp_cap';
    scalpCapGroup.add(capMesh);
  }
  scalpCapGroup.visible = viewMode !== 'live';

  // 2. Compile HairMesh quad walls & profile sweeps
  const compiled = compileHairMeshProject(project);
  for (const g of compiled.groups) {
    const geo = groupToBufferGeometry(g);
    const mat = makeHairMaterial(g.color, shadeMode === 'clay');
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `hairgroup_${g.groupId}`;
    hairRoot.add(mesh);

    if (showWireframe) {
      const wireMat = new THREE.MeshBasicMaterial({
        color: '#67e8f9',
        wireframe: true,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      const wireMesh = new THREE.Mesh(geo.clone(), wireMat);
      hairRoot.add(wireMesh);
    }
  }
  hairRoot.visible = viewMode !== 'live';

  // 3. Live curves & anchor handles (plus invisible mirrored preview curves when group has symmetryX)
  const anchorGeo = new THREE.SphereGeometry(0.0042, 10, 8);
  const selectedColor = new THREE.Color('#f43f5e');
  const activeColor = new THREE.Color('#38bdf8');
  const mutedColor = new THREE.Color('#94a3b8');
  const mirrorColor = new THREE.Color('#f59e0b');
  const groupById = new Map(project.groups.map((g) => [g.id, g]));

  for (const c of project.curves) {
    const grp = groupById.get(c.groupId);
    if (!grp?.visible) continue;
    const pts = compiled.resolvedCurves.get(c.id);
    if (!pts || pts.length < 2) continue;
    const isSel = selectedCurveIds.has(c.id);
    const lg = new THREE.BufferGeometry().setFromPoints(pts);
    const lm = new THREE.LineBasicMaterial({
      color: isSel ? selectedColor : c.groupId === activeGroupId ? activeColor : mutedColor,
      depthTest: viewMode === 'baked',
    });
    const line = new THREE.Line(lg, lm);
    line.userData = { curveId: c.id };
    liveGroup.add(line);
    curveLineMap.set(c.id, line);

    if (grp.symmetryX) {
      const mPts = pts.map((p) => new THREE.Vector3(-p.x, p.y, p.z));
      const mGeo = new THREE.BufferGeometry().setFromPoints(mPts);
      const mMat = new THREE.LineBasicMaterial({
        color: mirrorColor,
        transparent: true,
        opacity: 0.45,
        depthTest: false,
      });
      liveGroup.add(new THREE.Line(mGeo, mMat));
    }
  }

  // Clickable wall center badges
  for (const w of project.walls) {
    const grp = groupById.get(w.groupId);
    if (!grp?.visible) continue;
    const pA = compiled.resolvedCurves.get(w.curveAId);
    const pB = compiled.resolvedCurves.get(w.curveBId);
    if (!pA?.length || !pB?.length) continue;
    const mA = pA[Math.floor(pA.length / 2)];
    const mB = pB[Math.floor(pB.length / 2)];
    const mid = new THREE.Vector3().addVectors(mA, mB).multiplyScalar(0.5);
    const isSel = selectedWallId === w.id;
    const wg = new THREE.OctahedronGeometry(isSel ? 0.0062 : 0.0044, 0);
    const wm = new THREE.MeshBasicMaterial({
      color: isSel ? '#f43f5e' : '#34d399',
      depthTest: false,
    });
    const badge = new THREE.Mesh(wg, wm);
    badge.position.copy(mid);
    badge.renderOrder = 20;
    liveGroup.add(badge);
    wallPickMeshes.push({ mesh: badge, wallId: w.id });
  }

  for (const a of project.anchors) {
    const pos = compiled.resolvedAnchors.get(a.id);
    if (!pos) continue;
    const isSel = selectedAnchorIds.has(a.id);
    const mat = new THREE.MeshBasicMaterial({
      color: isSel ? '#f43f5e' : a.attachedTo ? '#a855f7' : '#e2e8f0',
      depthTest: false,
    });
    const handle = new THREE.Mesh(anchorGeo.clone(), mat);
    handle.position.copy(pos);
    handle.scale.setScalar(isSel ? 1.35 : 1.0);
    handle.userData = { anchorId: a.id };
    handle.renderOrder = 25;
    liveGroup.add(handle);
    anchorHandleMap.set(a.id, handle);
  }
  anchorGeo.dispose();

  liveGroup.visible = viewMode !== 'baked';

  lastStats = {
    groups: compiled.groups.length,
    curves: project.curves.length,
    walls: project.walls.length,
    anchors: project.anchors.length,
    quads: compiled.totalQuads,
    tris: compiled.totalTris,
    verts: compiled.totalVerts,
    diagnostics: compiled.diagnostics,
  };
  statusEl.textContent = `${project.name} | ${compiled.totalQuads}q (${compiled.totalTris}t) | ${project.walls.length} walls | ${project.curves.length} curves`;
  persistProject();
}

function rebuildAll() {
  rebuildHead();
  rebuildHairAndOverlay();
}

function setCameraPreset(name: string) {
  controls.target.set(0, 0.005, -0.005);
  switch (name) {
    case 'front':
      camera.position.set(0, 0.02, 0.56);
      break;
    case 'three_quarter':
      camera.position.set(0.36, 0.10, 0.44);
      break;
    case 'profile':
      camera.position.set(0.56, 0.02, 0.0);
      break;
    case 'rear':
      camera.position.set(0.0, 0.05, -0.56);
      break;
    case 'top':
      camera.position.set(0.0, 0.56, 0.06);
      break;
    case 'closeup':
      camera.position.set(0.14, 0.05, 0.34);
      controls.target.set(0, 0.03, 0.01);
      break;
    default:
      camera.position.set(0.32, 0.08, 0.46);
  }
  controls.update();
  renderer.render(scene, camera);
}

// --- Raycasting & Interactive Editing ---
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const dragPlane = new THREE.Plane();
let draggingAnchorId: string | null = null;
let dragDidPushUndo = false;

function updatePointer(ev: PointerEvent) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
}

renderer.domElement.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0 || isHeadless) return;
  updatePointer(ev);

  if (toolMode === 'draw') {
    // Auto-weld if clicking near an existing anchor
    const handles = Array.from(anchorHandleMap.values());
    const hitA = raycaster.intersectObjects(handles, false)[0];
    let targetAnchorId: string | null = null;
    let pointPos: THREE.Vector3 | null = null;
    if (hitA) {
      targetAnchorId = hitA.object.userData.anchorId as string;
    } else if (headMesh) {
      const hitH = raycaster.intersectObject(headMesh, false)[0];
      if (hitH) {
        const n = hitH.face?.normal.clone().transformDirection(headMesh.matrixWorld) ?? new THREE.Vector3(0, 0, 1);
        pointPos = hitH.point.clone().addScaledVector(n, 0.010);
      }
    }
    if (!targetAnchorId && !pointPos) return;

    pushUndo();
    if (!targetAnchorId && pointPos) {
      targetAnchorId = `a_${Math.random().toString(36).slice(2, 8)}`;
      project.anchors.push({
        id: targetAnchorId,
        pos: [pointPos.x, pointPos.y, pointPos.z],
        smooth: 1,
      });
    }
    if (!drawingCurveId) {
      drawingCurveId = `c_${Math.random().toString(36).slice(2, 8)}`;
      project.curves.push({
        id: drawingCurveId,
        groupId: activeGroupId,
        anchorIds: [targetAnchorId!],
        roundness: 1,
        closed: false,
        isConnector: false,
      });
    } else {
      const c = project.curves.find((x) => x.id === drawingCurveId);
      if (c && !c.anchorIds.includes(targetAnchorId!)) {
        c.anchorIds.push(targetAnchorId!);
      }
    }
    selectedAnchorIds = new Set([targetAnchorId!]);
    selectedCurveIds = new Set(drawingCurveId ? [drawingCurveId] : []);
    if (viewMode === 'baked') viewMode = 'both';
    rebuildHairAndOverlay();
    rebuildPanel();
    return;
  }

  // Select mode: check anchors, wall badges, curves
  if (liveGroup.visible) {
    const hitA = raycaster.intersectObjects(Array.from(anchorHandleMap.values()), false)[0];
    if (hitA) {
      const id = hitA.object.userData.anchorId as string;
      if (!ev.shiftKey) selectedAnchorIds.clear();
      selectedAnchorIds.add(id);
      selectedWallId = null;
      draggingAnchorId = id;
      dragDidPushUndo = false;
      controls.enabled = false;
      const camDir = new THREE.Vector3();
      camera.getWorldDirection(camDir);
      dragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), hitA.object.position);
      rebuildHairAndOverlay();
      rebuildPanel();
      return;
    }

    const hitW = raycaster.intersectObjects(wallPickMeshes.map((x) => x.mesh), false)[0];
    if (hitW) {
      const found = wallPickMeshes.find((x) => x.mesh === hitW.object);
      if (found) {
        selectedWallId = found.wallId;
        selectedAnchorIds.clear();
        selectedCurveIds.clear();
        rebuildHairAndOverlay();
        rebuildPanel();
        return;
      }
    }

    raycaster.params.Line.threshold = 0.008;
    const hitL = raycaster.intersectObjects(Array.from(curveLineMap.values()), false)[0];
    if (hitL) {
      const cid = hitL.object.userData.curveId as string;
      if (!ev.shiftKey) selectedCurveIds.clear();
      selectedCurveIds.add(cid);
      selectedWallId = null;
      const curve = project.curves.find((c) => c.id === cid);
      if (curve) activeGroupId = curve.groupId;
      rebuildHairAndOverlay();
      rebuildPanel();
      return;
    }
  }
});

renderer.domElement.addEventListener('pointermove', (ev) => {
  if (!draggingAnchorId) return;
  updatePointer(ev);
  const anchor = project.anchors.find((a) => a.id === draggingAnchorId);
  if (!anchor) return;
  if (!dragDidPushUndo) {
    pushUndo();
    dragDidPushUndo = true;
  }
  if (ev.altKey && headMesh) {
    const hit = raycaster.intersectObject(headMesh, false)[0];
    if (hit) {
      const n = hit.face?.normal.clone().transformDirection(headMesh.matrixWorld) ?? new THREE.Vector3(0, 0, 1);
      const p = hit.point.clone().addScaledVector(n, 0.010);
      anchor.pos = [p.x, p.y, p.z];
      delete anchor.attachedTo;
      rebuildHairAndOverlay();
      return;
    }
  }
  const hitPt = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(dragPlane, hitPt)) {
    anchor.pos = [hitPt.x, hitPt.y, hitPt.z];
    delete anchor.attachedTo;
    rebuildHairAndOverlay();
  }
});

window.addEventListener('pointerup', () => {
  if (draggingAnchorId) {
    draggingAnchorId = null;
    controls.enabled = true;
  }
});

function createWallBetweenSelected() {
  const ids = Array.from(selectedCurveIds);
  if (ids.length < 2) return;
  pushUndo();
  const id = `wall_${Math.random().toString(36).slice(2, 8)}`;
  project.walls.push({
    id,
    groupId: activeGroupId,
    curveAId: ids[0],
    curveBId: ids[1],
    surface: { bulge: 0.010, widthSegments: 3, flipNormal: false, endTaper: 0.45, spread: 0 },
    secondSurface: { enabled: true, bulge: 0.004, widthSegments: 2, flipNormal: false, endTaper: 0.45, spread: 0 },
    capEnds: false,
    lengthSegmentsOverride: 0,
  });
  selectedWallId = id;
  rebuildHairAndOverlay();
  rebuildPanel();
}

function defaultCustomProfilePoints(shape: ProfileShape): Array<[number, number]> {
  if (shape === 'quad') {
    return [
      [-0.75, 0.75],
      [-0.75, -0.75],
      [0.75, -0.75],
      [0.75, 0.75],
    ];
  }
  return [
    [0, 1.0],
    [-0.85, -0.55],
    [0.85, -0.55],
  ];
}

function addProfileToSelectedCurve(shape: ProfileShape, useCustom = false) {
  const cid = Array.from(selectedCurveIds)[0];
  if (!cid) return;
  pushUndo();
  const existing = project.profiles.find((p) => p.curveId === cid);
  if (existing) {
    existing.shape = shape;
    existing.enabled = true;
    if (useCustom && (!existing.customProfile || existing.customProfile.length < 3)) {
      existing.customProfile = defaultCustomProfilePoints(shape);
    }
  } else {
    project.profiles.push({
      id: `prof_${Math.random().toString(36).slice(2, 8)}`,
      groupId: activeGroupId,
      curveId: cid,
      enabled: true,
      shape,
      customProfile: useCustom ? defaultCustomProfilePoints(shape) : undefined,
      startRadius: 0.012,
      midRadius: 0.016,
      endRadius: 0.002,
      aspect: 1.6,
      startRotDeg: 0,
      midRotDeg: 0,
      endRotDeg: 0,
      collapseTip: true,
      curlAmp: 0,
      curlFreq: 2,
      twistDeg: 0,
      lengthSegmentsOverride: 0,
    });
  }
  rebuildHairAndOverlay();
  rebuildPanel();
}

function insertAnchorInSelectedCurve() {
  const cid = Array.from(selectedCurveIds)[0];
  if (!cid) return;
  const curve = project.curves.find((c) => c.id === cid);
  if (!curve || curve.anchorIds.length < 2) return;
  const anchorById = new Map(project.anchors.map((a) => [a.id, a]));
  let bestIdx = 0;
  let bestLen = -1;
  for (let i = 0; i < curve.anchorIds.length - 1; i++) {
    const a = anchorById.get(curve.anchorIds[i]);
    const b = anchorById.get(curve.anchorIds[i + 1]);
    if (!a || !b) continue;
    const dx = b.pos[0] - a.pos[0];
    const dy = b.pos[1] - a.pos[1];
    const dz = b.pos[2] - a.pos[2];
    const d = Math.hypot(dx, dy, dz);
    if (d > bestLen) {
      bestLen = d;
      bestIdx = i;
    }
  }
  const a0 = anchorById.get(curve.anchorIds[bestIdx]);
  const a1 = anchorById.get(curve.anchorIds[bestIdx + 1]);
  if (!a0 || !a1) return;
  pushUndo();
  const newId = `a_${Math.random().toString(36).slice(2, 8)}`;
  project.anchors.push({
    id: newId,
    pos: [
      (a0.pos[0] + a1.pos[0]) * 0.5,
      (a0.pos[1] + a1.pos[1]) * 0.5,
      (a0.pos[2] + a1.pos[2]) * 0.5,
    ],
    smooth: 1,
  });
  curve.anchorIds.splice(bestIdx + 1, 0, newId);
  selectedAnchorIds = new Set([newId]);
  rebuildHairAndOverlay();
  rebuildPanel();
}

function buildProfileEditorWidget(mod: HairMeshProfileModifier): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'profile-editor-wrap';

  const svgNS = 'http://www.w3.org/2000/svg';
  const W = 180;
  const H = 140;
  const PAD = 14;
  const toSvgX = (x: number) => PAD + ((x + 1) * 0.5) * (W - PAD * 2);
  const toSvgY = (y: number) => PAD + ((1 - y) * 0.5) * (H - PAD * 2);
  const toNormX = (sx: number) => Math.max(-1, Math.min(1, ((sx - PAD) / (W - PAD * 2)) * 2 - 1));
  const toNormY = (sy: number) => Math.max(-1, Math.min(1, 1 - ((sy - PAD) / (H - PAD * 2)) * 2));

  const ensurePoints = (): Array<[number, number]> => {
    if (!mod.customProfile || mod.customProfile.length < 3) {
      mod.customProfile = defaultCustomProfilePoints(mod.shape);
    }
    return mod.customProfile;
  };

  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.classList.add('profile-editor-svg');

  const axisX = document.createElementNS(svgNS, 'line');
  axisX.setAttribute('x1', String(PAD));
  axisX.setAttribute('y1', String(H / 2));
  axisX.setAttribute('x2', String(W - PAD));
  axisX.setAttribute('y2', String(H / 2));
  axisX.setAttribute('stroke', 'rgba(148,163,184,0.28)');
  axisX.setAttribute('stroke-dasharray', '3 3');
  svg.appendChild(axisX);

  const axisY = document.createElementNS(svgNS, 'line');
  axisY.setAttribute('x1', String(W / 2));
  axisY.setAttribute('y1', String(PAD));
  axisY.setAttribute('x2', String(W / 2));
  axisY.setAttribute('y2', String(H - PAD));
  axisY.setAttribute('stroke', 'rgba(148,163,184,0.28)');
  axisY.setAttribute('stroke-dasharray', '3 3');
  svg.appendChild(axisY);

  const poly = document.createElementNS(svgNS, 'polygon');
  poly.setAttribute('fill', 'rgba(103,232,249,0.18)');
  poly.setAttribute('stroke', '#67e8f9');
  poly.setAttribute('stroke-width', '1.5');
  svg.appendChild(poly);

  const handlesG = document.createElementNS(svgNS, 'g');
  svg.appendChild(handlesG);

  let dragIdx: number | null = null;

  const renderSvg = () => {
    const pts = ensurePoints();
    poly.setAttribute('points', pts.map(([x, y]) => `${toSvgX(x).toFixed(1)},${toSvgY(y).toFixed(1)}`).join(' '));
    handlesG.innerHTML = '';
    pts.forEach(([x, y], idx) => {
      const c = document.createElementNS(svgNS, 'circle');
      c.setAttribute('cx', String(toSvgX(x)));
      c.setAttribute('cy', String(toSvgY(y)));
      c.setAttribute('r', '5');
      c.setAttribute('fill', idx === dragIdx ? '#f43f5e' : '#38bdf8');
      c.setAttribute('stroke', '#0f172a');
      c.setAttribute('stroke-width', '1.5');
      c.onpointerdown = (ev) => {
        ev.stopPropagation();
        pushUndo();
        dragIdx = idx;
        svg.setPointerCapture(ev.pointerId);
        renderSvg();
      };
      handlesG.appendChild(c);
    });
  };

  svg.onpointermove = (ev) => {
    if (dragIdx === null) return;
    const rect = svg.getBoundingClientRect();
    const sx = ((ev.clientX - rect.left) / rect.width) * W;
    const sy = ((ev.clientY - rect.top) / rect.height) * H;
    const pts = ensurePoints();
    pts[dragIdx] = [toNormX(sx), toNormY(sy)];
    renderSvg();
    rebuildHairAndOverlay();
  };

  svg.onpointerup = () => {
    if (dragIdx !== null) {
      dragIdx = null;
      renderSvg();
    }
  };

  const addPointAt = (nx: number, ny: number) => {
    pushUndo();
    const pts = ensurePoints();
    let bestIdx = pts.length;
    let bestDist = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const mx = (a[0] + b[0]) * 0.5;
      const my = (a[1] + b[1]) * 0.5;
      const d = Math.hypot(nx - mx, ny - my);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i + 1;
      }
    }
    pts.splice(bestIdx, 0, [nx, ny]);
    renderSvg();
    rebuildHairAndOverlay();
  };

  svg.ondblclick = (ev) => {
    const rect = svg.getBoundingClientRect();
    const sx = ((ev.clientX - rect.left) / rect.width) * W;
    const sy = ((ev.clientY - rect.top) / rect.height) * H;
    addPointAt(toNormX(sx), toNormY(sy));
  };

  const addBtn = document.createElement('button');
  addBtn.textContent = 'Add Point';
  addBtn.onclick = () => {
    const pts = ensurePoints();
    const a = pts[0];
    const b = pts[1] ?? pts[0];
    addPointAt((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5);
  };

  const tip = document.createElement('div');
  tip.className = 'hint';
  tip.textContent = 'Drag vertices · Dbl-click to insert';

  renderSvg();
  wrap.append(svg, addBtn, tip);
  return wrap;
}

function weldSelectedAnchors() {
  const ids = Array.from(selectedAnchorIds);
  if (ids.length < 2) return;
  pushUndo();
  const keepId = ids[0];
  const dropSet = new Set(ids.slice(1));
  for (const c of project.curves) {
    c.anchorIds = c.anchorIds.map((id) => (dropSet.has(id) ? keepId : id));
  }
  project.anchors = project.anchors.filter((a) => !dropSet.has(a.id));
  selectedAnchorIds = new Set([keepId]);
  rebuildHairAndOverlay();
  rebuildPanel();
}

function deleteSelected() {
  if (selectedWallId) {
    pushUndo();
    project.walls = project.walls.filter((w) => w.id !== selectedWallId);
    selectedWallId = null;
    rebuildHairAndOverlay();
    rebuildPanel();
    return;
  }
  if (selectedCurveIds.size > 0) {
    pushUndo();
    project.curves = project.curves.filter((c) => !selectedCurveIds.has(c.id));
    project.walls = project.walls.filter((w) => !selectedCurveIds.has(w.curveAId) && !selectedCurveIds.has(w.curveBId));
    project.profiles = project.profiles.filter((p) => !selectedCurveIds.has(p.curveId));
    selectedCurveIds.clear();
    rebuildHairAndOverlay();
    rebuildPanel();
  }
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportJson() {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${project.id}.hairmesh.json`);
}

function exportGlb() {
  const exportGrp = new THREE.Group();
  const compiled = compileHairMeshProject(project);
  for (const g of compiled.groups) {
    const geo = groupToBufferGeometry(g);
    const mat = new THREE.MeshStandardMaterial({ color: g.color, roughness: 0.42, metalness: 0.1, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, mat);
    m.name = g.groupId;
    exportGrp.add(m);
  }
  const exporter = new GLTFExporter();
  exporter.parse(
    exportGrp,
    (res) => {
      if (res instanceof ArrayBuffer) {
        downloadBlob(new Blob([res], { type: 'model/gltf-binary' }), `${project.id}.glb`);
      }
      disposeGroupChildren(exportGrp);
    },
    (err) => console.error('GLB export failed', err),
    { binary: true },
  );
}

// --- Keyboard shortcuts ---
window.addEventListener('keydown', (ev) => {
  if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement) return;
  if (ev.ctrlKey && ev.key.toLowerCase() === 'z') {
    ev.preventDefault();
    if (ev.shiftKey) redo();
    else undo();
    return;
  }
  const k = ev.key.toLowerCase();
  if (k === '1') { toolMode = 'select'; drawingCurveId = null; rebuildToolbar(); }
  else if (k === '2') { toolMode = 'draw'; if (viewMode === 'baked') viewMode = 'both'; rebuildHairAndOverlay(); rebuildToolbar(); }
  else if (k === 'enter' || k === 'escape') { drawingCurveId = null; if (k === 'escape') toolMode = 'select'; rebuildToolbar(); }
  else if (k === 'f') { createWallBetweenSelected(); }
  else if (k === 'e' && selectedWallId) { pushUndo(); extrudeWallToVolumeLock(project, selectedWallId, 0.012); rebuildHairAndOverlay(); }
  else if (k === 'delete' || k === 'x') { deleteSelected(); }
});

function rebuildToolbar() {
  toolBar.innerHTML = '';
  const mkBtn = (label: string, active: boolean, onClick: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    if (active) b.classList.add('active');
    b.onclick = onClick;
    toolBar.appendChild(b);
  };
  mkBtn('Select (1)', toolMode === 'select', () => { toolMode = 'select'; drawingCurveId = null; rebuildToolbar(); });
  mkBtn('Draw on Head (2)', toolMode === 'draw', () => { toolMode = 'draw'; if (viewMode === 'baked') viewMode = 'both'; rebuildHairAndOverlay(); rebuildToolbar(); });
  mkBtn('Live', viewMode === 'live', () => { viewMode = 'live'; rebuildHairAndOverlay(); rebuildToolbar(); });
  mkBtn('Both', viewMode === 'both', () => { viewMode = 'both'; rebuildHairAndOverlay(); rebuildToolbar(); });
  mkBtn('Baked', viewMode === 'baked', () => { viewMode = 'baked'; rebuildHairAndOverlay(); rebuildToolbar(); });
  mkBtn('Wire', showWireframe, () => { showWireframe = !showWireframe; rebuildHairAndOverlay(); rebuildToolbar(); });
  mkBtn(shadeMode === 'noir' ? 'Noir' : 'Clay', shadeMode === 'clay', () => {
    shadeMode = shadeMode === 'noir' ? 'clay' : 'noir';
    rebuildAll();
    rebuildToolbar();
  });
  mkBtn('Undo', false, undo);
  mkBtn('Redo', false, redo);
  toolBar.appendChild(statusEl);
}

for (const [label, preset] of [
  ['Front', 'front'],
  ['3/4', 'three_quarter'],
  ['Profile', 'profile'],
  ['Rear', 'rear'],
  ['Top', 'top'],
  ['Close', 'closeup'],
] as Array<[string, string]>) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = () => setCameraPreset(preset);
  camBar.appendChild(b);
}

function addSection(title: string) {
  const d = document.createElement('div');
  d.className = 'sec';
  d.textContent = title;
  panel.appendChild(d);
}

function addSlider(
  label: string,
  val: number,
  min: number,
  max: number,
  step: number,
  onChange: (v: number) => void,
  fmt?: (v: number) => string,
) {
  const wrap = document.createElement('label');
  const row = document.createElement('div');
  row.className = 'row';
  const n = document.createElement('span');
  n.textContent = label;
  const vEl = document.createElement('span');
  vEl.className = 'val';
  vEl.textContent = fmt ? fmt(val) : val.toFixed(3);
  row.append(n, vEl);
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(val);
  input.oninput = () => {
    const nv = parseFloat(input.value);
    vEl.textContent = fmt ? fmt(nv) : nv.toFixed(3);
    onChange(nv);
  };
  wrap.append(row, input);
  panel.appendChild(wrap);
}

function rebuildPanel() {
  panel.innerHTML = '';
  addSection('Project & Head');
  const presetGrid = document.createElement('div');
  presetGrid.className = 'btn-grid';
  const loadPreset = (next: HairMeshProject) => {
    pushUndo();
    project = next;
    activeGroupId = project.groups[0]?.id ?? activeGroupId;
    selectedAnchorIds.clear();
    selectedCurveIds.clear();
    selectedWallId = null;
    rebuildHairAndOverlay();
    rebuildPanel();
  };
  const bBob = document.createElement('button');
  bBob.textContent = 'Vesper Bob';
  bBob.onclick = () => loadPreset(createVesperBobHairMeshProject());
  const bSideBob = document.createElement('button');
  bSideBob.textContent = 'Side Bob';
  bSideBob.onclick = () => loadPreset(createSweptSideBobPreset());
  const bTwinTails = document.createElement('button');
  bTwinTails.textContent = 'Twin Tails';
  bTwinTails.onclick = () => loadPreset(createTwinTailsPreset());
  const bEmpty = document.createElement('button');
  bEmpty.textContent = 'Empty';
  bEmpty.onclick = () => loadPreset(createEmptyHairMeshProject());
  presetGrid.append(bBob, bSideBob, bTwinTails, bEmpty);
  panel.appendChild(presetGrid);

  const headBtn = document.createElement('button');
  headBtn.textContent = `Head: ${headMode} (toggle)`;
  headBtn.onclick = () => { headMode = headMode === 'generic' ? 'planar' : 'generic'; rebuildAll(); rebuildPanel(); };
  panel.appendChild(headBtn);

  const capBtn = document.createElement('button');
  capBtn.textContent = `Scalp Cap: ${project.scalpCap.enabled ? 'ON' : 'OFF'}`;
  capBtn.onclick = () => { pushUndo(); project.scalpCap.enabled = !project.scalpCap.enabled; rebuildHairAndOverlay(); rebuildPanel(); };
  panel.appendChild(capBtn);

  addSection('Studio & Shader');
  const lightLabel = document.createElement('label');
  lightLabel.textContent = 'Lighting Preset';
  const lightSel = document.createElement('select');
  for (const [id, cfg] of Object.entries(STUDIO_LIGHTING_PRESETS) as Array<[StudioLightingId, (typeof STUDIO_LIGHTING_PRESETS)[StudioLightingId]]>) {
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = cfg.label;
    if (id === lightingId) opt.selected = true;
    lightSel.appendChild(opt);
  }
  lightSel.onchange = () => {
    applyLightingPreset(lightSel.value as StudioLightingId);
    rebuildHairAndOverlay();
  };
  lightLabel.appendChild(lightSel);
  panel.appendChild(lightLabel);

  const shaderLabel = document.createElement('label');
  shaderLabel.textContent = 'Hair Shader Preset';
  const shaderSel = document.createElement('select');
  for (const meta of SHADER_PRESET_META) {
    const opt = document.createElement('option');
    opt.value = meta.id;
    opt.textContent = meta.label;
    if (meta.id === hairShaderOverride.preset) opt.selected = true;
    shaderSel.appendChild(opt);
  }
  shaderSel.onchange = () => {
    hairShaderOverride.preset = shaderSel.value as ShaderPresetId;
    rebuildHairAndOverlay();
  };
  shaderLabel.appendChild(shaderSel);
  panel.appendChild(shaderLabel);

  const patLabel = document.createElement('label');
  patLabel.textContent = 'Procedural Pattern';
  const patSel = document.createElement('select');
  for (const meta of PATTERN_PRESET_META) {
    const opt = document.createElement('option');
    opt.value = meta.id;
    opt.textContent = meta.label;
    if (meta.id === hairShaderOverride.pattern) opt.selected = true;
    patSel.appendChild(opt);
  }
  patSel.onchange = () => {
    hairShaderOverride.pattern = patSel.value as ProceduralPatternId;
    rebuildHairAndOverlay();
  };
  patLabel.appendChild(patSel);
  panel.appendChild(patLabel);

  addSlider('Pattern Scale', hairShaderOverride.patternScale, 1, 24, 0.5, (v) => {
    hairShaderOverride.patternScale = v; rebuildHairAndOverlay();
  }, (v) => v.toFixed(1));
  addSlider('Pattern Strength', hairShaderOverride.patternStrength, 0, 1, 0.02, (v) => {
    hairShaderOverride.patternStrength = v; rebuildHairAndOverlay();
  }, (v) => v.toFixed(2));
  addSlider('Outline Strength', hairShaderOverride.outlineStrength, 0, 1, 0.02, (v) => {
    hairShaderOverride.outlineStrength = v; rebuildHairAndOverlay();
  }, (v) => v.toFixed(2));

  addSection('Group Settings');
  const gSel = document.createElement('select');
  for (const g of project.groups) {
    const opt = document.createElement('option');
    opt.value = g.id;
    opt.textContent = `${g.name}${g.symmetryX ? ' [SymX]' : ''}`;
    if (g.id === activeGroupId) opt.selected = true;
    gSel.appendChild(opt);
  }
  gSel.onchange = () => { activeGroupId = gSel.value; rebuildHairAndOverlay(); rebuildPanel(); };
  panel.appendChild(gSel);

  const activeGroup = project.groups.find((g) => g.id === activeGroupId);
  if (activeGroup) {
    const symBtn = document.createElement('button');
    symBtn.textContent = `Symmetry X: ${activeGroup.symmetryX ? 'ON' : 'OFF'}`;
    symBtn.onclick = () => { pushUndo(); activeGroup.symmetryX = !activeGroup.symmetryX; rebuildHairAndOverlay(); rebuildPanel(); };
    panel.appendChild(symBtn);

    addSlider('Loop Step (evenness)', activeGroup.loopStep, 0.008, 0.055, 0.001, (v) => {
      activeGroup.loopStep = v; rebuildHairAndOverlay();
    });
    addSlider('Relax Iterations', activeGroup.relaxIterations, 0, 6, 1, (v) => {
      activeGroup.relaxIterations = Math.round(v); rebuildHairAndOverlay();
    }, (v) => String(Math.round(v)));
    addSlider('Low-Poly Faceting', activeGroup.faceting, 0, 1, 0.02, (v) => {
      activeGroup.faceting = v; rebuildHairAndOverlay();
    }, (v) => v.toFixed(2));
  }

  addSection('Actions');
  const actGrid = document.createElement('div');
  actGrid.className = 'btn-grid';
  const mkAct = (txt: string, fn: () => void, cls = '') => {
    const b = document.createElement('button');
    b.textContent = txt;
    if (cls) b.className = cls;
    b.onclick = fn;
    return b;
  };
  actGrid.append(
    mkAct('Wall (F)', createWallBetweenSelected, selectedCurveIds.size >= 2 ? 'primary' : ''),
    mkAct('Weld Anchors', weldSelectedAnchors),
    mkAct('Insert Anchor', insertAnchorInSelectedCurve),
    mkAct('Tri Profile', () => addProfileToSelectedCurve('triangle')),
    mkAct('Quad Profile', () => addProfileToSelectedCurve('quad')),
    mkAct('Custom 2D', () => addProfileToSelectedCurve('triangle', true)),
    mkAct('Delete (X)', deleteSelected),
    mkAct('Finish Curve', () => { drawingCurveId = null; toolMode = 'select'; rebuildToolbar(); }),
  );
  panel.appendChild(actGrid);

  const selCurveId = Array.from(selectedCurveIds)[0];
  const activeProfile = selCurveId ? project.profiles.find((p) => p.curveId === selCurveId) : undefined;
  if (activeProfile) {
    addSection('2D Cross-Section Profile');
    panel.appendChild(buildProfileEditorWidget(activeProfile));
  }

  const wall = selectedWallId ? project.walls.find((w) => w.id === selectedWallId) : undefined;
  if (wall) {
    addSection(`Selected Wall (${wall.id})`);
    addSlider('Bulge', wall.surface.bulge, -0.04, 0.04, 0.001, (v) => {
      wall.surface.bulge = v; rebuildHairAndOverlay();
    });
    addSlider('Width Segments', wall.surface.widthSegments, 1, 10, 1, (v) => {
      wall.surface.widthSegments = Math.round(v); rebuildHairAndOverlay();
    }, (v) => String(Math.round(v)));
    addSlider('End Taper', wall.surface.endTaper, 0, 1, 0.05, (v) => {
      wall.surface.endTaper = v; rebuildHairAndOverlay();
    }, (v) => v.toFixed(2));
    const wg = document.createElement('div');
    wg.className = 'btn-grid';
    wg.append(
      mkAct('Flip Normal', () => { pushUndo(); wall.surface.flipNormal = !wall.surface.flipNormal; rebuildHairAndOverlay(); }),
      mkAct('2nd Surface', () => {
        pushUndo();
        if (!wall.secondSurface) wall.secondSurface = { enabled: true, bulge: 0.005, widthSegments: 2, flipNormal: false, endTaper: 0.45, spread: 0 };
        else wall.secondSurface.enabled = !wall.secondSurface.enabled;
        rebuildHairAndOverlay();
      }),
      mkAct('Extrude Vol (E)', () => { pushUndo(); extrudeWallToVolumeLock(project, wall.id, 0.012); rebuildHairAndOverlay(); rebuildPanel(); }),
    );
    panel.appendChild(wg);
  }

  addSection('Export');
  const expGrid = document.createElement('div');
  expGrid.className = 'btn-grid';
  expGrid.append(
    mkAct('Export JSON', exportJson),
    mkAct('Export .GLB', exportGlb, 'primary'),
  );
  panel.appendChild(expGrid);

  const hint = document.createElement('div');
  hint.className = 'hint';
  hint.textContent = '1 Select · 2 Draw on Head · Alt+Drag hugs head · Shift+Click selects 2 curves -> F creates wall · E extrudes 3D lock · Ctrl+Z Undo';
  panel.appendChild(hint);
}

window.addEventListener('resize', () => {
  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 720;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
});

(async () => {
  headPack = await loadBlenderHeadPack('/anatomy/blender_heads.json');
  rebuildAll();
  rebuildToolbar();
  rebuildPanel();
  setCameraPreset('three_quarter');

  window.__HAIRMESH_LAB__ = {
    ready: true,
    setCamera: setCameraPreset,
    setState: (patch) => {
      if (patch.preset === 'vesper_bob') project = createVesperBobHairMeshProject();
      if (patch.preset === 'swept_side_bob') project = createSweptSideBobPreset();
      if (patch.preset === 'twin_tails') project = createTwinTailsPreset();
      if (patch.preset === 'empty') project = createEmptyHairMeshProject();
      if (patch.preset) activeGroupId = project.groups[0]?.id ?? activeGroupId;
      if (patch.lighting) applyLightingPreset(patch.lighting);
      if (patch.shader) hairShaderOverride.preset = patch.shader;
      if (patch.pattern) hairShaderOverride.pattern = patch.pattern;
      if (patch.patternStrength !== undefined) hairShaderOverride.patternStrength = patch.patternStrength;
      if (patch.headMode) headMode = patch.headMode;
      if (patch.viewMode) viewMode = patch.viewMode;
      if (patch.shadeMode) shadeMode = patch.shadeMode;
      if (patch.wireframe !== undefined) showWireframe = patch.wireframe;
      if (patch.scalpCap !== undefined) project.scalpCap.enabled = patch.scalpCap;
      rebuildAll();
      renderer.render(scene, camera);
    },
    getStats: () => lastStats,
  };

  if (!isHeadless) {
    const loop = () => {
      requestAnimationFrame(loop);
      controls.update();
      renderer.render(scene, camera);
    };
    loop();
  }
})();
