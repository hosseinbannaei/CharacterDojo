/// <reference types="vite/client" />
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { resolveBodyRegionFrames, resolveRegionPoint } from '../engine/body/frames';
import { evaluateProceduralMotion, resetRigToRest } from '../engine/motion/proceduralMotion';
import { assembleProceduralCharacter } from '../engine/procedural/assemble';
import { applyProportions, createCanonicalRig, syncRigRestProportions } from '../engine/rig/canonicalRig';
import { CharacterProjectV1Schema } from '../engine/schema/characterSchema';
import {
  createBackdropTexture,
  createStylizedMaterialBundle,
  type ViewportLightingMode,
} from '../engine/shaders/noirToonMaterial';
import { mountBodyEditor, type BodyLabEditorState } from './editor';
import './style.css';

type ViewMode = 'three_quarter' | 'front' | 'profile' | 'rear' | 'arena';
type ShadeMode = 'noir' | 'grey' | 'silhouette';
type PoseMode = 'a_pose' | 'idle' | 'elbow_90' | 'walk_contact' | 'passing' | 'raised_knee' | 'twitch';

const root = document.querySelector<HTMLDivElement>('#body-preview-root');
if (!root) throw new Error('Body preview root is missing');

root.innerHTML = `
  <main class="body-lab-shell">
    <header class="topbar">
      <div class="topbar-left">
        <a class="brand" href="/">Character Dojo</a>
        <h1>Body Lab</h1>
      </div>
      <span class="topbar-meta" data-status-bar>Shared Compiler · canonical_19_v1</span>
    </header>
    <section class="workspace" aria-label="Body authoring workspace">
      <div class="stage-wrap">
        <div class="stage-toolbar">
          <div class="pill-group" role="group" aria-label="Camera view">
            <button type="button" data-view="three_quarter" class="selected">3/4</button>
            <button type="button" data-view="front">Front</button>
            <button type="button" data-view="profile">Profile</button>
            <button type="button" data-view="rear">Rear</button>
            <button type="button" data-view="arena">Arena</button>
          </div>
          <div class="pill-group" role="group" aria-label="Shading mode">
            <button type="button" data-shade="noir" class="selected">Noir</button>
            <button type="button" data-shade="grey">Grey</button>
            <button type="button" data-shade="silhouette">Silhouette</button>
          </div>
          <div class="pill-group" role="group" aria-label="Pose strip">
            <button type="button" data-pose="a_pose" class="selected">A-Pose</button>
            <button type="button" data-pose="idle">Idle</button>
            <button type="button" data-pose="elbow_90">Elbow 90°</button>
            <button type="button" data-pose="walk_contact">Contact</button>
            <button type="button" data-pose="passing">Passing</button>
            <button type="button" data-pose="raised_knee">Knee</button>
            <button type="button" data-pose="twitch">Twitch</button>
          </div>
        </div>
        <div class="viewport" aria-label="Body authoring 3D viewport">
          <div class="renderer-host"></div>
          <div class="viewport-badge" data-view-badge>3/4 · Noir · A-Pose</div>
          <div class="viewport-hint">Drag handles in Front/Profile · Orbit in 3/4 · Scroll to zoom</div>
        </div>
        <footer class="stage-footer">
          <div class="btn-row">
            <label class="check-row"><input type="checkbox" data-toggle="bones" checked /> Bones & Section Overlay</label>
            <label class="check-row"><input type="checkbox" data-toggle="hide-near-arm" /> Hide Near Arm (.R)</label>
            <label class="check-row"><input type="checkbox" data-toggle="pause-pose" /> Pause Motion</label>
            <label class="check-row">Sole Line <input type="range" data-sole-y min="-0.08" max="0.08" step="0.005" value="0" style="width:90px;" /></label>
          </div>
          <div class="stats-grid" style="display:flex;gap:14px;">
            <span>Tris: <strong data-stat="tris">—</strong></span>
            <span>Draws: <strong data-stat="draws">—</strong></span>
            <span>Compile: <strong data-stat="ms">—</strong></span>
          </div>
        </footer>
      </div>
      <aside class="side-panel" data-editor-host aria-label="Body recipe controls"></aside>
    </section>
  </main>
`;

