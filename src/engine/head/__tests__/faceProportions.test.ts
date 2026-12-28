import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildBlenderHeadGeometry,
  createDefaultBlenderHeadParams,
  type BlenderHeadPack,
} from '../blenderHeadRuntime';
import {
  applySoftVertexDelta,
  checkMeshSafety,
  getFaceCageTopologyInfo,
  measureFaceProportions,
  setSingleVertexDelta,
  validateFaceVertexEdits,
} from '../faceCageTopology';
import {
  createDefaultFaceShapeConfig,
  createNeutralFaceShapeParams,
  FACE_SHAPE_VERSION,
  FaceShapeConfigSchema,
  FaceShapeParamsSchema,
  MAX_VERTEX_DELTA_METERS,
  TopologyVertexEditsSchema,
  type FaceShapeConfig,
  type FaceShapeParams,
} from '../faceShapeSchema';
import {
  blendFaceShapeParams,
  createFaceTemplateConfig,
  createFaceTemplateProject,
  FACE_TEMPLATES,
  getFaceTemplate,
} from '../faceTemplates';
import {
  resolveHeadLandmarks,
  type HeadFamilyMode,
} from '../headLandmarks';
import { bindFaceDocumentToHeadLandmarks } from '../../face/dynamicFaceLandmarks';
import { createVesperComicFaceDoc } from '../../face/dynamicFacePresets';
import { CharacterProjectV1Schema } from '../../schema/characterSchema';
import { createVesperAnatomyProject } from '../../anatomy/vesperPreset';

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

function makeConfig(
  mode: HeadFamilyMode,
  patch?: Partial<{
    balance: Partial<FaceShapeParams['balance']>;
    eyes: Partial<FaceShapeParams['eyes']>;
    nose: Partial<FaceShapeParams['nose']>;
    mouth: Partial<FaceShapeParams['mouth']>;
    structure: Partial<FaceShapeParams['structure']>;
    ears: Partial<FaceShapeParams['ears']>;
  }>,
  extra?: Partial<FaceShapeConfig>,
): FaceShapeConfig {
  const base = createNeutralFaceShapeParams();
  const params = FaceShapeParamsSchema.parse({
    balance: { ...base.balance, ...patch?.balance },
    eyes: { ...base.eyes, ...patch?.eyes },
    nose: { ...base.nose, ...patch?.nose },
    mouth: { ...base.mouth, ...patch?.mouth },
    structure: { ...base.structure, ...patch?.structure },
    ears: { ...base.ears, ...patch?.ears },
  });
  return FaceShapeConfigSchema.parse({
    version: FACE_SHAPE_VERSION,
    symmetry: true,
    params,
    ...extra,
  });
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

function earMaxAbsX(pos: Float32Array): number {
  let maxX = 0;
  for (let i = 0; i < pos.length / 3; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    if (Math.abs(x) > 0.064 && y > -0.055 && y < 0.025 && z > -0.044 && z < 0.016) {
      maxX = Math.max(maxX, Math.abs(x));
    }
  }
  return maxX;
}

function jawMaxAbsX(pos: Float32Array): number {
  let maxX = 0;
  for (let i = 0; i < pos.length / 3; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    if (z > 0.005 && y > -0.095 && y < -0.056) {
      maxX = Math.max(maxX, Math.abs(x));
    }
  }
  return maxX;
}

function alarXSpan(pos: Float32Array): number {
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < pos.length / 3; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    if (z > 0.075 && Math.abs(x) < 0.025 && Math.abs(x) > 0.005 && y > -0.055 && y < -0.036) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
    }
  }
  return maxX - minX;
}

function maxZ(pos: Float32Array): number {
  let mz = -Infinity;
  for (let i = 0; i < pos.length / 3; i++) {
    mz = Math.max(mz, pos[i * 3 + 2]);
  }
  return mz;
}

