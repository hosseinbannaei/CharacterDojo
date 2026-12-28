import * as THREE from 'three';

/**
 * Surface-bound head landmark correspondence for CharacterDojo Blender CC0 heads.
 *
 * Coordinate convention:
 *   - Head-local meters, Y-up, +Z forward.
 *   - Anatomical left = +X (character's left, viewer's right);
 *     anatomical right = -X (character's right, viewer's left).
 *   - To stay consistent with DynamicFaceEngine's existing viewer-side tags:
 *     suffix `_r` = viewer-right (+X), suffix `_l` = viewer-left (-X).
 *   - Every pin stores `(baseQuadId, u, v, normalOffset)` against the base
 *     316-quad topology so changing subdivision level (0/1/2), morph sliders,
 *     chin length, jaw width, or face smoothing keeps every landmark locked
 *     to the deformed surface!
 */

export const HEAD_LANDMARK_MAP_VERSION = 1 as const;

export type HeadFamilyMode = 'generic' | 'planar' | 'stylized';

export type HeadLandmarkGroup = 'mouth' | 'eye_l' | 'eye_r' | 'brow_l' | 'brow_r' | 'nose';

export const HEAD_LANDMARK_NAMES = [
  'mouth_center',
  'mouth_corner_l',
  'mouth_corner_r',
  'mouth_upper_center',
  'mouth_lower_center',
  'eye_l_inner',
  'eye_l_outer',
  'eye_l_upper',
  'eye_l_lower',
  'eye_r_inner',
  'eye_r_outer',
  'eye_r_upper',
  'eye_r_lower',
  'brow_l_root',
  'brow_l_peak',
  'brow_l_tail',
  'brow_r_root',
  'brow_r_peak',
  'brow_r_tail',
  'nose_tip',
  'nose_base',
  'nose_bridge',
] as const;

export type HeadLandmarkName = (typeof HEAD_LANDMARK_NAMES)[number];

export interface HeadLandmarkPin {
  name: HeadLandmarkName;
  group: HeadLandmarkGroup;
  /** Viewer-side convention matching DynamicFaceEngine ('l' = -X, 'r' = +X, 'c' = center). */
  side: 'l' | 'r' | 'c';
  /** Base quad index in the un-subdivided head mesh (0..quadCount-1). */
  baseQuadId: number;
  /** Local bilinear coordinates inside the oriented base quad ([0,1]^2). */
  u: number;
  v: number;
  /** Small signed offset along the geometric surface normal (head-local meters). */
  normalOffset: number;
  /** Optional explicit user lock preventing drag edits. */
  locked?: boolean;
}

export interface HeadLandmarkOverride {
  baseQuadId: number;
  u: number;
  v: number;
  normalOffset?: number;
  locked?: boolean;
}

export interface HeadLandmarkMapData {
  version: number;
  mode: HeadFamilyMode;
  topologySignature: string;
  overrides: Partial<Record<HeadLandmarkName, HeadLandmarkOverride>>;
}

export interface EvaluatedHeadLandmark {
  name: HeadLandmarkName;
  group: HeadLandmarkGroup;
  side: 'l' | 'r' | 'c';
  baseQuadId: number;
  u: number;
  v: number;
  normalOffset: number;
  position: THREE.Vector3;
  surfacePoint: THREE.Vector3;
  normal: THREE.Vector3;
  tangentX: THREE.Vector3;
  tangentY: THREE.Vector3;
  triangleIndex: number;
  barycentric: [number, number, number];
  valid: boolean;
}

/**
 * Per-descendant-quad correspondence map carried through Catmull-Clark subdivision
 * and preserved even if a geometry is converted to non-indexed flat normals.
 */
export interface HeadSurfaceMap {
  version: number;
  mode: HeadFamilyMode;
  topologySignature: string;
  baseVertCount: number;
  baseQuadCount: number;
  subdivLevel: 0 | 1 | 2;
  /** Descendant quad count (= baseQuadCount * 4^subdivLevel). */
  quadCount: number;
  /** For each descendant quad q: its parent base quad index. */
  parentQuadIds: Uint16Array;
  /** For each descendant quad q (stride 8): local (u,v) of its 4 corners [v0,v1,v2,v3] inside the base quad. */
  cornerUVs: Float32Array;
  /** Triangle vertex indices (length = quadCount * 6). Non-indexed splits match triangle-for-triangle! */
  triIndices: Uint32Array;
  /** Non-indexed positions flag: true when geometry stores 3 unique vertices per triangle. */
  nonIndexed: boolean;
}

export interface LandmarkValidationResult {
  valid: boolean;
  warnings: string[];
  errors: string[];
  compatible: boolean;
}

