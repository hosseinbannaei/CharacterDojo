/// <reference types="vite/client" />
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { KneeContinuityMode } from '../engine/body/compiler';
import { createRegularHumanPreset } from '../engine/body/starters';
import { evaluateProceduralMotion, resetRigToRest } from '../engine/motion/proceduralMotion';
import { assembleProceduralCharacter } from '../engine/procedural/assemble';
import { createMidnightDuchessProject } from '../engine/procedural/midnightDuchessProject';
import { createCanonicalRig, type CanonicalRig } from '../engine/rig/canonicalRig';
import { CharacterProjectV1Schema, ProceduralMotionSchema } from '../engine/schema/characterSchema';
import {
  createBackdropTexture,
  createStylizedMaterialBundle,
} from '../engine/shaders/noirToonMaterial';

type PresetMode = 'duchess' | 'regular';
type VariantMode = 'baseline' | 'sculpted';
type FootMode = 'bare' | 'boot';
type PoseMode = 'rest' | 'heel_strike' | 'passing' | 'toe_off' | 'ankle_dorsi' | 'ankle_plantar';
type ViewMode = 'side' | 'rear' | 'front' | 'three_quarter' | 'gameplay';
type ShadeMode = 'noir' | 'clay' | 'wireframe';

interface PreviewState {
  preset: PresetMode;
  variant: VariantMode;
  footMode: FootMode;
  knees: KneeContinuityMode;
  pose: PoseMode;
  view: ViewMode;
  shade: ShadeMode;
  outlineOn: boolean;
}

const params = new URLSearchParams(window.location.search);
const state: PreviewState = {
  preset: params.get('preset') === 'regular' ? 'regular' : 'duchess',
  variant: params.get('variant') === 'baseline' ? 'baseline' : 'sculpted',
  footMode: params.get('foot') === 'boot' ? 'boot' : 'bare',
  knees: (['none', 'left', 'right', 'both'].includes(params.get('knees') ?? '')
    ? params.get('knees')
    : 'none') as KneeContinuityMode,
  pose: (['rest', 'heel_strike', 'passing', 'toe_off', 'ankle_dorsi', 'ankle_plantar'].includes(params.get('pose') ?? '')
    ? params.get('pose')
    : 'rest') as PoseMode,
  view: (['side', 'rear', 'front', 'three_quarter', 'gameplay'].includes(params.get('view') ?? '')
    ? params.get('view')
    : 'side') as ViewMode,
  shade: (['noir', 'clay', 'wireframe'].includes(params.get('shade') ?? '')
    ? params.get('shade')
    : 'noir') as ShadeMode,
  outlineOn: params.get('outline') !== 'off',
};

const root = document.querySelector<HTMLDivElement>('#foot-preview-root')!;
root.innerHTML = `
  <div class="shell">
    <div class="toolbar">
      <label>Preset
        <select id="sel-preset">
          <option value="duchess">Midnight Duchess (Elegant)</option>
          <option value="regular">Regular Human</option>
        </select>
      </label>
      <label>Variant
        <select id="sel-variant">
          <option value="baseline">Baseline (sculptedFeet=false)</option>
          <option value="sculpted">Sculpted (sculptedFeet=true)</option>
        </select>
      </label>
      <label>Foot Mode
        <select id="sel-foot">
          <option value="bare">bare</option>
          <option value="boot">boot</option>
        </select>
      </label>
      <label>Knees
        <select id="sel-knees">
          <option value="none">none</option>
          <option value="both">both</option>
        </select>
      </label>
      <label>Pose
        <select id="sel-pose">
          <option value="rest">Rest</option>
          <option value="heel_strike">Walk Heel Strike (L)</option>
          <option value="passing">Walk Passing (L)</option>
          <option value="toe_off">Walk Toe-Off (L)</option>
          <option value="ankle_dorsi">Ankle Dorsiflex -20°</option>
          <option value="ankle_plantar">Ankle Plantarflex +25°</option>
        </select>
      </label>
      <label>View
        <select id="sel-view">
          <option value="side">Side Close-Up</option>
          <option value="rear">Rear Close-Up</option>
          <option value="front">Front Close-Up</option>
          <option value="three_quarter">3/4 Close-Up</option>
          <option value="gameplay">Gameplay (~150px)</option>
        </select>
      </label>
      <label>Shade
        <select id="sel-shade">
          <option value="noir">Noir</option>
          <option value="clay">Clay</option>
          <option value="wireframe">Wireframe</option>
        </select>
      </label>
      <label><input type="checkbox" id="chk-outline" /> Noir Outlines</label>
    </div>
    <div class="viewport" id="viewport">
      <div class="badge" id="badge">Loading…</div>
    </div>
  </div>
`;

