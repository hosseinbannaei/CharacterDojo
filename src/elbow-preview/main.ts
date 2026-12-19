/// <reference types="vite/client" />
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ElbowContinuityMode, KneeContinuityMode } from '../engine/body/compiler';
import { evaluateProceduralMotion, resetRigToRest } from '../engine/motion/proceduralMotion';
import { assembleProceduralCharacter } from '../engine/procedural/assemble';
import { createMidnightDuchessProject } from '../engine/procedural/midnightDuchessProject';
import { createDefaultFittedTopLayer } from '../engine/procedural/wardrobe';
import { createRegularHumanPreset } from '../engine/body/starters';
import { createCanonicalRig } from '../engine/rig/canonicalRig';
import { CharacterProjectV1Schema, type ProceduralMotionConfig } from '../engine/schema/characterSchema';
import {
  createBackdropTexture,
  createStylizedMaterialBundle,
} from '../engine/shaders/noirToonMaterial';

type PresetMode = 'duchess' | 'regular';
type SleeveMode = 'default' | 'bare' | 'long';
type PoseMode = 'bend_0' | 'bend_45' | 'bend_90' | 'bend_120' | 'idle' | 'walk' | 'melee' | 'wrist_grip';
type ViewMode = 'front' | 'side' | 'rear' | 'three_quarter' | 'gameplay';
type ShadeMode = 'noir' | 'clay' | 'wireframe';
type PropMode = 'none' | 'dagger' | 'greatsword';
type HandPoseMode = 'default' | 'open' | 'grip';

const params = new URLSearchParams(window.location.search);
let preset: PresetMode = params.get('preset') === 'regular' ? 'regular' : 'duchess';
let sleeves: SleeveMode = (['default', 'bare', 'long'].includes(params.get('sleeves') ?? '')
  ? params.get('sleeves')
  : 'default') as SleeveMode;
let elbows: ElbowContinuityMode = (['none', 'left', 'right', 'both'].includes(params.get('elbows') ?? '')
  ? params.get('elbows')
  : 'left') as ElbowContinuityMode;
let knees: KneeContinuityMode = (['none', 'left', 'right', 'both'].includes(params.get('knees') ?? '')
  ? params.get('knees')
  : 'none') as KneeContinuityMode;
let pose: PoseMode = (['bend_0', 'bend_45', 'bend_90', 'bend_120', 'idle', 'walk', 'melee', 'wrist_grip'].includes(params.get('pose') ?? '')
  ? params.get('pose')
  : 'bend_90') as PoseMode;
let view: ViewMode = (['front', 'side', 'rear', 'three_quarter', 'gameplay'].includes(params.get('view') ?? '')
  ? params.get('view')
  : 'front') as ViewMode;
let shade: ShadeMode = (['noir', 'clay', 'wireframe'].includes(params.get('shade') ?? '')
  ? params.get('shade')
  : 'noir') as ShadeMode;
let propMode: PropMode = (['none', 'dagger', 'greatsword'].includes(params.get('prop') ?? '')
  ? params.get('prop')
  : 'none') as PropMode;
let handMode: HandPoseMode = (['default', 'open', 'grip'].includes(params.get('hand') ?? '')
  ? params.get('hand')
  : 'default') as HandPoseMode;
let outlineOn = params.get('outline') !== 'off';

const root = document.querySelector<HTMLDivElement>('#elbow-preview-root')!;
root.innerHTML = `
  <div class="shell">
    <div class="toolbar">
      <label>Preset
        <select id="sel-preset">
          <option value="duchess">Midnight Duchess (Elegant)</option>
          <option value="regular">Regular Human</option>
        </select>
      </label>
      <label>Sleeves
        <select id="sel-sleeves">
          <option value="default">Preset Default</option>
          <option value="bare">Bare Arms</option>
          <option value="long">Long Sleeve (0.72)</option>
        </select>
      </label>
      <label>Elbows
        <select id="sel-elbows">
          <option value="none">None (Baseline)</option>
          <option value="left">Left Only (Right=Control)</option>
          <option value="right">Right Only (Left=Control)</option>
          <option value="both">Both</option>
        </select>
      </label>
      <label>Pose
        <select id="sel-pose">
          <option value="bend_0">0° Rest</option>
          <option value="bend_45">45° Flex</option>
          <option value="bend_90">90° Flex</option>
          <option value="bend_120">120° Flex</option>
          <option value="idle">Idle</option>
          <option value="walk">Walk</option>
          <option value="melee">Melee Attack</option>
          <option value="wrist_grip">90° + Wrist Twist</option>
        </select>
      </label>
      <label>View
        <select id="sel-view">
          <option value="front">Front Elbows</option>
          <option value="side">Side Elbow (L)</option>
          <option value="rear">Rear Elbows</option>
          <option value="three_quarter">3/4 Elbows</option>
          <option value="gameplay">Gameplay</option>
        </select>
      </label>
      <label>Shade
        <select id="sel-shade">
          <option value="noir">Noir</option>
          <option value="clay">Clay</option>
          <option value="wireframe">Wireframe</option>
        </select>
      </label>
      <label>Prop
        <select id="sel-prop">
          <option value="none">None</option>
          <option value="dagger">Shadow Dagger</option>
          <option value="greatsword">Greatsword</option>
        </select>
      </label>
      <label>Hand
        <select id="sel-hand">
          <option value="default">Default</option>
          <option value="open">Open</option>
          <option value="grip">Grip</option>
        </select>
      </label>
      <label><input type="checkbox" id="chk-outline" /> Noir Outlines</label>
      <span id="stat-tris" style="margin-left:auto;color:#94a3b8;"></span>
    </div>
    <div class="viewport">
      <div class="badge" id="badge"></div>
    </div>
  </div>
`;