const viewportEl = root.querySelector<HTMLElement>('.viewport')!;
const hostEl = root.querySelector<HTMLElement>('.renderer-host')!;
const editorHost = root.querySelector<HTMLElement>('[data-editor-host]')!;
const badgeEl = root.querySelector<HTMLElement>('[data-view-badge]')!;
const trisEl = root.querySelector<HTMLElement>('[data-stat="tris"]')!;
const drawsEl = root.querySelector<HTMLElement>('[data-stat="draws"]')!;
const msEl = root.querySelector<HTMLElement>('[data-stat="ms"]')!;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(viewportEl.clientWidth, viewportEl.clientHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
hostEl.append(renderer.domElement);

const scene = new THREE.Scene();
const perspCam = new THREE.PerspectiveCamera(34, viewportEl.clientWidth / Math.max(1, viewportEl.clientHeight), 0.05, 80);
const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 80);
let activeCam: THREE.Camera = perspCam;

const controls = new OrbitControls(perspCam, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;

const hemiLight = new THREE.HemisphereLight('#c7d2fe', '#334155', 0.8);
scene.add(hemiLight);
const dirLight = new THREE.DirectionalLight('#fff1e0', 1.2);
dirLight.position.set(2.2, 4.0, 2.5);
dirLight.castShadow = true;
scene.add(dirLight);

const soleGrid = new THREE.GridHelper(2.4, 12, '#f0a64b', '#2e3845');
scene.add(soleGrid);
const soleLineGeo = new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(-1.1, 0.001, 0),
  new THREE.Vector3(1.1, 0.001, 0),
]);
const soleLine = new THREE.Line(soleLineGeo, new THREE.LineBasicMaterial({ color: '#f0a64b' }));
scene.add(soleLine);

const rig = createCanonicalRig();
scene.add(rig.rootGroup);

const sectionOverlayGroup = new THREE.Group();
scene.add(sectionOverlayGroup);

const defaultMatCfg = CharacterProjectV1Schema.parse({ buildMode: 'procedural' }).material;
const matBundle = createStylizedMaterialBundle(defaultMatCfg);

let viewMode: ViewMode = 'three_quarter';
let shadeMode: ShadeMode = 'noir';
let poseMode: PoseMode = 'a_pose';
let showOverlay = true;
let hideNearArm = false;
let pausePose = false;
let currentActor: ReturnType<typeof assembleProceduralCharacter> | null = null;
let latestState: BodyLabEditorState | null = null;

interface DragHandleMeta {
  kind: 'center' | 'pos' | 'neg';
  mesh: THREE.Mesh;
}
let activeHandles: DragHandleMeta[] = [];

const syncOrthoBounds = () => {
  const w = Math.max(1, viewportEl.clientWidth);
  const h = Math.max(1, viewportEl.clientHeight);
  const aspect = w / h;
  const halfH = 1.05;
  orthoCam.left = -halfH * aspect;
  orthoCam.right = halfH * aspect;
  orthoCam.top = halfH;
  orthoCam.bottom = -halfH;
  orthoCam.updateProjectionMatrix();
  perspCam.aspect = aspect;
  perspCam.updateProjectionMatrix();
};

const applyCameraPreset = () => {
  syncOrthoBounds();
  if (viewMode === 'front') {
    activeCam = orthoCam;
    orthoCam.position.set(0, 0.96, 4.0);
    orthoCam.lookAt(0, 0.96, 0);
    controls.enabled = false;
  } else if (viewMode === 'profile') {
    activeCam = orthoCam;
    orthoCam.position.set(-4.0, 0.96, 0);
    orthoCam.lookAt(0, 0.96, 0);
    controls.enabled = false;
  } else if (viewMode === 'rear') {
    activeCam = orthoCam;
    orthoCam.position.set(0, 0.96, -4.0);
    orthoCam.lookAt(0, 0.96, 0);
    controls.enabled = false;
  } else if (viewMode === 'arena') {
    activeCam = perspCam;
    perspCam.position.set(3.8, 4.4, 3.8);
    controls.target.set(0, 0.95, 0);
    controls.enabled = true;
    controls.update();
  } else {
    activeCam = perspCam;
    perspCam.position.set(1.25, 1.38, 2.55);
    controls.target.set(0.08, 1.02, 0);
    controls.enabled = true;
    controls.update();
  }
  badgeEl.textContent = `${viewMode.replace('_', '/')} · ${shadeMode} · ${poseMode.replace('_', ' ')}`;
};

