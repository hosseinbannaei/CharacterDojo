import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CharacterProjectV1Schema } from '../schema/characterSchema';
import { makeCharacterDocument } from '../procedural/document';
import { createProceduralActor } from '../procedural/runtime';
import { applyReferenceStyle, makeShadowHarlequin, ReferenceStyleSchema } from './styleRecipe';

describe('reference style translation', () => {
  it('keeps unobserved fields and validates imported appearance controls', () => {
    const project = CharacterProjectV1Schema.parse({ proportions: { armLength: 1.24 } });
    const edited = applyReferenceStyle(project, {
      format: 'wrench.reference-style', version: 1, name: 'Study', look: { face: 'grin' },
      evidence: [{ feature: 'Face', status: 'observed' }],
    });
    expect(edited.proportions.armLength).toBe(1.24);
    expect(edited.proceduralBody.face).toBe('grin');
    expect(ReferenceStyleSchema.safeParse({
      format: 'wrench.reference-style', version: 1, name: 'Invalid', look: { costume: { diamonds: 50 } },
    }).success).toBe(false);
  });

  it('rebuilds the harlequin face and rig-attached outfit from portable JSON', () => {
    const project = makeShadowHarlequin(CharacterProjectV1Schema.parse({}));
    const json = JSON.stringify(makeCharacterDocument(project));
    const actor = createProceduralActor(JSON.parse(json));
    actor.update(1 / 60, 'walk');
    const face = actor.object.getObjectByName('procedural_face');
    expect(face?.getObjectByName('face_ivory')).toBeTruthy();
    expect(face?.getObjectByName('face_glow')).toBeTruthy();
    expect(actor.object.getObjectByName('harlequin_pleated_skirt')).toBeTruthy();
    expect(JSON.parse(json).project.proceduralBody.hair).toBe('twin-tails');
    const groom = actor.object.getObjectByName('proceduralTwinTails');
    const hairMeshes: THREE.Mesh[] = [];
    groom?.traverse((node) => { if (node instanceof THREE.Mesh) hairMeshes.push(node); });
    expect(hairMeshes).toHaveLength(4);
    expect(hairMeshes.every(({ geometry, material }) => geometry.getAttribute('uv')
      && material instanceof THREE.MeshPhysicalMaterial && material.anisotropy > 0)).toBe(true);
    let textureCount = 0;
    actor.object.traverse((node) => {
      if (!('material' in node)) return;
      for (const material of [node.material].flat()) {
        if (material && typeof material === 'object' && 'map' in material && material.map) textureCount++;
      }
    });
    expect(textureCount).toBe(0);
    actor.dispose();
    expect(Boolean(actor.object.getObjectByName('harlequin_pleated_skirt'))).toBe(false);
  });
});