const viewport = document.querySelector<HTMLDivElement>('#viewport')!;
const badge = document.querySelector<HTMLDivElement>('#badge')!;
const selPreset = document.querySelector<HTMLSelectElement>('#sel-preset')!;
const selVariant = document.querySelector<HTMLSelectElement>('#sel-variant')!;
const selFoot = document.querySelector<HTMLSelectElement>('#sel-foot')!;
const selKnees = document.querySelector<HTMLSelectElement>('#sel-knees')!;
const selPose = document.querySelector<HTMLSelectElement>('#sel-pose')!;
const selView = document.querySelector<HTMLSelectElement>('#sel-view')!;
const selShade = document.querySelector<HTMLSelectElement>('#sel-shade')!;
const chkOutline = document.querySelector<HTMLInputElement>('#chk-outline')!;

function syncControlsFromState() {
  selPreset.value = state.preset;
  selVariant.value = state.variant;
  selFoot.value = state.footMode;
  selKnees.value = state.knees;
  selPose.value = state.pose;
  selView.value = state.view;
  selShade.value = state.shade;
  chkOutline.checked = state.outlineOn;
}

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setSize(viewport.clientWidth || 960, viewport.clientHeight || 640);
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = createBackdropTexture('neutral_clay');

const camera = new THREE.PerspectiveCamera(
  30,
  (viewport.clientWidth || 960) / (viewport.clientHeight || 640),
  0.02,
  40,
);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false;

// Neutral crisp lighting matching other preview harnesses
const hemi = new THREE.HemisphereLight('#dce7f5', '#2a303b', 0.72);
const key = new THREE.DirectionalLight('#fff5e8', 1.35);
key.position.set(2.2, 2.8, 2.6);
const fill = new THREE.DirectionalLight('#a8c2e0', 0.52);
fill.position.set(-2.4, 1.4, -1.2);
const rim = new THREE.DirectionalLight('#d8e6f8', 0.45);
rim.position.set(0.2, 1.8, -2.8);
scene.add(hemi, key, fill, rim);

// Crisp y = 0 reference floor with subtle checkerboard + red z-axis & center lines
const floorGeo = new THREE.PlaneGeometry(6, 6);
floorGeo.rotateX(-Math.PI / 2);
const checkerCanvas = document.createElement('canvas');
checkerCanvas.width = 512;
checkerCanvas.height = 512;
const ctx = checkerCanvas.getContext('2d')!;
for (let y = 0; y < 8; y++) {
  for (let x = 0; x < 8; x++) {
    ctx.fillStyle = (x + y) % 2 === 0 ? '#2b323d' : '#232933';
    ctx.fillRect(x * 64, y * 64, 64, 64);
  }
}
const checkerTex = new THREE.CanvasTexture(checkerCanvas);
checkerTex.wrapS = THREE.RepeatWrapping;
checkerTex.wrapT = THREE.RepeatWrapping;
checkerTex.repeat.set(6, 6);
checkerTex.colorSpace = THREE.SRGBColorSpace;
const floorMat = new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.96, metalness: 0.0 });
const floorMesh = new THREE.Mesh(floorGeo, floorMat);
floorMesh.position.y = 0;
scene.add(floorMesh);

const grid = new THREE.GridHelper(3.2, 32, '#5a6b82', '#394352');
grid.position.y = 0.0004;
scene.add(grid);

