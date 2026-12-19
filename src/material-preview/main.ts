/// <reference types="vite/client" />
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createRegularHumanPreset } from '../engine/body/starters';
import { resetRigToRest } from '../engine/motion/proceduralMotion';
import { assembleProceduralCharacter } from '../engine/procedural/assemble';
import { createDollProject } from '../engine/procedural/dollProject';
import { createMidnightDuchessProject } from '../engine/procedural/midnightDuchessProject';
import { createCanonicalRig } from '../engine/rig/canonicalRig';
import { CharacterProjectV1Schema, type CharacterProjectV1 } from '../engine/schema/characterSchema';
import {
  createBackdropTexture,
  createStylizedMaterialBundle,
  setShaderSurfaceClass,
  syncCustomShaderFromBundle,
  type StylizedMaterialBundle,
  type StylizedMaterialEnhancements,
  type ViewportLightingMode,
} from '../engine/shaders/noirToonMaterial';

type PresetId = 'duchess' | 'regular' | 'dark_skin' | 'doll' | 'duchess_painterly';
type CameraPresetId = 'closeup_face' | 'closeup_cloth' | 'three_quarter' | 'gameplay_150';
type SheetId =
  | 'isolation'
  | 'duchess_light_scale'
  | 'duchess_cloth'
  | 'skin_tones'
  | 'gameplay_skins'
  | 'safety';

const SKIN_REGION_IDS = new Set([
  'head',
  'neck',
  'upperArm.L',
  'upperArm.R',
  'lowerArm.L',
  'lowerArm.R',
  'hand.L',
  'hand.R',
  'upperLeg.L',
  'upperLeg.R',
  'lowerLeg.L',
  'lowerLeg.R',
  'foot.L',
  'foot.R',
]);

const CLOTH_OVERLAY_IDS = new Set([
  'duchess_choker_band',
  'duchess_waist_ribbon',
]);

function buildProject(preset: PresetId): CharacterProjectV1 {
  if (preset === 'duchess') {
    return createMidnightDuchessProject({ look: 'noir_ps1' });
  }
  if (preset === 'duchess_painterly') {
    return createMidnightDuchessProject({ look: 'painterly_anime' });
  }
  if (preset === 'doll') {
    return createDollProject();
  }
  const regular = createRegularHumanPreset();
  const project = CharacterProjectV1Schema.parse({
    ...regular,
    id: preset === 'dark_skin' ? 'dark_skin_harness' : 'regular_human_harness',
    name: preset === 'dark_skin' ? 'Dark Skin Human' : 'Regular Human',
    buildMode: 'procedural',
  });
  if (preset === 'dark_skin') {
    project.material = {
      ...project.material,
      primaryColor: '#684331',
      secondaryColor: '#1d2230',
      rimColor: '#93c5fd',
      rimIntensity: 0.48,
      outlineColor: '#09090b',
      outlineWidth: 0.012,
    };
  }
  return project;
}

interface HarnessActor {
  rig: ReturnType<typeof createCanonicalRig>;
  bundle: StylizedMaterialBundle;
  customMaterials: THREE.ShaderMaterial[];
  updateEnhancements: (enhancements: StylizedMaterialEnhancements) => void;
  updateLighting: (project: CharacterProjectV1, lighting: ViewportLightingMode) => void;
  getStats: () => { drawCalls: number; triangles: number; outlineTriangles: number };
  dispose: () => void;
}

/**
 * Harness-only simulation of the 10C upstream material tagging in assemble.ts:
 * - Tag skin (bundle.primary) -> 'skin' and assign bundle.outlineSkin to skin meshes
 * - Tag dark cloth (bundle.secondary + wardrobe_* + dark cloth overlays) -> 'dark_cloth'
 * - Keep Doll intentional seams on default class + bundle.outline
 */
