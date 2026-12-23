// Real-WebGL headless Edge capture script using CDP (zero extra npm deps!)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.argv[2] || 'renders_v6');
const PORT = 9229;
const URL_BASE = 'http://127.0.0.1:5199/vesper-preview.html?headless=1';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const VIEWS = [
  'vesper_ref_pose',
  'vesper_three_quarter',
  'vesper_profile',
  'vesper_rear',
  'vesper_face_closeup',
  'vesper_hair_closeup',
  'vesper_clay_face',
  'vesper_clay_body_naked',
  'vesper_lod_retro',
  'vesper_lod_low',
  'vesper_lod_mid',
  'vesper_lod_base',
  'vesper_lod_cc1',
  'vesper_walk_pose',
  'vesper_gameplay_dist',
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
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
      return r.result?.value;
    };

    // Wait for __VESPER_LAB__.ready
    for (let i = 0; i < 80; i++) {
      const ready = await evalJs('Boolean(window.__VESPER_LAB__ && window.__VESPER_LAB__.ready)').catch(() => false);
      if (ready) break;
      await sleep(250);
    }

    for (const v of VIEWS) {
      await evalJs(`window.__VESPER_LAB__.setView(${JSON.stringify(v)})`);
      await sleep(160);
      const stats = await evalJs('window.__VESPER_LAB__.getStats()');
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const file = path.join(OUT_DIR, `${v}.png`);
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      console.log(`[capture] ${v}: ${JSON.stringify(stats)}`);
    }
    ws.close();
  } finally {
    proc.kill('SIGKILL');
    try { fs.rmSync(path.join(OUT_DIR, '_edge_profile'), { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
