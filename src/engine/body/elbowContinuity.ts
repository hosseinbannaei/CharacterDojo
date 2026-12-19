import { CANONICAL_BONES } from '../schema/characterSchema';
import type { BodyRegionId, RegionFrame } from './frames';
import {
  compileBodyTriangles,
  emitJointBall,
  emitLoftRingStrip,
  emitPoleFreeCap,
  emitRecessedSocket,
  inspectCompiledGeometry,
  resampleClosedPolygon,
  type BodyMaterialRole,
  type RawBodyTri,
  type TriMeta,
  type UV,
  type Vec2,
  type Vec3,
} from './kernel';
import type { BodyGuideRecipe, BodySection } from './recipe';

export type ElbowContinuityMode = 'none' | 'left' | 'right' | 'both';

export interface ElbowCompileOptions {
  /** Opt-in experimental elbow continuity (default: 'none'). */
  continuousElbows?: ElbowContinuityMode;
}

/**
 * Blend span expressed as a fraction of each arm segment (`upperArm` ~0.26m, `lowerArm` ~0.23m).
 * 0.16 stays proximal to the brachioradialis peak at t=0.22 while giving ~7.8cm total blend span.
 */
export const ELBOW_BLEND_SPAN = 0.16;

interface SampledSection {
  t: number;
  widthRatio: number;
  depthRatio: number;
  offsetU: number;
  offsetV: number;
  rollDeg: number;
  polygon: Vec2[];
  creaseEdges: Set<number>;
}

