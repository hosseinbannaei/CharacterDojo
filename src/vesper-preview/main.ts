import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createCanonicalRig } from '../engine/rig/canonicalRig';
import { createStylizedMaterialBundle } from '../engine/shaders/noirToonMaterial';
import { assembleProceduralCharacter } from '../engine/procedural/assemble';
import { createVesperProject } from '../engine/procedural/lowPolyProjects';
import { evaluateProceduralMotion } from '../engine/motion/proceduralMotion';
import { loadAnatomyPack, type AnatomyPack } from '../engine/anatomy/anatomyData';
import { AnatomyConfigSchema } from '../engine/anatomy/anatomySchema';
import { assembleAnatomyCharacter, type AnatomyCharacterHandle } from '../engine/anatomy/anatomyRuntime';
import { createVesperAnatomyConfig } from '../engine/anatomy/vesperPreset';
import { createVesperEnvMap } from '../engine/anatomy/vesperMaterials';

declare global {
  interface Window {
    __VESPER_LAB__?: {
      ready: boolean;
      setView: (mode: string) => Promise<void>;
      getModes: () => string[];
      getStats: () => Record<string, unknown>;
    };
  }
}

const app = document.getElementById('app')!;
const labelEl = document.getElementById('label')!;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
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

// Atmospheric rainy-noir station backdrop gradient (matching Vesper reference lighting mood)
function makeBackdropCanvas(noir: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, c.height);
  if (noir) {
    g.addColorStop(0.0, '#0a1426');
    g.addColorStop(0.38, '#162944');
    g.addColorStop(0.62, '#1f3350');
    g.addColorStop(0.66, '#0f1622');
    g.addColorStop(1.0, '#090b12');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);
    // Distant cool cyan billboard glow
    const cyan = ctx.createRadialGradient(c.width * 0.72, c.height * 0.30, 12, c.width * 0.72, c.height * 0.30, 220);
    cyan.addColorStop(0, 'rgba(90, 205, 255, 0.38)');
    cyan.addColorStop(1, 'rgba(90, 205, 255, 0)');
    ctx.fillStyle = cyan;
    ctx.fillRect(0, 0, c.width, c.height);
    // Soft subtle left violet/crimson station haze
    const warm = ctx.createRadialGradient(c.width * 0.22, c.height * 0.38, 12, c.width * 0.22, c.height * 0.38, 210);
    warm.addColorStop(0, 'rgba(200, 40, 72, 0.22)');
    warm.addColorStop(1, 'rgba(200, 40, 72, 0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, c.width, c.height);
    // Subtle vertical rain streaks
    ctx.strokeStyle = 'rgba(180, 220, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 140; i++) {
      const rx = ((i * 73) % 1024);
      const ry = ((i * 41) % 512);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 6, ry + 48);
      ctx.stroke();
    }
  } else {
    g.addColorStop(0.0, '#1e222b');
    g.addColorStop(0.55, '#2b313e');
    g.addColorStop(1.0, '#171a21');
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

// Subtle wet dark reflective floor disc
const floor = new THREE.Mesh(
  new THREE.CircleGeometry(6, 48),
  new THREE.MeshStandardMaterial({
    color: '#111622',
    roughness: 0.22,
    metalness: 0.38,
  }),
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const grid = new THREE.GridHelper(6, 12, 0x334155, 0x1e293b);
grid.position.y = 0.002;
(grid.material as THREE.Material).transparent = true;
(grid.material as THREE.Material).opacity = 0.28;
scene.add(grid);

const keyLight = new THREE.DirectionalLight('#fff2e5', 2.4);
keyLight.position.set(2.2, 3.6, 2.8);
keyLight.castShadow = true;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight('#8ac4f5', 1.15);
fillLight.position.set(-2.8, 1.8, 2.0);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight('#7dd3fc', 2.6);
rimLight.position.set(-1.5, 2.8, -3.2);
scene.add(rimLight);

const hemi = new THREE.HemisphereLight('#c8dff8', '#1b1426', 0.85);
scene.add(hemi);

let pack: AnatomyPack;
let activeGroup: THREE.Group | null = null;
let activeCleanup: (() => void) | null = null;
let lastStats: Record<string, unknown> = {};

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

function buildMathMannequin(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#aba7a4', roughness: 0.65, metalness: 0.05 });
  const addPart = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, 0, rz);
    m.castShadow = true;
    g.add(m);
  };
  addPart(new THREE.SphereGeometry(0.10, 16, 14), 0, 1.66, 0.01);
  addPart(new THREE.CylinderGeometry(0.045, 0.052, 0.12, 14), 0, 1.50, 0);
  addPart(new THREE.CylinderGeometry(0.145, 0.095, 0.30, 18), 0, 1.29, 0.01);
  addPart(new THREE.CylinderGeometry(0.095, 0.155, 0.24, 18), 0, 1.02, 0);
  for (const s of [-1, 1]) {
    addPart(new THREE.CylinderGeometry(0.042, 0.032, 0.29, 12), s * 0.21, 1.28, 0, 0, s * 0.18);
    addPart(new THREE.CylinderGeometry(0.030, 0.022, 0.26, 12), s * 0.26, 1.02, 0, 0, s * 0.10);
    addPart(new THREE.CylinderGeometry(0.078, 0.048, 0.44, 14), s * 0.10, 0.68, 0);
    addPart(new THREE.CylinderGeometry(0.046, 0.028, 0.42, 14), s * 0.10, 0.26, 0);
    addPart(new THREE.BoxGeometry(0.065, 0.045, 0.16), s * 0.10, 0.025, 0.045);
  }
  return g;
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

function mountAnatomy(options: {
  clay?: boolean;
  naked?: boolean;
  noHair?: boolean;
  rawBase?: boolean;
  pose?: 'rest' | 'contrapposto' | 'vesper_cast';
  motion?: 'idle' | 'walk' | 'cast';
  subdiv?: 0 | 1;
  motionTime?: number;
}): AnatomyCharacterHandle {
  const rig = createCanonicalRig();
  const cfg = options.rawBase
    ? AnatomyConfigSchema.parse({
        enabled: true,
        subdivisionLevel: options.subdiv ?? 1,
        pose: 'rest',
        morphs: {},
        hair: { enabled: false, style: 'none' },
        outfit: { enabled: false, style: 'none' },
      })
    : createVesperAnatomyConfig();
  if (options.naked) cfg.outfit.enabled = false;
  if (options.noHair) cfg.hair.enabled = false;
  if (options.pose) cfg.pose = options.pose;

  const handle = assembleAnatomyCharacter(pack, cfg, rig, {
    overrideSubdiv: options.subdiv ?? 1,
    clayMode: Boolean(options.clay),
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
  'compare_existing_procedural',
  'compare_math_mannequin',
  'compare_mpfb_base_clay',
  'compare_mpfb_hybrid_clay',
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
  'vesper_walk_pose',
  'vesper_gameplay_dist',
];

async function setView(mode: string) {
  clearActive();
  labelEl.textContent = mode;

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
    frameCamera([0, 1.05, 3.3], [0, 0.92, 0], 34);
  } else if (mode === 'compare_math_mannequin') {
    scene.background = studioBg;
    grid.visible = true;
    const man = buildMathMannequin();
    scene.add(man);
    activeGroup = man;
    frameCamera([0, 1.05, 3.3], [0, 0.92, 0], 34);
  } else if (mode === 'compare_mpfb_base_clay') {
    scene.background = studioBg;
    grid.visible = true;
    mountAnatomy({ clay: true, rawBase: true, pose: 'rest', subdiv: 1 });
    frameCamera([0, 1.05, 3.3], [0, 0.92, 0], 34);
  } else if (mode === 'compare_mpfb_hybrid_clay') {
    scene.background = studioBg;
    grid.visible = true;
    mountAnatomy({ clay: true, naked: true, noHair: true, pose: 'rest', subdiv: 1 });
    frameCamera([0, 1.08, 3.55], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_ref_pose') {
    scene.background = noirBg;
    grid.visible = false;
    mountAnatomy({ pose: 'vesper_cast', subdiv: 1 });
    frameCamera([0.10, 1.02, 3.60], [-0.04, 0.96, 0.0], 34);
  } else if (mode === 'vesper_front') {
    scene.background = noirBg;
    grid.visible = false;
    mountAnatomy({ pose: 'vesper_cast', subdiv: 1 });
    frameCamera([0, 1.06, 3.65], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_three_quarter') {
    scene.background = noirBg;
    grid.visible = false;
    mountAnatomy({ pose: 'vesper_cast', subdiv: 1 });
    frameCamera([2.2, 1.16, 2.7], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_profile') {
    scene.background = noirBg;
    grid.visible = false;
    mountAnatomy({ pose: 'vesper_cast', subdiv: 1 });
    frameCamera([3.55, 1.05, 0.15], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_rear') {
    scene.background = noirBg;
    grid.visible = false;
    mountAnatomy({ pose: 'vesper_cast', subdiv: 1 });
    frameCamera([0.2, 1.12, -3.55], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_face_closeup') {
    scene.background = noirBg;
    grid.visible = false;
    const h = mountAnatomy({ pose: 'vesper_cast', subdiv: 1 });
    const headB = h.anatomy.boneByName.get('head')!;
    const hp = new THREE.Vector3();
    headB.getWorldPosition(hp);
    frameCamera([hp.x + 0.08, hp.y + 0.06, hp.z + 0.62], [hp.x, hp.y + 0.04, hp.z + 0.04], 28);
  } else if (mode === 'vesper_hair_closeup') {
    scene.background = noirBg;
    grid.visible = false;
    const h = mountAnatomy({ pose: 'vesper_cast', subdiv: 1 });
    const headB = h.anatomy.boneByName.get('head')!;
    const hp = new THREE.Vector3();
    headB.getWorldPosition(hp);
    frameCamera([hp.x - 0.52, hp.y + 0.16, hp.z + 0.42], [hp.x, hp.y + 0.05, hp.z], 32);
  } else if (mode === 'vesper_clay_front') {
    scene.background = studioBg;
    grid.visible = true;
    mountAnatomy({ clay: true, pose: 'vesper_cast', subdiv: 1 });
    frameCamera([0, 1.06, 3.65], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_clay_face') {
    scene.background = studioBg;
    grid.visible = false;
    const h = mountAnatomy({ clay: true, noHair: true, pose: 'rest', subdiv: 1 });
    const headB = h.anatomy.boneByName.get('head')!;
    const hp = new THREE.Vector3();
    headB.getWorldPosition(hp);
    frameCamera([hp.x + 0.18, hp.y + 0.08, hp.z + 0.56], [hp.x, hp.y + 0.06, hp.z + 0.03], 28);
  } else if (mode === 'vesper_clay_body_naked') {
    scene.background = studioBg;
    grid.visible = true;
    mountAnatomy({ clay: true, naked: true, noHair: true, pose: 'contrapposto', subdiv: 1 });
    frameCamera([0, 1.08, 3.55], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_walk_pose') {
    scene.background = noirBg;
    grid.visible = true;
    mountAnatomy({ pose: 'vesper_cast', motion: 'walk', motionTime: 0.42, subdiv: 0 });
    frameCamera([2.1, 1.15, 2.7], [0, 0.98, 0], 34);
  } else if (mode === 'vesper_gameplay_dist') {
    scene.background = noirBg;
    grid.visible = true;
    mountAnatomy({ pose: 'vesper_cast', subdiv: 0 });
    frameCamera([0.8, 2.15, -4.4], [0, 1.05, 0], 38);
  }

  lastStats = activeGroup ? measureStats(activeGroup) : {};
  renderer.render(scene, camera);
}

// Live interactive toolbar + smooth OrbitControls loop (disabled only when ?headless=1)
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
    ['compare_mpfb_hybrid_clay', 'Body Only'],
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
    pack = await loadAnatomyPack('/anatomy/mpfb_anatomy.cdmp');
    const qs = new URLSearchParams(window.location.search);
    const initialMode = qs.get('mode') || 'vesper_ref_pose';
    await setView(initialMode);
    window.__VESPER_LAB__ = {
      ready: true,
      setView,
      getModes: () => MODES,
      getStats: () => lastStats,
    };
  } catch (err) {
    labelEl.textContent = `ERROR: ${String(err)}`;
    console.error(err);
  }
})();
