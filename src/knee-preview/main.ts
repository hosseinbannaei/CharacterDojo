/// <reference types="vite/client" />
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { KneeContinuityMode } from '../engine/body/compiler';
import { evaluateProceduralMotion, resetRigToRest } from '../engine/motion/proceduralMotion';
import { CharacterProjectV1Schema, type ProceduralMotionConfig } from '../engine/schema/characterSchema';
import { assembleProceduralCharacter } from '../engine/procedural/assemble';
import { bindProceduralBody, compileProceduralBody } from '../engine/procedural/body';
import { createMidnightDuchessProject } from '../engine/procedural/midnightDuchessProject';
import { createRegularHumanPreset } from '../engine/body/starters';
import { createCanonicalRig } from '../engine/rig/canonicalRig';
import {
  applyStylizedMaterialToObject,
  createBackdropTexture,
  createStylizedMaterialBundle,
} from '../engine/shaders/noirToonMaterial';

type PresetMode = 'duchess' | 'regular';
type PoseMode = 'bend_0' | 'bend_45' | 'bend_90' | 'bend_120' | 'walk_contact' | 'walk_passing';
type ViewMode = 'front' | 'side' | 'three_quarter' | 'gameplay';
type ShadeMode = 'noir' | 'clay' | 'wireframe';

const params = new URLSearchParams(window.location.search);
let preset: PresetMode = params.get('preset') === 'regular' ? 'regular' : 'duchess';
let knees: KneeContinuityMode = (['none', 'left', 'right', 'both'].includes(params.get('knees') ?? '')
  ? params.get('knees')
  : 'left') as KneeContinuityMode;
let pose: PoseMode = (['bend_0', 'bend_45', 'bend_90', 'bend_120', 'walk_contact', 'walk_passing'].includes(params.get('pose') ?? '')
  ? params.get('pose')
  : 'bend_0') as PoseMode;
let view: ViewMode = (['front', 'side', 'three_quarter', 'gameplay'].includes(params.get('view') ?? '')
  ? params.get('view')
  : 'front') as ViewMode;
let shade: ShadeMode = (['noir', 'clay', 'wireframe'].includes(params.get('shade') ?? '')
  ? params.get('shade')
  : 'noir') as ShadeMode;
let outlineOn = params.get('outline') !== 'off';