const applyBackdropAndShader = () => {
  const prevBg = scene.background;
  if (prevBg instanceof THREE.Texture) prevBg.dispose();
  const lighting: ViewportLightingMode =
    shadeMode === 'silhouette' ? 'silhouette' : shadeMode === 'grey' ? 'sunlit_field' : 'dusk_arena';
  scene.background = createBackdropTexture(lighting);
  const baseCfg = latestState?.presetExtras?.material ?? defaultMatCfg;
  const cfg = shadeMode === 'grey'
    ? { ...baseCfg, primaryColor: '#9ca3af', secondaryColor: '#cbd5e1', accentColor: '#64748b', rimIntensity: 0.25 }
    : baseCfg;
  matBundle.update(cfg, lighting);
};

const rebuildOverlayGizmos = (state: BodyLabEditorState) => {
  while (sectionOverlayGroup.children.length > 0) {
    const child = sectionOverlayGroup.children[0];
    sectionOverlayGroup.remove(child);
    if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.LineLoop) {
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
  }
  activeHandles = [];
  if (!showOverlay) return;

  const frames = resolveBodyRegionFrames(state.envelope.proportions, 'neutral');
  const frame = frames[state.selectedRegion];
  const reg = state.envelope.guideRecipe.regions[state.selectedRegion];
  const sec = reg?.sections[state.selectedSectionIdx];
  if (!frame || !sec) return;

  const hScale = state.envelope.proportions.height;
  const nw = frame.neutralHalfWidthStart + (frame.neutralHalfWidthEnd - frame.neutralHalfWidthStart) * sec.t;
  const nd = frame.neutralHalfDepthStart + (frame.neutralHalfDepthEnd - frame.neutralHalfDepthStart) * sec.t;
  const hw = nw * sec.widthRatio;
  const hd = nd * sec.depthRatio;
  const offU = nw * sec.offsetU;
  const offV = nd * sec.offsetV;
  const rad = (sec.rollDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const ringPts = sec.polygon.map((p) => {
    const lx = p.x * hw;
    const ly = p.y * hd;
    const u = lx * cos - ly * sin + offU;
    const v = lx * sin + ly * cos + offV;
    const pt = resolveRegionPoint(frame, sec.t, u, v);
    return new THREE.Vector3(pt[0] * hScale, pt[1] * hScale, pt[2] * hScale);
  });

  const loop = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(ringPts),
    new THREE.LineBasicMaterial({ color: '#f0a64b', depthTest: false }),
  );
  loop.renderOrder = 25;
  sectionOverlayGroup.add(loop);

  const centerRaw = resolveRegionPoint(frame, sec.t, offU, offV);
  const centerPos = new THREE.Vector3(centerRaw[0] * hScale, centerRaw[1] * hScale, centerRaw[2] * hScale);
  const posHandleRaw = viewMode === 'profile'
    ? resolveRegionPoint(frame, sec.t, offU, offV + hd)
    : resolveRegionPoint(frame, sec.t, offU + hw, offV);
  const negHandleRaw = viewMode === 'profile'
    ? resolveRegionPoint(frame, sec.t, offU, offV - hd)
    : resolveRegionPoint(frame, sec.t, offU - hw, offV);

  const mkHandle = (kind: DragHandleMeta['kind'], pos: THREE.Vector3, color: number) => {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.016, 10, 8),
      new THREE.MeshBasicMaterial({ color, depthTest: false }),
    );
    m.position.copy(pos);
    m.renderOrder = 26;
    sectionOverlayGroup.add(m);
    activeHandles.push({ kind, mesh: m });
  };
  mkHandle('center', centerPos, 0x5dbdb3);
  mkHandle('pos', new THREE.Vector3(posHandleRaw[0] * hScale, posHandleRaw[1] * hScale, posHandleRaw[2] * hScale), 0xf0a64b);
  mkHandle('neg', new THREE.Vector3(negHandleRaw[0] * hScale, negHandleRaw[1] * hScale, negHandleRaw[2] * hScale), 0xf0a64b);
};