/** Compute a deterministic FNV-1a signature over head mode, counts, and ordered base quad indices. */
export function computeHeadTopologySignature(
  mode: HeadFamilyMode,
  vertCount: number,
  baseQuads: Uint16Array,
): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < baseQuads.length; i++) {
    h ^= baseQuads[i] & 0xffff;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  const quadCount = Math.floor(baseQuads.length / 4);
  return `v${HEAD_LANDMARK_MAP_VERSION}:${mode}:v${vertCount}:q${quadCount}:${h.toString(16).padStart(8, '0')}`;
}

/** Create identity correspondence map for an un-subdivided base quad mesh. */
export function createBaseCorrespondence(
  quadCount: number,
): { parentQuadIds: Uint16Array; cornerUVs: Float32Array } {
  const parentQuadIds = new Uint16Array(quadCount);
  const cornerUVs = new Float32Array(quadCount * 8);
  for (let q = 0; q < quadCount; q++) {
    parentQuadIds[q] = q;
    const o = q * 8;
    // Standard corner order: v0=(0,0), v1=(1,0), v2=(1,1), v3=(0,1)
    cornerUVs[o + 0] = 0; cornerUVs[o + 1] = 0;
    cornerUVs[o + 2] = 1; cornerUVs[o + 3] = 0;
    cornerUVs[o + 4] = 1; cornerUVs[o + 5] = 1;
    cornerUVs[o + 6] = 0; cornerUVs[o + 7] = 1;
  }
  return { parentQuadIds, cornerUVs };
}

/**
 * Propagate parent base-quad ID and oriented corner (u, v) coordinates through
 * ONE Catmull-Clark subdivision step matching blenderHeadRuntime's exact child order:
 *   child 0: [v0, e0, fv, e3]
 *   child 1: [v1, e1, fv, e0]
 *   child 2: [v2, e2, fv, e1]
 *   child 3: [v3, e3, fv, e2]
 */
export function propagateCorrespondenceSubdiv(
  parentQuadIds: Uint16Array,
  cornerUVs: Float32Array,
): { parentQuadIds: Uint16Array; cornerUVs: Float32Array } {
  const numF = parentQuadIds.length;
  const outParents = new Uint16Array(numF * 4);
  const outUVs = new Float32Array(numF * 4 * 8);

  for (let f = 0; f < numF; f++) {
    const pq = parentQuadIds[f];
    const s = f * 8;
    const u0 = cornerUVs[s + 0], v0 = cornerUVs[s + 1];
    const u1 = cornerUVs[s + 2], v1 = cornerUVs[s + 3];
    const u2 = cornerUVs[s + 4], v2 = cornerUVs[s + 5];
    const u3 = cornerUVs[s + 6], v3 = cornerUVs[s + 7];

    // Edge midpoints and face center in parent quad's (u, v) space
    const eu0 = (u0 + u1) * 0.5, ev0 = (v0 + v1) * 0.5;
    const eu1 = (u1 + u2) * 0.5, ev1 = (v1 + v2) * 0.5;
    const eu2 = (u2 + u3) * 0.5, ev2 = (v2 + v3) * 0.5;
    const eu3 = (u3 + u0) * 0.5, ev3 = (v3 + v0) * 0.5;
    const fu = (u0 + u1 + u2 + u3) * 0.25;
    const fv = (v0 + v1 + v2 + v3) * 0.25;

    const c = f * 4;
    outParents[c + 0] = pq;
    outParents[c + 1] = pq;
    outParents[c + 2] = pq;
    outParents[c + 3] = pq;

    const setQ = (qi: number, a: [number, number], b: [number, number], d: [number, number], e: [number, number]) => {
      const o = qi * 8;
      outUVs[o + 0] = a[0]; outUVs[o + 1] = a[1];
      outUVs[o + 2] = b[0]; outUVs[o + 3] = b[1];
      outUVs[o + 4] = d[0]; outUVs[o + 5] = d[1];
      outUVs[o + 6] = e[0]; outUVs[o + 7] = e[1];
    };
    setQ(c + 0, [u0, v0], [eu0, ev0], [fu, fv], [eu3, ev3]);
    setQ(c + 1, [u1, v1], [eu1, ev1], [fu, fv], [eu0, ev0]);
    setQ(c + 2, [u2, v2], [eu2, ev2], [fu, fv], [eu1, ev1]);
    setQ(c + 3, [u3, v3], [eu3, ev3], [fu, fv], [eu2, ev2]);
  }
  return { parentQuadIds: outParents, cornerUVs: outUVs };
}

function clamp01(x: number): number {
  return x <= 0 ? 0 : x >= 1 ? 1 : x;
}