const viewportEl = root.querySelector<HTMLElement>('.viewport')!;
const badgeEl = root.querySelector<HTMLElement>('#badge')!;
const statEl = root.querySelector<HTMLElement>('#stat-tris')!;

const selPreset = root.querySelector<HTMLSelectElement>('#sel-preset')!;
const selSleeves = root.querySelector<HTMLSelectElement>('#sel-sleeves')!;
const selElbows = root.querySelector<HTMLSelectElement>('#sel-elbows')!;
const selPose = root.querySelector<HTMLSelectElement>('#sel-pose')!;
const selView = root.querySelector<HTMLSelectElement>('#sel-view')!;
const selShade = root.querySelector<HTMLSelectElement>('#sel-shade')!;
const selProp = root.querySelector<HTMLSelectElement>('#sel-prop')!;
const selHand = root.querySelector<HTMLSelectElement>('#sel-hand')!;
const chkOutline = root.querySelector<HTMLInputElement>('#chk-outline')!;

selPreset.value = preset;
selSleeves.value = sleeves;
selElbows.value = elbows;
selPose.value = pose;
selView.value = view;
selShade.value = shade;
selProp.value = propMode;
selHand.value = handMode;
chkOutline.checked = outlineOn;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewportEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = createBackdropTexture('neutral_clay');
const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 50);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false;

const grid = new THREE.GridHelper(4, 16, 0x334155, 0x1f2733);
scene.add(grid);

let currentRoot: THREE.Group | null = null;
let currentCleanup: (() => void) | null = null;
let currentRig: ReturnType<typeof createCanonicalRig> | null = null;
let currentMotionCfg: ProceduralMotionConfig | null = null;

function countDrawnTriangles(geometry: THREE.BufferGeometry): number {
  const totalIndices = geometry.index
    ? geometry.index.count
    : (geometry.getAttribute('position')?.count ?? 0);
  const start = Math.max(0, geometry.drawRange.start);
  const rawCount = geometry.drawRange.count === Infinity ? totalIndices : geometry.drawRange.count;
  const clamped = Math.max(0, Math.min(totalIndices - start, rawCount));
  return Math.floor(clamped / 3);
}

