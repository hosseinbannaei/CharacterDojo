import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PlayerApp } from '../PlayerApp';

describe('standalone player UI shell', () => {
  it('exports PlayerApp component', () => {
    expect(typeof PlayerApp).toBe('function');
  });

  it('has zero editor/store/public imports in PlayerApp.tsx and main.ts', () => {
    const playerAppSrc = readFileSync(resolve(__dirname, '../PlayerApp.tsx'), 'utf8');
    const mainSrc = readFileSync(resolve(__dirname, '../main.ts'), 'utf8');

    const forbiddenPatterns = [
      /from\s+['"]\.\.\/App['"]/,
      /from\s+['"]\.\.\/steps\//,
      /from\s+['"]\.\.\/store\//,
      /from\s+['"]\.\.\/public\//,
      /from\s+['"]\.\.\/components\/Playtest['"]/,
    ];

    for (const pattern of forbiddenPatterns) {
      expect(playerAppSrc).not.toMatch(pattern);
      expect(mainSrc).not.toMatch(pattern);
    }
  });
});
