import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildNormalizedHeadMesh, fitAnimeHeadToBounds } from '../headMesh';
import {
  animeHeroineHeadRecipe,
  comicStylizedHeadRecipe,
  createDollHeadRecipe,
  createShowcaseAdultHeadRecipe,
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

  it('fits Regular Human head proportions to Jumper_06 silhouette and seats chin on neck without breaking scalpFrame', () => {
    const human = neutralHumanHeadRecipe();
    expect(human.id).toBe('human_lowpoly_v1');
    expect(human.style).toBe('stylized_human');
    expect(human.showEars).toBe(false);
    expect(human.craniumWidth).toBeGreaterThanOrEqual(0.76);
    expect(human.jawWidth).toBeGreaterThanOrEqual(0.52);

    const built = buildNormalizedHeadMesh(human);
    expect(built.diagnostics.unpairedEdges).toBe(0);
    expect(built.diagnostics.signedVolume).toBeGreaterThan(2.5);
    // Clean profile: nose tip stays sleek ahead of brow, chin does not droop past -1.02
    expect(built.landmarks.noseTip[2] - human.browProjection).toBeGreaterThan(0.03);
    expect(built.landmarks.noseTip[2] - human.browProjection).toBeLessThan(0.11);
    expect(built.landmarks.chin[1]).toBeGreaterThanOrEqual(-1.02);
    // Smooth convex jaw-to-cheek transition (no inward pinch above chin)
    expect(built.controls.jawCorner[0]).toBeGreaterThan(human.chinWidth * 2);
    built.geometry.dispose();

    const proxy = new THREE.BoxGeometry(0.18, 0.22, 0.20);
    proxy.translate(0, 1.56, 0);
    proxy.computeBoundingBox();
    const fitted = fitAnimeHeadToBounds(proxy, human);
    fitted.geometry.computeBoundingBox();
    const box = fitted.geometry.boundingBox!;
    expect(box.getSize(new THREE.Vector3()).y).toBeCloseTo(0.22 * 1.32, 3);
    // Chin seats slightly into the neck top instead of floating above targetBounds.min.y
    expect(box.min.y).toBeLessThan(proxy.boundingBox!.min.y);
    expect(fitted.frame.scale.x).toBeCloseTo(fitted.frame.scale.y, 5);
    proxy.dispose();
    fitted.geometry.dispose();
  });

  it('smooths anterior facial normals to prevent horizontal shadow bands while keeping chin underside shaded', () => {
    const human = neutralHumanHeadRecipe();
    const built = buildNormalizedHeadMesh(human);
    const pos = built.geometry.getAttribute('position');
    const nrm = built.geometry.getAttribute('normal');

    let frontFaceCount = 0;
    let minFrontNy = 1;
    let chinUndersideCount = 0;
    let minChinNy = 1;

    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const ny = nrm.getY(i);
      if (pz > 0.55 && py > -0.72 && py < 0.55) {
        frontFaceCount++;
        if (ny < minFrontNy) minFrontNy = ny;
      }
      if (py < -0.92 && pz > 0.2) {
        chinUndersideCount++;
        if (ny < minChinNy) minChinNy = ny;
      }
    }

    expect(frontFaceCount).toBeGreaterThan(20);
    // Anterior face normals stay gently curved instead of dipping sharply downward on horizontal loops
    expect(minFrontNy).toBeGreaterThan(-0.35);
    // Chin underside still retains downward-facing shadow normals
    expect(chinUndersideCount).toBeGreaterThan(0);
    expect(minChinNy).toBeLessThan(-0.4);
    built.geometry.dispose();
  });

  it('sculpts distinct adult facial profile landmarks on the stylized human head (forehead, orbital recess, nasion, nose, lips, mentolabial fold, chin)', () => {
    const human = neutralHumanHeadRecipe();
    const built = buildNormalizedHeadMesh(human);
    const { forehead, brow, noseBridge, eyeSocket, noseTip, lips, chin, outerCheek, outerLowerFace, jawCorner } = built.controls;

    // Gentle adult forehead curvature into brow (no steep backward slab)
    expect(brow[2] - forehead[2]).toBeGreaterThan(0.02);
    expect(brow[2] - forehead[2]).toBeLessThan(0.08);

    // Readable nasion indent beneath brow and orbital socket recess behind brow plane
    expect(noseBridge[2]).toBeLessThan(brow[2] - 0.015);
    expect(eyeSocket[2]).toBeLessThan(brow[2] - 0.055);

    // Sculpted nasal bridge-to-tip projection ahead of nasion and brow
    expect(noseTip[2] - noseBridge[2]).toBeGreaterThan(0.08);
    expect(noseTip[2]).toBeGreaterThan(brow[2] + 0.05);

    // Distinct upper/lower lip projection, subnasale tuck, mentolabial groove, and chin eminence
    const pos = built.geometry.getAttribute('position');
    const sagittalZAtY = (targetY: number, tol = 0.03): number => {
      let bestZ = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(pos.getX(i)) < 1e-4 && Math.abs(pos.getY(i) - targetY) <= tol) {
          bestZ = Math.max(bestZ, pos.getZ(i));
        }
      }
      return bestZ;
    };
    const subnasaleZ = sagittalZAtY(-0.45);
    const lowerLipZ = sagittalZAtY(-0.68);
    const mentolabialZ = sagittalZAtY(-0.81);

    expect(subnasaleZ).toBeLessThan(noseTip[2] - 0.10);
    expect(lips[2]).toBeGreaterThan(subnasaleZ + 0.025);
    expect(lowerLipZ).toBeGreaterThan(mentolabialZ + 0.04);
    expect(lowerLipZ).toBeLessThan(lips[2]);
    expect(chin[2]).toBeGreaterThan(mentolabialZ + 0.015);
    expect(chin[2]).toBeLessThan(lips[2]);

    // Smooth monotonic front cheek-to-jaw taper (no abrupt mid-cheek pinch)
    expect(outerCheek[0]).toBeGreaterThan(outerLowerFace[0]);
    expect(outerLowerFace[0]).toBeGreaterThan(jawCorner[0]);
    expect(outerCheek[0] - outerLowerFace[0]).toBeLessThan(0.14);
    expect(outerLowerFace[0] - jawCorner[0]).toBeLessThan(0.12);

    built.geometry.dispose();
  });

  it('builds opt-in showcase adult head with refined topology, nasal/lip/chin landmarks, and preserves legacy stock head', () => {
    const showcase = createShowcaseAdultHeadRecipe();
    expect(showcase.id).toBe('showcase_adult_v1');
    expect(showcase.topology).toBe('showcase_adult');
    expect(parseHeadRecipe(serializeHeadRecipe(showcase))).toEqual(headRecipeSchema.parse(showcase));

    const legacy = neutralHumanHeadRecipe();
    expect(legacy.topology).toBeUndefined();

    const builtLegacy = buildNormalizedHeadMesh(legacy);
    const builtShowcase = buildNormalizedHeadMesh(showcase);

    expect(builtShowcase.diagnostics.unpairedEdges).toBe(0);
    expect(builtShowcase.diagnostics.signedVolume).toBeGreaterThan(2.0);
    expect(builtShowcase.diagnostics.minTriangleArea).toBeGreaterThan(1e-5);
    expect(builtShowcase.diagnostics.triangleCount).toBeGreaterThan(builtLegacy.diagnostics.triangleCount);

    const pos = builtShowcase.geometry.getAttribute('position');
    const outNrm = builtShowcase.geometry.getAttribute('_outlineNormal');
    expect(outNrm.count).toBe(pos.count);

    const sagittalZAtY = (targetY: number, tol = 0.035): number => {
      let bestZ = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(pos.getX(i)) < 1e-4 && Math.abs(pos.getY(i) - targetY) <= tol) {
          bestZ = Math.max(bestZ, pos.getZ(i));
        }
      }
      return bestZ;
    };

    const frontCenterlinePoints: Array<{ y: number; z: number }> = [];
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getX(i)) < 1e-4 && pos.getZ(i) > 0) {
        frontCenterlinePoints.push({ y: pos.getY(i), z: pos.getZ(i) });
      }
    }
    frontCenterlinePoints.sort((a, b) => a.y - b.y);
    const interpolatedFrontCenterZAtY = (targetY: number): number => {
      for (let i = 0; i < frontCenterlinePoints.length - 1; i++) {
        const a = frontCenterlinePoints[i];
        const b = frontCenterlinePoints[i + 1];
        if (targetY >= a.y && targetY <= b.y && b.y > a.y) {
          const t = (targetY - a.y) / (b.y - a.y);
          return a.z + (b.z - a.z) * t;
        }
      }
      return -Infinity;
    };

    const noseTipZ = sagittalZAtY(showcase.noseTipY, 0.05);
    const subnasaleZ = sagittalZAtY(-0.45, 0.04);
    const upperLipZ = sagittalZAtY(-0.555, 0.04);
    const mouthSeamZ = interpolatedFrontCenterZAtY(-0.62);
    const lowerLipZ = sagittalZAtY(-0.69, 0.04);
    const mentolabialZ = interpolatedFrontCenterZAtY(-0.80);
    const chinZ = sagittalZAtY(-0.94, 0.05);

    expect(noseTipZ).toBeGreaterThan(subnasaleZ + 0.08);
    expect(upperLipZ).toBeGreaterThan(mouthSeamZ + 0.015);
    expect(lowerLipZ).toBeGreaterThan(mouthSeamZ + 0.01);
    expect(lowerLipZ).toBeGreaterThan(mentolabialZ + 0.02);
    expect(chinZ).toBeGreaterThan(mentolabialZ + 0.01);

    builtLegacy.geometry.dispose();
    builtShowcase.geometry.dispose();
  });

  it('preserves independent left-side control offsets on showcase adult head', () => {
    const base = createShowcaseAdultHeadRecipe();
    const symRecipe = headRecipeSchema.parse({
      ...base,
      controlOffsets: { cheekbone: [0.05, 0.02, 0.01] },
    });
    const asymRecipe = headRecipeSchema.parse({
      ...symRecipe,
      controlOffsetsLeft: { cheekbone: [-0.09, -0.04, 0.03] },
    });

    const sym = buildNormalizedHeadMesh(symRecipe);
    const asym = buildNormalizedHeadMesh(asymRecipe);
    expect(asym.diagnostics.unpairedEdges).toBe(0);
    expect(asym.controls.cheekbone).toEqual(sym.controls.cheekbone);

    const symPos = sym.geometry.getAttribute('position');
    const asymPos = asym.geometry.getAttribute('position');
    let leftDiffCount = 0;
    for (let i = 0; i < symPos.count; i++) {
      if (symPos.getX(i) < -0.1 && (Math.abs(symPos.getX(i) - asymPos.getX(i)) > 1e-4 || Math.abs(symPos.getY(i) - asymPos.getY(i)) > 1e-4)) {
        leftDiffCount++;
      }
    }
    expect(leftDiffCount).toBeGreaterThan(0);

    sym.geometry.dispose();
    asym.geometry.dispose();
  });
});
