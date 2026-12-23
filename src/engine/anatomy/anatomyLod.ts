import * as THREE from 'three';

/**
 * Compact region-weighted LOD remap pack generated offline by Blender 5.2
 * from the exact same CC0 MPFB2 base mesh (zero permanent mutation to mpfb_anatomy.cdmp).
 * Every LOD vertex references a base mesh vertex index so ALL morphs, elongation,
 * doll-head smoothing, and bone weights work identically at every detail level!
 */
export interface AnatomyLodLevel {
  name: string;
  vertCount: number;
  triCount: number;
  baseVertexIndices: Uint16Array; // [vertCount] -> 0..bodyVertCount-1
  triIndices: Uint16Array; // [triCount * 3]
}

export interface AnatomyLodPack {
  version: number;
  levels: AnatomyLodLevel[]; // sorted low -> high: [retro_low, low_poly, mid_style]
}

export type ResolvedDetailTier =
  | { kind: 'lod'; lodIndex: number; label: string; approxTris: number; tierIndex: number }
  | { kind: 'base'; label: string; approxTris: number; tierIndex: number }
  | { kind: 'cc1'; label: string; approxTris: number; tierIndex: number };

/**
 * Map a continuous detailLevel slider (0..1) into one of 5 clean detail tiers:
 *   0.00..0.13 -> Retro Ultra-Low (~3.0k body tris)
 *   0.14..0.37 -> Stylized Low-Poly (~5.4k body tris)
 *   0.38..0.62 -> Stylized Mid (~9.2k body tris)
 *   0.63..0.87 -> MPFB2 Base (26.7k body tris)
 *   0.88..1.00 -> Smooth CC1 (107k body tris)
 */
export function resolveDetailTier(detailLevel: number): ResolvedDetailTier {
  const d = Math.max(0, Math.min(1, Number.isFinite(detailLevel) ? detailLevel : 0.5));
  if (d < 0.14) return { kind: 'lod', lodIndex: 0, label: 'Retro Low (~3k)', approxTris: 3000, tierIndex: 0 };
  if (d < 0.38) return { kind: 'lod', lodIndex: 1, label: 'Low-Poly (~5.5k)', approxTris: 5500, tierIndex: 1 };
  if (d < 0.63) return { kind: 'lod', lodIndex: 2, label: 'Stylized Mid (~9k)', approxTris: 9200, tierIndex: 2 };
  if (d < 0.88) return { kind: 'base', label: 'Base MPFB2 (26.7k)', approxTris: 26756, tierIndex: 3 };
  return { kind: 'cc1', label: 'Smooth CC1 (107k)', approxTris: 107024, tierIndex: 4 };
}

export function parseAnatomyLodBinary(uncompressed: ArrayBuffer): AnatomyLodPack {
  const view = new DataView(uncompressed);
  const bytes = new Uint8Array(uncompressed);
  let off = 0;

  const magic = new TextDecoder().decode(bytes.subarray(off, off + 4));
  off += 4;
  if (magic !== 'CDLD') {
    throw new Error(`Invalid LOD pack magic: "${magic}"`);
  }
  const version = view.getUint32(off, true); off += 4;
  const count = view.getUint32(off, true); off += 4;

  const levels: AnatomyLodLevel[] = [];
  for (let i = 0; i < count; i++) {
    const nameLen = view.getUint8(off); off += 1;
    const name = new TextDecoder().decode(bytes.subarray(off, off + nameLen));
    off += nameLen;
    const vertCount = view.getUint32(off, true); off += 4;
    const triCount = view.getUint32(off, true); off += 4;

    const baseSlice = bytes.slice(off, off + vertCount * 2);
    off += vertCount * 2;
    const baseVertexIndices = new Uint16Array(baseSlice.buffer, baseSlice.byteOffset, vertCount);

    const triSlice = bytes.slice(off, off + triCount * 3 * 2);
    off += triCount * 3 * 2;
    const triIndices = new Uint16Array(triSlice.buffer, triSlice.byteOffset, triCount * 3);

    levels.push({ name, vertCount, triCount, baseVertexIndices, triIndices });
  }
  return { version, levels };
}

let cachedLodPack: AnatomyLodPack | null = null;
let pendingLodPromise: Promise<AnatomyLodPack | null> | null = null;

export function getCachedAnatomyLodPack(): AnatomyLodPack | null {
  return cachedLodPack;
}

export async function loadAnatomyLodPack(url = '/anatomy/mpfb_lods.cdld'): Promise<AnatomyLodPack | null> {
  if (cachedLodPack) return cachedLodPack;
  if (pendingLodPromise) return pendingLodPromise;

  pendingLodPromise = (async () => {
    try {
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const compressed = await resp.arrayBuffer();
      const raw = await new Response(
        new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')),
      ).arrayBuffer();
      cachedLodPack = parseAnatomyLodBinary(raw);
      return cachedLodPack;
    } catch {
      return null;
    } finally {
      pendingLodPromise = null;
    }
  })();
  return pendingLodPromise;
}

/**
 * Build a skinned BufferGeometry for a given LOD level directly from the already-deformed
 * (and optionally doll-smoothed!) welded base body positions, normals, and bone weights.
 * Supports optional non-indexed faceting blend when stylized crisp low-poly planes are desired.
 */