function headHeight(pos: Float32Array): number {
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.length / 3; i++) {
    const y = pos[i * 3 + 1];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return maxY - minY;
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

describe('Face proportion authoring system', () => {
  const pack = loadRealHeadPack();
  const modes: HeadFamilyMode[] = ['generic', 'planar'];

  describe('1. Schema & backwards compatibility', () => {
    it('accepts omitted faceShape and produces byte-identical vertices to legacy build', () => {
      const legacyProj = createVesperAnatomyProject({ id: 'legacy_test', name: 'Legacy' });
      if (legacyProj.anatomy?.head) {
        delete legacyProj.anatomy.head.faceShape;
      }
      const parsed = CharacterProjectV1Schema.parse(legacyProj);
      expect(parsed.anatomy?.head?.faceShape).toBeUndefined();

      for (const mode of modes) {
        const withoutShape = buildWithShape(pack, mode, undefined);
        const withNeutral = buildWithShape(pack, mode, createDefaultFaceShapeConfig());
        expect(positionsEqualBytes(withoutShape.cagePositions, withNeutral.cagePositions)).toBe(true);
        const posA = withoutShape.geometry.getAttribute('position').array as Float32Array;
        const posB = withNeutral.geometry.getAttribute('position').array as Float32Array;
        expect(positionsEqualBytes(posA, posB)).toBe(true);
      }
    });

    it('rejects duplicate vertex IDs, out-of-range deltas/IDs, and non-finite deltas', () => {
      const sig = getFaceCageTopologyInfo(pack, 'generic').topologySignature;

      // Duplicate vertexId
      const dup = TopologyVertexEditsSchema.safeParse({
        mode: 'generic',
        topologySignature: sig,
        deltas: [
          { vertexId: 10, dx: 0.001, dy: 0, dz: 0 },
          { vertexId: 10, dx: 0.002, dy: 0, dz: 0 },
        ],
      });
      expect(dup.success).toBe(false);

      // Out-of-range vertexId
      const badId = TopologyVertexEditsSchema.safeParse({
        mode: 'generic',
        topologySignature: sig,
        deltas: [{ vertexId: 318, dx: 0, dy: 0, dz: 0 }],
      });
      expect(badId.success).toBe(false);

      // Out-of-range delta meters
      const badRange = TopologyVertexEditsSchema.safeParse({
        mode: 'generic',
        topologySignature: sig,
        deltas: [{ vertexId: 10, dx: MAX_VERTEX_DELTA_METERS + 0.01, dy: 0, dz: 0 }],
      });
      expect(badRange.success).toBe(false);

      // Non-finite delta
      const nonFinite = TopologyVertexEditsSchema.safeParse({
        mode: 'generic',
        topologySignature: sig,
        deltas: [{ vertexId: 10, dx: Number.NaN, dy: 0, dz: Number.POSITIVE_INFINITY }],
      });
      expect(nonFinite.success).toBe(false);
    });
  });

  describe('2. Topology & mirror partners', () => {
    for (const mode of modes) {
      it(`verifies 318 verts, exact involution, 32 centerline verts, and locked boundary on ${mode}`, () => {
        const info = getFaceCageTopologyInfo(pack, mode);
        expect(info.vertCount).toBe(318);
        expect(info.mirrorPartner.length).toBe(318);

        let centerlineCount = 0;
        let lockedCount = 0;
        for (let i = 0; i < info.vertCount; i++) {
          const p = info.mirrorPartner[i];
          expect(info.mirrorPartner[p]).toBe(i);
          if (info.isCenterline[i] === 1) centerlineCount++;
          if (info.lockedBoundary[i] === 1) lockedCount++;
        }
        expect(centerlineCount).toBe(32);
        expect(lockedCount).toBeGreaterThan(0);
        expect(info.verticesByRegion.neck_locked.length).toBe(lockedCount);
      });
    }
  });

  describe('3. Monotonic regional operator sweeps & risk pair safety', () => {
    for (const mode of modes) {
      it(`sweeps key regional axes monotonically with zero inverted quads on ${mode}`, () => {
        const evalAxis = (
          patch: (v: number) => Parameters<typeof makeConfig>[1],
          measure: (built: ReturnType<typeof buildWithShape>, pins: ReturnType<typeof resolveHeadLandmarks>['pins']) => number,
        ) => {
          const vals = [-1, 0, 1].map((v) => {
            const built = buildWithShape(pack, mode, makeConfig(mode, patch(v)));
            expect(built.safety.finite).toBe(true);
            expect(built.safety.invertedQuadIds).toEqual([]);
            const { pins } = resolveHeadLandmarks(built.geometry, mode);
            return measure(built, pins);
          });
          return vals;
        };

        // nose.tipProjection increases max Z monotonically
        const [nzMin, nz0, nzMax] = evalAxis(
          (v) => ({ nose: { tipProjection: v } }),
          (b) => maxZ(b.cagePositions),
        );
        expect(nzMin).toBeLessThan(nz0);
        expect(nz0).toBeLessThan(nzMax);

        // nose.wingWidth increases alar X span independently of tipProjection
        const [nwMin, nw0, nwMax] = evalAxis(
          (v) => ({ nose: { wingWidth: v } }),
          (b) => alarXSpan(b.cagePositions),
        );
        expect(nwMin).toBeLessThan(nw0);
        expect(nw0).toBeLessThan(nwMax);
        const tipMaxWingZero = maxZ(buildWithShape(pack, mode, makeConfig(mode, { nose: { tipProjection: 1, wingWidth: 0 } })).cagePositions);
        const tipMaxWingMax = maxZ(buildWithShape(pack, mode, makeConfig(mode, { nose: { tipProjection: 1, wingWidth: 1 } })).cagePositions);
        expect(Math.abs(tipMaxWingMax - tipMaxWingZero)).toBeLessThan(0.002);

        // mouth.width increases lip span
        const [mwMin, mw0, mwMax] = evalAxis(
          (v) => ({ mouth: { width: v } }),
          (_b, pins) => Math.abs(pins.mouth_corner_r.surfacePoint.x - pins.mouth_corner_l.surfacePoint.x),
        );
        expect(mwMin).toBeLessThan(mw0);
        expect(mw0).toBeLessThan(mwMax);

        // mouth.positionY shifts mouth Y monotonically
        const [myMin, my0, myMax] = evalAxis(
          (v) => ({ mouth: { positionY: v } }),
          (_b, pins) => pins.mouth_center.surfacePoint.y,
        );
        expect(myMin).toBeLessThan(my0);
        expect(my0).toBeLessThan(myMax);

        // eyes.spacing increases inter-eye X gap
        const [esMin, es0, esMax] = evalAxis(
          (v) => ({ eyes: { spacing: v } }),
          (_b, pins) => Math.abs(pins.eye_r_inner.surfacePoint.x - pins.eye_l_inner.surfacePoint.x),
        );
        expect(esMin).toBeLessThan(es0);
        expect(es0).toBeLessThan(esMax);

        // eyes.apertureHeight increases vertical lid opening
        const [eaMin, ea0, eaMax] = evalAxis(
          (v) => ({ eyes: { apertureHeight: v } }),
          (_b, pins) => Math.abs(pins.eye_r_upper.surfacePoint.y - pins.eye_r_lower.surfacePoint.y),
        );
        expect(eaMin).toBeLessThan(ea0);
        expect(ea0).toBeLessThan(eaMax);

        // balance.faceLength increases head height
        const [flMin, fl0, flMax] = evalAxis(
          (v) => ({ balance: { faceLength: v } }),
          (b) => headHeight(b.cagePositions),
        );
        expect(flMin).toBeLessThan(fl0);
        expect(fl0).toBeLessThan(flMax);

        // structure.jawWidth increases jaw width
        const [jwMin, jw0, jwMax] = evalAxis(
          (v) => ({ structure: { jawWidth: v } }),
          (b) => jawMaxAbsX(b.cagePositions),
        );
        expect(jwMin).toBeLessThan(jw0);
        expect(jw0).toBeLessThan(jwMax);

        // ears.outwardAngle increases ear X span
        const [eoMin, eo0, eoMax] = evalAxis(
          (v) => ({ ears: { outwardAngle: v } }),
          (b) => earMaxAbsX(b.cagePositions),
        );
        expect(eoMin).toBeLessThan(eo0);
        expect(eo0).toBeLessThan(eoMax);
      });

      it(`produces zero inverted quads on combined risk pairs on ${mode}`, () => {
        const info = getFaceCageTopologyInfo(pack, mode);
        const riskConfigs: FaceShapeConfig[] = [
          // max nose projection + min midfaceHeight
          makeConfig(mode, { nose: { tipProjection: 1 }, balance: { midfaceHeight: -1 } }),
          // max mouth width + min chinHeight
          makeConfig(mode, { mouth: { width: 1 }, structure: { chinHeight: -1 } }),
          // max eye apertureHeight + min eye spacing
          makeConfig(mode, { eyes: { apertureHeight: 1, spacing: -1 } }),
          // max jaw width + cheek volume + vertex delta
          makeConfig(
            mode,
            { structure: { jawWidth: 1, cheekVolume: 1 } },
            {
              vertexEdits: {
                [mode]: {
                  version: FACE_SHAPE_VERSION,
                  mode,
                  topologySignature: info.topologySignature,
                  units: 'meters',
                  space: 'head_local',
                  deltas: [{ vertexId: 277, dx: 0, dy: 0.004, dz: 0.006 }],
                },
              },
            },
          ),
        ];

        for (const cfg of riskConfigs) {
          const built = buildWithShape(pack, mode, cfg);
          const safety = checkMeshSafety(info.restPositions, built.cagePositions, info.baseQuads);
          expect(safety.finite).toBe(true);
          expect(safety.invertedQuadIds.length).toBe(0);
        }
      });
    }
  });

  describe('4. Direct vertex editing', () => {
    it('moves nose tip (277), mouth (10/153), and eyelid (39/55) geometry and bound 2D face artwork', () => {
      const mode: HeadFamilyMode = 'generic';
      const info = getFaceCageTopologyInfo(pack, mode);
      const restBuilt = buildWithShape(pack, mode, createDefaultFaceShapeConfig());
      const restPins = resolveHeadLandmarks(restBuilt.geometry, mode).pins;
      const baseDoc = createVesperComicFaceDoc();

      const cases = [
        {
          label: 'nose tip',
          vertexId: 277,
          delta: { dx: 0.004, dy: 0.006, dz: 0.008 },
          checkDiag: (diag: ReturnType<typeof bindFaceDocumentToHeadLandmarks>['diagnostics'], docBefore: typeof baseDoc, docAfter: typeof baseDoc) => {
            const nBefore = docBefore.parts.find((p) => p.role === 'nose' || p.id === 'vesper_nose');
            const nAfter = docAfter.parts.find((p) => p.role === 'nose' || p.id === 'vesper_nose');
            expect(nBefore && nAfter).toBeTruthy();
            const moved = Math.hypot(
              nAfter!.poses.neutral.transform.position[0] - nBefore!.poses.neutral.transform.position[0],
              nAfter!.poses.neutral.transform.position[1] - nBefore!.poses.neutral.transform.position[1],
            );
            expect(moved).toBeGreaterThan(0);
            expect(diag.appliedPartIds.length).toBeGreaterThan(0);
          },
        },
        {
          label: 'mouth',
          vertexId: 10,
          delta: { dx: 0.002, dy: 0.006, dz: 0.004 },
          checkDiag: (diag: ReturnType<typeof bindFaceDocumentToHeadLandmarks>['diagnostics']) => {
            expect(Math.hypot(diag.mouthDeltaFace[0], diag.mouthDeltaFace[1]) + Math.abs(diag.mouthFullnessMul - 1) + Math.abs(diag.mouthWidthMul - 1)).toBeGreaterThan(0);
          },
        },
        {
          label: 'eyelid',
          vertexId: 39,
          delta: { dx: 0.002, dy: 0.006, dz: 0.003 },
          checkDiag: (diag: ReturnType<typeof bindFaceDocumentToHeadLandmarks>['diagnostics']) => {
            const eyeMoved =
              Math.hypot(diag.eyeDeltaFace.l[0], diag.eyeDeltaFace.l[1]) +
              Math.hypot(diag.eyeDeltaFace.r[0], diag.eyeDeltaFace.r[1]) +
              Math.abs(diag.eyeScale.l[0] - 1) +
              Math.abs(diag.eyeScale.r[0] - 1) +
              Math.abs(diag.eyeScale.l[1] - 1) +
              Math.abs(diag.eyeScale.r[1] - 1);
            expect(eyeMoved).toBeGreaterThan(0);
          },
        },
      ];

      for (const c of cases) {
        const deltas = setSingleVertexDelta([], c.vertexId, c.delta, info, true);
        const cfg = makeConfig(mode, undefined, {
          vertexEdits: {
            [mode]: {
              version: FACE_SHAPE_VERSION,
              mode,
              topologySignature: info.topologySignature,
              units: 'meters',
              space: 'head_local',
              deltas,
            },
          },
        });
        const built = buildWithShape(pack, mode, cfg);
        expect(built.appliedDeltaCount).toBeGreaterThan(0);

        const o = c.vertexId * 3;
        const disp = Math.hypot(
          built.cagePositions[o] - restBuilt.cagePositions[o],
          built.cagePositions[o + 1] - restBuilt.cagePositions[o + 1],
          built.cagePositions[o + 2] - restBuilt.cagePositions[o + 2],
        );
        expect(disp).toBeGreaterThan(0.001);

        const activePins = resolveHeadLandmarks(built.geometry, mode).pins;
        const bound = bindFaceDocumentToHeadLandmarks(baseDoc, activePins, restPins);
        c.checkDiag(bound.diagnostics, baseDoc, bound.document);
      }
    });

    it('mirrors partner with negated dx when symmetry is ON and edits single side when OFF', () => {
      const info = getFaceCageTopologyInfo(pack, 'generic');
      const vid = 153;
      const partner = info.mirrorPartner[vid];
      expect(partner).not.toBe(vid);

      const symOn = setSingleVertexDelta([], vid, { dx: 0.005, dy: 0.002, dz: 0.003 }, info, true);
      expect(symOn.length).toBe(2);
      const dSelf = symOn.find((d) => d.vertexId === vid)!;
      const dPartner = symOn.find((d) => d.vertexId === partner)!;
      expect(dPartner.dx).toBeCloseTo(-dSelf.dx, 6);
      expect(dPartner.dy).toBeCloseTo(dSelf.dy, 6);
      expect(dPartner.dz).toBeCloseTo(dSelf.dz, 6);

      const symOff = setSingleVertexDelta([], vid, { dx: 0.005, dy: 0.002, dz: 0.003 }, info, false);
      expect(symOff.length).toBe(1);
      expect(symOff[0].vertexId).toBe(vid);
    });

    it('propagates soft selection radius smoothly to neighbors', () => {
      const info = getFaceCageTopologyInfo(pack, 'generic');
      const vid = 277;
      const hard = applySoftVertexDelta([], [vid], { dx: 0, dy: 0.004, dz: 0.006 }, {
        info,
        currentPositions: info.restPositions,
        symmetry: false,
        softRadiusMeters: 0,
      });
      expect(hard.length).toBe(1);

      const soft = applySoftVertexDelta([], [vid], { dx: 0, dy: 0.004, dz: 0.006 }, {
        info,
        currentPositions: info.restPositions,
        symmetry: false,
        softRadiusMeters: 0.025,
      });
      expect(soft.length).toBeGreaterThan(1);
      const center = soft.find((d) => d.vertexId === vid)!;
      expect(center.dz).toBeCloseTo(0.006, 6);
      for (const d of soft) {
        if (d.vertexId === vid) continue;
        expect(Math.abs(d.dz)).toBeLessThanOrEqual(0.006);
        expect(Math.abs(d.dz)).toBeGreaterThan(0);
      }
    });

    it('ignores locked boundary vertex deltas with a warning', () => {
      const info = getFaceCageTopologyInfo(pack, 'generic');
      const lockedId = info.verticesByRegion.neck_locked[0];
      expect(lockedId).toBeDefined();

      const val = validateFaceVertexEdits(
        {
          version: FACE_SHAPE_VERSION,
          mode: 'generic',
          topologySignature: info.topologySignature,
          units: 'meters',
          space: 'head_local',
          deltas: [{ vertexId: lockedId, dx: 0.005, dy: 0.005, dz: 0.005 }],
        },
        info,
      );
      expect(val.compatible).toBe(true);
      expect(val.acceptedDeltas.length).toBe(0);
      expect(val.warnings.some((w) => w.toLowerCase().includes('locked'))).toBe(true);
    });

    it('returns compatible=false and leaves geometry unmodified on mismatched topologySignature', () => {
      const mode: HeadFamilyMode = 'generic';
      const info = getFaceCageTopologyInfo(pack, mode);
      const mismatchedEdits = {
        version: FACE_SHAPE_VERSION,
        mode,
        topologySignature: 'mismatched_sig_v999',
        units: 'meters' as const,
        space: 'head_local' as const,
        deltas: [{ vertexId: 277, dx: 0.005, dy: 0.005, dz: 0.01 }],
      };

      const val = validateFaceVertexEdits(mismatchedEdits, info);
      expect(val.compatible).toBe(false);
      expect(val.acceptedDeltas.length).toBe(0);

      const baseBuilt = buildWithShape(pack, mode, createDefaultFaceShapeConfig());
      const badBuilt = buildWithShape(pack, mode, makeConfig(mode, undefined, { vertexEdits: { [mode]: mismatchedEdits } }));
      expect(badBuilt.appliedDeltaCount).toBe(0);
      expect(badBuilt.editWarnings.length).toBeGreaterThan(0);
      expect(positionsEqualBytes(baseBuilt.cagePositions, badBuilt.cagePositions)).toBe(true);
    });
  });

  describe('5. Three original templates & reversible blend', () => {
    it('evaluates all three templates safely with measurably distinct proportions on generic and planar', () => {
      const ids = FACE_TEMPLATES.map((t) => t.id);
      expect(ids).toEqual(['vesper_neutral', 'long_angular', 'compact_wide_eyed']);

      for (const mode of modes) {
        const metricsById: Record<string, ReturnType<typeof measureFaceProportions>> = {};
        for (const tpl of FACE_TEMPLATES) {
          const built = buildWithShape(pack, mode, createFaceTemplateConfig(tpl.id));
          expect(built.safety.finite).toBe(true);
          expect(built.safety.invertedQuadIds).toEqual([]);
          const { pins } = resolveHeadLandmarks(built.geometry, mode);
          metricsById[tpl.id] = measureFaceProportions(built.cagePositions, pins);
        }

        const longA = metricsById.long_angular;
        const compact = metricsById.compact_wide_eyed;
        expect(longA.faceHeightToWidth).toBeGreaterThan(compact.faceHeightToWidth);
        expect(compact.eyeHeightToEyeWidth).toBeGreaterThan(longA.eyeHeightToEyeWidth);
        expect(compact.innerEyeGapToFaceWidth).toBeGreaterThan(longA.innerEyeGapToFaceWidth);
      }
    });

    it('blends template params reversibly at t=0, t=1, and t=0.5 midpoint', () => {
      const a = getFaceTemplate('long_angular').params;
      const b = getFaceTemplate('compact_wide_eyed').params;

      expect(blendFaceShapeParams(a, b, 0)).toEqual(a);
      expect(blendFaceShapeParams(a, b, 1)).toEqual(b);

      const mid = blendFaceShapeParams(a, b, 0.5);
      expect(mid.balance.faceLength).toBeCloseTo((a.balance.faceLength + b.balance.faceLength) * 0.5, 4);
      expect(mid.eyes.apertureHeight).toBeCloseTo((a.eyes.apertureHeight + b.eyes.apertureHeight) * 0.5, 4);
      expect(mid.nose.tipProjection).toBeCloseTo((a.nose.tipProjection + b.nose.tipProjection) * 0.5, 4);
      expect(mid.mouth.width).toBeCloseTo((a.mouth.width + b.mouth.width) * 0.5, 4);
      expect(mid.structure.jawWidth).toBeCloseTo((a.structure.jawWidth + b.structure.jawWidth) * 0.5, 4);
      expect(mid.ears.outwardAngle).toBeCloseTo((a.ears.outwardAngle + b.ears.outwardAngle) * 0.5, 4);
    });
  });

  describe('6. JSON round-trip', () => {
    for (const mode of modes) {
      it(`preserves templateId, symmetry, params, and vertexEdits for ${mode}`, () => {
        const info = getFaceCageTopologyInfo(pack, mode);
        const proj = createFaceTemplateProject('long_angular', { headMode: mode });
        proj.anatomy!.head!.faceShape = {
          ...proj.anatomy!.head!.faceShape!,
          symmetry: false,
          vertexEdits: {
            [mode]: {
              version: FACE_SHAPE_VERSION,
              mode,
              topologySignature: info.topologySignature,
              units: 'meters',
              space: 'head_local',
              deltas: [{ vertexId: 277, dx: 0.002, dy: -0.001, dz: 0.005 }],
            },
          },
        };

        const roundTripped = CharacterProjectV1Schema.parse(JSON.parse(JSON.stringify(proj)));
        const origShape = proj.anatomy!.head!.faceShape!;
        const rtShape = roundTripped.anatomy!.head!.faceShape!;

        expect(rtShape.templateId).toBe(origShape.templateId);
        expect(rtShape.symmetry).toBe(false);
        expect(rtShape.params).toEqual(origShape.params);
        expect(rtShape.vertexEdits?.[mode]).toEqual(origShape.vertexEdits?.[mode]);
      });
    }
  });
});