/** Exact barycentric coordinates of 2D point p inside triangle (a, b, c). */
export function barycentric2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): [number, number, number] {
  const v0x = bx - ax, v0y = by - ay;
  const v1x = cx - ax, v1y = cy - ay;
  const v2x = px - ax, v2y = py - ay;
  const denom = v0x * v1y - v1x * v0y;
  if (Math.abs(denom) < 1e-12) return [1, 0, 0];
  const inv = 1 / denom;
  const wB = (v2x * v1y - v1x * v2y) * inv;
  const wC = (v0x * v2y - v2x * v0y) * inv;
  const wA = 1 - wB - wC;
  return [wA, wB, wC];
}

function readTriVert(
  posAttr: THREE.BufferAttribute,
  map: HeadSurfaceMap,
  triIndex: number,
  corner: 0 | 1 | 2,
  out: THREE.Vector3,
): THREE.Vector3 {
  const vi = map.nonIndexed ? triIndex * 3 + corner : map.triIndices[triIndex * 3 + corner];
  return out.fromBufferAttribute(posAttr, vi);
}

/**
 * Evaluate a single landmark pin against an actual deformed head geometry using
 * exact descendant triangle correspondence and barycentric interpolation.
 */
export function evaluateHeadLandmark(
  geometry: THREE.BufferGeometry,
  pin: HeadLandmarkPin,
): EvaluatedHeadLandmark {
  const map = geometry.userData.headSurfaceMap as HeadSurfaceMap | undefined;
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;

  const fallback: EvaluatedHeadLandmark = {
    name: pin.name,
    group: pin.group,
    side: pin.side,
    baseQuadId: pin.baseQuadId,
    u: pin.u,
    v: pin.v,
    normalOffset: pin.normalOffset,
    position: new THREE.Vector3(),
    surfacePoint: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 0, 1),
    tangentX: new THREE.Vector3(1, 0, 0),
    tangentY: new THREE.Vector3(0, 1, 0),
    triangleIndex: -1,
    barycentric: [1, 0, 0],
    valid: false,
  };

  if (!map || !posAttr || !Number.isFinite(pin.u) || !Number.isFinite(pin.v)) {
    return fallback;
  }
  if (pin.baseQuadId < 0 || pin.baseQuadId >= map.baseQuadCount) {
    return fallback;
  }

  const u = clamp01(pin.u);
  const v = clamp01(pin.v);
  const eps = -1e-6;

  let bestTri = -1;
  let bestBary: [number, number, number] = [1, 0, 0];
  let bestMinW = -Infinity;

  // Locate descendant quad belonging to baseQuadId that contains (u, v)
  // Using deterministic diagonal split (0,1,2) and (0,2,3) matching buildBlenderHeadGeometry!
  const stepPerBase = 1 << (map.subdivLevel * 2);
  const startQ = pin.baseQuadId * stepPerBase;
  const endQ = Math.min(map.quadCount, startQ + stepPerBase);

  for (let q = startQ; q < endQ; q++) {
    if (map.parentQuadIds[q] !== pin.baseQuadId) continue;
    const o = q * 8;
    const u0 = map.cornerUVs[o + 0], v0 = map.cornerUVs[o + 1];
    const u1 = map.cornerUVs[o + 2], v1 = map.cornerUVs[o + 3];
    const u2 = map.cornerUVs[o + 4], v2 = map.cornerUVs[o + 5];
    const u3 = map.cornerUVs[o + 6], v3 = map.cornerUVs[o + 7];

    // Triangle A: (0, 1, 2)
    const bA = barycentric2D(u, v, u0, v0, u1, v1, u2, v2);
    const minA = Math.min(bA[0], bA[1], bA[2]);
    if (minA >= eps) {
      bestTri = q * 2;
      bestBary = [
        Math.max(0, bA[0]),
        Math.max(0, bA[1]),
        Math.max(0, bA[2]),
      ];
      break;
    }
    if (minA > bestMinW) {
      bestMinW = minA;
      bestTri = q * 2;
      bestBary = bA;
    }

    // Triangle B: (0, 2, 3)
    const bB = barycentric2D(u, v, u0, v0, u2, v2, u3, v3);
    const minB = Math.min(bB[0], bB[1], bB[2]);
    if (minB >= eps) {
      bestTri = q * 2 + 1;
      bestBary = [
        Math.max(0, bB[0]),
        Math.max(0, bB[1]),
        Math.max(0, bB[2]),
      ];
      break;
    }
    if (minB > bestMinW) {
      bestMinW = minB;
      bestTri = q * 2 + 1;
      bestBary = bB;
    }
  }

  if (bestTri < 0) return fallback;

  // Normalize weights to sum strictly to 1
  const sumW = bestBary[0] + bestBary[1] + bestBary[2];
  if (Math.abs(sumW) < 1e-8) return fallback;
  const w0 = bestBary[0] / sumW;
  const w1 = bestBary[1] / sumW;
  const w2 = bestBary[2] / sumW;

  const A = readTriVert(posAttr, map, bestTri, 0, new THREE.Vector3());
  const B = readTriVert(posAttr, map, bestTri, 1, new THREE.Vector3());
  const C = readTriVert(posAttr, map, bestTri, 2, new THREE.Vector3());

  const surfacePoint = new THREE.Vector3()
    .addScaledVector(A, w0)
    .addScaledVector(B, w1)
    .addScaledVector(C, w2);

  // Geometric triangle normal (separate from smoothed shading normal!)
  const e1 = new THREE.Vector3().subVectors(B, A);
  const e2 = new THREE.Vector3().subVectors(C, A);
  const normal = new THREE.Vector3().crossVectors(e1, e2);
  if (normal.lengthSq() < 1e-12) normal.set(0, 0, 1);
  else normal.normalize();

  // Stable tangent frame: project head-right (+X) onto tangent plane, derive head-up!
  const worldRight = new THREE.Vector3(1, 0, 0);
  const tangentX = worldRight.clone().addScaledVector(normal, -worldRight.dot(normal));
  if (tangentX.lengthSq() < 1e-8) {
    tangentX.set(0, 0, -1).addScaledVector(normal, normal.z);
  }
  tangentX.normalize();
  const tangentY = new THREE.Vector3().crossVectors(normal, tangentX).normalize();
  if (tangentY.y < 0) {
    tangentY.negate();
    tangentX.negate();
  }

  const offset = Number.isFinite(pin.normalOffset) ? pin.normalOffset : 0;
  const position = surfacePoint.clone().addScaledVector(normal, offset);

  return {
    name: pin.name,
    group: pin.group,
    side: pin.side,
    baseQuadId: pin.baseQuadId,
    u,
    v,
    normalOffset: offset,
    position,
    surfacePoint,
    normal,
    tangentX,
    tangentY,
    triangleIndex: bestTri,
    barycentric: [w0, w1, w2],
    valid: true,
  };
}