function buildCharacter() {
  if (currentCleanup) currentCleanup();
  if (currentRoot) scene.remove(currentRoot);

  const project = preset === 'duchess'
    ? createMidnightDuchessProject()
    : CharacterProjectV1Schema.parse({
        ...createRegularHumanPreset(),
        id: 'regular_human_harness',
        name: 'Regular Human',
        buildMode: 'procedural',
      });

  if (sleeves === 'bare') {
    project.proceduralBody.wardrobe = [];
  } else if (sleeves === 'long') {
    const existing = project.proceduralBody.wardrobe ?? [];
    const nonTop = existing.filter((w) => w.kind !== 'fitted_top');
    const longTop = createDefaultFittedTopLayer('harness_long_top');
    longTop.fit = {
      ...longTop.fit,
      sleeveLength: 0.72,
      clearance: 0.009,
      thickness: 0.008,
    };
    if (preset === 'duchess') {
      longTop.style = {
        primaryColor: '#222434',
        secondaryColor: '#342538',
        motif: 'solid',
        motifScale: 6,
      };
    }
    project.proceduralBody.wardrobe = [longTop, ...nonTop];
  }

  if (handMode !== 'default' && project.proceduralBody.guideRecipe) {
    project.proceduralBody.guideRecipe.handMode = handMode;
  }

  if (propMode !== 'none') {
    project.parts = { ...project.parts, weapon: `weapon/${propMode}` };
  }

  if (!outlineOn) {
    project.material = { ...project.material, outlineWidth: 0 };
  }

  const rig = createCanonicalRig();
  const bundle = createStylizedMaterialBundle(project.material);
  const assembled = assembleProceduralCharacter(rig, project, bundle, false, undefined, {
    continuousKnees: knees,
    continuousElbows: elbows,
  });

  const isClay = shade === 'clay' || shade === 'wireframe';
  const isWire = shade === 'wireframe';
  rig.rootGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.userData.isOutline) {
        obj.visible = outlineOn && !isWire;
      } else if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => {
          if (m instanceof THREE.ShaderMaterial && m.uniforms?.uClayMode) m.uniforms.uClayMode.value = isClay ? 1 : 0;
          m.wireframe = isWire;
        });
      } else if (obj.material instanceof THREE.MeshStandardMaterial || obj.material instanceof THREE.ShaderMaterial) {
        if ('uniforms' in obj.material && obj.material.uniforms?.uClayMode) {
          obj.material.uniforms.uClayMode.value = isClay ? 1 : 0;
        }
        obj.material.wireframe = isWire;
      }
    }
  });

  currentRoot = rig.rootGroup;
  currentRig = rig;
  currentMotionCfg = project.motion ?? CharacterProjectV1Schema.parse({}).motion;
  currentCleanup = () => {
    assembled.dispose();
    bundle.dispose();
  };
  scene.add(rig.rootGroup);
  applyPose();
  applyCamera();
  updateStats();
}

function applyPose() {
  if (!currentRig || !currentMotionCfg) return;
  resetRigToRest(currentRig);
  const motionCfg = currentMotionCfg;
  if (pose === 'bend_0') {
    // rest
  } else if (pose === 'bend_45') {
    currentRig.bones['lowerArm.L'].rotation.x = -Math.PI * 0.25;
    currentRig.bones['lowerArm.R'].rotation.x = -Math.PI * 0.25;
  } else if (pose === 'bend_90') {
    currentRig.bones['lowerArm.L'].rotation.x = -Math.PI * 0.5;
    currentRig.bones['lowerArm.R'].rotation.x = -Math.PI * 0.5;
  } else if (pose === 'bend_120') {
    currentRig.bones['lowerArm.L'].rotation.x = -(120 * Math.PI) / 180;
    currentRig.bones['lowerArm.R'].rotation.x = -(120 * Math.PI) / 180;
  } else if (pose === 'idle') {
    evaluateProceduralMotion(currentRig, { ...motionCfg, activeState: 'idle' }, 0.40);
  } else if (pose === 'walk') {
    evaluateProceduralMotion(currentRig, { ...motionCfg, activeState: 'walk' }, 0.25);
  } else if (pose === 'melee') {
    evaluateProceduralMotion(currentRig, { ...motionCfg, activeState: 'melee' }, 0.34);
  } else if (pose === 'wrist_grip') {
    currentRig.bones['lowerArm.L'].rotation.x = -Math.PI * 0.5;
    currentRig.bones['lowerArm.R'].rotation.x = -Math.PI * 0.5;
    currentRig.bones['hand.L'].rotation.set(0.35, 0.45, 0.20);
    currentRig.bones['hand.R'].rotation.set(0.35, -0.45, -0.20);
  }
  currentRig.rootGroup.updateMatrixWorld(true);
  currentRig.skeleton.update();
  badgeEl.textContent = `${preset === 'duchess' ? 'Midnight Duchess' : 'Regular Human'} · sleeves=${sleeves} · elbows=${elbows} · ${pose} · ${view} · ${shade} · outline=${outlineOn ? 'on' : 'off'}${propMode !== 'none' ? ` · prop=${propMode}` : ''}`;
}

function applyCamera() {
  const elbowY = preset === 'duchess' ? 1.24 : 1.21;
  if (view === 'front') {
    camera.position.set(0, elbowY + 0.04, 1.05);
    controls.target.set(0, elbowY, 0);
  } else if (view === 'side') {
    camera.position.set(0.92, elbowY + 0.03, 0.14);
    controls.target.set(0.20, elbowY - 0.02, 0.05);
  } else if (view === 'rear') {
    camera.position.set(0, elbowY + 0.04, -1.05);
    controls.target.set(0, elbowY, 0);
  } else if (view === 'three_quarter') {
    camera.position.set(0.72, elbowY + 0.08, 0.85);
    controls.target.set(0.05, elbowY, 0);
  } else {
    camera.position.set(1.5, 1.45, 2.2);
    controls.target.set(0, 0.92, 0);
  }
  controls.update();
}

