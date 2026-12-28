import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createCanonicalRig } from '../engine/rig/canonicalRig';
import { createStylizedMaterialBundle } from '../engine/shaders/noirToonMaterial';
import { assembleProceduralCharacter } from '../engine/procedural/assemble';
import { createVesperProject } from '../engine/procedural/lowPolyProjects';
import { evaluateProceduralMotion } from '../engine/motion/proceduralMotion';
import { loadAnatomyPack, type AnatomyPack } from '../engine/anatomy/anatomyData';
import { loadAnatomyLodPack, resolveDetailTier } from '../engine/anatomy/anatomyLod';
import { AnatomyConfigSchema, type AnatomyConfig } from '../engine/anatomy/anatomySchema';
import { assembleAnatomyCharacter, type AnatomyCharacterHandle } from '../engine/anatomy/anatomyRuntime';
import { createVesperAnatomyConfig } from '../engine/anatomy/vesperPreset';
import { createVesperEnvMap } from '../engine/anatomy/vesperMaterials';
import {
  createDefaultBlenderHeadParams,
  loadBlenderHeadPack,
  loadShibuHairTemplate,
  type BlenderHeadParams,
} from '../engine/head/blenderHeadRuntime';
import {
  createStudioBackdropTexture,
  PATTERN_PRESET_META,
  SHADER_PRESET_META,
  STUDIO_LIGHTING_PRESETS,
} from '../engine/anatomy/shaderLibrary';
import {
  applyFaceExpressionPreset,
  buildFFDMacro,
  checkFFDInversion,
  createEmotionWeights,
  createFaceRuntimeState,
  EMOTION_PAD_VERTICES,
  emotionWeightsToPad,
  evaluateFaceFrame,
  OUTER_EMOTIONS,
  padToEmotionWeights,
  type FaceControlInput,
  type FaceRuntimeState,
} from '../engine/face/dynamicFaceCore';
import { DYNAMIC_FACE_PRESETS } from '../engine/face/dynamicFacePresets';
import { type DynamicFaceView } from '../engine/face/dynamicFaceRenderer';
import {
  createDefaultPose,
  createDefaultTransform,
  EMOTIONS,
  PRIMITIVE_KINDS,
  VISEMES,
  type Emotion,
  type FaceDocument,
  type FaceExpressionPreset,
  type FacePart,
  type FacePoseOverride,
  type PrimitiveKind,
  type Viseme,
} from '../engine/face/dynamicFaceSchema';
import type {
  PartShaderOverride,
  ProceduralPatternId,
  ShaderPresetId,
  StudioLightingId,
} from '../engine/anatomy/anatomySchema';

declare global {
  interface Window {
    __VESPER_LAB__?: {
      ready: boolean;
      setView: (mode: string) => Promise<void>;
      setOptions: (patch: Partial<LiveState>) => Promise<void>;
      getModes: () => string[];
      getStats: () => Record<string, unknown>;
      setFacePreset: (presetId: string) => void;
      setFaceEmotion: (emotion: FaceExpressionPreset) => void;
      setFaceControls: (patch: Partial<FaceControlInput>) => void;
      setFaceDiagOverlay: (enabled: boolean) => void;
      setFlatLighting: (flat: boolean) => void;
    };
  }
}

interface LiveState {
  detailLevel: number;
  lowPolyFaceting: number;
  faceStyle: 'doll_2d' | 'sculpted_3d';
  headPreset: 'generic' | 'planar';
  hairSource: 'hairmesh' | 'hairmesh_side' | 'hairmesh_twins' | 'shibu_cc0' | 'procedural' | 'off';
  studioLighting: StudioLightingId;
  activeShaderPart: 'body' | 'head' | 'hair';
  useCustomShaders: boolean;
  partShaders: {
    body: PartShaderOverride;
    head: PartShaderOverride;
    hair: PartShaderOverride;
  };
  bodyPreset: 'vesper' | 'editorial' | 'soft_doll' | 'athletic' | 'retro_low';
  noirMood: number;
  hairVolume: number;
  hairWaveBands: number;
  blenderHead: Omit<BlenderHeadParams, 'mode' | 'subdivLevel' | 'faceting'>;
  headSubdivOverride: -1 | 0 | 1 | 2;
  facePresetId: string;
}

const mkDefaultPartShader = (preset: ShaderPresetId = 'noir_porcelain'): PartShaderOverride => ({
  preset,
  pattern: 'none',
  patternColor: '#182032',
  patternScale: 10,
  patternStrength: 0.45,
  outlineStrength: 0.25,
  ditherStrength: 0.0,
  rimColor: '#67e8f9',
  rimIntensity: 1.15,
  roughness: 0.46,
  toonBands: 3,
});

const defaultHead = createDefaultBlenderHeadParams();
const liveState: LiveState = {
  detailLevel: 0.92,
  lowPolyFaceting: 0.04,
  faceStyle: 'doll_2d',
  headPreset: 'generic',
  hairSource: 'shibu_cc0',
  studioLighting: 'sculpt_studio',
  activeShaderPart: 'body',
  useCustomShaders: false,
  facePresetId: 'vesper_comic',
  partShaders: {
    body: mkDefaultPartShader('noir_porcelain'),
    head: mkDefaultPartShader('noir_porcelain'),
    hair: { ...mkDefaultPartShader('noir_porcelain'), roughness: 0.52, rimIntensity: 0.9 },
  },
  bodyPreset: 'vesper',
  noirMood: 0.88,
  hairVolume: 1.34,
  hairWaveBands: 0.92,
  headSubdivOverride: -1,
  blenderHead: {
    feminine: defaultHead.feminine,
    jawWidth: defaultHead.jawWidth,
    chinWidth: defaultHead.chinWidth,
    chinLength: defaultHead.chinLength,
    cheekbone: defaultHead.cheekbone,
    noseScale: defaultHead.noseScale,
    browRidge: defaultHead.browRidge,
    lipFullness: defaultHead.lipFullness,
    craniumWidth: defaultHead.craniumWidth,
    craniumDepth: defaultHead.craniumDepth,
    vLine: defaultHead.vLine ?? 0.78,
    faceSmooth: defaultHead.faceSmooth ?? 0.80,
  },
};

const BODY_SILHOUETTE_PRESETS: Record<LiveState['bodyPreset'], Partial<AnatomyConfig['elongation']>> = {
  vesper: { legElongation: 1.11, waistCincher: 0.88, hipFlare: 1.05, bustSculpt: 1.05, shoulderSculpt: 0.99, neckElongation: 1.07, neckSlim: 0.92, headScale: 0.90 },
  editorial: { legElongation: 1.16, waistCincher: 0.84, hipFlare: 1.08, bustSculpt: 1.02, shoulderSculpt: 0.96, neckElongation: 1.12, neckSlim: 0.89, headScale: 0.90 },
  soft_doll: { legElongation: 1.01, waistCincher: 0.92, hipFlare: 1.09, bustSculpt: 1.07, shoulderSculpt: 0.92, neckElongation: 1.02, neckSlim: 0.94, headScale: 1.06 },
  athletic: { legElongation: 1.06, waistCincher: 0.95, hipFlare: 1.02, bustSculpt: 1.00, shoulderSculpt: 1.05, neckElongation: 1.02, neckSlim: 0.99, headScale: 0.96 },
  retro_low: { legElongation: 1.08, waistCincher: 0.86, hipFlare: 1.12, bustSculpt: 1.08, shoulderSculpt: 0.94, neckElongation: 1.06, neckSlim: 0.90, headScale: 1.04 },
};

const app = document.getElementById('app')!;
const labelEl = document.getElementById('label')!;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth || 1280, window.innerHeight || 720);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const envTex = createVesperEnvMap(renderer);
scene.environment = envTex;

const camera = new THREE.PerspectiveCamera(34, (window.innerWidth || 1280) / (window.innerHeight || 720), 0.05, 80);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false;