function createHarnessActor(
  preset: PresetId,
  lighting: ViewportLightingMode,
  enhancements: StylizedMaterialEnhancements,
): HarnessActor {
  const project = buildProject(preset);
  const rig = createCanonicalRig();
  const bundle = createStylizedMaterialBundle(project.material, enhancements);
  const assembled = assembleProceduralCharacter(rig, project, bundle, false);
  const isDoll = preset === 'doll';
  const customMaterials: THREE.ShaderMaterial[] = [];

  if (!isDoll) {
    setShaderSurfaceClass(bundle.primary, 'skin');
    setShaderSurfaceClass(bundle.secondary, 'dark_cloth');
  }

  rig.rootGroup.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.userData.isOutline) return;

    const regionId = String(obj.userData.regionId ?? '');
    const layerId = String(obj.userData.layerId ?? '');
    const isWardrobe = obj.name.startsWith('wardrobe_') || Boolean(obj.userData.wardrobeLayerId);
    const isSkinMesh = !isDoll && (SKIN_REGION_IDS.has(regionId) || obj.material === bundle.primary);
    const isClothMesh = !isDoll && (isWardrobe || CLOTH_OVERLAY_IDS.has(layerId) || obj.material === bundle.secondary);

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m instanceof THREE.ShaderMaterial && m !== bundle.primary && m !== bundle.secondary && m !== bundle.accent) {
        customMaterials.push(m);
        if (isClothMesh && m.uniforms.uSurfaceClass) {
          setShaderSurfaceClass(m, 'dark_cloth');
        }
      }
    }

    if (isSkinMesh) {
      for (const child of obj.children) {
        if (child instanceof THREE.Mesh && child.userData.isOutline) {
          child.material = bundle.outlineSkin;
        }
      }
    }
  });

  const syncAllCustom = () => {
    for (const mat of customMaterials) {
      syncCustomShaderFromBundle(mat, bundle.primary);
    }
  };

  bundle.update(project.material, lighting);
  bundle.setEnhancements(enhancements);
  syncAllCustom();

  resetRigToRest(rig);
  // Subtle natural arms-down stance so sleeves/torso/hands read clearly
  rig.bones['upperArm.L'].rotation.z = -0.14;
  rig.bones['upperArm.R'].rotation.z = 0.14;
  rig.bones['lowerArm.L'].rotation.x = -0.12;
  rig.bones['lowerArm.R'].rotation.x = -0.12;
  rig.rootGroup.updateMatrixWorld(true);
  rig.skeleton.update();

  return {
    rig,
    bundle,
    customMaterials,
    updateEnhancements(nextEnh) {
      bundle.setEnhancements(nextEnh);
      syncAllCustom();
    },
    updateLighting(nextProject, nextLighting) {
      bundle.update(nextProject.material, nextLighting);
      syncAllCustom();
    },
    getStats() {
      let drawCalls = 0;
      let triangles = 0;
      let outlineTriangles = 0;
      rig.rootGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.visible) {
          drawCalls += 1;
          const idx = obj.geometry.index;
          const count = idx ? idx.count / 3 : obj.geometry.getAttribute('position').count / 3;
          if (obj.userData.isOutline) {
            outlineTriangles += Math.round(count);
          } else {
            triangles += Math.round(count);
          }
        }
      });
      return { drawCalls, triangles, outlineTriangles };
    },
    dispose() {
      assembled.dispose();
      bundle.dispose();
    },
  };
}

