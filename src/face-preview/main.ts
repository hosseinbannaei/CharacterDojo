/// <reference types="vite/client" />
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createRegularHumanPreset } from '../engine/body/starters';
import { getProceduralFacePreset } from '../engine/face/proceduralFaceSchema';
import { assembleProceduralCharacter } from '../engine/procedural/assemble';
import { createMidnightDuchessProject } from '../engine/procedural/midnightDuchessProject';
import { CharacterProjectV1Schema } from '../engine/schema/characterSchema';
import { computeBoneRestWorldPositions, createCanonicalRig } from '../engine/rig/canonicalRig';
import { createStylizedMaterialBundle } from '../engine/shaders/noirToonMaterial';

type PresetId = 'duchess' | 'regular' | 'triclops_static' | 'triclops_optin';
type CameraId = 'front' | 'three_quarter' | 'profile' | 'gameplay';

const viewport = document.getElementById('viewport')!;
const badge = document.getElementById('badge')!;
const statsEl = document.getElementById('stats')!;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(viewport.clientWidth, viewport.clientHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#191d27');

const camera = new THREE.PerspectiveCamera(
  30,
  viewport.clientWidth / Math.max(1, viewport.clientHeight),
  0.05,
  50,
);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

let currentPreset: PresetId = 'duchess';
let currentCam: CameraId = 'front';
let currentStateLabel = 'Open';
let animateEnabled = true;
let playing = false;
let headYawDeg = 0;

let rig = createCanonicalRig();
let bundle = createStylizedMaterialBundle({
  preset: 'noir_ps1',
  primaryColor: '#e8dcd7',
  secondaryColor: '#222434',
  accentColor: '#9e1934',
  rimColor: '#c9d2e8',
  rimIntensity: 0.42,
  outlineColor: '#09090d',
  outlineWidth: 0.01,
  toonBands: 3,
  flatShading: false,
  ps1Snap: 0,
});
let assembled: ReturnType<typeof assembleProceduralCharacter> | null = null;
let headRestY = 1.45;

function buildProject(preset: PresetId) {
  if (preset === 'duchess') return createMidnightDuchessProject();
  const regular = createRegularHumanPreset();
  if (preset === 'regular') {
    return CharacterProjectV1Schema.parse({
      ...regular,
      name: 'Regular Human',
      buildMode: 'procedural',
      proceduralBody: { ...regular.proceduralBody, face: 'illustrated' },
    });
  }
  return CharacterProjectV1Schema.parse({
    ...regular,
    name: 'Symbolic Third Eye',
    buildMode: 'procedural',
    proceduralBody: {
      ...regular.proceduralBody,
      face: 'illustrated',
      faceConfig: getProceduralFacePreset('symbolic_triclops')!.config,
    },
  });
}

function rebuildCharacter() {
  if (assembled) {
    assembled.dispose();
    rig.rootGroup.removeFromParent();
  }
  bundle.dispose();

  const project = buildProject(currentPreset);
  rig = createCanonicalRig();
  bundle = createStylizedMaterialBundle(project.material);
  scene.add(rig.rootGroup);
  assembled = assembleProceduralCharacter(rig, project, bundle, false, {
    animate: animateEnabled,
    animateSymbolic: currentPreset === 'triclops_optin',
  });
  headRestY = computeBoneRestWorldPositions(project.proportions).head.y + 0.085;
  rig.bones.head.rotation.y = THREE.MathUtils.degToRad(headYawDeg);
  syncExprSlider(0);
  currentStateLabel = 'Neutral';
  document.querySelectorAll('#states button').forEach((b) => b.classList.remove('active'));
  document.querySelector('#states button[data-state="open"]')?.classList.add('active');
  setCamera(currentCam);
  renderer.render(scene, camera);
  updateStats();
}

function setCamera(cam: CameraId) {
  currentCam = cam;
  const targetY = cam === 'gameplay' ? 0.92 : headRestY;
  controls.target.set(0, targetY, 0);
  if (cam === 'front') {
    camera.position.set(0, targetY, 0.62);
  } else if (cam === 'three_quarter') {
    camera.position.set(0.32, targetY + 0.03, 0.54);
  } else if (cam === 'profile') {
    camera.position.set(0.58, targetY + 0.01, 0.12);
  } else {
    camera.position.set(0.85, 1.35, 2.55);
  }
  controls.update();
  updateBadge();
}

function updateBadge() {
  const presetName =
    currentPreset === 'duchess'
      ? 'Midnight Duchess'
      : currentPreset === 'regular'
        ? 'Regular Human'
        : currentPreset === 'triclops_static'
          ? 'Symbolic 3-Eye (Static)'
          : 'Symbolic 3-Eye (Opt-in)';
  badge.textContent = `${presetName} · ${currentCam} · ${currentStateLabel} · ${animateEnabled ? 'Animated' : 'Static'}`;
}

function updateStats() {
  const faceStats = assembled?.face.getStats?.();
  const expr = assembled?.face.getExpression?.();
  const drawCalls = renderer.info.render.calls;
  const tris = renderer.info.render.triangles;
  statsEl.innerHTML = [
    `Mode: ${faceStats?.animated ? 'Animated (HeadSurfaceMap)' : 'Static'}`,
    `Face Meshes: ${faceStats?.meshCount ?? '-'}`,
    `Total Draw Calls: ${drawCalls}`,
    `Total Tris: ${tris}`,
    `Face Update: ${(faceStats?.lastUpdateMs ?? 0).toFixed(3)} ms`,
    `blinkL: ${(expr?.blinkL ?? 0).toFixed(2)} | blinkR: ${(expr?.blinkR ?? 0).toFixed(2)}`,
    `gazeX: ${(expr?.gazeX ?? 0).toFixed(2)} | gazeY: ${(expr?.gazeY ?? 0).toFixed(2)}`,
    `expr: ${(expr?.expression ?? 0).toFixed(2)}`,
  ].join('<br>');
}

function syncExprSlider(value: number) {
  const slider = document.getElementById('slider-expr') as HTMLInputElement | null;
  const label = document.getElementById('val-expr');
  if (slider) slider.value = String(value);
  if (label) label.textContent = value.toFixed(2);
}

function applyPresetState(state: string) {
  playing = false;
  document.getElementById('btn-play')!.textContent = 'Play Auto-Life';
  const face = assembled?.face;
  if (!face) return;

  if (state === 'open') {
    currentStateLabel = 'Neutral';
    syncExprSlider(0);
    face.resetExpression?.();
  } else if (state === 'restrained') {
    currentStateLabel = 'Restrained';
    syncExprSlider(1);
    face.setExpression?.({ blinkL: 0, blinkR: 0, gazeX: 0, gazeY: 0, expression: 1 });
  } else if (state === 'expr_half') {
    currentStateLabel = 'Expr + Half-Blink';
    syncExprSlider(1);
    face.setExpression?.({ blinkL: 0.55, blinkR: 0.55, gazeX: 0, gazeY: 0, expression: 1 });
  } else if (state === 'expr_closed') {
    currentStateLabel = 'Expr + Closed';
    syncExprSlider(1);
    face.setExpression?.({ blinkL: 1, blinkR: 1, gazeX: 0, gazeY: 0, expression: 1 });
  } else if (state === 'expr_wink_l') {
    currentStateLabel = 'Expr + Left Wink';
    syncExprSlider(1);
    face.setExpression?.({ blinkL: 1, blinkR: 0, gazeX: 0.35, gazeY: 0, expression: 1 });
  } else if (state === 'expr_glance_r') {
    currentStateLabel = 'Expr + Side Glance R';
    syncExprSlider(1);
    face.setExpression?.({ blinkL: 0, blinkR: 0, gazeX: 0.85, gazeY: 0.08, expression: 1 });
  } else if (state === 'half') {
    currentStateLabel = 'Half-Blink';
    syncExprSlider(0);
    face.setExpression?.({ blinkL: 0.55, blinkR: 0.55, gazeX: 0, gazeY: 0, expression: 0 });
  } else if (state === 'closed') {
    currentStateLabel = 'Closed';
    syncExprSlider(0);
    face.setExpression?.({ blinkL: 1, blinkR: 1, gazeX: 0, gazeY: 0, expression: 0 });
  } else if (state === 'reopened') {
    currentStateLabel = 'Reopened';
    syncExprSlider(0);
    face.setTime?.(1.5);
  } else if (state === 'glance_r') {
    currentStateLabel = 'Side Glance R';
    syncExprSlider(0);
    face.setExpression?.({ blinkL: 0, blinkR: 0, gazeX: 0.85, gazeY: 0.08, expression: 0 });
  } else if (state === 'glance_l') {
    currentStateLabel = 'Side Glance L';
    syncExprSlider(0);
    face.setExpression?.({ blinkL: 0, blinkR: 0, gazeX: -0.85, gazeY: 0.08, expression: 0 });
  } else if (state === 'wink_l') {
    currentStateLabel = 'Left Wink';
    syncExprSlider(0);
    face.setExpression?.({ blinkL: 1, blinkR: 0, gazeX: 0.35, gazeY: 0, expression: 0 });
  } else if (state === 'wink_r') {
    currentStateLabel = 'Right Wink';
    syncExprSlider(0);
    face.setExpression?.({ blinkL: 0, blinkR: 1, gazeX: -0.35, gazeY: 0, expression: 0 });
  }
  updateBadge();
  updateStats();
}

document.querySelectorAll<HTMLButtonElement>('#presets button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#presets button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentPreset = btn.dataset.preset as PresetId;
    rebuildCharacter();
  });
});

