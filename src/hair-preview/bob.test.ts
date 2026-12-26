import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createBob } from './bob';

describe('bob shell', () => {
  it('has finite geometry and distinct angular and soft forms', () => {
    const angular=createBob('angular','high',.42);
    const soft=createBob('soft','high',.42);
    try {
      for(const bob of [angular,soft]) {
        bob.group.traverse(object => {
          if(object instanceof THREE.Mesh) {
            for(const attribute of Object.values(object.geometry.attributes))
              expect(Array.from((attribute as THREE.BufferAttribute).array).every(Number.isFinite)).toBe(true);
          }
        });
        bob.update(.016,2);
      }
      expect(soft.stats.triangles).toBeGreaterThan(angular.stats.triangles);
    } finally { angular.dispose(); soft.dispose(); }
  });
});