function positionCameraForPreset(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls | null,
  rig: ReturnType<typeof createCanonicalRig>,
  camPreset: CameraPresetId,
): void {
  const box = new THREE.Box3().setFromObject(rig.rootGroup);
  const fullH = Math.max(1.2, box.max.y - box.min.y);
  const centerY = (box.min.y + box.max.y) * 0.5;
  const headPos = new THREE.Vector3();
  rig.bones.head.getWorldPosition(headPos);
  const chestPos = new THREE.Vector3();
  rig.bones.chest.getWorldPosition(chestPos);

  let pos: [number, number, number];
  let target: [number, number, number];

  if (camPreset === 'closeup_face') {
    // Frame full head (hair crown through chin, neck, and upper bodice)
    const y = headPos.y - 0.02;
    pos = [0.34, y + 0.06, 0.96];
    target = [0, y, 0];
  } else if (camPreset === 'closeup_cloth') {
    const y = chestPos.y - 0.14;
    pos = [0.46, y + 0.08, 1.12];
    target = [0, y, 0];
  } else if (camPreset === 'three_quarter') {
    // Full-body 3/4 view for Clay, Doll seams, and Painterly inspection
    pos = [1.12, centerY + 0.14, 2.55];
    target = [0, centerY, 0];
  } else {
    // ~150-170 px character height at 360px panel height (fov 34 deg)
    const dist = (fullH / 0.43) / (2 * Math.tan(THREE.MathUtils.degToRad(17)));
    const scale = dist / 6.35;
    pos = [2.6 * scale, 2.2 * scale, 5.7 * scale];
    target = [0, centerY, 0];
  }

  camera.position.set(...pos);
  if (controls) {
    controls.target.set(...target);
    controls.update();
  } else {
    camera.lookAt(...target);
  }
  camera.updateMatrixWorld(true);
}

function measureProjectedHeightPx(
  root: THREE.Object3D,
  camera: THREE.PerspectiveCamera,
  heightPx: number,
): number {
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return 0;
  const minP = new THREE.Vector3(0, box.min.y, 0).project(camera);
  const maxP = new THREE.Vector3(0, box.max.y, 0).project(camera);
  return Math.round(Math.abs(maxP.y - minP.y) * 0.5 * heightPx);
}

interface SheetPanelSpec {
  title: string;
  subtitle: string;
  preset: PresetId;
  lighting: ViewportLightingMode;
  camera: CameraPresetId;
  enhancements: StylizedMaterialEnhancements;
}

