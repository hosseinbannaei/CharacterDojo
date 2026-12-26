/// <reference types="vite/client" />
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createPreviewGroom, type PreviewStyle } from './groom';
import { createBob, type HairForm } from './bob';
import { createHairRuntime } from '../engine/hair/runtime';
import { createDollHairRecipe, createMidnightDuchessHairRecipe, createMidnightDuchessLayeredBobRecipe, createRegularHumanHairRecipe } from '../engine/hair/recipe';
import { scalpRoot } from '../engine/hair/scalp';
import { mountHairEditor, createGuideOverlay } from './editor';
import { createHairPreviewHead } from '../engine/hair/head';
import { buildNormalizedHeadMesh } from '../engine/head/headMesh';
import { neutralHumanHeadRecipe } from '../engine/head/headRecipe';
import {
  createHeadStudyShader,
  VIEWPORT_LIGHTING_PRESETS,
  type HairShadingOptions,
  type ViewportLightingMode,
} from '../engine/shaders/noirToonMaterial';
import './style.css';

type Preset = PreviewStyle | 'custom' | 'doll' | 'regular' | 'duchess' | 'duchess-layered';
type Quality = 'low' | 'high';
type ShadingMode = 'baseline' | 'roots' | 'highlight' | 'combined';
type HairColorMode = 'default' | 'platinum' | 'dark';
type CaptureView = 'front' | 'threequarter' | 'threequarter_left' | 'side' | 'rear' | 'turn30' | 'top' | 'gameplay150';

const SHADING_OPTIONS: Record<ShadingMode, HairShadingOptions> = {
  baseline: { rootDarkening: 0, anisotropicHighlight: 0 },
  roots: { rootDarkening: 1, anisotropicHighlight: 0 },
  highlight: { rootDarkening: 0, anisotropicHighlight: 1 },
  combined: { rootDarkening: 1, anisotropicHighlight: 1 },
};

const HAIR_COLOR_HEX: Record<Exclude<HairColorMode, 'default'>, string> = {
  platinum: '#d8dce8',
  dark: '#22202a',
};

const VIEW_POSES: Record<CaptureView, { pos: [number, number, number]; target: [number, number, number]; yaw: number }> = {
  front: { pos: [0, -0.15, 4.8], target: [0, -0.20, 0], yaw: 0 },
  threequarter: { pos: [3.1, 0.15, 3.7], target: [0, -0.20, 0], yaw: 0 },
  threequarter_left: { pos: [-3.1, 0.15, 3.7], target: [0, -0.20, 0], yaw: 0 },
  side: { pos: [4.8, -0.15, 0], target: [0, -0.20, 0], yaw: 0 },
  rear: { pos: [0, -0.10, -4.8], target: [0, -0.20, 0], yaw: 0 },
  turn30: { pos: [0, -0.15, 4.8], target: [0, -0.20, 0], yaw: Math.PI / 6 },
  top: { pos: [0, 4.5, 0.85], target: [0, 0.10, 0], yaw: 0 },
  gameplay150: { pos: [3.6, 1.8, 13.8], target: [0, -0.20, 0], yaw: 0 },
};

const params = new URLSearchParams(window.location.search);
const paramPreset = params.get('preset') as Preset | null;
const paramQuality = params.get('quality') as Quality | null;
const paramShading = params.get('shading') as ShadingMode | null;
const paramColor = params.get('color') as HairColorMode | null;
const paramLighting = params.get('lighting') as ViewportLightingMode | null;
const paramView = params.get('view') as CaptureView | null;
const paramYaw = params.get('yaw');
const paramMotion = params.get('motion');
const paramWireframe = params.get('wireframe');
const paramClean = params.get('clean');

const rootElement = document.querySelector<HTMLDivElement>('#hair-preview-root');
if (!rootElement) throw new Error('Hair preview root is missing');
const root: HTMLDivElement = rootElement;

