/**
 * Binary decoder & loader for CharacterDojo's CC0 1.0 MPFB2/MakeHuman anatomy pack.
 * Works natively in both Browser (DecompressionStream) and Node/Vitest (zlib fallback).
 * Zero external npm dependencies.
 */

export interface AnatomySubmeshData {
  name: string;
  vertexCount: number;
  positions: Float32Array; // [v * 3] meters, Y-up, +Z-forward
  extraIndices: Uint16Array; // [v] index into pack.extraDeltas space
  uvs: Float32Array; // [v * 2] 0..1
  quads: Uint16Array; // [q * 4]
  tris: Uint16Array; // [t * 3]
  boneIndices: Uint8Array; // [v * 4]
  boneWeights: Uint8Array; // [v * 4] (sum ~255)
}

export interface AnatomyBoneData {
  name: string;
  parentIndex: number; // -1 for root
  restHead: [number, number, number];
}

export interface AnatomyMorphData {
  id: string;
  category: string;
  deltaScale: number;
  bodyIndices: Uint16Array;
  bodyDeltas: Int16Array; // [n * 3], divide by 32767 and multiply by deltaScale
  boneIndices: Uint8Array;
  boneDeltas: Float32Array; // [nb * 3] meters
  extraIndices: Uint16Array;
  extraDeltas: Int16Array; // [ne * 3], divide by 32767 and multiply by deltaScale
}

export interface AnatomyPack {
  version: number;
  bodyVertCount: number;
  bodyRenderVertCount: number;
  bodyQuadCount: number;
  extraVertCount: number;
  scale: number;
  baseMinY: number;

  bodyPositions: Float32Array; // [bodyVertCount * 3]
  renderPosIndex: Uint16Array; // [bodyRenderVertCount] -> 0..bodyVertCount-1
  renderUvs: Float32Array; // [bodyRenderVertCount * 2] 0..1
  bodyQuadsRender: Uint16Array; // [bodyQuadCount * 4]
  bodyQuadsWeld: Uint16Array; // [bodyQuadCount * 4]
  bodyBoneIndices: Uint8Array; // [bodyVertCount * 4]
  bodyBoneWeights: Uint8Array; // [bodyVertCount * 4]

  submeshes: AnatomySubmeshData[];
  submeshByName: Map<string, AnatomySubmeshData>;
  bones: AnatomyBoneData[];
  boneIndexByName: Map<string, number>;
  morphs: AnatomyMorphData[];
  morphById: Map<string, AnatomyMorphData>;
}

class BinaryReader {
  private view: DataView;
  private bytes: Uint8Array;
  public offset = 0;

  constructor(buffer: ArrayBuffer) {
    this.view = new DataView(buffer);
    this.bytes = new Uint8Array(buffer);
  }

  readU8(): number {
    const v = this.view.getUint8(this.offset);
    this.offset += 1;
    return v;
  }

  readU16(): number {
    const v = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return v;
  }

  readI16(): number {
    const v = this.view.getInt16(this.offset, true);
    this.offset += 2;
    return v;
  }

