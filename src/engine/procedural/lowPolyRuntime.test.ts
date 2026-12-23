import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  createLowPolyMidnightDuchessProject,
  createProceduralActor,
  makeCharacterDocument,
  RECOMMENDED_BODY_OPTIONS,
  RECOMMENDED_HAIR_SHADING,
} from './runtime';
import { RECOMMENDED_MATERIAL_ENHANCEMENTS } from '../shaders/noirToonMaterial';

function countActorTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !obj.userData.isOutline) {
      const pos = obj.geometry.getAttribute('position');
      if (pos) tris += Math.floor(pos.count / 3);
    }
  });
  return tris;
}

describe('lowPolyRuntime parity and live lighting switch', () => {
  it('switches lighting mode on the same actor without rebuilding or losing pose', () => {
    const project = createLowPolyMidnightDuchessProject();
    project.material.referenceLighting = true;
    const actor = createProceduralActor(makeCharacterDocument(project), 'sunlit_field');
    try {
      actor.update(0.1, 'walk');
      const rootRef = actor.object;
      const beforeRot = actor.rig.bones['upperLeg.L'].rotation.x;

      actor.setLighting('dungeon_torch');

      expect(actor.object).toBe(rootRef);
      expect(actor.rig.bones['upperLeg.L'].rotation.x).toBeCloseTo(beforeRot, 6);

      const customMats: THREE.ShaderMaterial[] = [];
      actor.object.traverse((obj) => {
        if (obj instanceof THREE.Mesh && !obj.userData.isOutline) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m instanceof THREE.ShaderMaterial) customMats.push(m);
          }
        }
      });
      expect(customMats.length).toBeGreaterThan(0);
    } finally {
      actor.dispose();
    }
  });

  it('produces identical geometry and face count for referenceLighting:true with enhanced options on or off', () => {
    const project = createLowPolyMidnightDuchessProject();
    project.material.referenceLighting = true;
    const doc = makeCharacterDocument(project);

    const actorDefault = createProceduralActor(doc, 'sunlit_field');
    const actorEnhanced = createProceduralActor(doc, 'sunlit_field', {
      face: { animate: true },
      body: RECOMMENDED_BODY_OPTIONS,
      materialEnhancements: RECOMMENDED_MATERIAL_ENHANCEMENTS,
      hair: { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING },
    });

    try {
      expect(countActorTriangles(actorDefault.object)).toBe(countActorTriangles(actorEnhanced.object));
    } finally {
      actorDefault.dispose();
      actorEnhanced.dispose();
    }
  });
});
