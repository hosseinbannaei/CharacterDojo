import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createRegularHumanPreset } from '../body/starters';
import { makeCharacterDocument, readCharacterDocument } from './document';
import { compileProceduralBody, proceduralBaseId } from './body';
import { createProceduralActor } from './runtime';
import {
  compileWardrobeLayers,
  createDefaultFittedTopLayer,
  createDefaultStructuredSkirtLayer,
} from './wardrobe';
import { CharacterProjectV1Schema, ProportionsSchema } from '../schema/characterSchema';

describe('editable layered wardrobe (fitted top & structured skirt)', () => {
  it('compiles closed finite positive-volume fitted top and structured skirt without altering the underlying body', () => {
    const human = createRegularHumanPreset();
    const baseOnly = compileProceduralBody(human.proceduralBody, human.proportions);
    const baseFingerprints = baseOnly.map((p) => {
      const id = proceduralBaseId(p.geometry);
      p.geometry.dispose();
      return id;
    });

    const top = createDefaultFittedTopLayer('top_a');
    const skirt = createDefaultStructuredSkirtLayer('skirt_a');
    const layeredBody = { ...human.proceduralBody, wardrobe: [top, skirt] };

    const bodyAfter = compileProceduralBody(layeredBody, human.proportions);
    const afterFingerprints = bodyAfter.map((p) => {
      const id = proceduralBaseId(p.geometry);
      p.geometry.dispose();
      return id;
    });
    expect(afterFingerprints).toEqual(baseFingerprints);

    const wardrobeParts = compileWardrobeLayers(layeredBody.wardrobe, layeredBody, human.proportions);
    expect(wardrobeParts.length).toBeGreaterThanOrEqual(4); // bodice + sleeves + skirt
    for (const part of wardrobeParts) {
      expect(part.diagnostics.triangleCount).toBeGreaterThan(0);
      expect(part.diagnostics.unpairedEdges, part.pieceId).toBe(0);
      expect(part.diagnostics.signedVolume, part.pieceId).toBeGreaterThan(0);
      expect(part.diagnostics.minTriangleArea, part.pieceId).toBeGreaterThan(1e-7);
      part.geometry.dispose();
    }
  });

  it('resolves layer overlap geometrically on reorder, toggles visibility, and refits when proportions change', () => {
    const human = createRegularHumanPreset();
    const top = createDefaultFittedTopLayer('top_1');
    const skirt = createDefaultStructuredSkirtLayer('skirt_1');

    // Order 1: top inner, skirt outer
    const orderA = compileWardrobeLayers([top, skirt], human.proceduralBody, human.proportions);
    const skirtInner = orderA.find((p) => p.layerId === 'skirt_1')!;
    skirtInner.geometry.computeBoundingBox();
    const sizeSkirtOuter = skirtInner.geometry.boundingBox!.getSize(new THREE.Vector3());
    orderA.forEach((p) => p.geometry.dispose());

    // Order 2: skirt inner, top outer (skirt sits closer to waist/pelvis, top bodice clears outside)
    const orderB = compileWardrobeLayers([skirt, top], human.proceduralBody, human.proportions);
    const skirtFirst = orderB.find((p) => p.layerId === 'skirt_1')!;
    skirtFirst.geometry.computeBoundingBox();
    const sizeSkirtInner = skirtFirst.geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(sizeSkirtOuter.x).toBeGreaterThan(sizeSkirtInner.x);
    orderB.forEach((p) => p.geometry.dispose());

    // Hiding a garment suppresses only that layer
    const hiddenTop = compileWardrobeLayers([{ ...top, visible: false }, skirt], human.proceduralBody, human.proportions);
    expect(hiddenTop.some((p) => p.layerId === 'top_1')).toBe(false);
    expect(hiddenTop.some((p) => p.layerId === 'skirt_1')).toBe(true);
    hiddenTop.forEach((p) => p.geometry.dispose());

    // Proportion-driven refit expands bodice and skirt
    const broadProps = ProportionsSchema.parse({ ...human.proportions, torsoBulk: 1.35, hipWidth: 1.35 });
    const refitParts = compileWardrobeLayers([top, skirt], human.proceduralBody, broadProps);
    const broadSkirt = refitParts.find((p) => p.layerId === 'skirt_1')!;
    broadSkirt.geometry.computeBoundingBox();
    const sizeBroad = broadSkirt.geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(sizeBroad.x).toBeGreaterThan(sizeSkirtOuter.x);
    refitParts.forEach((p) => p.geometry.dispose());
  });

  it('persists layer state, order, and style across save/reopen and mounts in runtime actor', () => {
    const human = createRegularHumanPreset();
    const project = CharacterProjectV1Schema.parse({
      buildMode: 'procedural',
      proportions: human.proportions,
      proceduralBody: {
        ...human.proceduralBody,
        wardrobe: [
          createDefaultStructuredSkirtLayer('skirt_persist'),
          createDefaultFittedTopLayer('top_persist'),
        ],
      },
      material: human.material,
      faceMask: human.faceMask,
      parts: human.parts,
    });

    const roundTripped = readCharacterDocument(JSON.parse(JSON.stringify(makeCharacterDocument(project))));
    expect(roundTripped.project.proceduralBody.wardrobe?.map((l) => l.id)).toEqual([
      'skirt_persist',
      'top_persist',
    ]);

    const actor = createProceduralActor(roundTripped, 'dusk_arena');
    try {
      const wardrobeNodes = actor.rig.skinnedRoot.children.filter((c) => c.userData.wardrobeLayerId);
      expect(wardrobeNodes.some((c) => c.userData.wardrobeLayerId === 'skirt_persist')).toBe(true);
      expect(wardrobeNodes.some((c) => c.userData.wardrobeLayerId === 'top_persist')).toBe(true);
      actor.update(1 / 60, 'walk');
    } finally {
      actor.dispose();
    }
  });

  it('orients skirt UVs vertically for pleat stripes, forms readable pleats with tailored A-line profile, preserves waist/hip clearance, and blends hem skinning to thighs', () => {
    const human = createRegularHumanPreset();
    const top = createDefaultFittedTopLayer('top_diag');
    const skirt = createDefaultStructuredSkirtLayer('skirt_diag');
    const parts = compileWardrobeLayers([top, skirt], human.proceduralBody, human.proportions);
    const skirtPart = parts.find((p) => p.layerId === 'skirt_diag')!;
    const geom = skirtPart.geometry;
    const pos = geom.getAttribute('position') as THREE.BufferAttribute;
    const uv = geom.getAttribute('uv') as THREE.BufferAttribute;
    const skinIdx = geom.getAttribute('skinIndex') as THREE.BufferAttribute;
    const skinW = geom.getAttribute('skinWeight') as THREE.BufferAttribute;

    try {
      expect(skirtPart.diagnostics.unpairedEdges).toBe(0);
      expect(skirtPart.diagnostics.signedVolume).toBeGreaterThan(0);

      geom.computeBoundingBox();
      const box = geom.boundingBox!;
      const yMin = box.min.y;
      const yMax = box.max.y;
      const ySpan = yMax - yMin;

      // Tailored A-line width (not an oversized hoop-skirt cone > 0.72m wide)
      const totalWidth = box.max.x - box.min.x;
      expect(totalWidth).toBeGreaterThan(0.36);
      expect(totalWidth).toBeLessThan(0.68);

      // Measure waist vs hem radial ranges & verify distinct pleats at hem while waistband stays smooth
      const waistRadii: number[] = [];
      const hemRadii: number[] = [];
      let outerVertsWithVerticalU = 0;
      let outerVertCount = 0;
      let waistOnlyHips = true;
      let hemHasLegBlend = false;

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const r = Math.hypot(x, z);
        const u = uv.getX(i);
        const v = uv.getY(i);

        if (y > yMax - ySpan * 0.03) {
          waistRadii.push(r);
          // Waistband vertices must stay rigidly weighted to hips (bone 0 or hips weight 1)
          const w0 = skinW.getX(i);
          const w1 = skinW.getY(i);
          const w2 = skinW.getZ(i);
          if (Math.abs(w0 - 1) > 1e-4 || w1 > 1e-4 || w2 > 1e-4) {
            waistOnlyHips = false;
          }
        }
        if (y < yMin + ySpan * 0.03) {
          hemRadii.push(r);
          const wSum = skinW.getX(i) + skinW.getY(i) + skinW.getZ(i) + skinW.getW(i);
          expect(wSum).toBeCloseTo(1, 4);
          if (skinW.getY(i) > 0.05 || skinW.getZ(i) > 0.05) {
            hemHasLegBlend = true;
          }
        }

        // Check outer-surface vertices (v !== 0.5 constant lining) correlate UV.x with height
        if (Math.abs(v - 0.5) > 1e-5) {
          outerVertCount++;
          const expectedU = (y - yMin) / Math.max(1e-5, ySpan);
          if (Math.abs(u - expectedU) < 0.08) {
            outerVertsWithVerticalU++;
          }
        }
      }

      // UV.x tracks vertical height (so shader stripe motif on UV.y runs vertically along pleats, never horizontally)
      expect(outerVertCount).toBeGreaterThan(0);
      expect(outerVertsWithVerticalU / outerVertCount).toBeGreaterThan(0.95);

      // Waistband stays snug and narrower than hem; hem shows crisp alternating pleat ridges & valleys
      const waistMax = Math.max(...waistRadii);
      const hemMin = Math.min(...hemRadii);
      const hemMax = Math.max(...hemRadii);
      expect(hemMax).toBeGreaterThan(waistMax * 1.35);
      expect((hemMax - hemMin) / hemMax).toBeGreaterThan(0.08);

      // Skinning: waist locked to hips, hem blends smoothly with thighs for walk motion
      expect(waistOnlyHips).toBe(true);
      expect(hemHasLegBlend).toBe(true);
      expect(skinIdx.count).toBe(pos.count);

      // Hip clearance: compare skirt bounding width at pelvis height against Regular Human pelvis body part
      const bodyParts = compileProceduralBody(human.proceduralBody, human.proportions);
      try {
        const pelvisPart = bodyParts.find((p) => p.regionId === 'pelvis')!;
        pelvisPart.geometry.computeBoundingBox();
        const pelvisBox = pelvisPart.geometry.boundingBox!;
        const pelvisMidY = (pelvisBox.min.y + pelvisBox.max.y) * 0.5;
        const pelvisHalfX = (pelvisBox.max.x - pelvisBox.min.x) * 0.5;
        let skirtMinXAtPelvis = Infinity;
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          if (Math.abs(y - pelvisMidY) < 0.04 && Math.abs(pos.getZ(i)) < 0.05) {
            skirtMinXAtPelvis = Math.min(skirtMinXAtPelvis, Math.abs(pos.getX(i)));
          }
        }
        expect(skirtMinXAtPelvis).toBeGreaterThan(pelvisHalfX);
      } finally {
        bodyParts.forEach((p) => p.geometry.dispose());
      }
    } finally {
      parts.forEach((p) => p.geometry.dispose());
    }
  });
});
