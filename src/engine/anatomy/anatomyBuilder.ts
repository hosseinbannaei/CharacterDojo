import * as THREE from 'three';
import type { AnatomyPack } from './anatomyData';
import type { AnatomyConfig, AnatomyElongation } from './anatomySchema';
import {
  buildLodBodyGeometry,
  getCachedAnatomyLodPack,
  resolveDetailTier,
  type AnatomyLodPack,
} from './anatomyLod';

export interface AnatomyLandmarks {
  height: number;
  headTop: THREE.Vector3;
  headCenter: THREE.Vector3;
  headWidth: number;
  headDepth: number;
  headHeight: number;
  eyeL: THREE.Vector3;
  eyeR: THREE.Vector3;
  eyeRadius: number;
  noseTip: THREE.Vector3;
  mouthCenter: THREE.Vector3;
  mouthWidth: number;
  chin: THREE.Vector3;
  neckTopY: number;
  neckBaseY: number;
  shoulderY: number;
  shoulderHalfW: number;
  bustY: number;
  waistY: number;
  hipY: number;
  crotchY: number;
  kneeY: number;
  ankleY: number;
  ballY: number;
  footL: THREE.Vector3;
  footR: THREE.Vector3;
  ballL: THREE.Vector3;
  ballR: THREE.Vector3;
  boneWorldHeads: THREE.Vector3[];
  bodyRestPositions: Float32Array; // [bodyVertCount * 3] pre-subdiv welded positions
  bodyRestNormals: Float32Array; // [bodyVertCount * 3] smooth welded normals
}

export interface EvaluatedAnatomy {
  /** Welded unique body positions (13,380 * 3) */
  bodyPositions: Float32Array;
  /** Render-vertex body positions (14,517 * 3) */
  bodyRenderPositions: Float32Array;
  /** Render-vertex normals welded across UV seams */
  bodyRenderNormals: Float32Array;
  /** Welded body normals (13,380 * 3) */
  bodyNormals: Float32Array;
  /** Deformed body BufferGeometry (level 0 or Catmull-Clark level 1) */
  bodyGeometry: THREE.BufferGeometry;
  /** Rest positions attribute copied into `aRestPos` for seam-free procedural shading */
  bodyBoneIndices: Uint8Array;
  bodyBoneWeights: Uint8Array;
  /** Submesh geometries (already skinned weights attached) */
  submeshGeometries: Map<string, THREE.BufferGeometry>;
  /** 53-bone Three.js skeleton */
  bones: THREE.Bone[];
  boneByName: Map<string, THREE.Bone>;
  boneRestLocalQuats: THREE.Quaternion[];
  boneRestLocalPos: THREE.Vector3[];
  skeleton: THREE.Skeleton;
  rootBone: THREE.Bone;
  /** Anatomical landmarks measured directly from the deformed mesh */
  landmarks: AnatomyLandmarks;
  /** Live morph deltas for real-time facial expressions (blink, slit, smirk, brow) */
  expressionDeltas: Map<string, Float32Array>;
  subdivLevel: 0 | 1;
  detailTierLabel: string;
  bodyTriCount: number;
}


function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

function bell(x: number, center: number, halfWidth: number): number {
  const d = (x - center) / Math.max(1e-5, halfWidth);
  if (Math.abs(d) >= 1) return 0;
  const c = 1 - d * d;
  return c * c;
}

/**
 * Compute area-weighted smooth normals on the welded body mesh.
 * Eliminates every shading seam along UV boundaries!
 */
export function computeWeldedNormals(
  positions: Float32Array,
  vertCount: number,
  quads: Uint16Array,
): Float32Array {
  const normals = new Float32Array(vertCount * 3);
  const qCount = quads.length / 4;
  for (let q = 0; q < qCount; q++) {
    const i0 = quads[q * 4 + 0];
    const i1 = quads[q * 4 + 1];
    const i2 = quads[q * 4 + 2];
    const i3 = quads[q * 4 + 3];

    const ax = positions[i2 * 3] - positions[i0 * 3];
    const ay = positions[i2 * 3 + 1] - positions[i0 * 3 + 1];
    const az = positions[i2 * 3 + 2] - positions[i0 * 3 + 2];

    const bx = positions[i3 * 3] - positions[i1 * 3];
    const by = positions[i3 * 3 + 1] - positions[i1 * 3 + 1];
    const bz = positions[i3 * 3 + 2] - positions[i1 * 3 + 2];

    // Diagonal cross product gives exact quad area-weighted normal
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;

    for (const vi of [i0, i1, i2, i3]) {
      normals[vi * 3] += nx;
      normals[vi * 3 + 1] += ny;
      normals[vi * 3 + 2] += nz;
    }
  }
  for (let i = 0; i < vertCount; i++) {
    const nx = normals[i * 3];
    const ny = normals[i * 3 + 1];
    const nz = normals[i * 3 + 2];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-8) {
      normals[i * 3] = nx / len;
      normals[i * 3 + 1] = ny / len;
      normals[i * 3 + 2] = nz / len;
    } else {
      normals[i * 3 + 1] = 1;
    }
  }
  return normals;
}

/**
 * Analytical fashion proportion deformation applied smoothly on top of MPFB2 morphs.
 * Keeps topology 100% continuous and moves both vertices AND bone rest heads identically.
 */
