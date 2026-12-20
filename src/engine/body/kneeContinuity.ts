import {
  CANONICAL_BONES,
} from '../schema/characterSchema';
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
import { ANKLE_BLEND_SPAN, emitSculptedBareFootChain } from './footGeometry';

export type KneeContinuityMode = 'none' | 'left' | 'right' | 'both';

export interface BodyCompileOptions {
  /** Opt-in experimental knee continuity (default: 'none'). */
  continuousKnees?: KneeContinuityMode;
}

export const KNEE_BLEND_SPAN = 0.15;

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

export function isKneeSideEnabled(
  side: 'L' | 'R',
  options?: BodyCompileOptions,
): boolean {
  const mode = options?.continuousKnees ?? 'none';
  if (mode === 'both') return true;
  if (mode === 'left') return side === 'L';
  if (mode === 'right') return side === 'R';
  return false;
}

export function canBuildContinuousKneeLeg(
  recipe: BodyGuideRecipe,
  side: 'L' | 'R',
  options?: BodyCompileOptions,
): boolean {
  if (!isKneeSideEnabled(side, options)) return false;
  if (recipe.dollArms) return false;
  if (Object.values(recipe.regions).some((r) => r?.fracture?.enabled)) return false;
  const upper = recipe.regions[`upperLeg.${side}`];
  const lower = recipe.regions[`lowerLeg.${side}`];
  if (!upper || !lower) return false;
  const kneeJoint = recipe.joints[`lowerLeg.${side}`];
  if (kneeJoint?.mode === 'ballCup') return false;
  return true;
}

