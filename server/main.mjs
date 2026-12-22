import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'vite';

/**
 * Standalone launcher for the Wrench authoritative multiplayer server + static player host.
 * Usage:
 *   node server/main.mjs [--port 8787] [--db ./data/wrench.sqlite] [--static ./dist-player]
 */
const args = process.argv.slice(2);
function getArg(flag, fallback) {
  const idx = args.indexOf(flag);
  if (idx >= 0 && args[idx + 1]) return args[idx + 1];
  return fallback;
}

const rootDir = process.cwd();
const port = Number(getArg('--port', process.env.PORT ?? '8787'));
const host = String(getArg('--host', process.env.HOST ?? '127.0.0.1'));
const dbPath = path.resolve(rootDir, getArg('--db', process.env.WRENCH_DB_PATH ?? 'data/wrench.sqlite'));
const staticDir = path.resolve(rootDir, getArg('--static', process.env.WRENCH_STATIC_DIR ?? 'dist-player'));
const backupOnly = args.includes('--backup');
const backupTarget = getArg('--backup-to', `${dbPath}.bak`);

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

let buildPin = process.env.WRENCH_BUILD_PIN ?? 'dev-local';
let generatorVersion = '0.1.0';
const manifestPath = path.join(staticDir, 'manifest.json');
if (fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  buildPin = String(manifest.buildId ?? buildPin);
  generatorVersion = String(manifest.generatorVersion ?? generatorVersion);
}

// Compile server/roomServer.ts into a temp ESM bundle (keeps server deps outside browser dist-player).
const tmpOut = path.join(rootDir, '.tmp-server-dist');
await build({
  root: rootDir,
  publicDir: false,
  logLevel: 'silent',
  build: {
    ssr: path.resolve(rootDir, 'server/roomServer.ts'),
    outDir: tmpOut,
    emptyOutDir: true,
    rollupOptions: {
      external: ['node:http', 'node:crypto', 'node:fs', 'node:path', 'node:perf_hooks', 'node:module', 'node:sqlite', 'zod'],
      output: { format: 'es', entryFileNames: 'roomServer.mjs' },
    },
  },
});

const { startRoomServer } = await import(new URL(`file://${path.resolve(tmpOut, 'roomServer.mjs').replaceAll('\\', '/')}`).href);

const running = await startRoomServer({
  port,
  host,
  dbPath,
  buildPin,
  generatorVersion,
  staticDir: fs.existsSync(staticDir) ? staticDir : undefined,
  availableZones: ['hub', 'action_yard', 'duel_ring', 'crypt_hall', 'high_road', 'circuit_loop'],
});

if (backupOnly) {
  running.store.backupTo(path.resolve(rootDir, backupTarget));
  console.log(`[wrench-server] Backup written to ${backupTarget}`);
  await running.close();
  process.exit(0);
}

console.log(`[wrench-server] Ready at ${running.url} (ws: ${running.wsUrl}, buildPin: ${buildPin}, db: ${dbPath})`);

const shutdown = async (signal) => {
  console.log(`[wrench-server] Received ${signal}, shutting down cleanly...`);
  await running.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
