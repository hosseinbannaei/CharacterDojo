import { describe, expect, it } from 'vitest';
import { analyzeCharacterSheet } from '../sheetAnalyzer';

function makeSyntheticTurnaroundSheet() {
  const width = 320;
  const height = 280;
  const data = new Uint8ClampedArray(width * height * 4);
  // Fill off-white background
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = 246;
    data[i * 4 + 1] = 243;
    data[i * 4 + 2] = 239;
    data[i * 4 + 3] = 255;
  }

  const fillEllipse = (cx: number, cy: number, rx: number, ry: number, rgb: [number, number, number]) => {
    for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(height - 1, Math.ceil(cy + ry)); y++) {
      for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(width - 1, Math.ceil(cx + rx)); x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1) {
          const i = (y * width + x) * 4;
          data[i] = rgb[0];
          data[i + 1] = rgb[1];
          data[i + 2] = rgb[2];
        }
      }
    }
  };

  const fillRect = (x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number]) => {
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(height - 1, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(width - 1, Math.ceil(x1)); x++) {
        const i = (y * width + x) * 4;
        data[i] = rgb[0];
        data[i + 1] = rgb[1];
        data[i + 2] = rgb[2];
      }
    }
  };

  // Left panel (x ~ 75): Front view (symmetric)
  fillEllipse(75, 42, 13, 16, [25, 22, 28]); // Head + hair
  fillRect(72, 57, 78, 65, [236, 212, 200]); // Neck pinch
  fillRect(57, 65, 93, 108, [242, 240, 245]); // White blouse shoulders -> torso
  fillRect(68, 70, 82, 82, [170, 25, 35]); // Red bow
  fillRect(50, 108, 100, 145, [92, 32, 42]); // Burgundy skirt
  fillRect(60, 145, 71, 200, [236, 212, 200]); // Left thigh
  fillRect(79, 145, 90, 200, [236, 212, 200]); // Right thigh
  fillRect(61, 200, 70, 255, [20, 22, 28]); // Left boot
  fillRect(80, 200, 89, 255, [20, 22, 28]); // Right boot

  // Right panel (x ~ 235): Side view facing left (-X), narrower silhouette + nose + toes left
  fillEllipse(237, 42, 14, 16, [25, 22, 28]); // Head + occiput back
  fillEllipse(220, 46, 5, 3, [236, 212, 200]); // Nose protruding left
  fillRect(233, 57, 239, 65, [236, 212, 200]); // Neck
  fillRect(226, 65, 246, 108, [242, 240, 245]); // Torso profile
  fillRect(222, 108, 250, 145, [92, 32, 42]); // Skirt profile
  fillRect(230, 145, 243, 255, [20, 22, 28]); // Leg + boot
  fillRect(216, 246, 232, 255, [20, 22, 28]); // Toe pointing left

  return { width, height, data };
}

describe('character sheet proportion & head analyzer', () => {
  it('splits a two-panel front/side character sheet, classifies views, and extracts proportions + palette', () => {
    const img = makeSyntheticTurnaroundSheet();
    const res = analyzeCharacterSheet(img);

    expect(res.panels.length).toBe(2);
    expect(res.panels[0].kind).toBe('front');
    expect(res.panels[1].kind).toBe('side');
    expect(res.panels[1].facing).toBe('left');
    expect(res.panels[0].headsPerBody).toBeGreaterThan(5.0);
    expect(res.panels[0].headsPerBody).toBeLessThan(9.0);

    // Extracted palette picks up dark hair, fair skin, burgundy garment, and red accent
    expect(res.palette.accent.toLowerCase()).not.toBe('#f6f3ef');
    expect(res.headRecipe.noseTipForward).toBeGreaterThan(0.04);
    expect(res.headRecipe.chinWidth).toBeLessThan(res.headRecipe.craniumWidth);
    expect(res.proportions.headScale).toBeGreaterThan(0.7);
  });
});
