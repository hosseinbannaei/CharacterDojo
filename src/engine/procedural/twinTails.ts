import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CanonicalRig } from '../rig/canonicalRig';

export interface TwinTailRecipe {
  length: number;
  dark: string;
  fringe: string;
  spread?: number;
  flow?: number;
  sheen?: number;
  detail?: 'isometric' | 'smooth' | 'closeup';
}

/** Runtime-only shadow harlequin hair, attached in head-local coordinates. */
export function createTwinTails(
  rig: CanonicalRig,
  headScale: number,
  recipe: TwinTailRecipe,
): { dispose(): void; update(dt: number): void } {
  const scale = Math.max(0.1, Number.isFinite(headScale) ? headScale : 1);
  const length = Math.max(0.4, Math.min(3, Number.isFinite(recipe.length) ? recipe.length : 1));
  const spread = clamp(Number.isFinite(recipe.spread) ? recipe.spread! : 1, 0.65, 1.4);
  const flow = clamp(Number.isFinite(recipe.flow) ? recipe.flow! : 0.65, 0, 1);
  const sheen = clamp(Number.isFinite(recipe.sheen) ? recipe.sheen! : 0.6, 0, 1);
  const rings = recipe.detail === 'isometric' ? 16 : recipe.detail === 'closeup' ? 48 : 32;
  const group = new THREE.Group();
  group.name = 'proceduralTwinTails';
  rig.bones.head.add(group);
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const darkMat = new THREE.MeshPhysicalMaterial({ color: recipe.dark, roughness: 0.46 - sheen * 0.22, metalness: 0.02, clearcoat: 0.22 + sheen * 0.42, clearcoatRoughness: 0.34 - sheen * 0.17, anisotropy: 0.18 + sheen * 0.68, anisotropyRotation: Math.PI / 2, side: THREE.DoubleSide });
  const fringeMat = new THREE.MeshPhysicalMaterial({ color: recipe.fringe, roughness: 0.48 - sheen * 0.2, clearcoat: 0.16 + sheen * 0.34, clearcoatRoughness: 0.36 - sheen * 0.17, anisotropy: 0.14 + sheen * 0.62, anisotropyRotation: Math.PI / 2, side: THREE.DoubleSide });
  materials.push(darkMat, fringeMat);

  // Small scalp crown sits over the modeled head (head volume is about 0.2m tall).
  const crownGeo = new THREE.SphereGeometry(1, 12, 7);
  crownGeo.scale(0.092 * scale, 0.052 * scale, 0.088 * scale);
  crownGeo.translate(0, 0.128 * scale, -0.002 * scale);
  geometries.push(crownGeo);
  group.add(new THREE.Mesh(crownGeo, darkMat));

  // Two high-set ties, with broad arcs that stream behind the shoulders.
  const tailPivots: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.078 * scale * spread, 0.145 * scale, -0.012 * scale);
    pivot.rotation.z = side * -0.08;
    group.add(pivot);
    tailPivots.push(pivot);
    const pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.095 * scale * spread, 0.035 * scale, -0.03 * scale),
      new THREE.Vector3(side * 0.19 * scale * spread, 0.005 * scale, -0.10 * scale),
      new THREE.Vector3(side * (0.13 + 0.10 * flow) * scale * spread, -0.13 * length * scale, -0.15 * length * scale),
      new THREE.Vector3(side * (0.15 + 0.04 * flow) * scale * spread, -0.36 * length * scale, -0.17 * length * scale),
      new THREE.Vector3(side * (0.16 + 0.05 * flow) * scale * spread, -0.58 * length * scale, -0.14 * length * scale),
      new THREE.Vector3(side * (0.11 + 0.03 * flow) * scale * spread, -0.74 * length * scale, -0.12 * length * scale),
    ];
    // Layer four flattened locks into a shared silhouette; each has its own S-curve and tapered end.
    const locks: THREE.BufferGeometry[] = [];
    for (let lock = 0; lock < 4; lock++) {
      const across = (lock - 1.5) / 3;
      const clump = pts.map((p, i) => new THREE.Vector3(
        p.x + side * across * (0.025 + i * 0.002) * scale * spread + side * Math.sin(i * 0.8 + lock) * 0.005 * scale * flow,
        p.y,
        p.z + (lock - 1.5) * 0.009 * scale + Math.cos(i * 0.7 + lock) * 0.004 * scale,
      ));
      locks.push(makeTaperedStrand(clump,
        (lock === 1 || lock === 2 ? 0.028 : 0.021) * scale,
        (lock === 0 || lock === 3 ? 0.0012 : 0.0022) * scale,
        rings, 10));
    }
    addLockBatch(pivot, locks, darkMat, geometries);
  }

  // A pale curtain fringe sweeps across the crown; separated points preserve the lock silhouettes.
  const bangs: THREE.BufferGeometry[] = [];
  for (let lock = 0; lock < 5; lock++) {
    const u = lock / 4;
    const x = (u - 0.5) * 0.17;
    bangs.push(makeTaperedStrand([
      new THREE.Vector3(x - 0.025, 0.174 + 0.012 * Math.sin(u * Math.PI), 0.035).multiplyScalar(scale),
      new THREE.Vector3(x + 0.006, 0.169 - 0.008 * u, 0.071).multiplyScalar(scale),
      new THREE.Vector3(x + 0.035, 0.147 - 0.026 * u, 0.094).multiplyScalar(scale),
      new THREE.Vector3(x + 0.052, 0.112 - 0.043 * u, 0.087).multiplyScalar(scale),
    ], (lock === 2 ? 0.021 : 0.016) * scale, 0.0015 * scale, rings, 9));
  }
  addLockBatch(group, bangs, fringeMat, geometries);

  let time = 0;
  return {
    update(dt: number) {
      if (!Number.isFinite(dt) || dt <= 0) return;
      time += Math.min(dt, 0.1);
      tailPivots.forEach((pivot, i) => {
        const side = i === 0 ? -1 : 1;
        pivot.rotation.z = side * (-0.08 + Math.sin(time * 1.25 + i * 1.7) * (0.015 + flow * 0.045));
        pivot.rotation.x = Math.sin(time * 0.9 + i * 2.1) * (0.012 + flow * 0.035);
      });
    },
    dispose() {
      group.removeFromParent();
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
    },
  };
}