/**
 * Convert a raycast hit (triangle index + 3D point on the head mesh) into a
 * stable parent `(baseQuadId, u, v)` pin address!
 */
export function projectHitToHeadLandmark(
  geometry: THREE.BufferGeometry,
  faceIndex: number,
  localPoint: THREE.Vector3,
): { baseQuadId: number; u: number; v: number; normalOffset: number } | null {
  const map = geometry.userData.headSurfaceMap as HeadSurfaceMap | undefined;
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!map || !posAttr || faceIndex < 0 || faceIndex >= map.quadCount * 2) return null;

  const q = faceIndex >> 1;
  const isTriB = (faceIndex & 1) === 1;
  const baseQuadId = map.parentQuadIds[q];
  const o = q * 8;
  const uv0: [number, number] = [map.cornerUVs[o + 0], map.cornerUVs[o + 1]];
  const uv1: [number, number] = [map.cornerUVs[o + 2], map.cornerUVs[o + 3]];
  const uv2: [number, number] = [map.cornerUVs[o + 4], map.cornerUVs[o + 5]];
  const uv3: [number, number] = [map.cornerUVs[o + 6], map.cornerUVs[o + 7]];

  const A = readTriVert(posAttr, map, faceIndex, 0, new THREE.Vector3());
  const B = readTriVert(posAttr, map, faceIndex, 1, new THREE.Vector3());
  const C = readTriVert(posAttr, map, faceIndex, 2, new THREE.Vector3());

  // 3D barycentric weights on triangle ABC
  const v0 = new THREE.Vector3().subVectors(B, A);
  const v1 = new THREE.Vector3().subVectors(C, A);
  const v2 = new THREE.Vector3().subVectors(localPoint, A);
  const d00 = v0.dot(v0);
  const d01 = v0.dot(v1);
  const d11 = v1.dot(v1);
  const d20 = v2.dot(v0);
  const d21 = v2.dot(v1);
  const denom = d00 * d11 - d01 * d01;
  if (Math.abs(denom) < 1e-12) return null;
  const wB = clamp01((d11 * d20 - d01 * d21) / denom);
  const wC = clamp01((d00 * d21 - d01 * d20) / denom);
  const wA = clamp01(1 - wB - wC);
  const sum = wA + wB + wC || 1;

  const ua = isTriB ? uv0 : uv0;
  const ub = isTriB ? uv2 : uv1;
  const uc = isTriB ? uv3 : uv2;

  return {
    baseQuadId,
    u: clamp01((ua[0] * wA + ub[0] * wB + uc[0] * wC) / sum),
    v: clamp01((ua[1] * wA + ub[1] * wB + uc[1] * wC) / sum),
    normalOffset: 0.0014,
  };
}

