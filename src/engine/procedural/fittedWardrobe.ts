import * as THREE from 'three';
import { computeBoneRestWorldPositions } from '../rig/canonicalRig';
import type { CharacterProjectV1 } from '../schema/characterSchema';
import type { ProceduralBodyMesh } from './body';

/** Rigid chest armor sampled from the actual regenerated body at its rest pose. */
export function createFittedArmor(outputs: ProceduralBodyMesh[], project: CharacterProjectV1) {
  const geometry = new THREE.BufferGeometry();
  const ray = new THREE.Raycaster();
  const sourceMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const source = outputs.filter(({ slot }) => slot === 'body' || slot === 'torso')
    .map(({ geometry: base }) => new THREE.Mesh(base, sourceMaterial));
  const chest = computeBoneRestWorldPositions(project.proportions).chest;
  const radius = 0.16 * project.proportions.bulk * project.proportions.torsoBulk;
  const height = 0.14 * project.proportions.torsoLength;
  const positions: number[] = [];
  const corners = project.proceduralBody.detail === 'isometric' ? 10 : 16;
  const stations = [
    { t: 0.04, thickness: 0.012 }, { t: 0, thickness: 0.027 },
    { t: 0.23, thickness: 0.039 }, { t: 0.78, thickness: 0.026 },
    { t: 1, thickness: 0.022 }, { t: 0.97, thickness: 0.011 },
  ];
  for (const { t, thickness } of stations) {
    for (let k = 0; k < corners; k++) {
      const angle = (k + 0.5) * Math.PI * 2 / corners;
      const direction = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
      const y = t * height - 0.018;
      ray.set(new THREE.Vector3(chest.x, chest.y + y, chest.z), direction);
      const hit = ray.intersectObjects(source, false)[0];
      const distance = (hit?.distance ?? radius * (0.7 + 0.3 * Math.abs(direction.x))) + thickness;
      positions.push(direction.x * distance, y, direction.z * distance);
    }
  }
  sourceMaterial.dispose();

  const index: number[] = [];
  for (let row = 0; row < stations.length - 1; row++) {
    for (let k = 0; k < corners; k++) {
      const next = (k + 1) % corners;
      const a = row * corners + k;
      const b = row * corners + next;
      const c = (row + 1) * corners + k;
      const d = (row + 1) * corners + next;
      index.push(a, b, c, b, d, c);
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.setAttribute('_outlineNormal', geometry.getAttribute('normal').clone());
  const mesh = new THREE.Mesh(geometry);
  mesh.name = 'procedural_chest_armor';
  return mesh;
}
