import * as THREE from 'three';

export type SphereGroomOptions = {
  preset?: 'swept' | 'curled';
  quality?: 'low' | 'high';
  seed?: number;
  hairlineHeight?: number;
};

type GroomResult = {
  group: THREE.Group;
  update(seconds: number): void;
  dispose(): void;
  stats: { triangles: number; batches: number };
};

const spherePoint = (u: number, v: number, lift = 1.012) => {
  const lat = v;
  return new THREE.Vector3(Math.sin(u) * Math.cos(lat), Math.sin(lat), Math.cos(u) * Math.cos(lat)).multiplyScalar(lift);
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function patchGeometry(high: boolean, height: number) {
  const segU = high ? 72 : 40, segV = high ? 24 : 14;
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let j = 0; j <= segV; j++) {
    const t = j / segV;
    for (let i = 0; i <= segU; i++) {
      const u = -Math.PI + (i / segU) * Math.PI * 2;
      const front = Math.pow(Math.max(0, Math.cos(u)), 2);
      const hairline = .02 + front * height
        - .18 * Math.max(0, -Math.cos(u))
        + front * (.025 * Math.cos(3 * u) - .045 * Math.exp(-Math.pow(u / .18, 2)));
      const p = spherePoint(u, THREE.MathUtils.lerp(hairline, 1.56, t), 1.025);
      positions.push(p.x, p.y, p.z); uvs.push(i / segU, t);
      if (i < segU && j < segV) { const a = j * (segU + 1) + i, b = a + segU + 1; indices.push(a, a + 1, b, b, a + 1, b + 1); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(indices); g.computeVertexNormals(); return g;
}

/** Compile deterministic clumped locks around a unit scalp sphere (Y up, +Z front). */
export function createSphereGroom(options: SphereGroomOptions = {}): GroomResult {
  const high = options.quality === 'high', curled = options.preset === 'curled';
  const random = rng(options.seed ?? 7319), group = new THREE.Group();
  const materials: THREE.Material[] = [], geometries: THREE.BufferGeometry[] = [];
  const capMat = new THREE.MeshPhysicalMaterial({ color: curled ? 0x362018 : 0x302018, roughness: 0.4, metalness: 0, sheen: 0.22, sheenColor: 0x68442e, anisotropy: 0.62 });
  const lockMat = new THREE.MeshPhysicalMaterial({ color: curled ? 0x503321 : 0x45301f, roughness: 0.39, metalness: 0, sheen: 0.27, sheenColor: 0x79583f, anisotropy: 0.68, side: THREE.DoubleSide });
  const fineMat = new THREE.MeshPhysicalMaterial({ color: 0x62452f, roughness: 0.4, sheen: 0.24, anisotropy: 0.65, side: THREE.DoubleSide });
  materials.push(capMat, lockMat, fineMat);
  const height = THREE.MathUtils.clamp(options.hairlineHeight ?? .42, .2, .65);
  const cap = patchGeometry(high, height); geometries.push(cap); group.add(new THREE.Mesh(cap, capMat));

  // Each guide is sampled as a smooth centerline and swept with an elliptical section.
  const p: number[] = [], uv: number[] = [], ix: number[] = [];
  const guideCount = high ? (curled ? 48 : 42) : (curled ? 30 : 26);
  const around = high ? 8 : 6, steps = high ? 26 : 18;
  for (let k = 0; k < guideCount; k++) {
    const side = k % 2 ? -1 : 1, lane = Math.floor(k / 2), f = lane / Math.ceil(guideCount / 2);
    // Roots start near the off-center part and sweep across the crown to front, temple, or nape.
    const rootU = side * (0.12 + f * 1.95) + (random() - 0.5) * 0.16;
    const rootLat = 1.13 + random() * 0.30;
    const sweep = side * (0.65 + f * 1.15);
    const endU = rootU + sweep + (curled ? 0 : side * 0.16);
    const endLat = 0.05 + f * 0.55 + random() * 0.08;
    const width = (curled ? 0.073 : 0.132) * (0.85 + random() * 0.3);
    const depth = width * (curled ? 0.52 : 0.31);
    const base = p.length / 3;
    const guidePoint = (t: number) => {
      const lead = THREE.MathUtils.smoothstep(t, 0, .25);
      const u = rootU + (endU - rootU) * t
        + (curled ? Math.sin(t * Math.PI * 3.5 + k) * .07 * lead : Math.sin(t * Math.PI) * side * .1);
      const lat = THREE.MathUtils.lerp(rootLat, endLat, t)
        + (curled ? Math.sin(t * Math.PI * 4.5 + k * .7) * .07 * lead : 0);
      const lift = 1.037 + Math.sin(t * Math.PI) * (.065 + (k % 3) * .009);
      return spherePoint(u, lat, lift);
    };
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const center = guidePoint(t);
      const tangent = guidePoint(Math.min(1, t + .003)).sub(guidePoint(Math.max(0, t - .003))).normalize();
      let across = new THREE.Vector3().crossVectors(tangent, center.clone().normalize()).normalize();
      if (across.lengthSq() < 0.01) across.set(1, 0, 0);
      const normal = new THREE.Vector3().crossVectors(across, tangent).normalize();
      const taper = Math.pow(Math.sin(Math.PI * (0.035 + t * 0.965)), 0.7) * (1 - 0.22 * t) + 0.025;
      for (let q = 0; q <= around; q++) {
        const a = q / around * Math.PI * 2;
        const v = center.clone().addScaledVector(across, Math.cos(a) * width * taper).addScaledVector(normal, Math.sin(a) * depth * taper);
        p.push(v.x, v.y, v.z); uv.push(t, q / around);
        if (s < steps && q < around) { const n = base + s * (around + 1) + q, m = n + around + 1; ix.push(n, n + 1, m, n + 1, m + 1, m); }
      }
    }
  }
  const locks = new THREE.BufferGeometry(); locks.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); locks.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); locks.setIndex(ix); locks.computeVertexNormals(); geometries.push(locks); group.add(new THREE.Mesh(locks, lockMat));

  // Fine curved strands echo the principal flow and make the silhouette breathe.
  const fineP: number[] = [], fineUv: number[] = [], fineIx: number[] = [], hairs = high ? 18 : 7, fineSteps = high ? 16 : 10, fineSides = 4;
  for (let h = 0; h < hairs; h++) {
    const u0 = (random() - 0.5) * 3.0, lat0 = 0.82 + random() * 0.48, base = fineP.length / 3;
    const phase = random() * Math.PI * 2, len = 0.28 + random() * 0.42;
    const drift = random() * .025;
    for (let s = 0; s <= fineSteps; s++) {
      const t = s / fineSteps, u = u0 + Math.sin(phase + t * 2.4) * 0.055 + t * drift, lat = lat0 - t * len;
      const c = spherePoint(u, lat, 1.045 + 0.01 * Math.sin(t * Math.PI));
      const tangent = new THREE.Vector3(0, -1, 0.1), across = new THREE.Vector3().crossVectors(tangent, c).normalize(), normal = new THREE.Vector3().crossVectors(across, tangent).normalize();
      const r = 0.0045 * (1 - t) + 0.0008;
      for (let q = 0; q <= fineSides; q++) {
        const a = q / fineSides * Math.PI * 2, v = c.clone().addScaledVector(across, Math.cos(a) * r).addScaledVector(normal, Math.sin(a) * r);
        fineP.push(v.x, v.y, v.z); fineUv.push(t, q / fineSides);
        if (s < fineSteps && q < fineSides) { const n = base + s * (fineSides + 1) + q, m = n + fineSides + 1; fineIx.push(n, n + 1, m, n + 1, m + 1, m); }
      }
    }
  }
  const fine = new THREE.BufferGeometry(); fine.setAttribute('position', new THREE.Float32BufferAttribute(fineP, 3)); fine.setAttribute('uv', new THREE.Float32BufferAttribute(fineUv, 2)); fine.setIndex(fineIx); fine.computeVertexNormals(); geometries.push(fine); group.add(new THREE.Mesh(fine, fineMat));
  const rest = group.rotation.z;
  return {
    group,
    update(seconds) { group.rotation.z = rest + Math.sin(seconds * 1.35) * 0.012; group.rotation.x = Math.sin(seconds * 0.8) * 0.008; },
    dispose() { group.removeFromParent(); geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); },
    stats: { triangles: cap.index!.count / 3 + locks.index!.count / 3 + fine.index!.count / 3, batches: 3 },
  };
}