const rebuildCharacter = (state: BodyLabEditorState) => {
  latestState = state;
  applyBackdropAndShader();
  const t0 = performance.now();
  currentActor?.dispose();
  currentActor = null;
  while (rig.skinnedRoot.children.length > 0) {
    rig.skinnedRoot.remove(rig.skinnedRoot.children[0]);
  }
  const extras = state.presetExtras;
  const baseMat = extras?.material ?? defaultMatCfg;
  const project = CharacterProjectV1Schema.parse({
    buildMode: 'procedural',
    proportions: state.envelope.proportions,
    material: shadeMode === 'grey'
      ? { ...baseMat, primaryColor: '#9ca3af', secondaryColor: '#cbd5e1', accentColor: '#64748b', rimIntensity: 0.25 }
      : baseMat,
    faceMask: extras?.faceMask ?? {},
    proceduralBody: {
      topology: 'segmented',
      profile: extras?.proceduralBody.profile ?? 'neutral',
      face: state.envelope.guideRecipe.starter === 'shadow' ? 'grin' : 'eyes',
      hair: extras?.proceduralBody.hair ?? 'none',
      hairRecipe: extras?.proceduralBody.hairRecipe,
      guideRecipe: state.envelope.guideRecipe,
    },
  });
  currentActor = assembleProceduralCharacter(rig, project, matBundle, shadeMode === 'silhouette');
  const elapsedMs = performance.now() - t0;

  let tris = 0;
  let draws = 0;
  for (const child of rig.skinnedRoot.children) {
    if (child instanceof THREE.Mesh) {
      if (hideNearArm && String(child.userData.regionId ?? '').endsWith('.R')) {
        child.visible = false;
      }
      if (child.visible) {
        draws++;
        const pos = child.geometry.getAttribute('position');
        tris += child.geometry.index ? child.geometry.index.count / 3 : pos.count / 3;
      }
    }
  }
  trisEl.textContent = String(Math.round(tris));
  drawsEl.textContent = String(draws);
  msEl.textContent = `${elapsedMs.toFixed(1)}ms`;
  rebuildOverlayGizmos(state);
};

const editor = mountBodyEditor(editorHost, rebuildCharacter);

// Orthographic handle dragging (Front edits width/offsetU, Profile edits depth/offsetV)
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let dragState: {
  kind: DragHandleMeta['kind'];
  startX: number;
  startY: number;
  baseWidth: number;
  baseDepth: number;
  baseOffsetU: number;
  baseOffsetV: number;
} | null = null;

renderer.domElement.addEventListener('pointerdown', (ev) => {
  if ((viewMode !== 'front' && viewMode !== 'profile') || !latestState) return;
  const rect = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, activeCam);
  const hits = raycaster.intersectObjects(activeHandles.map((h) => h.mesh), false);
  if (hits.length === 0) return;
  const hitMeta = activeHandles.find((h) => h.mesh === hits[0].object);
  const sec = latestState.envelope.guideRecipe.regions[latestState.selectedRegion]?.sections[latestState.selectedSectionIdx];
  if (!hitMeta || !sec) return;
  dragState = {
    kind: hitMeta.kind,
    startX: ev.clientX,
    startY: ev.clientY,
    baseWidth: sec.widthRatio,
    baseDepth: sec.depthRatio,
    baseOffsetU: sec.offsetU,
    baseOffsetV: sec.offsetV,
  };
  renderer.domElement.setPointerCapture(ev.pointerId);
  editor.beginDrag();
});

renderer.domElement.addEventListener('pointermove', (ev) => {
  if (!dragState || !latestState) return;
  const dxPx = ev.clientX - dragState.startX;
  const deltaNorm = (dxPx / Math.max(1, viewportEl.clientWidth)) * 6.0;
  const next = structuredClone(latestState.envelope);
  const sec = next.guideRecipe.regions[latestState.selectedRegion]?.sections[latestState.selectedSectionIdx];
  if (!sec) return;
  if (viewMode === 'front') {
    if (dragState.kind === 'center') sec.offsetU = Math.max(-1.2, Math.min(1.2, dragState.baseOffsetU - deltaNorm));
    else if (dragState.kind === 'pos') sec.widthRatio = Math.max(0.2, Math.min(2.8, dragState.baseWidth - deltaNorm));
    else sec.widthRatio = Math.max(0.2, Math.min(2.8, dragState.baseWidth + deltaNorm));
  } else if (viewMode === 'profile') {
    if (dragState.kind === 'center') sec.offsetV = Math.max(-1.2, Math.min(1.2, dragState.baseOffsetV + deltaNorm));
    else if (dragState.kind === 'pos') sec.depthRatio = Math.max(0.2, Math.min(2.8, dragState.baseDepth + deltaNorm));
    else sec.depthRatio = Math.max(0.2, Math.min(2.8, dragState.baseDepth - deltaNorm));
  }
  editor.previewDraft(next);
});

const endViewportDrag = (ev: PointerEvent) => {
  if (!dragState || !latestState) return;
  dragState = null;
  renderer.domElement.releasePointerCapture(ev.pointerId);
  editor.endDrag(editor.getState().envelope);
};
renderer.domElement.addEventListener('pointerup', endViewportDrag);
renderer.domElement.addEventListener('pointercancel', endViewportDrag);