interface RingWithWeights {
  pts: Vec3[];
  center: Vec3;
  halfW: number;
  halfD: number;
  uvs: UV[];
  creaseEdges: Set<number>;
  upperWeight: number;
  lowerWeight: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function keyFor(p: Vec3): string {
  return `${Math.round(p[0] * 1e4)}|${Math.round(p[1] * 1e4)}|${Math.round(p[2] * 1e4)}`;
}

function sampleSectionAt(sections: BodySection[], t: number): SampledSection {
  if (t <= sections[0].t) {
    const s = sections[0];
    return {
      t: s.t,
      widthRatio: s.widthRatio,
      depthRatio: s.depthRatio,
      offsetU: s.offsetU,
      offsetV: s.offsetV,
      rollDeg: s.rollDeg,
      polygon: s.polygon,
      creaseEdges: new Set(s.creaseEdges),
    };
  }
  const last = sections[sections.length - 1];
  if (t >= last.t) {
    return {
      t: last.t,
      widthRatio: last.widthRatio,
      depthRatio: last.depthRatio,
      offsetU: last.offsetU,
      offsetV: last.offsetV,
      rollDeg: last.rollDeg,
      polygon: last.polygon,
      creaseEdges: new Set(last.creaseEdges),
    };
  }
  for (let i = 0; i < sections.length - 1; i++) {
    const a = sections[i];
    const b = sections[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = Math.max(1e-6, b.t - a.t);
      const alpha = (t - a.t) / span;
      const polyA = a.polygon;
      const polyB = b.polygon.length === polyA.length ? b.polygon : resampleClosedPolygon(b.polygon, polyA.length);
      return {
        t,
        widthRatio: lerp(a.widthRatio, b.widthRatio, alpha),
        depthRatio: lerp(a.depthRatio, b.depthRatio, alpha),
        offsetU: lerp(a.offsetU, b.offsetU, alpha),
        offsetV: lerp(a.offsetV, b.offsetV, alpha),
        rollDeg: lerp(a.rollDeg, b.rollDeg, alpha),
        polygon: polyA.map((p, idx) => ({
          x: lerp(p.x, polyB[idx].x, alpha),
          y: lerp(p.y, polyB[idx].y, alpha),
        })),
        creaseEdges: alpha < 0.5 ? new Set(a.creaseEdges) : new Set(b.creaseEdges),
      };
    }
  }
  return sampleSectionAt(sections, last.t);
}

function buildRingPoints(
  frame: RegionFrame,
  sec: SampledSection,
  targetCount: number,
): { pts: Vec3[]; center: Vec3; halfW: number; halfD: number } {
  const poly = sec.polygon.length === targetCount ? sec.polygon : resampleClosedPolygon(sec.polygon, targetCount);
  const neutralW = lerp(frame.neutralHalfWidthStart, frame.neutralHalfWidthEnd, sec.t);
  const neutralD = lerp(frame.neutralHalfDepthStart, frame.neutralHalfDepthEnd, sec.t);
  const halfW = neutralW * sec.widthRatio;
  const halfD = neutralD * sec.depthRatio;
  const offU = neutralW * sec.offsetU;
  const offV = neutralD * sec.offsetV;
  const rad = (sec.rollDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const clampT = Math.max(0, Math.min(1, sec.t));
  const cx = frame.start[0] + (frame.end[0] - frame.start[0]) * clampT;
  const cy = frame.start[1] + (frame.end[1] - frame.start[1]) * clampT;
  const cz = frame.start[2] + (frame.end[2] - frame.start[2]) * clampT;

  const pts = poly.map((p): Vec3 => {
    const lx = p.x * halfW;
    const ly = p.y * halfD;
    const u = lx * cos - ly * sin + offU;
    const v = lx * sin + ly * cos + offV;
    return [
      cx + frame.across[0] * u + frame.forward[0] * v,
      cy + frame.across[1] * u + frame.forward[1] * v,
      cz + frame.across[2] * u + frame.forward[2] * v,
    ];
  });

  const center: Vec3 = [
    cx + frame.across[0] * offU + frame.forward[0] * offV,
    cy + frame.across[1] * offU + frame.forward[1] * offV,
    cz + frame.across[2] * offU + frame.forward[2] * offV,
  ];
  return { pts, center, halfW, halfD };
}

function makeUvRow(n: number, v: number): UV[] {
  const row: UV[] = [];
  for (let i = 0; i < n; i++) {
    row.push([i / n, v]);
  }
  return row;
}

function findBestCyclicShift(refPts: Vec3[], candidatePts: Vec3[]): number {
  const n = refPts.length;
  if (candidatePts.length !== n || n === 0) return 0;
  let bestShift = 0;
  let bestDist = Infinity;
  for (let shift = 0; shift < n; shift++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const a = refPts[i];
      const b = candidatePts[(i + shift) % n];
      const dx = a[0] - b[0];
      const dy = a[1] - b[1];
      const dz = a[2] - b[2];
      sum += dx * dx + dy * dy + dz * dz;
    }
    if (sum < bestDist) {
      bestDist = sum;
      bestShift = shift;
    }
  }
  return bestShift;
}

function rotateArray<T>(arr: T[], shift: number): T[] {
  const n = arr.length;
  if (n === 0 || shift % n === 0) return arr;
  const s = ((shift % n) + n) % n;
  return [...arr.slice(s), ...arr.slice(0, s)];
}

export function isElbowSideEnabled(
  side: 'L' | 'R',
  options?: ElbowCompileOptions,
): boolean {
  const mode = options?.continuousElbows ?? 'none';
  if (mode === 'both') return true;
  if (mode === 'left') return side === 'L';
  if (mode === 'right') return side === 'R';
  return false;
}

export function canBuildContinuousElbowArm(
  recipe: BodyGuideRecipe,
  side: 'L' | 'R',
  options?: ElbowCompileOptions,
): boolean {
  if (!isElbowSideEnabled(side, options)) return false;
  if (recipe.dollArms) return false;
  if (Object.values(recipe.regions).some((r) => r?.fracture?.enabled)) return false;
  const upper = recipe.regions[`upperArm.${side}`];
  const lower = recipe.regions[`lowerArm.${side}`];
  if (!upper || !lower) return false;
  const elbowJoint = recipe.joints[`lowerArm.${side}`];
  if (elbowJoint?.mode === 'ballCup') return false;
  return true;
}

export interface ContinuousElbowPartResult {
  regionId: BodyRegionId;
  slot: string;
  bone: `upperArm.${'L' | 'R'}`;
  layerId: string;
  pieceId: string;
  materialRole: BodyMaterialRole;
  positions: Float32Array;
  normals: Float32Array;
  outlineNormals: Float32Array;
  uvs: Float32Array;
  skinIndices: Uint16Array;
  skinWeights: Float32Array;
  accentTris: RawBodyTri[];
  diagnostics: {
    triangleCount: number;
    signedVolume: number;
    unpairedEdges: number;
    minTriangleArea: number;
  };
}

/**
 * Compiles `upperArm.<side>` and `lowerArm.<side>` as one continuous welded mesh
 * with a 3-ring elbow transition, posterior olecranon outer-bend bias, normalized
 * 2-bone LBS weights, preserved deltoid dome, and no internal elbow caps.
 * Shoulders and hands remain separate.
 */
export function buildContinuousElbowArm(
  recipe: BodyGuideRecipe,
  frames: Record<BodyRegionId, RegionFrame>,
  side: 'L' | 'R',
): ContinuousElbowPartResult {
  const upperId: BodyRegionId = `upperArm.${side}`;
  const lowerId: BodyRegionId = `lowerArm.${side}`;
  const upper = recipe.regions[upperId]!;
  const lower = recipe.regions[lowerId]!;
  const upperFrame = frames[upperId];
  const lowerFrame = frames[lowerId];

  const upperPolyLen = upper.sections[upper.sections.length - 1]?.polygon.length ?? 8;
  const lowerPolyLen = lower.sections[0]?.polygon.length ?? 8;
  const ringVertCount = Math.max(upperPolyLen, lowerPolyLen, 3);

  const tProxGuard = 1 - ELBOW_BLEND_SPAN;
  const tDistGuard = ELBOW_BLEND_SPAN;
  const minSectionGap = 0.04;

  // Collect upperArm sections from shoulder (0) to proximal guard loop (1 - span)
  const upperSamples: SampledSection[] = [sampleSectionAt(upper.sections, 0)];
  for (const s of upper.sections) {
    if (s.t > 1e-4 && s.t < tProxGuard - minSectionGap) {
      upperSamples.push(sampleSectionAt(upper.sections, s.t));
    }
  }
  upperSamples.push({ ...sampleSectionAt(upper.sections, tProxGuard), t: tProxGuard });

  // Collect lowerArm sections from distal guard loop (span) to wrist (1)
  const lowerSamples: SampledSection[] = [{ ...sampleSectionAt(lower.sections, tDistGuard), t: tDistGuard }];
  for (const s of lower.sections) {
    if (s.t > tDistGuard + minSectionGap && s.t < 1 - 1e-4) {
      lowerSamples.push(sampleSectionAt(lower.sections, s.t));
    }
  }
  lowerSamples.push(sampleSectionAt(lower.sections, 1));

  const upperRings = upperSamples.map((s) => buildRingPoints(upperFrame, s, ringVertCount));
  const lowerRingsRaw = lowerSamples.map((s) => buildRingPoints(lowerFrame, s, ringVertCount));

  // Build compatible hinge ring at the elbow pivot by averaging upper(t=1) and lower(t=0)
  const upperEndRing = buildRingPoints(upperFrame, sampleSectionAt(upper.sections, 1), ringVertCount);
  const lowerStartRingRaw = buildRingPoints(lowerFrame, sampleSectionAt(lower.sections, 0), ringVertCount);
  const lowerShift = findBestCyclicShift(upperEndRing.pts, lowerStartRingRaw.pts);

  const lowerRings = lowerRingsRaw.map((r) => ({
    ...r,
    pts: rotateArray(r.pts, lowerShift),
  }));
  const lowerStartPts = rotateArray(lowerStartRingRaw.pts, lowerShift);

  const hingeCenter: Vec3 = [
    (upperEndRing.center[0] + lowerStartRingRaw.center[0]) * 0.5,
    (upperEndRing.center[1] + lowerStartRingRaw.center[1]) * 0.5,
    (upperEndRing.center[2] + lowerStartRingRaw.center[2]) * 0.5,
  ];
  const hingeHalfW = (upperEndRing.halfW + lowerStartRingRaw.halfW) * 0.5;
  const hingeHalfD = (upperEndRing.halfD + lowerStartRingRaw.halfD) * 0.5;
  const fwd = upperFrame.forward;

  // Elbow flexes anteriorly (+forward via negative X rotation), so the outer-bend
  // extension side is posterior (-forward). Subtle olecranon projection counters LBS volume collapse.
  const hingePts: Vec3[] = upperEndRing.pts.map((up, i) => {
    const lo = lowerStartPts[i];
    const mx = (up[0] + lo[0]) * 0.5;
    const my = (up[1] + lo[1]) * 0.5;
    const mz = (up[2] + lo[2]) * 0.5;
    const rx = mx - hingeCenter[0];
    const ry = my - hingeCenter[1];
    const rz = mz - hingeCenter[2];
    const rLen = Math.hypot(rx, ry, rz) || 1;
    const backDot = -(rx * fwd[0] + ry * fwd[1] + rz * fwd[2]) / rLen;
    const olecranonBias = backDot > 0.15 ? backDot * 0.06 * hingeHalfD : 0;
    return [
      mx - fwd[0] * olecranonBias,
      my - fwd[1] * olecranonBias,
      mz - fwd[2] * olecranonBias,
    ];
  });

  const allRings: RingWithWeights[] = [];
  for (let i = 0; i < upperRings.length; i++) {
    const isProxGuard = i === upperRings.length - 1;
    const sec = upperSamples[i];
    allRings.push({
      pts: upperRings[i].pts,
      center: upperRings[i].center,
      halfW: upperRings[i].halfW,
      halfD: upperRings[i].halfD,
      uvs: makeUvRow(ringVertCount, sec.t * 0.5),
      creaseEdges: sec.creaseEdges,
      upperWeight: isProxGuard ? 0.85 : 1.0,
      lowerWeight: isProxGuard ? 0.15 : 0.0,
    });
  }

  allRings.push({
    pts: hingePts,
    center: hingeCenter,
    halfW: hingeHalfW,
    halfD: hingeHalfD,
    uvs: makeUvRow(ringVertCount, 0.5),
    creaseEdges: new Set(),
    upperWeight: 0.5,
    lowerWeight: 0.5,
  });

  for (let i = 0; i < lowerRings.length; i++) {
    const isDistGuard = i === 0;
    const sec = lowerSamples[i];
    allRings.push({
      pts: lowerRings[i].pts,
      center: lowerRings[i].center,
      halfW: lowerRings[i].halfW,
      halfD: lowerRings[i].halfD,
      uvs: makeUvRow(ringVertCount, 0.5 + sec.t * 0.5),
      creaseEdges: sec.creaseEdges,
      upperWeight: isDistGuard ? 0.15 : 0.0,
      lowerWeight: isDistGuard ? 0.85 : 1.0,
    });
  }

  const tris: RawBodyTri[] = [];
  const accentTris: RawBodyTri[] = [];
  const meta: TriMeta = { pieceId: upperId, layerId: 'base', materialRole: 'base' };

  for (let i = 0; i < allRings.length - 1; i++) {
    emitLoftRingStrip(tris, allRings[i].pts, allRings[i + 1].pts, allRings[i].uvs, allRings[i + 1].uvs, {
      diagonal: upper.diagonal,
      creaseEdges: allRings[i].creaseEdges,
      meta,
    });
  }

  // Proximal (shoulder) cap only — preserve deltoid dome over shoulder pivot; NO internal cap at elbow
  const shoulderJoint = recipe.joints[upperId];
  const negUpperAlong: Vec3 = [-upperFrame.along[0], -upperFrame.along[1], -upperFrame.along[2]];
  const extraUpperPts: Vec3[] = [];
  if (shoulderJoint?.mode === 'ballCup' && shoulderJoint.owner === 'parent') {
    const r = Math.min(allRings[0].halfW, allRings[0].halfD);
    emitRecessedSocket(tris, allRings[0].pts, negUpperAlong, r * shoulderJoint.recess, shoulderJoint.inset, meta);
  } else if (upper.capStart === 'recessed') {
    const r = Math.min(allRings[0].halfW, allRings[0].halfD);
    emitRecessedSocket(tris, allRings[0].pts, negUpperAlong, r * 0.25, 0.82, meta);
  } else if (upper.capStart !== 'flat') {
    // Match compiler.ts rounded deltoid dome so the separate shoulder connection is identical to baseline
    const basePts = allRings[0].pts;
    const nPts = basePts.length;
    const center: Vec3 = [0, 0, 0];
    for (const p of basePts) {
      center[0] += p[0];
      center[1] += p[1];
      center[2] += p[2];
    }
    center[0] /= nPts;
    center[1] /= nPts;
    center[2] /= nPts;
    const r = Math.min(allRings[0].halfW, allRings[0].halfD);
    const makeDomeRing = (radialScale: number, axialOffset: number): Vec3[] =>
      basePts.map((p) => [
        center[0] + (p[0] - center[0]) * radialScale + negUpperAlong[0] * axialOffset,
        center[1] + (p[1] - center[1]) * radialScale + negUpperAlong[1] * axialOffset,
        center[2] + (p[2] - center[2]) * radialScale + negUpperAlong[2] * axialOffset,
      ]);
    const domeMid = makeDomeRing(0.78, r * 0.36);
    const domeTop = makeDomeRing(0.44, r * 0.62);
    const uv0 = allRings[0].uvs;
    emitLoftRingStrip(tris, domeTop, domeMid, uv0, uv0, { diagonal: upper.diagonal, meta });
    emitLoftRingStrip(tris, domeMid, basePts, uv0, uv0, { diagonal: upper.diagonal, meta });
    emitPoleFreeCap(tris, domeTop, negUpperAlong, 0.004, false, meta);
    extraUpperPts.push(...domeMid, ...domeTop);
  } else {
    emitPoleFreeCap(tris, allRings[0].pts, negUpperAlong, 0, true, meta);
  }

  if (shoulderJoint?.mode === 'ballCup' && shoulderJoint.owner === 'child') {
    const r = Math.min(allRings[0].halfW, allRings[0].halfD) * shoulderJoint.sizeRatio;
    emitJointBall(
      accentTris,
      upperFrame.start,
      upperFrame.across,
      upperFrame.along,
      upperFrame.forward,
      r,
      r,
      r * 0.96,
      { pieceId: `${upperId}.jointBall`, layerId: 'base', materialRole: 'accent' },
    );
  }

  // Distal (wrist) cap only — preserve hand.<side> wrist interface; NO internal cap at elbow
  const lastRing = allRings[allRings.length - 1];
  const wristJoint = recipe.joints[`hand.${side}`];
  if (wristJoint?.mode === 'ballCup' && wristJoint.owner === 'child') {
    const r = Math.min(lastRing.halfW, lastRing.halfD);
    emitRecessedSocket(tris, lastRing.pts, lowerFrame.along, r * wristJoint.recess, wristJoint.inset, meta);
  } else if (lower.capEnd === 'recessed') {
    const r = Math.min(lastRing.halfW, lastRing.halfD);
    emitRecessedSocket(tris, lastRing.pts, lowerFrame.along, r * 0.25, 0.82, meta);
  } else {
    emitPoleFreeCap(tris, lastRing.pts, lowerFrame.along, lower.capEnd === 'flat' ? 0 : 0.005, lower.capEnd === 'flat', meta);
  }

  if (wristJoint?.mode === 'ballCup' && wristJoint.owner === 'parent') {
    const r = Math.min(lastRing.halfW, lastRing.halfD) * wristJoint.sizeRatio;
    emitJointBall(
      accentTris,
      lowerFrame.end,
      lowerFrame.across,
      lowerFrame.along,
      lowerFrame.forward,
      r,
      r,
      r * 0.96,
      { pieceId: `${lowerId}.jointBall`, layerId: 'base', materialRole: 'accent' },
    );
  }

  // Build position->weight lookup (every ring & dome ring has unique 3D coordinates)
  const weightLookup = new Map<string, [number, number]>();
  for (const ring of allRings) {
    for (const p of ring.pts) {
      weightLookup.set(keyFor(p), [ring.upperWeight, ring.lowerWeight]);
    }
  }
  for (const p of extraUpperPts) {
    weightLookup.set(keyFor(p), [1, 0]);
  }

  const firstTriCount = tris.length;
  const creaseAngle = Math.max(upper.creaseAngleDeg, lower.creaseAngleDeg);
  const compiled = compileBodyTriangles(tris, creaseAngle);
  const metrics = inspectCompiledGeometry(compiled.positions);

  const upperBoneIdx = CANONICAL_BONES.indexOf(upperId);
  const lowerBoneIdx = CANONICAL_BONES.indexOf(lowerId);
  const vertexCount = firstTriCount * 3;
  const skinIndices = new Uint16Array(vertexCount * 4);
  const skinWeights = new Float32Array(vertexCount * 4);

  // Fallback for cap pole/socket center vertices: project along shoulder->wrist axis
  const armAxis: Vec3 = [
    lowerFrame.end[0] - upperFrame.start[0],
    lowerFrame.end[1] - upperFrame.start[1],
    lowerFrame.end[2] - upperFrame.start[2],
  ];
  const armMid: Vec3 = [
    (upperFrame.start[0] + lowerFrame.end[0]) * 0.5,
    (upperFrame.start[1] + lowerFrame.end[1]) * 0.5,
    (upperFrame.start[2] + lowerFrame.end[2]) * 0.5,
  ];

  for (let i = 0; i < firstTriCount; i++) {
    const tri = tris[i];
    const corners: Vec3[] = [tri.a, tri.b, tri.c];
    for (let k = 0; k < 3; k++) {
      const vi = i * 3 + k;
      const p = corners[k];
      const found = weightLookup.get(keyFor(p));
      const dotMid =
        (p[0] - armMid[0]) * armAxis[0] +
        (p[1] - armMid[1]) * armAxis[1] +
        (p[2] - armMid[2]) * armAxis[2];
      const [uw, lw] = found ?? (dotMid <= 0 ? [1, 0] : [0, 1]);
      if (lw <= 1e-6) {
        skinIndices[vi * 4] = upperBoneIdx;
        skinWeights[vi * 4] = 1;
      } else if (uw <= 1e-6) {
        skinIndices[vi * 4] = lowerBoneIdx;
        skinWeights[vi * 4] = 1;
      } else {
        const sum = uw + lw;
        skinIndices[vi * 4] = upperBoneIdx;
        skinIndices[vi * 4 + 1] = lowerBoneIdx;
        skinWeights[vi * 4] = uw / sum;
        skinWeights[vi * 4 + 1] = lw / sum;
      }
    }
  }

  return {
    regionId: upperId,
    slot: upperFrame.slot,
    bone: upperId,
    layerId: 'base',
    pieceId: upperId,
    materialRole: 'base',
    positions: compiled.positions,
    normals: compiled.normals,
    outlineNormals: compiled.outlineNormals,
    uvs: compiled.uvs,
    skinIndices,
    skinWeights,
    accentTris,
    diagnostics: {
      triangleCount: compiled.triangleCount,
      ...metrics,
    },
  };
}
