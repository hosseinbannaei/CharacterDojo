/// <reference types="vite/client" />
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createCrimsonAcademyPreset, createRegularHumanPreset } from '../engine/body/starters';
import { createHairRuntime } from '../engine/hair/runtime';
import { createDollHairRecipe } from '../engine/hair/recipe';
import { buildNormalizedHeadMesh } from '../engine/head/headMesh';
import type { HeadControlId, HeadRecipe } from '../engine/head/headRecipe';
import type { CharacterSheetAnalysis } from '../engine/reference/sheetAnalyzer';
import {
  createBackdropTexture,
  createBodyMotifShader,
  createStylizedMaterialBundle,
  type ViewportLightingMode,
} from '../engine/shaders/noirToonMaterial';
import { mountHeadEditor } from './editor';
import './style.css';

type ViewMode = 'three_quarter' | 'front' | 'profile' | 'rear' | 'under_jaw';
type ShadeMode = 'noir' | 'grey' | 'wireframe' | 'silhouette';

const root = document.querySelector<HTMLDivElement>('#head-preview-root');
if (!root) throw new Error('Head preview root is missing');

root.innerHTML = `
  <main class="head-lab-shell">
    <header class="topbar">
      <div class="topbar-left">
        <a class="brand" href="/">Character Dojo</a>
        <h1>Head Lab — Pure Mesh & Planes</h1>
      </div>
      <nav class="topbar-nav" aria-label="Labs">
        <a class="nav-link" href="/body-preview.html">Body Lab</a>
        <a class="nav-link" href="/hair-preview.html">Hair Lab</a>
      </nav>
    </header>
    <section class="workspace" aria-label="Head mesh authoring workspace">
      <div class="stage-wrap">
        <div class="stage-toolbar">
          <div class="pill-group" role="group" aria-label="Camera view">
            <button type="button" data-view="three_quarter" class="selected">3/4</button>
            <button type="button" data-view="front">Front</button>
            <button type="button" data-view="profile">Profile</button>
            <button type="button" data-view="rear">Rear</button>
            <button type="button" data-view="under_jaw">Jaw</button>
          </div>
          <div class="pill-group" role="group" aria-label="Shading mode">
            <button type="button" data-shade="grey" class="selected">Grey Planes</button>
            <button type="button" data-shade="noir">Noir</button>
            <button type="button" data-shade="wireframe">Topology</button>
            <button type="button" data-shade="silhouette">Silhouette</button>
          </div>
        </div>
        <div class="viewport" aria-label="Head 3D viewport">
          <div class="renderer-host"></div>
          <div class="viewport-badge" data-view-badge>3/4 · grey</div>
        </div>
        <footer class="stage-footer">
          <div class="btn-row">
            <label class="check-row"><input type="checkbox" data-toggle="points" checked /> Drag Points</label>
            <label class="check-row"><input type="checkbox" data-toggle="symmetry" checked /> Mirror Symmetry</label>
            <label class="check-row"><input type="checkbox" data-toggle="neck" checked /> Neck Anchor</label>
            <label class="check-row"><input type="checkbox" data-toggle="hair" /> Hair Overlay</label>
            <label class="check-row"><input type="checkbox" data-toggle="eyes" /> Eyes Overlay</label>
            <label class="check-row">Ref Opacity <input type="range" data-ref-opacity min="0" max="0.85" step="0.05" value="0.35" style="width:70px;" /></label>
          </div>
          <div style="display:flex;gap:14px;font-family:'DM Mono',monospace;font-size:10px;">
            <span>Tris: <strong data-stat="tris">—</strong></span>
            <span>Edges: <strong data-stat="edges">—</strong></span>
            <span>Vol: <strong data-stat="vol">—</strong></span>
          </div>
        </footer>
      </div>
      <aside class="side-panel" data-editor-host aria-label="Head parameters"></aside>
    </section>
  </main>
`;