let currentRig: CanonicalRig | null = null;
let currentCleanup: (() => void) | null = null;
let clayMat: THREE.MeshStandardMaterial | null = null;
let wireMat: THREE.MeshBasicMaterial | null = null;
let lastMetrics = {
  drawnTriangles: 0,
  totalMeshTriangles: 0,
  bodyDrawnTriangles: 0,
  bodyMeshes: 0,
  totalMeshes: 0,
  drawCalls: 0,
  minY: 0,
  leftFootMinY: 0,
  leftFootZ: 0,
  leftFootRxDeg: 0,
};

function makeProject() {
  const base = state.preset === 'duchess'
    ? createMidnightDuchessProject()
    : CharacterProjectV1Schema.parse({
        ...createRegularHumanPreset(),
        id: 'regular_human_preview',
        name: 'Regular Human',
        buildMode: 'procedural',
      });
  const proj = structuredClone(base);
  proj.proceduralBody.guideRecipe!.footMode = state.footMode;
  if (!state.outlineOn) {
    proj.material.outlineWidth = 0;
  }
  if (state.shade === 'clay') {
    proj.material.outlineWidth = 0;
  }
  return proj;
}

function getDrawnTriangleCount(mesh: THREE.Mesh): number {
  const geo = mesh.geometry as THREE.BufferGeometry;
  const maxVerts = geo.index ? geo.index.count : (geo.getAttribute('position')?.count ?? 0);
  const drStart = geo.drawRange?.start ?? 0;
  const drCount = geo.drawRange?.count ?? Infinity;
  const effective = Math.max(0, Math.min(maxVerts - drStart, drCount));
  return Math.floor(effective / 3);
}

function applyPose(rig: CanonicalRig) {
  resetRigToRest(rig);
  const walkCfg = ProceduralMotionSchema.parse({ activeState: 'walk' });
  const speed = walkCfg.walk.speed;
  switch (state.pose) {
    case 'rest':
      break;
    case 'heel_strike':
      evaluateProceduralMotion(rig, walkCfg, (3 * Math.PI * 0.5) / (speed * 4.2));
      break;
    case 'passing':
      evaluateProceduralMotion(rig, walkCfg, (2 * Math.PI) / (speed * 4.2));
      break;
    case 'toe_off':
      evaluateProceduralMotion(rig, walkCfg, (Math.PI * 0.5) / (speed * 4.2));
      break;
    case 'ankle_dorsi':
      rig.bones['foot.L'].rotation.x -= (20 * Math.PI) / 180;
      rig.bones['foot.R'].rotation.x -= (20 * Math.PI) / 180;
      break;
    case 'ankle_plantar':
      rig.bones['foot.L'].rotation.x += (25 * Math.PI) / 180;
      rig.bones['foot.R'].rotation.x += (25 * Math.PI) / 180;
      break;
  }
  rig.rootGroup.updateMatrixWorld(true);
  rig.skeleton.update();
}

function measureMinY(rig: CanonicalRig): { overall: number; leftFoot: number; leftFootZ: number } {
  const v = new THREE.Vector3();
  const acc = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const mat = new THREE.Matrix4();
  let overall = Infinity;
  let leftFoot = Infinity;

  rig.skinnedRoot.traverse((obj) => {
    if (!(obj instanceof THREE.SkinnedMesh)) return;
    if (!obj.visible || obj.userData.isOutline) return;
    const rid = String(obj.userData.regionId ?? '');
    if (!rid.startsWith('foot.') && !rid.startsWith('lowerLeg.') && !rid.startsWith('upperLeg.')) return;
    const pos = obj.geometry.getAttribute('position') as THREE.BufferAttribute;
    const idx = obj.geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
    const wt = obj.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
    if (!pos || !idx || !wt) return;
    for (let i = 0; i < pos.count; i++) {
      v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
      acc.set(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = wt.getComponent(i, k);
        if (w <= 0) continue;
        const bIdx = idx.getComponent(i, k);
        mat.fromArray(rig.skeleton.boneMatrices, bIdx * 16);
        tmp.copy(v).applyMatrix4(mat);
        acc.addScaledVector(tmp, w);
      }
      if (acc.y < overall) overall = acc.y;
      if ((rid === 'foot.L' || rid === 'lowerLeg.L' || rid === 'upperLeg.L') && acc.y < leftFoot) {
        leftFoot = acc.y;
      }
    }
  });
  const ankleWorld = new THREE.Vector3();
  rig.bones['foot.L'].getWorldPosition(ankleWorld);
  return {
    overall: Number.isFinite(overall) ? overall : 0,
    leftFoot: Number.isFinite(leftFoot) ? leftFoot : 0,
    leftFootZ: ankleWorld.z,
  };
}

