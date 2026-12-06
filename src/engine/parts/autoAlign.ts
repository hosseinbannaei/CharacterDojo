import * as THREE from 'three';
import { SLOT_BONE_TARGETS } from '../rig/canonicalRig';
import type { PartTransform } from '../../store/useCharacterStore';

const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * Exact 3x3 symmetric Jacobi eigensolver returning orthonormal eigenvectors
 * sorted from largest to smallest eigenvalue.
 */
export function computeEigenVectors3x3(cov: [number, number, number, number, number, number]): THREE.Vector3[] {
  const [cxx, cxy, cxz, cyy, cyz, czz] = cov;
  const a = [
    [cxx, cxy, cxz],
    [cxy, cyy, cyz],
    [cxz, cyz, czz],
  ];
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  for (let sweep = 0; sweep < 20; sweep++) {
    for (let p = 0; p < 2; p++) {
      for (let q = p + 1; q < 3; q++) {
        const apq = a[p][q];
        if (Math.abs(apq) < 1e-12) continue;

        const theta = 0.5 * Math.atan2(2 * apq, a[q][q] - a[p][p]);
        const c = Math.cos(theta);
        const s = Math.sin(theta);

        const app = c * c * a[p][p] - 2 * s * c * apq + s * s * a[q][q];
        const aqq = s * s * a[p][p] + 2 * s * c * apq + c * c * a[q][q];
        a[p][q] = 0;
        a[q][p] = 0;
        a[p][p] = app;
        a[q][q] = aqq;

        for (let r = 0; r < 3; r++) {
          if (r === p || r === q) continue;
          const arp = c * a[r][p] - s * a[r][q];
          const arq = s * a[r][p] + c * a[r][q];
          a[r][p] = arp;
          a[p][r] = arp;
          a[r][q] = arq;
          a[q][r] = arq;
        }

        for (let r = 0; r < 3; r++) {
          const vrp = c * v[r][p] - s * v[r][q];
          const vrq = s * v[r][p] + c * v[r][q];
          v[r][p] = vrp;
          v[r][q] = vrq;
        }
      }
    }
  }

  const pairs = [0, 1, 2]
    .map((idx) => ({
      val: a[idx][idx],
      vec: new THREE.Vector3(v[0][idx], v[1][idx], v[2][idx]).normalize(),
    }))
    .sort((x, y) => y.val - x.val);

  return pairs.map((p) => p.vec);
}

/**
 * Computes a best-fit defaultTransform aligning a loaded part's principal axis
 * and length to its canonical socket bone line.
 */