function getStats() {
  let visibleMeshes = 0;
  let totalVisibleMeshes = 0;
  let drawnTriangles = 0;
  let totalDrawnTriangles = 0;
  let armBaseMeshes = 0;
  let armBaseTriangles = 0;

  currentRoot?.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.visible) {
      const tris = countDrawnTriangles(obj.geometry);
      totalVisibleMeshes += 1;
      totalDrawnTriangles += tris;
      if (!obj.userData.isOutline) {
        visibleMeshes += 1;
        drawnTriangles += tris;
      }
      const rid = obj.userData.regionId ?? obj.parent?.userData.regionId;
      const lid = obj.userData.layerId ?? obj.parent?.userData.layerId;
      if (
        lid === 'base' &&
        (rid === 'upperArm.L' || rid === 'lowerArm.L' || rid === 'upperArm.R' || rid === 'lowerArm.R')
      ) {
        armBaseMeshes += 1;
        if (!obj.userData.isOutline) armBaseTriangles += tris;
      }
    }
  });

  return {
    visibleMeshes,
    totalVisibleMeshes,
    drawnTriangles,
    totalDrawnTriangles,
    armBaseMeshes,
    armBaseTriangles,
  };
}

function updateStats() {
  const stats = getStats();
  statEl.textContent = `Meshes: ${stats.visibleMeshes} (${stats.totalVisibleMeshes} w/outlines) · Drawn Tris: ${stats.drawnTriangles} (${stats.totalDrawnTriangles} w/outlines) · Arm Base: ${stats.armBaseTriangles} tris / ${stats.armBaseMeshes} meshes`;
}

(window as unknown as Record<string, unknown>).__ELBOW_HARNESS__ = {
  getStats,
  renderNow: () => renderer.render(scene, camera),
  setState(next: Partial<{
    preset: PresetMode;
    sleeves: SleeveMode;
    elbows: ElbowContinuityMode;
    knees: KneeContinuityMode;
    pose: PoseMode;
    view: ViewMode;
    shade: ShadeMode;
    prop: PropMode;
    hand: HandPoseMode;
    outline: boolean;
  }>) {
    let rebuild = false;
    if (next.preset && next.preset !== preset) { preset = next.preset; selPreset.value = preset; rebuild = true; }
    if (next.sleeves && next.sleeves !== sleeves) { sleeves = next.sleeves; selSleeves.value = sleeves; rebuild = true; }
    if (next.elbows && next.elbows !== elbows) { elbows = next.elbows; selElbows.value = elbows; rebuild = true; }
    if (next.knees && next.knees !== knees) { knees = next.knees; rebuild = true; }
    if (next.shade && next.shade !== shade) { shade = next.shade; selShade.value = shade; rebuild = true; }
    if (next.prop && next.prop !== propMode) { propMode = next.prop; selProp.value = propMode; rebuild = true; }
    if (next.hand && next.hand !== handMode) { handMode = next.hand; selHand.value = handMode; rebuild = true; }
    if (typeof next.outline === 'boolean' && next.outline !== outlineOn) { outlineOn = next.outline; chkOutline.checked = outlineOn; rebuild = true; }
    if (next.pose) { pose = next.pose; selPose.value = pose; }
    if (next.view) { view = next.view; selView.value = view; }
    if (rebuild) {
      buildCharacter();
    } else {
      applyPose();
      applyCamera();
      updateStats();
    }
    renderer.render(scene, camera);
    return getStats();
  },
};

function resize() {
  const w = viewportEl.clientWidth || 800;
  const h = viewportEl.clientHeight || 600;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

window.addEventListener('resize', resize);
selPreset.addEventListener('change', () => { preset = selPreset.value as PresetMode; buildCharacter(); });
selSleeves.addEventListener('change', () => { sleeves = selSleeves.value as SleeveMode; buildCharacter(); });
selElbows.addEventListener('change', () => { elbows = selElbows.value as ElbowContinuityMode; buildCharacter(); });
selPose.addEventListener('change', () => { pose = selPose.value as PoseMode; applyPose(); renderer.render(scene, camera); });
selView.addEventListener('change', () => { view = selView.value as ViewMode; applyCamera(); renderer.render(scene, camera); });
selShade.addEventListener('change', () => { shade = selShade.value as ShadeMode; buildCharacter(); });
selProp.addEventListener('change', () => { propMode = selProp.value as PropMode; buildCharacter(); });
selHand.addEventListener('change', () => { handMode = selHand.value as HandPoseMode; buildCharacter(); });
chkOutline.addEventListener('change', () => { outlineOn = chkOutline.checked; buildCharacter(); });

resize();
buildCharacter();

function tick() {
  requestAnimationFrame(tick);
  renderer.render(scene, camera);
}
tick();
