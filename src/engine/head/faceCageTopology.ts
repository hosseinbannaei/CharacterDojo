import type { BlenderHeadPack } from './blenderHeadRuntime';
import { computeHeadTopologySignature, type HeadFamilyMode, type HeadLandmarkName, type EvaluatedHeadLandmark } from './headLandmarks';
import { MAX_VERTEX_DELTA_METERS, type FaceVertexDelta, type TopologyVertexEdits } from './faceShapeSchema';

export type FaceRegionId =
  | 'nose'
  | 'mouth'
  | 'eye_lid'
  | 'orbit'
  | 'brow'
  | 'forehead'
  | 'temple'
  | 'cheek'
  | 'jaw'
  | 'chin'
  | 'ear'
  | 'cranium'
  | 'neck_locked';

export const FACE_REGION_META: Record<FaceRegionId, { label: string; color: string; editable: boolean }> = {
  nose: { label: 'Nose', color: '#f97316', editable: true },
  mouth: { label: 'Mouth & Lips', color: '#fb7185', editable: true },
  eye_lid: { label: 'Eyelids', color: '#38bdf8', editable: true },
  orbit: { label: 'Orbits', color: '#0ea5e9', editable: true },
  brow: { label: 'Brow Ridge', color: '#a78bfa', editable: true },
  forehead: { label: 'Forehead', color: '#c4b5fd', editable: true },
  temple: { label: 'Temples', color: '#818cf8', editable: true },
  cheek: { label: 'Cheeks', color: '#34d399', editable: true },
  jaw: { label: 'Jaw', color: '#fbbf24', editable: true },
  chin: { label: 'Chin', color: '#f59e0b', editable: true },
  ear: { label: 'Ears', color: '#2dd4bf', editable: true },
  cranium: { label: 'Cranium', color: '#94a3b8', editable: true },
  neck_locked: { label: 'Locked Boundary', color: '#ef4444', editable: false },
};

export const FACE_REGION_ORDER: ReadonlyArray<FaceRegionId> = [
  'nose',
  'mouth',
  'eye_lid',
  'orbit',
  'brow',
  'cheek',
  'jaw',
  'chin',
  'forehead',
  'temple',
  'ear',
  'cranium',
  'neck_locked',
];

export interface FaceCageTopologyInfo {
  mode: HeadFamilyMode;
  topologySignature: string;
  vertCount: number;
  quadCount: number;
  /** Exact mirror partner vertex index (self index for centerline verts). */
  mirrorPartner: Int16Array;
  /** 1 for centerline (|x| < 0.0015), 0 otherwise. */
  isCenterline: Uint8Array;
  /** Direct quad-edge adjacency list per base vertex. */
  adjacency: number[][];
  /** Region classification per base vertex computed from rest coordinates. */
  regionByVertex: FaceRegionId[];
  /** Vertices in each region. */
  verticesByRegion: Record<FaceRegionId, number[]>;
  /** 1 if vertex is a locked safety boundary (neck seat attachment). */
  lockedBoundary: Uint8Array;
  /** Human-readable lock reason per vertex (empty string when unlocked). */
  lockReasons: string[];
  /** All editable vertex indices. */
  editableVertices: number[];
  /** Rest normals per base vertex (flat Float32Array length vertCount*3). */
  restNormals: Float32Array;
  /** Rest positions snapshot. */
  restPositions: Float32Array;
  /** Base quads snapshot. */
  baseQuads: Uint16Array;
}

const topologyCache = new Map<string, FaceCageTopologyInfo>();
const stylizedCageCache = new WeakMap<BlenderHeadPack, { positions: Float32Array; quads: Uint16Array }>();