function applyCameraView() {
  const isGameplay = state.view === 'gameplay';
  const isWalkPose = state.pose === 'heel_strike' || state.pose === 'passing' || state.pose === 'toe_off';
  const focusY = state.pose === 'rest' ? 0.11 : 0.24;
  switch (state.view) {
    case 'side':
      if (isWalkPose) {
        camera.fov = 30;
        camera.position.set(1.85, 0.34, 0.0);
        controls.target.set(0.0, 0.26, 0.0);
      } else {
        camera.fov = 26;
        camera.position.set(0.88, 0.16, 0.08);
        controls.target.set(0.08, focusY, 0.04);
      }
      break;
    case 'rear':
      camera.fov = 28;
      camera.position.set(0.0, 0.22, -0.92);
      controls.target.set(0.0, focusY, 0.0);
      break;
    case 'front':
      camera.fov = 28;
      camera.position.set(0.0, 0.22, 0.96);
      controls.target.set(0.0, focusY, 0.02);
      break;
    case 'three_quarter':
      camera.fov = 28;
      camera.position.set(0.68, 0.28, 0.72);
      controls.target.set(0.02, focusY, 0.04);
      break;
    case 'gameplay':
      // Positions full ~1.85m character at ~150px height in 640px viewport
      camera.fov = 34;
      camera.position.set(4.5, 5.2, 6.2);
      controls.target.set(0.0, 0.85, 0.0);
      break;
  }
  camera.updateProjectionMatrix();
  controls.update();
  void isGameplay;
}

function rebuild() {
  if (currentCleanup) {
    currentCleanup();
    currentCleanup = null;
  }
  if (currentRig) {
    scene.remove(currentRig.rootGroup);
    currentRig = null;
  }
  clayMat?.dispose();
  clayMat = null;
  wireMat?.dispose();
  wireMat = null;

  const project = makeProject();
  const rig = createCanonicalRig();
  const bundle = createStylizedMaterialBundle(project.material);
  const assembled = assembleProceduralCharacter(
    rig,
    project,
    bundle,
    false,
    undefined,
    {
      continuousKnees: state.knees,
      sculptedFeet: state.variant === 'sculpted',
    },
  );
  scene.add(rig.rootGroup);
  currentRig = rig;
  currentCleanup = () => {
    assembled.dispose();
    bundle.dispose();
  };

  if (state.shade === 'clay' || state.shade === 'wireframe') {
    clayMat = new THREE.MeshStandardMaterial({
      color: '#c8cfd8',
      roughness: 0.78,
      metalness: 0.0,
      polygonOffset: state.shade === 'wireframe',
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    wireMat = new THREE.MeshBasicMaterial({
      color: '#0e1726',
      wireframe: true,
      transparent: true,
      opacity: 0.78,
    });
    rig.skinnedRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.userData.isOutline || obj.name.includes('outline')) {
        obj.visible = false;
        return;
      }
      obj.material = clayMat!;
      if (state.shade === 'wireframe') {
        const wireClone = obj instanceof THREE.SkinnedMesh
          ? new THREE.SkinnedMesh(obj.geometry, wireMat!)
          : new THREE.Mesh(obj.geometry, wireMat!);
        wireClone.name = `${obj.name}_wire`;
        wireClone.userData.isWireOverlay = true;
        if (wireClone instanceof THREE.SkinnedMesh) {
          wireClone.bind(rig.skeleton, rig.skinnedRoot.matrixWorld);
        }
        wireClone.frustumCulled = false;
        obj.parent?.add(wireClone);
      }
    });
  } else if (!state.outlineOn) {
    rig.skinnedRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh && (obj.userData.isOutline || obj.name.includes('outline'))) {
        obj.visible = false;
      }
    });
  }

  applyPose(rig);
  applyCameraView();

  // Compute exact drawn triangle counts using drawRange
  let drawnTriangles = 0;
  let totalMeshTriangles = 0;
  let bodyDrawnTriangles = 0;
  let bodyMeshes = 0;
  let totalMeshes = 0;

  rig.rootGroup.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
    if (obj.userData.isWireOverlay) return;
    const tris = getDrawnTriangleCount(obj);
    drawnTriangles += tris;
    totalMeshes += 1;
    const geo = obj.geometry as THREE.BufferGeometry;
    const maxV = geo.index ? geo.index.count : (geo.getAttribute('position')?.count ?? 0);
    totalMeshTriangles += Math.floor(maxV / 3);
    if (obj.userData.regionId && !obj.userData.isOutline && !obj.name.includes('outline')) {
      bodyDrawnTriangles += tris;
      bodyMeshes += 1;
    }
  });

  renderer.render(scene, camera);
  const drawCalls = renderer.info.render.calls;
  const contact = measureMinY(rig);
  const footRxDeg = (rig.bones['foot.L'].rotation.x * 180) / Math.PI;

  lastMetrics = {
    drawnTriangles,
    totalMeshTriangles,
    bodyDrawnTriangles,
    bodyMeshes,
    totalMeshes,
    drawCalls,
    minY: contact.overall,
    leftFootMinY: contact.leftFoot,
    leftFootZ: contact.leftFootZ,
    leftFootRxDeg: footRxDeg,
  };

  badge.textContent = [
    `${state.preset} | ${state.variant} | footMode=${state.footMode} | knees=${state.knees}`,
    `pose=${state.pose} | view=${state.view} | shade=${state.shade} | outlines=${state.outlineOn ? 'on' : 'off'}`,
    `body: ${bodyDrawnTriangles} tris (${bodyMeshes} meshes) | total drawn: ${drawnTriangles} tris | calls: ${drawCalls}`,
    `minY=${contact.overall.toFixed(4)}m | foot.L minY=${contact.leftFoot.toFixed(4)}m | ankle.z=${contact.leftFootZ.toFixed(4)}m | foot.L.rx=${footRxDeg.toFixed(1)}°`,
  ].join('\n');
  badge.style.whiteSpace = 'pre';
  syncControlsFromState();
}