root.innerHTML = `
  <main class="lab-shell">
    <header class="topbar"><a class="brand" href="/">Character Dojo</a><h1>Hair preview</h1></header>
    <section class="workspace" aria-label="Hair grooming preview">
      <div class="stage-wrap">
        <div class="stage-caption"><span class="stage-note">Head study</span></div>
        <div class="viewport" aria-label="Interactive 3D hair preview">
          <div class="stage-grid" aria-hidden="true"></div>
          <div class="viewport-hint">Drag to orbit · Scroll to zoom</div>
          <div class="renderer-host"></div>
          <div class="loading"><span></span> Preparing scene</div>
        </div>
        <footer class="stage-footer"><span>Orbit view</span><span>Drag to rotate · Scroll to zoom</span></footer>
      </div>
      <aside class="side-panel" aria-label="Preview controls">
        <div class="panel-heading"><div><h2>Groom</h2></div></div>
        <p class="intro">Procedural hair on a study head.</p>
        <div class="rule"></div>
        <fieldset class="control-group"><legend>Silhouette</legend><div class="segmented" role="group" aria-label="Hair silhouette">
          <button type="button" data-preset="regular" class="selected" aria-pressed="true">Regular</button><button type="button" data-preset="duchess" aria-pressed="false">Duchess</button><button type="button" data-preset="duchess-layered" aria-pressed="false">Duchess 11A</button><button type="button" data-preset="bob" aria-pressed="false">Bob</button><button type="button" data-preset="doll" aria-pressed="false">Doll</button><button type="button" data-preset="harlequin" aria-pressed="false">Harlequin</button><button type="button" data-preset="cascade" aria-pressed="false">Cascade</button><button type="button" data-preset="custom" aria-pressed="false">Custom</button>
        </div></fieldset>
        <button type="button" class="reset-button" data-edit-regular>Edit Regular Hair</button>
        <button type="button" class="reset-button" data-edit-doll hidden>Edit Doll Hair</button>
        <fieldset class="control-group study-only"><legend>Form</legend><div class="segmented" role="group" aria-label="Hair form">
          <button type="button" data-form="angular" class="selected" aria-pressed="true">Angular</button><button type="button" data-form="soft" aria-pressed="false">Soft</button>
        </div></fieldset>
        <fieldset class="control-group"><legend>View</legend><div class="segmented view-shortcuts">
          <button type="button" data-view="front">Front</button><button type="button" data-view="side">Profile</button><button type="button" data-view="rear">Rear</button><button type="button" data-view="top">Top</button>
        </div></fieldset>
        <fieldset class="control-group"><legend>Detail</legend><div class="segmented" role="group" aria-label="Groom detail">
          <button type="button" data-quality="low" aria-pressed="false">Low</button><button type="button" data-quality="high" class="selected" aria-pressed="true">High</button>
        </div></fieldset>
        <fieldset class="control-group"><legend>Shading</legend><div class="segmented" role="group" aria-label="Hair shading">
          <button type="button" data-shading="baseline" class="selected" aria-pressed="true">Base</button><button type="button" data-shading="roots" aria-pressed="false">Roots</button><button type="button" data-shading="highlight" aria-pressed="false">Spec</button><button type="button" data-shading="combined" aria-pressed="false">Both</button>
        </div></fieldset>
        <fieldset class="control-group"><legend>Hair Color</legend><div class="segmented" role="group" aria-label="Hair color override">
          <button type="button" data-color="default" class="selected" aria-pressed="true">Preset</button><button type="button" data-color="platinum" aria-pressed="false">Platinum</button><button type="button" data-color="dark" aria-pressed="false">Dark</button>
        </div></fieldset>
        <fieldset class="control-group"><legend>Lighting</legend><div class="segmented" role="group" aria-label="Lighting preset">
          <button type="button" data-lighting="dusk_arena" class="selected" aria-pressed="true">Dusk</button><button type="button" data-lighting="sunlit_field" aria-pressed="false">Day</button><button type="button" data-lighting="neutral_clay" aria-pressed="false">Clay</button>
        </div></fieldset>
        <label class="control-group study-only">Hairline height
          <input type="range" data-hairline aria-label="Hairline height" min="0.2" max="0.65" step="0.01" value="0.42">
        </label>
        <section class="hair-editor" hidden></section>
        <div class="control-row"><div><span class="control-title">Hair lag</span></div><button class="switch" type="button" role="switch" aria-checked="true" aria-label="Toggle hair motion"><span></span></button></div>
        <div class="control-row"><div><span class="control-title">Wireframe</span></div><button class="switch" data-wireframe type="button" role="switch" aria-checked="false" aria-label="Toggle wireframe overlay"><span></span></button></div>
        <button class="turn-button reset-button" type="button">Test head turn</button>
        <button class="reset-view reset-button" type="button"><span aria-hidden="true">↺</span> Reset view</button>
        <div class="stats"><div class="stats-head"><span class="eyebrow">STATS</span></div><div class="stat-line"><span>Triangles</span><strong data-triangles>—</strong></div><div class="stat-line"><span>Groom batches</span><strong data-batches>—</strong></div><div class="stat-line"><span>Geometry</span><strong data-quality-label>HIGH</strong></div></div>
      </aside>
    </section>
    <div class="mobile-reset"><button type="button">↺ Reset view</button></div>
  </main>`;