/** Project a target head-local 3D point onto the closest front-facing triangle of a head mesh. */
export function findNearestHeadLandmarkAddress(
  geometry: THREE.BufferGeometry,
  target: THREE.Vector3,
  frontOnly = true,
): { baseQuadId: number; u: number; v: number; distance: number } | null {
  const map = geometry.userData.headSurfaceMap as HeadSurfaceMap | undefined;
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!map || !posAttr) return null;

  const tri = new THREE.Triangle();
  const closest = new THREE.Vector3();
  const norm = new THREE.Vector3();
  let bestDistSq = Infinity;
  let bestTri = -1;
  let bestPt = new THREE.Vector3();

  const totalTris = map.quadCount * 2;
  for (let t = 0; t < totalTris; t++) {
    readTriVert(posAttr, map, t, 0, tri.a);
    readTriVert(posAttr, map, t, 1, tri.b);
    readTriVert(posAttr, map, t, 2, tri.c);
    if (frontOnly) {
      tri.getNormal(norm);
      if (norm.z < 0.05) continue;
    }
    tri.closestPointToPoint(target, closest);
    const dSq = closest.distanceToSquared(target);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestTri = t;
      bestPt.copy(closest);
    }
  }
  if (bestTri < 0) return null;
  const addr = projectHitToHeadLandmark(geometry, bestTri, bestPt);
  if (!addr) return null;
  return { baseQuadId: addr.baseQuadId, u: addr.u, v: addr.v, distance: Math.sqrt(bestDistSq) };
}

/** Return the mirrored counterpart name (e.g. eye_r_outer <-> eye_l_outer), or null for center pins. */
export function getMirroredLandmarkName(name: HeadLandmarkName): HeadLandmarkName | null {
  if (name === 'mouth_corner_l') return 'mouth_corner_r';
  if (name === 'mouth_corner_r') return 'mouth_corner_l';
  if (name.includes('_l_')) return name.replace('_l_', '_r_') as HeadLandmarkName;
  if (name.includes('_r_')) return name.replace('_r_', '_l_') as HeadLandmarkName;
  return null;
}

/**
 * Verified per-head-mode mirrored UV transform between paired left/right quads.
 * Generic mirrors [0,3,2,1] -> (v,u); Planar mirrors [2,1,0,3] -> (1-v,1-u) and [3,2,1,0] -> (u,1-v).
 */
export function mirrorLandmarkUV(
  name: HeadLandmarkName,
  mode: HeadFamilyMode,
  u: number,
  v: number,
): [number, number] {
  if (mode === 'generic' || mode === 'stylized') return [v, u];
  if (
    name === 'mouth_corner_r' ||
    name === 'mouth_corner_l' ||
    name === 'eye_r_outer' ||
    name === 'eye_l_outer' ||
    name === 'brow_r_tail' ||
    name === 'brow_l_tail'
  ) {
    return [1 - v, 1 - u];
  }
  return [u, 1 - v];
}

/**
 * Nudge a landmark along head-local X/Y (in meters) across ANY adjacent quad on the deformed head mesh!
 * Never stalls against a single quad's [0,1] UV boundary.
 */
export function nudgeLandmarkOnSurface(
  geometry: THREE.BufferGeometry,
  current: EvaluatedHeadLandmark,
  dxMeters: number,
  dyMeters: number,
): HeadLandmarkOverride | null {
  const target = current.surfacePoint.clone();
  target.x += dxMeters;
  target.y += dyMeters;
  const hit = findNearestHeadLandmarkAddress(geometry, target, true);
  if (!hit) return null;
  return {
    baseQuadId: hit.baseQuadId,
    u: hit.u,
    v: hit.v,
    normalOffset: current.normalOffset,
  };
}

/**
 * Map a parent generic-cage landmark `(baseQuadId, u, v)` exactly onto its
 * Catmull-Clark level-1 descendant quad inside the 1,264-quad stylized cage.
 * Child corner UV ordering matches `subdivideQuadMesh`:
 *   child 0: (0,0), (0.5,0), (0.5,0.5), (0,0.5)
 *   child 1: (1,0), (1,0.5), (0.5,0.5), (0.5,0)
 *   child 2: (1,1), (0.5,1), (0.5,0.5), (1,0.5)
 *   child 3: (0,1), (0,0.5), (0.5,0.5), (0.5,1)
 */
