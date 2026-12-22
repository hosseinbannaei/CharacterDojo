import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const MAX_REQUIRED_BYTES = 50_000_000;

const FORBIDDEN_EXTENSIONS = [
  '.glb',
  '.gltf',
  '.fbx',
  '.obj',
  '.dae',
  '.bvh',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.mp3',
  '.wav',
  '.ogg',
  '.flac',
  '.m4a',
  '.mp4',
  '.webm',
  '.ttf',
  '.otf',
  '.woff',
  '.woff2',
];

const FORBIDDEN_PATTERNS = [
  'public/assets',
  'ArtReferences',
  'RetroStudy',
  'Humanoit',
  'data:image/',
  'data:audio/',
  'data:font/',
  'data:video/',
];

const TEXT_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.css', '.html', '.json', '.txt', '.svg']);

function collectFiles(rootDir, currentDir = rootDir) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(rootDir, fullPath));
    } else if (entry.isFile()) {
      const relPath = path.relative(rootDir, fullPath).replaceAll('\\', '/');
      results.push({ fullPath, relPath });
    }
  }
  return results;
}

const targetDir = path.resolve(process.cwd(), process.argv[2] ?? 'dist-player');

if (!fs.existsSync(targetDir)) {
  console.error(`[procedural-gate] Directory not found: ${targetDir}`);
  process.exit(1);
}

const files = collectFiles(targetDir);
const violations = [];
let totalGzipBytes = 0;

for (const { fullPath, relPath } of files) {
  const buffer = fs.readFileSync(fullPath);
  const gzipBytes = zlib.gzipSync(buffer).length;
  totalGzipBytes += gzipBytes;

  const lowerPath = relPath.toLowerCase();
  for (const ext of FORBIDDEN_EXTENSIONS) {
    if (lowerPath.endsWith(ext)) {
      violations.push(`Forbidden extension (${ext}): ${relPath}`);
      break;
    }
  }

  const ext = path.extname(lowerPath);
  const text = TEXT_EXTENSIONS.has(ext) ? buffer.toString('utf8') : undefined;
  for (const pattern of FORBIDDEN_PATTERNS) {
    if (relPath.includes(pattern)) {
      violations.push(`Forbidden path pattern (${pattern}): ${relPath}`);
    } else if (text && text.includes(pattern)) {
      violations.push(`Forbidden content pattern (${pattern}): ${relPath}`);
    }
  }
}

if (totalGzipBytes > MAX_REQUIRED_BYTES) {
  violations.push(
    `Total gzip size ${totalGzipBytes} exceeds MAX_REQUIRED_BYTES (${MAX_REQUIRED_BYTES})`
  );
}

if (violations.length > 0) {
  console.error('[procedural-gate] FAILED');
  for (const v of violations) {
    console.error(`  - ${v}`);
  }
  process.exit(1);
}

console.log(
  `[procedural-gate] OK: ${files.length} files, ${totalGzipBytes} gzip bytes (limit ${MAX_REQUIRED_BYTES})`
);
