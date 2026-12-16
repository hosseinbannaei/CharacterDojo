import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { compileProceduralBody, proceduralBaseId } from '../../procedural/body';
import { createProceduralActor, makeCharacterDocument } from '../../procedural/runtime';
import { CharacterProjectV1Schema, ProportionsSchema } from '../../schema/characterSchema';
import { compileBodyGuideRecipe } from '../compiler';
import { createArmSliceStarterRecipe } from '../recipe';

describe('body guide compiler (Stage 1 arm slice)', () => {
  it('compiles closed finite arm pieces, joint balls, sleeve, and cuff with deterministic fingerprints', () => {
    const recipe = createArmSliceStarterRecipe();
    const proportions = ProportionsSchema.parse({});
    const first = compileBodyGuideRecipe(recipe, proportions, 'neutral');
    const second = compileBodyGuideRecipe(JSON.parse(JSON.stringify(recipe)), proportions, 'neutral');

    expect(first.length).toBeGreaterThanOrEqual(14);
    expect(first.length).toBe(second.length);

    for (let i = 0; i < first.length; i++) {
      const a = first[i];
      const b = second[i];
      expect(a.pieceId).toBe(b.pieceId);
      expect(a.diagnostics.triangleCount).toBeGreaterThan(0);
      expect(a.diagnostics.unpairedEdges).toBe(0);
      expect(a.diagnostics.signedVolume).toBeGreaterThan(0);
      expect(a.diagnostics.minTriangleArea).toBeGreaterThan(1e-7);

      const pos = a.geometry.getAttribute('position');
      const nrm = a.geometry.getAttribute('normal');
      const outNrm = a.geometry.getAttribute('_outlineNormal');
      expect(pos.count).toBe(nrm.count);
      expect(outNrm.count).toBe(pos.count);
      for (let k = 0; k < pos.array.length; k++) {
        expect(Number.isFinite(pos.array[k])).toBe(true);
        expect(Number.isFinite(nrm.array[k])).toBe(true);
        expect(Number.isFinite(outNrm.array[k])).toBe(true);
      }
      expect(proceduralBaseId(a.geometry)).toBe(proceduralBaseId(b.geometry));
      a.geometry.dispose();
      b.geometry.dispose();
    }
  });

  it('keeps stacked fitted shells separated via cumulative outward clearance', () => {
    const recipe = createArmSliceStarterRecipe();
    const baseSleeve = recipe.regions['lowerArm.L']!.overlays[0];
    recipe.regions['lowerArm.L']!.overlays = [
      { ...baseSleeve, id: 'inner_sleeve', clearance: 0.004 },
      { ...baseSleeve, id: 'outer_sleeve', clearance: 0.006 },
    ];
    const parts = compileBodyGuideRecipe(recipe, ProportionsSchema.parse({}), 'neutral');
    const inner = parts.find((p) => p.pieceId === 'lowerArm.L.inner_sleeve')!;
    const outer = parts.find((p) => p.pieceId === 'lowerArm.L.outer_sleeve')!;
    inner.geometry.computeBoundingBox();
    outer.geometry.computeBoundingBox();
    const innerSize = inner.geometry.boundingBox!.getSize(new THREE.Vector3());
    const outerSize = outer.geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(outerSize.x).toBeGreaterThan(innerSize.x);
    expect(outerSize.z).toBeGreaterThan(innerSize.z);
    for (const p of parts) p.geometry.dispose();
  });

  it('integrates with compileProceduralBody and runs in runtime actor with zero per-frame topology rebuilds', () => {
    const recipe = createArmSliceStarterRecipe();
    // Asymmetric left-only edit on lowerArm.L
    recipe.regions['lowerArm.L']!.sections[1].widthRatio = 1.65;
    const project = CharacterProjectV1Schema.parse({
      buildMode: 'procedural',
      proceduralBody: {
        topology: 'segmented',
        profile: 'neutral',
        guideRecipe: recipe,
      },
    });

    const batch = compileProceduralBody(project.proceduralBody, project.proportions);
    expect(batch.some((m) => m.pieceId === 'lowerArm.L.sleeve_pattern')).toBe(true);
    expect(batch.some((m) => m.pieceId === 'lowerArm.L.wrist_cuff')).toBe(true);
    expect(batch.some((m) => m.slot === 'head')).toBe(true);
    for (const m of batch) m.geometry.dispose();

    const saved = JSON.parse(JSON.stringify(makeCharacterDocument(project)));
    const actor = createProceduralActor(saved, 'dusk_arena');
    try {
      const sleeveMesh = actor.rig.skinnedRoot.children.find(
        (c) => c.userData.pieceId === 'lowerArm.L.sleeve_pattern',
      ) as THREE.SkinnedMesh;
      expect(sleeveMesh).toBeDefined();
      const geoUuid = sleeveMesh.geometry.uuid;
      const posRef = sleeveMesh.geometry.getAttribute('position').array;

      // Exercise 90-deg elbow flexion and walk frames without rebuilding topology
      actor.rig.bones['lowerArm.L'].rotation.x = -Math.PI / 2;
      actor.object.updateMatrixWorld(true);
      actor.update(1 / 60, 'walk');
      actor.update(1 / 60, 'walk');

      expect(sleeveMesh.geometry.uuid).toBe(geoUuid);
      expect(sleeveMesh.geometry.getAttribute('position').array).toBe(posRef);
    } finally {
      actor.dispose();
    }
  });
});
