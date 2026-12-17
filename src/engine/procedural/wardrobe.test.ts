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
});
