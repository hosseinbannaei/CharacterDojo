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

declare global {
  interface Window {
    __VESPER_LAB__?: {
      ready: boolean;
      setView: (mode: string) => Promise<void>;
      setOptions: (patch: Partial<LiveState>) => Promise<void>;
      getModes: () => string[];
      getStats: () => Record<string, unknown>;
    };
  }
}

interface LiveState {
  detailLevel: number;
  lowPolyFaceting: number;
  faceStyle: 'doll_2d' | 'sculpted_3d';
  headPreset: 'generic' | 'planar';
  hairSource: 'off' | 'shibu_cc0' | 'procedural';
  noirMood: number;
  hairVolume: number;
  hairWaveBands: number;
  blenderHead: Omit<BlenderHeadParams, 'mode' | 'subdivLevel' | 'faceting'>;
  headSubdivOverride: -1 | 0 | 1 | 2;
}

const defaultHead = createDefaultBlenderHeadParams();
const liveState: LiveState = {
  detailLevel: 0.50,
  lowPolyFaceting: 0.12,
  faceStyle: 'doll_2d',
  headPreset: 'generic',
  hairSource: 'off',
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
  },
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

const keyLight = new THREE.DirectionalLight('#fff2e5', 2.2);
keyLight.position.set(2.2, 3.6, 2.8);
keyLight.castShadow = true;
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

