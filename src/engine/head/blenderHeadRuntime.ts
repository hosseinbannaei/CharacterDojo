import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  computeHeadTopologySignature,
  createBaseCorrespondence,
  HEAD_LANDMARK_MAP_VERSION,
  propagateCorrespondenceSubdiv,
  type HeadSurfaceMap,
} from './headLandmarks';

export interface BlenderHeadPack {
  license: string;
  source: string;
  vertCount: number;
  quadCount: number;
  exactTopoMatch: boolean;
  genericPositions: Float32Array;
  planarPositions: Float32Array;
  quads: Uint16Array;
  planarQuads: Uint16Array;
  rawHeight: number;
  rawWidth: number;
  rawDepth: number;
}

export interface BlenderHeadParams {
  mode: 'generic' | 'planar';
  subdivLevel: 0 | 1 | 2;
  faceting: number;
  feminine: number;     // 0 = neutral/masc, 1 = refined adult female
  jawWidth: number;     // 0.75..1.25
  chinWidth: number;    // 0.70..1.30
  chinLength: number;   // 0.85..1.20
  cheekbone: number;    // 0.75..1.30
  noseScale: number;    // 0.70..1.35
  browRidge: number;    // -0.5..1.0
  lipFullness: number;  // 0.6..1.5
  craniumWidth: number; // 0.85..1.20
  craniumDepth: number; // 0.85..1.20
  vLine?: number;       // 0..1 comic/stylized diamond-heart V-line jawline & delicate chin
  faceSmooth?: number;  // 0..1 smooths deep eye sockets & heavy brow overhang for clean stylized planes
}

export function createDefaultBlenderHeadParams(): BlenderHeadParams {
  return {
    mode: 'generic',
    subdivLevel: 1,
    faceting: 0.0,
    feminine: 0.80,
    jawWidth: 0.96,
    chinWidth: 0.86,
    chinLength: 0.95,
    cheekbone: 0.99,
    noseScale: 0.86,
    browRidge: -0.34,
    lipFullness: 1.04,
    craniumWidth: 1.03,
    craniumDepth: 0.99,
    vLine: 0.72,
    faceSmooth: 0.85,
  };
}

let cachedPack: BlenderHeadPack | null = null;
let cachedHairScene: THREE.Group | null = null;

export function getCachedBlenderHeadPack(): BlenderHeadPack | null {
  return cachedPack;
}

export function getCachedShibuHairTemplate(): THREE.Group | null {
  return cachedHairScene;
}

export async function loadBlenderHeadPack(url = '/anatomy/blender_heads.json'): Promise<BlenderHeadPack | null> {
  if (cachedPack) return cachedPack;
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const j = await resp.json();
    cachedPack = {
      license: j.license,
      source: j.source,
      vertCount: j.vertCount,
      quadCount: j.quadCount,
      exactTopoMatch: Boolean(j.exactTopoMatch),
      genericPositions: new Float32Array(j.genericPositions),
      planarPositions: new Float32Array(j.planarPositions),
      quads: new Uint16Array(j.quads),
      planarQuads: new Uint16Array(j.planarQuads?.length ? j.planarQuads : j.quads),
      rawHeight: j.rawHeight,
      rawWidth: j.rawWidth,
      rawDepth: j.rawDepth,
    };
    return cachedPack;
  } catch {
    return null;
  }
}