export interface ContinuousKneePartResult {
  regionId: BodyRegionId;
  slot: string;
  bone: `upperLeg.${'L' | 'R'}`;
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
 * Compiles `upperLeg.<side>` and `lowerLeg.<side>` as one continuous welded mesh
 * with a 3-ring knee transition, normalized 2-bone LBS weights, and no internal caps.
 */
export function buildContinuousKneeLeg(
  recipe: BodyGuideRecipe,
  frames: Record<BodyRegionId, RegionFrame>,
  side: 'L' | 'R',
  options?: { sculptedBareFoot?: boolean },
): ContinuousKneePartResult {
  const upperId: BodyRegionId = `upperLeg.${side}`;
  const lowerId: BodyRegionId = `lowerLeg.${side}`;
  const footId: BodyRegionId = `foot.${side}`;
  const upper = recipe.regions[upperId]!;
  const lower = recipe.regions[lowerId]!;
  const upperFrame = frames[upperId];
  const lowerFrame = frames[lowerId];
  const includeBareFoot = Boolean(options?.sculptedBareFoot && frames[footId]);

  const upperPolyLen = upper.sections[upper.sections.length - 1]?.polygon.length ?? 8;
  const lowerPolyLen = lower.sections[0]?.polygon.length ?? 8;
  const ringVertCount = Math.max(upperPolyLen, lowerPolyLen, 3);

  const tProxGuard = 1 - KNEE_BLEND_SPAN;
  const tDistGuard = KNEE_BLEND_SPAN;
  const minSectionGap = 0.04;

  // Collect upperLeg sections from hip (0) to proximal guard loop (1 - span)
  const upperSamples: SampledSection[] = [sampleSectionAt(upper.sections, 0)];
  for (const s of upper.sections) {
    if (s.t > 1e-4 && s.t < tProxGuard - minSectionGap) {
      upperSamples.push(sampleSectionAt(upper.sections, s.t));
    }
  }
  upperSamples.push({ ...sampleSectionAt(upper.sections, tProxGuard), t: tProxGuard });

  // Collect lowerLeg sections from distal guard loop (span) to ankle (1), or to ankle blend guard if bare foot is welded
  const lowerEndT = includeBareFoot ? 1 - ANKLE_BLEND_SPAN : 1;
  const lowerSamples: SampledSection[] = [{ ...sampleSectionAt(lower.sections, tDistGuard), t: tDistGuard }];
  for (const s of lower.sections) {
    if (s.t > tDistGuard + minSectionGap && s.t < lowerEndT - minSectionGap) {
      lowerSamples.push(sampleSectionAt(lower.sections, s.t));
    }
  }
  lowerSamples.push({ ...sampleSectionAt(lower.sections, lowerEndT), t: lowerEndT });

  const upperRings = upperSamples.map((s) => buildRingPoints(upperFrame, s, ringVertCount));
  const lowerRingsRaw = lowerSamples.map((s) => buildRingPoints(lowerFrame, s, ringVertCount));

  // Build compatible hinge ring at the knee pivot by averaging upper(t=1) and lower(t=0)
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

  // Subtle anterior patella projection on the hinge loop to counter LBS volume loss on deep bends
  const hingePts: Vec3[] = upperEndRing.pts.map((up, i) => {
    const lo = lowerStartPts[i];
    const mx = (up[0] + lo[0]) * 0.5;
    const my = (up[1] + lo[1]) * 0.5;
    const mz = (up[2] + lo[2]) * 0.5;
    const rx = mx - hingeCenter[0];
    const ry = my - hingeCenter[1];
    const rz = mz - hingeCenter[2];
    const rLen = Math.hypot(rx, ry, rz) || 1;
    const fwdDot = (rx * fwd[0] + ry * fwd[1] + rz * fwd[2]) / rLen;
    const patellaBias = fwdDot > 0.15 ? fwdDot * 0.06 * hingeHalfD : 0;
    return [
      mx + fwd[0] * patellaBias,
      my + fwd[1] * patellaBias,
      mz + fwd[2] * patellaBias,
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

  // Proximal (hip) cap only — NO internal cap at knee
  const hipJoint = recipe.joints[upperId];
  const negUpperAlong: Vec3 = [-upperFrame.along[0], -upperFrame.along[1], -upperFrame.along[2]];
  if (hipJoint?.mode === 'ballCup' && hipJoint.owner === 'parent') {
    const r = Math.min(allRings[0].halfW, allRings[0].halfD);
    emitRecessedSocket(tris, allRings[0].pts, negUpperAlong, r * hipJoint.recess, hipJoint.inset, meta);
  } else if (upper.capStart === 'recessed') {
    const r = Math.min(allRings[0].halfW, allRings[0].halfD);
    emitRecessedSocket(tris, allRings[0].pts, negUpperAlong, r * 0.25, 0.82, meta);
  } else {
    emitPoleFreeCap(tris, allRings[0].pts, negUpperAlong, upper.capStart === 'flat' ? 0 : 0.005, upper.capStart === 'flat', meta);
  }

  if (hipJoint?.mode === 'ballCup' && hipJoint.owner === 'child') {
    const r = Math.min(allRings[0].halfW, allRings[0].halfD) * hipJoint.sizeRatio;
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

  // Distal (ankle) treatment: either weld sculpted bare foot or close ankle cap
  const lastRing = allRings[allRings.length - 1];
  const ankleJoint = recipe.joints[`foot.${side}`];
  let bareFootWeights: Array<{ key: string; lowerWeight: number; footWeight: number }> = [];
  if (includeBareFoot) {
    const footExt = emitSculptedBareFootChain({
      side,
      lowerLegFrame: lowerFrame,
      lowerLegSections: lower.sections,
      footFrame: frames[footId],
      proxShinRing: lastRing.pts,
      proxShinUv: lastRing.uvs,
      meta,
    });
    tris.push(...footExt.tris);
    bareFootWeights = footExt.weights;
  } else if (ankleJoint?.mode === 'ballCup' && ankleJoint.owner === 'child') {
    const r = Math.min(lastRing.halfW, lastRing.halfD);
    emitRecessedSocket(tris, lastRing.pts, lowerFrame.along, r * ankleJoint.recess, ankleJoint.inset, meta);
  } else if (lower.capEnd === 'recessed') {
    const r = Math.min(lastRing.halfW, lastRing.halfD);
    emitRecessedSocket(tris, lastRing.pts, lowerFrame.along, r * 0.25, 0.82, meta);
  } else {
    emitPoleFreeCap(tris, lastRing.pts, lowerFrame.along, lower.capEnd === 'flat' ? 0 : 0.005, lower.capEnd === 'flat', meta);
  }

  if (!includeBareFoot && ankleJoint?.mode === 'ballCup' && ankleJoint.owner === 'parent') {
    const r = Math.min(lastRing.halfW, lastRing.halfD) * ankleJoint.sizeRatio;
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

  // Build position->weight lookup (every ring & cap pole has unique 3D coordinates)
  const weightLookup = new Map<string, [number, number, number]>();
  for (const ring of allRings) {
    for (const p of ring.pts) {
      weightLookup.set(keyFor(p), [ring.upperWeight, ring.lowerWeight, 0]);
    }
  }
  for (const bw of bareFootWeights) {
    weightLookup.set(bw.key, [0, bw.lowerWeight, bw.footWeight]);
  }
  // Also register any cap vertices (recessed/poleFree cap centers) to their end's weight
  const firstTriCount = tris.length;
  const creaseAngle = Math.max(upper.creaseAngleDeg, lower.creaseAngleDeg, includeBareFoot ? 54 : 0);
  const compiled = compileBodyTriangles(tris, creaseAngle);
  const metrics = inspectCompiledGeometry(compiled.positions);

  const upperBoneIdx = CANONICAL_BONES.indexOf(upperId);
  const lowerBoneIdx = CANONICAL_BONES.indexOf(lowerId);
  const footBoneIdx = CANONICAL_BONES.indexOf(footId);
  const vertexCount = firstTriCount * 3;
  const skinIndices = new Uint16Array(vertexCount * 4);
  const skinWeights = new Float32Array(vertexCount * 4);

  const hipMidY = (allRings[0].center[1] + lastRing.center[1]) * 0.5;
  for (let i = 0; i < firstTriCount; i++) {
    const tri = tris[i];
    const corners: Vec3[] = [tri.a, tri.b, tri.c];
    for (let k = 0; k < 3; k++) {
      const vi = i * 3 + k;
      const p = corners[k];
      const found = weightLookup.get(keyFor(p));
      const [uw, lw, fw] = found ?? (includeBareFoot && p[1] < 0.09 ? [0, 0, 1] : p[1] >= hipMidY ? [1, 0, 0] : [0, 1, 0]);
      const pairs: Array<[number, number]> = [];
      if (uw > 1e-6) pairs.push([upperBoneIdx, uw]);
      if (lw > 1e-6) pairs.push([lowerBoneIdx, lw]);
      if (fw > 1e-6) pairs.push([footBoneIdx, fw]);
      const sum = pairs.reduce((acc, item) => acc + item[1], 0) || 1;
      for (let slotIdx = 0; slotIdx < Math.min(4, pairs.length); slotIdx++) {
        skinIndices[vi * 4 + slotIdx] = pairs[slotIdx][0];
        skinWeights[vi * 4 + slotIdx] = pairs[slotIdx][1] / sum;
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