function clamp(value: number, min: number, max: number): number { return Math.max(min, Math.min(max, value)); }

function addLockBatch(parent: THREE.Object3D, locks: THREE.BufferGeometry[],
  material: THREE.Material, owned: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(locks);
  for (const lock of locks) lock.dispose();
  if (!geometry) throw new Error('Hair locks must share the same vertex layout.');
  owned.push(geometry);
  parent.add(new THREE.Mesh(geometry, material));
}

function makeTaperedStrand(
  points: THREE.Vector3[],
  rootRadius: number,
  tipRadius: number,
  rings: number,
  radialSegments: number,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const binormal = new THREE.Vector3();
  const reference = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const center = curve.getPoint(t);
    const tangent = curve.getTangent(t).normalize();
    // Project a fixed head-forward reference off the tangent for a stable, non-twisting flattened frame.
    binormal.copy(reference).addScaledVector(tangent, -reference.dot(tangent));
    if (binormal.lengthSq() < 0.04) binormal.set(1, 0, 0).addScaledVector(tangent, -tangent.x);
    binormal.normalize();
    const normal = new THREE.Vector3().crossVectors(tangent, binormal).normalize();
    const swell = THREE.MathUtils.smoothstep(t, 0, .32);
    const taper = THREE.MathUtils.smoothstep(t, .32, 1);
    const width = THREE.MathUtils.lerp(rootRadius * (.68 + .32 * swell), tipRadius, taper);
    const depth = width * 0.34;
    for (let j = 0; j < radialSegments; j++) {
      const angle = (j / radialSegments) * Math.PI * 2;
      const point = center.clone()
        .addScaledVector(normal, Math.cos(angle) * width)
        .addScaledVector(binormal, Math.sin(angle) * depth);
      positions.push(point.x, point.y, point.z);
      uvs.push(t, j / radialSegments);
      if (i < rings) {
        const a = i * radialSegments + j;
        const b = i * radialSegments + (j + 1) % radialSegments;
        indices.push(a, b, a + radialSegments, b, b + radialSegments, a + radialSegments);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