function mapGenericPinToStylized(pin: HeadLandmarkPin): HeadLandmarkPin {
  const u = clamp01(pin.u);
  const v = clamp01(pin.v);
  let child: 0 | 1 | 2 | 3;
  let cu: number;
  let cv: number;
  if (u <= 0.5 && v <= 0.5) {
    // child 0: bilinear (0,0)->(0.5,0)->(0.5,0.5)->(0,0.5)
    child = 0;
    cu = u * 2;
    cv = v * 2;
  } else if (u > 0.5 && v <= 0.5) {
    // child 1: v0=(1,0), v1=(1,0.5), v2=(0.5,0.5), v3=(0.5,0)
    // U along edge 0->1 is v*2, V along edge 0->3 is (1-u)*2
    child = 1;
    cu = v * 2;
    cv = (1 - u) * 2;
  } else if (u > 0.5 && v > 0.5) {
    // child 2: v0=(1,1), v1=(0.5,1), v2=(0.5,0.5), v3=(1,0.5)
    // U along edge 0->1 is (1-u)*2, V along edge 0->3 is (1-v)*2
    child = 2;
    cu = (1 - u) * 2;
    cv = (1 - v) * 2;
  } else {
    // child 3: v0=(0,1), v1=(0,0.5), v2=(0.5,0.5), v3=(0.5,1)
    // U along edge 0->1 is (1-v)*2, V along edge 0->3 is u*2
    child = 3;
    cu = (1 - v) * 2;
    cv = u * 2;
  }
  return {
    ...pin,
    baseQuadId: pin.baseQuadId * 4 + child,
    u: clamp01(cu),
    v: clamp01(cv),
  };
}

/**
 * Verified rest landmark defaults for Blender CC0 generic, planar, and stylized heads.
 * Coordinates were measured directly from `blender_heads.json` front quads
 * (symmetric mirrored pairs verified: right +X = q, left -X = q+158).
 * For `'stylized'`, pins are mapped exactly onto the level-1 Catmull-Clark
 * child quads derived from the generic cage.
 */
export function getDefaultHeadLandmarks(mode: HeadFamilyMode): Record<HeadLandmarkName, HeadLandmarkPin> {
  if (mode === 'stylized') {
    const genericPins = getDefaultHeadLandmarks('generic');
    const out = {} as Record<HeadLandmarkName, HeadLandmarkPin>;
    for (const name of HEAD_LANDMARK_NAMES) {
      out[name] = mapGenericPinToStylized(genericPins[name]);
    }
    return out;
  }
  const mk = (
    name: HeadLandmarkName,
    group: HeadLandmarkGroup,
    side: 'l' | 'r' | 'c',
    baseQuadId: number,
    u: number,
    v: number,
    normalOffset = 0.0014,
  ): HeadLandmarkPin => ({ name, group, side, baseQuadId, u, v, normalOffset });

  // Both generic & planar share the symmetric front facial quad IDs in the measured region
  // while keeping independent verified map entries and topology signatures!
  // Independent verified mirrored UV transforms (generic: [0,3,2,1] -> (v,u);
  // planar: [2,1,0,3] -> (1-v,1-u) and [3,2,1,0] -> (u,1-v))
  const m2103 = (u: number, v: number): [number, number] => mode === 'planar' ? [1 - v, 1 - u] : [v, u];
  const m3210 = (u: number, v: number): [number, number] => mode === 'planar' ? [u, 1 - v] : [v, u];
  const mcL = m2103(0.55, 0.52);
  const eiL = m3210(0.25, 0.50);
  const eoL = m2103(0.72, 0.52);
  const euL = m3210(0.48, 0.36);
  const elL = m3210(0.50, 0.62);
  const brL = m3210(0.25, 0.62);
  const bpL = m3210(0.52, 0.58);
  const btL = m2103(0.45, 0.38);

  // Dead-center x=0 midline coordinates verified directly on blender_heads.json!
  const isP = mode === 'planar';
  const mCenterUV: [number, number] = isP ? [0.50, 0.00] : [1.00, 0.50];
  const mUpperUV: [number, number] = isP ? [1.00, 0.80] : [0.00, 0.80];
  const mLowerUV: [number, number] = isP ? [0.50, 0.00] : [1.00, 0.50];
  const nTipUV: [number, number] = isP ? [1.00, 0.50] : [1.00, 0.50];
  const nBaseUV: [number, number] = [0.00, 0.50];
  const nBridgeUV: [number, number] = isP ? [0.50, 0.00] : [1.00, 0.50];

  return {
    // Mouth (5 pins seated dead-center on the sculpted lip parting line)
    mouth_center:       mk('mouth_center',       'mouth', 'c', 27,  mCenterUV[0], mCenterUV[1], 0.0016),
    mouth_corner_r:     mk('mouth_corner_r',     'mouth', 'r', 139, 0.55, 0.52, 0.0016),
    mouth_corner_l:     mk('mouth_corner_l',     'mouth', 'l', 297, mcL[0], mcL[1], 0.0016),
    mouth_upper_center: mk('mouth_upper_center', 'mouth', 'c', 10,  mUpperUV[0], mUpperUV[1], 0.0016),
    mouth_lower_center: mk('mouth_lower_center', 'mouth', 'c', 41,  mLowerUV[0], mLowerUV[1], 0.0016),

    // Viewer-right eye (+X)
    eye_r_inner: mk('eye_r_inner', 'eye_r', 'r', 63, 0.25, 0.50, 0.0016),
    eye_r_outer: mk('eye_r_outer', 'eye_r', 'r', 59, 0.72, 0.52, 0.0016),
    eye_r_upper: mk('eye_r_upper', 'eye_r', 'r', 2,  0.48, 0.36, 0.0016),
    eye_r_lower: mk('eye_r_lower', 'eye_r', 'r', 65, 0.50, 0.62, 0.0016),

    // Viewer-left eye (-X, exact verified per-mode mirrored UV!)
    eye_l_inner: mk('eye_l_inner', 'eye_l', 'l', 221, eiL[0], eiL[1], 0.0016),
    eye_l_outer: mk('eye_l_outer', 'eye_l', 'l', 217, eoL[0], eoL[1], 0.0016),
    eye_l_upper: mk('eye_l_upper', 'eye_l', 'l', 160, euL[0], euL[1], 0.0016),
    eye_l_lower: mk('eye_l_lower', 'eye_l', 'l', 223, elL[0], elL[1], 0.0016),

    // Viewer-right brow (+X)
    brow_r_root: mk('brow_r_root', 'brow_r', 'r', 68, 0.25, 0.62, 0.0018),
    brow_r_peak: mk('brow_r_peak', 'brow_r', 'r', 75, 0.52, 0.58, 0.0018),
    brow_r_tail: mk('brow_r_tail', 'brow_r', 'r', 23, 0.45, 0.38, 0.0018),

    // Viewer-left brow (-X, exact verified per-mode mirrored UV!)
    brow_l_root: mk('brow_l_root', 'brow_l', 'l', 226, brL[0], brL[1], 0.0018),
    brow_l_peak: mk('brow_l_peak', 'brow_l', 'l', 233, bpL[0], bpL[1], 0.0018),
    brow_l_tail: mk('brow_l_tail', 'brow_l', 'l', 181, btL[0], btL[1], 0.0018),

    // Nose (3 guides dead-center on x=0)
    nose_tip:    mk('nose_tip',    'nose', 'c', 55, nTipUV[0], nTipUV[1], 0.0011),
    nose_base:   mk('nose_base',   'nose', 'c', 9,  nBaseUV[0], nBaseUV[1], 0.0011),
    nose_bridge: mk('nose_bridge', 'nose', 'c', 7,  nBridgeUV[0], nBridgeUV[1], 0.0011),
  };
}

