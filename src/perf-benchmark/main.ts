import * as THREE from 'three';
import {
  createMidnightDuchessProject,
  createProceduralActor,
  makeCharacterDocument,
  RECOMMENDED_BODY_OPTIONS,
  RECOMMENDED_HAIR_SHADING,
} from '../engine/procedural/runtime';
import { RECOMMENDED_MATERIAL_ENHANCEMENTS } from '../engine/shaders/noirToonMaterial';

type DetailLevel = 'isometric' | 'closeup';
type CharCount = 1 | 4 | 8;

interface BenchResult {
  count: number;
  detail: DetailLevel;
  warmupFrames: number;
  measuredFrames: number;
  rendererName: string;
  isSoftwareWebGL: boolean;
  frameMedianMs: number;
  frameP95Ms: number;
  updateMedianMs: number;
  updateP95Ms: number;
  renderMedianMs: number;
  renderP95Ms: number;
  drawCalls: number;
  rendererTriangles: number;
  drawnTrianglesDrawRange: number;
  meshCount: number;
  targetMs: number;
  withinTargetMedian: boolean;
  withinTargetP95: boolean;
  jsShareOfFramePct: number;
  renderShareOfFramePct: number;
}

const WIDTH = 1280;
const HEIGHT = 720;
const TARGET_MS = 16.7;

const host = document.getElementById('canvas-host')!;
const statsEl = document.getElementById('stats')!;
const detailSelect = document.getElementById('detail-select') as HTMLSelectElement;

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(1);
renderer.setSize(WIDTH, HEIGHT);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
host.appendChild(renderer.domElement);

const gl = renderer.getContext();
const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
const rendererName = String(
  debugInfo
    ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
    : gl.getParameter(gl.RENDERER),
);
const isSoftwareWebGL = /swiftshader|llvmpipe|software/i.test(rendererName);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#201c28');

const hemi = new THREE.HemisphereLight('#d6d4ec', '#3c3448', 0.9);
scene.add(hemi);
const key = new THREE.DirectionalLight('#fff2df', 1.4);
key.position.set(4, 7, 5);
scene.add(key);

// Minimal deterministic ground plane
const floorGeo = new THREE.CircleGeometry(8, 32);
floorGeo.rotateX(-Math.PI / 2);
const floorMat = new THREE.MeshStandardMaterial({ color: '#2b2633', roughness: 0.95 });
const floor = new THREE.Mesh(floorGeo, floorMat);
scene.add(floor);

const grid = new THREE.GridHelper(12, 12, '#4a4358', '#332e3d');
grid.position.y = 0.002;
scene.add(grid);

const camera = new THREE.PerspectiveCamera(34, WIDTH / HEIGHT, 0.1, 100);

function positionCamera(detail: DetailLevel, count: number): void {
  if (detail === 'closeup') {
    const dist = count === 1 ? 3.2 : count === 4 ? 5.2 : 7.0;
    camera.position.set(0.35, 1.35, dist);
    camera.lookAt(0, 0.98, 0);
  } else {
    const dist = count === 1 ? 5.8 : count === 4 ? 7.6 : 9.4;
    camera.position.set(dist * 0.72, dist * 0.62, dist * 0.72);
    camera.lookAt(0, 0.85, 0);
  }
}

function getLayoutPositions(count: number): Array<[number, number, number]> {
  if (count === 1) return [[0, 0, 0]];
  if (count === 4) {
    return [
      [-1.1, 0, -0.9],
      [1.1, 0, -0.9],
      [-1.1, 0, 0.9],
      [1.1, 0, 0.9],
    ];
  }
  return [
    [-2.4, 0, -1.1],
    [-0.8, 0, -1.1],
    [0.8, 0, -1.1],
    [2.4, 0, -1.1],
    [-2.4, 0, 1.1],
    [-0.8, 0, 1.1],
    [0.8, 0, 1.1],
    [2.4, 0, 1.1],
  ];
}

