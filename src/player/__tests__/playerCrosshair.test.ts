import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as PlayerCrosshairModule from '../PlayerCrosshair';
import type { CrosshairState } from '../PlayerCrosshair';

describe('PlayerCrosshair & PlayerActionHud', () => {
  it('exports PlayerCrosshair and PlayerActionHud components', () => {
    expect(typeof PlayerCrosshairModule.PlayerCrosshair).toBe('function');
    expect(typeof PlayerCrosshairModule.PlayerActionHud).toBe('function');
    const states: CrosshairState[] = ['idle', 'locked', 'firing', 'telegraph'];
    expect(states).toHaveLength(4);
  });

  it('imports only from react and wrench-gui with zero editor or external asset imports', () => {
    const srcPath = resolve(process.cwd(), 'src/player/PlayerCrosshair.tsx');
    const source = readFileSync(srcPath, 'utf8');
    const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);

    expect(imports.length).toBeGreaterThan(0);
    for (const specifier of imports) {
      expect(['react', 'wrench-gui']).toContain(specifier);
    }

    expect(source).not.toMatch(/studio|editor|three|@react-three/i);
    expect(source).not.toMatch(/\.(png|jpe?g|webp|gif|svg|woff2?|ttf|mp3|wav)['"]/i);
    expect(source).toContain("pointerEvents: 'none'");
  });

  it('exports FloatingDamageNumbers and uses no polygon diamond/square crosshair elements', () => {
    expect(typeof PlayerCrosshairModule.FloatingDamageNumbers).toBe('function');
    const srcPath = resolve(process.cwd(), 'src/player/PlayerCrosshair.tsx');
    const source = readFileSync(srcPath, 'utf8');
    expect(source).not.toContain('<polygon');
    expect(source).toContain('width 420ms ease-out');
  });
});
