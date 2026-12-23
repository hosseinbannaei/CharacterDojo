import * as THREE from 'three';
import {
  BODY_REGION_IDS,
  resolveBodyRegionFrames,
  resolveRegionPoint,
  type BodyJointId,
  type BodyRegionId,
  type RegionFrame,
} from './frames';
import {
  compileBodyTriangles,
  emitJointBall,
  emitLoftRingStrip,
  emitPoleFreeCap,
  emitRecessedSocket,
  inspectCompiledGeometry,
  type BodyMaterialRole,
  type RawBodyTri,
  type TriMeta,
  type UV,
  type Vec2,
  type Vec3,
} from './kernel';
import { emitProceduralHandPiece } from './handGeometry';
import {
  buildContinuousKneeLeg,
  canBuildContinuousKneeLeg,
  type BodyCompileOptions as KneeBodyCompileOptions,
  type KneeContinuityMode,
} from './kneeContinuity';
import {
  buildContinuousElbowArm,
  canBuildContinuousElbowArm,
  type ElbowContinuityMode,
} from './elbowContinuity';
import {
  buildContinuousShinAndBareFoot,
  buildSculptedBootFoot,
  canUseSculptedFoot,
} from './footGeometry';
import type { BodyGuideRecipe, BodyMotifKind, BodyOverlay, BodyRegionRecipe, BodySection } from './recipe';
import type { CanonicalBoneName, ProceduralBody, ProportionsConfig } from '../schema/characterSchema';

export interface BodyCompileOptions extends KneeBodyCompileOptions {
  /** Opt-in experimental elbow continuity (default: 'none'). */
  continuousElbows?: ElbowContinuityMode;
  /** Opt-in sculpted anatomical feet, boots, and ankle continuity on authored human presets (default: false). */
  sculptedFeet?: boolean;
}

export type { ElbowContinuityMode, KneeContinuityMode };

export interface CompiledBodyMotif {
  kind: BodyMotifKind;
  valueA: string;
  valueB: string;
  scale: number;
}

export interface CompiledBodyPart {
  regionId: BodyRegionId;
  slot: string;
  bone: CanonicalBoneName;
  layerId: string;
  pieceId: string;
  materialRole: BodyMaterialRole;
  hasInteriorGroup?: boolean;
  geometry: THREE.BufferGeometry;
  skinIndices?: Uint16Array;
  skinWeights?: Float32Array;
  motif?: CompiledBodyMotif;
  diagnostics: {
    triangleCount: number;
    signedVolume: number;
    unpairedEdges: number;
    minTriangleArea: number;
  };
}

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

const REGION_DISTAL_JOINT: Partial<Record<BodyRegionId, BodyJointId>> = {
  'shoulder.L': 'upperArm.L',
  'shoulder.R': 'upperArm.R',
  'upperArm.L': 'lowerArm.L',
  'upperArm.R': 'lowerArm.R',
  'lowerArm.L': 'hand.L',
  'lowerArm.R': 'hand.R',
  'upperLeg.L': 'lowerLeg.L',
  'upperLeg.R': 'lowerLeg.R',
  'lowerLeg.L': 'foot.L',
  'lowerLeg.R': 'foot.R',
};

const REGION_PROXIMAL_JOINT: Partial<Record<BodyRegionId, BodyJointId>> = {
  'upperArm.L': 'upperArm.L',
  'upperArm.R': 'upperArm.R',
  'lowerArm.L': 'lowerArm.L',
  'lowerArm.R': 'lowerArm.R',
  'hand.L': 'hand.L',
  'hand.R': 'hand.R',
  'upperLeg.L': 'upperLeg.L',
  'upperLeg.R': 'upperLeg.R',
  'lowerLeg.L': 'lowerLeg.L',
  'lowerLeg.R': 'lowerLeg.R',
  'foot.L': 'foot.L',
  'foot.R': 'foot.R',
};

export function resolveRegionPointUnclamped(
  frame: RegionFrame,
  t: number,
  uMeters: number,
  vMeters: number,
): Vec3 {
  const cx = frame.start[0] + (frame.end[0] - frame.start[0]) * t;
  const cy = frame.start[1] + (frame.end[1] - frame.start[1]) * t;
  const cz = frame.start[2] + (frame.end[2] - frame.start[2]) * t;
  return [
    cx + frame.across[0] * uMeters + frame.forward[0] * vMeters,
    cy + frame.across[1] * uMeters + frame.forward[1] * vMeters,
    cz + frame.across[2] * uMeters + frame.forward[2] * vMeters,
  ];
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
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
      return {
        t,
        widthRatio: lerp(a.widthRatio, b.widthRatio, alpha),
        depthRatio: lerp(a.depthRatio, b.depthRatio, alpha),
        offsetU: lerp(a.offsetU, b.offsetU, alpha),
        offsetV: lerp(a.offsetV, b.offsetV, alpha),
        rollDeg: lerp(a.rollDeg, b.rollDeg, alpha),
        polygon: a.polygon.map((p, idx) => ({
          x: lerp(p.x, b.polygon[idx].x, alpha),
          y: lerp(p.y, b.polygon[idx].y, alpha),
        })),
        creaseEdges: alpha < 0.5 ? new Set(a.creaseEdges) : new Set(b.creaseEdges),
      };
    }
  }
  return sampleSectionAt(sections, last.t);
}

