import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildBlenderHeadGeometry,
  createDefaultBlenderHeadParams,
  type BlenderHeadPack,
} from '../blenderHeadRuntime';
import {
  checkMeshSafety,
  getFaceCageTopologyInfo,
  getStylizedBaseCage,
  type FaceCageTopologyInfo,
} from '../faceCageTopology';
import { applyFaceMorphTargets } from '../faceMorphTargets';
import {
  FACE_ARCHETYPE_IDS,
  FACE_PROFILE_CURVE_META,
  FACE_SHAPE_VERSION,
  FaceShapeConfigSchema,
  type FaceArchetypeId,
  type FaceProfileCurveKey,
  type FaceShapeConfig,
} from '../faceShapeSchema';
import {
  HEAD_LANDMARK_NAMES,
  resolveHeadLandmarks,
  type HeadFamilyMode,
} from '../headLandmarks';
import { FaceDocumentSchema } from '../../face/dynamicFaceSchema';
import { DYNAMIC_FACE_PRESETS } from '../../face/dynamicFacePresets';

function loadRealHeadPack(): BlenderHeadPack {
  const raw = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'public/anatomy/blender_heads.json'), 'utf8'),
  );
  return {
    license: raw.license,
    source: raw.source,
    vertCount: raw.vertCount,
    quadCount: raw.quadCount,
    exactTopoMatch: Boolean(raw.exactTopoMatch),
    genericPositions: new Float32Array(raw.genericPositions),
    planarPositions: new Float32Array(raw.planarPositions),
    quads: new Uint16Array(raw.quads),
    planarQuads: new Uint16Array(raw.planarQuads?.length ? raw.planarQuads : raw.quads),
    rawHeight: raw.rawHeight,
    rawWidth: raw.rawWidth,
    rawDepth: raw.rawDepth,
  };
}

function assertExactXSymmetry(
  pos: Float32Array,
  info: FaceCageTopologyInfo,
  eps = 1e-4,
): void {
  const nv = pos.length / 3;
  expect(nv).toBe(info.vertCount);
  for (let i = 0; i < nv; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    expect(Number.isFinite(x)).toBe(true);
    expect(Number.isFinite(y)).toBe(true);
    expect(Number.isFinite(z)).toBe(true);

    if (info.isCenterline[i]) {
      expect(Math.abs(x)).toBeLessThanOrEqual(eps);
      continue;
    }
    const m = info.mirrorPartner[i];
    if (m === i || m < 0) continue;
    expect(Math.abs(x + pos[m * 3])).toBeLessThanOrEqual(eps);
    expect(Math.abs(y - pos[m * 3 + 1])).toBeLessThanOrEqual(eps);
    expect(Math.abs(z - pos[m * 3 + 2])).toBeLessThanOrEqual(eps);
  }
}

function assertLockedBoundaryUnchanged(
  restPos: Float32Array,
  deformedPos: Float32Array,
  info: FaceCageTopologyInfo,
  eps = 1e-7,
): void {
  let lockedCount = 0;
  for (let i = 0; i < info.vertCount; i++) {
    if (!info.lockedBoundary[i]) continue;
    lockedCount++;
    expect(Math.abs(deformedPos[i * 3] - restPos[i * 3])).toBeLessThanOrEqual(eps);
    expect(Math.abs(deformedPos[i * 3 + 1] - restPos[i * 3 + 1])).toBeLessThanOrEqual(eps);
    expect(Math.abs(deformedPos[i * 3 + 2] - restPos[i * 3 + 2])).toBeLessThanOrEqual(eps);
  }
  expect(lockedCount).toBeGreaterThan(0);
}

function maxAbsDiff(a: Float32Array, b: Float32Array): number {
  let maxD = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d > maxD) maxD = d;
  }
  return maxD;
}

function positionsEqualBytes(a: Float32Array, b: Float32Array): boolean {
  if (a.length !== b.length) return false;
  const va = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const vb = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  for (let i = 0; i < va.length; i++) {
    if (va[i] !== vb[i]) return false;
  }
  return true;
}

function measureJawWidth(pos: Float32Array, rest: Float32Array): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < rest.length / 3; i++) {
    const rx = rest[i * 3];
    const ry = rest[i * 3 + 1];
    const rz = rest[i * 3 + 2];
    if (ry < -0.056 && ry > -0.092 && Math.abs(rx) > 0.032 && rz > 0.0 && rz < 0.050) {
      sum += Math.abs(pos[i * 3]);
      count++;
    }
  }
  expect(count).toBeGreaterThan(0);
  return sum / count;
}