function getSheetConfig(sheet: SheetId): {
  cols: number;
  panelW: number;
  panelH: number;
  panels: SheetPanelSpec[];
} {
  if (sheet === 'isolation') {
    return {
      cols: 5,
      panelW: 280,
      panelH: 400,
      panels: [
        {
          title: '1. Baseline',
          subtitle: 'Duchess · Dusk · 0/0/0',
          preset: 'duchess',
          lighting: 'dusk_arena',
          camera: 'closeup_face',
          enhancements: { warmSkinShadow: 0, darkClothReadability: 0, selectiveOutlines: 0 },
        },
        {
          title: '2. +Warm Skin',
          subtitle: 'warmSkinShadow = 1',
          preset: 'duchess',
          lighting: 'dusk_arena',
          camera: 'closeup_face',
          enhancements: { warmSkinShadow: 1, darkClothReadability: 0, selectiveOutlines: 0 },
        },
        {
          title: '3. +Dark Cloth',
          subtitle: 'darkClothReadability = 1',
          preset: 'duchess',
          lighting: 'dusk_arena',
          camera: 'closeup_face',
          enhancements: { warmSkinShadow: 0, darkClothReadability: 1, selectiveOutlines: 0 },
        },
        {
          title: '4. +Selective Outlines',
          subtitle: 'selectiveOutlines = 1',
          preset: 'duchess',
          lighting: 'dusk_arena',
          camera: 'closeup_face',
          enhancements: { warmSkinShadow: 0, darkClothReadability: 0, selectiveOutlines: 1 },
        },
        {
          title: '5. Combined (1+2+3)',
          subtitle: 'All 3 Active',
          preset: 'duchess',
          lighting: 'dusk_arena',
          camera: 'closeup_face',
          enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
        },
      ],
    };
  }
  if (sheet === 'duchess_light_scale') {
    return {
      cols: 4,
      panelW: 320,
      panelH: 360,
      panels: [
        {
          title: 'Daylight Close-Up · Base',
          subtitle: 'Midnight Duchess · 0/0/0',
          preset: 'duchess',
          lighting: 'sunlit_field',
          camera: 'closeup_face',
          enhancements: { warmSkinShadow: 0, darkClothReadability: 0, selectiveOutlines: 0 },
        },
        {
          title: 'Daylight Close-Up · Combined',
          subtitle: 'Midnight Duchess · 1/1/1',
          preset: 'duchess',
          lighting: 'sunlit_field',
          camera: 'closeup_face',
          enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
        },
        {
          title: 'Dusk ~150px · Base',
          subtitle: 'Gameplay Scale · 0/0/0',
          preset: 'duchess',
          lighting: 'dusk_arena',
          camera: 'gameplay_150',
          enhancements: { warmSkinShadow: 0, darkClothReadability: 0, selectiveOutlines: 0 },
        },
        {
          title: 'Dusk ~150px · Combined',
          subtitle: 'Gameplay Scale · 1/1/1',
          preset: 'duchess',
          lighting: 'dusk_arena',
          camera: 'gameplay_150',
          enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
        },
      ],
    };
  }
  if (sheet === 'duchess_cloth') {
    return {
      cols: 4,
      panelW: 320,
      panelH: 400,
      panels: [
        {
          title: 'Dusk Cloth · Base',
          subtitle: 'Midnight Duchess · 0/0/0',
          preset: 'duchess',
          lighting: 'dusk_arena',
          camera: 'closeup_cloth',
          enhancements: { warmSkinShadow: 0, darkClothReadability: 0, selectiveOutlines: 0 },
        },
        {
          title: 'Dusk Cloth · +DarkCloth',
          subtitle: 'darkClothReadability = 1',
          preset: 'duchess',
          lighting: 'dusk_arena',
          camera: 'closeup_cloth',
          enhancements: { warmSkinShadow: 0, darkClothReadability: 1, selectiveOutlines: 0 },
        },
        {
          title: 'Dusk Cloth · Combined',
          subtitle: '1/1/1 · Dusk Arena',
          preset: 'duchess',
          lighting: 'dusk_arena',
          camera: 'closeup_cloth',
          enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
        },
        {
          title: 'Daylight Cloth · Combined',
          subtitle: '1/1/1 · Daylight',
          preset: 'duchess',
          lighting: 'sunlit_field',
          camera: 'closeup_cloth',
          enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
        },
      ],
    };
  }
  if (sheet === 'skin_tones') {
    return {
      cols: 3,
      panelW: 340,
      panelH: 360,
      panels: [
        {
          title: 'Regular Human · Dusk Base',
          subtitle: 'Mid/Warm Skin · 0/0/0',
          preset: 'regular',
          lighting: 'dusk_arena',
          camera: 'closeup_face',
          enhancements: { warmSkinShadow: 0, darkClothReadability: 0, selectiveOutlines: 0 },
        },
        {
          title: 'Regular Human · Dusk Combined',
          subtitle: 'Mid/Warm Skin · 1/1/1',
          preset: 'regular',
          lighting: 'dusk_arena',
          camera: 'closeup_face',
          enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
        },
        {
          title: 'Regular Human · Daylight Combined',
          subtitle: 'Mid/Warm Skin · 1/1/1',
          preset: 'regular',
          lighting: 'sunlit_field',
          camera: 'closeup_face',
          enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
        },
        {
          title: 'Dark Skin · Dusk Base',
          subtitle: '#684331 Skin · 0/0/0',
          preset: 'dark_skin',
          lighting: 'dusk_arena',
          camera: 'closeup_face',
          enhancements: { warmSkinShadow: 0, darkClothReadability: 0, selectiveOutlines: 0 },
        },
        {
          title: 'Dark Skin · Dusk Combined',
          subtitle: '#684331 Skin · 1/1/1',
          preset: 'dark_skin',
          lighting: 'dusk_arena',
          camera: 'closeup_face',
          enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
        },
        {
          title: 'Dark Skin · Daylight Combined',
          subtitle: '#684331 Skin · 1/1/1',
          preset: 'dark_skin',
          lighting: 'sunlit_field',
          camera: 'closeup_face',
          enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
        },
      ],
    };
  }
  if (sheet === 'gameplay_skins') {
    return {
      cols: 4,
      panelW: 300,
      panelH: 360,
      panels: [
        {
          title: 'Regular · Daylight Base',
          subtitle: '~150px Gameplay · 0/0/0',
          preset: 'regular',
          lighting: 'sunlit_field',
          camera: 'gameplay_150',
          enhancements: { warmSkinShadow: 0, darkClothReadability: 0, selectiveOutlines: 0 },
        },
        {
          title: 'Regular · Daylight Combined',
          subtitle: '~150px Gameplay · 1/1/1',
          preset: 'regular',
          lighting: 'sunlit_field',
          camera: 'gameplay_150',
          enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
        },
        {
          title: 'Dark Skin · Dusk Base',
          subtitle: '~150px Gameplay · 0/0/0',
          preset: 'dark_skin',
          lighting: 'dusk_arena',
          camera: 'gameplay_150',
          enhancements: { warmSkinShadow: 0, darkClothReadability: 0, selectiveOutlines: 0 },
        },
        {
          title: 'Dark Skin · Dusk Combined',
          subtitle: '~150px Gameplay · 1/1/1',
          preset: 'dark_skin',
          lighting: 'dusk_arena',
          camera: 'gameplay_150',
          enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
        },
      ],
    };
  }
  return {
    cols: 4,
    panelW: 310,
    panelH: 390,
    panels: [
      {
        title: 'Duchess Clay · Base',
        subtitle: 'neutral_clay · 0/0/0',
        preset: 'duchess',
        lighting: 'neutral_clay',
        camera: 'three_quarter',
        enhancements: { warmSkinShadow: 0, darkClothReadability: 0, selectiveOutlines: 0 },
      },
      {
        title: 'Duchess Clay · Combined',
        subtitle: 'neutral_clay · 1/1/1 (must match)',
        preset: 'duchess',
        lighting: 'neutral_clay',
        camera: 'three_quarter',
        enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
      },
      {
        title: 'Doll · Dusk Combined',
        subtitle: 'Intentional seams intact',
        preset: 'doll',
        lighting: 'dusk_arena',
        camera: 'three_quarter',
        enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
      },
      {
        title: 'Duchess Painterly · Combined',
        subtitle: 'painterly_anime unaffected',
        preset: 'duchess_painterly',
        lighting: 'sunlit_field',
        camera: 'three_quarter',
        enhancements: { warmSkinShadow: 1, darkClothReadability: 1, selectiveOutlines: 1 },
      },
    ],
  };
}