function collectSampleRange(sections: BodySection[], tStart: number, tEnd: number): SampledSection[] {
  const out: SampledSection[] = [{ ...sampleSectionAt(sections, tStart), t: tStart }];
  for (const s of sections) {
    if (s.t > tStart + 1e-4 && s.t < tEnd - 1e-4) {
      out.push(sampleSectionAt(sections, s.t));
    }
  }
  out.push({ ...sampleSectionAt(sections, tEnd), t: tEnd });
  return out;
}

function buildRingPoints(
  frame: RegionFrame,
  sec: SampledSection,
  extraOutsetMeters = 0,
  extraScale = 1,
  extraTwistDeg = 0,
): { pts: Vec3[]; center: Vec3; halfW: number; halfD: number } {
  const neutralW = lerp(frame.neutralHalfWidthStart, frame.neutralHalfWidthEnd, sec.t);
  const neutralD = lerp(frame.neutralHalfDepthStart, frame.neutralHalfDepthEnd, sec.t);
  const halfW = neutralW * sec.widthRatio * extraScale;
  const halfD = neutralD * sec.depthRatio * extraScale;
  const offU = neutralW * sec.offsetU;
  const offV = neutralD * sec.offsetV;
  const rad = ((sec.rollDeg + extraTwistDeg) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const pts = sec.polygon.map((p) => {
    const lx = p.x * halfW;
    const ly = p.y * halfD;
    const rx = lx * cos - ly * sin;
    const ry = lx * sin + ly * cos;
    const len = Math.hypot(rx, ry) || 1;
    const u = rx + (rx / len) * extraOutsetMeters + offU;
    const v = ry + (ry / len) * extraOutsetMeters + offV;
    return resolveRegionPoint(frame, sec.t, u, v);
  });

  const center = resolveRegionPoint(frame, sec.t, offU, offV);
  return { pts, center, halfW, halfD };
}

function makeUvRow(n: number, v: number): UV[] {
  // Shift seam by half-turn so u=0/1 wraps on the less-focal medial/inner edge
  const row: UV[] = [];
  for (let i = 0; i < n; i++) {
    row.push([i / n, v]);
  }
  return row;
}

function toThreeGeometry(tris: RawBodyTri[], creaseAngleDeg: number): {
  geometry: THREE.BufferGeometry;
  diagnostics: CompiledBodyPart['diagnostics'];
} {
  const compiled = compileBodyTriangles(tris, creaseAngleDeg);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(compiled.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(compiled.normals, 3));
  geometry.setAttribute('_outlineNormal', new THREE.Float32BufferAttribute(compiled.outlineNormals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(compiled.uvs, 2));
  const metrics = inspectCompiledGeometry(compiled.positions);
  return {
    geometry,
    diagnostics: {
      triangleCount: compiled.triangleCount,
      ...metrics,
    },
  };
}

function emitBaseLoftPiece(
  frame: RegionFrame,
  region: BodyRegionRecipe,
  recipe: BodyGuideRecipe,
  tStart: number,
  tEnd: number,
  pieceId: string,
  materialRole: BodyMaterialRole,
  twistOffsetDeg = 0,
): RawBodyTri[] {
  const tris: RawBodyTri[] = [];
  const meta: TriMeta = { pieceId, layerId: 'base', materialRole };
  const samples = collectSampleRange(region.sections, tStart, tEnd);
  const rings = samples.map((s) => buildRingPoints(frame, s, 0, 1, twistOffsetDeg * (s.t - tStart)));
  const uvs = samples.map((s) => makeUvRow(s.polygon.length, (s.t - tStart) / Math.max(1e-5, tEnd - tStart)));

  const proxJointId = tStart <= 0.01 ? REGION_PROXIMAL_JOINT[region.id] : undefined;
  const distJointId = tEnd >= 0.99 ? REGION_DISTAL_JOINT[region.id] : undefined;
  const proxJoint = proxJointId ? recipe.joints[proxJointId] : undefined;
  const distJoint = distJointId ? recipe.joints[distJointId] : undefined;

  if ((region.id === 'hand.L' || region.id === 'hand.R') && tStart <= 0.01 && tEnd >= 0.99) {
    const handTris = emitProceduralHandPiece({
      frame,
      region,
      handMode: recipe.handMode,
      proxJoint,
      meta,
    });
    if (proxJoint?.mode === 'ballCup' && proxJoint.owner === 'child') {
      const r = Math.min(rings[0].halfW, rings[0].halfD) * proxJoint.sizeRatio;
      emitJointBall(
        handTris,
        frame.start,
        frame.across,
        frame.along,
        frame.forward,
        r,
        r,
        r * 0.96,
        { pieceId: `${region.id}.jointBall`, layerId: 'base', materialRole: 'accent' },
      );
    }
    return handTris;
  }

  for (let i = 0; i < rings.length - 1; i++) {
    emitLoftRingStrip(tris, rings[i].pts, rings[i + 1].pts, uvs[i], uvs[i + 1], {
      diagonal: region.diagonal,
      creaseEdges: samples[i].creaseEdges,
      meta,
    });
  }

  const negAlong: Vec3 = [-frame.along[0], -frame.along[1], -frame.along[2]];

  // Proximal end treatment
  if (tStart > 0.01) {
    emitPoleFreeCap(tris, rings[0].pts, negAlong, 0.002, true, { ...meta, materialRole: 'interior' });
  } else if (proxJoint?.mode === 'ballCup' && proxJoint.owner === 'parent') {
    const r = Math.min(rings[0].halfW, rings[0].halfD);
    emitRecessedSocket(tris, rings[0].pts, negAlong, r * proxJoint.recess, proxJoint.inset, meta);
  } else if (region.capStart === 'recessed') {
    const r = Math.min(rings[0].halfW, rings[0].halfD);
    emitRecessedSocket(tris, rings[0].pts, negAlong, r * 0.25, 0.82, meta);
  } else if ((region.id === 'upperArm.L' || region.id === 'upperArm.R') && region.capStart !== 'flat') {
    // Smooth rounded deltoid dome over the shoulder pivot so seam-jointed arms
    // flow continuously out of the shoulder without a flat octagonal top shelf.
    const basePts = rings[0].pts;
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
    const r = Math.min(rings[0].halfW, rings[0].halfD);
    const makeDomeRing = (radialScale: number, axialOffset: number): Vec3[] =>
      basePts.map((p) => [
        center[0] + (p[0] - center[0]) * radialScale + negAlong[0] * axialOffset,
        center[1] + (p[1] - center[1]) * radialScale + negAlong[1] * axialOffset,
        center[2] + (p[2] - center[2]) * radialScale + negAlong[2] * axialOffset,
      ]);
    const domeMid = makeDomeRing(0.78, r * 0.36);
    const domeTop = makeDomeRing(0.44, r * 0.62);
    const uv0 = uvs[0];
    emitLoftRingStrip(tris, domeTop, domeMid, uv0, uv0, { diagonal: region.diagonal, meta });
    emitLoftRingStrip(tris, domeMid, basePts, uv0, uv0, { diagonal: region.diagonal, meta });
    emitPoleFreeCap(tris, domeTop, negAlong, 0.004, false, meta);
  } else {
    emitPoleFreeCap(tris, rings[0].pts, negAlong, region.capStart === 'flat' ? 0 : 0.005, region.capStart === 'flat', meta);
  }

  // Distal end treatment
  const lastRing = rings[rings.length - 1];
  if (tEnd < 0.99) {
    emitPoleFreeCap(tris, lastRing.pts, frame.along, 0.002, true, { ...meta, materialRole: 'interior' });
  } else if (distJoint?.mode === 'ballCup' && distJoint.owner === 'child') {
    const r = Math.min(lastRing.halfW, lastRing.halfD);
    emitRecessedSocket(tris, lastRing.pts, frame.along, r * distJoint.recess, distJoint.inset, meta);
  } else if (region.capEnd === 'recessed') {
    const r = Math.min(lastRing.halfW, lastRing.halfD);
    emitRecessedSocket(tris, lastRing.pts, frame.along, r * 0.25, 0.82, meta);
  } else {
    emitPoleFreeCap(tris, lastRing.pts, frame.along, region.capEnd === 'flat' ? 0 : 0.005, region.capEnd === 'flat', meta);
  }

  // Emit joint ball owned explicitly by this region (no duplicate ownership)
  if (distJoint?.mode === 'ballCup' && distJoint.owner === 'parent' && tEnd >= 0.99) {
    const r = Math.min(lastRing.halfW, lastRing.halfD) * distJoint.sizeRatio;
    emitJointBall(
      tris,
      frame.end,
      frame.across,
      frame.along,
      frame.forward,
      r,
      r,
      r * 0.96,
      { pieceId: `${region.id}.jointBall`, layerId: 'base', materialRole: 'accent' },
    );
  }
  if (proxJoint?.mode === 'ballCup' && proxJoint.owner === 'child' && tStart <= 0.01) {
    const r = Math.min(rings[0].halfW, rings[0].halfD) * proxJoint.sizeRatio;
    emitJointBall(
      tris,
      frame.start,
      frame.across,
      frame.along,
      frame.forward,
      r,
      r,
      r * 0.96,
      { pieceId: `${region.id}.jointBall`, layerId: 'base', materialRole: 'accent' },
    );
  }

  return tris;
}

function buildOverlayGeometry(
  frame: RegionFrame,
  region: BodyRegionRecipe,
  overlay: BodyOverlay,
  stackClearance: number,
): RawBodyTri[] {
  const tris: RawBodyTri[] = [];
  const meta: TriMeta = {
    pieceId: `${region.id}.${overlay.id}`,
    layerId: overlay.id,
    materialRole: overlay.type === 'addon' ? 'accent' : 'overlay',
  };
  const negAlong: Vec3 = [-frame.along[0], -frame.along[1], -frame.along[2]];

  if (region.id === 'pelvis' && overlay.type === 'cuff') {
    // Flared pleated skirt from waist/hip crest down over upper thighs
    const topSec = sampleSectionAt(region.sections, overlay.tEnd);
    const topRing = buildRingPoints(frame, topSec, stackClearance);
    const pleats = 16;
    const rows = 4;
    const dropFrac = Math.max(0.8, 1.4 + overlay.taper * 0.9);
    const outerRows: Vec3[][] = [];
    const innerRows: Vec3[][] = [];
    const uvRows: UV[][] = [];

    for (let r = 0; r <= rows; r++) {
      const f = r / rows; // 0 = hem (bottom), 1 = waist (top)
      const tPos = lerp(overlay.tStart - dropFrac, Math.min(1.25, overlay.tEnd + 0.25), f);
      const flare = (1 - f) * (0.045 + overlay.thickness * 4.5 + overlay.taper * 0.045);
      const pleatAmp = (1 - f) * 0.011;
      const outer: Vec3[] = [];
      const inner: Vec3[] = [];
      const uvs: UV[] = [];
      for (let i = 0; i < pleats; i++) {
        const ang = (i / pleats) * Math.PI * 2;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const fold = (i % 2 === 0 ? 1 : -0.55) * pleatAmp;
        const radU = topRing.halfW + flare + fold;
        const radV = topRing.halfD + flare * 0.92 + fold;
        outer.push(resolveRegionPointUnclamped(frame, tPos, cosA * radU, sinA * radV));
        inner.push(resolveRegionPointUnclamped(frame, tPos, cosA * Math.max(0.02, radU - 0.008), sinA * Math.max(0.02, radV - 0.008)));
        uvs.push([f, i / pleats]);
      }
      outerRows.push(outer);
      innerRows.push(inner);
      uvRows.push(uvs);
    }

    for (let r = 0; r < rows; r++) {
      emitLoftRingStrip(tris, outerRows[r], outerRows[r + 1], uvRows[r], uvRows[r + 1], { diagonal: 'even', hard: true, meta });
      emitLoftRingStrip(tris, innerRows[r + 1], innerRows[r], uvRows[r + 1], uvRows[r], { diagonal: 'even', hard: true, meta });
    }
    for (let i = 0; i < pleats; i++) {
      const next = (i + 1) % pleats;
      // Bottom hem (facing -along)
      tris.push(
        { a: outerRows[0][i], b: outerRows[0][next], c: innerRows[0][next], uvA: [i / pleats, 0], uvB: [(i + 1) / pleats, 0], uvC: [(i + 1) / pleats, 0], hard: true, ...meta },
        { a: outerRows[0][i], b: innerRows[0][next], c: innerRows[0][i], uvA: [i / pleats, 0], uvB: [(i + 1) / pleats, 0], uvC: [i / pleats, 0], hard: true, ...meta },
      );
      // Top waist band (facing +along)
      const top = outerRows[rows];
      const topIn = innerRows[rows];
      tris.push(
        { a: top[i], b: topIn[next], c: top[next], uvA: [i / pleats, 1], uvB: [(i + 1) / pleats, 1], uvC: [(i + 1) / pleats, 1], hard: true, ...meta },
        { a: top[i], b: topIn[i], c: topIn[next], uvA: [i / pleats, 1], uvB: [i / pleats, 1], uvC: [(i + 1) / pleats, 1], hard: true, ...meta },
      );
    }
    return tris;
  }

  if (overlay.type === 'shell' || overlay.type === 'cuff') {
    const samples = collectSampleRange(region.sections, overlay.tStart, overlay.tEnd);
    const isCuff = overlay.type === 'cuff';
    const outerRings = samples.map((s, idx) => {
      const flare = isCuff && idx === samples.length - 1 ? overlay.thickness * (1 + overlay.taper * 0.6) : isCuff ? overlay.thickness : 0;
      return buildRingPoints(frame, s, stackClearance + flare);
    });
    const innerRings = samples.map((s) =>
      buildRingPoints(frame, s, Math.max(0.001, stackClearance - 0.001)),
    );

    const n = outerRings[0].pts.length;
    const uvOuter = samples.map((s) =>
      makeUvRow(n, (s.t - overlay.tStart) / Math.max(1e-5, overlay.tEnd - overlay.tStart)),
    );

    for (let i = 0; i < outerRings.length - 1; i++) {
      emitLoftRingStrip(tris, outerRings[i].pts, outerRings[i + 1].pts, uvOuter[i], uvOuter[i + 1], {
        diagonal: region.diagonal,
        hard: isCuff,
        meta,
      });
      // Inner shell wall with reversed ring orientation so the shell is a closed watertight sleeve
      emitLoftRingStrip(tris, innerRings[i + 1].pts, innerRings[i].pts, uvOuter[i + 1], uvOuter[i], {
        diagonal: region.diagonal,
        hard: true,
        meta,
      });
    }

    // Close top & bottom rim bands between inner and outer rings
    const closeRim = (outer: Vec3[], inner: Vec3[], normal: Vec3, vCoord: number) => {
      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n;
        // Connect outer[i], outer[next], inner[next], inner[i]
        const o0 = outer[i], o1 = outer[next], in0 = inner[i], in1 = inner[next];
        const ax = o1[0] - o0[0], ay = o1[1] - o0[1], az = o1[2] - o0[2];
        const bx = in1[0] - o0[0], by = in1[1] - o0[1], bz = in1[2] - o0[2];
        const nx = ay * bz - az * by;
        const ny = az * bx - ax * bz;
        const nz = ax * by - ay * bx;
        const dot = nx * normal[0] + ny * normal[1] + nz * normal[2];
        if (dot >= 0) {
          tris.push(
            { a: o0, b: o1, c: in1, uvA: [i / n, vCoord], uvB: [(i + 1) / n, vCoord], uvC: [(i + 1) / n, vCoord], hard: true, ...meta },
            { a: o0, b: in1, c: in0, uvA: [i / n, vCoord], uvB: [(i + 1) / n, vCoord], uvC: [i / n, vCoord], hard: true, ...meta },
          );
        } else {
          tris.push(
            { a: o0, b: in1, c: o1, uvA: [i / n, vCoord], uvB: [(i + 1) / n, vCoord], uvC: [(i + 1) / n, vCoord], hard: true, ...meta },
            { a: o0, b: in0, c: in1, uvA: [i / n, vCoord], uvB: [i / n, vCoord], uvC: [(i + 1) / n, vCoord], hard: true, ...meta },
          );
        }
      }
    };

    closeRim(outerRings[0].pts, innerRings[0].pts, negAlong, 0);
    closeRim(outerRings[outerRings.length - 1].pts, innerRings[innerRings.length - 1].pts, frame.along, 1);
    return tris;
  }

  // Sharp add-on (fin / spike) or tapered tentacle sweep
  const tMid = (overlay.tStart + overlay.tEnd) * 0.5;
  const hostSec = sampleSectionAt(region.sections, tMid);
  const { center, halfW, halfD } = buildRingPoints(frame, hostSec, overlay.clearance);
  const az = (overlay.angleDeg * Math.PI) / 180;
  const dirU = Math.cos(az);
  const dirV = Math.sin(az);
  const radDir: Vec3 = [
    frame.across[0] * dirU + frame.forward[0] * dirV,
    frame.across[1] * dirU + frame.forward[1] * dirV,
    frame.across[2] * dirU + frame.forward[2] * dirV,
  ];
  const rLen = Math.hypot(radDir[0], radDir[1], radDir[2]) || 1;
  const outN: Vec3 = [radDir[0] / rLen, radDir[1] / rLen, radDir[2] / rLen];
  const anchor: Vec3 = [
    center[0] + frame.across[0] * dirU * halfW + frame.forward[0] * dirV * halfD,
    center[1] + frame.across[1] * dirU * halfW + frame.forward[1] * dirV * halfD,
    center[2] + frame.across[2] * dirU * halfW + frame.forward[2] * dirV * halfD,
  ];

  const segCount = overlay.type === 'tentacle' ? 5 : 2;
  const reach = overlay.type === 'tentacle' ? Math.max(0.08, overlay.thickness * 8) : Math.max(0.03, overlay.thickness * 3.5);
  const rawSweepDir: Vec3 = overlay.type === 'addon' && overlay.addonShape === 'fin' && Math.abs(overlay.curl) > 0.05
    ? [
        outN[0] * 0.35 + frame.along[0] * overlay.curl,
        outN[1] * 0.35 + frame.along[1] * overlay.curl,
        outN[2] * 0.35 + frame.along[2] * overlay.curl,
      ]
    : outN;
  const sdLen = Math.hypot(rawSweepDir[0], rawSweepDir[1], rawSweepDir[2]) || 1;
  const sweepDir: Vec3 = [rawSweepDir[0] / sdLen, rawSweepDir[1] / sdLen, rawSweepDir[2] / sdLen];
  const refUp: Vec3 = Math.abs(sweepDir[0] * frame.along[0] + sweepDir[1] * frame.along[1] + sweepDir[2] * frame.along[2]) > 0.92
    ? outN
    : frame.along;
  // Build right-handed (sweepTan, sweepDir, sweepPerp)
  const rawTan: Vec3 = [
    sweepDir[1] * refUp[2] - sweepDir[2] * refUp[1],
    sweepDir[2] * refUp[0] - sweepDir[0] * refUp[2],
    sweepDir[0] * refUp[1] - sweepDir[1] * refUp[0],
  ];
  const tLen = Math.hypot(rawTan[0], rawTan[1], rawTan[2]) || 1;
  const sweepTan: Vec3 = [rawTan[0] / tLen, rawTan[1] / tLen, rawTan[2] / tLen];
  const sweepPerp: Vec3 = [
    sweepTan[1] * sweepDir[2] - sweepTan[2] * sweepDir[1],
    sweepTan[2] * sweepDir[0] - sweepTan[0] * sweepDir[2],
    sweepTan[0] * sweepDir[1] - sweepTan[1] * sweepDir[0],
  ];

  const rings: Vec3[][] = [];
  const uvs: UV[][] = [];
  for (let s = 0; s <= segCount; s++) {
    const f = s / segCount;
    const waveOff = overlay.type === 'tentacle' ? Math.sin(f * Math.PI) * overlay.curl * reach * 0.45 : 0;
    const sweepCenter: Vec3 = [
      anchor[0] + sweepDir[0] * (f * reach) + sweepPerp[0] * waveOff,
      anchor[1] + sweepDir[1] * (f * reach) + sweepPerp[1] * waveOff,
      anchor[2] + sweepDir[2] * (f * reach) + sweepPerp[2] * waveOff,
    ];
    const r = Math.max(0.002, overlay.thickness * lerp(1, overlay.taper * 0.25, f));
    const ring: Vec3[] = [];
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const ca = Math.cos(a) * r;
      const sa = Math.sin(a) * r * (overlay.addonShape === 'fin' ? 0.35 : 1);
      ring.push([
        sweepCenter[0] + sweepTan[0] * ca + sweepPerp[0] * sa,
        sweepCenter[1] + sweepTan[1] * ca + sweepPerp[1] * sa,
        sweepCenter[2] + sweepTan[2] * ca + sweepPerp[2] * sa,
      ]);
    }
    rings.push(ring);
    uvs.push(makeUvRow(4, f));
  }
  for (let s = 0; s < segCount; s++) {
    emitLoftRingStrip(tris, rings[s], rings[s + 1], uvs[s], uvs[s + 1], { hard: overlay.type === 'addon', meta });
  }
  emitPoleFreeCap(tris, rings[0], [-sweepDir[0], -sweepDir[1], -sweepDir[2]], 0.001, true, meta);
  emitPoleFreeCap(tris, rings[rings.length - 1], sweepDir, 0.002, true, meta);
  return tris;
}