function clearActive() {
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

function applyLiveState(cfg: AnatomyConfig) {
  cfg.detailLevel = liveState.detailLevel;
  cfg.lowPolyFaceting = liveState.lowPolyFaceting;
  cfg.faceStyle = liveState.faceStyle;
  cfg.noirMood = liveState.noirMood;
  cfg.hair.volume = liveState.hairVolume;
  cfg.hair.waveBands = liveState.hairWaveBands;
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

  const handle = assembleAnatomyCharacter(pack, cfg, rig, {
    clayMode: Boolean(options.clay),
    headPreset: liveState.headPreset,
    blenderHeadParams,
    showHair: liveState.hairSource !== 'off' && !options.noHair,
    hairSource: liveState.hairSource === 'off' ? 'shibu_cc0' : liveState.hairSource,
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
    scene.background = noirBg;
    grid.visible = false;
    handle = mountAnatomy({ pose: 'vesper_cast' });
    if (!keepCamera) frameCamera([0.10, 1.02, 3.60], [-0.04, 0.96, 0.0], 34);
  } else if (mode === 'vesper_front') {
    scene.background = noirBg;
    grid.visible = false;
    handle = mountAnatomy({ pose: 'vesper_cast' });
    if (!keepCamera) frameCamera([0, 1.06, 3.65], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_three_quarter') {
    scene.background = noirBg;
    grid.visible = false;
    handle = mountAnatomy({ pose: 'vesper_cast' });
    if (!keepCamera) frameCamera([2.15, 1.15, 2.65], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_profile') {
    scene.background = noirBg;
    grid.visible = false;
    handle = mountAnatomy({ pose: 'vesper_cast' });
    if (!keepCamera) frameCamera([3.50, 1.05, 0.15], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_rear') {
    scene.background = noirBg;
    grid.visible = false;
    handle = mountAnatomy({ pose: 'vesper_cast' });
    if (!keepCamera) frameCamera([0.2, 1.12, -3.55], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_face_closeup') {
    scene.background = noirBg;
    grid.visible = false;
    handle = mountAnatomy({ pose: 'vesper_cast' });
    if (!keepCamera) {
      const headB = handle.anatomy.boneByName.get('head')!;
      const hp = new THREE.Vector3();
      headB.getWorldPosition(hp);
      frameCamera([hp.x + 0.05, hp.y + 0.02, hp.z + 0.80], [hp.x, hp.y + 0.005, hp.z + 0.02], 28);
    }
  } else if (mode === 'vesper_hair_closeup') {
    scene.background = noirBg;
    grid.visible = false;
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

  // Floating live parameter panel (Detail/LOD slider, Blender CC0 head sliders, Hair toggle)
  const panel = document.createElement('div');
  panel.style.cssText = `
    position: fixed; left: 16px; bottom: 16px; width: 264px; max-height: calc(100vh - 76px);
    overflow-y: auto; z-index: 12;
    background: rgba(6, 10, 20, 0.86); border: 1px solid rgba(103, 232, 249, 0.25);
    backdrop-filter: blur(8px); border-radius: 8px; padding: 10px 12px;
    color: #e2e8f0; font: 500 11px/1.35 system-ui, sans-serif; display: flex; flex-direction: column; gap: 6px;
  `;
  const title = document.createElement('div');
  title.textContent = 'VESPER / BLENDER CC0 HEAD LAB';
  title.style.cssText = 'font-weight: 700; letter-spacing: 0.08em; color: #67e8f9; font-size: 10px;';
  panel.appendChild(title);

  let rebuildTimer: number | null = null;
  const scheduleRebuild = () => {
    if (rebuildTimer !== null) window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(() => {
      rebuildTimer = null;
      void setView(currentMode, true);
    }, 60);
  };

  const makeRangeRow = (
    labelText: string,
    getVal: () => number,
    setVal: (v: number) => void,
    min: number,
    max: number,
    step: number,
    format?: (v: number) => string,
  ) => {
    const row = document.createElement('label');
    row.style.cssText = 'display: flex; flex-direction: column; gap: 1px;';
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
    panel.appendChild(row);
  };

  const btnStyle = `
    margin-top: 2px; padding: 5px 8px; border-radius: 5px; cursor: pointer;
    background: rgba(56, 189, 248, 0.16); color: #e0f2fe; border: 1px solid rgba(103, 232, 249, 0.4);
    font: 600 11px system-ui, sans-serif;
  `;

  const headModeBtn = document.createElement('button');
  headModeBtn.style.cssText = btnStyle;
  const syncHeadBtn = () => {
    headModeBtn.textContent = `Head Mode: ${liveState.headPreset} (cycle)`;
  };
  syncHeadBtn();
  headModeBtn.onclick = () => {
    liveState.headPreset = liveState.headPreset === 'generic' ? 'planar' : 'generic';
    syncHeadBtn();
    void setView(currentMode, true);
  };
  panel.appendChild(headModeBtn);

  const HAIR_SOURCES: Array<LiveState['hairSource']> = ['off', 'shibu_cc0', 'procedural'];
  const hairToggle = document.createElement('button');
  hairToggle.style.cssText = btnStyle;
  const syncHairToggle = () => {
    hairToggle.textContent = `Hair: ${liveState.hairSource} (cycle)`;
  };
  syncHairToggle();
  hairToggle.onclick = () => {
    const idx = HAIR_SOURCES.indexOf(liveState.hairSource);
    liveState.hairSource = HAIR_SOURCES[(idx + 1) % HAIR_SOURCES.length];
    syncHairToggle();
    void setView(currentMode, true);
  };
  panel.appendChild(hairToggle);

  const subdivBtn = document.createElement('button');
  subdivBtn.style.cssText = btnStyle;
  const SUBDIV_OPTS: Array<LiveState['headSubdivOverride']> = [-1, 0, 1, 2];
  const syncSubdivBtn = () => {
    subdivBtn.textContent =
      liveState.headSubdivOverride < 0
        ? 'Head Subdiv: auto (LOD)'
        : `Head Subdiv: L${liveState.headSubdivOverride}`;
  };
  syncSubdivBtn();
  subdivBtn.onclick = () => {
    const idx = SUBDIV_OPTS.indexOf(liveState.headSubdivOverride);
    liveState.headSubdivOverride = SUBDIV_OPTS[(idx + 1) % SUBDIV_OPTS.length];
    syncSubdivBtn();
    void setView(currentMode, true);
  };
  panel.appendChild(subdivBtn);

  const addSection = (txt: string) => {
    const h = document.createElement('div');
    h.textContent = txt;
    h.style.cssText = 'margin-top: 4px; font-weight: 700; letter-spacing: 0.06em; color: #94a3b8; font-size: 9px; text-transform: uppercase;';
    panel.appendChild(h);
  };

  addSection('Head Sculpt (Blender CC0)');
  const hKey = (label: string, key: keyof LiveState['blenderHead'], min: number, max: number, step = 0.02) =>
    makeRangeRow(label, () => liveState.blenderHead[key], (v) => { liveState.blenderHead[key] = v; }, min, max, step);
  hKey('Feminine', 'feminine', 0, 1);
  hKey('Jaw Width', 'jawWidth', 0.75, 1.25);
  hKey('Chin Width', 'chinWidth', 0.70, 1.30);
  hKey('Chin Length', 'chinLength', 0.85, 1.20);
  hKey('Cheekbone', 'cheekbone', 0.75, 1.30);
  hKey('Nose Scale', 'noseScale', 0.70, 1.35);
  hKey('Brow Ridge', 'browRidge', -0.5, 1.0);
  hKey('Lip Fullness', 'lipFullness', 0.6, 1.5);
  hKey('Cranium Width', 'craniumWidth', 0.85, 1.20);
  hKey('Cranium Depth', 'craniumDepth', 0.85, 1.20);

  addSection('LOD & Noir');
  makeRangeRow('Detail / LOD Level', () => liveState.detailLevel, (v) => { liveState.detailLevel = v; }, 0, 1, 0.01, (v) => resolveDetailTier(v).label);
  makeRangeRow('Low-Poly Faceting', () => liveState.lowPolyFaceting, (v) => { liveState.lowPolyFaceting = v; }, 0, 1, 0.02);
  makeRangeRow('Noir Mood', () => liveState.noirMood, (v) => { liveState.noirMood = v; }, 0, 1, 0.02);
  document.body.appendChild(panel);

  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  const tick = () => {
    requestAnimationFrame(tick);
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
      getStats: () => lastStats,
    };
  } catch (err) {
    labelEl.textContent = `ERROR: ${String(err)}`;
    console.error(err);
  }
})();
