// Real-WebGL headless Edge capture for HairMesh Studio
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.argv[2] || 'renders_hairmesh');
const PORT = 9233;
const URL_BASE = 'http://127.0.0.1:5199/hairmesh-preview.html?headless=1';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const SHOTS = [
  { name: '01_front_noir', cam: 'front', state: { viewMode: 'baked', shadeMode: 'noir', wireframe: false, headMode: 'generic' } },
  { name: '02_three_quarter_noir', cam: 'three_quarter', state: { viewMode: 'baked', shadeMode: 'noir', wireframe: false, headMode: 'generic' } },
  { name: '03_profile_noir', cam: 'profile', state: { viewMode: 'baked', shadeMode: 'noir', wireframe: false, headMode: 'generic' } },
  { name: '04_rear_noir', cam: 'rear', state: { viewMode: 'baked', shadeMode: 'noir', wireframe: false, headMode: 'generic' } },
  { name: '05_top_noir', cam: 'top', state: { viewMode: 'baked', shadeMode: 'noir', wireframe: false, headMode: 'generic' } },
  { name: '06_closeup_clay', cam: 'closeup', state: { viewMode: 'baked', shadeMode: 'clay', wireframe: false, headMode: 'generic' } },
  { name: '07_three_quarter_wire', cam: 'three_quarter', state: { viewMode: 'baked', shadeMode: 'clay', wireframe: true, headMode: 'generic' } },
  { name: '08_both_curves_overlay', cam: 'three_quarter', state: { viewMode: 'both', shadeMode: 'noir', wireframe: false, headMode: 'generic' } },
  { name: '09_planar_head_noir', cam: 'three_quarter', state: { viewMode: 'baked', shadeMode: 'noir', wireframe: false, headMode: 'planar' } },
];

fs.mkdirSync(OUT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    for (let i = 0; i < 60; i++) {
      ready = await evalJs('Boolean(window.__HAIRMESH_LAB__ && window.__HAIRMESH_LAB__.ready)').catch(() => false);
      if (ready) break;
      await sleep(250);
    }
    if (!ready) throw new Error('__HAIRMESH_LAB__ never became ready');

    for (const s of SHOTS) {
      await evalJs(`window.__HAIRMESH_LAB__.setState(${JSON.stringify(s.state)}); window.__HAIRMESH_LAB__.setCamera(${JSON.stringify(s.cam)});`);
      await sleep(160);
      const stats = await evalJs('window.__HAIRMESH_LAB__.getStats()');
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT_DIR, `${s.name}.png`), Buffer.from(shot.data, 'base64'));
      console.log(`[capture] ${s.name}: ${JSON.stringify(stats)}`);
    }
    if (errors.length) console.log('[console errors]', errors);
    ws.close();
  } finally {
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  }
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