// Darker Astral Chain-inspired rainy midnight-indigo noir backdrop
function makeBackdropCanvas(noir: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, c.height);
  if (noir) {
    g.addColorStop(0.0, '#040710');
    g.addColorStop(0.36, '#091426');
    g.addColorStop(0.62, '#10203a');
    g.addColorStop(0.66, '#060912');
    g.addColorStop(1.0, '#030408');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);

    // Sharp cyan distant station neon glow
    const cyan = ctx.createRadialGradient(c.width * 0.72, c.height * 0.28, 8, c.width * 0.72, c.height * 0.28, 210);
    cyan.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
    cyan.addColorStop(0.5, 'rgba(14, 116, 144, 0.14)');
    cyan.addColorStop(1, 'rgba(14, 116, 144, 0)');
    ctx.fillStyle = cyan;
    ctx.fillRect(0, 0, c.width, c.height);

    // Subtle deep crimson reflection left
    const warm = ctx.createRadialGradient(c.width * 0.24, c.height * 0.42, 8, c.width * 0.24, c.height * 0.42, 180);
    warm.addColorStop(0, 'rgba(190, 18, 60, 0.18)');
    warm.addColorStop(1, 'rgba(190, 18, 60, 0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, c.width, c.height);

    // Crisp faint angled rain streaks
    ctx.strokeStyle = 'rgba(155, 225, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 160; i++) {
      const rx = ((i * 73) % 1024);
      const ry = ((i * 41) % 512);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 7, ry + 56);
      ctx.stroke();
    }
  } else {
    g.addColorStop(0.0, '#1a1e28');
    g.addColorStop(0.55, '#252b38');
    g.addColorStop(1.0, '#13161d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const noirBg = makeBackdropCanvas(true);
const studioBg = makeBackdropCanvas(false);
scene.background = noirBg;

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(6, 48),
  new THREE.MeshStandardMaterial({
    color: '#070a14',
    roughness: 0.16,
    metalness: 0.48,
  }),
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const grid = new THREE.GridHelper(6, 12, 0x334155, 0x1e293b);
grid.position.y = 0.002;
(grid.material as THREE.Material).transparent = true;
(grid.material as THREE.Material).opacity = 0.24;
scene.add(grid);

// Soft radial contact shadow decal grounds the heels cleanly on the studio floor
const contactShadowCanvas = document.createElement('canvas');
contactShadowCanvas.width = 256;
contactShadowCanvas.height = 256;
const csCtx = contactShadowCanvas.getContext('2d')!;
const csGrad = csCtx.createRadialGradient(128, 128, 8, 128, 128, 124);
csGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.56)');
csGrad.addColorStop(0.45, 'rgba(0, 0, 0, 0.24)');
csGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
csCtx.fillStyle = csGrad;
csCtx.fillRect(0, 0, 256, 256);
const contactShadowTex = new THREE.CanvasTexture(contactShadowCanvas);
const contactShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(1.15, 0.95),
  new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, depthWrite: false }),
);
contactShadow.rotation.x = -Math.PI / 2;
contactShadow.position.set(0, 0.004, 0.02);
scene.add(contactShadow);

const keyLight = new THREE.DirectionalLight('#fff2e5', 2.2);
keyLight.position.set(2.2, 3.6, 2.8);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 12;
keyLight.shadow.camera.left = -1.6;
keyLight.shadow.camera.right = 1.6;
keyLight.shadow.camera.top = 2.6;
keyLight.shadow.camera.bottom = -0.6;
keyLight.shadow.bias = -0.0004;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight('#38bdf8', 0.85);
fillLight.position.set(-2.8, 1.8, 2.0);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight('#67e8f9', 3.0);
rimLight.position.set(-1.5, 2.8, -3.2);
scene.add(rimLight);

const hemi = new THREE.HemisphereLight('#9bd0f8', '#090716', 0.52);
scene.add(hemi);

let pack: AnatomyPack;
let activeGroup: THREE.Group | null = null;
let activeCleanup: (() => void) | null = null;
let lastStats: Record<string, unknown> = {};
let currentMode = 'vesper_ref_pose';

// DynamicFaceEngine live state (persists across camera/view switches)
let activeFaceView: DynamicFaceView | null = null;
let activeFaceDoc: FaceDocument | null = null;
let activeFaceState: FaceRuntimeState | null = null;
let activeFaceEmotion: FaceExpressionPreset = 'neutral';
let selectedFacePartId: string | null = null;
const faceControls: FaceControlInput = {
  gazeX: 0,
  gazeY: 0,
  blinkLeft: 0,
  blinkRight: 0,
  viseme: 'rest',
  speechStrength: 0.75,
  scrubbing: false,
};
const faceDocCache = new Map<string, FaceDocument>();
let lastFrameTimeMs = performance.now();

function getOrCreateFaceDoc(presetId: string): FaceDocument | null {
  if (presetId === 'off') return null;
  let doc = faceDocCache.get(presetId);
  if (!doc) {
    const entry = DYNAMIC_FACE_PRESETS.find((p) => p.id === presetId);
    if (!entry) return null;
    doc = entry.create();
    faceDocCache.set(presetId, doc);
  }
  return doc;
}

function mountFaceOnHandle(handle: AnatomyCharacterHandle, forceRebuild = false) {
  const doc = getOrCreateFaceDoc(liveState.facePresetId);
  if (!doc) {
    activeFaceDoc = null;
    activeFaceState = null;
    handle.face.dispose();
    return;
  }
  const isSameDoc = activeFaceDoc === doc && !forceRebuild;
  activeFaceDoc = doc;
  if (!isSameDoc || !activeFaceState) {
    activeFaceState = createFaceRuntimeState(doc, activeFaceEmotion);
    if (!selectedFacePartId || !doc.parts.some((p) => p.id === selectedFacePartId)) {
      selectedFacePartId = doc.parts[0]?.id ?? null;
    }
  }
  // Delegate directly to the shared AnatomyCharacterHandle.face controller (no duplicate mount!)
  handle.face.setDocument(doc, true);
  handle.face.setExpressionPreset(activeFaceEmotion, true);
  handle.face.setControls(faceControls);
}

let activeHandleRef: AnatomyCharacterHandle | null = null;
let uiWeightBarEls: Record<Emotion, HTMLElement> | null = null;
let uiPadRedraw: (() => void) | null = null;

function stepActiveFace(dt: number) {
  if (!activeHandleRef || !activeFaceDoc || !activeFaceState) return;
  activeHandleRef.face.setControls(faceControls);
  activeHandleRef.face.update(dt);
  const frame = evaluateFaceFrame(activeFaceDoc, activeFaceState, faceControls, dt);
  if (uiWeightBarEls) {
    for (let i = 0; i < EMOTIONS.length; i++) {
      const el = uiWeightBarEls[EMOTIONS[i]];
      if (el) el.style.width = `${Math.round((frame.weights[i] ?? 0) * 100)}%`;
    }
  }
  if (uiPadRedraw) uiPadRedraw();
}

function clearActive() {
  if (activeFaceView) {
    activeFaceView.dispose();
    activeFaceView = null;
  }
  activeHandleRef = null;
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
  if (activeGroup) {
    activeGroup.removeFromParent();
    activeGroup = null;
  }
}

function measureStats(obj: THREE.Object3D): Record<string, unknown> {
  let meshes = 0;
  let verts = 0;
  let tris = 0;
  obj.traverse((c) => {
    if (c instanceof THREE.Mesh && c.visible) {
      meshes++;
      const g = c.geometry;
      verts += g.attributes.position?.count ?? 0;
      tris += g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
    }
  });
  return { meshes, verts, tris: Math.round(tris) };
}

function frameCamera(pos: [number, number, number], target: [number, number, number], fov = 34) {
  camera.fov = fov;
  camera.position.set(...pos);
  controls.target.set(...target);
  camera.updateProjectionMatrix();
  controls.update();
}

const studioBgCache = new Map<StudioLightingId, THREE.CanvasTexture>();
function getStudioBackdrop(id: StudioLightingId): THREE.CanvasTexture {
  let tex = studioBgCache.get(id);
  if (!tex) {
    tex = createStudioBackdropTexture(STUDIO_LIGHTING_PRESETS[id]);
    studioBgCache.set(id, tex);
  }
  return tex;
}

function applyStudioLighting(id: StudioLightingId) {
  const cfg = STUDIO_LIGHTING_PRESETS[id];
  scene.background = getStudioBackdrop(id);
  keyLight.color.set(cfg.keyColor);
  keyLight.intensity = cfg.keyIntensity;
  keyLight.position.set(cfg.keyDir[0] * 4, cfg.keyDir[1] * 4, cfg.keyDir[2] * 4);
  fillLight.color.set(cfg.fillColor);
  fillLight.intensity = cfg.fillIntensity;
  fillLight.position.set(cfg.fillDir[0] * 4, cfg.fillDir[1] * 4, cfg.fillDir[2] * 4);
  rimLight.color.set(cfg.rimColor);
  rimLight.intensity = cfg.rimIntensity;
  rimLight.position.set(cfg.rimDir[0] * 4, cfg.rimDir[1] * 4, cfg.rimDir[2] * 4);
  hemi.color.set(cfg.hemiSky);
  hemi.groundColor.set(cfg.hemiGround);
  hemi.intensity = cfg.hemiIntensity;
  const fMat = floor.material as THREE.MeshStandardMaterial;
  fMat.color.set(cfg.floorColor);
  fMat.roughness = cfg.floorRoughness;
  fMat.metalness = cfg.floorMetalness;
  grid.visible = cfg.showGrid;
  renderer.toneMappingExposure = cfg.exposure;
}