const root = document.querySelector<HTMLDivElement>('#material-preview-root')!;
const params = new URLSearchParams(window.location.search);
const sheetParam = params.get('sheet') as SheetId | null;

if (sheetParam) {
  renderSheetMode(sheetParam);
} else {
  renderInteractiveMode();
}

function renderSheetMode(sheet: SheetId) {
  const cfg = getSheetConfig(sheet);
  const rows = Math.ceil(cfg.panels.length / cfg.cols);
  const headerH = 44;
  const totalW = cfg.cols * cfg.panelW;
  const totalH = rows * (cfg.panelH + headerH);

  root.innerHTML = `
    <div class="sheet-wrap">
      <canvas id="sheet-canvas" class="sheet-canvas" width="${totalW}" height="${totalH}"></canvas>
      <div id="sheet-meta" class="sheet-meta">Rendering ${sheet}...</div>
    </div>
  `;

  const outCanvas = root.querySelector<HTMLCanvasElement>('#sheet-canvas')!;
  const metaEl = root.querySelector<HTMLDivElement>('#sheet-meta')!;
  const ctx = outCanvas.getContext('2d')!;

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(cfg.panelW, cfg.panelH, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, cfg.panelW / cfg.panelH, 0.05, 50);
  const grid = new THREE.GridHelper(4, 16, 0x334155, 0x1f2733);
  scene.add(grid);

  const backdropCache = new Map<ViewportLightingMode, THREE.Texture>();
  const statsLines: string[] = [];

  for (let i = 0; i < cfg.panels.length; i++) {
    const panel = cfg.panels[i];
    const col = i % cfg.cols;
    const row = Math.floor(i / cfg.cols);
    const ox = col * cfg.panelW;
    const oy = row * (cfg.panelH + headerH);

    if (!backdropCache.has(panel.lighting)) {
      backdropCache.set(panel.lighting, createBackdropTexture(panel.lighting));
    }
    scene.background = backdropCache.get(panel.lighting)!;

    const actor = createHarnessActor(panel.preset, panel.lighting, panel.enhancements);
    scene.add(actor.rig.rootGroup);
    positionCameraForPreset(camera, null, actor.rig, panel.camera);
    const projH = measureProjectedHeightPx(actor.rig.rootGroup, camera, cfg.panelH);
    const st = actor.getStats();

    renderer.render(scene, camera);

    ctx.fillStyle = '#151922';
    ctx.fillRect(ox, oy, cfg.panelW, headerH);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(panel.title, ox + 10, oy + 18);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px ui-monospace, monospace';
    ctx.fillText(`${panel.subtitle} · h≈${projH}px`, ox + 10, oy + 34);

    ctx.drawImage(renderer.domElement, ox, oy + headerH, cfg.panelW, cfg.panelH);
    ctx.strokeStyle = '#2b3340';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox + 0.5, oy + 0.5, cfg.panelW - 1, cfg.panelH + headerH - 1);

    statsLines.push(
      `${panel.title}: drawCalls=${st.drawCalls}, tris=${st.triangles}, outlineTris=${st.outlineTriangles}, charH=${projH}px`,
    );

    scene.remove(actor.rig.rootGroup);
    actor.dispose();
  }

  for (const tex of backdropCache.values()) tex.dispose();
  renderer.dispose();
  metaEl.textContent = `Sheet=${sheet} | ${statsLines[0] ?? ''}`;
  document.body.dataset.ready = 'true';
  document.body.dataset.sheet = sheet;
  document.body.dataset.stats = statsLines.join(' || ');
}

