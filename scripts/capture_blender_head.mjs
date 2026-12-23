// Capture Blender CC0 head + neck seam + planar mode + Darkness_Shibu CC0 hair renders via headless Edge CDP
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.argv[2] || 'renders_blender_head');
const PORT = 9231;
const URL_BASE = 'http://127.0.0.1:5199/vesper-preview.html?headless=1';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const SHOTS = [
  { name: 'generic_front', view: 'vesper_ref_pose', opts: { headPreset: 'generic', hairSource: 'off' } },
  { name: 'generic_face_closeup', view: 'vesper_face_closeup', opts: { headPreset: 'generic', hairSource: 'off' } },
  { name: 'generic_34', view: 'vesper_three_quarter', opts: { headPreset: 'generic', hairSource: 'off' } },
  { name: 'generic_profile', view: 'vesper_profile', opts: { headPreset: 'generic', hairSource: 'off' } },
  { name: 'generic_rear', view: 'vesper_rear', opts: { headPreset: 'generic', hairSource: 'off' } },
  { name: 'generic_clay_face', view: 'vesper_clay_face', opts: { headPreset: 'generic', hairSource: 'off' } },
  { name: 'generic_neck_hair_angle', view: 'vesper_hair_closeup', opts: { headPreset: 'generic', hairSource: 'off' } },
  { name: 'planar_clay_face', view: 'vesper_clay_face', opts: { headPreset: 'planar', hairSource: 'off' } },
  { name: 'planar_face_closeup', view: 'vesper_face_closeup', opts: { headPreset: 'planar', hairSource: 'off' } },
  { name: 'shibu_front', view: 'vesper_ref_pose', opts: { headPreset: 'generic', hairSource: 'shibu_cc0' } },
  { name: 'shibu_face_closeup', view: 'vesper_face_closeup', opts: { headPreset: 'generic', hairSource: 'shibu_cc0' } },
  { name: 'shibu_profile', view: 'vesper_profile', opts: { headPreset: 'generic', hairSource: 'shibu_cc0' } },
  { name: 'shibu_34', view: 'vesper_three_quarter', opts: { headPreset: 'generic', hairSource: 'shibu_cc0' } },
  { name: 'shibu_rear', view: 'vesper_rear', opts: { headPreset: 'generic', hairSource: 'shibu_cc0' } },
  { name: 'shibu_hair_closeup', view: 'vesper_hair_closeup', opts: { headPreset: 'generic', hairSource: 'shibu_cc0' } },
];

fs.mkdirSync(OUT_DIR, { recursive: true });
async function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function main() {
  const userDir = path.join(OUT_DIR, '_edge_profile');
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
    URL_BASE,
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
    if (!wsUrl) throw new Error('Could not connect to headless Edge CDP');

    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 1;
    const pending = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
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
    const evalJs = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ': ' + JSON.stringify(r.exceptionDetails.exception?.description || ''));
      return r.result?.value;
    };

    const consoleErrors = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
      }
    });
    await send('Runtime.enable');

    let ready = false;
    for (let i = 0; i < 80; i++) {
      ready = await evalJs('Boolean(window.__VESPER_LAB__ && window.__VESPER_LAB__.ready)').catch(() => false);
      if (ready) break;
      await sleep(250);
    }
    if (!ready) throw new Error('__VESPER_LAB__ never became ready');

    for (const s of SHOTS) {
      await evalJs(`window.__VESPER_LAB__.setOptions(${JSON.stringify(s.opts)}).then(() => window.__VESPER_LAB__.setView(${JSON.stringify(s.view)}))`);
      await sleep(180);
      const stats = await evalJs('window.__VESPER_LAB__.getStats()');
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const file = path.join(OUT_DIR, `${s.name}.png`);
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      console.log(`[capture] ${s.name}: ${JSON.stringify(stats)}`);
    }
    if (consoleErrors.length) {
      console.log('[console errors]', consoleErrors);
    }
    ws.close();
  } finally {
    proc.kill('SIGKILL');
    try { fs.rmSync(path.join(OUT_DIR, '_edge_profile'), { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