/** Merge sparse user overrides on top of verified rest defaults for the active head mode. */
export function resolveHeadLandmarks(
  geometry: THREE.BufferGeometry,
  mode: HeadFamilyMode,
  storedMap?: HeadLandmarkMapData | null,
): { pins: Record<HeadLandmarkName, EvaluatedHeadLandmark>; validation: LandmarkValidationResult } {
  const defaults = getDefaultHeadLandmarks(mode);
  const map = geometry.userData.headSurfaceMap as HeadSurfaceMap | undefined;
  const warnings: string[] = [];
  const errors: string[] = [];
  let compatible = true;

  if (storedMap && map) {
    if (storedMap.version !== HEAD_LANDMARK_MAP_VERSION) {
      warnings.push(`Landmark map version ${storedMap.version} differs from ${HEAD_LANDMARK_MAP_VERSION}; using defaults.`);
      compatible = false;
    } else if (storedMap.mode !== mode) {
      warnings.push(`Saved landmark map is for "${storedMap.mode}" head; current head is "${mode}".`);
      compatible = false;
    } else if (storedMap.topologySignature !== map.topologySignature) {
      warnings.push(`Topology signature mismatch (${storedMap.topologySignature} vs ${map.topologySignature}); preserving stored map and falling back to defaults.`);
      compatible = false;
    }
  }

  const overrides = compatible && storedMap?.overrides ? storedMap.overrides : {};
  const result = {} as Record<HeadLandmarkName, EvaluatedHeadLandmark>;

  for (const name of HEAD_LANDMARK_NAMES) {
    const base = defaults[name];
    const ov = overrides[name];
    let pin: HeadLandmarkPin = base;
    if (ov) {
      const okQuad = Number.isInteger(ov.baseQuadId) && ov.baseQuadId >= 0 && (!map || ov.baseQuadId < map.baseQuadCount);
      const okUV = Number.isFinite(ov.u) && Number.isFinite(ov.v) && ov.u >= 0 && ov.u <= 1 && ov.v >= 0 && ov.v <= 1;
      const okOff = ov.normalOffset === undefined || (Number.isFinite(ov.normalOffset) && Math.abs(ov.normalOffset) <= 0.05);
      if (okQuad && okUV && okOff) {
        pin = {
          ...base,
          baseQuadId: ov.baseQuadId,
          u: ov.u,
          v: ov.v,
          normalOffset: ov.normalOffset ?? base.normalOffset,
          locked: ov.locked,
        };
      } else {
        errors.push(`Invalid landmark override "${name}" rejected; using default.`);
      }
    }
    result[name] = evaluateHeadLandmark(geometry, pin);
  }

  return {
    pins: result,
    validation: {
      valid: errors.length === 0,
      warnings,
      errors,
      compatible,
    },
  };
}