function applyElongationToPoint(
  x: number,
  y: number,
  z: number,
  isBodyVert: boolean,
  el: AnatomyElongation,
  ref: {
    hipY: number;
    waistY: number;
    bustY: number;
    shoulderY: number;
    neckTopY: number;
    ankleY: number;
    headCenterZ: number;
    headCenterY: number;
  },
): [number, number, number] {
  let ox = x;
  let oy = y;
  let oz = z;

  const isTorsoCore = Math.abs(x) < 0.215;

  // 1. Leg elongation (below hipY)
  if (el.legElongation !== 1.0) {
    const legSpan = Math.max(0.1, ref.hipY - ref.ankleY);
    const dyLeg = legSpan * (el.legElongation - 1.0);
    if (y <= ref.ankleY) {
      oy = y;
    } else if (y < ref.hipY) {
      const t = (y - ref.ankleY) / legSpan;
      // Slightly favor longer thighs/shins harmoniously
      oy = ref.ankleY + legSpan * el.legElongation * Math.pow(t, 0.985);
    } else {
      oy = y + dyLeg;
    }
  }

  const hipShiftY = (ref.hipY - ref.ankleY) * (el.legElongation - 1.0);
  const shoulderY = ref.shoulderY + hipShiftY;
  const neckTopY = ref.neckTopY + hipShiftY;
  const headCY = ref.headCenterY + hipShiftY;

  // 2. Torso elongation (between hip and shoulder)
  if (el.torsoElongation !== 1.0) {
    const torsoSpan = Math.max(0.1, shoulderY - (ref.hipY + hipShiftY));
    const dyT = torsoSpan * (el.torsoElongation - 1.0);
    const hipYNow = ref.hipY + hipShiftY;
    if (oy > hipYNow && oy < shoulderY) {
      const t = (oy - hipYNow) / torsoSpan;
      oy = hipYNow + t * torsoSpan * el.torsoElongation;
    } else if (oy >= shoulderY) {
      oy += dyT;
    }
  }

  const torsoShiftY = (ref.shoulderY - ref.hipY) * (el.torsoElongation - 1.0);
  const neckBaseYNow = shoulderY + torsoShiftY;
  const neckTopYNow = neckTopY + torsoShiftY;
  const headCYNow = headCY + torsoShiftY;

  // 3. Neck elongation & slimming
  if (el.neckElongation !== 1.0) {
    const neckSpan = Math.max(0.03, neckTopYNow - neckBaseYNow);
    const dyN = neckSpan * (el.neckElongation - 1.0);
    if (oy > neckBaseYNow && oy < neckTopYNow) {
      const t = (oy - neckBaseYNow) / neckSpan;
      oy = neckBaseYNow + t * neckSpan * el.neckElongation;
    } else if (oy >= neckTopYNow) {
      oy += dyN;
    }
  }

  const neckShiftY = (neckTopYNow - neckBaseYNow) * (el.neckElongation - 1.0);
  const headCYFinal = headCYNow + neckShiftY;

  // 4. Sculpted waist cincher (exclude arms!)
  if (el.waistCincher !== 1.0 && isTorsoCore) {
    const waistW = bell(y, ref.waistY, 0.135);
    const s = 1 + (el.waistCincher - 1) * waistW;
    ox *= s;
    const zCenter = 0.02;
    oz = zCenter + (oz - zCenter) * (1 + (el.waistCincher - 1) * waistW * 0.65);
  }

  // 5. Rounded hip flare & glute curve (exclude arms!)
  if (el.hipFlare !== 1.0 && isTorsoCore) {
    const hipW = bell(y, ref.hipY - 0.02, 0.155);
    const sX = 1 + (el.hipFlare - 1) * hipW;
    ox *= sX;
    if (z < 0.0) {
      oz *= 1 + (el.hipFlare - 1) * hipW * 0.52;
    } else {
      oz *= 1 + (el.hipFlare - 1) * hipW * 0.25;
    }
  }

  // 6. Subtle bust sculpt (front torso only)
  if (el.bustSculpt !== 1.0 && isTorsoCore && z > 0.04) {
    const bustW = bell(y, ref.bustY - 0.015, 0.105) * smoothstep(0.03, 0.11, z);
    const bDelta = el.bustSculpt - 1;
    oz += bustW * bDelta * 0.045;
    ox *= 1 + bustW * bDelta * 0.06;
  }

  // 7. Shoulder sculpt (graceful slight width adjustment)
  if (el.shoulderSculpt !== 1.0) {
    const shW = bell(y, ref.shoulderY - 0.01, 0.10);
    ox *= 1 + (el.shoulderSculpt - 1) * shW * 0.45;
  }

  // 8. Slender graceful neck
  if (el.neckSlim !== 1.0 && Math.abs(x) < 0.09) {
    const nkW = bell(y, (ref.shoulderY + ref.neckTopY) * 0.5 + 0.01, 0.065);
    ox *= 1 + (el.neckSlim - 1) * nkW;
    const zC = 0.01;
    oz = zC + (oz - zC) * (1 + (el.neckSlim - 1) * nkW * 0.65);
  }

  // 9. Sculpted thighs & calves (keep inner thigh gap clean)
  if (el.thighSculpt !== 1.0 && y > ref.ankleY + 0.28 && y < ref.hipY - 0.03 && Math.abs(x) > 0.008) {
    const thW = bell(y, ref.hipY - 0.19, 0.19);
    const legCenterX = x > 0 ? 0.11 : -0.11;
    const legCenterZ = 0.015;
    ox = legCenterX + (ox - legCenterX) * (1 + (el.thighSculpt - 1) * thW);
    oz = legCenterZ + (oz - legCenterZ) * (1 + (el.thighSculpt - 1) * thW * 0.8);
  }
  if (el.calfSculpt !== 1.0 && y > ref.ankleY && y < ref.ankleY + 0.34 && Math.abs(x) > 0.02) {
    const cfW = bell(y, ref.ankleY + 0.21, 0.13);
    const legCenterX = x > 0 ? 0.145 : -0.145;
    const legCenterZ = 0.0;
    ox = legCenterX + (ox - legCenterX) * (1 + (el.calfSculpt - 1) * cfW);
    oz = legCenterZ + (oz - legCenterZ) * (1 + (el.calfSculpt - 1) * cfW * 0.8);
  }

  // 10. Heroic/fashion head scale around neck top pivot
  if (el.headScale !== 1.0) {
    const headMask = smoothstep(neckTopYNow + neckShiftY - 0.035, neckTopYNow + neckShiftY + 0.035, oy);
    if (headMask > 0.001) {
      const s = 1 + (el.headScale - 1) * headMask;
      ox = ox * s;
      oy = headCYFinal + (oy - headCYFinal) * s;
      oz = ref.headCenterZ + (oz - ref.headCenterZ) * s;
    }
  }

  // Ground clearance lift for heels happens uniformly during pose application
  void isBodyVert;
  return [ox, oy, oz];
}

/**
 * Exact Catmull-Clark level-1 subdivision over a quad mesh with UV seam preservation
 * and linear interpolation of top-4 skin bone weights (normalized to 1.0).
 */