document.querySelectorAll<HTMLButtonElement>('#cameras button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#cameras button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    setCamera(btn.dataset.cam as CameraId);
  });
});

document.querySelectorAll<HTMLButtonElement>('#states button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#states button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    applyPresetState(btn.dataset.state!);
  });
});

document.getElementById('btn-play')!.addEventListener('click', (e) => {
  playing = !playing;
  (e.currentTarget as HTMLButtonElement).textContent = playing ? 'Pause' : 'Play Auto-Life';
  assembled?.face.setPaused?.(!playing);
  currentStateLabel = playing ? 'Auto-Life' : 'Paused';
  updateBadge();
});

document.getElementById('btn-reset')!.addEventListener('click', () => {
  document.querySelectorAll('#states button').forEach((b) => b.classList.remove('active'));
  document.querySelector('#states button[data-state="open"]')?.classList.add('active');
  applyPresetState('open');
  (document.getElementById('slider-time') as HTMLInputElement).value = '0';
  document.getElementById('val-time')!.textContent = '0.00';
});

document.getElementById('slider-expr')!.addEventListener('input', (e) => {
  const weight = Number((e.currentTarget as HTMLInputElement).value);
  document.getElementById('val-expr')!.textContent = weight.toFixed(2);
  playing = false;
  document.getElementById('btn-play')!.textContent = 'Play Auto-Life';
  assembled?.face.setExpression?.({ expression: weight });
  currentStateLabel = `Expr ${weight.toFixed(2)}`;
  updateBadge();
  updateStats();
});

