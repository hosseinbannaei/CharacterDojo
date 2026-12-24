// Comprehensive real-WebGL showcase capture for HairMesh v3 + Shaders + Patterns + Studio Lighting + Head/Body
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.argv[2] || 'renders_showcase');
const PORT = 9237;
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const HM_SHOTS = [
  { name: 'hm_vesper_bob_front', cam: 'front', state: { preset: 'vesper_bob', viewMode: 'baked', shadeMode: 'noir', lighting: 'sculpt_studio', shader: 'noir_porcelain', pattern: 'none' } },
  { name: 'hm_vesper_bob_34', cam: 'three_quarter', state: { preset: 'vesper_bob', viewMode: 'baked', shadeMode: 'noir', lighting: 'sculpt_studio', shader: 'noir_porcelain', pattern: 'none' } },
  { name: 'hm_vesper_bob_top', cam: 'top', state: { preset: 'vesper_bob', viewMode: 'baked', shadeMode: 'noir', lighting: 'sculpt_studio', shader: 'noir_porcelain', pattern: 'none' } },
  { name: 'hm_side_bob_34', cam: 'three_quarter', state: { preset: 'swept_side_bob', viewMode: 'baked', shadeMode: 'noir', lighting: 'midnight_noir', shader: 'ink_crosshatch', pattern: 'crosshatch', patternStrength: 0.45 } },
  { name: 'hm_twin_tails_34', cam: 'three_quarter', state: { preset: 'twin_tails', viewMode: 'baked', shadeMode: 'noir', lighting: 'golden_editorial', shader: 'anime_cel', pattern: 'none' } },
];

const mkShader = (preset, pattern = 'none', extra = {}) => ({
  preset, pattern, patternColor: '#111622', patternScale: 10, patternStrength: 0.45,
  outlineStrength: 0.35, ditherStrength: 0, rimColor: '#67e8f9', rimIntensity: 1.15,
  roughness: 0.46, toonBands: 3, ...extra,
});

const VESPER_SHOTS = [
  { name: 'v_sculpt_hairmesh', view: 'vesper_ref_pose', opts: { studioLighting: 'sculpt_studio', hairSource: 'hairmesh', headPreset: 'generic', useCustomShaders: false, bodyPreset: 'vesper' } },
  { name: 'v_face_hairmesh', view: 'vesper_face_closeup', opts: { studioLighting: 'sculpt_studio', hairSource: 'hairmesh', headPreset: 'generic', useCustomShaders: false } },
  { name: 'v_face_shibu_capped', view: 'vesper_face_closeup', opts: { studioLighting: 'sculpt_studio', hairSource: 'shibu_cc0', headPreset: 'generic', useCustomShaders: false } },
  { name: 'v_ink_crosshatch', view: 'vesper_face_closeup', opts: {
    studioLighting: 'midnight_noir', hairSource: 'hairmesh_side', headPreset: 'generic', detailLevel: 0.5, lowPolyFaceting: 0.1, bodyPreset: 'vesper', useCustomShaders: true,
    partShaders: {
      body: mkShader('ink_crosshatch', 'none', { rimColor: '#f43f5e', outlineStrength: 0.55 }),
      head: mkShader('ink_crosshatch', 'none', { rimColor: '#f43f5e', outlineStrength: 0.55 }),
      hair: mkShader('ink_crosshatch', 'none', { rimColor: '#38bdf8', outlineStrength: 0.42 }),
    },
  }},
  { name: 'v_anime_cel', view: 'vesper_face_closeup', opts: {
    studioLighting: 'golden_editorial', hairSource: 'hairmesh', headPreset: 'generic', detailLevel: 0.5, lowPolyFaceting: 0.05, bodyPreset: 'vesper', useCustomShaders: true,
    partShaders: {
      body: mkShader('anime_cel', 'none', { rimColor: '#fde68a', toonBands: 2, outlineStrength: 0.35 }),
      head: mkShader('anime_cel', 'none', { rimColor: '#fde68a', toonBands: 2, outlineStrength: 0.35 }),
      hair: mkShader('anime_cel', 'gradient_band', { rimColor: '#fef3c7', patternColor: '#334155', patternStrength: 0.25 }),
    },
  }},
  { name: 'v_retro_ps1_zebra', view: 'vesper_ref_pose', opts: {
    studioLighting: 'clay_studio', hairSource: 'hairmesh_twins', headPreset: 'planar', detailLevel: 0.08, lowPolyFaceting: 0.85, bodyPreset: 'retro_low', useCustomShaders: true,
    partShaders: {
      body: mkShader('retro_ps1', 'zebra_stripes', { ditherStrength: 0.55, patternColor: '#0f172a', patternScale: 12, patternStrength: 0.55 }),
      head: mkShader('retro_ps1', 'none', { ditherStrength: 0.45, outlineStrength: 0.25 }),
      hair: mkShader('retro_ps1', 'halftone_dots', { ditherStrength: 0.45, patternColor: '#38bdf8', patternStrength: 0.3 }),
    },
  }},
  { name: 'v_graphic_shadow', view: 'vesper_three_quarter', opts: {
    studioLighting: 'graphic_shadow', hairSource: 'hairmesh_side', headPreset: 'planar', detailLevel: 0.5, lowPolyFaceting: 0.35, bodyPreset: 'vesper', useCustomShaders: true,
    partShaders: {
      body: mkShader('graphic_shadow', 'halftone_dots', { rimColor: '#f43f5e', rimIntensity: 2.0, patternStrength: 0.45 }),
      head: mkShader('graphic_shadow', 'none', { rimColor: '#f43f5e', rimIntensity: 2.0 }),
      hair: mkShader('graphic_shadow', 'none', { rimColor: '#67e8f9', rimIntensity: 1.8 }),
    },
  }},
  { name: 'v_cyber_marble', view: 'vesper_three_quarter', opts: {
    studioLighting: 'sculpt_studio', hairSource: 'hairmesh', headPreset: 'generic', detailLevel: 0.5, lowPolyFaceting: 0.1, bodyPreset: 'vesper', useCustomShaders: true,
    partShaders: {
      body: mkShader('noir_porcelain', 'cyber_hex', { patternColor: '#38bdf8', patternScale: 14, patternStrength: 0.55 }),
      head: mkShader('noir_porcelain', 'marble_veins', { patternColor: '#64748b', patternScale: 6, patternStrength: 0.30 }),
      hair: mkShader('noir_porcelain', 'gradient_band', { patternColor: '#1e3a8a', patternStrength: 0.35 }),
    },
  }},
];