function applyLiveState(cfg: AnatomyConfig) {
  cfg.detailLevel = liveState.detailLevel;
  cfg.lowPolyFaceting = liveState.lowPolyFaceting;
  cfg.faceStyle = liveState.faceStyle;
  cfg.noirMood = liveState.noirMood;
  cfg.hair.volume = liveState.hairVolume;
  cfg.hair.waveBands = liveState.hairWaveBands;
  cfg.studioLighting = liveState.studioLighting;
  Object.assign(cfg.elongation, BODY_SILHOUETTE_PRESETS[liveState.bodyPreset]);
}

function mountAnatomy(options: {
  clay?: boolean;
  naked?: boolean;
  noHair?: boolean;
  rawBase?: boolean;
  pose?: 'rest' | 'contrapposto' | 'vesper_cast';
  motion?: 'idle' | 'walk' | 'cast';
  overrideDetail?: number;
  motionTime?: number;
}): AnatomyCharacterHandle {
  const rig = createCanonicalRig();
  const cfg = options.rawBase
    ? AnatomyConfigSchema.parse({
        enabled: true,
        subdivisionLevel: 0,
        detailLevel: options.overrideDetail ?? liveState.detailLevel,
        faceStyle: 'sculpted_3d',
        dollSmoothness: 0,
        pose: 'rest',
        morphs: {},
        hair: { enabled: false, style: 'none' },
        outfit: { enabled: false, style: 'none' },
      })
    : createVesperAnatomyConfig();

  if (!options.rawBase) {
    applyLiveState(cfg);
    if (options.overrideDetail !== undefined) cfg.detailLevel = options.overrideDetail;
  }
  if (options.naked) cfg.outfit.enabled = false;
  if (options.noHair) cfg.hair.enabled = false;
  if (options.pose) cfg.pose = options.pose;

  const blenderHeadParams: Partial<BlenderHeadParams> = {
    ...liveState.blenderHead,
    mode: liveState.headPreset,
    faceting: liveState.lowPolyFaceting,
    ...(liveState.headSubdivOverride >= 0 ? { subdivLevel: liveState.headSubdivOverride as 0 | 1 | 2 } : {}),
  };

  const doc = !options.clay && !options.rawBase ? getOrCreateFaceDoc(liveState.facePresetId) : null;
  const handle = assembleAnatomyCharacter(pack, cfg, rig, {
    clayMode: Boolean(options.clay),
    headPreset: liveState.headPreset,
    blenderHeadParams,
    showHair: liveState.hairSource !== 'off' && !options.noHair,
    hairSource: liveState.hairSource,
    studioLighting: liveState.studioLighting,
    dynamicFaceDoc: doc,
    dynamicFaceExpression: activeFaceEmotion,
    partShaders: liveState.useCustomShaders ? liveState.partShaders : undefined,
  });
  if (options.motion && options.motion !== 'idle') {
    const t = options.motionTime ?? 0.35;
    evaluateProceduralMotion(rig, {
      activeState: options.motion,
      quantizeHz: 0,
      idle: { breathing: 1, sway: 0.8, stanceWidth: 1, armRelax: 0.8 },
      walk: { speed: 1, stride: 1, bounce: 1, armSwing: 1, lean: 0.08 },
      run: { speed: 1.15, stride: 1.2, forwardLean: 0.24, armPump: 1.2, armsBack: false },
      attack: { speed: 1.1, windup: 0.28, power: 1.1, torsoTwist: 1 },
    }, t);
    handle.update(0.016, rig, options.motion);
  }
  const wrapper = new THREE.Group();
  wrapper.add(handle.group);
  scene.add(wrapper);
  activeGroup = wrapper;
  activeHandleRef = handle;
  if (doc) {
    activeFaceDoc = doc;
    activeFaceState = createFaceRuntimeState(doc, activeFaceEmotion);
    if (!selectedFacePartId || !doc.parts.some((p) => p.id === selectedFacePartId)) {
      selectedFacePartId = doc.parts[0]?.id ?? null;
    }
    handle.face.setControls(faceControls);
  }
  activeCleanup = () => {
    handle.dispose();
    rig.helper.dispose();
    rig.skeleton.dispose();
  };
  return handle;
}

const MODES = [
  'vesper_ref_pose',
  'vesper_front',
  'vesper_three_quarter',
  'vesper_profile',
  'vesper_rear',
  'vesper_face_closeup',
  'vesper_face_straight',
  'vesper_face_3q_l',
  'vesper_face_3q_r',
  'vesper_face_profile_r',
  'vesper_hair_closeup',
  'vesper_clay_front',
  'vesper_clay_face',
  'vesper_clay_body_naked',
  'vesper_lod_retro',
  'vesper_lod_low',
  'vesper_lod_mid',
  'vesper_lod_base',
  'vesper_lod_cc1',
  'vesper_walk_pose',
  'vesper_gameplay_dist',
  'compare_existing_procedural',
];

