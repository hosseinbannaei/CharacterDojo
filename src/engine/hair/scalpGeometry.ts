import * as THREE from 'three';
import { headSection, profileRings } from './scalp';

/** Normalized +Z-forward head shared by the Hair Lab and authored hairstyles. */
export function createScalpHeadGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const sides = headSection.length;
  for (const [row, [y, width, front, back]] of profileRings.entries()) {
    for (const [index, [x, z]] of headSection.entries()) {
      positions.push(x * width, y, z * (z >= 0 ? front : back));
      if (row === 0) continue;
      const current = row * sides + index;
      const next = row * sides + (index + 1) % sides;
      indices.push(current - sides, current, next - sides, next - sides, current, next);
    }
  }
  const crown = positions.length / 3;
  const chin = crown + 1;
  const lowestRing = (profileRings.length - 1) * sides;
  positions.push(0, profileRings[0][0], 0, 0, profileRings.at(-1)![0], 0);
  for (let index = 0; index < sides; index++) {
    const next = (index + 1) % sides;
    indices.push(crown, index, next, chin, lowestRing + next, lowestRing + index);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export interface ScalpFrame {
  center: THREE.Vector3;
  scale: THREE.Vector3;
}

/** Preserve the dimensions and rest-space placement of the original head slot. */
export function fitScalpHeadGeometry(target: THREE.BufferGeometry): {
  geometry: THREE.BufferGeometry;
  frame: ScalpFrame;
} {
  const geometry = createScalpHeadGeometry();
  geometry.computeBoundingBox();
  target.computeBoundingBox();
  const sourceBounds = geometry.boundingBox!;
  const targetBounds = target.boundingBox!;
  const scale = targetBounds.getSize(new THREE.Vector3()).divide(sourceBounds.getSize(new THREE.Vector3()));
  const center = targetBounds.getCenter(new THREE.Vector3())
    .sub(sourceBounds.getCenter(new THREE.Vector3()).multiply(scale));
  geometry.scale(scale.x, scale.y, scale.z);
  geometry.translate(center.x, center.y, center.z);
  return { geometry, frame: { center, scale } };
}