const viewportEl = root.querySelector<HTMLElement>('.viewport')!;
const hostEl = root.querySelector<HTMLElement>('.renderer-host')!;
const editorHost = root.querySelector<HTMLElement>('[data-editor-host]')!;
const badgeEl = root.querySelector<HTMLElement>('[data-view-badge]')!;
const trisEl = root.querySelector<HTMLElement>('[data-stat="tris"]')!;
const edgesEl = root.querySelector<HTMLElement>('[data-stat="edges"]')!;
const volEl = root.querySelector<HTMLElement>('[data-stat="vol"]')!;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(viewportEl.clientWidth, viewportEl.clientHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
hostEl.append(renderer.domElement);

const scene = new THREE.Scene();
const perspCam = new THREE.PerspectiveCamera(30, viewportEl.clientWidth / Math.max(1, viewportEl.clientHeight), 0.05, 50);
const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 50);
let activeCam: THREE.Camera = perspCam;

const controls = new OrbitControls(perspCam, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;

scene.add(new THREE.HemisphereLight('#e2e8f0', '#334155', 0.9));
const dirLight = new THREE.DirectionalLight('#fff5eb', 1.25);
dirLight.position.set(1.8, 2.8, 2.5);
scene.add(dirLight);

const headGroup = new THREE.Group();
scene.add(headGroup);

const refPlaneGroup = new THREE.Group();
scene.add(refPlaneGroup);

const regularHumanPreset = createRegularHumanPreset();
const crimsonPreset = createCrimsonAcademyPreset();
const defaultMatCfg = regularHumanPreset.material;
const matBundle = createStylizedMaterialBundle(defaultMatCfg);

let viewMode: ViewMode = 'three_quarter';
let shadeMode: ShadeMode = 'grey';
let showHair = false;
let showEyes = false;
let showPoints = true;
let symmetryEnabled = true;
let showNeck = true;
let refOpacity = 0.35;
let activeSkinColor = defaultMatCfg.primaryColor;
let activeHairRuntime: ReturnType<typeof createHairRuntime> | null = null;
let lastRecipe: HeadRecipe | null = null;
let lastSheet: CharacterSheetAnalysis | null = null;

interface PointHandle {
  id: HeadControlId;
  mesh: THREE.Mesh;
  basePos: [number, number, number];
  mirrorSign: 1 | -1;
}
let activeHandles: PointHandle[] = [];

const syncOrtho = () => {
  const w = Math.max(1, viewportEl.clientWidth);
  const h = Math.max(1, viewportEl.clientHeight);
  const aspect = w / h;
  const halfH = 1.65;
  orthoCam.left = -halfH * aspect;
  orthoCam.right = halfH * aspect;
  orthoCam.top = halfH;
  orthoCam.bottom = -halfH;
  orthoCam.updateProjectionMatrix();
  perspCam.aspect = aspect;
  perspCam.updateProjectionMatrix();
};

const rebuildReferenceBackdrop = () => {
  while (refPlaneGroup.children.length > 0) {
    const c = refPlaneGroup.children[0];
    refPlaneGroup.remove(c);
    if (c instanceof THREE.Mesh) {
      c.geometry.dispose();
      const mat = c.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
  }
  if (!lastSheet || refOpacity <= 0.01) return;
  if (viewMode !== 'front' && viewMode !== 'profile') return;

  const panel = viewMode === 'front'
    ? lastSheet.panels.find((p) => p.kind === 'front')
    : lastSheet.panels.find((p) => p.kind === 'side');
  if (!panel) return;

  const crop = panel.headReferenceCrop;
  const canvas = document.createElement('canvas');
  canvas.width = crop.width;
  canvas.height = crop.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(crop.data), crop.width, crop.height), 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const aspect = crop.width / Math.max(1, crop.height);
  const planeH = 2.24;
  const planeW = planeH * aspect;
  const geo = new THREE.PlaneGeometry(planeW, planeH);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: refOpacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const plane = new THREE.Mesh(geo, mat);
  if (viewMode === 'front') {
    plane.position.set(0, -0.04, -1.6);
  } else {
    plane.position.set(1.6, -0.04, 0);
    plane.rotation.y = panel.facing === 'right' ? Math.PI / 2 : -Math.PI / 2;
  }
  refPlaneGroup.add(plane);
};

const applyView = () => {
  syncOrtho();
  if (viewMode === 'front') {
    activeCam = orthoCam;
    orthoCam.position.set(0, -0.08, 5.0);
    orthoCam.lookAt(0, -0.08, 0);
    controls.enabled = false;
  } else if (viewMode === 'profile') {
    activeCam = orthoCam;
    orthoCam.position.set(-5.0, -0.08, 0);
    orthoCam.lookAt(0, -0.08, 0);
    controls.enabled = false;
  } else if (viewMode === 'rear') {
    activeCam = orthoCam;
    orthoCam.position.set(0, -0.08, -5.0);
    orthoCam.lookAt(0, -0.08, 0);
    controls.enabled = false;
  } else if (viewMode === 'under_jaw') {
    activeCam = perspCam;
    perspCam.position.set(1.3, -2.7, 3.4);
    controls.target.set(0, -0.25, 0);
    controls.enabled = true;
    controls.update();
  } else {
    activeCam = perspCam;
    perspCam.position.set(2.45, 0.28, 4.9);
    controls.target.set(0, -0.10, 0);
    controls.enabled = true;
    controls.update();
  }
  badgeEl.textContent = `${viewMode.replace('_', ' ')} · ${shadeMode}`;
  rebuildReferenceBackdrop();
};

const applyBackdrop = () => {
  const prev = scene.background;
  if (prev instanceof THREE.Texture) prev.dispose();
  const mode: ViewportLightingMode =
    shadeMode === 'silhouette' ? 'silhouette' : shadeMode === 'grey' || shadeMode === 'wireframe' ? 'sunlit_field' : 'dusk_arena';
  scene.background = createBackdropTexture(mode);
  matBundle.update(defaultMatCfg, mode);
};

const disposeGroup = (grp: THREE.Group) => {
  while (grp.children.length > 0) {
    const c = grp.children[0];
    grp.remove(c);
    c.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && m !== matBundle.outline && m !== matBundle.silhouette) m.dispose();
        }
      }
    });
  }
};