/**
 * Compiles all authored regions in `recipe` into bindable `CompiledBodyPart` meshes
 * with deterministic geometry, welded `_outlineNormal`, and per-part diagnostics.
 */
export function compileBodyGuideRecipe(
  recipe: BodyGuideRecipe,
  proportions: ProportionsConfig,
  profile: ProceduralBody['profile'] = 'neutral',
  options?: BodyCompileOptions,
): CompiledBodyPart[] {
  const frames = resolveBodyRegionFrames(proportions, profile);
  const parts: CompiledBodyPart[] = [];
  const continuousKneeSides = new Set<'L' | 'R'>();
  if (canBuildContinuousKneeLeg(recipe, 'L', options)) continuousKneeSides.add('L');
  if (canBuildContinuousKneeLeg(recipe, 'R', options)) continuousKneeSides.add('R');

  const continuousElbowSides = new Set<'L' | 'R'>();
  if (canBuildContinuousElbowArm(recipe, 'L', options)) continuousElbowSides.add('L');
  if (canBuildContinuousElbowArm(recipe, 'R', options)) continuousElbowSides.add('R');

  const sculptedFootSides = new Set<'L' | 'R'>();
  if (canUseSculptedFoot(recipe, 'L', options?.sculptedFeet)) sculptedFootSides.add('L');
  if (canUseSculptedFoot(recipe, 'R', options?.sculptedFeet)) sculptedFootSides.add('R');
  const isBareFootMode = recipe.footMode === 'bare';

  for (const regionId of BODY_REGION_IDS) {
    const region = recipe.regions[regionId];
    if (!region) continue;
    const frame = frames[regionId];

    const side = regionId.endsWith('.L') ? 'L' : regionId.endsWith('.R') ? 'R' : null;
    const isContinuousUpperLeg = side !== null && regionId === `upperLeg.${side}` && continuousKneeSides.has(side);
    const isContinuousLowerLeg = side !== null && regionId === `lowerLeg.${side}` && continuousKneeSides.has(side);
    const isContinuousUpperArm = side !== null && regionId === `upperArm.${side}` && continuousElbowSides.has(side);
    const isContinuousLowerArm = side !== null && regionId === `lowerArm.${side}` && continuousElbowSides.has(side);
    const isSculptedFootSide = side !== null && sculptedFootSides.has(side);
    const isWeldedShinBareFoot = isSculptedFootSide && isBareFootMode && !continuousKneeSides.has(side!) && regionId === `lowerLeg.${side}`;
    const isMergedBareFoot = isSculptedFootSide && isBareFootMode && regionId === `foot.${side}`;
    const isSculptedBootFoot = isSculptedFootSide && !isBareFootMode && regionId === `foot.${side}`;

    // Base geometry (continuous knee leg / continuous elbow arm / sculpted feet, intact, or fractured into explicit pieceIds)
    const fracture = region.fracture?.enabled ? region.fracture : null;
    if ((isContinuousUpperLeg || isContinuousUpperArm) && side) {
      const joined = isContinuousUpperLeg
        ? buildContinuousKneeLeg(recipe, frames, side, { sculptedBareFoot: isSculptedFootSide && isBareFootMode })
        : buildContinuousElbowArm(recipe, frames, side);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(joined.positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(joined.normals, 3));
      geometry.setAttribute('_outlineNormal', new THREE.Float32BufferAttribute(joined.outlineNormals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(joined.uvs, 2));
      parts.push({
        regionId: joined.regionId,
        slot: joined.slot,
        bone: joined.bone,
        layerId: joined.layerId,
        pieceId: joined.pieceId,
        materialRole: joined.materialRole,
        geometry,
        skinIndices: joined.skinIndices,
        skinWeights: joined.skinWeights,
        diagnostics: joined.diagnostics,
      });
      if (joined.accentTris.length > 0) {
        const { geometry: accentGeo, diagnostics } = toThreeGeometry(joined.accentTris, 15);
        parts.push({
          regionId,
          slot: 'accessory',
          bone: frame.bone,
          layerId: 'base',
          pieceId: `${region.id}.jointBall`,
          materialRole: 'accent',
          geometry: accentGeo,
          diagnostics,
        });
      }
    } else if (isContinuousLowerLeg || isContinuousLowerArm || isMergedBareFoot) {
      // Base lower limb (or bare sculpted foot) geometry is welded into parent segment; overlays below still compile on this regionId.
    } else if ((isWeldedShinBareFoot || isSculptedBootFoot) && side) {
      const built = isWeldedShinBareFoot
        ? buildContinuousShinAndBareFoot(recipe, frames, side)
        : buildSculptedBootFoot(recipe, frames, side);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(built.positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(built.normals, 3));
      geometry.setAttribute('_outlineNormal', new THREE.Float32BufferAttribute(built.outlineNormals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(built.uvs, 2));
      parts.push({
        regionId: built.regionId,
        slot: built.slot,
        bone: built.bone,
        layerId: built.layerId,
        pieceId: built.pieceId,
        materialRole: built.materialRole,
        geometry,
        skinIndices: built.skinIndices,
        skinWeights: built.skinWeights,
        diagnostics: built.diagnostics,
      });
    } else if (fracture) {
      for (let i = 0; i < fracture.intervals.length; i++) {
        const iv = fracture.intervals[i];
        const tris = emitBaseLoftPiece(
          frame,
          region,
          recipe,
          iv.tStart,
          iv.tEnd,
          iv.pieceId,
          'base',
          (i % 2 === 0 ? 1 : -1) * fracture.twistDeg,
        );
        const solidTris = tris.filter((t) => t.materialRole !== 'accent');
        const baseTris = solidTris.filter((t) => t.materialRole === 'base');
        const capTris = solidTris.filter((t) => t.materialRole === 'interior');
        const accentTris = tris.filter((t) => t.materialRole === 'accent');

        if (solidTris.length > 0) {
          const ordered = [...baseTris, ...capTris];
          const { geometry, diagnostics } = toThreeGeometry(ordered, region.creaseAngleDeg);
          const hasInteriorGroup = capTris.length > 0 && baseTris.length > 0;
          if (hasInteriorGroup) {
            geometry.clearGroups();
            geometry.addGroup(0, baseTris.length * 3, 0);
            geometry.addGroup(baseTris.length * 3, capTris.length * 3, 1);
          }
          parts.push({
            regionId,
            slot: frame.slot,
            bone: frame.bone,
            layerId: 'base',
            pieceId: iv.pieceId,
            materialRole: 'base',
            hasInteriorGroup,
            geometry,
            diagnostics,
          });
        }
        if (accentTris.length > 0) {
          const { geometry, diagnostics } = toThreeGeometry(accentTris, 15);
          parts.push({
            regionId,
            slot: 'accessory',
            bone: frame.bone,
            layerId: 'base',
            pieceId: `${iv.pieceId}.joint`,
            materialRole: 'accent',
            geometry,
            diagnostics,
          });
        }
      }
    } else {
      const tris = emitBaseLoftPiece(frame, region, recipe, 0, 1, region.id, 'base');
      const baseTris = tris.filter((t) => t.materialRole !== 'accent');
      const accentTris = tris.filter((t) => t.materialRole === 'accent');

      if (baseTris.length > 0) {
        const { geometry, diagnostics } = toThreeGeometry(baseTris, region.creaseAngleDeg);
        parts.push({
          regionId,
          slot: frame.slot,
          bone: frame.bone,
          layerId: 'base',
          pieceId: region.id,
          materialRole: 'base',
          geometry,
          diagnostics,
        });
      }
      if (accentTris.length > 0) {
        const { geometry, diagnostics } = toThreeGeometry(accentTris, 15);
        parts.push({
          regionId,
          slot: 'accessory',
          bone: frame.bone,
          layerId: 'base',
          pieceId: `${region.id}.jointBall`,
          materialRole: 'accent',
          geometry,
          diagnostics,
        });
      }
    }

    // Overlays (shells stack outward via cumulative clearance so neighboring shells never coincide)
    const basePartForRegion = parts.find(
      (p) => p.regionId === regionId && p.layerId === 'base' && p.materialRole === 'base',
    );
    let cumulativeClearance = 0;
    for (const overlay of region.overlays) {
      if (!overlay.visible) continue;
      if (overlay.type === 'shell') {
        cumulativeClearance += overlay.clearance;
      }
      const stackOffset = overlay.type === 'shell' ? cumulativeClearance : overlay.clearance;
      const useFittedFullShell =
        overlay.type === 'shell' &&
        overlay.tStart === 0 &&
        overlay.tEnd === 1 &&
        (regionId.startsWith('hand.') || regionId.startsWith('foot.')) &&
        basePartForRegion !== undefined;

      const isFullFootShell =
        overlay.type === 'shell' &&
        overlay.tStart === 0 &&
        overlay.tEnd === 1 &&
        regionId.startsWith('foot.');

      if (isFullFootShell && !basePartForRegion && side !== null && isMergedBareFoot) {
        const boot = buildSculptedBootFoot(recipe, frames, side);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(boot.positions, 3));
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(boot.normals, 3));
        geometry.setAttribute('_outlineNormal', new THREE.Float32BufferAttribute(boot.outlineNormals, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(boot.uvs, 2));
        parts.push({
          regionId,
          slot: 'accessory',
          bone: frame.bone,
          layerId: overlay.id,
          pieceId: `${region.id}.${overlay.id}`,
          materialRole: 'overlay',
          geometry,
          skinIndices: boot.skinIndices,
          skinWeights: boot.skinWeights,
          motif: {
            kind: overlay.motif,
            valueA: overlay.valueA,
            valueB: overlay.valueB,
            scale: overlay.motifScale,
          },
          diagnostics: boot.diagnostics,
        });
        continue;
      }

      if (useFittedFullShell && basePartForRegion) {
        const geometry = basePartForRegion.geometry.clone();
        const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
        const outNorm = geometry.getAttribute('_outlineNormal') as THREE.BufferAttribute | undefined;
        const norm = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
        const inflate = stackOffset + overlay.thickness;
        const dirAttr = outNorm ?? norm;
        if (pos && dirAttr) {
          for (let i = 0; i < pos.count; i++) {
            pos.setXYZ(
              i,
              pos.getX(i) + dirAttr.getX(i) * inflate,
              pos.getY(i) + dirAttr.getY(i) * inflate,
              pos.getZ(i) + dirAttr.getZ(i) * inflate,
            );
          }
          pos.needsUpdate = true;
          geometry.computeBoundingSphere();
          geometry.computeBoundingBox();
        }
        const diagnostics = inspectCompiledGeometry(pos.array as Float32Array);
        parts.push({
          regionId,
          slot: 'accessory',
          bone: frame.bone,
          layerId: overlay.id,
          pieceId: `${region.id}.${overlay.id}`,
          materialRole: 'overlay',
          geometry,
          skinIndices: basePartForRegion.skinIndices,
          skinWeights: basePartForRegion.skinWeights,
          motif: {
            kind: overlay.motif,
            valueA: overlay.valueA,
            valueB: overlay.valueB,
            scale: overlay.motifScale,
          },
          diagnostics: {
            triangleCount: Math.floor(pos.count / 3),
            ...diagnostics,
          },
        });
        continue;
      }

      const tris = buildOverlayGeometry(frame, region, overlay, stackOffset);
      if (tris.length === 0) continue;
      const { geometry, diagnostics } = toThreeGeometry(tris, overlay.type === 'cuff' ? 25 : region.creaseAngleDeg);
      parts.push({
        regionId,
        slot: overlay.type === 'addon' ? 'weapon' : 'accessory',
        bone: frame.bone,
        layerId: overlay.id,
        pieceId: `${region.id}.${overlay.id}`,
        materialRole: overlay.type === 'addon' ? 'accent' : 'overlay',
        geometry,
        motif: {
          kind: overlay.motif,
          valueA: overlay.valueA,
          valueB: overlay.valueB,
          scale: overlay.motifScale,
        },
        diagnostics,
      });
    }
  }

  return parts;
}