type ActorHandle = ReturnType<typeof createProceduralActor>;
let activeActors: ActorHandle[] = [];
let currentCount: CharCount = 4;
let autoLoop = true;

function clearActors(): void {
  for (const a of activeActors) a.dispose();
  activeActors = [];
}

function spawnActors(count: CharCount, detail: DetailLevel): void {
  clearActors();
  currentCount = count;
  const positions = getLayoutPositions(count);
  const projectBase = createMidnightDuchessProject();
  projectBase.proceduralBody.detail = detail;
  projectBase.motion.activeState = 'walk';
  const doc = makeCharacterDocument(projectBase);

  for (let i = 0; i < count; i++) {
    const actor = createProceduralActor(doc, 'dusk_arena', {
      face: { animate: true },
      body: RECOMMENDED_BODY_OPTIONS,
      materialEnhancements: RECOMMENDED_MATERIAL_ENHANCEMENTS,
      hair: { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING },
    });
    actor.face.setExpressionWeight?.(1);
    const [x, y, z] = positions[i];
    actor.object.position.set(x, y, z);
    actor.object.rotation.y = (i % 2 === 0 ? 0.18 : -0.18);
    // Stagger walk & blink phases deterministically
    actor.update(i * 0.37, 'walk');
    scene.add(actor.object);
    activeActors.push(actor);
  }
  positionCamera(detail, count);
  document.querySelectorAll<HTMLButtonElement>('#controls button[data-count]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.count) === count);
  });
  detailSelect.value = detail;
}

function countSceneDrawnTriangles(): { drawnTriangles: number; meshCount: number } {
  let drawnTriangles = 0;
  let meshCount = 0;
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.visible) {
      meshCount++;
      const geo = obj.geometry;
      const idx = geo.index;
      const available = idx ? idx.count : (geo.attributes.position?.count ?? 0);
      const start = Math.max(0, geo.drawRange.start);
      const count = geo.drawRange.count === Infinity
        ? Math.max(0, available - start)
        : Math.max(0, Math.min(available - start, geo.drawRange.count));
      drawnTriangles += Math.floor(count / 3);
    }
  });
  return { drawnTriangles, meshCount };
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  return sorted[base + 1] !== undefined
    ? sorted[base] + rest * (sorted[base + 1] - sorted[base])
    : sorted[base];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function runSingleBenchmark(
  count: CharCount,
  detail: DetailLevel,
  warmupFrames = 15,
  measuredFrames = 60,
): Promise<BenchResult> {
  spawnActors(count, detail);
  const dt = 1 / 60;

  for (let i = 0; i < warmupFrames; i++) {
    for (const a of activeActors) a.update(dt, 'walk');
    renderer.render(scene, camera);
  }
  gl.finish();

  const frameSamples: number[] = [];
  const updateSamples: number[] = [];
  const renderSamples: number[] = [];

  for (let i = 0; i < measuredFrames; i++) {
    const t0 = performance.now();
    for (const a of activeActors) a.update(dt, 'walk');
    const t1 = performance.now();
    renderer.render(scene, camera);
    gl.finish();
    const t2 = performance.now();
    updateSamples.push(t1 - t0);
    renderSamples.push(t2 - t1);
    frameSamples.push(t2 - t0);
  }

  const drawCalls = renderer.info.render.calls;
  const rendererTriangles = renderer.info.render.triangles;
  const { drawnTriangles, meshCount } = countSceneDrawnTriangles();

  const sFrame = [...frameSamples].sort((a, b) => a - b);
  const sUpdate = [...updateSamples].sort((a, b) => a - b);
  const sRender = [...renderSamples].sort((a, b) => a - b);

  const frameMedianMs = round2(quantile(sFrame, 0.5));
  const frameP95Ms = round2(quantile(sFrame, 0.95));
  const updateMedianMs = round2(quantile(sUpdate, 0.5));
  const updateP95Ms = round2(quantile(sUpdate, 0.95));
  const renderMedianMs = round2(quantile(sRender, 0.5));
  const renderP95Ms = round2(quantile(sRender, 0.95));

  const denom = Math.max(0.01, frameMedianMs);
  return {
    count,
    detail,
    warmupFrames,
    measuredFrames,
    rendererName,
    isSoftwareWebGL,
    frameMedianMs,
    frameP95Ms,
    updateMedianMs,
    updateP95Ms,
    renderMedianMs,
    renderP95Ms,
    drawCalls,
    rendererTriangles,
    drawnTrianglesDrawRange: drawnTriangles,
    meshCount,
    targetMs: TARGET_MS,
    withinTargetMedian: frameMedianMs <= TARGET_MS,
    withinTargetP95: frameP95Ms <= TARGET_MS,
    jsShareOfFramePct: round2((updateMedianMs / denom) * 100),
    renderShareOfFramePct: round2((renderMedianMs / denom) * 100),
  };
}