const rebuildHead = (recipe: HeadRecipe, sheet?: CharacterSheetAnalysis | null) => {
  lastRecipe = recipe;
  if (sheet !== undefined) lastSheet = sheet;
  if (lastSheet?.palette.skin) activeSkinColor = lastSheet.palette.skin;

  activeHairRuntime?.dispose();
  activeHairRuntime = null;
  disposeGroup(headGroup);
  activeHandles = [];
  applyBackdrop();
  rebuildReferenceBackdrop();

  const built = buildNormalizedHeadMesh(recipe);
  const lightingMode: ViewportLightingMode =
    shadeMode === 'silhouette' ? 'silhouette' : shadeMode === 'grey' || shadeMode === 'wireframe' ? 'sunlit_field' : 'dusk_arena';

  let headMat: THREE.Material;
  if (shadeMode === 'silhouette') {
    headMat = matBundle.silhouette;
  } else if (shadeMode === 'wireframe') {
    headMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', wireframe: true });
  } else if (shadeMode === 'grey') {
    headMat = createBodyMotifShader(
      { kind: 'solid', valueA: '#c4cad4', valueB: '#c4cad4', scale: 1 },
      { ...defaultMatCfg, rimIntensity: 0.30, toonBands: 4 },
      lightingMode,
    );
  } else {
    headMat = createBodyMotifShader(
      { kind: 'solid', valueA: activeSkinColor, valueB: activeSkinColor, scale: 1 },
      defaultMatCfg,
      lightingMode,
    );
  }

  const headMesh = new THREE.Mesh(built.geometry, headMat);
  headGroup.add(headMesh);

  if (shadeMode === 'noir' || shadeMode === 'grey') {
    const outline = new THREE.Mesh(built.geometry, matBundle.outline);
    outline.userData.isOutline = true;
    headGroup.add(outline);
  }

  if (showNeck) {
    const neckGeo = new THREE.CylinderGeometry(0.30, 0.36, 0.72, 10);
    const neckMat = shadeMode === 'silhouette'
      ? matBundle.silhouette
      : shadeMode === 'wireframe'
        ? new THREE.MeshBasicMaterial({ color: '#64748b', wireframe: true })
        : headMat;
    const neckMesh = new THREE.Mesh(neckGeo, neckMat);
    neckMesh.position.set(0, built.landmarks.neckAnchor[1] - 0.18, built.landmarks.neckAnchor[2]);
    headGroup.add(neckMesh);
  }

  if (showEyes && shadeMode !== 'wireframe') {
    const eyeMat = new THREE.MeshBasicMaterial({
      color: shadeMode === 'silhouette' ? '#09090b' : '#b02a36',
      side: THREE.DoubleSide,
    });
    const ray = new THREE.Raycaster();
    const downDir = new THREE.Vector3(0, 0, -1);
    headMesh.updateMatrixWorld(true);
    const projectPoly = (pts: Array<[number, number]>, mat: THREE.Material, offset = 0.015) => {
      const vecs = pts.map(([x, y]) => {
        ray.set(new THREE.Vector3(x, y, 2.5), downDir);
        const hit = ray.intersectObject(headMesh, false)[0];
        const z = hit ? hit.point.z + offset : recipe.browProjection + offset;
        return new THREE.Vector3(x, y, z);
      });
      const tris = THREE.ShapeUtils.triangulateShape(
        pts.map(([x, y]) => new THREE.Vector2(x, y)),
        [],
      );
      const posArr: number[] = [];
      for (const [a, b, c] of tris) {
        posArr.push(vecs[a].x, vecs[a].y, vecs[a].z, vecs[b].x, vecs[b].y, vecs[b].z, vecs[c].x, vecs[c].y, vecs[c].z);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      headGroup.add(new THREE.Mesh(geo, mat));
    };
    for (const s of [-1, 1]) {
      const f = Math.min(0.32, recipe.facePlaneWidth * 0.56);
      projectPoly([[s * 0.11, -0.01], [s * f, 0.03], [s * (f - 0.02), -0.11], [s * 0.13, -0.13]], eyeMat, 0.016);
    }
  }

  if (showHair) {
    const hairRecipe = recipe.style === 'doll'
      ? createDollHairRecipe()
      : recipe.style === 'stylized_human' && regularHumanPreset.proceduralBody.hairRecipe
        ? structuredClone(regularHumanPreset.proceduralBody.hairRecipe)
        : crimsonPreset.proceduralBody.hairRecipe
          ? structuredClone(crimsonPreset.proceduralBody.hairRecipe)
          : null;
    if (hairRecipe) {
      if (recipe.style !== 'doll' && lastSheet?.palette.hair) {
        hairRecipe.guides.forEach((g) => {
          if (g.id !== 'crimson_streak') g.color = lastSheet!.palette.hair;
        });
      }
      activeHairRuntime = createHairRuntime(hairRecipe, 'high');
      headGroup.add(activeHairRuntime.group);
    }
  }

  if (showPoints) {
    for (const [id, pos] of Object.entries(built.controls) as Array<[HeadControlId, [number, number, number]]>) {
      const isCenter = pos[0] < 0.001;
      const sides: Array<1 | -1> = isCenter ? [1] : [1, -1];
      for (const side of sides) {
        const pin = new THREE.Mesh(
          new THREE.SphereGeometry(0.034, 10, 8),
          new THREE.MeshBasicMaterial({ color: isCenter ? 0xf0a64b : 0x5dbdb3, depthTest: false }),
        );
        const oR = recipe.controlOffsets?.[id];
        const oL = side === -1 ? recipe.controlOffsetsLeft?.[id] : undefined;
        const hx = oL
          ? -pos[0] + oL[0] + (oR?.[0] ?? 0)
          : pos[0] * side;
        const hy = oL ? pos[1] + (oL[1] - (oR?.[1] ?? 0)) : pos[1];
        const hz = oL ? pos[2] + (oL[2] - (oR?.[2] ?? 0)) : pos[2];
        pin.position.set(hx, hy, hz);
        pin.renderOrder = 30;
        headGroup.add(pin);
        activeHandles.push({ id, mesh: pin, basePos: [hx, hy, hz], mirrorSign: side });
      }
    }
  }

  trisEl.textContent = String(built.diagnostics.triangleCount);
  edgesEl.textContent = `${built.diagnostics.unpairedEdges} open`;
  volEl.textContent = built.diagnostics.signedVolume.toFixed(2);
};

const editor = mountHeadEditor(editorHost, rebuildHead);

// Direct orthographic control-point sculpting (like Blender G move in Front/Profile)
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const orbitPlane = new THREE.Plane();
const orbitHit = new THREE.Vector3();
let dragPoint: {
  id: HeadControlId;
  mirrorSign: 1 | -1;
  independentLeft: boolean;
  isPaired: boolean;
  startClientX: number;
  startClientY: number;
  startWorldHit: THREE.Vector3;
  baseOffset: [number, number, number];
} | null = null;

renderer.domElement.addEventListener('pointerdown', (ev) => {
  if ((viewMode !== 'front' && viewMode !== 'profile' && viewMode !== 'three_quarter') || !showPoints) return;
  const rect = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, activeCam);
  const hits = raycaster.intersectObjects(activeHandles.map((h) => h.mesh), false);
  if (!hits.length) return;
  const hit = activeHandles.find((h) => h.mesh === hits[0].object);
  if (!hit) return;
  const independentLeft = !symmetryEnabled && hit.mirrorSign === -1;
  const recipe = editor.getRecipe();
  const fallback = recipe.controlOffsets?.[hit.id] ?? [0, 0, 0];
  const curOff = independentLeft
    ? (recipe.controlOffsetsLeft?.[hit.id] ?? [-fallback[0], fallback[1], fallback[2]])
    : fallback;
  ev.stopImmediatePropagation();
  const ptWorld = hit.mesh.getWorldPosition(new THREE.Vector3());
  const camDir = activeCam.getWorldDirection(new THREE.Vector3());
  orbitPlane.setFromNormalAndCoplanarPoint(camDir, ptWorld);
  const startWorldHit = new THREE.Vector3();
  raycaster.ray.intersectPlane(orbitPlane, startWorldHit);
  if (viewMode === 'three_quarter') controls.enabled = false;
  dragPoint = {
    id: hit.id,
    mirrorSign: hit.mirrorSign,
    independentLeft,
    isPaired: Math.abs(hit.basePos[0]) > 0.001,
    startClientX: ev.clientX,
    startClientY: ev.clientY,
    startWorldHit,
    baseOffset: [...curOff],
  };
  renderer.domElement.setPointerCapture(ev.pointerId);
  editor.beginDrag();
}, { capture: true });