async function setView(mode: string, keepCamera = false) {
  currentMode = mode;
  clearActive();

  let handle: AnatomyCharacterHandle | null = null;
  if (mode === 'compare_existing_procedural') {
    scene.background = studioBg;
    grid.visible = true;
    const project = createVesperProject();
    const rig = createCanonicalRig();
    const bundle = createStylizedMaterialBundle(project.material);
    bundle.update(project.material, 'sunlit_field');
    const actor = assembleProceduralCharacter(rig, project, bundle, false, { animate: true });
    scene.add(rig.rootGroup);
    activeGroup = rig.rootGroup;
    activeCleanup = () => {
      actor.dispose();
      bundle.dispose();
      rig.helper.dispose();
      rig.skeleton.dispose();
    };
    if (!keepCamera) frameCamera([0, 1.05, 3.3], [0, 0.92, 0], 34);
  } else if (mode === 'vesper_ref_pose') {
    applyStudioLighting(liveState.studioLighting);
    handle = mountAnatomy({ pose: 'vesper_cast' });
    if (!keepCamera) frameCamera([0.10, 1.02, 3.60], [-0.04, 0.96, 0.0], 34);
  } else if (mode === 'vesper_front') {
    applyStudioLighting(liveState.studioLighting);
    handle = mountAnatomy({ pose: 'vesper_cast' });
    if (!keepCamera) frameCamera([0, 1.06, 3.65], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_three_quarter') {
    applyStudioLighting(liveState.studioLighting);
    handle = mountAnatomy({ pose: 'vesper_cast' });
    if (!keepCamera) frameCamera([2.15, 1.15, 2.65], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_profile') {
    applyStudioLighting(liveState.studioLighting);
    handle = mountAnatomy({ pose: 'vesper_cast' });
    if (!keepCamera) frameCamera([3.50, 1.05, 0.15], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_rear') {
    applyStudioLighting(liveState.studioLighting);
    handle = mountAnatomy({ pose: 'vesper_cast' });
    if (!keepCamera) frameCamera([0.2, 1.12, -3.55], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_face_closeup') {
    applyStudioLighting(liveState.studioLighting);
    handle = mountAnatomy({ pose: 'vesper_cast' });
    if (!keepCamera) {
      const headB = handle.anatomy.boneByName.get('head')!;
      const hp = new THREE.Vector3();
      headB.getWorldPosition(hp);
      frameCamera([hp.x + 0.05, hp.y + 0.02, hp.z + 0.80], [hp.x, hp.y + 0.005, hp.z + 0.02], 28);
    }
  } else if (mode === 'vesper_face_straight') {
    applyStudioLighting(liveState.studioLighting);
    handle = mountAnatomy({ pose: 'rest' });
    if (!keepCamera) {
      const hm = handle.group.getObjectByName(`blender_cc0_head_${liveState.headPreset}`)!;
      const wp = new THREE.Vector3();
      hm.getWorldPosition(wp);
      frameCamera([wp.x, wp.y - 0.02, wp.z + 0.62], [wp.x, wp.y - 0.02, wp.z + 0.02], 26);
    }
  } else if (mode === 'vesper_face_3q_l') {
    applyStudioLighting(liveState.studioLighting);
    handle = mountAnatomy({ pose: 'rest' });
    if (!keepCamera) {
      const hm = handle.group.getObjectByName(`blender_cc0_head_${liveState.headPreset}`)!;
      const wp = new THREE.Vector3();
      hm.getWorldPosition(wp);
      frameCamera([wp.x - 0.36, wp.y - 0.01, wp.z + 0.54], [wp.x, wp.y - 0.02, wp.z + 0.02], 26);
    }
  } else if (mode === 'vesper_face_3q_r') {
    applyStudioLighting(liveState.studioLighting);
    handle = mountAnatomy({ pose: 'rest' });
    if (!keepCamera) {
      const hm = handle.group.getObjectByName(`blender_cc0_head_${liveState.headPreset}`)!;
      const wp = new THREE.Vector3();
      hm.getWorldPosition(wp);
      frameCamera([wp.x + 0.36, wp.y - 0.01, wp.z + 0.54], [wp.x, wp.y - 0.02, wp.z + 0.02], 26);
    }
  } else if (mode === 'vesper_face_profile_r') {
    applyStudioLighting(liveState.studioLighting);
    handle = mountAnatomy({ pose: 'rest' });
    if (!keepCamera) {
      const hm = handle.group.getObjectByName(`blender_cc0_head_${liveState.headPreset}`)!;
      const wp = new THREE.Vector3();
      hm.getWorldPosition(wp);
      frameCamera([wp.x + 0.62, wp.y - 0.01, wp.z + 0.04], [wp.x, wp.y - 0.02, wp.z + 0.02], 26);
    }
  } else if (mode === 'vesper_hair_closeup') {
    applyStudioLighting(liveState.studioLighting);
    handle = mountAnatomy({ pose: 'vesper_cast' });
    if (!keepCamera) {
      const headB = handle.anatomy.boneByName.get('head')!;
      const hp = new THREE.Vector3();
      headB.getWorldPosition(hp);
      frameCamera([hp.x - 0.72, hp.y + 0.06, hp.z + 0.26], [hp.x, hp.y + 0.01, hp.z + 0.01], 30);
    }
  } else if (mode === 'vesper_clay_front') {
    scene.background = studioBg;
    grid.visible = true;
    handle = mountAnatomy({ clay: true, pose: 'vesper_cast' });
    if (!keepCamera) frameCamera([0, 1.06, 3.65], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_clay_face') {
    scene.background = studioBg;
    grid.visible = false;
    handle = mountAnatomy({ clay: true, noHair: true, pose: 'rest' });
    if (!keepCamera) {
      const headB = handle.anatomy.boneByName.get('head')!;
      const hp = new THREE.Vector3();
      headB.getWorldPosition(hp);
      frameCamera([hp.x + 0.22, hp.y + 0.04, hp.z + 0.76], [hp.x, hp.y + 0.01, hp.z + 0.02], 28);
    }
  } else if (mode === 'vesper_clay_body_naked') {
    scene.background = studioBg;
    grid.visible = true;
    handle = mountAnatomy({ clay: true, naked: true, noHair: true, pose: 'contrapposto' });
    if (!keepCamera) frameCamera([0, 1.08, 3.55], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_lod_retro') {
    scene.background = noirBg;
    grid.visible = true;
    handle = mountAnatomy({ pose: 'vesper_cast', overrideDetail: 0.05 });
    if (!keepCamera) frameCamera([0.10, 1.02, 3.55], [-0.04, 0.96, 0.0], 34);
  } else if (mode === 'vesper_lod_low') {
    scene.background = noirBg;
    grid.visible = true;
    handle = mountAnatomy({ pose: 'vesper_cast', overrideDetail: 0.25 });
    if (!keepCamera) frameCamera([0.10, 1.02, 3.55], [-0.04, 0.96, 0.0], 34);
  } else if (mode === 'vesper_lod_mid') {
    scene.background = noirBg;
    grid.visible = true;
    handle = mountAnatomy({ pose: 'vesper_cast', overrideDetail: 0.50 });
    if (!keepCamera) frameCamera([0.10, 1.02, 3.55], [-0.04, 0.96, 0.0], 34);
  } else if (mode === 'vesper_lod_base') {
    scene.background = noirBg;
    grid.visible = true;
    handle = mountAnatomy({ pose: 'vesper_cast', overrideDetail: 0.75 });
    if (!keepCamera) frameCamera([0.10, 1.02, 3.55], [-0.04, 0.96, 0.0], 34);
  } else if (mode === 'vesper_lod_cc1') {
    scene.background = noirBg;
    grid.visible = true;
    handle = mountAnatomy({ pose: 'vesper_cast', overrideDetail: 1.00 });
    if (!keepCamera) frameCamera([0.10, 1.02, 3.55], [-0.04, 0.96, 0.0], 34);
  } else if (mode === 'vesper_walk_pose') {
    scene.background = noirBg;
    grid.visible = true;
    handle = mountAnatomy({ pose: 'vesper_cast', motion: 'walk', motionTime: 0.42 });
    if (!keepCamera) frameCamera([2.1, 1.15, 2.7], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_gameplay_dist') {
    scene.background = noirBg;
    grid.visible = true;
    handle = mountAnatomy({ pose: 'vesper_cast', overrideDetail: 0.25 });
    if (!keepCamera) frameCamera([0.8, 2.15, -4.4], [0, 1.05, 0], 38);
  }

  lastStats = activeGroup ? measureStats(activeGroup) : {};
  const tierInfo = handle ? `${handle.anatomy.detailTierLabel} | body ${handle.anatomy.bodyTriCount.toLocaleString()} tris` : '';
  labelEl.textContent = `${mode}${tierInfo ? ` — ${tierInfo}` : ''} — total ${String(lastStats.tris ?? 0)} tris`;
  renderer.render(scene, camera);
}

// Live interactive toolbar + floating customizer panel (disabled only when ?headless=1)
const isHeadless = new URLSearchParams(window.location.search).get('headless') === '1';
const toolbar = document.getElementById('toolbar');
if (toolbar && !isHeadless) {
  const quickViews: Array<[string, string]> = [
    ['vesper_ref_pose', 'Ref Pose'],
    ['vesper_front', 'Front'],
    ['vesper_three_quarter', '3/4'],
    ['vesper_profile', 'Profile'],
    ['vesper_rear', 'Rear'],
    ['vesper_face_closeup', 'Face'],
    ['vesper_hair_closeup', 'Hair'],
    ['vesper_clay_front', 'Clay'],
    ['vesper_clay_face', 'Clay Face'],
    ['vesper_walk_pose', 'Walk'],
    ['vesper_gameplay_dist', 'Gameplay'],
  ];
  for (const [m, lbl] of quickViews) {
    const btn = document.createElement('button');
    btn.textContent = lbl;
    btn.onclick = () => {
      toolbar.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      void setView(m);
    };
    toolbar.appendChild(btn);
  }
  const orbitBtn = document.createElement('button');
  orbitBtn.textContent = 'Auto-Orbit';
  orbitBtn.onclick = () => {
    controls.autoRotate = !controls.autoRotate;
    controls.autoRotateSpeed = 1.6;
    orbitBtn.classList.toggle('active', controls.autoRotate);
  };
  toolbar.appendChild(orbitBtn);

  // AAA Tabbed Character Lab Panel (Body / Head / Hair / Shaders / Studio)
  const panel = document.createElement('div');
  panel.style.cssText = `
    position: fixed; left: 14px; top: 52px; bottom: 14px; width: 274px;
    overflow-y: auto; z-index: 12;
    background: rgba(8, 12, 22, 0.88); border: 1px solid rgba(103, 232, 249, 0.22);
    backdrop-filter: blur(12px); border-radius: 10px; padding: 10px 12px;
    color: #e2e8f0; font: 500 11px/1.35 system-ui, sans-serif; display: flex; flex-direction: column; gap: 6px;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55);
  `;

  let rebuildTimer: number | null = null;
  const scheduleRebuild = () => {
    if (rebuildTimer !== null) window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(() => {
      rebuildTimer = null;
      void setView(currentMode, true);
    }, 55);
  };

  let activeTab: 'face' | 'head' | 'body' | 'hair' | 'shaders' | 'studio' = 'face';

  const btnStyle = `
    padding: 5px 8px; border-radius: 6px; cursor: pointer;
    background: rgba(30, 41, 59, 0.75); color: #e2e8f0; border: 1px solid rgba(148, 163, 184, 0.26);
    font: 600 10.5px system-ui, sans-serif;
  `;
  const btnActive = `
    padding: 5px 8px; border-radius: 6px; cursor: pointer;
    background: rgba(244, 63, 94, 0.28); color: #fff1f2; border: 1px solid rgba(244, 63, 94, 0.7);
    font: 600 10.5px system-ui, sans-serif;
  `;

  const makeRangeRow = (
    parent: HTMLElement,
    labelText: string,
    getVal: () => number,
    setVal: (v: number) => void,
    min: number,
    max: number,
    step: number,
    format?: (v: number) => string,
  ) => {
    const row = document.createElement('label');
    row.style.cssText = 'display: flex; flex-direction: column; gap: 2px;';
    const top = document.createElement('div');
    top.style.cssText = 'display: flex; justify-content: space-between; color: #cbd5e1;';
    const nameEl = document.createElement('span');
    nameEl.textContent = labelText;
    const valEl = document.createElement('span');
    valEl.style.cssText = 'font-family: ui-monospace, monospace; color: #67e8f9;';
    valEl.textContent = format ? format(getVal()) : getVal().toFixed(2);
    top.append(nameEl, valEl);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(getVal());
    input.style.cssText = 'width: 100%; accent-color: #f43f5e; cursor: pointer;';
    input.oninput = () => {
      const v = parseFloat(input.value);
      setVal(v);
      valEl.textContent = format ? format(v) : v.toFixed(2);
      scheduleRebuild();
    };
    row.append(top, input);
    parent.appendChild(row);
  };

  const renderPanel = () => {
    panel.innerHTML = '';
    const title = document.createElement('div');
    title.textContent = 'CHARACTER DOJO — VESPER LAB';
    title.style.cssText = 'font-weight: 800; letter-spacing: 0.09em; color: #67e8f9; font-size: 10px;';
    panel.appendChild(title);

    const tabs = document.createElement('div');
    tabs.style.cssText = 'display: grid; grid-template-columns: repeat(6, 1fr); gap: 2px; margin-bottom: 2px;';
    for (const t of ['face', 'head', 'body', 'hair', 'shaders', 'studio'] as const) {
      const b = document.createElement('button');
      b.textContent = t.toUpperCase();
      b.style.cssText = activeTab === t ? btnActive : btnStyle;
      b.style.padding = '4px 1px';
      b.style.fontSize = '8.5px';
      b.onclick = () => { activeTab = t; renderPanel(); };
      tabs.appendChild(b);
    }
    panel.appendChild(tabs);

    const body = document.createElement('div');
    body.style.cssText = 'display: flex; flex-direction: column; gap: 6px;';
    panel.appendChild(body);

    const addSec = (txt: string) => {
      const h = document.createElement('div');
      h.textContent = txt;
      h.style.cssText = 'margin-top: 4px; font-weight: 700; letter-spacing: 0.06em; color: #94a3b8; font-size: 9px; text-transform: uppercase;';
      body.appendChild(h);
    };

    uiWeightBarEls = null;
    uiPadRedraw = null;

    if (activeTab === 'face') {
      addSec('DynamicFaceEngine Preset');
      const pg = document.createElement('div');
      pg.style.cssText = 'display: grid; grid-template-columns: 1fr 1fr; gap: 3px;';
      const presetChoices: Array<[string, string]> = [
        ...DYNAMIC_FACE_PRESETS.map((p): [string, string] => [p.id, p.label]),
        ['off', 'Off'],
      ];
      for (const [id, lbl] of presetChoices) {
        const b = document.createElement('button');
        b.textContent = lbl;
        b.style.cssText = liveState.facePresetId === id ? btnActive : btnStyle;
        b.style.fontSize = '9.5px';
        b.style.padding = '4px 4px';
        b.onclick = () => {
          liveState.facePresetId = id;
          if (activeHandleRef) mountFaceOnHandle(activeHandleRef, true);
          renderPanel();
          renderer.render(scene, camera);
        };
        pg.appendChild(b);
      }
      body.appendChild(pg);

      if (activeFaceDoc && activeFaceState) {
        const doc = activeFaceDoc;
        const st = activeFaceState;

        addSec('7-Emotion Pad (Drag to Blend)');
        const padSize = 186;
        const padCanvas = document.createElement('canvas');
        padCanvas.width = padSize;
        padCanvas.height = padSize;
        padCanvas.style.cssText = 'width: 100%; max-width: 186px; aspect-ratio: 1; align-self: center; border-radius: 8px; background: rgba(15,23,42,0.75); border: 1px solid rgba(103,232,249,0.22); cursor: crosshair; touch-action: none;';
        const ctx = padCanvas.getContext('2d')!;
        const padR = padSize * 0.36;
        const padCX = padSize * 0.5;
        const padCY = padSize * 0.5;

        const drawPad = () => {
          ctx.clearRect(0, 0, padSize, padSize);
          // Sector lines & hexagon
          ctx.strokeStyle = 'rgba(103,232,249,0.18)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          OUTER_EMOTIONS.forEach((em, idx) => {
            const [vx, vy] = EMOTION_PAD_VERTICES[em];
            const sx = padCX + vx * padR;
            const sy = padCY - vy * padR;
            if (idx === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.closePath();
          ctx.stroke();

          OUTER_EMOTIONS.forEach((em) => {
            const [vx, vy] = EMOTION_PAD_VERTICES[em];
            const sx = padCX + vx * padR;
            const sy = padCY - vy * padR;
            ctx.beginPath();
            ctx.moveTo(padCX, padCY);
            ctx.lineTo(sx, sy);
            ctx.stroke();
            ctx.fillStyle = '#94a3b8';
            ctx.font = '600 9px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(em.slice(0, 4).toUpperCase(), padCX + vx * (padR + 18), padCY - vy * (padR + 15));
          });

          // Live weighted indicator dot
          const [dx, dy] = emotionWeightsToPad(st.weights);
          const dotX = padCX + dx * padR;
          const dotY = padCY - dy * padR;
          ctx.fillStyle = '#f43f5e';
          ctx.beginPath();
          ctx.arc(dotX, dotY, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        };
        uiPadRedraw = drawPad;
        drawPad();

        let draggingPad = false;
        const applyPadEvent = (ev: PointerEvent) => {
          const rect = padCanvas.getBoundingClientRect();
          const lx = ((ev.clientX - rect.left) / rect.width) * padSize;
          const ly = ((ev.clientY - rect.top) / rect.height) * padSize;
          const px = (lx - padCX) / padR;
          const py = -(ly - padCY) / padR;
          st.targetWeights = padToEmotionWeights(px, py);
          let bestIdx = 0;
          for (let i = 1; i < EMOTIONS.length; i++) {
            if (st.targetWeights[i] > st.targetWeights[bestIdx]) bestIdx = i;
          }
          activeFaceEmotion = EMOTIONS[bestIdx];
          drawPad();
        };
        padCanvas.onpointerdown = (ev) => {
          draggingPad = true;
          padCanvas.setPointerCapture(ev.pointerId);
          applyPadEvent(ev);
        };
        padCanvas.onpointermove = (ev) => { if (draggingPad) applyPadEvent(ev); };
        padCanvas.onpointerup = () => { draggingPad = false; };
        body.appendChild(padCanvas);

        const ebRow = document.createElement('div');
        ebRow.style.cssText = 'display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px;';
        for (const em of EMOTIONS) {
          const b = document.createElement('button');
          b.textContent = em.slice(0, 5);
          b.style.cssText = activeFaceEmotion === em ? btnActive : btnStyle;
          b.style.fontSize = '8.5px';
          b.style.padding = '3px 2px';
          b.onclick = () => {
            activeFaceEmotion = em;
            st.targetWeights = createEmotionWeights(em);
            renderPanel();
          };
          ebRow.appendChild(b);
        }
        body.appendChild(ebRow);

        // Live 7-weight bars
        uiWeightBarEls = {} as Record<Emotion, HTMLElement>;
        const barGrid = document.createElement('div');
        barGrid.style.cssText = 'display: grid; grid-template-columns: 44px 1fr; gap: 2px 6px; align-items: center; font-size: 9px; color: #94a3b8;';
        for (let i = 0; i < EMOTIONS.length; i++) {
          const em = EMOTIONS[i];
          const lbl = document.createElement('span');
          lbl.textContent = em.slice(0, 6);
          const track = document.createElement('div');
          track.style.cssText = 'height: 5px; border-radius: 3px; background: rgba(30,41,59,0.9); overflow: hidden;';
          const fill = document.createElement('div');
          fill.style.cssText = `height: 100%; width: ${Math.round((st.weights[i] ?? 0) * 100)}%; background: #38bdf8;`;
          track.appendChild(fill);
          barGrid.append(lbl, track);
          uiWeightBarEls[em] = fill;
        }
        body.appendChild(barGrid);

        addSec('Procedural Controls');
        const toggleRow = document.createElement('div');
        toggleRow.style.cssText = 'display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 3px;';
        const abBtn = document.createElement('button');
        abBtn.textContent = doc.style.autoBlink ? 'Blink: ON' : 'Blink: OFF';
        abBtn.style.cssText = doc.style.autoBlink ? btnActive : btnStyle;
        abBtn.style.fontSize = '9px';
        abBtn.onclick = () => { doc.style.autoBlink = !doc.style.autoBlink; renderPanel(); };
        const wL = document.createElement('button');
        wL.textContent = faceControls.blinkLeft > 0.5 ? 'Wink L *' : 'Wink L';
        wL.style.cssText = faceControls.blinkLeft > 0.5 ? btnActive : btnStyle;
        wL.style.fontSize = '9px';
        wL.onclick = () => { faceControls.blinkLeft = faceControls.blinkLeft > 0.5 ? 0 : 1; renderPanel(); };
        const wR = document.createElement('button');
        wR.textContent = faceControls.blinkRight > 0.5 ? 'Wink R *' : 'Wink R';
        wR.style.cssText = faceControls.blinkRight > 0.5 ? btnActive : btnStyle;
        wR.style.fontSize = '9px';
        wR.onclick = () => { faceControls.blinkRight = faceControls.blinkRight > 0.5 ? 0 : 1; renderPanel(); };
        toggleRow.append(abBtn, wL, wR);
        body.appendChild(toggleRow);

        const mkLiveRange = (lbl: string, getV: () => number, setV: (v: number) => void, min: number, max: number, step: number) => {
          const row = document.createElement('label');
          row.style.cssText = 'display: flex; flex-direction: column; gap: 1px;';
          const top = document.createElement('div');
          top.style.cssText = 'display: flex; justify-content: space-between; color: #cbd5e1; font-size: 10px;';
          const n = document.createElement('span');
          n.textContent = lbl;
          const vEl = document.createElement('span');
          vEl.style.cssText = 'font-family: ui-monospace, monospace; color: #67e8f9;';
          vEl.textContent = getV().toFixed(2);
          top.append(n, vEl);
          const inp = document.createElement('input');
          inp.type = 'range';
          inp.min = String(min);
          inp.max = String(max);
          inp.step = String(step);
          inp.value = String(getV());
          inp.style.cssText = 'width: 100%; accent-color: #f43f5e; cursor: pointer;';
          inp.oninput = () => {
            const v = parseFloat(inp.value);
            setV(v);
            vEl.textContent = v.toFixed(2);
            stepActiveFace(0);
          };
          row.append(top, inp);
          body.appendChild(row);
        };

        mkLiveRange('Gaze X', () => faceControls.gazeX, (v) => { faceControls.gazeX = v; }, -1, 1, 0.02);
        mkLiveRange('Gaze Y', () => faceControls.gazeY, (v) => { faceControls.gazeY = v; }, -1, 1, 0.02);

        const visRow = document.createElement('div');
        visRow.style.cssText = 'display: grid; grid-template-columns: 76px 1fr; gap: 4px; align-items: center;';
        const visSel = document.createElement('select');
        visSel.style.cssText = btnStyle;
        for (const vs of VISEMES) {
          const o = document.createElement('option');
          o.value = vs;
          o.textContent = `Mouth: ${vs}`;
          if (faceControls.viseme === vs) o.selected = true;
          visSel.appendChild(o);
        }
        visSel.onchange = () => { faceControls.viseme = visSel.value as Viseme; stepActiveFace(0); };
        const stepSel = document.createElement('select');
        stepSel.style.cssText = btnStyle;
        for (const [fps, label] of [[0, 'Smooth 60fps'], [12, 'Stepped 12fps'], [8, 'Comic 8fps']] as const) {
          const o = document.createElement('option');
          o.value = String(fps);
          o.textContent = label;
          if (doc.style.steppedFps === fps) o.selected = true;
          stepSel.appendChild(o);
        }
        stepSel.onchange = () => { doc.style.steppedFps = parseFloat(stepSel.value); };
        visRow.append(visSel, stepSel);
        body.appendChild(visRow);

        // Live Part Inspector + Per-Emotion Keyframing
        addSec(`Part Inspector (${activeFaceEmotion.toUpperCase()})`);
        const partSel = document.createElement('select');
        partSel.style.cssText = btnStyle;
        for (const p of doc.parts) {
          const o = document.createElement('option');
          o.value = p.id;
          o.textContent = `${p.name} [${p.repeat.mode === 'none' ? p.primitive : `${p.repeat.count}x`}]`;
          if (p.id === selectedFacePartId) o.selected = true;
          partSel.appendChild(o);
        }
        partSel.onchange = () => { selectedFacePartId = partSel.value; renderPanel(); };
        body.appendChild(partSel);

        const selPart: FacePart | undefined = doc.parts.find((p) => p.id === selectedFacePartId) ?? doc.parts[0];
        if (selPart) {
          const editEmotion: Emotion = activeFaceEmotion === 'smirk' ? 'neutral' : activeFaceEmotion;
          const ensurePoseOv = (): FacePoseOverride => {
            if (editEmotion === 'neutral') return selPart.poses.neutral;
            if (!selPart.poses[editEmotion]) selPart.poses[editEmotion] = {};
            return selPart.poses[editEmotion]!;
          };
          const getBase = () => selPart.poses.neutral;
          const getPoseNum = (read: (p: FacePoseOverride) => number | undefined, fallback: number) => {
            if (editEmotion === 'neutral') return read(getBase()) ?? fallback;
            const ov = selPart.poses[editEmotion];
            return (ov && read(ov)) ?? read(getBase()) ?? fallback;
          };
          const setPoseTransform = (k: 'rotation' | 'stretch' | 'normalOffset', v: number) => {
            const ov = ensurePoseOv();
            if (!ov.transform) ov.transform = {};
            ov.transform[k] = v;
          };
          const setPosePos = (axis: 0 | 1, v: number) => {
            const ov = ensurePoseOv();
            if (!ov.transform) ov.transform = {};
            const base = ov.transform.position ?? [...getBase().transform.position];
            base[axis] = v;
            ov.transform.position = [base[0], base[1]];
          };
          const setPoseScale = (axis: 0 | 1, v: number) => {
            const ov = ensurePoseOv();
            if (!ov.transform) ov.transform = {};
            const base = ov.transform.scale ?? [...getBase().transform.scale];
            base[axis] = Math.max(0.1, v);
            ov.transform.scale = [base[0], base[1]];
          };
          const setPoseCrop = (k: 'left' | 'right' | 'top' | 'bottom', v: number) => {
            const ov = ensurePoseOv();
            if (!ov.crop) ov.crop = {};
            ov.crop[k] = v;
          };

          mkLiveRange('Pos X', () => getPoseNum((p) => p.transform?.position?.[0], 0), (v) => setPosePos(0, v), -1.2, 1.2, 0.02);
          mkLiveRange('Pos Y', () => getPoseNum((p) => p.transform?.position?.[1], 0), (v) => setPosePos(1, v), -1.2, 1.2, 0.02);
          mkLiveRange('Rotate (deg)', () => getPoseNum((p) => p.transform?.rotation, 0), (v) => setPoseTransform('rotation', v), -180, 180, 1);
          mkLiveRange('Scale X', () => getPoseNum((p) => p.transform?.scale?.[0], 1), (v) => setPoseScale(0, v), 0.2, 2.5, 0.02);
          mkLiveRange('Scale Y', () => getPoseNum((p) => p.transform?.scale?.[1], 1), (v) => setPoseScale(1, v), 0.2, 2.5, 0.02);
          mkLiveRange('Squash/Stretch', () => getPoseNum((p) => p.transform?.stretch, 0), (v) => setPoseTransform('stretch', v), -0.8, 0.8, 0.02);
          mkLiveRange('Crop Top', () => getPoseNum((p) => p.crop?.top, 0), (v) => setPoseCrop('top', v), 0, 0.85, 0.02);
          mkLiveRange('Crop Bottom', () => getPoseNum((p) => p.crop?.bottom, 0), (v) => setPoseCrop('bottom', v), 0, 0.85, 0.02);
          mkLiveRange('Opacity', () => getPoseNum((p) => p.opacity, 1), (v) => { ensurePoseOv().opacity = v; }, 0, 1, 0.02);

          // 4x4 FFD Quick Macro Handles
          const curCage = ensurePoseOv().cageOffsets ?? getBase().cageOffsets;
          const jac = checkFFDInversion(curCage);
          addSec(`4×4 FFD Macros (${jac.valid ? 'SAFE' : 'FOLDED'})`);
          const ffdRow = document.createElement('div');
          ffdRow.style.cssText = 'display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px;';
          for (const [m, lbl] of [
            ['smile', 'Smile'], ['frown', 'Frown'], ['arch', 'Arch'], ['reset', 'Reset'],
          ] as const) {
            const b = document.createElement('button');
            b.textContent = lbl;
            b.style.cssText = btnStyle;
            b.style.fontSize = '8.5px';
            b.style.padding = '3px 2px';
            b.onclick = () => {
              ensurePoseOv().cageOffsets = buildFFDMacro(m, 0.75);
              stepActiveFace(0);
              renderPanel();
            };
            ffdRow.appendChild(b);
          }
          body.appendChild(ffdRow);

          if (selPart.primitive === 'waveLine') {
            addSec('Waveform Params');
            const setWf = (k: 'amplitude' | 'frequency' | 'thickness' | 'glitch' | 'arch', v: number) => {
              const ov = ensurePoseOv();
              if (!ov.waveform) ov.waveform = {};
              ov.waveform[k] = v;
            };
            mkLiveRange('Wave Amp', () => getPoseNum((p) => p.waveform?.amplitude, 0.06), (v) => setWf('amplitude', v), 0, 0.35, 0.005);
            mkLiveRange('Wave Freq', () => getPoseNum((p) => p.waveform?.frequency, 2), (v) => setWf('frequency', v), 0.5, 12, 0.25);
            mkLiveRange('Glitch', () => getPoseNum((p) => p.waveform?.glitch, 0), (v) => setWf('glitch', v), 0, 1, 0.02);
            mkLiveRange('Arch', () => getPoseNum((p) => p.waveform?.arch, 0), (v) => setWf('arch', v), -1.2, 1.2, 0.04);
          }

          if (selPart.repeat.mode !== 'none') {
            addSec(`Repeat Count (${selPart.repeat.mode})`);
            mkLiveRange('Count', () => selPart.repeat.count, (v) => {
              selPart.repeat.count = Math.max(1, Math.round(v));
              if (activeFaceView) activeFaceView.setDocument(doc);
            }, 1, 20, 1);
          }

          // Quick Add New Custom Part
          addSec('Add Custom Part');
          const addRow = document.createElement('div');
          addRow.style.cssText = 'display: grid; grid-template-columns: 1fr auto; gap: 4px;';
          const primSel = document.createElement('select');
          primSel.style.cssText = btnStyle;
          for (const pk of PRIMITIVE_KINDS) {
            const o = document.createElement('option');
            o.value = pk;
            o.textContent = pk;
            primSel.appendChild(o);
          }
          const addBtn = document.createElement('button');
          addBtn.textContent = '+ Add';
          addBtn.style.cssText = btnActive;
          addBtn.onclick = () => {
            const kind = primSel.value as PrimitiveKind;
            const id = `custom_${kind}_${doc.parts.length + 1}`;
            const newPart: FacePart = {
              id,
              name: `Custom ${kind}`,
              role: 'glyph',
              visible: true,
              primitive: kind,
              primitiveParams: {
                rx: kind === 'waveLine' ? 0.35 : 0.14,
                ry: 0.14,
                cornerRadius: 0.03,
                innerRatio: 0.65,
                points: 5,
                upperArch: 0.8,
                lowerArch: 0.6,
                upperPeak: 0.5,
                innerDrop: 0,
                outerLift: 0,
                thickness: 0.06,
                cupidBow: 0.8,
                gradient: false,
                segments: 24,
                rings: 2,
              },
              repeat: { mode: 'none', count: 1, span: 0.8, radius: 0.4, startAngle: 0, endAngle: 180, seed: 42, scaleJitter: 0, rotationOffset: 0, followTangent: false },
              attachment: 'floating',
              masks: [],
              bindings: { blink: 0, winkSide: 'none', gazeX: 0.3, gazeY: 0.3, speech: 0, bob: 0.2, waveSpeed: kind === 'waveLine' ? 3.5 : 0 },
              swapPolicy: 'immediate',
              poses: {
                neutral: createDefaultPose({
                  transform: createDefaultTransform({ position: [0, 0.52], normalOffset: 0.015 }),
                  tint: [0.45, 0.95, 1.0],
                  layer: 15,
                  lighting: {
                    weights: [1, 0, 0, 0],
                    emission: [0.35, 0.92, 1.0],
                    emissionStrength: 1.0,
                    shadowInfluence: 0,
                    minimumLight: 1,
                    rimStrength: 0,
                    rimPower: 2.5,
                    roughness: 0.2,
                    scanlines: 0,
                    glassReflect: 0.4,
                  },
                }),
              },
            };
            doc.parts.push(newPart);
            selectedFacePartId = id;
            if (activeFaceView) activeFaceView.setDocument(doc);
            stepActiveFace(0);
            renderPanel();
          };
          addRow.append(primSel, addBtn);
          body.appendChild(addRow);
        }
      }
    } else if (activeTab === 'head') {
      const row = document.createElement('div');
      row.style.cssText = 'display: grid; grid-template-columns: 1fr 1fr; gap: 4px;';
      for (const m of ['generic', 'planar'] as const) {
        const b = document.createElement('button');
        b.textContent = m === 'generic' ? 'Generic' : 'Planar';
        b.style.cssText = liveState.headPreset === m ? btnActive : btnStyle;
        b.onclick = () => { liveState.headPreset = m; renderPanel(); void setView(currentMode, true); };
        row.appendChild(b);
      }
      body.appendChild(row);

      const subRow = document.createElement('div');
      subRow.style.cssText = 'display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px;';
      for (const sv of [-1, 0, 1, 2] as const) {
        const b = document.createElement('button');
        b.textContent = sv < 0 ? 'Auto' : `L${sv}`;
        b.style.cssText = liveState.headSubdivOverride === sv ? btnActive : btnStyle;
        b.onclick = () => { liveState.headSubdivOverride = sv; renderPanel(); void setView(currentMode, true); };
        subRow.appendChild(b);
      }
      body.appendChild(subRow);

      addSec('Shape Presets');
      const hpRow = document.createElement('div');
      hpRow.style.cssText = 'display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px;';
      const HEAD_PRESETS: Array<[string, Partial<LiveState['blenderHead']>, 'generic' | 'planar']> = [
        ['Vesper Comic', { feminine: 0.80, vLine: 0.72, faceSmooth: 0.85, jawWidth: 0.96, chinWidth: 0.86, chinLength: 0.95, cheekbone: 0.99, noseScale: 0.86, browRidge: -0.34, lipFullness: 1.04, craniumWidth: 1.03, craniumDepth: 0.99 }, 'generic'],
        ['Neutral Base', { feminine: 0.25, vLine: 0.0, faceSmooth: 0.0, jawWidth: 1.0, chinWidth: 1.0, chinLength: 1.0, cheekbone: 1.0, noseScale: 1.0, browRidge: 0.0, lipFullness: 1.0, craniumWidth: 1.0, craniumDepth: 1.0 }, 'generic'],
        ['Planar Sharp', { feminine: 0.78, vLine: 0.65, faceSmooth: 0.30, jawWidth: 0.94, chinWidth: 0.84, chinLength: 0.96, cheekbone: 1.12, noseScale: 0.88, browRidge: -0.22, lipFullness: 1.06, craniumWidth: 1.0, craniumDepth: 0.98 }, 'planar'],
      ];
      for (const [lbl, vals, mode] of HEAD_PRESETS) {
        const b = document.createElement('button');
        b.textContent = lbl;
        b.style.cssText = btnStyle;
        b.style.padding = '4px 3px';
        b.style.fontSize = '9.5px';
        b.onclick = () => {
          liveState.headPreset = mode;
          Object.assign(liveState.blenderHead, vals);
          renderPanel();
          void setView(currentMode, true);
        };
        hpRow.appendChild(b);
      }
      body.appendChild(hpRow);

      addSec('Sculpt Sliders (Blender CC0)');
      const hk = (l: string, k: Exclude<keyof LiveState['blenderHead'], 'mode' | 'faceShape'>, min: number, max: number) =>
        makeRangeRow(body, l, () => (liveState.blenderHead[k] as number | undefined) ?? 0, (v) => { (liveState.blenderHead as Record<string, unknown>)[k] = v; }, min, max, 0.02);
      hk('V-Line Jaw', 'vLine', 0, 1);
      hk('Face Smooth', 'faceSmooth', 0, 1);
      hk('Feminine', 'feminine', 0, 1);
      hk('Jaw Width', 'jawWidth', 0.75, 1.25);
      hk('Chin Width', 'chinWidth', 0.65, 1.30);
      hk('Chin Length', 'chinLength', 0.85, 1.20);
      hk('Cheekbone', 'cheekbone', 0.75, 1.30);
      hk('Nose Scale', 'noseScale', 0.70, 1.35);
      hk('Brow Ridge', 'browRidge', -0.5, 1.0);
      hk('Lip Fullness', 'lipFullness', 0.6, 1.5);
      hk('Cranium Width', 'craniumWidth', 0.85, 1.20);
      hk('Cranium Depth', 'craniumDepth', 0.85, 1.20);
    } else if (activeTab === 'body') {
      addSec('Silhouette Presets');
      const pg = document.createElement('div');
      pg.style.cssText = 'display: grid; grid-template-columns: 1fr 1fr; gap: 4px;';
      for (const [id, lbl] of [
        ['vesper', 'Vesper Noir'],
        ['editorial', 'Editorial Tall'],
        ['soft_doll', 'Soft Doll'],
        ['athletic', 'Athletic'],
        ['retro_low', 'Retro Low'],
      ] as Array<[LiveState['bodyPreset'], string]>) {
        const b = document.createElement('button');
        b.textContent = lbl;
        b.style.cssText = liveState.bodyPreset === id ? btnActive : btnStyle;
        b.onclick = () => {
          liveState.bodyPreset = id;
          if (id === 'retro_low') { liveState.detailLevel = 0.08; liveState.lowPolyFaceting = 0.85; }
          renderPanel();
          void setView(currentMode, true);
        };
        pg.appendChild(b);
      }
      body.appendChild(pg);
      addSec('LOD & Geometry');
      makeRangeRow(body, 'Detail / LOD Level', () => liveState.detailLevel, (v) => { liveState.detailLevel = v; }, 0, 1, 0.01, (v) => resolveDetailTier(v).label);
      makeRangeRow(body, 'Low-Poly Faceting', () => liveState.lowPolyFaceting, (v) => { liveState.lowPolyFaceting = v; }, 0, 1, 0.02);
    } else if (activeTab === 'hair') {
      addSec('Hair Source');
      const hg = document.createElement('div');
      hg.style.cssText = 'display: grid; grid-template-columns: 1fr 1fr; gap: 4px;';
      for (const [id, lbl] of [
        ['hairmesh', 'HairMesh Bob'],
        ['hairmesh_side', 'Side Bob'],
        ['hairmesh_twins', 'Twin Tails'],
        ['shibu_cc0', 'Shibu CC0'],
        ['procedural', 'Procedural'],
        ['off', 'Off'],
      ] as Array<[LiveState['hairSource'], string]>) {
        const b = document.createElement('button');
        b.textContent = lbl;
        b.style.cssText = liveState.hairSource === id ? btnActive : btnStyle;
        b.onclick = () => { liveState.hairSource = id; renderPanel(); void setView(currentMode, true); };
        hg.appendChild(b);
      }
      body.appendChild(hg);
      const hmLink = document.createElement('a');
      hmLink.href = '/hairmesh-preview.html';
      hmLink.textContent = 'Open HairMesh Studio ->';
      hmLink.style.cssText = 'margin-top: 4px; color: #67e8f9; text-decoration: none; font-weight: 600;';
      body.appendChild(hmLink);
    } else if (activeTab === 'shaders') {
      const enableBtn = document.createElement('button');
      enableBtn.textContent = liveState.useCustomShaders ? 'Custom Shaders: ON' : 'Custom Shaders: OFF (default)';
      enableBtn.style.cssText = liveState.useCustomShaders ? btnActive : btnStyle;
      enableBtn.onclick = () => { liveState.useCustomShaders = !liveState.useCustomShaders; renderPanel(); void setView(currentMode, true); };
      body.appendChild(enableBtn);

      addSec('Target Part');
      const pt = document.createElement('div');
      pt.style.cssText = 'display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px;';
      for (const p of ['body', 'head', 'hair'] as const) {
        const b = document.createElement('button');
        b.textContent = p.toUpperCase();
        b.style.cssText = liveState.activeShaderPart === p ? btnActive : btnStyle;
        b.onclick = () => { liveState.activeShaderPart = p; renderPanel(); };
        pt.appendChild(b);
      }
      body.appendChild(pt);

      const ov = liveState.partShaders[liveState.activeShaderPart];
      addSec('Shader Preset');
      const sg = document.createElement('div');
      sg.style.cssText = 'display: grid; grid-template-columns: 1fr 1fr; gap: 4px;';
      for (const sp of SHADER_PRESET_META) {
        const b = document.createElement('button');
        b.textContent = sp.label;
        b.style.cssText = ov.preset === sp.id ? btnActive : btnStyle;
        b.onclick = () => {
          ov.preset = sp.id;
          liveState.useCustomShaders = true;
          renderPanel();
          void setView(currentMode, true);
        };
        sg.appendChild(b);
      }
      body.appendChild(sg);

      addSec('Procedural Pattern');
      const sel = document.createElement('select');
      sel.style.cssText = btnStyle;
      for (const pm of PATTERN_PRESET_META) {
        const opt = document.createElement('option');
        opt.value = pm.id;
        opt.textContent = pm.label;
        if (ov.pattern === pm.id) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.onchange = () => {
        ov.pattern = sel.value as ProceduralPatternId;
        liveState.useCustomShaders = true;
        void setView(currentMode, true);
      };
      body.appendChild(sel);
      makeRangeRow(body, 'Pattern Scale', () => ov.patternScale, (v) => { ov.patternScale = v; liveState.useCustomShaders = true; }, 1, 28, 0.5, (v) => v.toFixed(1));
      makeRangeRow(body, 'Pattern Strength', () => ov.patternStrength, (v) => { ov.patternStrength = v; liveState.useCustomShaders = true; }, 0, 1, 0.02);
      makeRangeRow(body, 'Ink Outline', () => ov.outlineStrength, (v) => { ov.outlineStrength = v; liveState.useCustomShaders = true; }, 0, 1, 0.02);
      makeRangeRow(body, 'PS1 Dither', () => ov.ditherStrength, (v) => { ov.ditherStrength = v; liveState.useCustomShaders = true; }, 0, 1, 0.02);
      makeRangeRow(body, 'Rim Intensity', () => ov.rimIntensity, (v) => { ov.rimIntensity = v; liveState.useCustomShaders = true; }, 0, 2.5, 0.05);
      makeRangeRow(body, 'Roughness', () => ov.roughness, (v) => { ov.roughness = v; liveState.useCustomShaders = true; }, 0.1, 0.95, 0.02);
    } else if (activeTab === 'studio') {
      addSec('Studio Lighting');
      for (const [id, cfg] of Object.entries(STUDIO_LIGHTING_PRESETS) as Array<[StudioLightingId, (typeof STUDIO_LIGHTING_PRESETS)[StudioLightingId]]>) {
        const b = document.createElement('button');
        b.textContent = cfg.label;
        b.style.cssText = liveState.studioLighting === id ? btnActive : btnStyle;
        b.onclick = () => { liveState.studioLighting = id; renderPanel(); void setView(currentMode, true); };
        body.appendChild(b);
      }
      addSec('Mood');
      makeRangeRow(body, 'Noir Mood', () => liveState.noirMood, (v) => { liveState.noirMood = v; }, 0, 1, 0.02);
    }
  };
  renderPanel();
  document.body.appendChild(panel);

  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  const tick = (now: number) => {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTimeMs) * 0.001));
    lastFrameTimeMs = now;
    stepActiveFace(dt);
    controls.update();
    renderer.render(scene, camera);
  };
  requestAnimationFrame(tick);
  window.addEventListener('resize', () => {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });
}

(async () => {
  try {
    const [loadedPack] = await Promise.all([
      loadAnatomyPack('/anatomy/mpfb_anatomy.cdmp'),
      loadAnatomyLodPack('/anatomy/mpfb_lods.cdld'),
      loadBlenderHeadPack('/anatomy/blender_heads.json'),
      loadShibuHairTemplate('/anatomy/darkness_shibu_hair.glb'),
    ]);
    pack = loadedPack;
    const qs = new URLSearchParams(window.location.search);
    const initialMode = qs.get('mode') || 'vesper_ref_pose';
    await setView(initialMode);
    window.__VESPER_LAB__ = {
      ready: true,
      setView,
      setOptions: async (patch) => {
        if (patch.blenderHead) {
          Object.assign(liveState.blenderHead, patch.blenderHead);
          const { blenderHead: _ignored, ...rest } = patch;
          Object.assign(liveState, rest);
        } else {
          Object.assign(liveState, patch);
        }
        await setView(currentMode, false);
      },
      getModes: () => MODES,
      getStats: () => ({ ...lastStats, face: activeHandleRef?.face.stats() ?? null }),
      setFacePreset: (presetId: string) => {
        liveState.facePresetId = presetId;
        if (activeHandleRef) mountFaceOnHandle(activeHandleRef, true);
        renderer.render(scene, camera);
      },
      setFaceEmotion: (emotion: FaceExpressionPreset) => {
        activeFaceEmotion = emotion;
        if (activeFaceState) {
          applyFaceExpressionPreset(activeFaceState, emotion, true);
        }
        activeHandleRef?.face.setExpressionPreset(emotion, true);
        renderer.render(scene, camera);
      },
      setFaceControls: (patch: Partial<FaceControlInput>) => {
        Object.assign(faceControls, patch);
        activeHandleRef?.face.setControls(faceControls);
        renderer.render(scene, camera);
      },
      setFaceDiagOverlay: (enabled: boolean) => {
        activeHandleRef?.face.setDiagnosticOverlay(enabled);
        renderer.render(scene, camera);
      },
      setFlatLighting: (flat: boolean) => {
        if (flat) {
          scene.background = new THREE.Color('#282e38');
          keyLight.color.set('#ffffff');
          keyLight.intensity = 1.0;
          keyLight.position.set(0, 1.5, 4);
          fillLight.color.set('#ffffff');
          fillLight.intensity = 0.85;
          fillLight.position.set(0, 0.5, 4);
          rimLight.intensity = 0;
          hemi.color.set('#ffffff');
          hemi.groundColor.set('#cbd5e1');
          hemi.intensity = 1.0;
          renderer.toneMappingExposure = 1.0;
        } else {
          applyStudioLighting(liveState.studioLighting);
        }
        renderer.render(scene, camera);
      },
    };
  } catch (err) {
    labelEl.textContent = `ERROR: ${String(err)}`;
    console.error(err);
  }
})();
