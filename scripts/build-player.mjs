import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { build } from 'vite';

const rootDir = process.cwd();
const outDir = path.resolve(rootDir, 'dist-player');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const generatorVersion = String(pkg.version ?? '0.0.0');

function collectFiles(baseDir, currentDir = baseDir) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(baseDir, fullPath));
    } else if (entry.isFile()) {
      const relPath = path.relative(baseDir, fullPath).replaceAll('\\', '/');
      if (relPath !== 'manifest.json') {
        results.push({ fullPath, relPath });
      }
    }
  }
  return results;
}

await build({
  configFile: path.resolve(rootDir, 'vite.player.config.ts'),
});

// Emit dist-player/project.pack.json from the live procedural referenceProject source.
const tmpPackDir = path.join(rootDir, '.tmp-pack-dist');
try {
  await build({
    root: rootDir,
    publicDir: false,
    logLevel: 'silent',
    build: {
      ssr: path.resolve(rootDir, 'src/engine/project/referenceProject.ts'),
      outDir: tmpPackDir,
      emptyOutDir: true,
      rollupOptions: {
        external: ['zod', 'three'],
        output: { format: 'es', entryFileNames: 'referenceProject.mjs', inlineDynamicImports: true },
      },
    },
  });
  const mod = await import(pathToFileURL(path.join(tmpPackDir, 'referenceProject.mjs')).href);
  const project = mod.createReferenceShowcaseProject(1337);
  fs.writeFileSync(
    path.join(outDir, 'project.pack.json'),
    JSON.stringify(project),
    'utf8',
  );
  console.log(`[build-player] Wrote dist-player/project.pack.json (${fs.statSync(path.join(outDir, 'project.pack.json')).size} bytes raw)`);
} finally {
  fs.rmSync(tmpPackDir, { recursive: true, force: true });
}

const files = collectFiles(outDir).sort((a, b) => a.relPath.localeCompare(b.relPath));

let rawTotalBytes = 0;
let totalRequiredBytes = 0;
const packs = [];

const buildHash = crypto.createHash('sha256');
buildHash.update(generatorVersion);

for (const { fullPath, relPath } of files) {
  const buffer = fs.readFileSync(fullPath);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const rawBytes = buffer.length;
  const gzipBytes = zlib.gzipSync(buffer).length;

  rawTotalBytes += rawBytes;
  totalRequiredBytes += gzipBytes;
  buildHash.update(`${relPath}:${sha256}`);

  packs.push({
    path: relPath,
    sha256,
    rawBytes,
    gzipBytes,
  });
}

const buildId = buildHash.digest('hex').slice(0, 16);

const manifest = {
  buildId,
  generatorVersion,
  totalRequiredBytes,
  rawTotalBytes,
  packs,
  proceduralOnly: true,
  notices: [
    'Built strictly from procedural runtime sources with publicDir disabled.',
    'No external meshes, images, audio, video, or font assets are bundled.',
  ],
};

fs.writeFileSync(
  path.join(outDir, 'manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n',
  'utf8'
);

console.log(
  `[build-player] Wrote dist-player/manifest.json (buildId=${buildId}, packs=${packs.length}, gzip=${totalRequiredBytes}, raw=${rawTotalBytes})`
);