renderer.domElement.addEventListener('pointermove', (ev) => {
  if (!dragPoint) return;
  const clampOff = (v: number) => Math.max(-0.34, Math.min(0.34, Number(v.toFixed(4))));
  const next = structuredClone(editor.getRecipe());
  const [bx, by, bz] = dragPoint.baseOffset;
  let nextVec: [number, number, number] = [bx, by, bz];

  if (viewMode === 'three_quarter') {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, activeCam);
    if (raycaster.ray.intersectPlane(orbitPlane, orbitHit)) {
      const delta = orbitHit.clone().sub(dragPoint.startWorldHit);
      const xSign = dragPoint.independentLeft ? 1 : dragPoint.mirrorSign;
      nextVec = [clampOff(bx + delta.x * xSign), clampOff(by + delta.y), clampOff(bz + delta.z)];
    }
  } else {
    const worldSpanY = orthoCam.top - orthoCam.bottom;
    const worldSpanX = orthoCam.right - orthoCam.left;
    const dx = ((ev.clientX - dragPoint.startClientX) / Math.max(1, viewportEl.clientWidth)) * worldSpanX;
    const dy = -((ev.clientY - dragPoint.startClientY) / Math.max(1, viewportEl.clientHeight)) * worldSpanY;
    if (viewMode === 'front') {
      const xSign = dragPoint.independentLeft ? 1 : dragPoint.mirrorSign;
      nextVec = [clampOff(bx + dx * xSign), clampOff(by + dy), bz];
    } else if (viewMode === 'profile') {
      // Camera sits at -X looking toward +X: screen right = +Z, screen up = +Y
      nextVec = [bx, clampOff(by + dy), clampOff(bz + dx)];
    }
  }

  if (dragPoint.independentLeft) {
    next.controlOffsetsLeft = { ...(next.controlOffsetsLeft ?? {}), [dragPoint.id]: nextVec };
  } else {
    next.controlOffsets = { ...next.controlOffsets, [dragPoint.id]: nextVec };
    if (!symmetryEnabled && dragPoint.isPaired && !next.controlOffsetsLeft?.[dragPoint.id]) {
      next.controlOffsetsLeft = { ...next.controlOffsetsLeft, [dragPoint.id]: [-bx, by, bz] };
    } else if (symmetryEnabled && next.controlOffsetsLeft) {
      delete next.controlOffsetsLeft[dragPoint.id];
    }
  }
  editor.previewDraft(next);
});