function measureBrowProjection(pos: Float32Array, rest: Float32Array): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < rest.length / 3; i++) {
    const rx = rest[i * 3];
    const ry = rest[i * 3 + 1];
    const rz = rest[i * 3 + 2];
    if (ry > 0.008 && ry < 0.025 && Math.abs(rx) < 0.045 && rz > 0.060) {
      sum += pos[i * 3 + 2];
      count++;
    }
  }
  expect(count).toBeGreaterThan(0);
  return sum / count;
}

function measureChinWidth(pos: Float32Array, rest: Float32Array): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < rest.length / 3; i++) {
    const rx = rest[i * 3];
    const ry = rest[i * 3 + 1];
    const rz = rest[i * 3 + 2];
    if (ry < -0.092 && Math.abs(rx) > 0.004 && Math.abs(rx) < 0.032 && rz > 0.040) {
      sum += Math.abs(pos[i * 3]);
      count++;
    }
  }
  expect(count).toBeGreaterThan(0);
  return sum / count;
}

function measureRegionCentroid(
  pos: Float32Array,
  rest: Float32Array,
  predicate: (rx: number, ry: number, rz: number) => boolean,
): [number, number, number] {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let count = 0;
  for (let i = 0; i < rest.length / 3; i++) {
    const rx = rest[i * 3];
    const ry = rest[i * 3 + 1];
    const rz = rest[i * 3 + 2];
    if (predicate(rx, ry, rz)) {
      sx += pos[i * 3];
      sy += pos[i * 3 + 1];
      sz += pos[i * 3 + 2];
      count++;
    }
  }
  expect(count).toBeGreaterThan(0);
  return [sx / count, sy / count, sz / count];
}

function buildWithShape(
  pack: BlenderHeadPack,
  mode: HeadFamilyMode,
  faceShape?: FaceShapeConfig,
) {
  const params = createDefaultBlenderHeadParams();
  params.mode = mode;
  params.subdivLevel = 1;
  if (faceShape !== undefined) {
    params.faceShape = faceShape;
  }
  return buildBlenderHeadGeometry(pack, params);
}

