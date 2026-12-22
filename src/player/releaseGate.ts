export const MAX_REQUIRED_BYTES = 50_000_000;
export const COLD_START_TARGET_BYTES = 3_000_000;

export const FORBIDDEN_EXTENSIONS = [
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
] as const;

export const FORBIDDEN_PATTERNS = [
  'public/assets',
  'ArtReferences',
  'RetroStudy',
  'Humanoit',
  'data:image/',
  'data:audio/',
  'data:font/',
  'data:video/',
] as const;

export interface BundleFileEntry {
  path: string;
  bytes: number;
  text?: string;
}

export interface BundleScanResult {
  ok: boolean;
  violations: string[];
  totalBytes: number;
  fileCount: number;
}

export function scanBundleFiles(files: readonly BundleFileEntry[]): BundleScanResult {
  const violations: string[] = [];
  let totalBytes = 0;

  for (const file of files) {
    totalBytes += file.bytes;
    const normalizedPath = file.path.replaceAll('\\', '/');
    const lowerPath = normalizedPath.toLowerCase();

    for (const ext of FORBIDDEN_EXTENSIONS) {
      if (lowerPath.endsWith(ext)) {
        violations.push(`Forbidden extension (${ext}): ${normalizedPath}`);
        break;
      }
    }

    for (const pattern of FORBIDDEN_PATTERNS) {
      if (normalizedPath.includes(pattern)) {
        violations.push(`Forbidden path pattern (${pattern}): ${normalizedPath}`);
      } else if (file.text && file.text.includes(pattern)) {
        violations.push(`Forbidden content pattern (${pattern}): ${normalizedPath}`);
      }
    }
  }

  if (totalBytes > MAX_REQUIRED_BYTES) {
    violations.push(
      `Bundle size ${totalBytes} exceeds MAX_REQUIRED_BYTES (${MAX_REQUIRED_BYTES})`
    );
  }

  return {
    ok: violations.length === 0,
    violations,
    totalBytes,
    fileCount: files.length,
  };
}