const endPointDrag = (ev: PointerEvent) => {
  if (!dragPoint) return;
  dragPoint = null;
  if (viewMode === 'three_quarter') controls.enabled = true;
  renderer.domElement.releasePointerCapture(ev.pointerId);
  editor.endDrag(editor.getRecipe());
};
renderer.domElement.addEventListener('pointerup', endPointDrag);
renderer.domElement.addEventListener('pointercancel', endPointDrag);

root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    root.querySelectorAll('[data-view]').forEach((b) => b.classList.remove('selected'));
    btn.classList.add('selected');
    viewMode = btn.dataset.view as ViewMode;
    applyView();
  });
});

root.querySelectorAll<HTMLButtonElement>('[data-shade]').forEach((btn) => {
  btn.addEventListener('click', () => {
    root.querySelectorAll('[data-shade]').forEach((b) => b.classList.remove('selected'));
    btn.classList.add('selected');
    shadeMode = btn.dataset.shade as ShadeMode;
    badgeEl.textContent = `${viewMode.replace('_', ' ')} · ${shadeMode}`;
    if (lastRecipe) rebuildHead(lastRecipe);
  });
});

root.querySelector<HTMLInputElement>('[data-toggle="hair"]')?.addEventListener('change', (e) => {
  showHair = (e.currentTarget as HTMLInputElement).checked;
  if (lastRecipe) rebuildHead(lastRecipe);
});
root.querySelector<HTMLInputElement>('[data-toggle="eyes"]')?.addEventListener('change', (e) => {
  showEyes = (e.currentTarget as HTMLInputElement).checked;
  if (lastRecipe) rebuildHead(lastRecipe);
});
root.querySelector<HTMLInputElement>('[data-toggle="symmetry"]')?.addEventListener('change', (e) => {
  symmetryEnabled = (e.currentTarget as HTMLInputElement).checked;
});
root.querySelector<HTMLInputElement>('[data-toggle="points"]')?.addEventListener('change', (e) => {
  showPoints = (e.currentTarget as HTMLInputElement).checked;
  if (lastRecipe) rebuildHead(lastRecipe);
});
root.querySelector<HTMLInputElement>('[data-toggle="neck"]')?.addEventListener('change', (e) => {
  showNeck = (e.currentTarget as HTMLInputElement).checked;
  if (lastRecipe) rebuildHead(lastRecipe);
});
root.querySelector<HTMLInputElement>('[data-ref-opacity]')?.addEventListener('input', (e) => {
  refOpacity = (e.currentTarget as HTMLInputElement).valueAsNumber;
  rebuildReferenceBackdrop();
});

applyView();

const clock = new THREE.Clock();
let tAccum = 0;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  tAccum += dt;
  activeHairRuntime?.update(dt, Math.sin(tAccum * 1.4) * 0.35);
  if (activeCam === perspCam) controls.update();
  renderer.render(scene, activeCam);
}
animate();

window.addEventListener('resize', () => {
  renderer.setSize(viewportEl.clientWidth, viewportEl.clientHeight);
  applyView();
});