const viewport = root.querySelector<HTMLElement>('.viewport')!;
const host = root.querySelector<HTMLElement>('.renderer-host')!;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(viewport.clientWidth, viewport.clientHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
host.append(renderer.domElement);
renderer.domElement.setAttribute('role', 'img');
renderer.domElement.setAttribute('aria-label', 'Rotatable three dimensional head with procedural hair');

const scene = new THREE.Scene();
scene.background = new THREE.Color('#e9e7e2');
const camera = new THREE.PerspectiveCamera(34, viewport.clientWidth / viewport.clientHeight, 0.1, 80);
const initialPosition = new THREE.Vector3(1.3, .6, 6.9);
const orbitTarget = new THREE.Vector3(0, -0.65, 0);
camera.position.copy(initialPosition);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(orbitTarget);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 3.1;
controls.maxDistance = 20;
controls.maxPolarAngle = Math.PI * 0.86;
controls.update();

scene.add(new THREE.HemisphereLight('#fffdf8', '#89847d', 1.65));
const key = new THREE.DirectionalLight('#fff8ec', 2.6);
key.position.set(-3.5, 5, 5);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.camera.left = -4; key.shadow.camera.right = 4; key.shadow.camera.top = 4; key.shadow.camera.bottom = -4;
key.shadow.bias = -0.0003; key.shadow.normalBias = 0.025;
scene.add(key);
const fill = new THREE.DirectionalLight('#d7e2ed', 0.9);
fill.position.set(4, 2, -3); scene.add(fill);
const rim = new THREE.DirectionalLight('#fff1d7', 1.5);
rim.position.set(1, 4, -4); scene.add(rim);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ color: '#35302a', opacity: 0.16 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -1.72;
ground.receiveShadow = true;
scene.add(ground);
function createRegularPreviewHead() {
  const group = new THREE.Group();
  const material = createHeadStudyShader();
  const built = buildNormalizedHeadMesh(neutralHumanHeadRecipe());
  group.add(new THREE.Mesh(built.geometry, material));
  const neck = new THREE.CylinderGeometry(.32, .43, .73, 8);
  const neckMesh = new THREE.Mesh(neck, material);
  neckMesh.position.set(0, -1.32, -.13);
  group.add(neckMesh);
  return {
    group,
    material,
    dispose() {
      group.removeFromParent();
      group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      material.dispose();
    },
  };
}

const studyHead = createHairPreviewHead();
const regularHead = createRegularPreviewHead();
const rig = new THREE.Group(); scene.add(rig);
rig.add(studyHead.group);
rig.add(regularHead.group);
studyHead.group.visible = false;

let preset: Preset = paramPreset && ['regular', 'duchess', 'duchess-layered', 'bob', 'doll', 'harlequin', 'cascade', 'custom'].includes(paramPreset) ? paramPreset : 'regular';
let form: HairForm = 'angular';
let quality: Quality = paramQuality === 'low' || paramQuality === 'high' ? paramQuality : 'high';
let shadingMode: ShadingMode = paramShading && ['baseline', 'roots', 'highlight', 'combined'].includes(paramShading) ? paramShading : 'baseline';
let hairColorMode: HairColorMode = paramColor && ['default', 'platinum', 'dark'].includes(paramColor) ? paramColor : 'default';
let lightingMode: ViewportLightingMode = paramLighting && paramLighting in VIEWPORT_LIGHTING_PRESETS ? paramLighting : 'dusk_arena';
let hairlineHeight = .42;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let motionEnabled = paramMotion !== null ? paramMotion !== '0' && paramMotion !== 'false' : !reduceMotion;
let wireframeEnabled = paramWireframe === '1' || paramWireframe === 'true';
if (paramClean === '1' || paramClean === 'true') root.classList.add('clean-mode');
let groom: ReturnType<typeof createPreviewGroom> | ReturnType<typeof createHairRuntime> | undefined;
let wireframeGroup: THREE.Group | undefined;
const wireframeMaterial = new THREE.MeshBasicMaterial({ color: '#1a1d26', wireframe: true, transparent: true, opacity: 0.55 });
let overlay: ReturnType<typeof createGuideOverlay> | undefined;
const editorHost=root.querySelector<HTMLElement>('.hair-editor')!;
const editor=mountHairEditor(editorHost,()=>setGroom());
let animationFrame = 0;
let lastTime = 0;
let turnTime = -1;
let yaw = 0;
let turnStart = 0;
let turnTarget = 0;
root.querySelector(".turn-button")!.addEventListener("click", () => { turnStart = yaw; turnTarget = yaw > .5 ? 0 : 1.05; turnTime = 0; });
const trianglesEl = root.querySelector<HTMLElement>('[data-triangles]')!;
const batchesEl = root.querySelector<HTMLElement>('[data-batches]')!;
const qualityEl = root.querySelector<HTMLElement>('[data-quality-label]')!;

const editRegularBtn = root.querySelector<HTMLButtonElement>('[data-edit-regular]')!;
editRegularBtn.addEventListener('click', () => {
  editor.loadRecipe(createRegularHumanHairRecipe());
  selectButtons('[data-preset]', 'preset', 'custom');
  setGroom('custom', quality);
});

const editDollBtn = root.querySelector<HTMLButtonElement>('[data-edit-doll]')!;
editDollBtn.addEventListener('click', () => {
  editor.loadRecipe(createDollHairRecipe());
  selectButtons('[data-preset]', 'preset', 'custom');
  setGroom('custom', quality);
});

function rebuildWireframeOverlay() {
  if (wireframeGroup) {
    wireframeGroup.removeFromParent();
    wireframeGroup = undefined;
  }
  if (!wireframeEnabled || !groom) return;
  const g = new THREE.Group();
  groom.group.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.BufferGeometry) {
      const wf = new THREE.Mesh(obj.geometry, wireframeMaterial);
      wf.position.copy(obj.position);
      wf.rotation.copy(obj.rotation);
      wf.scale.copy(obj.scale);
      wf.renderOrder = 10;
      g.add(wf);
    }
  });
  rig.add(g);
  wireframeGroup = g;
}