const root = document.querySelector<HTMLDivElement>('#knee-preview-root')!;
root.innerHTML = `
  <div class="shell">
    <div class="toolbar">
      <label>Preset
        <select id="sel-preset">
          <option value="duchess">Midnight Duchess (Elegant)</option>
          <option value="regular">Regular Human</option>
        </select>
      </label>
      <label>Knees
        <select id="sel-knees">
          <option value="none">None (Baseline)</option>
          <option value="left">Left Only (Right=Control)</option>
          <option value="both">Both</option>
        </select>
      </label>
      <label>Pose
        <select id="sel-pose">
          <option value="bend_0">0° Rest</option>
          <option value="bend_45">45° Flex</option>
          <option value="bend_90">90° Flex</option>
          <option value="bend_120">120° Flex</option>
          <option value="walk_contact">Walk Contact</option>
          <option value="walk_passing">Walk Passing</option>
        </select>
      </label>
      <label>View
        <select id="sel-view">
          <option value="front">Front Knee</option>
          <option value="side">Side Knee (L)</option>
          <option value="three_quarter">3/4 Knee</option>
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
const selKnees = root.querySelector<HTMLSelectElement>('#sel-knees')!;
const selPose = root.querySelector<HTMLSelectElement>('#sel-pose')!;
const selView = root.querySelector<HTMLSelectElement>('#sel-view')!;
const selShade = root.querySelector<HTMLSelectElement>('#sel-shade')!;
const chkOutline = root.querySelector<HTMLInputElement>('#chk-outline')!;

selPreset.value = preset;
selKnees.value = knees;
selPose.value = pose;
selView.value = view;
selShade.value = shade;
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
  if (!outlineOn) {
    project.material = { ...project.material, outlineWidth: 0 };
  }

  const rig = createCanonicalRig();
  const bundle = createStylizedMaterialBundle(project.material);
  const assembled = assembleProceduralCharacter(rig, project, bundle, false);

  if (knees !== 'none') {
    const expParts = compileProceduralBody(project.proceduralBody, project.proportions, {
      continuousKnees: knees,
    });
    const sides: ('L' | 'R')[] = knees === 'both' ? ['L', 'R'] : knees === 'left' ? ['L'] : ['R'];
    for (const side of sides) {
      // Remove baseline upperLeg.<side> and lowerLeg.<side> base meshes
      const toRemove = rig.skinnedRoot.children.filter(
        (c) =>
          (c.userData.regionId === `upperLeg.${side}` || c.userData.regionId === `lowerLeg.${side}`) &&
          c.userData.layerId === 'base',
      );
      for (const obj of toRemove) {
        rig.skinnedRoot.remove(obj);
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      }
      const joinedPart = expParts.find((p) => p.regionId === `upperLeg.${side}` && p.layerId === 'base');
      if (joinedPart) {
        const mesh = bindProceduralBody(joinedPart, rig);
        mesh.userData.regionId = joinedPart.regionId;
        mesh.userData.layerId = joinedPart.layerId;
        mesh.userData.pieceId = joinedPart.pieceId;
        mesh.userData.materialRole = joinedPart.materialRole;
        rig.skinnedRoot.add(mesh);
        applyStylizedMaterialToObject(mesh, joinedPart.slot, bundle, project.material, false);
      }
      // Dispose unused compiled parts
      for (const p of expParts) {
        if (p !== joinedPart) p.geometry.dispose();
      }
    }
  }

  // Apply shading mode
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
    currentRig.bones['lowerLeg.L'].rotation.x = Math.PI * 0.25;
    currentRig.bones['lowerLeg.R'].rotation.x = Math.PI * 0.25;
  } else if (pose === 'bend_90') {
    currentRig.bones['lowerLeg.L'].rotation.x = Math.PI * 0.5;
    currentRig.bones['lowerLeg.R'].rotation.x = Math.PI * 0.5;
  } else if (pose === 'bend_120') {
    currentRig.bones['lowerLeg.L'].rotation.x = (120 * Math.PI) / 180;
    currentRig.bones['lowerLeg.R'].rotation.x = (120 * Math.PI) / 180;
  } else if (pose === 'walk_contact') {
    evaluateProceduralMotion(currentRig, { ...motionCfg, activeState: 'walk' }, 0.25);
  } else if (pose === 'walk_passing') {
    evaluateProceduralMotion(currentRig, { ...motionCfg, activeState: 'walk' }, 0.78);
  }
  currentRig.rootGroup.updateMatrixWorld(true);
  currentRig.skeleton.update();
  badgeEl.textContent = `${preset === 'duchess' ? 'Midnight Duchess' : 'Regular Human'} · knees=${knees} · ${pose} · ${view} · ${shade} · outline=${outlineOn ? 'on' : 'off'}`;
}

function applyCamera() {
  const kneeY = preset === 'duchess' ? 0.50 : 0.46;
  if (view === 'front') {
    camera.position.set(0, kneeY + 0.04, 1.05);
    controls.target.set(0, kneeY, 0);
  } else if (view === 'side') {
    camera.position.set(1.05, kneeY + 0.02, 0.04);
    controls.target.set(0.08, kneeY - 0.02, 0);
  } else if (view === 'three_quarter') {
    camera.position.set(0.72, kneeY + 0.08, 0.85);
    controls.target.set(0, kneeY, 0);
  } else {
    camera.position.set(1.5, 1.45, 2.2);
    controls.target.set(0, 0.92, 0);
  }
  controls.update();
}

function updateStats() {
  let tris = 0;
  currentRoot?.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !obj.userData.isOutline && obj.visible) {
      const idx = obj.geometry.index;
      tris += idx ? idx.count / 3 : obj.geometry.getAttribute('position').count / 3;
    }
  });
  statEl.textContent = `Visible Tris: ${Math.round(tris)}`;
}

function resize() {
  const w = viewportEl.clientWidth || 800;
  const h = viewportEl.clientHeight || 600;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

window.addEventListener('resize', resize);
selPreset.addEventListener('change', () => { preset = selPreset.value as PresetMode; buildCharacter(); });
selKnees.addEventListener('change', () => { knees = selKnees.value as KneeContinuityMode; buildCharacter(); });
selPose.addEventListener('change', () => { pose = selPose.value as PoseMode; applyPose(); renderer.render(scene, camera); });
selView.addEventListener('change', () => { view = selView.value as ViewMode; applyCamera(); renderer.render(scene, camera); });
selShade.addEventListener('change', () => { shade = selShade.value as ShadeMode; buildCharacter(); });
chkOutline.addEventListener('change', () => { outlineOn = chkOutline.checked; buildCharacter(); });

resize();
buildCharacter();

function tick() {
  requestAnimationFrame(tick);
  renderer.render(scene, camera);
}
tick();
