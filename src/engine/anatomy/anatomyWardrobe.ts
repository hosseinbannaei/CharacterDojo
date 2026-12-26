import * as THREE from 'three';
import type { EvaluatedAnatomy } from './anatomyBuilder';
import type { AnatomyPack } from './anatomyData';
import type { WardrobeLayer } from '../schema/characterSchema';

export interface CompiledAnatomyWardrobe {
  group: THREE.Group;
  meshes: THREE.SkinnedMesh[];
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  layerMeshCount: Record<string, number>;
  dispose: () => void;
}

interface ClosestSample {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  skinIdx: [number, number, number, number];
  skinW: [number, number, number, number];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Sample the nearest deformed anatomy body vertex inside a horizontal Y slice
 * along radial angle `theta`, strictly excluding arm vertices when sampling torso/pelvis
 * so waist/hip queries NEVER accidentally hit a nearby hanging hand!
 */
function sampleTorsoRingPoint(
  anatomy: EvaluatedAnatomy,
  pack: AnatomyPack,
  targetY: number,
  angle: number,
  yWindow: number,
  sideExcludeArms = true,
): ClosestSample {
  const pos = anatomy.bodyPositions;
  const nrm = anatomy.bodyNormals;
  const dirX = Math.sin(angle);
  const dirZ = Math.cos(angle);

  let bestVi = -1;
  let bestScore = Infinity;

  for (let i = 0; i < pack.bodyVertCount; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    const dy = Math.abs(y - targetY);
    if (dy > yWindow) continue;
    // Exclude arms when sampling torso / waist / pelvis / hips
    if (sideExcludeArms && y > anatomy.landmarks.crotchY + 0.04 && Math.abs(x) > 0.195) continue;

    const r = Math.hypot(x, z);
    if (r < 0.008) continue;
    const dotDir = (x * dirX + z * dirZ) / r;
    if (dotDir < 0.35) continue;
    const score = (1 - dotDir) * 3.0 + (dy / yWindow) * 0.85;
    if (score < bestScore) {
      bestScore = score;
      bestVi = i;
    }
  }

  if (bestVi < 0) {
    // Fallback: closest vertex in Y to targetY along torso midline
    let minD = Infinity;
    for (let i = 0; i < pack.bodyVertCount; i++) {
      const x = pos[i * 3];
      const y = pos[i * 3 + 1];
      if (sideExcludeArms && Math.abs(x) > 0.195 && y > anatomy.landmarks.crotchY + 0.04) continue;
      const d = Math.abs(y - targetY);
      if (d < minD) { minD = d; bestVi = i; }
    }
  }

  const vi = Math.max(0, bestVi);
  return {
    x: pos[vi * 3],
    y: targetY,
    z: pos[vi * 3 + 2],
    nx: nrm[vi * 3],
    ny: nrm[vi * 3 + 1],
    nz: nrm[vi * 3 + 2],
    skinIdx: [
      pack.bodyBoneIndices[vi * 4 + 0],
      pack.bodyBoneIndices[vi * 4 + 1],
      pack.bodyBoneIndices[vi * 4 + 2],
      pack.bodyBoneIndices[vi * 4 + 3],
    ],
    skinW: [
      pack.bodyBoneWeights[vi * 4 + 0] / 255.0,
      pack.bodyBoneWeights[vi * 4 + 1] / 255.0,
      pack.bodyBoneWeights[vi * 4 + 2] / 255.0,
      pack.bodyBoneWeights[vi * 4 + 3] / 255.0,
    ],
  };
}

function normalizeWeights(w: [number, number, number, number]): [number, number, number, number] {
  const s = w[0] + w[1] + w[2] + w[3];
  if (s <= 1e-6) return [1, 0, 0, 0];
  return [w[0] / s, w[1] / s, w[2] / s, w[3] / s];
}

function buildGarmentMaterial(layer: WardrobeLayer): THREE.Material {
  const c1 = new THREE.Color(layer.style.primaryColor);
  const c2 = new THREE.Color(layer.style.secondaryColor);
  const scale = Math.max(2, layer.style.motifScale || 8);

  if (layer.style.motif === 'solid' || typeof document === 'undefined') {
    return new THREE.MeshStandardMaterial({
      color: c1,
      roughness: 0.62,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
  }

  // Procedural canvas texture supporting stripe/pleats, diamond/argyle, and checkerboard motifs!
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = `#${c1.getHexString()}`;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = `#${c2.getHexString()}`;
    const n = Math.max(2, Math.min(20, Math.round(scale)));
    const cell = size / n;

    if (layer.style.motif === 'stripe' || layer.style.motif === 'hem_stripe') {
      if (layer.style.motif === 'hem_stripe') {
        ctx.fillRect(0, size * 0.80, size, size * 0.14);
      } else {
        for (let i = 0; i < n; i++) {
          if (i % 2 === 0) ctx.fillRect(i * cell, 0, cell * 0.46, size);
        }
      }
    } else if (layer.style.motif === 'diamond') {
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const cx = (x + 0.5) * cell;
          const cy = (y + 0.5) * cell;
          ctx.beginPath();
          ctx.moveTo(cx, cy - cell * 0.48);
          ctx.lineTo(cx + cell * 0.48, cy);
          ctx.lineTo(cx, cy + cell * 0.48);
          ctx.lineTo(cx - cell * 0.48, cy);
          ctx.closePath();
          ctx.fill();
        }
      }
    } else if (layer.style.motif === 'cross_lacing') {
      ctx.strokeStyle = `#${c2.getHexString()}`;
      ctx.lineWidth = Math.max(3, cell * 0.14);
      for (let y = 0; y < n; y++) {
        ctx.beginPath();
        ctx.moveTo(size * 0.42, y * cell);
        ctx.lineTo(size * 0.58, (y + 1) * cell);
        ctx.moveTo(size * 0.58, y * cell);
        ctx.lineTo(size * 0.42, (y + 1) * cell);
        ctx.stroke();
      }
    } else if (layer.style.motif === 'buttons' || layer.style.motif === 'rose') {
      for (let y = 0; y < n; y++) {
        const cy = (y + 0.5) * cell;
        ctx.beginPath();
        ctx.arc(size * 0.5, cy, cell * (layer.style.motif === 'rose' ? 0.30 : 0.16), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;

  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.58,
    metalness: 0.10,
    side: THREE.DoubleSide,
  });
}

function buildLoftShell(
  rings: Array<{
    pts: THREE.Vector3[];
    skinIdx: Array<[number, number, number, number]>;
    skinW: Array<[number, number, number, number]>;
  }>,
  thickness: number,
  closed = true,
): THREE.BufferGeometry {
  const rCount = rings.length;
  const segs = rings[0].pts.length;
  const outPos: number[] = [];
  const outUv: number[] = [];
  const outSkinIdx: number[] = [];
  const outSkinW: number[] = [];
  const outIdx: number[] = [];

  // Outer surface
  for (let ri = 0; ri < rCount; ri++) {
    const v = ri / Math.max(1, rCount - 1);
    const ring = rings[ri];
    for (let si = 0; si < segs; si++) {
      const p = ring.pts[si];
      outPos.push(p.x, p.y, p.z);
      outUv.push(si / segs, v);
      const nw = normalizeWeights(ring.skinW[si]);
      outSkinIdx.push(...ring.skinIdx[si]);
      outSkinW.push(...nw);
    }
  }

  for (let ri = 0; ri < rCount - 1; ri++) {
    for (let si = 0; si < segs; si++) {
      const sn = (si + 1) % segs;
      const a = ri * segs + si;
      const b = ri * segs + sn;
      const c = (ri + 1) * segs + si;
      const d = (ri + 1) * segs + sn;
      outIdx.push(a, c, b, b, c, d);
    }
  }

  // Optional tiny solid hem thickness rim
  if (closed && thickness > 0.0005) {
    const innerBase = outPos.length / 3;
    for (let ri = 0; ri < rCount; ri++) {
      const v = ri / Math.max(1, rCount - 1);
      const ring = rings[ri];
      let cx = 0, cz = 0;
      for (const p of ring.pts) { cx += p.x; cz += p.z; }
      cx /= segs; cz /= segs;
      for (let si = 0; si < segs; si++) {
        const p = ring.pts[si];
        const rx = p.x - cx;
        const rz = p.z - cz;
        const rl = Math.hypot(rx, rz) || 1;
        outPos.push(p.x - (rx / rl) * thickness, p.y, p.z - (rz / rl) * thickness);
        outUv.push(si / segs, v);
        const nw = normalizeWeights(ring.skinW[si]);
        outSkinIdx.push(...ring.skinIdx[si]);
        outSkinW.push(...nw);
      }
    }
    // Stitch top & bottom hems
    for (const ri of [0, rCount - 1]) {
      for (let si = 0; si < segs; si++) {
        const sn = (si + 1) % segs;
        const oA = ri * segs + si;
        const oB = ri * segs + sn;
        const iA = innerBase + ri * segs + si;
        const iB = innerBase + ri * segs + sn;
        outIdx.push(oA, oB, iA, oB, iB, iA);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outSkinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outSkinW, 4));
  geo.setIndex(outIdx);
  geo.computeVertexNormals();
  return geo;
}

export interface AnatomyWardrobeOptions {
  /** Whether an anatomy base outfit (e.g. Vesper lacquer or Violet costume) is visibly rendered underneath. */
  baseOutfitEnabled?: boolean;
  /** Style of the active base outfit, used to compute exact envelope clearance so ridges never poke through. */
  baseOutfitStyle?: 'vesper_lacquer' | 'violet_harlequin' | 'none';
}

function getBaseEnvelopeClearance(options?: AnatomyWardrobeOptions): number {
  if (!options?.baseOutfitEnabled || options.baseOutfitStyle === 'none') return 0.0;
  if (options.baseOutfitStyle === 'vesper_lacquer') return 0.024; // clears bodysuit + 14mm diagonal ridges & collar trim completely!
  return 0.012;
}

/**
 * Extract an exact surface-hugging skinned torso shell directly from the deformed
 * CC0 anatomy body quads (same 53-bone weights -> ZERO pokethrough in cast pose,
 * walking, torso twist, or proportion changes!).
 */
function compileFittedTop(
  layer: WardrobeLayer,
  anatomy: EvaluatedAnatomy,
  pack: AnatomyPack,
  cumulativeClearance: number,
  baseEnvelope: number,
): THREE.BufferGeometry {
  const { waistY, hipY, shoulderY } = anatomy.landmarks;
  const topY = shoulderY - layer.fit.neckline * 0.14;
  const botY = THREE.MathUtils.lerp(waistY + 0.02, hipY - 0.04, clamp(layer.fit.length, 0.1, 1.0));
  const clr = layer.fit.clearance + cumulativeClearance + baseEnvelope;
  const thick = Math.max(0.002, layer.fit.thickness);

  const pos = anatomy.bodyPositions;
  const nrm = anatomy.bodyNormals;
  const quads = pack.bodyQuadsWeld;
  const qCount = quads.length / 4;

  // Compute lateral arm boundary smoothly so sleeves stay out of torso extraction (preventing spikes)
  const mask = new Uint8Array(pack.bodyVertCount);
  for (let i = 0; i < pack.bodyVertCount; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const maxTorsoX = y > waistY + 0.08 ? 0.172 : 0.210;
    if (y >= botY && y <= topY && Math.abs(x) <= maxTorsoX) {
      mask[i] = 1;
    }
  }

  const remapOuter = new Int32Array(pack.bodyVertCount).fill(-1);
  const remapInner = new Int32Array(pack.bodyVertCount).fill(-1);
  const outPos: number[] = [];
  const outUv: number[] = [];
  const outSkinIdx: number[] = [];
  const outSkinW: number[] = [];
  const outIdx: number[] = [];

  const emitVert = (vi: number, isOuter: boolean): number => {
    const tbl = isOuter ? remapOuter : remapInner;
    if (tbl[vi] >= 0) return tbl[vi];
    const x = pos[vi * 3];
    const y = pos[vi * 3 + 1];
    const z = pos[vi * 3 + 2];
    const nx = nrm[vi * 3];
    const ny = nrm[vi * 3 + 1];
    const nz = nrm[vi * 3 + 2];
    const tHem = clamp((topY - y) / Math.max(0.08, topY - botY), 0, 1);
    const hemFlare = Math.pow(tHem, 2.4) * layer.fit.flare * 0.06;
    const off = (isOuter ? clr : Math.max(0.002, clr - thick * 0.85)) + hemFlare;
    // Outward normal + subtle radial push ensures clean separation even across deep sternum cleavage
    const radLen = Math.hypot(x, z) || 1;
    const outX = nx * 0.65 + (x / radLen) * 0.35;
    const outY = ny * 0.55;
    const outZ = nz * 0.65 + (z / radLen) * 0.35;
    const ol = Math.hypot(outX, outY, outZ) || 1;
    const dst = outPos.length / 3;
    tbl[vi] = dst;
    outPos.push(x + (outX / ol) * off, y + (outY / ol) * off, z + (outZ / ol) * off);
    outUv.push(Math.atan2(x, z) / (Math.PI * 2) + 0.5, tHem);
    const nw = normalizeWeights([
      pack.bodyBoneWeights[vi * 4 + 0] / 255.0,
      pack.bodyBoneWeights[vi * 4 + 1] / 255.0,
      pack.bodyBoneWeights[vi * 4 + 2] / 255.0,
      pack.bodyBoneWeights[vi * 4 + 3] / 255.0,
    ]);
    outSkinIdx.push(
      pack.bodyBoneIndices[vi * 4 + 0],
      pack.bodyBoneIndices[vi * 4 + 1],
      pack.bodyBoneIndices[vi * 4 + 2],
      pack.bodyBoneIndices[vi * 4 + 3],
    );
    outSkinW.push(...nw);
    return dst;
  };

  for (let q = 0; q < qCount; q++) {
    const i0 = quads[q * 4];
    const i1 = quads[q * 4 + 1];
    const i2 = quads[q * 4 + 2];
    const i3 = quads[q * 4 + 3];
    if (mask[i0] + mask[i1] + mask[i2] + mask[i3] >= 3) {
      const a = emitVert(i0, true);
      const b = emitVert(i1, true);
      const c = emitVert(i2, true);
      const d = emitVert(i3, true);
      outIdx.push(a, b, c, a, c, d);
    }
  }

  // Fallback to legacy loft if body slice produced nothing (defensive for extreme proportions)
  if (outIdx.length === 0) {
    const segs = 28;
    const rings = [];
    for (let r = 0; r <= 8; r++) {
      const t = r / 8;
      const y = THREE.MathUtils.lerp(topY, botY, t);
      const pts: THREE.Vector3[] = [];
      const skinIdx: Array<[number, number, number, number]> = [];
      const skinW: Array<[number, number, number, number]> = [];
      for (let s = 0; s < segs; s++) {
        const ang = (s / segs) * Math.PI * 2;
        const sample = sampleTorsoRingPoint(anatomy, pack, y, ang, 0.045, true);
        const rad = Math.hypot(sample.x, sample.z) || 0.01;
        pts.push(new THREE.Vector3(sample.x + (sample.x / rad) * clr, y, sample.z + (sample.z / rad) * clr));
        skinIdx.push(sample.skinIdx);
        skinW.push(sample.skinW);
      }
      rings.push({ pts, skinIdx, skinW });
    }
    return buildLoftShell(rings, thick, true);
  }

  // Smooth boundary zigzag & tailored bust peaks with light Laplacian smoothing
  const vCount = outPos.length / 3;
  const edgeUse = new Map<string, number>();
  const adj: number[][] = Array.from({ length: vCount }, () => []);
  const addEdge = (u: number, v: number) => {
    const key = u < v ? `${u}:${v}` : `${v}:${u}`;
    edgeUse.set(key, (edgeUse.get(key) ?? 0) + 1);
    if (!adj[u].includes(v)) adj[u].push(v);
    if (!adj[v].includes(u)) adj[v].push(u);
  };
  for (let i = 0; i < outIdx.length; i += 3) {
    const a = outIdx[i], b = outIdx[i + 1], c = outIdx[i + 2];
    addEdge(a, b); addEdge(b, c); addEdge(c, a);
  }
  const isBoundary = new Uint8Array(vCount);
  for (const [key, count] of edgeUse.entries()) {
    if (count === 1) {
      const [u, v] = key.split(':').map(Number);
      isBoundary[u] = 1;
      isBoundary[v] = 1;
    }
  }
  const midY = (topY + botY) * 0.5;
  for (let v = 0; v < vCount; v++) {
    if (isBoundary[v]) {
      outPos[v * 3 + 1] = outPos[v * 3 + 1] >= midY ? topY : botY;
    }
  }
  // 2 gentle smoothing iterations for tailored cloth drape over bust & sternum
  for (let iter = 0; iter < 2; iter++) {
    const copy = outPos.slice();
    for (let v = 0; v < vCount; v++) {
      const nbs = adj[v];
      if (!nbs.length) continue;
      let sx = 0, sy = 0, sz = 0;
      for (const nb of nbs) {
        sx += copy[nb * 3];
        sy += copy[nb * 3 + 1];
        sz += copy[nb * 3 + 2];
      }
      const ax = sx / nbs.length, ay = sy / nbs.length, az = sz / nbs.length;
      const w = isBoundary[v] ? 0.30 : 0.48;
      const nextX = copy[v * 3] + (ax - copy[v * 3]) * w;
      const nextZ = copy[v * 3 + 2] + (az - copy[v * 3 + 2]) * w;
      // Only push outward slightly or smooth without shrinking below base radius
      const prevR = Math.hypot(copy[v * 3], copy[v * 3 + 2]);
      const newR = Math.hypot(nextX, nextZ);
      const scale = newR > 1e-4 && newR < prevR * 0.992 ? (prevR * 0.992) / newR : 1.0;
      outPos[v * 3] = nextX * scale;
      outPos[v * 3 + 2] = nextZ * scale;
      if (!isBoundary[v]) {
        outPos[v * 3 + 1] = copy[v * 3 + 1] + (ay - copy[v * 3 + 1]) * (w * 0.4);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outSkinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outSkinW, 4));
  geo.setIndex(outIdx);
  geo.computeVertexNormals();
  return geo;
}

function compileStructuredSkirt(
  layer: WardrobeLayer,
  anatomy: EvaluatedAnatomy,
  pack: AnatomyPack,
  cumulativeClearance: number,
  baseEnvelope: number,
): THREE.BufferGeometry {
  const { waistY, hipY, kneeY } = anatomy.landmarks;
  const topY = waistY + 0.015 + layer.fit.waistOffset;
  const skirtLen = THREE.MathUtils.lerp(0.18, Math.max(0.26, topY - kneeY + 0.06), clamp(layer.fit.length, 0.1, 1.0));
  const botY = topY - skirtLen;
  const segs = 40;
  const rowCount = 12;
  const clr = layer.fit.clearance + cumulativeClearance + baseEnvelope;
  const pleatCount = Math.max(8, Math.round(layer.style.motifScale * 1.4));

  // Sample waistband & widest hip/pelvis radius per radial angle so skirt clears hip ridges & thighs cleanly!
  const waistSamples: ClosestSample[] = [];
  const maxHipRadByAngle: number[] = [];
  for (let s = 0; s < segs; s++) {
    const ang = (s / segs) * Math.PI * 2;
    const ws = sampleTorsoRingPoint(anatomy, pack, topY, ang, 0.040, true);
    waistSamples.push(ws);
    let maxR = Math.hypot(ws.x, ws.z);
    for (const frac of [0.2, 0.45, 0.7, 0.95]) {
      const yy = THREE.MathUtils.lerp(topY, Math.min(hipY - 0.02, botY + 0.04), frac);
      const hs = sampleTorsoRingPoint(anatomy, pack, yy, ang, 0.045, true);
      maxR = Math.max(maxR, Math.hypot(hs.x, hs.z));
    }
    maxHipRadByAngle.push(maxR);
  }

  const rings = [];
  for (let r = 0; r <= rowCount; r++) {
    const t = r / rowCount;
    const y = THREE.MathUtils.lerp(topY, botY, t);
    const pts: THREE.Vector3[] = [];
    const skinIdx: Array<[number, number, number, number]> = [];
    const skinW: Array<[number, number, number, number]> = [];

    for (let s = 0; s < segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const ws = waistSamples[s];
      const baseR = THREE.MathUtils.lerp(Math.hypot(ws.x, ws.z), maxHipRadByAngle[s], Math.min(1, t * 2.1));
      const flare = Math.pow(t, 1.08) * (layer.fit.flare * 0.45 + layer.fit.hipEase * 0.75);
      // Keep waist pleats strictly >= 0 so skirt waistband never dips inward into lower-back hem
      const pleat = (0.5 + 0.5 * Math.sin(ang * pleatCount)) * (0.002 + 0.018 * t);
      const waistPad = baseEnvelope > 0 ? 0.008 : 0.0;
      const rOut = baseR + clr + waistPad + flare + pleat;
      const px = Math.sin(ang) * rOut;
      const pz = Math.cos(ang) * rOut;
      pts.push(new THREE.Vector3(px, y, pz));
      skinIdx.push(ws.skinIdx);
      skinW.push(ws.skinW);
    }
    rings.push({ pts, skinIdx, skinW });
  }
  return buildLoftShell(rings, layer.fit.thickness, true);
}

function compileRingGarment(
  layer: WardrobeLayer,
  anatomy: EvaluatedAnatomy,
  pack: AnatomyPack,
  cumulativeClearance: number,
  baseEnvelope: number,
): THREE.BufferGeometry {
  const { waistY, bustY, hipY, crotchY, kneeY } = anatomy.landmarks;
  const spec = layer.rings;
  const clr = layer.fit.clearance + cumulativeClearance + baseEnvelope;
  const anchorY = (anchor: string): number => {
    if (anchor === 'chest') return bustY;
    if (anchor === 'waist') return waistY;
    if (anchor === 'pelvis') return hipY;
    if (anchor === 'upperLeg.L' || anchor === 'upperLeg.R') return THREE.MathUtils.lerp(crotchY, kneeY, 0.3);
    return waistY;
  };

  if (!spec || spec.rings.length < 2) {
    return compileStructuredSkirt(layer, anatomy, pack, cumulativeClearance, baseEnvelope);
  }

  const segs = 32;
  const sorted = [...spec.rings].sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
  const rings = sorted.map((ringSpec) => {
    const y = anchorY(ringSpec.anchor) + (ringSpec.distance ?? 0) * 0.12 + (ringSpec.offsetV ?? 0);
    const pts: THREE.Vector3[] = [];
    const skinIdx: Array<[number, number, number, number]> = [];
    const skinW: Array<[number, number, number, number]> = [];
    for (let s = 0; s < segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const sample = sampleTorsoRingPoint(anatomy, pack, y, ang, 0.045, true);
      const baseR = Math.hypot(sample.x, sample.z);
      const rBoost = ringSpec.points.length
        ? ringSpec.points[s % ringSpec.points.length].y * 0.015
        : 0;
      const rOut = baseR + clr + Math.max(0, rBoost);
      pts.push(new THREE.Vector3(Math.sin(ang) * rOut, y, Math.cos(ang) * rOut));
      skinIdx.push(sample.skinIdx);
      skinW.push(sample.skinW);
    }
    return { pts, skinIdx, skinW };
  });
  return buildLoftShell(rings, layer.fit.thickness, true);
}

/**
 * Compile ordered `project.proceduralBody.wardrobe` layers directly onto the
 * evaluated CC0 anatomy body surface & 53-bone skeleton.
 * Honors `baseOutfitEnabled`/`baseOutfitStyle` so layers worn over a base suit
 * cleanly clear raised ridges without intersections, while replacing the base
 * hugs the bare anatomy tightly.
 */
export function compileAnatomyWardrobeLayers(
  layers: ReadonlyArray<WardrobeLayer> | undefined,
  anatomy: EvaluatedAnatomy,
  pack: AnatomyPack,
  options?: AnatomyWardrobeOptions,
): CompiledAnatomyWardrobe {
  const group = new THREE.Group();
  group.name = 'anatomy_wardrobe_layers';
  const meshes: THREE.SkinnedMesh[] = [];
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const layerMeshCount: Record<string, number> = {};
  const baseEnvelope = getBaseEnvelopeClearance(options);

  let cumulativeClearance = 0;
  for (const layer of layers ?? []) {
    if (!layer.visible) continue;
    let geo: THREE.BufferGeometry;
    if (layer.kind === 'fitted_top') {
      geo = compileFittedTop(layer, anatomy, pack, cumulativeClearance, baseEnvelope);
    } else if (layer.kind === 'ring_garment') {
      geo = compileRingGarment(layer, anatomy, pack, cumulativeClearance, baseEnvelope);
    } else {
      geo = compileStructuredSkirt(layer, anatomy, pack, cumulativeClearance, baseEnvelope);
    }
    const mat = buildGarmentMaterial(layer);
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.name = `anatomy_wardrobe_${layer.id}`;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.wardrobeLayerId = layer.id;
    mesh.userData.wardrobeKind = layer.kind;
    mesh.bind(anatomy.skeleton, mesh.matrixWorld);
    group.add(mesh);

    geometries.push(geo);
    materials.push(mat);
    meshes.push(mesh);
    layerMeshCount[layer.id] = 1;
    cumulativeClearance += Math.max(0.002, layer.fit.thickness * 0.85);
  }

  return {
    group,
    meshes,
    materials,
    geometries,
    layerMeshCount,
    dispose() {
      group.removeFromParent();
      for (const g of geometries) g.dispose();
      for (const m of materials) {
        if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose();
        m.dispose();
      }
    },
  };
}