fs.mkdirSync(OUT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function capturePage(url, globalName, shots, isVesper) {
  const userDir = path.join(OUT_DIR, `_edge_${isVesper ? 'v' : 'hm'}`);
  const proc = spawn(EDGE, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${userDir}`,
    '--window-size=1280,720',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--no-first-run',
    url,
  ], { stdio: 'ignore' });

  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      await sleep(300);
      try {
        const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        const list = await res.json();
        const page = list.find((p) => p.type === 'page' && p.url.includes('5199'));
        if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
      } catch {}
    }
    if (!wsUrl) throw new Error('Could not connect to Edge CDP for ' + url);

    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 1;
    const pending = new Map();
    const errors = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
      }
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const mid = id++;
      pending.set(mid, { resolve, reject });
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
    await send('Runtime.enable');

    const evalJs = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ': ' + JSON.stringify(r.exceptionDetails.exception?.description || ''));
      return r.result?.value;
    };

    let ready = false;
    for (let i = 0; i < 80; i++) {
      ready = await evalJs(`Boolean(window.${globalName} && window.${globalName}.ready)`).catch(() => false);
      if (ready) break;
      await sleep(250);
    }
    if (!ready) throw new Error(`${globalName} never became ready`);

    for (const s of shots) {
      if (isVesper) {
        await evalJs(`window.${globalName}.setOptions(${JSON.stringify(s.opts)}).then(() => window.${globalName}.setView(${JSON.stringify(s.view)}))`);
      } else {
        await evalJs(`window.${globalName}.setState(${JSON.stringify(s.state)}); window.${globalName}.setCamera(${JSON.stringify(s.cam)});`);
      }
      await sleep(220);
      const stats = await evalJs(`window.${globalName}.getStats()`);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT_DIR, `${s.name}.png`), Buffer.from(shot.data, 'base64'));
      console.log(`[capture] ${s.name}: ${JSON.stringify(stats)}`);
    }
    if (errors.length) console.log(`[console errors ${isVesper ? 'vesper' : 'hm'}]`, errors.slice(0, 6));
    ws.close();
  } finally {
    try { proc.kill('SIGKILL'); } catch {}
    await sleep(300);
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  }
}

async function main() {
  await capturePage('http://127.0.0.1:5199/hairmesh-preview.html?headless=1', '__HAIRMESH_LAB__', HM_SHOTS, false);
  await capturePage('http://127.0.0.1:5199/vesper-preview.html?headless=1', '__VESPER_LAB__', VESPER_SHOTS, true);
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
