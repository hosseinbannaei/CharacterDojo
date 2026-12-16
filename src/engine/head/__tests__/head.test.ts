import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildNormalizedHeadMesh, fitAnimeHeadToBounds } from '../headMesh';
import {
  animeHeroineHeadRecipe,
  comicStylizedHeadRecipe,
  createDollHeadRecipe,
  headRecipeSchema,
  neutralHumanHeadRecipe,
  parseHeadRecipe,
  serializeHeadRecipe,
} from '../headRecipe';

describe('anatomical low-poly anime/stylized head mesh', () => {
  it('builds watertight positive-volume head meshes across all style presets', () => {
    for (const make of [animeHeroineHeadRecipe, comicStylizedHeadRecipe, neutralHumanHeadRecipe, createDollHeadRecipe]) {
      const recipe = make();
      const res = buildNormalizedHeadMesh(recipe);
      expect(res.diagnostics.triangleCount).toBeGreaterThan(150);
      expect(res.diagnostics.triangleCount).toBeLessThan(400);
      expect(res.diagnostics.unpairedEdges, recipe.id).toBe(0);
      expect(res.diagnostics.signedVolume, recipe.id).toBeGreaterThan(1.5);
      expect(res.diagnostics.minTriangleArea, recipe.id).toBeGreaterThan(1e-5);

      const pos = res.geometry.getAttribute('position');
      const outNrm = res.geometry.getAttribute('_outlineNormal');
      expect(outNrm.count).toBe(pos.count);
      for (let i = 0; i < pos.array.length; i++) {
        expect(Number.isFinite(pos.array[i])).toBe(true);
        expect(Number.isFinite(outNrm.array[i])).toBe(true);
      }

      // True anatomical profile & front V-taper cues
      expect(res.landmarks.noseTip[2]).toBeGreaterThan(recipe.browProjection + 0.03);
      expect(res.landmarks.occiput[2]).toBeLessThan(res.landmarks.neckAnchor[2] - 0.5);
      expect(res.landmarks.crown[1]).toBeGreaterThan(res.landmarks.chin[1] + 1.8);
      expect(recipe.chinWidth).toBeLessThan(recipe.jawWidth);
      expect(recipe.jawWidth).toBeLessThan(recipe.craniumWidth);

      res.geometry.dispose();
    }
  });

  it('round-trips head recipe JSON deterministically and fits target bounds', () => {
    const recipe = animeHeroineHeadRecipe();
    const json = serializeHeadRecipe(recipe);
    expect(parseHeadRecipe(json)).toEqual(headRecipeSchema.parse(recipe));

    const proxy = new THREE.BoxGeometry(0.18, 0.22, 0.20);
    proxy.translate(0, 1.56, 0);
    const fitted = fitAnimeHeadToBounds(proxy, recipe);
    fitted.geometry.computeBoundingBox();
    const size = fitted.geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(size.y).toBeCloseTo(0.22 * 1.32, 3);
    expect(fitted.frame.scale.y).toBeGreaterThan(0.05);
    proxy.dispose();
    fitted.geometry.dispose();
  });

  it('exposes Doll inner and outer control handles', () => {
    const recipe = createDollHeadRecipe();
    expect(recipe.style).toBe('doll');
    const res = buildNormalizedHeadMesh(recipe);
    expect(res.controls.innerForehead).toBeDefined();
    expect(res.controls.outerForehead).toBeDefined();
    expect(res.controls.innerCheek).toBeDefined();
    expect(res.controls.outerCheek).toBeDefined();
    expect(res.controls.innerLowerFace).toBeDefined();
    expect(res.controls.outerLowerFace).toBeDefined();
    res.geometry.dispose();
  });

  it('keeps doll head watertight for symmetric and independent left-side point offsets', () => {
    const base = createDollHeadRecipe();
    const symRecipe = headRecipeSchema.parse({
      ...base,
      controlOffsets: { cheekbone: [0.05, 0.02, 0.01] },
    });
    const sym = buildNormalizedHeadMesh(symRecipe);
    expect(sym.diagnostics.unpairedEdges).toBe(0);

    const asymRecipe = headRecipeSchema.parse({
      ...symRecipe,
      controlOffsetsLeft: { cheekbone: [-0.08, -0.04, 0.02] },
    });
    const asym = buildNormalizedHeadMesh(asymRecipe);
    expect(asym.diagnostics.unpairedEdges).toBe(0);
    expect(asym.controls.cheekbone).toEqual(sym.controls.cheekbone);

    const symPos = sym.geometry.getAttribute('position');
    const asymPos = asym.geometry.getAttribute('position');
    let diffCount = 0;
    for (let i = 0; i < symPos.count; i++) {
      if (Math.abs(symPos.getX(i) - asymPos.getX(i)) > 1e-4 || Math.abs(symPos.getY(i) - asymPos.getY(i)) > 1e-4) {
        diffCount++;
      }
    }
    expect(diffCount).toBeGreaterThan(0);
    sym.geometry.dispose();
    asym.geometry.dispose();
  });
});