function applyLightingToShader(mat: THREE.ShaderMaterial, mode: ViewportLightingMode) {
  const p = VIEWPORT_LIGHTING_PRESETS[mode];
  if (mat.uniforms.uLightDir) mat.uniforms.uLightDir.value.set(...p.keyDir).normalize();
  if (mat.uniforms.uKeyColor) mat.uniforms.uKeyColor.value.set(p.keyColor);
  if (mat.uniforms.uKeyIntensity) mat.uniforms.uKeyIntensity.value = p.keyIntensity;
  if (mat.uniforms.uHemiSky) mat.uniforms.uHemiSky.value.set(p.hemiSky);
  if (mat.uniforms.uHemiGround) mat.uniforms.uHemiGround.value.set(p.hemiGround);
  if (mat.uniforms.uHemiIntensity) mat.uniforms.uHemiIntensity.value = p.hemiIntensity;
  if (mat.uniforms.uRimBoost) mat.uniforms.uRimBoost.value = p.rimBoost;
  if (mat.uniforms.uClayMode) mat.uniforms.uClayMode.value = mode === 'neutral_clay' ? 1.0 : 0.0;
}

function applyLightingMode(mode: ViewportLightingMode) {
  lightingMode = mode;
  const p = VIEWPORT_LIGHTING_PRESETS[mode];
  scene.background = new THREE.Color(mode === 'neutral_clay' ? '#c8ccd2' : p.skyHorizon);
  applyLightingToShader(regularHead.material, mode);
  if (groom) {
    groom.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        applyLightingToShader(obj.material, mode);
      }
    });
  }
  selectButtons('[data-lighting]', 'lighting', lightingMode);
}

