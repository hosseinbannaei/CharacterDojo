import { describe, expect, it } from 'vitest';
import { RIG_SLOT_SPECS } from '../../../../../LimbMeshGenerator/src/core/rigSpecs';
import { CANONICAL_BONE_DEFS, computeBoneRestWorldPositions } from '../../rig/canonicalRig';
import { ProportionsSchema } from '../../schema/characterSchema';
import {
  BODY_REGION_IDS,
  frameDeterminant,
  mirrorPointX,
  mirrorSideId,
  resolveBodyRegionFrames,
  resolveRegionPoint,
} from '../frames';
import {
  compileBodyTriangles,
  emitLoftRingStrip,
  emitPoleFreeCap,
  emitRecessedSocket,
  ensureCCW,
  inspectCompiledGeometry,
  isSimplePolygon,
  mirrorPolygonU,
  type RawBodyTri,
  type Vec2,
  type Vec3,
} from '../kernel';

describe('body coordinate adapter & kernel', () => {
  it('builds right-handed orthonormal frames for all 19 canonical regions', () => {
    const props = ProportionsSchema.parse({});
    const frames = resolveBodyRegionFrames(props);

    for (const id of BODY_REGION_IDS) {
      const f = frames[id];
      expect(f).toBeDefined();
      expect(f.length).toBeGreaterThan(0.05);
      expect(frameDeterminant(f)).toBeCloseTo(1, 5);
      const dotAA = f.across[0] * f.along[0] + f.across[1] * f.along[1] + f.across[2] * f.along[2];
      const dotAF = f.along[0] * f.forward[0] + f.along[1] * f.forward[1] + f.along[2] * f.forward[2];
      expect(dotAA).toBeCloseTo(0, 5);
      expect(dotAF).toBeCloseTo(0, 5);
    }
  });

  it('matches canonical rig landmarks and LimbMeshGenerator canonical limb lengths', () => {
    const props = ProportionsSchema.parse({});
    const frames = resolveBodyRegionFrames(props);
    const bones = computeBoneRestWorldPositions(props);

    // Shoulder, elbow, wrist, ankle landmarks match canonical bone origins
    expect(frames['upperArm.L'].start).toEqual([bones['upperArm.L'].x, bones['upperArm.L'].y, bones['upperArm.L'].z]);
    expect(frames['lowerArm.L'].start).toEqual([bones['lowerArm.L'].x, bones['lowerArm.L'].y, bones['lowerArm.L'].z]);
    expect(frames['hand.L'].start).toEqual([bones['hand.L'].x, bones['hand.L'].y, bones['hand.L'].z]);
    expect(frames['lowerLeg.L'].end).toEqual([bones['foot.L'].x, bones['foot.L'].y, bones['foot.L'].z]);

    // Foot heel-to-toe progresses forward (+Z) and projects +Y as depth/instep axis
    expect(frames['foot.L'].end[2]).toBeGreaterThan(frames['foot.L'].start[2]);
    expect(frames['foot.L'].forward[1]).toBeGreaterThan(0.95);

    // LimbMeshGenerator canonical lengths match Dojo bone segment lengths
    const lowerArmDef = CANONICAL_BONE_DEFS.find((b) => b.name === 'lowerArm.L')!;
    const handDef = CANONICAL_BONE_DEFS.find((b) => b.name === 'hand.L')!;
    expect(frames['upperArm.L'].length).toBeCloseTo(RIG_SLOT_SPECS.upperArm.canonicalLength, 4);
    expect(frames['lowerArm.L'].length).toBeCloseTo(RIG_SLOT_SPECS.lowerArm.canonicalLength, 4);
    expect(Math.hypot(...lowerArmDef.pos)).toBeCloseTo(RIG_SLOT_SPECS.upperArm.canonicalLength, 4);
    expect(Math.hypot(...handDef.pos)).toBeCloseTo(RIG_SLOT_SPECS.lowerArm.canonicalLength, 4);
    expect(frames['upperLeg.L'].length).toBeCloseTo(RIG_SLOT_SPECS.upperLeg.canonicalLength, 4);
    expect(frames['lowerLeg.L'].length).toBeCloseTo(RIG_SLOT_SPECS.lowerLeg.canonicalLength, 4);
  });

  it('preserves character-space X-mirroring identity and outward closed mesh winding', () => {
    const props = ProportionsSchema.parse({});
    const frames = resolveBodyRegionFrames(props);
    const left = frames['lowerArm.L'];
    const right = frames[mirrorSideId('lowerArm.L')];

    // Exact reflection identity: M_x(across_L) === -across_R, M_x(along_L) === along_R, M_x(forward_L) === forward_R
    const mAcross = mirrorPointX(left.across);
    const mAlong = mirrorPointX(left.along);
    const mForward = mirrorPointX(left.forward);
    for (let i = 0; i < 3; i++) {
      expect(mAcross[i]).toBeCloseTo(-right.across[i], 5);
      expect(mAlong[i]).toBeCloseTo(right.along[i], 5);
      expect(mForward[i]).toBeCloseTo(right.forward[i], 5);
    }

    // Asymmetric thumb-side / ulna-flattened forearm contour
    const asymmetricProfile: Vec2[] = ensureCCW([
      { x: 1.0, y: 0.2 },
      { x: 0.4, y: 0.85 },
      { x: -0.65, y: 0.7 },
      { x: -1.1, y: -0.1 },
      { x: -0.5, y: -0.8 },
      { x: 0.6, y: -0.75 },
    ]);
    const mirroredProfile = mirrorPolygonU(asymmetricProfile);
    expect(isSimplePolygon(asymmetricProfile)).toBe(true);
    expect(isSimplePolygon(mirroredProfile)).toBe(true);

    const buildClosedLoft = (region: typeof left, poly: Vec2[], offsetU: number) => {
      const tris: RawBodyTri[] = [];
      const meta = { pieceId: region.id, layerId: 'base', materialRole: 'base' as const };
      const ringAt = (t: number, rw: number, rd: number): Vec3[] =>
        poly.map((p) => resolveRegionPoint(region, t, p.x * rw + offsetU, p.y * rd));
      const r0 = ringAt(0, region.neutralHalfWidthStart, region.neutralHalfDepthStart);
      const r1 = ringAt(1, region.neutralHalfWidthEnd, region.neutralHalfDepthEnd);
      const uv0 = poly.map((_, i): [number, number] => [i / poly.length, 0]);
      const uv1 = poly.map((_, i): [number, number] => [i / poly.length, 1]);
      emitLoftRingStrip(tris, r0, r1, uv0, uv1, { meta });
      emitRecessedSocket(tris, r0, [-region.along[0], -region.along[1], -region.along[2]], 0.015, 0.8, meta);
      emitPoleFreeCap(tris, r1, region.along, 0.004, true, meta);
      const compiled = compileBodyTriangles(tris, 42);
      return inspectCompiledGeometry(compiled.positions);
    };

    const leftMetrics = buildClosedLoft(left, asymmetricProfile, 0.012);
    const rightMetrics = buildClosedLoft(right, mirroredProfile, -0.012);

    expect(leftMetrics.signedVolume).toBeGreaterThan(0);
    expect(rightMetrics.signedVolume).toBeCloseTo(leftMetrics.signedVolume, 6);
    expect(leftMetrics.unpairedEdges).toBe(0);
    expect(rightMetrics.unpairedEdges).toBe(0);
    expect(leftMetrics.minTriangleArea).toBeGreaterThan(1e-7);
    expect(rightMetrics.minTriangleArea).toBeGreaterThan(1e-7);
  });

  it('rejects self-intersecting bowtie polygons', () => {
    const bowtie: Vec2[] = [
      { x: -1, y: -1 },
      { x: 1, y: 1 },
      { x: -1, y: 1 },
      { x: 1, y: -1 },
    ];
    expect(isSimplePolygon(bowtie)).toBe(false);
  });
});