// Toolbar bindings
root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    root.querySelectorAll('[data-view]').forEach((b) => b.classList.remove('selected'));
    btn.classList.add('selected');
    viewMode = btn.dataset.view as ViewMode;
    applyCameraPreset();
    if (latestState) rebuildOverlayGizmos(latestState);
  });
});

root.querySelectorAll<HTMLButtonElement>('[data-shade]').forEach((btn) => {
  btn.addEventListener('click', () => {
    root.querySelectorAll('[data-shade]').forEach((b) => b.classList.remove('selected'));
    btn.classList.add('selected');
    shadeMode = btn.dataset.shade as ShadeMode;
    badgeEl.textContent = `${viewMode.replace('_', '/')} · ${shadeMode} · ${poseMode.replace('_', ' ')}`;
    applyBackdropAndShader();
    if (latestState) rebuildCharacter(latestState);
  });
});

root.querySelectorAll<HTMLButtonElement>('[data-pose]').forEach((btn) => {
  btn.addEventListener('click', () => {
    root.querySelectorAll('[data-pose]').forEach((b) => b.classList.remove('selected'));
    btn.classList.add('selected');
    poseMode = btn.dataset.pose as PoseMode;
    badgeEl.textContent = `${viewMode.replace('_', '/')} · ${shadeMode} · ${poseMode.replace('_', ' ')}`;
  });
});

root.querySelector<HTMLInputElement>('[data-toggle="bones"]')?.addEventListener('change', (e) => {
  showOverlay = (e.currentTarget as HTMLInputElement).checked;
  if (latestState) rebuildOverlayGizmos(latestState);
});
root.querySelector<HTMLInputElement>('[data-toggle="hide-near-arm"]')?.addEventListener('change', (e) => {
  hideNearArm = (e.currentTarget as HTMLInputElement).checked;
  if (latestState) rebuildCharacter(latestState);
});
root.querySelector<HTMLInputElement>('[data-toggle="pause-pose"]')?.addEventListener('change', (e) => {
  pausePose = (e.currentTarget as HTMLInputElement).checked;
});
root.querySelector<HTMLInputElement>('[data-sole-y]')?.addEventListener('input', (e) => {
  const y = (e.currentTarget as HTMLInputElement).valueAsNumber;
  soleGrid.position.y = y;
  soleLine.position.y = y;
});

applyCameraPreset();
applyBackdropAndShader();

const motionCfg = CharacterProjectV1Schema.parse({}).motion;
const clock = new THREE.Clock();
let poseTime = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!pausePose) poseTime += dt;

  if (latestState) {
    const props = latestState.envelope.proportions;
    syncRigRestProportions(rig, props);
    if (poseMode === 'a_pose') {
      resetRigToRest(rig);
    } else if (poseMode === 'elbow_90') {
      resetRigToRest(rig);
      rig.bones['lowerArm.L'].rotation.x = -Math.PI * 0.5;
      rig.bones['lowerArm.R'].rotation.x = -Math.PI * 0.5;
      rig.bones['upperArm.L'].rotation.x = -0.25;
      rig.bones['upperArm.R'].rotation.x = -0.25;
    } else if (poseMode === 'walk_contact') {
      evaluateProceduralMotion(rig, { ...motionCfg, activeState: 'walk' }, 0.25);
    } else if (poseMode === 'passing') {
      evaluateProceduralMotion(rig, { ...motionCfg, activeState: 'walk' }, 0.78);
    } else if (poseMode === 'raised_knee') {
      resetRigToRest(rig);
      rig.bones['upperLeg.L'].rotation.x = -1.25;
      rig.bones['lowerLeg.L'].rotation.x = 1.45;
      rig.bones['upperArm.R'].rotation.x = -0.35;
      rig.bones['lowerArm.R'].rotation.x = -0.75;
    } else if (poseMode === 'twitch') {
      evaluateProceduralMotion(rig, { ...motionCfg, activeState: 'twitch' }, poseTime);
    } else {
      evaluateProceduralMotion(rig, { ...motionCfg, activeState: 'idle' }, poseTime);
    }
    applyProportions(rig, props);
  }

  rig.helper.visible = showOverlay;
  currentActor?.update(dt);
  if (activeCam === perspCam) controls.update();
  renderer.render(scene, activeCam);
}
animate();

window.addEventListener('resize', () => {
  renderer.setSize(viewportEl.clientWidth, viewportEl.clientHeight);
  applyCameraPreset();
});