describe('Stylized head base cage, morph archetypes, profile curves & presets', () => {
  const pack = loadRealHeadPack();
  const stylizedCage = getStylizedBaseCage(pack);
  const stylizedInfo = getFaceCageTopologyInfo(pack, 'stylized');

  describe('1. stylized base cage invariants', () => {
    it('builds exact 1,266 base verts and 1,264 base quads from blender_heads.json', () => {
      expect(stylizedCage.positions.length / 3).toBe(1266);
      expect(stylizedCage.quads.length / 4).toBe(1264);
      expect(stylizedInfo.vertCount).toBe(1266);
      expect(stylizedInfo.quadCount).toBe(1264);
    });

    it('has exact X-symmetry, finite coords, and zero degenerate/inverted quads', () => {
      assertExactXSymmetry(stylizedCage.positions, stylizedInfo, 1.5e-4);

      const built = buildWithShape(pack, 'stylized');
      expect(built.safety.safe).toBe(true);
      expect(built.safety.finite).toBe(true);
      expect(built.safety.invertedQuadIds).toHaveLength(0);
      expect(built.safety.degenerateQuadIds).toHaveLength(0);
    });

    it('produces a valid HeadSurfaceMap and all 22 resolved landmarks on-surface', () => {
      const built = buildWithShape(pack, 'stylized');
      const map = built.surfaceMap;
      expect(map.mode).toBe('stylized');
      expect(map.baseVertCount).toBe(1266);
      expect(map.baseQuadCount).toBe(1264);
      expect(map.parentQuadIds.length).toBe(map.quadCount);
      expect(map.cornerUVs.length).toBe(map.quadCount * 8);
      expect(map.triIndices.length).toBe(map.quadCount * 6);

      const { pins, validation } = resolveHeadLandmarks(built.geometry, 'stylized');
      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);
      expect(HEAD_LANDMARK_NAMES).toHaveLength(22);

      const min = built.bounds.min;
      const max = built.bounds.max;
      const pad = 0.02;
      for (const name of HEAD_LANDMARK_NAMES) {
        const pin = pins[name];
        expect(pin.valid).toBe(true);
        expect(Number.isFinite(pin.position.x)).toBe(true);
        expect(Number.isFinite(pin.position.y)).toBe(true);
        expect(Number.isFinite(pin.position.z)).toBe(true);
        expect(pin.surfacePoint.x).toBeGreaterThanOrEqual(min.x - pad);
        expect(pin.surfacePoint.x).toBeLessThanOrEqual(max.x + pad);
        expect(pin.surfacePoint.y).toBeGreaterThanOrEqual(min.y - pad);
        expect(pin.surfacePoint.y).toBeLessThanOrEqual(max.y + pad);
        expect(pin.surfacePoint.z).toBeGreaterThanOrEqual(min.z - pad);
        expect(pin.surfacePoint.z).toBeLessThanOrEqual(max.z + pad);
        expect(pin.normal.length()).toBeGreaterThan(0.9);
      }
    });
  });

  describe('2. all 5 feminine & masculine archetypes', () => {
    const deformedByArchetype = new Map<FaceArchetypeId, Float32Array>();

    for (const id of FACE_ARCHETYPE_IDS) {
      it(`${id} is deterministic, X-symmetric, boundary-locked, and safe`, () => {
        const cfg = FaceShapeConfigSchema.parse({
          version: FACE_SHAPE_VERSION,
          symmetry: true,
          archetypeWeights: { [id]: 1 },
          params: {},
        });

        const first = applyFaceMorphTargets(stylizedCage.positions, cfg, {
          info: stylizedInfo,
          restPos: stylizedCage.positions,
        });
        const second = applyFaceMorphTargets(stylizedCage.positions, cfg, {
          info: stylizedInfo,
          restPos: stylizedCage.positions,
        });

        expect(positionsEqualBytes(first, second)).toBe(true);
        expect(maxAbsDiff(first, stylizedCage.positions)).toBeGreaterThan(0.002);
        assertExactXSymmetry(first, stylizedInfo, 1.5e-4);
        assertLockedBoundaryUnchanged(stylizedCage.positions, first, stylizedInfo);

        const safety = checkMeshSafety(stylizedCage.positions, first, stylizedCage.quads);
        expect(safety.safe).toBe(true);
        expect(safety.finite).toBe(true);
        expect(safety.invertedQuadIds).toHaveLength(0);
        expect(safety.degenerateQuadIds).toHaveLength(0);

        deformedByArchetype.set(id, first);
      });
    }

    it('separates masculine and feminine silhouettes measurably', () => {
      const rest = stylizedCage.positions;
      const getMorph = (id: FaceArchetypeId) =>
        deformedByArchetype.get(id) ??
        applyFaceMorphTargets(
          rest,
          FaceShapeConfigSchema.parse({
            version: FACE_SHAPE_VERSION,
            symmetry: true,
            archetypeWeights: { [id]: 1 },
            params: {},
          }),
          { info: stylizedInfo, restPos: rest },
        );

      const chiseled = getMorph('masc_chiseled');
      const animeSharp = getMorph('fem_anime_sharp');
      const porcelain = getMorph('fem_porcelain');

      // masc_chiseled has measurably wider jaw & stronger brow projection
      expect(measureJawWidth(chiseled, rest)).toBeGreaterThan(measureJawWidth(animeSharp, rest) + 0.006);
      expect(measureJawWidth(chiseled, rest)).toBeGreaterThan(measureJawWidth(porcelain, rest) + 0.006);
      expect(measureBrowProjection(chiseled, rest)).toBeGreaterThan(measureBrowProjection(animeSharp, rest) + 0.006);
      expect(measureBrowProjection(chiseled, rest)).toBeGreaterThan(measureBrowProjection(porcelain, rest) + 0.006);

      // fem_anime_sharp has a measurably narrower chin / sharper V-taper than masc_chiseled
      expect(measureChinWidth(animeSharp, rest)).toBeLessThan(measureChinWidth(chiseled, rest) - 0.004);

      // fem_porcelain has distinct nose, lip & cranium silhouette vs masc_chiseled & fem_anime_sharp
      const nosePred = (rx: number, ry: number, rz: number) =>
        Math.abs(rx) < 0.014 && ry > -0.044 && ry < -0.018 && rz > 0.080;
      const lipPred = (rx: number, ry: number, rz: number) =>
        Math.abs(rx) < 0.022 && ry > -0.083 && ry < -0.060 && rz > 0.075;
      const craniumPred = (rx: number, ry: number, rz: number) =>
        ry > 0.020 && ry < 0.075 && Math.abs(rx) > 0.020 && rz > -0.020;

      const pNose = measureRegionCentroid(porcelain, rest, nosePred);
      const mNose = measureRegionCentroid(chiseled, rest, nosePred);
      const aNose = measureRegionCentroid(animeSharp, rest, nosePred);

      const pLip = measureRegionCentroid(porcelain, rest, lipPred);
      const mLip = measureRegionCentroid(chiseled, rest, lipPred);
      const aLip = measureRegionCentroid(animeSharp, rest, lipPred);

      const pCran = measureRegionCentroid(porcelain, rest, craniumPred);
      const mCran = measureRegionCentroid(chiseled, rest, craniumPred);

      // Porcelain nose projects less than chiseled, more than petite anime_sharp
      expect(pNose[2]).toBeLessThan(mNose[2] - 0.004);
      expect(pNose[2]).toBeGreaterThan(aNose[2] + 0.001);
      // Porcelain lips pout further forward than both chiseled and anime_sharp
      expect(pLip[2]).toBeGreaterThan(mLip[2] + 0.004);
      expect(pLip[2]).toBeGreaterThan(aLip[2] + 0.003);
      // Porcelain forehead/cranium curves further forward than chiseled
      expect(pCran[2]).toBeGreaterThan(mCran[2] + 0.002);
    });
  });

  describe('3. all 8 profileCurves', () => {
    const curveKeys: FaceProfileCurveKey[] = FACE_PROFILE_CURVE_META.map((c) => c.key);

    it('covers exactly the 8 expected profile curves', () => {
      expect(curveKeys).toEqual([
        'craniumFullness',
        'foreheadCurve',
        'nasionDepth',
        'noseProfile',
        'lipPout',
        'chinDip',
        'jawSweep',
        'neckWidth',
      ]);
    });

    for (const key of curveKeys) {
      it(`profileCurve "${key}" moves geometry cleanly while preserving symmetry, boundary & safety`, () => {
        for (const value of [-1, 1] as const) {
          const cfg = FaceShapeConfigSchema.parse({
            version: FACE_SHAPE_VERSION,
            symmetry: true,
            profileCurves: { [key]: value },
            params: {},
          });
          const out = applyFaceMorphTargets(stylizedCage.positions, cfg, {
            info: stylizedInfo,
            restPos: stylizedCage.positions,
          });
          // neckWidth operates around the locked neck-seat collar, so its unlocked displacement is ~0.69mm
          const minDisp = key === 'neckWidth' ? 0.0005 : 0.001;
          expect(maxAbsDiff(out, stylizedCage.positions)).toBeGreaterThan(minDisp);
          assertExactXSymmetry(out, stylizedInfo, 1.5e-4);
          assertLockedBoundaryUnchanged(stylizedCage.positions, out, stylizedInfo);

          const safety = checkMeshSafety(stylizedCage.positions, out, stylizedCage.quads);
          expect(safety.safe).toBe(true);
          expect(safety.finite).toBe(true);
          expect(safety.invertedQuadIds).toHaveLength(0);
          expect(safety.degenerateQuadIds).toHaveLength(0);
        }
      });
    }
  });

  describe('4. backward compatibility & new DYNAMIC_FACE_PRESETS', () => {
    it.each<HeadFamilyMode>(['generic', 'planar'])(
      'omitting archetypeWeights and profileCurves on "%s" matches empty faceShape byte-for-byte',
      (mode) => {
        const emptyCfg = FaceShapeConfigSchema.parse({
          version: FACE_SHAPE_VERSION,
          symmetry: true,
          params: {},
        });
        const zeroedCfg = FaceShapeConfigSchema.parse({
          version: FACE_SHAPE_VERSION,
          symmetry: true,
          archetypeWeights: {},
          profileCurves: {},
          params: {},
        });

        const builtOmitted = buildWithShape(pack, mode, emptyCfg);
        const builtZeroed = buildWithShape(pack, mode, zeroedCfg);
        const builtUndefined = buildWithShape(pack, mode, undefined);

        expect(positionsEqualBytes(builtOmitted.cagePositions, builtUndefined.cagePositions)).toBe(true);
        expect(positionsEqualBytes(builtZeroed.cagePositions, builtUndefined.cagePositions)).toBe(true);
        expect(builtOmitted.safety.safe).toBe(true);
      },
    );

    const newPresetIds = [
      'porcelain_doll',
      'anime_sharp',
      'noir_glow_eyes',
      'noir_grin',
      'masc_clean',
      'masc_intense',
    ] as const;

    it.each(newPresetIds)(
      'DYNAMIC_FACE_PRESETS includes valid "%s" passing FaceDocumentSchema with parts & poses',
      (presetId) => {
        const entry = DYNAMIC_FACE_PRESETS.find((p) => p.id === presetId);
        expect(entry).toBeDefined();

        const rawDoc = entry!.create();
        const parsed = FaceDocumentSchema.parse(rawDoc);
        expect(parsed.id).toBe(presetId);
        expect(parsed.parts.length).toBeGreaterThan(0);

        const partIds = new Set<string>();
        for (const part of parsed.parts) {
          expect(partIds.has(part.id)).toBe(false);
          partIds.add(part.id);
          expect(part.poses.neutral).toBeDefined();
        }
        // Referenced masks must exist on the document
        for (const part of parsed.parts) {
          for (const m of part.masks) {
            expect(parsed.masks[m.maskId]).toBeDefined();
          }
        }
      },
    );
  });
});
