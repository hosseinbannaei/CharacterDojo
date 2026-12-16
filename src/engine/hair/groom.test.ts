import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createSphereGroom } from './groom';

function meshesIn(group: THREE.Group): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  group.traverse((object) => { if (object instanceof THREE.Mesh) meshes.push(object); });
  return meshes;
}

function geometryHash(group: THREE.Group): number {
  let hash = 0x811c9dc5;
  const bits = new DataView(new ArrayBuffer(4));
  for (const { geometry } of meshesIn(group)) {
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      for (const value of [position.getX(i), position.getY(i), position.getZ(i)]) {
        bits.setFloat32(0, value, true);
        hash = Math.imul(hash ^ bits.getUint32(0, true), 0x01000193);
      }
    }
  }
  return hash >>> 0;
}

describe('sphere groom', () => {
  it('builds distinct, deterministic, asset-free looks with bounded geometry', () => {
    const a = createSphereGroom({ preset: 'swept', quality: 'high', seed: 3 });
    const b = createSphereGroom({ preset: 'swept', quality: 'high', seed: 3 });
    const curled = createSphereGroom({ preset: 'curled', quality: 'high', seed: 3 });
    const low = createSphereGroom({ preset: 'swept', quality: 'low', seed: 3 });
    try {
      expect(geometryHash(a.group)).toBe(geometryHash(b.group));
      expect(geometryHash(a.group)).not.toBe(geometryHash(curled.group));
      expect(low.stats.triangles).toBeLessThan(a.stats.triangles);
      for (const groom of [a, curled, low]) {
        expect(groom.stats.triangles).toBeGreaterThan(0);
        expect(groom.stats.triangles).toBeLessThanOrEqual(45_000);
        expect(groom.stats.batches).toBeLessThanOrEqual(6);
        let invalidAttributes = 0;
        let texturedMaterials = 0;
        for (const mesh of meshesIn(groom.group)) {
          const { position, normal, uv } = mesh.geometry.attributes;
          if (!position || !normal || !uv || !position.array.every(Number.isFinite)
            || !normal.array.every(Number.isFinite)
            || !uv.array.every((value) => Number.isFinite(value) && value >= 0 && value <= 1)) invalidAttributes++;
          for (const material of [mesh.material].flat()) {
            if ('map' in material && material.map) texturedMaterials++;
          }
        }
        expect(invalidAttributes).toBe(0);
        expect(texturedMaterials).toBe(0);
        const cap = meshesIn(groom.group)[0].geometry;
        const { position, normal } = cap.attributes;
        let outward = 0;
        for (let i = 0; i < position.count; i++) {
          const facing = position.getX(i) * normal.getX(i) + position.getY(i) * normal.getY(i)
            + position.getZ(i) * normal.getZ(i);
          if (facing > 0) outward++;
        }
        expect(outward / position.count).toBeGreaterThan(.98);
      }
    } finally {
      for (const groom of [a, b, curled, low]) groom.dispose();
    }
  });
});