function formatSummary(results: BenchResult[]): string {
  const lines = [
    `WebGL: ${rendererName} (${isSoftwareWebGL ? 'SOFTWARE' : 'HARDWARE'})`,
    `Target: ${TARGET_MS} ms (60 fps) | Resolution: ${WIDTH}×${HEIGHT}`,
    '',
  ];
  for (const r of results) {
    lines.push(
      `[${r.count}x ${r.detail}] frame ${r.frameMedianMs}/${r.frameP95Ms}ms (med/p95) ` +
      `| js ${r.updateMedianMs}ms (${r.jsShareOfFramePct}%) ` +
      `| render ${r.renderMedianMs}ms (${r.renderShareOfFramePct}%) ` +
      `| calls=${r.drawCalls} | tris=${r.drawnTrianglesDrawRange}`,
    );
  }
  return lines.join('\n');
}

async function runMatrix(warmupFrames = 15, measuredFrames = 60): Promise<BenchResult[]> {
  autoLoop = false;
  const results: BenchResult[] = [];
  const counts: CharCount[] = [1, 4, 8];
  const details: DetailLevel[] = ['isometric', 'closeup'];
  for (const detail of details) {
    for (const count of counts) {
      statsEl.textContent = `Running ${count}x ${detail}…`;
      await new Promise((r) => setTimeout(r, 30));
      results.push(await runSingleBenchmark(count, detail, warmupFrames, measuredFrames));
    }
  }
  statsEl.textContent = formatSummary(results);
  return results;
}

function renderSnapshot(count: CharCount, detail: DetailLevel): void {
  autoLoop = false;
  spawnActors(count, detail);
  renderer.render(scene, camera);
  const { drawnTriangles, meshCount } = countSceneDrawnTriangles();
  statsEl.textContent = [
    `WebGL: ${rendererName} (${isSoftwareWebGL ? 'SOFTWARE' : 'HARDWARE'})`,
    `Snapshot: ${count}x ${detail} | calls=${renderer.info.render.calls} | tris=${drawnTriangles} | meshes=${meshCount}`,
  ].join('\n');
}

document.querySelectorAll<HTMLButtonElement>('#controls button[data-count]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const c = Number(btn.dataset.count) as CharCount;
    spawnActors(c, detailSelect.value as DetailLevel);
  });
});

detailSelect.addEventListener('change', () => {
  spawnActors(currentCount, detailSelect.value as DetailLevel);
});

document.getElementById('run-bench')?.addEventListener('click', () => {
  void runMatrix(15, 60);
});

// Expose deterministic automation hook
(window as unknown as Record<string, unknown>).__perfBench = {
  rendererName,
  isSoftwareWebGL,
  runSingleBenchmark,
  runMatrix,
  renderSnapshot,
};

spawnActors(4, 'isometric');
statsEl.textContent = `Ready · WebGL: ${rendererName} (${isSoftwareWebGL ? 'SOFTWARE' : 'HARDWARE'})`;

let lastTime = performance.now();
function animate(now: number): void {
  requestAnimationFrame(animate);
  if (!autoLoop) return;
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  for (const a of activeActors) a.update(dt, 'walk');
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