function clampLocal(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothLocal(e0: number, e1: number, x: number): number {
  const t = clampLocal((x - e0) / (e1 - e0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function gaussLocal(x: number, center: number, sigma: number): number {
  const d = (x - center) / sigma;
  return Math.exp(-d * d);
}

/**
 * Pure-quad Catmull-Clark 1-step subdivision matching blenderHeadRuntime &
 * propagateCorrespondenceSubdiv child ordering:
 *   child 0: [v0, e0, fv, e3]
 *   child 1: [v1, e1, fv, e0]
 *   child 2: [v2, e2, fv, e1]
 *   child 3: [v3, e3, fv, e2]
 */
export function subdivideQuadMesh(
  srcPos: Float32Array,
  srcQuads: Uint16Array,
): { pos: Float32Array; quads: Uint16Array } {
  const numV = srcPos.length / 3;
  const numF = srcQuads.length / 4;

  const facePos = new Float32Array(numF * 3);
  for (let f = 0; f < numF; f++) {
    const a = srcQuads[f * 4], b = srcQuads[f * 4 + 1], c = srcQuads[f * 4 + 2], d = srcQuads[f * 4 + 3];
    for (let k = 0; k < 3; k++) {
      facePos[f * 3 + k] = (srcPos[a * 3 + k] + srcPos[b * 3 + k] + srcPos[c * 3 + k] + srcPos[d * 3 + k]) * 0.25;
    }
  }

  const edgeMap = new Map<number, number>();
  const edgeA: number[] = [];
  const edgeB: number[] = [];
  const edgeF0: number[] = [];
  const edgeF1: number[] = [];
  const faceEdges = new Uint32Array(numF * 4);

  for (let f = 0; f < numF; f++) {
    for (let e = 0; e < 4; e++) {
      const a = srcQuads[f * 4 + e];
      const b = srcQuads[f * 4 + ((e + 1) & 3)];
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
  const edgePos = new Float32Array(numE * 3);
  const vFaceSum = new Float32Array(numV * 3);
  const vEdgeMid = new Float32Array(numV * 3);
  const vVal = new Uint16Array(numV);
  const vBound = new Uint8Array(numV);
  const vBoundMid = new Float32Array(numV * 3);
  const vBoundN = new Uint8Array(numV);

  for (let f = 0; f < numF; f++) {
    for (let e = 0; e < 4; e++) {
      const v = srcQuads[f * 4 + e];
      vVal[v]++;
      vFaceSum[v * 3] += facePos[f * 3];
      vFaceSum[v * 3 + 1] += facePos[f * 3 + 1];
      vFaceSum[v * 3 + 2] += facePos[f * 3 + 2];
    }
  }

  for (let ei = 0; ei < numE; ei++) {
    const a = edgeA[ei], b = edgeB[ei];
    const f0 = edgeF0[ei], f1 = edgeF1[ei];
    const mx = (srcPos[a * 3] + srcPos[b * 3]) * 0.5;
    const my = (srcPos[a * 3 + 1] + srcPos[b * 3 + 1]) * 0.5;
    const mz = (srcPos[a * 3 + 2] + srcPos[b * 3 + 2]) * 0.5;

    vEdgeMid[a * 3] += mx; vEdgeMid[a * 3 + 1] += my; vEdgeMid[a * 3 + 2] += mz;
    vEdgeMid[b * 3] += mx; vEdgeMid[b * 3 + 1] += my; vEdgeMid[b * 3 + 2] += mz;

    if (f1 >= 0) {
      edgePos[ei * 3] = (mx * 2 + facePos[f0 * 3] + facePos[f1 * 3]) * 0.25;
      edgePos[ei * 3 + 1] = (my * 2 + facePos[f0 * 3 + 1] + facePos[f1 * 3 + 1]) * 0.25;
      edgePos[ei * 3 + 2] = (mz * 2 + facePos[f0 * 3 + 2] + facePos[f1 * 3 + 2]) * 0.25;
    } else {
      edgePos[ei * 3] = mx; edgePos[ei * 3 + 1] = my; edgePos[ei * 3 + 2] = mz;
      vBound[a] = 1; vBound[b] = 1;
      vBoundMid[a * 3] += mx; vBoundMid[a * 3 + 1] += my; vBoundMid[a * 3 + 2] += mz; vBoundN[a]++;
      vBoundMid[b * 3] += mx; vBoundMid[b * 3 + 1] += my; vBoundMid[b * 3 + 2] += mz; vBoundN[b]++;
    }
  }

  const outV = numV + numF + numE;
  const outPos = new Float32Array(outV * 3);
  for (let i = 0; i < numV; i++) {
    const n = vVal[i];
    if (n === 0) {
      outPos[i * 3] = srcPos[i * 3];
      outPos[i * 3 + 1] = srcPos[i * 3 + 1];
      outPos[i * 3 + 2] = srcPos[i * 3 + 2];
    } else if (vBound[i] && vBoundN[i] === 2) {
      outPos[i * 3] = (srcPos[i * 3] * 2 + vBoundMid[i * 3]) * 0.25;
      outPos[i * 3 + 1] = (srcPos[i * 3 + 1] * 2 + vBoundMid[i * 3 + 1]) * 0.25;
      outPos[i * 3 + 2] = (srcPos[i * 3 + 2] * 2 + vBoundMid[i * 3 + 2]) * 0.25;
    } else {
      for (let k = 0; k < 3; k++) {
        const F = vFaceSum[i * 3 + k] / n;
        const R = vEdgeMid[i * 3 + k] / n;
        outPos[i * 3 + k] = (F + 2 * R + (n - 3) * srcPos[i * 3 + k]) / n;
      }
    }
  }
  outPos.set(facePos, numV * 3);
  outPos.set(edgePos, (numV + numF) * 3);

  const outQuads = new Uint16Array(numF * 16);
  for (let f = 0; f < numF; f++) {
    const v0 = srcQuads[f * 4], v1 = srcQuads[f * 4 + 1], v2 = srcQuads[f * 4 + 2], v3 = srcQuads[f * 4 + 3];
    const fv = numV + f;
    const e0 = numV + numF + faceEdges[f * 4];
    const e1 = numV + numF + faceEdges[f * 4 + 1];
    const e2 = numV + numF + faceEdges[f * 4 + 2];
    const e3 = numV + numF + faceEdges[f * 4 + 3];

    const o = f * 16;
    outQuads[o] = v0; outQuads[o + 1] = e0; outQuads[o + 2] = fv; outQuads[o + 3] = e3;
    outQuads[o + 4] = v1; outQuads[o + 5] = e1; outQuads[o + 6] = fv; outQuads[o + 7] = e0;
    outQuads[o + 8] = v2; outQuads[o + 9] = e2; outQuads[o + 10] = fv; outQuads[o + 11] = e1;
    outQuads[o + 12] = v3; outQuads[o + 13] = e3; outQuads[o + 14] = fv; outQuads[o + 15] = e2;
  }

  return { pos: outPos, quads: outQuads };
}

/**
 * Derive and cache the closed, watertight 1,266-vertex / 1,264-quad stylized
 * pure-quad base cage from `pack.genericPositions` + `pack.quads`.
 *
 * Refinement goals (exact X-symmetric, unbroken front plane for 2D DynamicFaceEngine):
 *   - Fuller, rounder balanced cranium (less tall/narrow vertical egg).
 *   - Smooth convex forehead with subtle glabella/nasion dip.
 *   - Crisp nasal bridge, delicate sculpted alar wings, clean nasolabial angle.
 *   - Sculpted M-curve upper/lower lip silhouette + clear mentolabial dip above chin.
 *   - Smooth, unbroken orbital front plane (no eyeball cutouts or harsh shelves).
 *   - Clean jaw-to-neck transition with zero dark clipping notch under the jaw.
 */
export function getStylizedBaseCage(pack: BlenderHeadPack): { positions: Float32Array; quads: Uint16Array } {
  const cached = stylizedCageCache.get(pack);
  if (cached) return cached;

  const sub = subdivideQuadMesh(pack.genericPositions, pack.quads);
  const pos = sub.pos;
  const quads = sub.quads;
  const nv = pos.length / 3;

  for (let i = 0; i < nv; i++) {
    let x = pos[i * 3];
    let y = pos[i * 3 + 1];
    let z = pos[i * 3 + 2];
    const absX = Math.abs(x);
    const signX = x > 1e-5 ? 1 : x < -1e-5 ? -1 : 0;

    // 1. Balanced stylized female cranial silhouette & proportions (R15 / R10):
    //    - Slightly fuller upper parietal cranium, flattened Asaro temple planes
    //    - More vertical, gently domed feminine forehead (eliminates sloping egg brow)
    //    - Compact rounded occiput (eliminates balloon back-of-head & flat underside shelf)
    //    - Compact lower face so eyes sit ~54-55% down from crown with short philtrum
    const upperCraniumW =
      smoothLocal(0.018, 0.072, y) *
      smoothLocal(0.116, 0.072, y);
    x *= 1 + 0.048 * upperCraniumW * smoothLocal(0.015, 0.062, absX);

    // Subtle Asaro temple plane flattening (creates crisp forehead-to-temple plane break)
    const templePlaneW =
      gaussLocal(y, 0.032, 0.028) *
      smoothLocal(0.048, 0.074, absX) *
      smoothLocal(-0.012, 0.048, z);
    x -= signX * 0.0026 * templePlaneW;

    // Compact crown height slightly while keeping a smooth rounded dome (never flat-topped!)
    if (y > 0.032) {
      y = 0.032 + (y - 0.032) * 0.955;
    }
    const crownDomeW =
      smoothLocal(0.068, 0.112, y) *
      gaussLocal(absX, 0, 0.052);
    const parietalCornerSoftW =
      gaussLocal(y, 0.074, 0.022) *
      smoothLocal(0.048, 0.074, absX);
    y += 0.0024 * crownDomeW;
    x -= signX * 0.0018 * parietalCornerSoftW;

    // Fuller, more vertical feminine forehead dome
    const upperForeheadW =
      gaussLocal(y, 0.058, 0.030) *
      gaussLocal(absX, 0, 0.060) *
      smoothLocal(0.018, 0.076, z);
    const midForeheadW =
      gaussLocal(y, 0.032, 0.022) *
      gaussLocal(absX, 0, 0.056) *
      smoothLocal(0.032, 0.082, z);
    z += 0.0062 * upperForeheadW;
    z += 0.0032 * midForeheadW;

    // Compact & smoothly rounded occiput (rear skull)
    const occiputTuckW =
      smoothLocal(-0.036, -0.098, z) *
      smoothLocal(-0.068, 0.038, y) *
      smoothLocal(0.118, 0.042, y);
    const occiputSphere = Math.exp(-Math.pow(absX / 0.084, 2));
    z += 0.0098 * occiputTuckW * (0.45 + 0.55 * occiputSphere);

    // Round lower-back occiput smoothly into the nape (eliminates flat horizontal shelf behind ear)
    const lowerOcciputW =
      smoothLocal(-0.038, -0.092, z) *
      smoothLocal(0.014, -0.024, y) *
      smoothLocal(-0.084, -0.046, y);
    y += 0.0068 * lowerOcciputW * (0.5 + 0.5 * occiputSphere);
    z += 0.0062 * lowerOcciputW * (0.5 + 0.5 * occiputSphere);

    // 2. Glabella, nasion, recessed orbital bowls & sculpted 3D eyelids
    const browArchW =
      gaussLocal(y, 0.0155, 0.010) *
      gaussLocal(absX, 0.029, 0.024) *
      smoothLocal(0.052, 0.086, z);
    const nasionW =
      gaussLocal(y, 0.002, 0.010) *
      gaussLocal(absX, 0, 0.016) *
      smoothLocal(0.064, 0.092, z);
    // Orbital cavity bowl centered at (|x|=0.031, y=-0.0075), gently tilted up laterally
    const eyeTiltY = -0.0075 + (absX - 0.031) * 0.14;
    const eyeSpanX = gaussLocal(absX, 0.031, 0.0155);
    const orbitBowlW =
      gaussLocal(y, eyeTiltY, 0.0135) *
      eyeSpanX *
      smoothLocal(0.048, 0.076, z);
    // Sculpted upper eyelid crease/fold (crisp recess right above the tarsal plate)
    const upperLidCreaseW =
      gaussLocal(y, eyeTiltY + 0.0095, 0.0038) *
      gaussLocal(absX, 0.031, 0.0145) *
      smoothLocal(0.056, 0.082, z);
    // Sculpted upper eyelid tarsal pillow wrapping gently over the upper eye
    const upperLidShelfW =
      gaussLocal(y, eyeTiltY + 0.0042, 0.0036) *
      gaussLocal(absX, 0.031, 0.0135) *
      smoothLocal(0.056, 0.082, z);
    // Subtle lower eyelid margin / aegyo-sal cushion transitioning into the cheek
    const lowerLidRollW =
      gaussLocal(y, eyeTiltY - 0.0072, 0.0038) *
      gaussLocal(absX, 0.030, 0.0135) *
      smoothLocal(0.056, 0.082, z);
    // Medial canthus (tear duct) anchor tucked beside nose bridge
    const medialCanthusW =
      gaussLocal(y, -0.0095, 0.0065) *
      gaussLocal(absX, 0.0165, 0.0060) *
      smoothLocal(0.058, 0.084, z);
    z += 0.0014 * browArchW;
    z -= 0.0026 * nasionW;
    z -= 0.0026 * orbitBowlW;
    z -= 0.0018 * upperLidCreaseW;
    z += 0.0020 * upperLidShelfW;
    z += 0.0012 * lowerLidRollW;
    z -= 0.0020 * medialCanthusW;

    // 3. Soft, continuous, youthful malar-to-buccal cheek contour (ZERO skeletal cheek spike!)
    const malarSoftW =
      gaussLocal(y, -0.026, 0.022) *
      gaussLocal(absX, 0.044, 0.022) *
      smoothLocal(0.016, 0.068, z);
    const buccalFillW =
      gaussLocal(y, -0.048, 0.024) *
      gaussLocal(absX, 0.044, 0.022) *
      smoothLocal(0.006, 0.062, z);
    x += signX * 0.0011 * malarSoftW + signX * 0.0018 * buccalFillW;
    z += 0.0024 * malarSoftW + 0.0026 * buccalFillW;

    // 4. Sculpted stylized female nose: slender concave bridge, delicate tip, distinct alar wings & nostrils
    const noseAllW =
      gaussLocal(absX, 0, 0.019) *
      gaussLocal(y, -0.039, 0.015) *
      smoothLocal(0.072, 0.098, z);
    const noseSlimW =
      gaussLocal(absX, 0, 0.017) *
      gaussLocal(y, -0.026, 0.017) *
      smoothLocal(0.076, 0.098, z);
    const midBridgeCurveW =
      gaussLocal(absX, 0, 0.010) *
      gaussLocal(y, -0.021, 0.010) *
      smoothLocal(0.080, 0.102, z);
    const noseTipProjectW =
      gaussLocal(absX, 0, 0.0105) *
      gaussLocal(y, -0.0365, 0.009) *
      smoothLocal(0.086, 0.110, z);
    // Distinct paired alar wings + alar crease + subtle nostril underside
    const alarWingW =
      gaussLocal(absX, 0.0115, 0.0055) *
      gaussLocal(y, -0.0425, 0.0055) *
      smoothLocal(0.078, 0.098, z);
    const alarCreaseW =
      gaussLocal(absX, 0.0165, 0.0045) *
      gaussLocal(y, -0.040, 0.0065) *
      smoothLocal(0.074, 0.094, z);
    const nostrilUnderW =
      gaussLocal(absX, 0.0065, 0.0042) *
      gaussLocal(y, -0.0455, 0.0038) *
      smoothLocal(0.078, 0.098, z);
    const subnasaleW =
      gaussLocal(absX, 0, 0.014) *
      gaussLocal(y, -0.0485, 0.0065) *
      smoothLocal(0.074, 0.096, z);
    y += 0.0048 * noseAllW;
    x *= 1 - 0.18 * noseSlimW;
    z -= 0.0018 * midBridgeCurveW;
    y += 0.0022 * noseTipProjectW;
    z += 0.0020 * noseTipProjectW;
    x += signX * 0.0014 * alarWingW;
    z += 0.0018 * alarWingW;
    z -= 0.0014 * alarCreaseW;
    y += 0.0012 * nostrilUnderW;
    z -= 0.0014 * nostrilUnderW;
    z -= 0.0020 * subnasaleW;

    // 5. Compact youthful lower face: shorter philtrum, sculpted 3D lips, graceful soft V-heart jaw
    const lowerThirdLiftW =
      smoothLocal(-0.042, -0.098, y) *
      smoothLocal(-0.018, 0.056, z);
    const neckBoundaryGuard = 1 - smoothLocal(-0.068, -0.088, y) * smoothLocal(0.028, -0.012, z);
    y += 0.0085 * lowerThirdLiftW * neckBoundaryGuard;

    // Smooth monotonic jaw taper (gentle below buccal cheek, no pinched dent)
    const jawTaperW =
      smoothLocal(-0.048, -0.098, y) *
      smoothLocal(0.014, 0.048, absX) *
      smoothLocal(-0.012, 0.046, z) *
      neckBoundaryGuard;
    x -= signX * 0.0046 * jawTaperW;

    // Sculpted 3D perioral & lip anatomy: philtrum dimple/columns, Cupid's bow, lip crevice, tucked corners, full lower lip
    const perioralRecessW =
      gaussLocal(y, -0.065, 0.021) *
      gaussLocal(absX, 0, 0.038) *
      smoothLocal(0.048, 0.082, z);
    const philtrumDimpleW =
      gaussLocal(absX, 0, 0.0042) *
      gaussLocal(y, -0.055, 0.0055) *
      smoothLocal(0.072, 0.096, z);
    const philtrumColW =
      gaussLocal(absX, 0.0060, 0.0035) *
      gaussLocal(y, -0.0555, 0.0055) *
      smoothLocal(0.072, 0.096, z);
    const upperLipBowW =
      (gaussLocal(absX, 0.0068, 0.0065) + 0.55 * gaussLocal(absX, 0, 0.005) + 0.45 * gaussLocal(absX, 0.014, 0.007)) *
      gaussLocal(y, -0.0615, 0.0055) *
      smoothLocal(0.070, 0.096, z);
    const lipSeamTuckW =
      gaussLocal(absX, 0, 0.021) *
      gaussLocal(y, -0.0668, 0.0034) *
      smoothLocal(0.070, 0.096, z);
    const oralCornerW =
      gaussLocal(absX, 0.0215, 0.0055) *
      gaussLocal(y, -0.0665, 0.0055) *
      smoothLocal(0.062, 0.090, z);
    const lowerLipPoutW =
      gaussLocal(absX, 0, 0.0185) *
      gaussLocal(y, -0.0722, 0.0060) *
      smoothLocal(0.070, 0.096, z);
    const mentolabialDipW =
      gaussLocal(absX, 0, 0.022) *
      gaussLocal(y, -0.082, 0.0068) *
      smoothLocal(0.058, 0.088, z);
    z -= 0.0042 * perioralRecessW;
    z -= 0.0012 * philtrumDimpleW;
    z += 0.0009 * philtrumColW;
    z += 0.0028 * upperLipBowW;
    z -= 0.0020 * lipSeamTuckW;
    z -= 0.0020 * oralCornerW;
    z += 0.0034 * lowerLipPoutW;
    z -= 0.0028 * mentolabialDipW;

    // 6. Delicate, softly rounded feminine chin (compact, smooth R15/R10 heart taper)
    const chinNarrowW =
      smoothLocal(-0.074, -0.104, y) *
      gaussLocal(absX, 0, 0.036) *
      smoothLocal(0.036, 0.084, z) *
      neckBoundaryGuard;
    const chinPogonionW =
      gaussLocal(absX, 0, 0.016) *
      gaussLocal(y, -0.094, 0.011) *
      smoothLocal(0.052, 0.088, z);
    x *= 1 - 0.10 * chinNarrowW;
    z += 0.0024 * chinPogonionW;

    // 7. Eliminate dark under-jaw neck-seam gap: tuck rear collar cleanly into MPFB2 neck ring
    const underJawSeamW =
      smoothLocal(-0.072, -0.092, y) *
      smoothLocal(-0.048, -0.024, z) *
      smoothLocal(0.046, 0.018, z) *
      smoothLocal(0.062, 0.036, absX);
    y -= 0.0032 * underJawSeamW;
    z -= 0.0022 * underJawSeamW;

    // 8. Subtle ear refinement (balanced height & gentle outward presence like R15)
    const earW =
      smoothLocal(0.064, 0.074, absX) *
      gaussLocal(y, -0.016, 0.038) *
      gaussLocal(z, -0.014, 0.030);
    y += 0.0005 * earW;
    x -= signX * 0.0014 * earW;

    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
  }

  // Enforce exact centerline X = 0 for clean symmetry (NO orbital-blurring Laplacian pass!)
  for (let i = 0; i < nv; i++) {
    if (Math.abs(pos[i * 3]) < 0.0012) {
      pos[i * 3] = 0;
    }
  }

  const result = { positions: pos, quads };
  stylizedCageCache.set(pack, result);
  return result;
}

function computeBaseVertexNormals(pos: Float32Array, quads: Uint16Array): Float32Array {
  const nv = pos.length / 3;
  const nrm = new Float32Array(nv * 3);
  const nf = quads.length / 4;
  for (let f = 0; f < nf; f++) {
    const i0 = quads[f * 4], i1 = quads[f * 4 + 1], i2 = quads[f * 4 + 2], i3 = quads[f * 4 + 3];
    const ax = pos[i1 * 3] - pos[i0 * 3], ay = pos[i1 * 3 + 1] - pos[i0 * 3 + 1], az = pos[i1 * 3 + 2] - pos[i0 * 3 + 2];
    const bx = pos[i2 * 3] - pos[i0 * 3], by = pos[i2 * 3 + 1] - pos[i0 * 3 + 1], bz = pos[i2 * 3 + 2] - pos[i0 * 3 + 2];
    const cx = pos[i3 * 3] - pos[i0 * 3], cy = pos[i3 * 3 + 1] - pos[i0 * 3 + 1], cz = pos[i3 * 3 + 2] - pos[i0 * 3 + 2];
    const n1x = ay * bz - az * by, n1y = az * bx - ax * bz, n1z = ax * by - ay * bx;
    const n2x = by * cz - bz * cy, n2y = bz * cx - bx * cz, n2z = bx * cy - by * cx;
    const nx = n1x + n2x, ny = n1y + n2y, nz = n1z + n2z;
    for (const vi of [i0, i1, i2, i3]) {
      nrm[vi * 3] += nx;
      nrm[vi * 3 + 1] += ny;
      nrm[vi * 3 + 2] += nz;
    }
  }
  for (let i = 0; i < nv; i++) {
    const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
    nrm[i * 3] /= l;
    nrm[i * 3 + 1] /= l;
    nrm[i * 3 + 2] /= l;
  }
  return nrm;
}

function classifyVertexRegion(x: number, y: number, z: number): { region: FaceRegionId; lockReason: string } {
  const absX = Math.abs(x);

  // Locked neck-seat / under-skull boundary so direct vertex edits cannot detach the head seat
  if (y < -0.072 && z < 0.014 && absX < 0.068) {
    return { region: 'neck_locked', lockReason: 'Locked: neck seat attachment boundary' };
  }
  if (y < -0.098 && z < 0.032) {
    return { region: 'neck_locked', lockReason: 'Locked: sub-chin neck collar boundary' };
  }

  // Ears (distinct lateral protrusions behind the cheek plane)
  if (absX > 0.065 && y > -0.055 && y < 0.025 && z > -0.044 && z < 0.016) {
    return { region: 'ear', lockReason: '' };
  }

  // Nose bridge, tip, alar wings and columella
  if (z > 0.075 && absX < 0.021 && y > -0.054 && y < -0.011) {
    return { region: 'nose', lockReason: '' };
  }

  // Eyelids (inner sculpted eye aperture loop)
  if (z > 0.063 && absX > 0.014 && absX < 0.046 && y > -0.0155 && y < 0.0025) {
    return { region: 'eye_lid', lockReason: '' };
  }

  // Orbit ring surrounding eyelids
  if (z > 0.056 && absX > 0.009 && absX < 0.056 && y > -0.025 && y < 0.014) {
    return { region: 'orbit', lockReason: '' };
  }

  // Mouth & lips (philtrum edge down to mentolabial crease)
  if (z > 0.071 && absX < 0.032 && y > -0.092 && y < -0.053) {
    return { region: 'mouth', lockReason: '' };
  }

  // Brow ridge
  if (z > 0.052 && absX < 0.058 && y >= 0.010 && y < 0.028) {
    return { region: 'brow', lockReason: '' };
  }

  // Chin eminence
  if (z > 0.030 && absX < 0.038 && y <= -0.090) {
    return { region: 'chin', lockReason: '' };
  }

  // Forehead & temples
  if (y >= 0.028 && z > 0.028) {
    return { region: absX > 0.046 ? 'temple' : 'forehead', lockReason: '' };
  }
  if (y >= -0.005 && z > 0.020 && absX > 0.054) {
    return { region: 'temple', lockReason: '' };
  }

  // Cheek (anterior zygomatic / malar / sub-malar)
  if (z > 0.022 && y > -0.066 && y <= -0.005 && absX >= 0.016) {
    return { region: 'cheek', lockReason: '' };
  }

  // Jaw (mandible flank and angle)
  if (z > -0.012 && y <= -0.048 && y > -0.109 && absX >= 0.022) {
    return { region: 'jaw', lockReason: '' };
  }

  return { region: 'cranium', lockReason: '' };
}

/** Compute (and cache by topology signature) exact cage metadata for generic, planar, or stylized head. */
export function getFaceCageTopologyInfo(
  pack: BlenderHeadPack,
  mode: HeadFamilyMode,
): FaceCageTopologyInfo {
  let basePos: Float32Array;
  let baseQuads: Uint16Array;
  if (mode === 'stylized') {
    const stylized = getStylizedBaseCage(pack);
    basePos = stylized.positions;
    baseQuads = stylized.quads;
  } else if (mode === 'planar') {
    basePos = pack.planarPositions;
    baseQuads = pack.planarQuads;
  } else {
    basePos = pack.genericPositions;
    baseQuads = pack.quads;
  }
  const vertCount = basePos.length / 3;
  const quadCount = baseQuads.length / 4;
  const topologySignature = computeHeadTopologySignature(mode, vertCount, baseQuads);

  const cached = topologyCache.get(topologySignature);
  if (cached) return cached;

  const mirrorPartner = new Int16Array(vertCount);
  const isCenterline = new Uint8Array(vertCount);
  for (let i = 0; i < vertCount; i++) {
    const x = basePos[i * 3];
    const y = basePos[i * 3 + 1];
    const z = basePos[i * 3 + 2];
    if (Math.abs(x) < 0.0015) {
      isCenterline[i] = 1;
      mirrorPartner[i] = i;
      continue;
    }
    let best = i;
    let bestD = Infinity;
    for (let m = 0; m < vertCount; m++) {
      const d = Math.hypot(basePos[m * 3] + x, basePos[m * 3 + 1] - y, basePos[m * 3 + 2] - z);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    mirrorPartner[i] = best;
  }

  const adjacency: number[][] = Array.from({ length: vertCount }, () => []);
  for (let f = 0; f < quadCount; f++) {
    const q0 = baseQuads[f * 4], q1 = baseQuads[f * 4 + 1], q2 = baseQuads[f * 4 + 2], q3 = baseQuads[f * 4 + 3];
    const pairs = [[q0, q1], [q1, q2], [q2, q3], [q3, q0]];
    for (const [a, b] of pairs) {
      if (!adjacency[a].includes(b)) adjacency[a].push(b);
      if (!adjacency[b].includes(a)) adjacency[b].push(a);
    }
  }

  const regionByVertex: FaceRegionId[] = [];
  const verticesByRegion: Record<FaceRegionId, number[]> = {
    nose: [],
    mouth: [],
    eye_lid: [],
    orbit: [],
    brow: [],
    forehead: [],
    temple: [],
    cheek: [],
    jaw: [],
    chin: [],
    ear: [],
    cranium: [],
    neck_locked: [],
  };
  const lockedBoundary = new Uint8Array(vertCount);
  const lockReasons: string[] = [];
  const editableVertices: number[] = [];

  for (let i = 0; i < vertCount; i++) {
    const { region, lockReason } = classifyVertexRegion(
      basePos[i * 3],
      basePos[i * 3 + 1],
      basePos[i * 3 + 2],
    );
    regionByVertex.push(region);
    verticesByRegion[region].push(i);
    lockReasons.push(lockReason);
    if (region === 'neck_locked') {
      lockedBoundary[i] = 1;
    } else {
      editableVertices.push(i);
    }
  }

  const info: FaceCageTopologyInfo = {
    mode,
    topologySignature,
    vertCount,
    quadCount,
    mirrorPartner,
    isCenterline,
    adjacency,
    regionByVertex,
    verticesByRegion,
    lockedBoundary,
    lockReasons,
    editableVertices,
    restNormals: computeBaseVertexNormals(basePos, baseQuads),
    restPositions: new Float32Array(basePos),
    baseQuads: new Uint16Array(baseQuads),
  };
  topologyCache.set(topologySignature, info);
  return info;
}

export interface VertexEditsValidation {
  valid: boolean;
  compatible: boolean;
  warnings: string[];
  errors: string[];
  acceptedDeltas: FaceVertexDelta[];
}

export function validateFaceVertexEdits(
  edits: TopologyVertexEdits | undefined,
  info: FaceCageTopologyInfo,
): VertexEditsValidation {
  if (!edits) {
    return { valid: true, compatible: true, warnings: [], errors: [], acceptedDeltas: [] };
  }
  const warnings: string[] = [];
  const errors: string[] = [];
  if (edits.topologySignature !== info.topologySignature) {
    return {
      valid: false,
      compatible: false,
      warnings: [
        `Saved vertex edits (${edits.topologySignature}) do not match active ${info.mode} cage (${info.topologySignature}). Kept recoverable; reset or switch head mode.`,
      ],
      errors: ['TOPOLOGY_MISMATCH'],
      acceptedDeltas: [],
    };
  }
  const seen = new Set<number>();
  const acceptedDeltas: FaceVertexDelta[] = [];
  for (const d of edits.deltas) {
    if (!Number.isInteger(d.vertexId) || d.vertexId < 0 || d.vertexId >= info.vertCount) {
      errors.push(`Vertex ID ${d.vertexId} out of bounds (0..${info.vertCount - 1}).`);
      continue;
    }
    if (seen.has(d.vertexId)) {
      warnings.push(`Duplicate delta for vertex ${d.vertexId} ignored.`);
      continue;
    }
    seen.add(d.vertexId);
    if (![d.dx, d.dy, d.dz].every(Number.isFinite)) {
      errors.push(`Non-finite delta on vertex ${d.vertexId}.`);
      continue;
    }
    if (info.lockedBoundary[d.vertexId]) {
      warnings.push(`Vertex ${d.vertexId} is locked (${info.lockReasons[d.vertexId]}); delta ignored.`);
      continue;
    }
    const clampD = (v: number) => Math.max(-MAX_VERTEX_DELTA_METERS, Math.min(MAX_VERTEX_DELTA_METERS, v));
    const dx = clampD(d.dx), dy = clampD(d.dy), dz = clampD(d.dz);
    if (dx !== d.dx || dy !== d.dy || dz !== d.dz) {
      warnings.push(`Vertex ${d.vertexId} delta clamped to ±${MAX_VERTEX_DELTA_METERS * 1000} mm.`);
    }
    if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6 || Math.abs(dz) > 1e-6) {
      acceptedDeltas.push({ vertexId: d.vertexId, dx, dy, dz });
    }
  }
  return {
    valid: errors.length === 0,
    compatible: true,
    warnings,
    errors,
    acceptedDeltas,
  };
}

export interface MeshSafetyReport {
  safe: boolean;
  finite: boolean;
  invertedQuadIds: number[];
  degenerateQuadIds: number[];
  maxDisplacementMm: number;
}

/** Check deformed base cage for NaNs, collapsed/degenerate quads, or inverted normals. */
export function checkMeshSafety(
  restPos: Float32Array,
  deformedPos: Float32Array,
  quads: Uint16Array,
): MeshSafetyReport {
  const nv = deformedPos.length / 3;
  let finite = true;
  let maxDisp = 0;
  for (let i = 0; i < nv; i++) {
    const x = deformedPos[i * 3], y = deformedPos[i * 3 + 1], z = deformedPos[i * 3 + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      finite = false;
      continue;
    }
    const d = Math.hypot(x - restPos[i * 3], y - restPos[i * 3 + 1], z - restPos[i * 3 + 2]);
    if (d > maxDisp) maxDisp = d;
  }

  const invertedQuadIds: number[] = [];
  const degenerateQuadIds: number[] = [];
  const nf = quads.length / 4;
  for (let f = 0; f < nf; f++) {
    const i0 = quads[f * 4], i1 = quads[f * 4 + 1], i2 = quads[f * 4 + 2], i3 = quads[f * 4 + 3];
    const quadNormal = (arr: Float32Array) => {
      const ax = arr[i1 * 3] - arr[i0 * 3], ay = arr[i1 * 3 + 1] - arr[i0 * 3 + 1], az = arr[i1 * 3 + 2] - arr[i0 * 3 + 2];
      const bx = arr[i2 * 3] - arr[i0 * 3], by = arr[i2 * 3 + 1] - arr[i0 * 3 + 1], bz = arr[i2 * 3 + 2] - arr[i0 * 3 + 2];
      const cx = arr[i3 * 3] - arr[i0 * 3], cy = arr[i3 * 3 + 1] - arr[i0 * 3 + 1], cz = arr[i3 * 3 + 2] - arr[i0 * 3 + 2];
      const nx = (ay * bz - az * by) + (by * cz - bz * cy);
      const ny = (az * bx - ax * bz) + (bz * cx - bx * cz);
      const nz = (ax * by - ay * bx) + (bx * cy - by * cx);
      const len = Math.hypot(nx, ny, nz);
      return { nx, ny, nz, len };
    };
    const rn = quadNormal(restPos);
    const dn = quadNormal(deformedPos);
    if (rn.len < 1e-9) continue;
    if (dn.len < rn.len * 0.04) {
      degenerateQuadIds.push(f);
      continue;
    }
    const dot = (rn.nx * dn.nx + rn.ny * dn.ny + rn.nz * dn.nz) / (rn.len * dn.len);
    if (dot < -0.15) {
      invertedQuadIds.push(f);
    }
  }

  return {
    safe: finite && invertedQuadIds.length === 0 && degenerateQuadIds.length === 0,
    finite,
    invertedQuadIds,
    degenerateQuadIds,
    maxDisplacementMm: maxDisp * 1000,
  };
}

/**
 * Apply a head-local XYZ delta to one or more base vertices with optional
 * Gaussian soft selection radius (meters) and mirrored partner linking.
 */
export function applySoftVertexDelta(
  existing: ReadonlyArray<FaceVertexDelta>,
  selectedVertexIds: ReadonlyArray<number>,
  delta: { dx: number; dy: number; dz: number },
  options: {
    info: FaceCageTopologyInfo;
    currentPositions: Float32Array;
    symmetry: boolean;
    softRadiusMeters: number;
  },
): FaceVertexDelta[] {
  const { info, currentPositions, symmetry, softRadiusMeters } = options;
  const map = new Map<number, FaceVertexDelta>();
  for (const d of existing) {
    map.set(d.vertexId, { ...d });
  }

  // Compute influence weight per vertex (1.0 on selected, smooth Gaussian falloff within softRadiusMeters)
  const weights = new Map<number, number>();
  for (const id of selectedVertexIds) {
    if (id < 0 || id >= info.vertCount || info.lockedBoundary[id]) continue;
    weights.set(id, 1.0);
  }
  if (weights.size === 0) return Array.from(map.values());

  if (softRadiusMeters > 1e-4) {
    const r2 = softRadiusMeters * softRadiusMeters;
    const seeds = Array.from(weights.keys());
    for (let i = 0; i < info.vertCount; i++) {
      if (info.lockedBoundary[i] || weights.has(i)) continue;
      let minDist2 = Infinity;
      const ix = currentPositions[i * 3];
      const iy = currentPositions[i * 3 + 1];
      const iz = currentPositions[i * 3 + 2];
      for (const s of seeds) {
        const dx = ix - currentPositions[s * 3];
        const dy = iy - currentPositions[s * 3 + 1];
        const dz = iz - currentPositions[s * 3 + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < minDist2) minDist2 = d2;
      }
      if (minDist2 < r2) {
        const t = 1 - Math.sqrt(minDist2) / softRadiusMeters;
        const w = t * t * (3 - 2 * t); // smoothstep falloff
        if (w > 0.01) weights.set(i, w);
      }
    }
  }

  const addDelta = (vertexId: number, dx: number, dy: number, dz: number) => {
    if (info.lockedBoundary[vertexId]) return;
    const prev = map.get(vertexId) ?? { vertexId, dx: 0, dy: 0, dz: 0 };
    const clampD = (v: number) => Math.max(-MAX_VERTEX_DELTA_METERS, Math.min(MAX_VERTEX_DELTA_METERS, v));
    const next: FaceVertexDelta = {
      vertexId,
      dx: clampD(prev.dx + dx),
      dy: clampD(prev.dy + dy),
      dz: clampD(prev.dz + dz),
    };
    if (Math.hypot(next.dx, next.dy, next.dz) < 1e-6) {
      map.delete(vertexId);
    } else {
      map.set(vertexId, next);
    }
  };

  // Track mirror partners already applied so selecting both L+R doesn't double-apply!
  const applied = new Set<number>();
  for (const [id, w] of weights.entries()) {
    if (applied.has(id)) continue;
    const isCenter = info.isCenterline[id] === 1;
    const dx = symmetry && isCenter ? 0 : delta.dx * w;
    const dy = delta.dy * w;
    const dz = delta.dz * w;
    addDelta(id, dx, dy, dz);
    applied.add(id);

    if (symmetry && !isCenter) {
      const partner = info.mirrorPartner[id];
      if (partner !== id && !applied.has(partner)) {
        addDelta(partner, -dx, dy, dz);
        applied.add(partner);
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => a.vertexId - b.vertexId);
}

/** Set an absolute delta for a single vertex (used by numeric XYZ inputs). */
export function setSingleVertexDelta(
  existing: ReadonlyArray<FaceVertexDelta>,
  vertexId: number,
  target: { dx: number; dy: number; dz: number },
  info: FaceCageTopologyInfo,
  symmetry: boolean,
): FaceVertexDelta[] {
  if (vertexId < 0 || vertexId >= info.vertCount || info.lockedBoundary[vertexId]) {
    return Array.from(existing);
  }
  const map = new Map<number, FaceVertexDelta>();
  for (const d of existing) map.set(d.vertexId, { ...d });
  const clampD = (v: number) => Math.max(-MAX_VERTEX_DELTA_METERS, Math.min(MAX_VERTEX_DELTA_METERS, v));
  const isCenter = info.isCenterline[vertexId] === 1;
  const dx = symmetry && isCenter ? 0 : clampD(target.dx);
  const dy = clampD(target.dy);
  const dz = clampD(target.dz);

  const assign = (id: number, vx: number, vy: number, vz: number) => {
    if (info.lockedBoundary[id]) return;
    if (Math.hypot(vx, vy, vz) < 1e-6) map.delete(id);
    else map.set(id, { vertexId: id, dx: vx, dy: vy, dz: vz });
  };
  assign(vertexId, dx, dy, dz);
  if (symmetry && !isCenter) {
    const partner = info.mirrorPartner[vertexId];
    if (partner !== vertexId) assign(partner, -dx, dy, dz);
  }
  return Array.from(map.values()).sort((a, b) => a.vertexId - b.vertexId);
}

export interface FaceProportionMetrics {
  faceWidth: number;
  faceHeight: number;
  headDepth: number;
  jawWidth: number;
  innerEyeGapToFaceWidth: number;
  eyeHeightToEyeWidth: number;
  noseProjectionToHeadDepth: number;
  noseLengthToFaceHeight: number;
  lipWidthToJawWidth: number;
  mouthToChinToFaceHeight: number;
  faceHeightToWidth: number;
  jawWidthToCheekWidth: number;
}

/** Measure normalized facial proportions directly from the evaluated base/subdivided cage and landmarks. */
export function measureFaceProportions(
  cagePositions: Float32Array,
  pins: Record<HeadLandmarkName, EvaluatedHeadLandmark>,
): FaceProportionMetrics {
  const nv = cagePositions.length / 3;
  let minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let cheekMaxX = 0, jawMaxX = 0;
  for (let i = 0; i < nv; i++) {
    const x = cagePositions[i * 3], y = cagePositions[i * 3 + 1], z = cagePositions[i * 3 + 2];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    if (z > 0.015 && y > -0.048 && y < -0.004) cheekMaxX = Math.max(cheekMaxX, Math.abs(x));
    if (z > 0.005 && y > -0.095 && y < -0.056) jawMaxX = Math.max(jawMaxX, Math.abs(x));
  }
  const faceWidth = Math.max(0.05, cheekMaxX * 2);
  const jawWidth = Math.max(0.03, jawMaxX * 2);
  const faceHeight = Math.max(0.10, maxY - minY);
  const headDepth = Math.max(0.10, maxZ - minZ);

  const innerEyeGap = Math.abs(pins.eye_r_inner.surfacePoint.x - pins.eye_l_inner.surfacePoint.x);
  const eyeWR = Math.hypot(
    pins.eye_r_outer.surfacePoint.x - pins.eye_r_inner.surfacePoint.x,
    pins.eye_r_outer.surfacePoint.y - pins.eye_r_inner.surfacePoint.y,
  );
  const eyeHR = Math.abs(pins.eye_r_upper.surfacePoint.y - pins.eye_r_lower.surfacePoint.y);
  const noseProj = Math.max(0, pins.nose_tip.surfacePoint.z - pins.nose_base.surfacePoint.z);
  const noseLen = Math.max(0, pins.nose_bridge.surfacePoint.y - pins.nose_base.surfacePoint.y);
  const lipW = Math.abs(pins.mouth_corner_r.surfacePoint.x - pins.mouth_corner_l.surfacePoint.x);
  const mouthToChin = Math.max(0, pins.mouth_center.surfacePoint.y - minY);

  const r = (v: number) => Number(v.toFixed(4));
  return {
    faceWidth: r(faceWidth),
    faceHeight: r(faceHeight),
    headDepth: r(headDepth),
    jawWidth: r(jawWidth),
    innerEyeGapToFaceWidth: r(innerEyeGap / faceWidth),
    eyeHeightToEyeWidth: r(eyeHR / Math.max(0.005, eyeWR)),
    noseProjectionToHeadDepth: r(noseProj / headDepth),
    noseLengthToFaceHeight: r(noseLen / faceHeight),
    lipWidthToJawWidth: r(lipW / jawWidth),
    mouthToChinToFaceHeight: r(mouthToChin / faceHeight),
    faceHeightToWidth: r(faceHeight / faceWidth),
    jawWidthToCheekWidth: r(jawWidth / faceWidth),
  };
}