/** Validate a serialized HeadLandmarkMapData object strictly before replacing live state. */
export function validateHeadLandmarkMap(
  data: HeadLandmarkMapData,
  expectedSignature?: string,
  maxQuadCount?: number,
): LandmarkValidationResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  let compatible = true;

  if (!data || typeof data !== 'object') {
    return { valid: false, warnings, errors: ['Landmark map is not an object'], compatible: false };
  }
  if (data.version !== HEAD_LANDMARK_MAP_VERSION) {
    warnings.push(`Unsupported landmark map version ${data.version}`);
    compatible = false;
  }
  if (expectedSignature && data.topologySignature !== expectedSignature) {
    warnings.push(`Incompatible head topology signature ${data.topologySignature}`);
    compatible = false;
  }
  const known = new Set<string>(HEAD_LANDMARK_NAMES);
  for (const [k, ov] of Object.entries(data.overrides || {})) {
    if (!known.has(k)) {
      errors.push(`Unknown landmark "${k}"`);
      continue;
    }
    if (!ov || !Number.isInteger(ov.baseQuadId) || ov.baseQuadId < 0) {
      errors.push(`Invalid baseQuadId on "${k}"`);
    } else if (maxQuadCount !== undefined && ov.baseQuadId >= maxQuadCount) {
      errors.push(`Out-of-range baseQuadId ${ov.baseQuadId} on "${k}" (max ${maxQuadCount - 1})`);
    }
    if (!Number.isFinite(ov.u) || ov.u < 0 || ov.u > 1 || !Number.isFinite(ov.v) || ov.v < 0 || ov.v > 1) {
      errors.push(`Out-of-range UV on "${k}"`);
    }
    if (ov.normalOffset !== undefined && (!Number.isFinite(ov.normalOffset) || Math.abs(ov.normalOffset) > 0.05)) {
      errors.push(`Invalid normalOffset on "${k}"`);
    }
  }
  return { valid: errors.length === 0, warnings, errors, compatible };
}

/** Build a lightweight 3D pin-and-frame diagnostic overlay group in head-local space. */
export function buildLandmarkOverlayGroup(
  pins: Record<HeadLandmarkName, EvaluatedHeadLandmark>,
  selectedName?: HeadLandmarkName | null,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'head_landmark_overlay';
  const sphereGeo = new THREE.SphereGeometry(0.0020, 10, 8);
  const groupColors: Record<HeadLandmarkGroup, number> = {
    mouth: 0xff4d7a,
    eye_l: 0x38bdf8,
    eye_r: 0x67e8f9,
    brow_l: 0xfbbf24,
    brow_r: 0xf59e0b,
    nose: 0x34d399,
  };

  for (const name of HEAD_LANDMARK_NAMES) {
    const p = pins[name];
    if (!p?.valid) continue;
    const isSel = selectedName === name;
    const mat = new THREE.MeshBasicMaterial({
      color: isSel ? 0xffffff : groupColors[p.group],
      depthTest: false,
      transparent: true,
      opacity: isSel ? 1.0 : 0.9,
    });
    const dot = new THREE.Mesh(sphereGeo, mat);
    dot.position.copy(p.position);
    dot.scale.setScalar(isSel ? 1.45 : 1.0);
    dot.renderOrder = 100;
    dot.userData.landmarkName = name;
    group.add(dot);
  }

  // Draw connecting contour lines for mouth seam & eye frames
  const addLine = (names: HeadLandmarkName[], color: number, closed = false) => {
    const pts = names.map((n) => pins[n]).filter((p) => p?.valid).map((p) => p.position);
    if (pts.length < 2) return;
    if (closed) pts.push(pts[0].clone());
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.85 });
    const line = new THREE.Line(geo, mat);
    line.renderOrder = 99;
    group.add(line);
  };
  addLine(['mouth_corner_l', 'mouth_center', 'mouth_corner_r'], 0xff4d7a);
  addLine(['eye_l_inner', 'eye_l_upper', 'eye_l_outer', 'eye_l_lower'], 0x38bdf8, true);
  addLine(['eye_r_inner', 'eye_r_upper', 'eye_r_outer', 'eye_r_lower'], 0x67e8f9, true);
  addLine(['brow_l_root', 'brow_l_peak', 'brow_l_tail'], 0xfbbf24);
  addLine(['brow_r_root', 'brow_r_peak', 'brow_r_tail'], 0xf59e0b);
  addLine(['nose_bridge', 'nose_tip', 'nose_base'], 0x34d399);

  return group;
}