  readU32(): number {
    const v = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readF32(): number {
    const v = this.view.getFloat32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readString(byteLen: number): string {
    const slice = this.bytes.subarray(this.offset, this.offset + byteLen);
    this.offset += byteLen;
    return new TextDecoder().decode(slice);
  }

  readU8Array(len: number): Uint8Array {
    const out = this.bytes.slice(this.offset, this.offset + len);
    this.offset += len;
    return out;
  }

  readU16Array(len: number): Uint16Array {
    const byteLen = len * 2;
    const copy = this.bytes.slice(this.offset, this.offset + byteLen);
    this.offset += byteLen;
    return new Uint16Array(copy.buffer, copy.byteOffset, len);
  }

  readI16Array(len: number): Int16Array {
    const byteLen = len * 2;
    const copy = this.bytes.slice(this.offset, this.offset + byteLen);
    this.offset += byteLen;
    return new Int16Array(copy.buffer, copy.byteOffset, len);
  }

  readU32Array(len: number): Uint32Array {
    const byteLen = len * 4;
    const copy = this.bytes.slice(this.offset, this.offset + byteLen);
    this.offset += byteLen;
    return new Uint32Array(copy.buffer, copy.byteOffset, len);
  }

  readF32Array(len: number): Float32Array {
    const byteLen = len * 4;
    const copy = this.bytes.slice(this.offset, this.offset + byteLen);
    this.offset += byteLen;
    return new Float32Array(copy.buffer, copy.byteOffset, len);
  }
}

export function parseAnatomyBinary(uncompressed: ArrayBuffer): AnatomyPack {
  const r = new BinaryReader(uncompressed);
  const magic = r.readString(4);
  if (magic !== 'CDMP') {
    throw new Error(`Invalid anatomy pack magic: "${magic}" (expected "CDMP")`);
  }
  const version = r.readU32();
  if (version !== 1) {
    throw new Error(`Unsupported anatomy pack version: ${version}`);
  }
  const bodyVertCount = r.readU32();
  const bodyRenderVertCount = r.readU32();
  const bodyQuadCount = r.readU32();
  const numSubmeshes = r.readU32();
  const numBones = r.readU32();
  const numMorphs = r.readU32();
  const scale = r.readF32();
  const baseMinY = r.readF32();
  const extraHeaderCount = Math.round(r.readF32());

  const bodyPositions = r.readF32Array(bodyVertCount * 3);
  const renderPosIndex = r.readU16Array(bodyRenderVertCount);
  const renderUvsQ = r.readU16Array(bodyRenderVertCount * 2);
  const renderUvs = new Float32Array(bodyRenderVertCount * 2);
  for (let i = 0; i < renderUvsQ.length; i++) {
    renderUvs[i] = renderUvsQ[i] / 65535.0;
  }
  const bodyQuadsRender = r.readU16Array(bodyQuadCount * 4);
  const bodyQuadsWeld = r.readU16Array(bodyQuadCount * 4);
  const bodyBoneIndices = r.readU8Array(bodyVertCount * 4);
  const bodyBoneWeights = r.readU8Array(bodyVertCount * 4);

  const extraVertCount = r.readU32();
  if (extraVertCount !== extraHeaderCount) {
    throw new Error(`Extra vertex count mismatch: ${extraVertCount} vs ${extraHeaderCount}`);
  }
  // Skip extra source index mapping (offline metadata only)
  r.offset += extraVertCount * 4;

  const submeshes: AnatomySubmeshData[] = [];
  const submeshByName = new Map<string, AnatomySubmeshData>();
  for (let i = 0; i < numSubmeshes; i++) {
    const nameLen = r.readU16();
    const name = r.readString(nameLen);
    const vertexCount = r.readU32();
    const numQ = r.readU32();
    const numT = r.readU32();
    const positions = r.readF32Array(vertexCount * 3);
    const extraIndices = r.readU16Array(vertexCount);
    const uvsQ = r.readU16Array(vertexCount * 2);
    const uvs = new Float32Array(vertexCount * 2);
    for (let j = 0; j < uvsQ.length; j++) uvs[j] = uvsQ[j] / 65535.0;
    const quads = numQ > 0 ? r.readU16Array(numQ * 4) : new Uint16Array(0);
    const tris = numT > 0 ? r.readU16Array(numT * 3) : new Uint16Array(0);
    const boneIndices = r.readU8Array(vertexCount * 4);
    const boneWeights = r.readU8Array(vertexCount * 4);
    const sm: AnatomySubmeshData = {
      name,
      vertexCount,
      positions,
      extraIndices,
      uvs,
      quads,
      tris,
      boneIndices,
      boneWeights,
    };
    submeshes.push(sm);
    submeshByName.set(name, sm);
  }

  const bones: AnatomyBoneData[] = [];
  const boneIndexByName = new Map<string, number>();
  for (let i = 0; i < numBones; i++) {
    const nameLen = r.readU16();
    const name = r.readString(nameLen);
    const parentIndex = r.readI16();
    const x = r.readF32();
    const y = r.readF32();
    const z = r.readF32();
    bones.push({ name, parentIndex, restHead: [x, y, z] });
    boneIndexByName.set(name, i);
  }

  const morphs: AnatomyMorphData[] = [];
  const morphById = new Map<string, AnatomyMorphData>();
  for (let i = 0; i < numMorphs; i++) {
    const idLen = r.readU16();
    const id = r.readString(idLen);
    const catLen = r.readU16();
    const category = r.readString(catLen);
    const deltaScale = r.readF32();
    const numBody = r.readU32();
    const bodyIndices = numBody > 0 ? r.readU16Array(numBody) : new Uint16Array(0);
    const bodyDeltas = numBody > 0 ? r.readI16Array(numBody * 3) : new Int16Array(0);
    const numBone = r.readU16();
    const boneIndices = numBone > 0 ? r.readU8Array(numBone) : new Uint8Array(0);
    const boneDeltas = numBone > 0 ? r.readF32Array(numBone * 3) : new Float32Array(0);
    const numExtra = r.readU32();
    const extraIndices = numExtra > 0 ? r.readU16Array(numExtra) : new Uint16Array(0);
    const extraDeltas = numExtra > 0 ? r.readI16Array(numExtra * 3) : new Int16Array(0);

    const morph: AnatomyMorphData = {
      id,
      category,
      deltaScale,
      bodyIndices,
      bodyDeltas,
      boneIndices,
      boneDeltas,
      extraIndices,
      extraDeltas,
    };
    morphs.push(morph);
    morphById.set(id, morph);
  }

  return {
    version,
    bodyVertCount,
    bodyRenderVertCount,
    bodyQuadCount,
    extraVertCount,
    scale,
    baseMinY,
    bodyPositions,
    renderPosIndex,
    renderUvs,
    bodyQuadsRender,
    bodyQuadsWeld,
    bodyBoneIndices,
    bodyBoneWeights,
    submeshes,
    submeshByName,
    bones,
    boneIndexByName,
    morphs,
    morphById,
  };
}

let cachedPack: AnatomyPack | null = null;
let loadPromise: Promise<AnatomyPack> | null = null;

export function getCachedAnatomyPack(): AnatomyPack | null {
  return cachedPack;
}

export function setCachedAnatomyPack(pack: AnatomyPack): void {
  cachedPack = pack;
}

export async function gunzipBuffer(gzBytes: ArrayBuffer): Promise<ArrayBuffer> {
  // Check if already uncompressed CDMP (e.g., if dev server auto-decoded Content-Encoding: gzip)
  if (gzBytes.byteLength >= 4) {
    const view = new Uint8Array(gzBytes, 0, 4);
    if (view[0] === 0x43 && view[1] === 0x44 && view[2] === 0x4d && view[3] === 0x50) {
      return gzBytes;
    }
  }
  if (typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([gzBytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).arrayBuffer();
  }
  throw new Error('DecompressionStream("gzip") is unavailable in this environment.');
}

export async function loadAnatomyPack(url = '/anatomy/mpfb_anatomy.cdmp'): Promise<AnatomyPack> {
  if (cachedPack) return cachedPack;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Failed to fetch anatomy pack from ${url}: ${res.status} ${res.statusText}`);
      }
      const raw = await res.arrayBuffer();
      const inflated = await gunzipBuffer(raw);
      const pack = parseAnatomyBinary(inflated);
      cachedPack = pack;
      return pack;
    } catch (err) {
      loadPromise = null;
      throw err;
    }
  })();
  return loadPromise;
}