function renderLoop() {
  renderer.render(scene, camera);
  requestAnimationFrame(renderLoop);
}

selPreset.addEventListener('change', () => { state.preset = selPreset.value as PresetMode; rebuild(); });
selVariant.addEventListener('change', () => { state.variant = selVariant.value as VariantMode; rebuild(); });
selFoot.addEventListener('change', () => { state.footMode = selFoot.value as FootMode; rebuild(); });
selKnees.addEventListener('change', () => { state.knees = selKnees.value as KneeContinuityMode; rebuild(); });
selPose.addEventListener('change', () => { state.pose = selPose.value as PoseMode; rebuild(); });
selView.addEventListener('change', () => { state.view = selView.value as ViewMode; applyCameraView(); renderer.render(scene, camera); badge.textContent = badge.textContent; rebuild(); });
selShade.addEventListener('change', () => { state.shade = selShade.value as ShadeMode; rebuild(); });
chkOutline.addEventListener('change', () => { state.outlineOn = chkOutline.checked; rebuild(); });

window.addEventListener('resize', () => {
  const w = viewport.clientWidth || window.innerWidth;
  const h = viewport.clientHeight || window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  renderer.render(scene, camera);
});

(window as unknown as Record<string, unknown>).__footPreview = {
  setState(patch: Partial<PreviewState>) {
    Object.assign(state, patch);
    rebuild();
    return { ...state, metrics: { ...lastMetrics } };
  },
  getState() {
    return { ...state };
  },
  getMetrics() {
    return { ...lastMetrics };
  },
  setCamera(pos: [number, number, number], target: [number, number, number], fov?: number) {
    if (fov) camera.fov = fov;
    camera.position.set(pos[0], pos[1], pos[2]);
    controls.target.set(target[0], target[1], target[2]);
    camera.updateProjectionMatrix();
    controls.update();
    renderer.render(scene, camera);
  },
};

rebuild();
renderLoop();