function applyColorOverride(recipe: ReturnType<typeof createRegularHumanHairRecipe>) {
  if (hairColorMode === 'default') return recipe;
  const hex = HAIR_COLOR_HEX[hairColorMode];
  const cloned = structuredClone(recipe);
  cloned.guides.forEach((g) => { g.color = hex; });
  return cloned;
}

function setGroom(nextPreset = preset, nextQuality = quality) {
  groom?.dispose();
  if (groom) scene.remove(groom.group);
  if (wireframeGroup) { wireframeGroup.removeFromParent(); wireframeGroup = undefined; }
  overlay?.dispose(); overlay=undefined;
  editorHost.hidden=nextPreset!=='custom';
  editRegularBtn.hidden = nextPreset !== 'regular';
  editDollBtn.hidden = nextPreset !== 'doll';
  const useRegularHead = nextPreset === 'regular'
    || nextPreset === 'duchess'
    || nextPreset === 'duchess-layered'
    || (nextPreset === 'custom' && (editor.recipe.id.startsWith('regular_human_') || editor.recipe.id.startsWith('midnight_duchess_')));
  regularHead.group.visible = useRegularHead;
  studyHead.group.visible = !useRegularHead;
  root.classList.toggle('custom-mode',nextPreset==='custom');
  const runtimeOpt = { shading: SHADING_OPTIONS[shadingMode] };
  groom = nextPreset === 'custom' ? createHairRuntime(applyColorOverride(editor.recipe), nextQuality, runtimeOpt)
    : nextPreset === 'regular' ? createHairRuntime(applyColorOverride(createRegularHumanHairRecipe()), nextQuality, runtimeOpt)
    : nextPreset === 'duchess' ? createHairRuntime(applyColorOverride(createMidnightDuchessHairRecipe()), nextQuality, runtimeOpt)
    : nextPreset === 'duchess-layered' ? createHairRuntime(applyColorOverride(createMidnightDuchessLayeredBobRecipe()), nextQuality, runtimeOpt)
    : nextPreset === 'doll' ? createHairRuntime(applyColorOverride(createDollHairRecipe()), nextQuality, runtimeOpt)
    : nextPreset === 'bob' ? createBob(form, nextQuality, hairlineHeight) : createPreviewGroom(nextPreset, nextQuality, hairlineHeight, form);
  if (!motionEnabled && 'reset' in groom && typeof groom.reset === 'function') {
    groom.reset();
    groom.update(0, 0);
  }
  if(nextPreset==='custom') {
    overlay=createGuideOverlay(editor.recipe,editor.selected,editor.point);
    rig.add(overlay.group);
  }
  rig.add(groom.group);
  groom.group.traverse((obj) => { if (obj instanceof THREE.Mesh) { obj.castShadow = true; obj.receiveShadow = true; } });
  applyLightingMode(lightingMode);
  rebuildWireframeOverlay();
  trianglesEl.textContent = groom.stats.triangles.toLocaleString();
  batchesEl.textContent = groom.stats.batches.toLocaleString();
  qualityEl.textContent = nextQuality.toUpperCase();
  preset = nextPreset; quality = nextQuality;
  selectButtons('[data-preset]', 'preset', preset);
  selectButtons('[data-quality]', 'quality', quality);
  selectButtons('[data-shading]', 'shading', shadingMode);
  selectButtons('[data-color]', 'color', hairColorMode);
}