export function buildCatmullClarkLevel1(
  weldPos: Float32Array,
  weldQuads: Uint16Array,
  renderPosIdx: Uint16Array,
  renderUvs: Float32Array,
  renderQuads: Uint16Array,
  boneIndices: Uint8Array,
  boneWeights: Uint8Array,
  numBones: number,
): THREE.BufferGeometry {
  const numV = weldPos.length / 3;
  const numF = weldQuads.length / 4;
  const numRV = renderPosIdx.length;

  // 1. Face points (on weld topology)
  const facePos = new Float32Array(numF * 3);
  for (let f = 0; f < numF; f++) {
    const i0 = weldQuads[f * 4], i1 = weldQuads[f * 4 + 1], i2 = weldQuads[f * 4 + 2], i3 = weldQuads[f * 4 + 3];
    facePos[f * 3] = (weldPos[i0 * 3] + weldPos[i1 * 3] + weldPos[i2 * 3] + weldPos[i3 * 3]) * 0.25;
    facePos[f * 3 + 1] = (weldPos[i0 * 3 + 1] + weldPos[i1 * 3 + 1] + weldPos[i2 * 3 + 1] + weldPos[i3 * 3 + 1]) * 0.25;
    facePos[f * 3 + 2] = (weldPos[i0 * 3 + 2] + weldPos[i1 * 3 + 2] + weldPos[i2 * 3 + 2] + weldPos[i3 * 3 + 2]) * 0.25;
  }

  // 2. Build unique weld edges -> adjacent faces
  const edgeMap = new Map<number, number>();
  const edgeA: number[] = [];
  const edgeB: number[] = [];
  const edgeF0: number[] = [];
  const edgeF1: number[] = [];
  const faceEdges = new Uint32Array(numF * 4);

  for (let f = 0; f < numF; f++) {
    for (let e = 0; e < 4; e++) {
      const a = weldQuads[f * 4 + e];
      const b = weldQuads[f * 4 + ((e + 1) & 3)];
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const key = lo * 65536 + hi;
      let ei = edgeMap.get(key);
      if (ei === undefined) {
        ei = edgeA.length;
        edgeMap.set(key, ei);
        edgeA.push(lo);
        edgeB.push(hi);
        edgeF0.push(f);
        edgeF1.push(-1);
      } else if (edgeF1[ei] === -1) {
        edgeF1[ei] = f;
      }
      faceEdges[f * 4 + e] = ei;
    }
  }
  const numE = edgeA.length;

  // 3. Edge points (CC rule)
  const edgePos = new Float32Array(numE * 3);
  const vFaceSum = new Float32Array(numV * 3);
  const vEdgeMidSum = new Float32Array(numV * 3);
  const vValence = new Uint16Array(numV);
  const vBoundary = new Uint8Array(numV);
  const vBoundSum = new Float32Array(numV * 3);
  const vBoundCount = new Uint16Array(numV);

  for (let f = 0; f < numF; f++) {
    for (let k = 0; k < 4; k++) {
      const vi = weldQuads[f * 4 + k];
      vFaceSum[vi * 3] += facePos[f * 3];
      vFaceSum[vi * 3 + 1] += facePos[f * 3 + 1];
      vFaceSum[vi * 3 + 2] += facePos[f * 3 + 2];
    }
  }

  for (let e = 0; e < numE; e++) {
    const a = edgeA[e];
    const b = edgeB[e];
    const mx = (weldPos[a * 3] + weldPos[b * 3]) * 0.5;
    const my = (weldPos[a * 3 + 1] + weldPos[b * 3 + 1]) * 0.5;
    const mz = (weldPos[a * 3 + 2] + weldPos[b * 3 + 2]) * 0.5;
    const f0 = edgeF0[e];
    const f1 = edgeF1[e];

    vEdgeMidSum[a * 3] += mx;
    vEdgeMidSum[a * 3 + 1] += my;
    vEdgeMidSum[a * 3 + 2] += mz;
    vEdgeMidSum[b * 3] += mx;
    vEdgeMidSum[b * 3 + 1] += my;
    vEdgeMidSum[b * 3 + 2] += mz;
    vValence[a]++;
    vValence[b]++;

    if (f1 === -1) {
      edgePos[e * 3] = mx;
      edgePos[e * 3 + 1] = my;
      edgePos[e * 3 + 2] = mz;
      vBoundary[a] = 1;
      vBoundary[b] = 1;
      vBoundSum[a * 3] += mx;
      vBoundSum[a * 3 + 1] += my;
      vBoundSum[a * 3 + 2] += mz;
      vBoundSum[b * 3] += mx;
      vBoundSum[b * 3 + 1] += my;
      vBoundSum[b * 3 + 2] += mz;
      vBoundCount[a]++;
      vBoundCount[b]++;
    } else {
      edgePos[e * 3] = (mx * 2 + facePos[f0 * 3] + facePos[f1 * 3]) * 0.25;
      edgePos[e * 3 + 1] = (my * 2 + facePos[f0 * 3 + 1] + facePos[f1 * 3 + 1]) * 0.25;
      edgePos[e * 3 + 2] = (mz * 2 + facePos[f0 * 3 + 2] + facePos[f1 * 3 + 2]) * 0.25;
    }
  }

  // 4. Updated original vertex positions (CC rule)
  const vNewPos = new Float32Array(numV * 3);
  for (let i = 0; i < numV; i++) {
    const n = vValence[i];
    if (n === 0) {
      vNewPos[i * 3] = weldPos[i * 3];
      vNewPos[i * 3 + 1] = weldPos[i * 3 + 1];
      vNewPos[i * 3 + 2] = weldPos[i * 3 + 2];
    } else if (vBoundary[i] && vBoundCount[i] === 2) {
      // Smooth boundary rule: (P_mid_sum + 2*P)/4 -> 0.5*P + 0.25*mid1 + 0.25*mid2
      vNewPos[i * 3] = (weldPos[i * 3] * 2 + vBoundSum[i * 3]) * 0.25;
      vNewPos[i * 3 + 1] = (weldPos[i * 3 + 1] * 2 + vBoundSum[i * 3 + 1]) * 0.25;
      vNewPos[i * 3 + 2] = (weldPos[i * 3 + 2] * 2 + vBoundSum[i * 3 + 2]) * 0.25;
    } else if (vBoundary[i]) {
      vNewPos[i * 3] = weldPos[i * 3];
      vNewPos[i * 3 + 1] = weldPos[i * 3 + 1];
      vNewPos[i * 3 + 2] = weldPos[i * 3 + 2];
    } else {
      const fn = n;
      const fx = vFaceSum[i * 3] / fn;
      const fy = vFaceSum[i * 3 + 1] / fn;
      const fz = vFaceSum[i * 3 + 2] / fn;
      const rx = vEdgeMidSum[i * 3] / fn;
      const ry = vEdgeMidSum[i * 3 + 1] / fn;
      const rz = vEdgeMidSum[i * 3 + 2] / fn;
      vNewPos[i * 3] = (fx + 2 * rx + (fn - 3) * weldPos[i * 3]) / fn;
      vNewPos[i * 3 + 1] = (fy + 2 * ry + (fn - 3) * weldPos[i * 3 + 1]) / fn;
      vNewPos[i * 3 + 2] = (fz + 2 * rz + (fn - 3) * weldPos[i * 3 + 2]) / fn;
    }
  }

  // 5. Build weld-level subdivided quads to compute perfectly smooth welded normals!
  const subWeldCount = numV + numE + numF;
  const subWeldPos = new Float32Array(subWeldCount * 3);
  subWeldPos.set(vNewPos, 0);
  subWeldPos.set(edgePos, numV * 3);
  subWeldPos.set(facePos, (numV + numE) * 3);

  const subWeldQuads = new Uint32Array(numF * 16);
  for (let f = 0; f < numF; f++) {
    const v0 = weldQuads[f * 4], v1 = weldQuads[f * 4 + 1], v2 = weldQuads[f * 4 + 2], v3 = weldQuads[f * 4 + 3];
    const e0 = numV + faceEdges[f * 4];
    const e1 = numV + faceEdges[f * 4 + 1];
    const e2 = numV + faceEdges[f * 4 + 2];
    const e3 = numV + faceEdges[f * 4 + 3];
    const fc = numV + numE + f;
    const base = f * 16;
    subWeldQuads[base + 0] = v0; subWeldQuads[base + 1] = e0; subWeldQuads[base + 2] = fc; subWeldQuads[base + 3] = e3;
    subWeldQuads[base + 4] = v1; subWeldQuads[base + 5] = e1; subWeldQuads[base + 6] = fc; subWeldQuads[base + 7] = e0;
    subWeldQuads[base + 8] = v2; subWeldQuads[base + 9] = e2; subWeldQuads[base + 10] = fc; subWeldQuads[base + 11] = e1;
    subWeldQuads[base + 12] = v3; subWeldQuads[base + 13] = e3; subWeldQuads[base + 14] = fc; subWeldQuads[base + 15] = e2;
  }

  // Smooth normals on subdivided weld topology
  const subWeldNorm = new Float32Array(subWeldCount * 3);
  const totalSubF = numF * 4;
  for (let f = 0; f < totalSubF; f++) {
    const i0 = subWeldQuads[f * 4], i1 = subWeldQuads[f * 4 + 1], i2 = subWeldQuads[f * 4 + 2], i3 = subWeldQuads[f * 4 + 3];
    const ax = subWeldPos[i2 * 3] - subWeldPos[i0 * 3];
    const ay = subWeldPos[i2 * 3 + 1] - subWeldPos[i0 * 3 + 1];
    const az = subWeldPos[i2 * 3 + 2] - subWeldPos[i0 * 3 + 2];
    const bx = subWeldPos[i3 * 3] - subWeldPos[i1 * 3];
    const by = subWeldPos[i3 * 3 + 1] - subWeldPos[i1 * 3 + 1];
    const bz = subWeldPos[i3 * 3 + 2] - subWeldPos[i1 * 3 + 2];
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    for (const vi of [i0, i1, i2, i3]) {
      subWeldNorm[vi * 3] += nx;
      subWeldNorm[vi * 3 + 1] += ny;
      subWeldNorm[vi * 3 + 2] += nz;
    }
  }
  for (let i = 0; i < subWeldCount; i++) {
    const len = Math.hypot(subWeldNorm[i * 3], subWeldNorm[i * 3 + 1], subWeldNorm[i * 3 + 2]);
    if (len > 1e-8) {
      subWeldNorm[i * 3] /= len;
      subWeldNorm[i * 3 + 1] /= len;
      subWeldNorm[i * 3 + 2] /= len;
    } else {
      subWeldNorm[i * 3 + 1] = 1;
    }
  }

  // 6. Build UV-seam-preserving render vertices for subdivided mesh
  // Track unique render-edge midpoints so UV islands never tear!
  const rEdgeMap = new Map<number, number>();
  const rEdgeA: number[] = [];
  const rEdgeB: number[] = [];
  const rEdgeWeldE: number[] = [];
  const rFaceEdges = new Uint32Array(numF * 4);

  for (let f = 0; f < numF; f++) {
    for (let e = 0; e < 4; e++) {
      const a = renderQuads[f * 4 + e];
      const b = renderQuads[f * 4 + ((e + 1) & 3)];
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const key = lo * 65536 + hi;
      let rei = rEdgeMap.get(key);
      if (rei === undefined) {
        rei = rEdgeA.length;
        rEdgeMap.set(key, rei);
        rEdgeA.push(lo);
        rEdgeB.push(hi);
        rEdgeWeldE.push(faceEdges[f * 4 + e]);
      }
      rFaceEdges[f * 4 + e] = rei;
    }
  }
  const numRE = rEdgeA.length;
  const totalOutV = numRV + numRE + numF;

  const outPos = new Float32Array(totalOutV * 3);
  const outRestPos = new Float32Array(totalOutV * 3);
  const outNorm = new Float32Array(totalOutV * 3);
  const outUv = new Float32Array(totalOutV * 2);
  const outSkinIdx = new Uint16Array(totalOutV * 4);
  const outSkinW = new Float32Array(totalOutV * 4);

  // Reusable small weight blending accumulator
  const wAccum = new Float32Array(numBones);
  const touchedBones: number[] = [];
  function writeBlendedWeights(dst: number, verts: number[]) {
    touchedBones.length = 0;
    const inv = 1 / verts.length;
    for (const rv of verts) {
      const pv = rv;
      for (let k = 0; k < 4; k++) {
        const w = boneWeights[pv * 4 + k] / 255.0;
        if (w <= 1e-5) continue;
        const bi = boneIndices[pv * 4 + k];
        if (wAccum[bi] === 0) touchedBones.push(bi);
        wAccum[bi] += w * inv;
      }
    }
    // Sort top 4
    touchedBones.sort((a, b) => wAccum[b] - wAccum[a]);
    let sum = 0;
    for (let k = 0; k < Math.min(4, touchedBones.length); k++) {
      sum += wAccum[touchedBones[k]];
    }
    for (let k = 0; k < 4; k++) {
      if (k < touchedBones.length && sum > 1e-6) {
        outSkinIdx[dst * 4 + k] = touchedBones[k];
        outSkinW[dst * 4 + k] = wAccum[touchedBones[k]] / sum;
      } else {
        outSkinIdx[dst * 4 + k] = 0;
        outSkinW[dst * 4 + k] = 0;
      }
    }
    for (const bi of touchedBones) wAccum[bi] = 0;
  }

  // Original render vertices
  for (let i = 0; i < numRV; i++) {
    const pv = renderPosIdx[i];
    outPos[i * 3] = subWeldPos[pv * 3];
    outPos[i * 3 + 1] = subWeldPos[pv * 3 + 1];
    outPos[i * 3 + 2] = subWeldPos[pv * 3 + 2];
    outRestPos[i * 3] = outPos[i * 3];
    outRestPos[i * 3 + 1] = outPos[i * 3 + 1];
    outRestPos[i * 3 + 2] = outPos[i * 3 + 2];
    outNorm[i * 3] = subWeldNorm[pv * 3];
    outNorm[i * 3 + 1] = subWeldNorm[pv * 3 + 1];
    outNorm[i * 3 + 2] = subWeldNorm[pv * 3 + 2];
    outUv[i * 2] = renderUvs[i * 2];
    outUv[i * 2 + 1] = renderUvs[i * 2 + 1];
    writeBlendedWeights(i, [pv]);
  }

  // Render edge midpoints
  for (let re = 0; re < numRE; re++) {
    const dst = numRV + re;
    const we = numV + rEdgeWeldE[re];
    const ra = rEdgeA[re];
    const rb = rEdgeB[re];
    outPos[dst * 3] = subWeldPos[we * 3];
    outPos[dst * 3 + 1] = subWeldPos[we * 3 + 1];
    outPos[dst * 3 + 2] = subWeldPos[we * 3 + 2];
    outRestPos[dst * 3] = outPos[dst * 3];
    outRestPos[dst * 3 + 1] = outPos[dst * 3 + 1];
    outRestPos[dst * 3 + 2] = outPos[dst * 3 + 2];
    outNorm[dst * 3] = subWeldNorm[we * 3];
    outNorm[dst * 3 + 1] = subWeldNorm[we * 3 + 1];
    outNorm[dst * 3 + 2] = subWeldNorm[we * 3 + 2];
    outUv[dst * 2] = (renderUvs[ra * 2] + renderUvs[rb * 2]) * 0.5;
    outUv[dst * 2 + 1] = (renderUvs[ra * 2 + 1] + renderUvs[rb * 2 + 1]) * 0.5;
    writeBlendedWeights(dst, [renderPosIdx[ra], renderPosIdx[rb]]);
  }

  // Face centers
  for (let f = 0; f < numF; f++) {
    const dst = numRV + numRE + f;
    const wf = numV + numE + f;
    const r0 = renderQuads[f * 4], r1 = renderQuads[f * 4 + 1], r2 = renderQuads[f * 4 + 2], r3 = renderQuads[f * 4 + 3];
    outPos[dst * 3] = subWeldPos[wf * 3];
    outPos[dst * 3 + 1] = subWeldPos[wf * 3 + 1];
    outPos[dst * 3 + 2] = subWeldPos[wf * 3 + 2];
    outRestPos[dst * 3] = outPos[dst * 3];
    outRestPos[dst * 3 + 1] = outPos[dst * 3 + 1];
    outRestPos[dst * 3 + 2] = outPos[dst * 3 + 2];
    outNorm[dst * 3] = subWeldNorm[wf * 3];
    outNorm[dst * 3 + 1] = subWeldNorm[wf * 3 + 1];
    outNorm[dst * 3 + 2] = subWeldNorm[wf * 3 + 2];
    outUv[dst * 2] = (renderUvs[r0 * 2] + renderUvs[r1 * 2] + renderUvs[r2 * 2] + renderUvs[r3 * 2]) * 0.25;
    outUv[dst * 2 + 1] = (renderUvs[r0 * 2 + 1] + renderUvs[r1 * 2 + 1] + renderUvs[r2 * 2 + 1] + renderUvs[r3 * 2 + 1]) * 0.25;
    writeBlendedWeights(dst, [renderPosIdx[r0], renderPosIdx[r1], renderPosIdx[r2], renderPosIdx[r3]]);
  }

  // Triangulate 4 subdivided quads per original quad -> 24 indices per original quad
  const indices = new Uint32Array(numF * 24);
  for (let f = 0; f < numF; f++) {
    const v0 = renderQuads[f * 4], v1 = renderQuads[f * 4 + 1], v2 = renderQuads[f * 4 + 2], v3 = renderQuads[f * 4 + 3];
    const e0 = numRV + rFaceEdges[f * 4];
    const e1 = numRV + rFaceEdges[f * 4 + 1];
    const e2 = numRV + rFaceEdges[f * 4 + 2];
    const e3 = numRV + rFaceEdges[f * 4 + 3];
    const fc = numRV + numRE + f;
    const o = f * 24;
    // q0: v0, e0, fc, e3
    indices[o + 0] = v0; indices[o + 1] = e0; indices[o + 2] = fc;
    indices[o + 3] = v0; indices[o + 4] = fc; indices[o + 5] = e3;
    // q1: v1, e1, fc, e0
    indices[o + 6] = v1; indices[o + 7] = e1; indices[o + 8] = fc;
    indices[o + 9] = v1; indices[o + 10] = fc; indices[o + 11] = e0;
    // q2: v2, e2, fc, e1
    indices[o + 12] = v2; indices[o + 13] = e2; indices[o + 14] = fc;
    indices[o + 15] = v2; indices[o + 16] = fc; indices[o + 17] = e1;
    // q3: v3, e3, fc, e2
    indices[o + 18] = v3; indices[o + 19] = e3; indices[o + 20] = fc;
    indices[o + 21] = v3; indices[o + 22] = fc; indices[o + 23] = e2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  geo.setAttribute('aRestPos', new THREE.BufferAttribute(outRestPos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outSkinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outSkinW, 4));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}


/**
 * Evaluate the complete CC0 MPFB2 deformable anatomy + morphs + elongation + optional CC1 subdivision.
 */
export function evaluateAnatomy(
  pack: AnatomyPack,
  config: AnatomyConfig,
  overrideSubdiv?: 0 | 1,
  lodPack?: AnatomyLodPack | null,
): EvaluatedAnatomy {
  const activeLodPack = lodPack ?? getCachedAnatomyLodPack();
  const tier = overrideSubdiv === 1
    ? resolveDetailTier(1.0)
    : overrideSubdiv === 0
      ? resolveDetailTier(0.75)
      : resolveDetailTier(config.detailLevel ?? (config.subdivisionLevel === 1 ? 1.0 : 0.75));
  const subdivLevel: 0 | 1 = tier.kind === 'cc1' ? 1 : 0;
  const bodyPos = new Float32Array(pack.bodyPositions);
  const extraPos = new Float32Array(pack.extraVertCount * 3);

  // Seed extraPos from submeshes (only positions needed for morphing & eyes)
  for (const sm of pack.submeshes) {
    for (let i = 0; i < sm.vertexCount; i++) {
      const ei = sm.extraIndices[i];
      extraPos[ei * 3] = sm.positions[i * 3];
      extraPos[ei * 3 + 1] = sm.positions[i * 3 + 1];
      extraPos[ei * 3 + 2] = sm.positions[i * 3 + 2];
    }
  }

  const boneHeads: THREE.Vector3[] = pack.bones.map(
    (b) => new THREE.Vector3(b.restHead[0], b.restHead[1], b.restHead[2]),
  );

  // Collect all active morph weights (base morphs + skin facial defaults)
  const activeMorphs: Record<string, number> = { ...config.morphs };
  if (config.skin.expressionSmile > 0.001) {
    activeMorphs['expr_smile'] = (activeMorphs['expr_smile'] ?? 0) + config.skin.expressionSmile * 0.65;
  }
  if (config.skin.expressionSlit > 0.001) {
    activeMorphs['expr_slit_l'] = (activeMorphs['expr_slit_l'] ?? 0) + config.skin.expressionSlit * 0.45;
    activeMorphs['expr_slit_r'] = (activeMorphs['expr_slit_r'] ?? 0) + config.skin.expressionSlit * 0.45;
  }
  if (config.skin.expressionBrowArch > 0.001) {
    activeMorphs['expr_brow_ext_up_l'] = (activeMorphs['expr_brow_ext_up_l'] ?? 0) + config.skin.expressionBrowArch * 0.55;
    activeMorphs['expr_brow_ext_up_r'] = (activeMorphs['expr_brow_ext_up_r'] ?? 0) + config.skin.expressionBrowArch * 0.55;
    activeMorphs['expr_brow_in_up_l'] = (activeMorphs['expr_brow_in_up_l'] ?? 0) - config.skin.expressionBrowArch * 0.15;
    activeMorphs['expr_brow_in_up_r'] = (activeMorphs['expr_brow_in_up_r'] ?? 0) - config.skin.expressionBrowArch * 0.15;
  } else if (config.skin.expressionBrowArch < -0.001) {
    const d = -config.skin.expressionBrowArch;
    activeMorphs['expr_brow_down_l'] = (activeMorphs['expr_brow_down_l'] ?? 0) + d * 0.5;
    activeMorphs['expr_brow_down_r'] = (activeMorphs['expr_brow_down_r'] ?? 0) + d * 0.5;
  }

  // Reserved pack channels belong to the portrait recipe, never arbitrary body sliders.
  activeMorphs.portrait_base = config.portrait ? 1 : 0;
  activeMorphs.portrait_anime = config.portrait?.anime ?? 0;
  activeMorphs.portrait_toon = config.portrait?.toon ?? 0;
  if (config.portrait && !config.portrait.mask) {
    // Relaxed neutral upper eyelid drape: naturally covers the top ~25% of the iris
    // instead of a wide-open startled stare, while still responding to user eye_height morphs.
    const relaxedLid = 0.22;
    activeMorphs.expr_blink_l = (activeMorphs.expr_blink_l ?? 0) + relaxedLid;
    activeMorphs.expr_blink_r = (activeMorphs.expr_blink_r ?? 0) + relaxedLid;
  }

  // Apply sparse morph targets
  for (const [mId, weight] of Object.entries(activeMorphs)) {
    if (!Number.isFinite(weight) || Math.abs(weight) < 1e-4) continue;
    const m = pack.morphById.get(mId);
    if (!m) continue;
    const s = (m.deltaScale / 32767.0) * weight;
    for (let i = 0; i < m.bodyIndices.length; i++) {
      const vi = m.bodyIndices[i];
      bodyPos[vi * 3] += m.bodyDeltas[i * 3] * s;
      bodyPos[vi * 3 + 1] += m.bodyDeltas[i * 3 + 1] * s;
      bodyPos[vi * 3 + 2] += m.bodyDeltas[i * 3 + 2] * s;
    }
    for (let i = 0; i < m.boneIndices.length; i++) {
      const bi = m.boneIndices[i];
      boneHeads[bi].x += m.boneDeltas[i * 3] * weight;
      boneHeads[bi].y += m.boneDeltas[i * 3 + 1] * weight;
      boneHeads[bi].z += m.boneDeltas[i * 3 + 2] * weight;
    }
    for (let i = 0; i < m.extraIndices.length; i++) {
      const ei = m.extraIndices[i];
      extraPos[ei * 3] += m.extraDeltas[i * 3] * s;
      extraPos[ei * 3 + 1] += m.extraDeltas[i * 3 + 1] * s;
      extraPos[ei * 3 + 2] += m.extraDeltas[i * 3 + 2] * s;
    }
  }

  // Ground to y = 0 before measuring reference slice heights for analytical elongation
  let minY = Infinity;
  for (let i = 0; i < pack.bodyVertCount; i++) {
    if (bodyPos[i * 3 + 1] < minY) minY = bodyPos[i * 3 + 1];
  }
  if (Number.isFinite(minY)) {
    for (let i = 0; i < pack.bodyVertCount; i++) bodyPos[i * 3 + 1] -= minY;
    for (let i = 0; i < pack.extraVertCount; i++) extraPos[i * 3 + 1] -= minY;
    for (let bi = 0; bi < boneHeads.length; bi++) {
      if (pack.bones[bi].name !== 'Root') boneHeads[bi].y -= minY;
    }
  }

  // Measure reference landmarks from bone heads for smooth fashion elongation
  const biPelvis = pack.boneIndexByName.get('pelvis') ?? 1;
  const biSpine2 = pack.boneIndexByName.get('spine_02') ?? 3;
  const biSpine3 = pack.boneIndexByName.get('spine_03') ?? 4;
  const biNeck = pack.boneIndexByName.get('neck_01') ?? 5;
  const biHead = pack.boneIndexByName.get('head') ?? 6;
  const biFootL = pack.boneIndexByName.get('foot_l') ?? 0;

  const ref = {
    hipY: boneHeads[biPelvis].y - 0.04,
    waistY: boneHeads[biSpine2].y + 0.02,
    bustY: boneHeads[biSpine3].y + 0.12,
    shoulderY: boneHeads[biNeck].y - 0.04,
    neckTopY: boneHeads[biHead].y - 0.01,
    ankleY: Math.max(0.05, boneHeads[biFootL].y),
    headCenterY: boneHeads[biHead].y + 0.08,
    headCenterZ: boneHeads[biHead].z + 0.02,
  };

  // Apply analytical fashion elongation to body, extras, and bone heads identically!
  const el = config.elongation;
  for (let i = 0; i < pack.bodyVertCount; i++) {
    const [ox, oy, oz] = applyElongationToPoint(
      bodyPos[i * 3], bodyPos[i * 3 + 1], bodyPos[i * 3 + 2], true, el, ref,
    );
    bodyPos[i * 3] = ox; bodyPos[i * 3 + 1] = oy; bodyPos[i * 3 + 2] = oz;
  }
  for (let i = 0; i < pack.extraVertCount; i++) {
    const [ox, oy, oz] = applyElongationToPoint(
      extraPos[i * 3], extraPos[i * 3 + 1], extraPos[i * 3 + 2], false, el, ref,
    );
    extraPos[i * 3] = ox; extraPos[i * 3 + 1] = oy; extraPos[i * 3 + 2] = oz;
  }
  for (let bi = 0; bi < boneHeads.length; bi++) {
    if (pack.bones[bi].name === 'Root') {
      boneHeads[bi].set(0, 0, 0);
      continue;
    }
    const [ox, oy, oz] = applyElongationToPoint(
      boneHeads[bi].x, boneHeads[bi].y, boneHeads[bi].z, false, el, ref,
    );
    boneHeads[bi].set(ox, oy, oz);
  }

  // Re-ground strictly to y = 0
  let finalMinY = Infinity;
  let finalMaxY = -Infinity;
  for (let i = 0; i < pack.bodyVertCount; i++) {
    const y = bodyPos[i * 3 + 1];
    if (y < finalMinY) finalMinY = y;
    if (y > finalMaxY) finalMaxY = y;
  }
  if (Math.abs(finalMinY) > 1e-6) {
    for (let i = 0; i < pack.bodyVertCount; i++) bodyPos[i * 3 + 1] -= finalMinY;
    for (let i = 0; i < pack.extraVertCount; i++) extraPos[i * 3 + 1] -= finalMinY;
    for (let bi = 0; bi < boneHeads.length; bi++) {
      if (pack.bones[bi].name !== 'Root') boneHeads[bi].y -= finalMinY;
    }
    finalMaxY -= finalMinY;
  }

  // Compute smooth welded normals on base body
  const bodyNormals = computeWeldedNormals(bodyPos, pack.bodyVertCount, pack.bodyQuadsWeld);

  // Measure exact deformed landmarks
  const measureSubmeshCenter = (name: string): { center: THREE.Vector3; radius: number } => {
    const sm = pack.submeshByName.get(name);
    if (!sm || sm.vertexCount === 0) return { center: new THREE.Vector3(), radius: 0.014 };
    const min = new THREE.Vector3(Infinity, Infinity, Infinity);
    const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    const sum = new THREE.Vector3();
    for (let i = 0; i < sm.vertexCount; i++) {
      const ei = sm.extraIndices[i];
      const vx = extraPos[ei * 3], vy = extraPos[ei * 3 + 1], vz = extraPos[ei * 3 + 2];
      sum.x += vx; sum.y += vy; sum.z += vz;
      if (vx < min.x) min.x = vx; if (vx > max.x) max.x = vx;
      if (vy < min.y) min.y = vy; if (vy > max.y) max.y = vy;
      if (vz < min.z) min.z = vz; if (vz > max.z) max.z = vz;
    }
    sum.divideScalar(sm.vertexCount);
    return { center: sum, radius: Math.max(0.01, (max.x - min.x) * 0.5) };
  };

  const eyeLInfo = measureSubmeshCenter('eye_l');
  const eyeRInfo = measureSubmeshCenter('eye_r');
  const eyeMidY = (eyeLInfo.center.y + eyeRInfo.center.y) * 0.5;

  // Head bounds (vertices above neck top)
  const headBaseY = boneHeads[biHead].y - 0.02;
  let hMinX = Infinity, hMaxX = -Infinity, hMinZ = Infinity, hMaxZ = -Infinity, hTopZ = 0;
  let noseTip = new THREE.Vector3(0, eyeMidY - 0.025, eyeLInfo.center.z + 0.04);
  let chin = new THREE.Vector3(0, eyeMidY - 0.11, eyeLInfo.center.z - 0.02);
  let maxNoseZ = -Infinity;
  let minChinY = Infinity;
  let headTop = new THREE.Vector3(0, finalMaxY, 0);

  for (let i = 0; i < pack.bodyVertCount; i++) {
    const vx = bodyPos[i * 3], vy = bodyPos[i * 3 + 1], vz = bodyPos[i * 3 + 2];
    if (vy >= finalMaxY - 0.004) headTop.set(vx, vy, vz);
    if (vy > headBaseY && Math.abs(vx) < 0.14) {
      if (vx < hMinX) hMinX = vx;
      if (vx > hMaxX) hMaxX = vx;
      if (vz < hMinZ) hMinZ = vz;
      if (vz > hMaxZ) hMaxZ = vz;
      if (vy > finalMaxY - 0.05) hTopZ = vz;
    }
    // Nose tip search
    if (Math.abs(vx) < 0.015 && vy > eyeMidY - 0.065 && vy < eyeMidY + 0.008 && vz > maxNoseZ) {
      maxNoseZ = vz;
      noseTip.set(vx, vy, vz);
    }
    // Chin search
    if (Math.abs(vx) < 0.015 && vy > eyeMidY - 0.155 && vy < eyeMidY - 0.075 && vz > eyeLInfo.center.z - 0.06 && vy < minChinY) {
      minChinY = vy;
      chin.set(vx, vy, vz);
    }
  }

  const headCenter = new THREE.Vector3(
    0,
    (chin.y + finalMaxY) * 0.5 + 0.01,
    (hMinZ + hMaxZ) * 0.5 - 0.01,
  );
  void hTopZ;

  // Mouth center (between nose tip and chin, projected to front surface)
  const targetMouthY = noseTip.y - (noseTip.y - chin.y) * 0.36;
  let mouthZ = noseTip.z - 0.012;
  let bestMouthDist = Infinity;
  for (let i = 0; i < pack.bodyVertCount; i++) {
    const vx = bodyPos[i * 3], vy = bodyPos[i * 3 + 1], vz = bodyPos[i * 3 + 2];
    if (Math.abs(vx) < 0.012 && vz > eyeLInfo.center.z) {
      const d = Math.abs(vy - targetMouthY);
      if (d < bestMouthDist) {
        bestMouthDist = d;
        mouthZ = vz;
      }
    }
  }
  const mouthCenter = new THREE.Vector3(0, targetMouthY, mouthZ);

  const biShoulderL = pack.boneIndexByName.get('upperarm_l') ?? 0;
  const biKneeL = pack.boneIndexByName.get('calf_l') ?? 0;
  const biBallL = pack.boneIndexByName.get('ball_l') ?? 0;
  const biFootR = pack.boneIndexByName.get('foot_r') ?? 0;
  const biBallR = pack.boneIndexByName.get('ball_r') ?? 0;

  // Face smoothing disabled per request — separate head system will replace the MPFB2 head above the neck.

  // Render-vertex arrays (level 0)
  const bodyRenderPositions = new Float32Array(pack.bodyRenderVertCount * 3);
  const bodyRenderNormals = new Float32Array(pack.bodyRenderVertCount * 3);
  for (let i = 0; i < pack.bodyRenderVertCount; i++) {
    const pv = pack.renderPosIndex[i];
    bodyRenderPositions[i * 3] = bodyPos[pv * 3];
    bodyRenderPositions[i * 3 + 1] = bodyPos[pv * 3 + 1];
    bodyRenderPositions[i * 3 + 2] = bodyPos[pv * 3 + 2];
    bodyRenderNormals[i * 3] = bodyNormals[pv * 3];
    bodyRenderNormals[i * 3 + 1] = bodyNormals[pv * 3 + 1];
    bodyRenderNormals[i * 3 + 2] = bodyNormals[pv * 3 + 2];
  }

  // Build final body BufferGeometry using the selected detail tier (LOD / Base / CC1)
  let bodyGeometry: THREE.BufferGeometry;
  let detailTierLabel = tier.label;
  let bodyTriCount = tier.approxTris;

  if (tier.kind === 'lod' && activeLodPack && activeLodPack.levels[tier.lodIndex]) {
    const lod = activeLodPack.levels[tier.lodIndex];
    // Subtle auto-faceting only at lower detail levels (user slider adds/reduces on top)
    const autoFacet = tier.lodIndex === 0 ? 0.55 : tier.lodIndex === 1 ? 0.25 : 0.0;
    const faceting = Math.max(config.lowPolyFaceting ?? 0, autoFacet);
    bodyGeometry = buildLodBodyGeometry(
      lod,
      bodyPos,
      bodyNormals,
      pack.bodyBoneIndices,
      pack.bodyBoneWeights,
      faceting,
    );
    bodyTriCount = lod.triCount;
  } else if (subdivLevel === 1) {
    bodyGeometry = buildCatmullClarkLevel1(
      bodyPos,
      pack.bodyQuadsWeld,
      pack.renderPosIndex,
      pack.renderUvs,
      pack.bodyQuadsRender,
      pack.bodyBoneIndices,
      pack.bodyBoneWeights,
      pack.bones.length,
    );
    bodyTriCount = pack.bodyQuadCount * 8;
  } else {
    detailTierLabel = 'Base MPFB2 (26.7k)';
    bodyTriCount = pack.bodyQuadCount * 2;
    const skinIdx = new Uint16Array(pack.bodyRenderVertCount * 4);
    const skinW = new Float32Array(pack.bodyRenderVertCount * 4);
    for (let i = 0; i < pack.bodyRenderVertCount; i++) {
      const pv = pack.renderPosIndex[i];
      for (let k = 0; k < 4; k++) {
        skinIdx[i * 4 + k] = pack.bodyBoneIndices[pv * 4 + k];
        skinW[i * 4 + k] = pack.bodyBoneWeights[pv * 4 + k] / 255.0;
      }
    }
    const indices = new Uint32Array(pack.bodyQuadCount * 6);
    for (let q = 0; q < pack.bodyQuadCount; q++) {
      const i0 = pack.bodyQuadsRender[q * 4];
      const i1 = pack.bodyQuadsRender[q * 4 + 1];
      const i2 = pack.bodyQuadsRender[q * 4 + 2];
      const i3 = pack.bodyQuadsRender[q * 4 + 3];
      indices[q * 6] = i0; indices[q * 6 + 1] = i1; indices[q * 6 + 2] = i2;
      indices[q * 6 + 3] = i0; indices[q * 6 + 4] = i2; indices[q * 6 + 5] = i3;
    }
    bodyGeometry = new THREE.BufferGeometry();
    bodyGeometry.setAttribute('position', new THREE.BufferAttribute(bodyRenderPositions, 3));
    bodyGeometry.setAttribute('aRestPos', new THREE.BufferAttribute(bodyRenderPositions.slice(), 3));
    bodyGeometry.setAttribute('normal', new THREE.BufferAttribute(bodyRenderNormals, 3));
    bodyGeometry.setAttribute('uv', new THREE.BufferAttribute(pack.renderUvs.slice(), 2));
    bodyGeometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
    bodyGeometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
    bodyGeometry.setIndex(new THREE.BufferAttribute(indices, 1));
    bodyGeometry.computeBoundingSphere();
  }

  // Face hole cap disabled while head is stripped along the neck loop cut.

/**
 * Filter out every triangle touching the MPFB2 `head` bone (>50% head weight) directly
 * from the active body BufferGeometry (works identically on indexed AND non-indexed LODs,
 * Base MPFB2, and Smooth CC1!). Leaves the entire neck intact up to the exact 50-vertex
 * anatomical loop cut connecting neck_01 (throat y=1.433, nape y=1.497) to the head!
 */
function stripHeadAlongNeckLoop(
  geo: THREE.BufferGeometry,
  headBoneIndex: number,
): void {
  const sIdxAttr = geo.getAttribute('skinIndex') as THREE.BufferAttribute;
  const sWAttr = geo.getAttribute('skinWeight') as THREE.BufferAttribute;
  if (!sIdxAttr || !sWAttr || headBoneIndex < 0) return;

  const isHeadVert = (vi: number): boolean => {
    let hw = 0;
    for (let k = 0; k < 4; k++) {
      if (sIdxAttr.getComponent(vi, k) === headBoneIndex) {
        hw += sWAttr.getComponent(vi, k);
      }
    }
    return hw > 0.5;
  };

  const idxAttr = geo.getIndex();
  if (idxAttr) {
    const arr = idxAttr.array;
    const kept: number[] = [];
    for (let t = 0; t < arr.length; t += 3) {
      const a = arr[t], b = arr[t + 1], c = arr[t + 2];
      // Keep only triangles completely below the exact neck->head boundary loop
      if (!isHeadVert(a) && !isHeadVert(b) && !isHeadVert(c)) {
        kept.push(a, b, c);
      }
    }
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(kept), 1));
    geo.computeBoundingSphere();
    return;
  }

  // Non-indexed faceted LOD geometry
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const keptTris: number[] = [];
  const triCount = posAttr.count / 3;
  for (let t = 0; t < triCount; t++) {
    const a = t * 3, b = a + 1, c = a + 2;
    if (!isHeadVert(a) && !isHeadVert(b) && !isHeadVert(c)) {
      keptTris.push(t);
    }
  }
  const newVertCount = keptTris.length * 3;
  for (const attrName of Object.keys(geo.attributes)) {
    const attr = geo.getAttribute(attrName) as THREE.BufferAttribute;
    const sz = attr.itemSize;
    const src = attr.array as Float32Array | Uint16Array;
    const out = src instanceof Uint16Array
      ? new Uint16Array(newVertCount * sz)
      : new Float32Array(newVertCount * sz);
    for (let i = 0; i < keptTris.length; i++) {
      const srcOff = keptTris[i] * 3 * sz;
      const dstOff = i * 3 * sz;
      for (let k = 0; k < 3 * sz; k++) out[dstOff + k] = src[srcOff + k];
    }
    geo.setAttribute(attrName, new THREE.BufferAttribute(out, sz));
  }
  geo.computeBoundingSphere();
}

  // Cut head cleanly along MPFB2's exact 50-vertex neck_01 -> head loop cut (leaves full neck intact!)
  if (!config.portrait) stripHeadAlongNeckLoop(bodyGeometry, biHead);

  // Build submesh geometries (teeth, tongue, lashes, eyes)
  const submeshGeometries = new Map<string, THREE.BufferGeometry>();
  for (const sm of pack.submeshes) {
    const pos = new Float32Array(sm.vertexCount * 3);
    const skinIdx = new Uint16Array(sm.vertexCount * 4);
    const skinW = new Float32Array(sm.vertexCount * 4);
    for (let i = 0; i < sm.vertexCount; i++) {
      const ei = sm.extraIndices[i];
      pos[i * 3] = extraPos[ei * 3];
      pos[i * 3 + 1] = extraPos[ei * 3 + 1];
      pos[i * 3 + 2] = extraPos[ei * 3 + 2];
      for (let k = 0; k < 4; k++) {
        skinIdx[i * 4 + k] = sm.boneIndices[i * 4 + k];
        skinW[i * 4 + k] = sm.boneWeights[i * 4 + k] / 255.0;
      }
    }
    const qCount = sm.quads.length / 4;
    const tCount = sm.tris.length / 3;
    const indices = new Uint16Array(qCount * 6 + tCount * 3);
    let idxO = 0;
    for (let q = 0; q < qCount; q++) {
      const a = sm.quads[q * 4], b = sm.quads[q * 4 + 1], c = sm.quads[q * 4 + 2], d = sm.quads[q * 4 + 3];
      indices[idxO++] = a; indices[idxO++] = b; indices[idxO++] = c;
      indices[idxO++] = a; indices[idxO++] = c; indices[idxO++] = d;
    }
    for (let t = 0; t < tCount; t++) {
      indices[idxO++] = sm.tris[t * 3];
      indices[idxO++] = sm.tris[t * 3 + 1];
      indices[idxO++] = sm.tris[t * 3 + 2];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(sm.uvs.slice(), 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
    g.setIndex(new THREE.BufferAttribute(indices, 1));
    g.computeVertexNormals();
    submeshGeometries.set(sm.name, g);
  }

  // Build 53-bone Three.js skeleton (aligned cleanly in world rest space)
  const bones: THREE.Bone[] = [];
  const boneByName = new Map<string, THREE.Bone>();
  const boneRestLocalQuats: THREE.Quaternion[] = [];
  const boneRestLocalPos: THREE.Vector3[] = [];

  for (let i = 0; i < pack.bones.length; i++) {
    const bd = pack.bones[i];
    const bone = new THREE.Bone();
    bone.name = bd.name;
    const headPos = boneHeads[i];
    if (bd.parentIndex < 0) {
      bone.position.copy(headPos);
    } else {
      const parentPos = boneHeads[bd.parentIndex];
      bone.position.copy(headPos).sub(parentPos);
      bones[bd.parentIndex].add(bone);
    }
    bone.updateMatrix();
    bones.push(bone);
    boneByName.set(bd.name, bone);
    boneRestLocalQuats.push(bone.quaternion.clone());
    boneRestLocalPos.push(bone.position.clone());
  }
  const rootBone = bones[0];
  rootBone.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  const landmarks: AnatomyLandmarks = {
    height: finalMaxY,
    headTop,
    headCenter,
    headWidth: Math.max(0.12, hMaxX - hMinX),
    headDepth: Math.max(0.14, hMaxZ - hMinZ),
    headHeight: Math.max(0.18, finalMaxY - chin.y),
    eyeL: eyeLInfo.center,
    eyeR: eyeRInfo.center,
    eyeRadius: eyeLInfo.radius,
    noseTip,
    mouthCenter,
    mouthWidth: 0.048,
    chin,
    neckTopY: boneHeads[biHead].y - 0.015,
    neckBaseY: boneHeads[biNeck].y - 0.035,
    shoulderY: boneHeads[biShoulderL].y,
    shoulderHalfW: Math.abs(boneHeads[biShoulderL].x),
    bustY: boneHeads[biSpine3].y + 0.14 * el.torsoElongation,
    waistY: boneHeads[biSpine2].y + 0.04 * el.torsoElongation,
    hipY: boneHeads[biPelvis].y,
    crotchY: boneHeads[biPelvis].y - 0.06,
    kneeY: boneHeads[biKneeL].y,
    ankleY: boneHeads[biFootL].y,
    ballY: boneHeads[biBallL].y,
    footL: boneHeads[biFootL].clone(),
    footR: boneHeads[biFootR].clone(),
    ballL: boneHeads[biBallL].clone(),
    ballR: boneHeads[biBallR].clone(),
    boneWorldHeads: boneHeads,
    bodyRestPositions: bodyPos,
    bodyRestNormals: bodyNormals,
  };

  return {
    bodyPositions: bodyPos,
    bodyRenderPositions,
    bodyRenderNormals,
    bodyNormals,
    bodyGeometry,
    bodyBoneIndices: pack.bodyBoneIndices,
    bodyBoneWeights: pack.bodyBoneWeights,
    submeshGeometries,
    bones,
    boneByName,
    boneRestLocalQuats,
    boneRestLocalPos,
    skeleton,
    rootBone,
    landmarks,
    expressionDeltas: new Map(),
    subdivLevel,
    detailTierLabel,
    bodyTriCount,
  };
}