function renderInteractiveMode() {
  let preset: PresetId = (params.get('preset') as PresetId) || 'duchess';
  let lighting: ViewportLightingMode = (params.get('lighting') as ViewportLightingMode) || 'dusk_arena';
  let camPreset: CameraPresetId = (params.get('camera') as CameraPresetId) || 'closeup_face';
  let enhancements: StylizedMaterialEnhancements = {
    warmSkinShadow: params.get('skin') === '0' ? 0 : 1,
    darkClothReadability: params.get('cloth') === '0' ? 0 : 1,
    selectiveOutlines: params.get('outline') === '0' ? 0 : 1,
  };

  root.innerHTML = `
    <div class="shell">
      <div class="toolbar">
        <label>Preset
          <select id="sel-preset">
            <option value="duchess">Midnight Duchess</option>
            <option value="regular">Regular Human</option>
            <option value="dark_skin">Dark Skin Human</option>
            <option value="doll">Doll (Seams Check)</option>
            <option value="duchess_painterly">Duchess (Painterly)</option>
          </select>
        </label>
        <label>Lighting
          <select id="sel-lighting">
            <option value="dusk_arena">Dusk Arena</option>
            <option value="sunlit_field">Daylight</option>
            <option value="neutral_clay">Clay</option>
          </select>
        </label>
        <label>Camera
          <select id="sel-cam">
            <option value="closeup_face">Face Close-Up</option>
            <option value="closeup_cloth">Cloth Close-Up</option>
            <option value="three_quarter">3/4 Full</option>
            <option value="gameplay_150">~150px Gameplay</option>
          </select>
        </label>
        <label><input type="checkbox" id="chk-skin" /> Warm Skin Shadow</label>
        <label><input type="checkbox" id="chk-cloth" /> Dark Cloth Readability</label>
        <label><input type="checkbox" id="chk-outline" /> Selective Outlines</label>
        <button id="btn-reset">All Off (Base)</button>
        <button id="btn-all">All On</button>
        <span id="stat-info" style="margin-left:auto;color:#94a3b8;"></span>
      </div>
      <div class="viewport">
        <div class="badge" id="badge"></div>
      </div>
    </div>
  `;

  const viewportEl = root.querySelector<HTMLElement>('.viewport')!;
  const badgeEl = root.querySelector<HTMLElement>('#badge')!;
  const statEl = root.querySelector<HTMLElement>('#stat-info')!;
  const selPreset = root.querySelector<HTMLSelectElement>('#sel-preset')!;
  const selLighting = root.querySelector<HTMLSelectElement>('#sel-lighting')!;
  const selCam = root.querySelector<HTMLSelectElement>('#sel-cam')!;
  const chkSkin = root.querySelector<HTMLInputElement>('#chk-skin')!;
  const chkCloth = root.querySelector<HTMLInputElement>('#chk-cloth')!;
  const chkOutline = root.querySelector<HTMLInputElement>('#chk-outline')!;

  selPreset.value = preset;
  selLighting.value = lighting;
  selCam.value = camPreset;
  chkSkin.checked = (enhancements.warmSkinShadow ?? 0) > 0.5;
  chkCloth.checked = (enhancements.darkClothReadability ?? 0) > 0.5;
  chkOutline.checked = (enhancements.selectiveOutlines ?? 0) > 0.5;

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  viewportEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 50);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  const grid = new THREE.GridHelper(4, 16, 0x334155, 0x1f2733);
  scene.add(grid);

  let currentActor: HarnessActor | null = null;
  let currentBg: THREE.Texture | null = null;

  function rebuild() {
    if (currentActor) {
      scene.remove(currentActor.rig.rootGroup);
      currentActor.dispose();
    }
    if (currentBg) currentBg.dispose();
    currentBg = createBackdropTexture(lighting);
    scene.background = currentBg;

    currentActor = createHarnessActor(preset, lighting, enhancements);
    scene.add(currentActor.rig.rootGroup);
    positionCameraForPreset(camera, controls, currentActor.rig, camPreset);
    updateBadge();
  }

  function updateBadge() {
    if (!currentActor) return;
    const st = currentActor.getStats();
    statEl.textContent = `Meshes/Draws: ${st.drawCalls} · Base Tris: ${st.triangles} · Outline Tris: ${st.outlineTriangles}`;
    badgeEl.textContent = `${preset} · ${lighting} · ${camPreset} · skin=${enhancements.warmSkinShadow} cloth=${enhancements.darkClothReadability} outline=${enhancements.selectiveOutlines}`;
  }

  function syncEnh() {
    enhancements = {
      warmSkinShadow: chkSkin.checked ? 1 : 0,
      darkClothReadability: chkCloth.checked ? 1 : 0,
      selectiveOutlines: chkOutline.checked ? 1 : 0,
    };
    currentActor?.updateEnhancements(enhancements);
    updateBadge();
  }

  function resize() {
    const w = viewportEl.clientWidth || 960;
    const h = viewportEl.clientHeight || 640;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  window.addEventListener('resize', resize);
  selPreset.addEventListener('change', () => { preset = selPreset.value as PresetId; rebuild(); });
  selLighting.addEventListener('change', () => {
    lighting = selLighting.value as ViewportLightingMode;
    if (currentBg) currentBg.dispose();
    currentBg = createBackdropTexture(lighting);
    scene.background = currentBg;
    currentActor?.updateLighting(buildProject(preset), lighting);
    updateBadge();
  });
  selCam.addEventListener('change', () => {
    camPreset = selCam.value as CameraPresetId;
    if (currentActor) positionCameraForPreset(camera, controls, currentActor.rig, camPreset);
    updateBadge();
  });
  chkSkin.addEventListener('change', syncEnh);
  chkCloth.addEventListener('change', syncEnh);
  chkOutline.addEventListener('change', syncEnh);
  root.querySelector('#btn-reset')!.addEventListener('click', () => {
    chkSkin.checked = false;
    chkCloth.checked = false;
    chkOutline.checked = false;
    syncEnh();
  });
  root.querySelector('#btn-all')!.addEventListener('click', () => {
    chkSkin.checked = true;
    chkCloth.checked = true;
    chkOutline.checked = true;
    syncEnh();
  });

  resize();
  rebuild();
  document.body.dataset.ready = 'true';

  function tick() {
    requestAnimationFrame(tick);
    renderer.render(scene, camera);
  }
  tick();
}
