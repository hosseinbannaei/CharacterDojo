import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CharacterProjectV1Schema } from '../schema/characterSchema';
import {
  createLowPolyMidnightDuchessProject,
  createVesperProject,
} from './lowPolyProjects';
import {
  createProceduralActor,
  makeCharacterDocument,
  readCharacterDocument,
} from './runtime';

function expectFiniteActorMeshes(root: THREE.Object3D): number {
  let meshCount = 0;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount++;
    const pos = obj.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    expect(pos, `missing position on ${obj.name}`).toBeDefined();
    if (!pos) return;
    for (let i = 0; i < pos.array.length; i++) {
      expect(Number.isFinite(pos.array[i]), `${obj.name} position[${i}] not finite`).toBe(true);
    }
  });
  return meshCount;
}

describe('createVesperProject', () => {
  it('builds a valid Vesper project distinct from Midnight Duchess', () => {
    const vesper = createVesperProject({ id: 'test_vesper' });
    const duchess = createLowPolyMidnightDuchessProject({ id: 'test_duchess' });

    expect(() => CharacterProjectV1Schema.parse(vesper)).not.toThrow();
    expect(vesper.id).toBe('test_vesper');
    expect(vesper.name).toBe('Vesper');
    expect(vesper.material.primaryColor).toBe('#c48f6b');
    expect(vesper.proceduralBody.guideRecipe?.id).toBe('vesper_v1');
    expect(vesper.proceduralBody.guideRecipe?.id).not.toBe(
      duchess.proceduralBody.guideRecipe?.id,
    );
    expect(vesper.proceduralBody.guideRecipe?.regions.head).toBeUndefined();

    const vWaist = vesper.proceduralBody.guideRecipe!.regions.waist!.sections;
    const dWaist = duchess.proceduralBody.guideRecipe!.regions.waist!.sections;
    expect(vWaist[2].widthRatio).toBeLessThan(dWaist[2].widthRatio);
    expect(vWaist[2].depthRatio).toBeLessThan(dWaist[2].depthRatio);

    const vPelvis = vesper.proceduralBody.guideRecipe!.regions.pelvis!.sections;
    const dPelvis = duchess.proceduralBody.guideRecipe!.regions.pelvis!.sections;
    expect(vPelvis[2].widthRatio).toBeGreaterThan(dPelvis[2].widthRatio);
    expect(vPelvis[2].depthRatio).toBeGreaterThan(dPelvis[2].depthRatio);

    expect(vesper.proceduralBody.faceConfig?.presetId).toBe('vesper_lowpoly_amber');
    expect(vesper.proceduralBody.faceConfig?.presetId).not.toBe(
      duchess.proceduralBody.faceConfig?.presetId,
    );
    expect(vesper.proceduralBody.faceConfig?.eyebrows.left.arch).toBeCloseTo(0.0078);
    expect(vesper.proceduralBody.faceConfig?.eyebrows.left.yOffset).toBeCloseTo(0.0032);
    expect(vesper.proceduralBody.faceConfig?.eyes[0]?.irisColor).toBe('#b8761f');
    expect(vesper.proceduralBody.faceConfig?.lips.upperColor).toBe('#5e1a2a');
    expect(vesper.proceduralBody.hair).toBe('authored');
    expect(vesper.proceduralBody.hairRecipe?.id).toBe('vesper_bob_v1');
    expect(vesper.proceduralBody.headRecipe?.id).toBe('vesper_head_v1');
    expect(vesper.proceduralBody.wardrobe?.length).toBeGreaterThan(0);

    expect(vesper.proportions.height).toBeCloseTo(1.08);
    expect(vesper.proportions.headScale).toBeCloseTo(0.92);
    expect(vesper.proportions.legLength).toBeGreaterThan(duchess.proportions.legLength);
    expect(vesper.proportions.hipWidth).toBeGreaterThan(duchess.proportions.hipWidth);
  });

  it('round-trips document and assembles finite runtime actor meshes', () => {
    const vesper = createVesperProject({ id: 'runtime_vesper' });
    const doc = makeCharacterDocument(vesper);
    expect(readCharacterDocument(JSON.parse(JSON.stringify(doc))).project).toEqual(
      JSON.parse(JSON.stringify(vesper)),
    );

    const actor = createProceduralActor(doc);
    try {
      const meshes = expectFiniteActorMeshes(actor.object);
      expect(meshes).toBeGreaterThan(0);
      actor.update(0.016, 'idle');
      actor.update(0.016, 'walk');
      expectFiniteActorMeshes(actor.object);
    } finally {
      actor.dispose();
    }
  });
});