export function buildLodBodyGeometry(
  lod: AnatomyLodLevel,
  bodyPos: Float32Array,
  bodyNormals: Float32Array,
  boneIndices: Uint8Array,
  boneWeights: Uint8Array,
  faceting = 0,
): THREE.BufferGeometry {
  const vCount = lod.vertCount;
  const tCount = lod.triCount;
  const baseIdx = lod.baseVertexIndices;

  if (faceting > 0.08) {
    // Emit non-indexed triangles so normals can blend smoothly toward crisp planar facets!
    const fPos = new Float32Array(tCount * 9);
    const fRest = new Float32Array(tCount * 9);
    const fNorm = new Float32Array(tCount * 9);
    const fUv = new Float32Array(tCount * 6);
    const fSkinIdx = new Uint16Array(tCount * 12);
    const fSkinW = new Float32Array(tCount * 12);

    const tri = lod.triIndices;
    for (let t = 0; t < tCount; t++) {
      const a = baseIdx[tri[t * 3 + 0]];
      const b = baseIdx[tri[t * 3 + 1]];
      const c = baseIdx[tri[t * 3 + 2]];

      const ax = bodyPos[a * 3], ay = bodyPos[a * 3 + 1], az = bodyPos[a * 3 + 2];
      const bx = bodyPos[b * 3], by = bodyPos[b * 3 + 1], bz = bodyPos[b * 3 + 2];
      const cx = bodyPos[c * 3], cy = bodyPos[c * 3 + 1], cz = bodyPos[c * 3 + 2];

      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      let fnx = e1y * e2z - e1z * e2y;
      let fny = e1z * e2x - e1x * e2z;
      let fnz = e1x * e2y - e1y * e2x;
      const fl = Math.hypot(fnx, fny, fnz) || 1;
      fnx /= fl; fny /= fl; fnz /= fl;

      const vs = [a, b, c];
      for (let k = 0; k < 3; k++) {
        const vi = vs[k];
        const o3 = t * 9 + k * 3;
        const px = bodyPos[vi * 3], py = bodyPos[vi * 3 + 1], pz = bodyPos[vi * 3 + 2];
        fPos[o3] = px; fPos[o3 + 1] = py; fPos[o3 + 2] = pz;
        fRest[o3] = px; fRest[o3 + 1] = py; fRest[o3 + 2] = pz;

        const snx = bodyNormals[vi * 3], sny = bodyNormals[vi * 3 + 1], snz = bodyNormals[vi * 3 + 2];
        let nx = snx + (fnx - snx) * faceting;
        let ny = sny + (fny - sny) * faceting;
        let nz = snz + (fnz - snz) * faceting;
        const nl = Math.hypot(nx, ny, nz) || 1;
        fNorm[o3] = nx / nl; fNorm[o3 + 1] = ny / nl; fNorm[o3 + 2] = nz / nl;

        const o2 = t * 6 + k * 2;
        fUv[o2] = Math.atan2(px, pz) / (Math.PI * 2) + 0.5;
        fUv[o2 + 1] = py;

        const o4 = t * 12 + k * 4;
        for (let j = 0; j < 4; j++) {
          fSkinIdx[o4 + j] = boneIndices[vi * 4 + j];
          fSkinW[o4 + j] = boneWeights[vi * 4 + j] / 255.0;
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    geo.setAttribute('aRestPos', new THREE.BufferAttribute(fRest, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(fNorm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(fUv, 2));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(fSkinIdx, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(fSkinW, 4));
    geo.computeBoundingSphere();
    return geo;
  }

  // Smooth indexed LOD geometry
  const pos = new Float32Array(vCount * 3);
  const rest = new Float32Array(vCount * 3);
  const norm = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const sIdx = new Uint16Array(vCount * 4);
  const sW = new Float32Array(vCount * 4);

  for (let i = 0; i < vCount; i++) {
    const vi = baseIdx[i];
    const px = bodyPos[vi * 3], py = bodyPos[vi * 3 + 1], pz = bodyPos[vi * 3 + 2];
    pos[i * 3] = px; pos[i * 3 + 1] = py; pos[i * 3 + 2] = pz;
    rest[i * 3] = px; rest[i * 3 + 1] = py; rest[i * 3 + 2] = pz;
    norm[i * 3] = bodyNormals[vi * 3];
    norm[i * 3 + 1] = bodyNormals[vi * 3 + 1];
    norm[i * 3 + 2] = bodyNormals[vi * 3 + 2];
    uv[i * 2] = Math.atan2(px, pz) / (Math.PI * 2) + 0.5;
    uv[i * 2 + 1] = py;
    for (let j = 0; j < 4; j++) {
      sIdx[i * 4 + j] = boneIndices[vi * 4 + j];
      sW[i * 4 + j] = boneWeights[vi * 4 + j] / 255.0;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRestPos', new THREE.BufferAttribute(rest, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(sIdx, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sW, 4));
  geo.setIndex(new THREE.BufferAttribute(lod.triIndices.slice(), 1));
  geo.computeBoundingSphere();
  return geo;
}