function selectButtons(selector: string, keyName: string, value: string) {
  root.querySelectorAll<HTMLButtonElement>(selector).forEach((button) => {
    const selected = button.dataset[keyName] === value;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
}
root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((button) => button.addEventListener('click', () => { const v = button.dataset.preset as Preset; selectButtons('[data-preset]', 'preset', v); setGroom(v, quality); }));
root.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((button) => button.addEventListener('click', () => { const v = button.dataset.quality as Quality; selectButtons('[data-quality]', 'quality', v); setGroom(preset, v); }));
root.querySelectorAll<HTMLButtonElement>('[data-shading]').forEach((button) => button.addEventListener('click', () => {
  shadingMode = button.dataset.shading as ShadingMode;
  setGroom(preset, quality);
}));
root.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((button) => button.addEventListener('click', () => {
  hairColorMode = button.dataset.color as HairColorMode;
  setGroom(preset, quality);
}));
root.querySelectorAll<HTMLButtonElement>('[data-lighting]').forEach((button) => button.addEventListener('click', () => {
  applyLightingMode(button.dataset.lighting as ViewportLightingMode);
}));
root.querySelectorAll<HTMLButtonElement>('[data-form]').forEach(button => button.addEventListener('click', () => {
  form=button.dataset.form as HairForm; selectButtons('[data-form]','form',form); setGroom();
}));
let activeView: 'front' | 'side' | 'rear' | 'top' | 'orbit' = 'orbit';
controls.addEventListener('start', () => { activeView = 'orbit'; });
root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(button => button.addEventListener('click', () => {
  const target=controls.target.clone(), distance=camera.position.distanceTo(target);
  const direction:Record<string,THREE.Vector3> = {
    front:new THREE.Vector3(0,0,1), side:new THREE.Vector3(1,0,0),
    rear:new THREE.Vector3(0,0,-1), top:new THREE.Vector3(0,.999,.001)
  };
  activeView = button.dataset.view as 'front' | 'side' | 'rear' | 'top';
  camera.position.copy(target).addScaledVector(direction[activeView].normalize(),distance);
  controls.update();
}));

// Direct guide point dragging in front/profile views
const raycaster = new THREE.Raycaster();
const dragPlane = new THREE.Plane();
const dragHit = new THREE.Vector3();
let draggingPoint: { index: number; baseRecipe: ReturnType<typeof createDollHairRecipe>; rootLocal: THREE.Vector3; lastVec: [number, number, number] } | null = null;

function pointerNdc(e: PointerEvent) {
  const rect = renderer.domElement.getBoundingClientRect();
  return new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (preset !== 'custom' || !overlay || !groom || !('data' in groom)) return;
  const g = editor.recipe.guides.find(x => x.id === editor.selected);
  raycaster.setFromCamera(pointerNdc(e), camera);
  const canDrag = activeView === 'front' || activeView === 'side';
  const hit = canDrag
    ? raycaster.intersectObjects(overlay.group.children, false)
      .find((candidate) => typeof candidate.object.userData.pointIndex === 'number')
    : undefined;
  if (!hit || !g) {
    const face = raycaster.intersectObject(groom.group, true)[0]?.face;
    if (!face) return;
    const binding = groom.data.bindings.find(({ start, count }) => face.a >= start && face.a < start + count);
    if (binding) {
      e.stopImmediatePropagation();
      editor.selectGuide(binding.id);
    }
    return;
  }
  const index = hit.object.userData.pointIndex as number;
  e.stopImmediatePropagation();
  editor.selectPoint(index);
  const rootPos = scalpRoot(g.root.azimuth, g.root.elevation, editor.recipe.coverage.enabled ? editor.recipe.coverage.volume : undefined);
  const rootLocal = new THREE.Vector3(...rootPos);
  const ptWorld = hit.object.getWorldPosition(new THREE.Vector3());
  const normal = activeView === 'front' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  dragPlane.setFromNormalAndCoplanarPoint(normal, ptWorld);
  draggingPoint = { index, baseRecipe: structuredClone(editor.recipe), rootLocal, lastVec: [...g.points[index]] as [number, number, number] };
  controls.enabled = false;
  renderer.domElement.setPointerCapture(e.pointerId);
}, { capture: true });

renderer.domElement.addEventListener('pointermove', (e) => {
  if (!draggingPoint) return;
  raycaster.setFromCamera(pointerNdc(e), camera);
  if (!raycaster.ray.intersectPlane(dragPlane, dragHit)) return;
  const localPt = rig.worldToLocal(dragHit.clone()).sub(draggingPoint.rootLocal);
  const prev = draggingPoint.lastVec;
  const nextVec: [number, number, number] = activeView === 'front'
    ? [localPt.x, localPt.y, prev[2]]
    : [prev[0], localPt.y, localPt.z];
  draggingPoint.lastVec = nextVec;
  editor.setPoint(draggingPoint.index, nextVec, false);
});

function endPointDrag(e: PointerEvent) {
  if (!draggingPoint) return;
  const { index, baseRecipe, lastVec } = draggingPoint;
  draggingPoint = null;
  controls.enabled = true;
  if (renderer.domElement.hasPointerCapture(e.pointerId)) renderer.domElement.releasePointerCapture(e.pointerId);
  editor.setPoint(index, lastVec, true, baseRecipe);
}
renderer.domElement.addEventListener('pointerup', endPointDrag);
renderer.domElement.addEventListener('pointercancel', endPointDrag);
root.querySelector<HTMLInputElement>('[data-hairline]')!.addEventListener('input', (event) => {
  hairlineHeight = (event.currentTarget as HTMLInputElement).valueAsNumber;
  setGroom();
});
const motionSwitch = root.querySelector<HTMLButtonElement>('.switch')!;
motionSwitch.setAttribute('aria-checked', String(motionEnabled));
motionSwitch.addEventListener('click', () => {
  motionEnabled = !motionEnabled;
  motionSwitch.setAttribute('aria-checked', String(motionEnabled));
  if (!motionEnabled && groom && 'reset' in groom) { groom.reset(); groom.update(0, 0); }
});
const wireframeSwitch = root.querySelector<HTMLButtonElement>('[data-wireframe]')!;
wireframeSwitch.setAttribute('aria-checked', String(wireframeEnabled));
wireframeSwitch.addEventListener('click', () => {
  wireframeEnabled = !wireframeEnabled;
  wireframeSwitch.setAttribute('aria-checked', String(wireframeEnabled));
  rebuildWireframeOverlay();
});

function applyCaptureView(view: CaptureView) {
  const pose = VIEW_POSES[view];
  if (!pose) return;
  turnTime = -1;
  yaw = pose.yaw;
  rig.rotation.y = yaw;
  camera.position.set(...pose.pos);
  controls.target.set(...pose.target);
  controls.update();
}

function getHairStats() {
  let vertices = 0;
  let meshes = 0;
  let hairDrawnTriangles = 0;
  if (groom) {
    groom.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.BufferGeometry) {
        meshes++;
        const posAttr = obj.geometry.getAttribute('position');
        if (posAttr) vertices += posAttr.count;
        const idx = obj.geometry.getIndex();
        const rangeCount = Number.isFinite(obj.geometry.drawRange.count)
          ? Math.min(obj.geometry.drawRange.count, idx ? idx.count : (posAttr?.count ?? 0))
          : (idx ? idx.count : (posAttr?.count ?? 0));
        hairDrawnTriangles += rangeCount / 3;
      }
    });
  }
  const strands = groom && 'data' in groom ? groom.data.bindings.length : 0;
  renderer.render(scene, camera);
  return {
    preset,
    quality,
    shadingMode,
    hairColorMode,
    lightingMode,
    motionEnabled,
    wireframeEnabled,
    yawDeg: THREE.MathUtils.radToDeg(yaw),
    triangles: groom?.stats.triangles ?? 0,
    hairDrawnTriangles,
    vertices,
    meshes,
    strands,
    sceneDrawnTriangles: renderer.info.render.triangles,
  };
}