export async function loadShibuHairTemplate(url = '/anatomy/darkness_shibu_hair.glb'): Promise<THREE.Group | null> {
  if (cachedHairScene) return cachedHairScene;
  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    cachedHairScene = gltf.scene;
    return cachedHairScene;
  } catch {
    return null;
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smooth(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Pure-quad Catmull-Clark 1-step subdivision on a tiny 318-vert / 316-quad head mesh (<0.5ms!).
 */
function subdivideQuadMesh(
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
 * Apply clean region-weighted semi-realistic sculpting sliders directly onto
 * Blender's 318-vert CC0 head (coordinates centered around origin, Y-up, +Z forward).
 */
function deformBlenderHead(basePos: Float32Array, p: BlenderHeadParams): Float32Array {
  const out = new Float32Array(basePos.length);
  const numV = basePos.length / 3;
  const fem = clamp(p.feminine, 0, 1);
  const vLine = clamp(p.vLine ?? 0, 0, 1);
  const faceSmooth = clamp(p.faceSmooth ?? 0, 0, 1);

  for (let i = 0; i < numV; i++) {
    let x = basePos[i * 3];
    let y = basePos[i * 3 + 1];
    let z = basePos[i * 3 + 2];
    const absX = Math.abs(x);

    // True measured Blender CC0 head coordinates: X=[-0.086,0.086], Y=[-0.117,0.117], Z=[-0.112,0.112]
    // Brow ridge ~ y=+0.014, eye sockets ~ y=-0.004 z=0.068..0.075, nose tip ~ y=-0.038 z=0.112,
    // lip mound ~ y=-0.070 z=0.097, jaw corner ~ |x|=0.047..0.063 y=-0.090..-0.050, chin ~ y=-0.108
    const frontW = smooth(-0.01, 0.058, z);
    const lowerW = smooth(0.01, -0.095, y);
    const jawW = Math.exp(-Math.pow((y + 0.068) / 0.038, 2)) * smooth(0.022, 0.055, absX) * smooth(-0.02, 0.045, z);
    const chinW = Math.exp(-Math.pow((y + 0.106) / 0.028, 2)) * Math.exp(-Math.pow(absX / 0.040, 2)) * frontW;
    const chinTipW = Math.exp(-Math.pow((y + 0.109) / 0.018, 2)) * Math.exp(-Math.pow(absX / 0.020, 2)) * frontW;
    const cheekW = Math.exp(-Math.pow((y + 0.024) / 0.030, 2)) * Math.exp(-Math.pow((absX - 0.044) / 0.028, 2)) * frontW;
    const socketW = Math.exp(-Math.pow((y + 0.004) / 0.016, 2)) * Math.exp(-Math.pow((absX - 0.032) / 0.020, 2)) * smooth(0.038, 0.070, z);
    const browW = Math.exp(-Math.pow((y - 0.014) / 0.016, 2)) * Math.exp(-Math.pow(absX / 0.056, 2)) * frontW;
    const noseBridgeW = Math.exp(-Math.pow((y + 0.016) / 0.014, 2)) * Math.exp(-Math.pow(absX / 0.018, 2)) * smooth(0.070, 0.100, z);
    const noseTipW = Math.exp(-Math.pow((y + 0.038) / 0.017, 2)) * Math.exp(-Math.pow(absX / 0.023, 2)) * smooth(0.072, 0.106, z);
    const lipW = Math.exp(-Math.pow((y + 0.070) / 0.018, 2)) * Math.exp(-Math.pow(absX / 0.031, 2)) * smooth(0.055, 0.095, z);
    const templeW = Math.exp(-Math.pow((y - 0.032) / 0.034, 2)) * smooth(0.035, 0.072, absX) * frontW;
    const craniumW = smooth(-0.02, 0.06, y);

    // Cranium width & depth
    x *= 1.0 + (p.craniumWidth - 1.0) * (0.35 + 0.65 * craniumW);
    z *= 1.0 + (p.craniumDepth - 1.0) * (0.35 + 0.65 * craniumW);

    // Feminine refinement (smooth continuous curve — NO gaunt cheekbone pinching!)
    if (fem > 0.001) {
      const femTaper = smooth(0.015, -0.105, y) * smooth(-0.025, 0.055, z);
      x *= 1.0 - 0.06 * fem * femTaper;
      y += 0.004 * fem * lowerW * frontW;
      z -= 0.004 * fem * browW;
      z -= 0.0025 * fem * noseTipW;
      z += 0.0025 * fem * templeW;
    }

    // Stylized comic/anime V-line silhouette: monotonic smooth taper + sub-malar cheek fill
    // (avoids the sharp concave hollow between cheekbone & jaw!)
    if (vLine > 0.001) {
      const vTaper = smooth(0.022, -0.112, y);
      const sideFactor = smooth(0.008, 0.048, absX);
      const faceSideMask = smooth(-0.028, 0.052, z);
      // Smooth continuous narrowing from cheek down to chin tip
      x *= 1.0 - (0.045 + 0.145 * vTaper) * vLine * vTaper * faceSideMask * (0.55 + 0.45 * sideFactor);
      // Fill the mid-cheek / sub-malar plane gently so the contour curves outward softly like comic art
      const subMalarW = Math.exp(-Math.pow((y + 0.044) / 0.030, 2)) * Math.exp(-Math.pow((absX - 0.046) / 0.026, 2)) * smooth(0.005, 0.065, z);
      x += Math.sign(x) * 0.0055 * vLine * subMalarW;
      z += 0.0075 * vLine * subMalarW;
      // Gently round & lift chin tip
      y += 0.006 * vLine * chinW;
      z += 0.0045 * vLine * chinTipW;
      y += 0.003 * vLine * smooth(-0.02, -0.10, y) * frontW;
    }

    // Smooth stylized face plane (fills deep boxy eye sockets & softens heavy brow overhang)
    if (faceSmooth > 0.001) {
      z += 0.013 * faceSmooth * socketW;
      z -= 0.007 * faceSmooth * browW;
      z -= 0.003 * faceSmooth * noseBridgeW;
      x *= 1.0 - 0.16 * faceSmooth * noseTipW;
      z -= 0.004 * faceSmooth * noseTipW;
      y += 0.0018 * faceSmooth * noseTipW;
      // Cushion the outer zygomatic crease so cheeks stay luminous and smooth
      const creaseW = Math.exp(-Math.pow((y + 0.040) / 0.026, 2)) * Math.exp(-Math.pow((absX - 0.042) / 0.024, 2)) * smooth(0.01, 0.068, z);
      z += 0.0055 * faceSmooth * creaseW;
    }

    // Individual landmark sliders
    x *= 1.0 + (p.jawWidth - 1.0) * jawW;
    x *= 1.0 + (p.chinWidth - 1.0) * chinW;
    y -= (p.chinLength - 1.0) * 0.045 * lowerW;
    x += Math.sign(x) * (p.cheekbone - 1.0) * 0.022 * cheekW;
    z += (p.cheekbone - 1.0) * 0.014 * cheekW;
    z += (p.noseScale - 1.0) * 0.024 * noseTipW;
    x *= 1.0 + (p.noseScale - 1.0) * 0.28 * noseTipW;
    z += (p.noseScale - 1.0) * 0.008 * noseBridgeW;
    z += p.browRidge * 0.010 * browW;
    z += (p.lipFullness - 1.0) * 0.011 * lipW;

    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
  return out;
}

export interface BuiltBlenderHead {
  geometry: THREE.BufferGeometry;
  bounds: { min: THREE.Vector3; max: THREE.Vector3 };
  triCount: number;
  neckSeatY: number;
  surfaceMap: HeadSurfaceMap;
}

export function buildBlenderHeadGeometry(
  pack: BlenderHeadPack,
  params: BlenderHeadParams,
): BuiltBlenderHead {
  const basePos = params.mode === 'planar' ? pack.planarPositions : pack.genericPositions;
  const baseQuads = params.mode === 'planar' ? pack.planarQuads : pack.quads;
  const baseVertCount = basePos.length / 3;
  const baseQuadCount = baseQuads.length / 4;
  const topologySignature = computeHeadTopologySignature(params.mode, baseVertCount, baseQuads);

  let curPos = deformBlenderHead(basePos, params);
  let curQuads = baseQuads;
  let corr = createBaseCorrespondence(baseQuadCount);

  // Selective cheek/socket Laplacian smoothing (irons out Blender's harsh zygomatic hollow while
  // keeping ears, nose tip, lips, jawline, and chin crisp!)
  const faceSmooth = clamp(params.faceSmooth ?? 0, 0, 1);
  if (params.mode === 'generic' && faceSmooth > 0.05) {
    const nv = curPos.length / 3;
    const adj: number[][] = Array.from({ length: nv }, () => []);
    for (let f = 0; f < curQuads.length; f += 4) {
      const q0 = curQuads[f], q1 = curQuads[f + 1], q2 = curQuads[f + 2], q3 = curQuads[f + 3];
      const pairs = [[q0, q1], [q1, q2], [q2, q3], [q3, q0]];
      for (const [a, b] of pairs) {
        if (!adj[a].includes(b)) adj[a].push(b);
        if (!adj[b].includes(a)) adj[b].push(a);
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      const next = new Float32Array(curPos);
      for (let i = 0; i < nv; i++) {
        const x = curPos[i * 3], y = curPos[i * 3 + 1], z = curPos[i * 3 + 2];
        const absX = Math.abs(x);
        // Target ONLY the cheek hollows / zygomatic shelf / side-eye transition (not nose tip, lips, or ears!)
        const wCheek =
          Math.exp(-Math.pow((y + 0.036) / 0.036, 2)) *
          Math.exp(-Math.pow((absX - 0.044) / 0.025, 2)) *
          smooth(0.002, 0.060, z);
        const w = clamp(wCheek * faceSmooth * 0.72, 0, 0.72);
        const nbrs = adj[i];
        if (w < 0.02 || nbrs.length === 0) continue;
        let ax = 0, ay = 0, az = 0;
        for (const nb of nbrs) {
          ax += curPos[nb * 3];
          ay += curPos[nb * 3 + 1];
          az += curPos[nb * 3 + 2];
        }
        ax /= nbrs.length; ay /= nbrs.length; az /= nbrs.length;
        next[i * 3] = x + (ax - x) * w;
        next[i * 3 + 1] = y + (ay - y) * w;
        next[i * 3 + 2] = z + (az - z) * w;
      }
      curPos = next;
    }
  }

  const subdivs = (params.mode === 'planar' ? Math.min(1, params.subdivLevel) : params.subdivLevel) as 0 | 1 | 2;
  for (let s = 0; s < subdivs; s++) {
    const next = subdivideQuadMesh(curPos, curQuads);
    curPos = next.pos;
    curQuads = next.quads;
    corr = propagateCorrespondenceSubdiv(corr.parentQuadIds, corr.cornerUVs);
  }

  const numV = curPos.length / 3;
  const numQ = curQuads.length / 4;
  const uv = new Float32Array(numV * 2);
  for (let i = 0; i < numV; i++) {
    const x = curPos[i * 3], y = curPos[i * 3 + 1], z = curPos[i * 3 + 2];
    uv[i * 2] = clamp(Math.atan2(x, Math.max(0.02, z)) / (Math.PI * 0.85) + 0.5, 0, 1);
    uv[i * 2 + 1] = clamp((y + 0.12) / 0.24, 0, 1);
  }

  const indices = new Uint32Array(numQ * 6);
  for (let q = 0; q < numQ; q++) {
    const a = curQuads[q * 4], b = curQuads[q * 4 + 1], c = curQuads[q * 4 + 2], d = curQuads[q * 4 + 3];
    indices[q * 6] = a; indices[q * 6 + 1] = b; indices[q * 6 + 2] = c;
    indices[q * 6 + 3] = a; indices[q * 6 + 4] = c; indices[q * 6 + 5] = d;
  }

  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(curPos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();

  // Optional planar faceting blend (great on Head - Planar & low-poly!)
  const facetMix = params.mode === 'planar' ? Math.max(params.faceting, 0.55) : params.faceting;
  if (facetMix > 0.04) {
    const smoothN = geo.getAttribute('normal') as THREE.BufferAttribute;
    const triCount = numQ * 2;
    const fPos = new Float32Array(triCount * 9);
    const fNorm = new Float32Array(triCount * 9);
    const fUv = new Float32Array(triCount * 6);
    const aV = new THREE.Vector3(), bV = new THREE.Vector3(), cV = new THREE.Vector3();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();
    for (let t = 0; t < triCount; t++) {
      const i0 = indices[t * 3], i1 = indices[t * 3 + 1], i2 = indices[t * 3 + 2];
      aV.fromBufferAttribute(geo.attributes.position, i0);
      bV.fromBufferAttribute(geo.attributes.position, i1);
      cV.fromBufferAttribute(geo.attributes.position, i2);
      e1.subVectors(bV, aV); e2.subVectors(cV, aV);
      fn.crossVectors(e1, e2).normalize();
      const vs = [i0, i1, i2];
      for (let k = 0; k < 3; k++) {
        const vi = vs[k];
        fPos[t * 9 + k * 3] = curPos[vi * 3];
        fPos[t * 9 + k * 3 + 1] = curPos[vi * 3 + 1];
        fPos[t * 9 + k * 3 + 2] = curPos[vi * 3 + 2];
        const nx = THREE.MathUtils.lerp(smoothN.getX(vi), fn.x, facetMix);
        const ny = THREE.MathUtils.lerp(smoothN.getY(vi), fn.y, facetMix);
        const nz = THREE.MathUtils.lerp(smoothN.getZ(vi), fn.z, facetMix);
        const nl = Math.hypot(nx, ny, nz) || 1;
        fNorm[t * 9 + k * 3] = nx / nl;
        fNorm[t * 9 + k * 3 + 1] = ny / nl;
        fNorm[t * 9 + k * 3 + 2] = nz / nl;
        fUv[t * 6 + k * 2] = uv[vi * 2];
        fUv[t * 6 + k * 2 + 1] = uv[vi * 2 + 1];
      }
    }
    const nonIdx = new THREE.BufferGeometry();
    nonIdx.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    nonIdx.setAttribute('normal', new THREE.BufferAttribute(fNorm, 3));
    nonIdx.setAttribute('uv', new THREE.BufferAttribute(fUv, 2));
    geo.dispose();
    geo = nonIdx;
  }

  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const surfaceMap: HeadSurfaceMap = {
    version: HEAD_LANDMARK_MAP_VERSION,
    mode: params.mode,
    topologySignature,
    baseVertCount,
    baseQuadCount,
    subdivLevel: subdivs,
    quadCount: numQ,
    parentQuadIds: corr.parentQuadIds,
    cornerUVs: corr.cornerUVs,
    triIndices: indices,
    nonIndexed: facetMix > 0.04,
  };
  geo.userData.headSurfaceMap = surfaceMap;

  return {
    geometry: geo,
    bounds: {
      min: geo.boundingBox!.min.clone(),
      max: geo.boundingBox!.max.clone(),
    },
    triCount: numQ * 2,
    neckSeatY: geo.boundingBox!.min.y + (geo.boundingBox!.max.y - geo.boundingBox!.min.y) * 0.14,
    surfaceMap,
  };
}