document.getElementById('btn-anim-toggle')!.addEventListener('click', (e) => {
  animateEnabled = !animateEnabled;
  const btn = e.currentTarget as HTMLButtonElement;
  btn.textContent = `Animated: ${animateEnabled ? 'ON' : 'OFF'}`;
  btn.classList.toggle('active', animateEnabled);
  rebuildCharacter();
});

document.getElementById('slider-time')!.addEventListener('input', (e) => {
  const t = Number((e.currentTarget as HTMLInputElement).value);
  document.getElementById('val-time')!.textContent = t.toFixed(2);
  playing = false;
  document.getElementById('btn-play')!.textContent = 'Play Auto-Life';
  assembled?.face.setTime?.(t);
  syncExprSlider(0);
  currentStateLabel = `t=${t.toFixed(2)}s`;
  updateBadge();
  updateStats();
});

document.getElementById('slider-yaw')!.addEventListener('input', (e) => {
  headYawDeg = Number((e.currentTarget as HTMLInputElement).value);
  document.getElementById('val-yaw')!.textContent = String(headYawDeg);
  rig.bones.head.rotation.y = THREE.MathUtils.degToRad(headYawDeg);
});

window.addEventListener('resize', () => {
  camera.aspect = viewport.clientWidth / Math.max(1, viewport.clientHeight);
  camera.updateProjectionMatrix();
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);
});

rebuildCharacter();

let lastMs = performance.now();
function tick(nowMs: number) {
  const dt = Math.min(0.05, (nowMs - lastMs) / 1000);
  lastMs = nowMs;
  if (playing && assembled) {
    assembled.update(dt);
    updateStats();
  }
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