(window as unknown as { __hairPreview?: unknown }).__hairPreview = {
  setState(opts: {
    preset?: Preset;
    quality?: Quality;
    shading?: ShadingMode;
    color?: HairColorMode;
    lighting?: ViewportLightingMode;
    view?: CaptureView;
    yawDeg?: number;
    yawVelocity?: number;
    motionDt?: number;
    motion?: boolean;
    wireframe?: boolean;
    clean?: boolean;
  }) {
    if (typeof opts.clean === 'boolean') root.classList.toggle('clean-mode', opts.clean);
    if (typeof opts.shading === 'string') shadingMode = opts.shading;
    if (typeof opts.color === 'string') hairColorMode = opts.color;
    if (typeof opts.lighting === 'string') lightingMode = opts.lighting;
    if (typeof opts.motion === 'boolean') {
      motionEnabled = opts.motion;
      motionSwitch.setAttribute('aria-checked', String(motionEnabled));
    }
    if (typeof opts.wireframe === 'boolean') {
      wireframeEnabled = opts.wireframe;
      wireframeSwitch.setAttribute('aria-checked', String(wireframeEnabled));
    }
    setGroom(opts.preset ?? preset, opts.quality ?? quality);
    if (opts.view) applyCaptureView(opts.view);
    if (typeof opts.yawDeg === 'number') {
      turnTime = -1;
      yaw = THREE.MathUtils.degToRad(opts.yawDeg);
      rig.rotation.y = yaw;
    }
    if (typeof opts.motionDt === 'number' && groom && 'update' in groom) {
      groom.update(opts.motionDt, opts.yawVelocity ?? 0);
    } else if (!motionEnabled && groom && 'reset' in groom) {
      groom.reset();
      groom.update(0, 0);
    }
    renderer.render(scene, camera);
    return getHairStats();
  },
  getStats: getHairStats,
};