export function autoAlignPartToSlot(
  object3D: THREE.Object3D,
  slot: string,
  coversSlots?: string[],
): PartTransform {
  object3D.updateMatrixWorld(true);
  const invRoot = object3D.matrixWorld.clone().invert();
  const pts: THREE.Vector3[] = [];

  object3D.traverse((obj) => {
    if (obj.userData.isOutline || !(obj instanceof THREE.Mesh)) return;
    const posAttr = obj.geometry?.attributes?.position;
    if (!posAttr) return;
    const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    for (let i = 0; i < posAttr.count; i++) {
      pts.push(new THREE.Vector3(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(relMat));
    }
  });

  if (pts.length === 0) {
    return { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };
  }

  const centroid = new THREE.Vector3();
  for (const p of pts) centroid.add(p);
  centroid.divideScalar(pts.length);

  let cxx = 0, cxy = 0, cxz = 0, cyy = 0, cyz = 0, czz = 0;
  for (const p of pts) {
    const dx = p.x - centroid.x;
    const dy = p.y - centroid.y;
    const dz = p.z - centroid.z;
    cxx += dx * dx;
    cxy += dx * dy;
    cxz += dx * dz;
    cyy += dy * dy;
    cyz += dy * dz;
    czz += dz * dz;
  }
  const invN = 1 / pts.length;
  const eigenVecs = computeEigenVectors3x3([
    cxx * invN,
    cxy * invN,
    cxz * invN,
    cyy * invN,
    cyz * invN,
    czz * invN,
  ]);

  const target = SLOT_BONE_TARGETS[slot] ?? {
    axis: [0, 1, 0],
    length: 0.25,
    thickerAtStart: false,
    defaultSkinMode: 'rigid',
  };
  const targetDir = new THREE.Vector3(...target.axis).normalize();

  let targetLength = target.length;
  let midOffsetY = 0;
  if (slot === 'upperLeg' && coversSlots?.includes('lowerLeg')) {
    targetLength = 0.87;
    midOffsetY = -0.205;
  } else if (slot === 'upperArm' && coversSlots?.includes('lowerArm')) {
    targetLength = 0.49;
    midOffsetY = -0.115;
  }

  // Wide axial parts (torso, pelvis, head, neck, hair) pick the eigenvector closest to up-axis
  // so broad torsos/hips stay upright instead of rotating 90 degrees onto their side.
  const axialSlots = new Set(['head', 'hair', 'neck', 'torso', 'pelvis']);
  let meshAxis = eigenVecs[0].clone();
  if (axialSlots.has(slot)) {
    let bestDot = -1;
    for (const ev of eigenVecs) {
      const d = Math.abs(ev.dot(targetDir));
      if (d > bestDot) {
        bestDot = d;
        meshAxis = ev.clone();
      }
    }
  }

  // Project onto meshAxis to compare cross-section radius at both ends
  let minT = Infinity;
  let maxT = -Infinity;
  const projs = new Float32Array(pts.length);
  const radSq = new Float32Array(pts.length);
  const delta = new THREE.Vector3();
  const perp = new THREE.Vector3();

  for (let i = 0; i < pts.length; i++) {
    delta.copy(pts[i]).sub(centroid);
    const t = delta.dot(meshAxis);
    projs[i] = t;
    perp.copy(delta).addScaledVector(meshAxis, -t);
    radSq[i] = perp.lengthSq();
    if (t < minT) minT = t;
    if (t > maxT) maxT = t;
  }

  const spanRaw = Math.max(1e-5, maxT - minT);
  const lowThresh = minT + 0.25 * spanRaw;
  const highThresh = maxT - 0.25 * spanRaw;
  let sumLow = 0, countLow = 0, sumHigh = 0, countHigh = 0;
  for (let i = 0; i < pts.length; i++) {
    if (projs[i] <= lowThresh) {
      sumLow += radSq[i];
      countLow++;
    } else if (projs[i] >= highThresh) {
      sumHigh += radSq[i];
      countHigh++;
    }
  }
  const r2Low = countLow > 0 ? sumLow / countLow : 0;
  const r2High = countHigh > 0 ? sumHigh / countHigh : 0;

  // High end along meshAxis maps onto +targetDir; low end maps onto -targetDir.
  // For downward limbs (targetDir = -Y), start joint is at -targetDir (+Y, i.e. low end? Wait:
  // after q maps meshAxis -> targetDir, -meshAxis maps to -targetDir = +Y (start joint!))
  let shouldFlip = false;
  if (Math.abs(r2High - r2Low) > 0.08 * Math.max(r2High, r2Low, 1e-6)) {
    const startShouldBeNegTargetDir = true;
    const thickerOnHigh = r2High > r2Low;
    if (target.thickerAtStart) {
      shouldFlip = startShouldBeNegTargetDir ? thickerOnHigh : !thickerOnHigh;
    } else {
      shouldFlip = startShouldBeNegTargetDir ? !thickerOnHigh : thickerOnHigh;
    }
  } else {
    shouldFlip = meshAxis.dot(targetDir) < 0;
  }
  if (shouldFlip) meshAxis.negate();

  const q = new THREE.Quaternion().setFromUnitVectors(meshAxis, targetDir);
  const min = new THREE.Vector3(Infinity, Infinity, Infinity);
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  const tmp = new THREE.Vector3();
  for (const p of pts) {
    tmp.copy(p).applyQuaternion(q);
    min.min(tmp);
    max.max(tmp);
  }

  const span = slot === 'foot' ? max.z - min.z : max.y - min.y;
  const s = round3(targetLength / Math.max(0.01, span));
  const center = min.clone().add(max).multiplyScalar(0.5);
  const euler = new THREE.Euler().setFromQuaternion(q, 'XYZ');

  return {
    position: [
      round3(-center.x * s),
      round3(-center.y * s + midOffsetY),
      round3(-center.z * s),
    ],
    rotation: [
      round1(THREE.MathUtils.radToDeg(euler.x)),
      round1(THREE.MathUtils.radToDeg(euler.y)),
      round1(THREE.MathUtils.radToDeg(euler.z)),
    ],
    scale: [s, s, s],
  };
}

/**
 * Nudge helper for Asset Manager quick buttons: rolls or flips a transform around the slot bone axis.
 */
export function nudgeTransformAroundBone(
  tr: PartTransform,
  slot: string,
  kind: 'roll90' | 'flip180',
): PartTransform {
  const targetAxis = new THREE.Vector3(...(SLOT_BONE_TARGETS[slot]?.axis ?? [0, 1, 0])).normalize();
  const curQ = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(
      THREE.MathUtils.degToRad(tr.rotation[0]),
      THREE.MathUtils.degToRad(tr.rotation[1]),
      THREE.MathUtils.degToRad(tr.rotation[2]),
      'XYZ',
    ),
  );
  const rotAxis =
    kind === 'roll90'
      ? targetAxis
      : Math.abs(targetAxis.y) > 0.7
        ? new THREE.Vector3(1, 0, 0)
        : new THREE.Vector3(0, 1, 0);
  const deltaQ = new THREE.Quaternion().setFromAxisAngle(
    rotAxis,
    THREE.MathUtils.degToRad(kind === 'roll90' ? 90 : 180),
  );
  const nextQ = deltaQ.multiply(curQ);
  const euler = new THREE.Euler().setFromQuaternion(nextQ, 'XYZ');
  return {
    position: [...tr.position] as [number, number, number],
    rotation: [
      round1(THREE.MathUtils.radToDeg(euler.x)),
      round1(THREE.MathUtils.radToDeg(euler.y)),
      round1(THREE.MathUtils.radToDeg(euler.z)),
    ],
    scale: [...tr.scale] as [number, number, number],
  };
}
