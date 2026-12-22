import { describe, expect, it } from 'vitest';
import {
  COLD_START_TARGET_BYTES,
  FORBIDDEN_EXTENSIONS,
  FORBIDDEN_PATTERNS,
  MAX_REQUIRED_BYTES,
  scanBundleFiles,
} from '../releaseGate';

describe('releaseGate', () => {
  it('exposes expected budget limits and forbidden lists', () => {
    expect(MAX_REQUIRED_BYTES).toBe(50_000_000);
    expect(COLD_START_TARGET_BYTES).toBe(3_000_000);
    expect(FORBIDDEN_EXTENSIONS).toContain('.glb');
    expect(FORBIDDEN_EXTENSIONS).toContain('.png');
    expect(FORBIDDEN_PATTERNS).toContain('data:image/');
  });

  it('passes a clean procedural bundle', () => {
    const result = scanBundleFiles([
      { path: 'index.html', bytes: 512, text: '<!doctype html><script src="./assets/index.js"></script>' },
      { path: 'assets/index.js', bytes: 120_000, text: 'export const procedural = true;' },
      { path: 'assets/vendor-three.js', bytes: 650_000, text: '// three vendor chunk' },
    ]);

    expect(result.ok).toBe(true);
    expect(result.violations).toEqual([]);
    expect(result.fileCount).toBe(3);
    expect(result.totalBytes).toBe(770_512);
  });

  it('rejects .glb assets', () => {
    const result = scanBundleFiles([{ path: 'assets/hero.glb', bytes: 1024 }]);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.includes('.glb'))).toBe(true);
  });

  it('rejects .png assets', () => {
    const result = scanBundleFiles([{ path: 'assets/texture.png', bytes: 2048 }]);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.includes('.png'))).toBe(true);
  });

  it('rejects inline data:image/ payloads', () => {
    const result = scanBundleFiles([
      {
        path: 'assets/index.js',
        bytes: 4096,
        text: 'const uri = "data:image/png;base64,iVBORw0KGgo=";',
      },
    ]);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.includes('data:image/'))).toBe(true);
  });

  it('rejects bundles larger than 50MB', () => {
    const result = scanBundleFiles([
      { path: 'assets/huge-chunk.js', bytes: MAX_REQUIRED_BYTES + 1, text: 'export {};' },
    ]);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.includes('MAX_REQUIRED_BYTES'))).toBe(true);
  });
});