root.querySelectorAll<HTMLButtonElement>('.reset-view, .mobile-reset button').forEach((button) => button.addEventListener('click', () => { camera.position.copy(initialPosition); controls.target.copy(orbitTarget); controls.update(); }));
setGroom(preset, quality);
if (paramView && paramView in VIEW_POSES) {
  applyCaptureView(paramView);
}
if (paramYaw !== null && Number.isFinite(Number(paramYaw))) {
  turnTime = -1;
  yaw = THREE.MathUtils.degToRad(Number(paramYaw));
  rig.rotation.y = yaw;
}

const resizeObserver = new ResizeObserver(() => {
  const width = viewport.clientWidth, height = viewport.clientHeight;
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.fov = THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(34/2))*Math.max(1,1.4/camera.aspect)));
  camera.updateProjectionMatrix(); renderer.setSize(width, height);
});
resizeObserver.observe(viewport);
function render(time: number) {
  animationFrame = requestAnimationFrame(render);
  const dt = lastTime ? Math.min(.04, (time-lastTime)/1000) : 0;
  const oldYaw = yaw;
  if (turnTime >= 0) {
    turnTime += dt;
    const t = Math.min(1,turnTime/.48);
    yaw = THREE.MathUtils.lerp(turnStart, turnTarget, t*t*(3-2*t));
    if (t === 1) turnTime = -1;
  }
  rig.rotation.y = yaw;
  lastTime = time;
  controls.update();
  groom?.update(dt, motionEnabled && dt ? (yaw-oldYaw)/dt : 0);
  renderer.render(scene, camera);
}
root.querySelector('.loading')?.classList.add('hidden');
animationFrame = requestAnimationFrame(render);

function dispose() {
  cancelAnimationFrame(animationFrame); resizeObserver.disconnect(); controls.dispose(); groom?.dispose(); overlay?.dispose(); studyHead.dispose(); regularHead.dispose();
  if (wireframeGroup) wireframeGroup.removeFromParent();
  wireframeMaterial.dispose();
  ground.geometry.dispose(); ground.material.dispose();
  renderer.dispose(); renderer.domElement.remove();
}
if (import.meta.hot) import.meta.hot.dispose(dispose);


