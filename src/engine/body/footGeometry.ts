import { CANONICAL_BONES } from '../schema/characterSchema';
import type { BodyRegionId, RegionFrame } from './frames';
import {
  compileBodyTriangles,
  emitLoftRingStrip,
  emitPoleFreeCap,
  inspectCompiledGeometry,
  type BodyMaterialRole,
  type RawBodyTri,
  type TriMeta,
  type UV,
  type Vec2,
  type Vec3,
} from './kernel';
import type { BodyGuideRecipe, BodySection } from './recipe';

export const ANKLE_BLEND_SPAN = 0.14;

export interface FootBuildResult {
  regionId: BodyRegionId;
  slot: string;
  bone: `lowerLeg.${'L' | 'R'}` | `foot.${'L' | 'R'}`;
  layerId: string;
  pieceId: string;
  materialRole: BodyMaterialRole;
  positions: Float32Array;
  normals: Float32Array;
  outlineNormals: Float32Array;
  uvs: Float32Array;
  skinIndices: Uint16Array;
  skinWeights: Float32Array;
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

interface ShinRingMetrics {
  pts: Vec3[];
  center: Vec3;
  halfW: number;
  halfD: number;
  /** Unit-ish contour directions per vertex index in (medialU, anteriorV). */
  dirs: Array<{ ca: number; sa: number }>;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function keyFor(p: Vec3): string {
  return `${Math.round(p[0] * 1e4)}|${Math.round(p[1] * 1e4)}|${Math.round(p[2] * 1e4)}`;
}

function makeUvRow(n: number, v: number): UV[] {
  const row: UV[] = [];
  for (let i = 0; i < n; i++) {
    row.push([i / n, v]);
  }
  return row;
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

function buildShinRing(frame: RegionFrame, sec: SampledSection, isLeft: boolean): ShinRingMetrics {
  const neutralW = lerp(frame.neutralHalfWidthStart, frame.neutralHalfWidthEnd, sec.t);
  const neutralD = lerp(frame.neutralHalfDepthStart, frame.neutralHalfDepthEnd, sec.t);
  const halfW = neutralW * sec.widthRatio;
  const halfD = neutralD * sec.depthRatio;
  const offU = neutralW * sec.offsetU;
  const offV = neutralD * sec.offsetV;
  const rad = (sec.rollDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const clampT = clamp(sec.t, 0, 1);
  const cx = frame.start[0] + (frame.end[0] - frame.start[0]) * clampT;
  const cy = frame.start[1] + (frame.end[1] - frame.start[1]) * clampT;
  const cz = frame.start[2] + (frame.end[2] - frame.start[2]) * clampT;
  const center: Vec3 = [
    cx + frame.across[0] * offU + frame.forward[0] * offV,
    cy + frame.across[1] * offU + frame.forward[1] * offV,
    cz + frame.across[2] * offU + frame.forward[2] * offV,
  ];

  // In canonical lowerLeg frames:
  // along ~ (0, -1, 0), forward ~ (0, 0, +1), across ~ (-1, 0, 0).
  // For left leg (+X), -X (+across) is medial. For right leg (-X), +X (-across) is medial.
  const medialSign = isLeft ? 1 : -1;

  const pts: Vec3[] = [];
  const dirs: Array<{ ca: number; sa: number }> = [];
  for (const p of sec.polygon) {
    const lx = p.x * halfW;
    const ly = p.y * halfD;
    const u = lx * cos - ly * sin + offU;
    const v = lx * sin + ly * cos + offV;
    const world: Vec3 = [
      cx + frame.across[0] * u + frame.forward[0] * v,
      cy + frame.across[1] * u + frame.forward[1] * v,
      cz + frame.across[2] * u + frame.forward[2] * v,
    ];
    pts.push(world);

    const du = (world[0] - center[0]) * frame.across[0]
      + (world[1] - center[1]) * frame.across[1]
      + (world[2] - center[2]) * frame.across[2];
    const dv = (world[0] - center[0]) * frame.forward[0]
      + (world[1] - center[1]) * frame.forward[1]
      + (world[2] - center[2]) * frame.forward[2];
    const med = du * medialSign;
    const len = Math.hypot(med, dv) || 1;
    dirs.push({ ca: med / len, sa: dv / len });
  }

  return { pts, center, halfW, halfD, dirs };
}

function sampleShinCenterAndRadiiAtY(
  frame: RegionFrame,
  sections: BodySection[],
  targetY: number,
  isLeft: boolean,
): { center: Vec3; halfW: number; halfD: number; t: number } {
  const dy = frame.end[1] - frame.start[1];
  const t = Math.abs(dy) > 1e-6 ? clamp((targetY - frame.start[1]) / dy, 0, 1) : 1;
  const sec = sampleSectionAt(sections, t);
  const ring = buildShinRing(frame, sec, isLeft);
  return { center: ring.center, halfW: ring.halfW, halfD: ring.halfD, t };
}

/**
 * Returns whether the opt-in sculpted feet path should be enabled for `side`.
 * Keeps Doll (`ballCup` / `dollArms` / `dollSkirt`), Broken Shadow (`fracture`),
 * and default builds (`sculptedFeet` omitted or false) completely untouched.
 */
export function canUseSculptedFoot(
  recipe: BodyGuideRecipe,
  side: 'L' | 'R',
  sculptedFeet?: boolean,
): boolean {
  if (!sculptedFeet) return false;
  if (recipe.dollArms || recipe.dollSkirt) return false;
  if (recipe.starter === 'doll' || recipe.starter === 'shadow') return false;
  if (Object.values(recipe.regions).some((r) => r?.fracture?.enabled)) return false;
  if (!recipe.regions[`foot.${side}`] || !recipe.regions[`lowerLeg.${side}`]) return false;
  const ankleJoint = recipe.joints[`foot.${side}`];
  if (ankleJoint?.mode === 'ballCup') return false;
  return true;
}

/**
 * Infers the effective `footScale` from the authored `foot.<side>` region frame.
 */
function inferFootScale(footFrame: RegionFrame): number {
  return clamp(footFrame.neutralHalfWidthStart / 0.064, 0.65, 1.65);
}

/**
 * Emits a sculpted anatomical bare-foot ring chain starting from `proxShinRing`
 * (the distal `lowerLeg` guard ring at `t = 1 - ANKLE_BLEND_SPAN`), forming a single
 * unbroken watertight L-shaped manifold tube from ankle through heel cup, medial arch,
 * forefoot/ball, and asymmetric toe box — flush on `y = 0.000`.
 *
 * Returns the generated triangles and per-vertex `(lowerLegWeight, footWeight)` lookup entries.
 */
export function emitSculptedBareFootChain(opts: {
  side: 'L' | 'R';
  lowerLegFrame: RegionFrame;
  lowerLegSections: BodySection[];
  footFrame: RegionFrame;
  /** The distal shin guard ring already emitted by the caller (lowerLeg at t = 1 - ANKLE_BLEND_SPAN). */
  proxShinRing: Vec3[];
  proxShinUv: UV[];
  meta: TriMeta;
}): {
  tris: RawBodyTri[];
  weights: Array<{ key: string; lowerWeight: number; footWeight: number }>;
} {
  const { side, lowerLegFrame, lowerLegSections, footFrame, proxShinRing, proxShinUv, meta } = opts;
  const isLeft = side === 'L';
  const fs = inferFootScale(footFrame);
  const medialSign = isLeft ? 1 : -1;
  // Convert medialX (+1 = toward body midline) into world X offset:
  // Left leg sits at +X, so medial is -X; Right leg sits at -X, so medial is +X.
  const worldXFromMedial = (baseX: number, medial: number): number =>
    baseX + (isLeft ? -medial : medial);

  const ankleSample = sampleSectionAt(lowerLegSections, 1.0);
  const ankleMetrics = buildShinRing(lowerLegFrame, ankleSample, isLeft);
  const guardSample = sampleSectionAt(lowerLegSections, 1 - ANKLE_BLEND_SPAN);
  const guardMetrics = buildShinRing(lowerLegFrame, guardSample, isLeft);

  const n = proxShinRing.length;
  const dirs = guardMetrics.dirs.length === n ? guardMetrics.dirs : ankleMetrics.dirs;
  const baseX = ankleMetrics.center[0];
  const baseZ = ankleMetrics.center[2];
  const ankleY = lowerLegFrame.end[1]; // canonical 0.050m

  const shinHW = ankleMetrics.halfW;
  const shinHD = ankleMetrics.halfD;
  // Foot proportions scale from `footScale` while respecting slender/heavier shin width cues
  const footW = lerp(0.036, 0.043, clamp((shinHW - 0.020) / 0.015, 0, 1)) * fs;

  const toWorldPoint = (xMedial: number, y: number, z: number): Vec3 => [
    worldXFromMedial(baseX, xMedial),
    Math.max(0, y),
    baseZ + z,
  ];

  // Cross-section helper for the vertical foot rings (arch -> ball -> toes):
  // maps vertex contour direction (ca = medial, sa = dorsal/plantar) to clean flat-soled cross-section.
  const makeFootCrossRing = (spec: {
    zCenter: number;
    halfWMed: number;
    halfWLat: number;
    topHeightMed: number;
    topHeightLat: number;
    bottomY: number;
    /** Medial plantar arch lift (only > 0 at midfoot arch). */
    archLift: number;
    /** Subtle toe-spring lift at the distal tip. */
    tipLift: number;
    /** Forward sweep of the big toe vs setback of the pinky toe. */
    zMedBias: number;
    zLatBias: number;
    /** Roundness shaping for the dorsum. */
    topRoundExp: number;
    /** Subtle horizontal shift toward the big toe / foot axis. */
    xShiftMed: number;
    /** When true, clamp lower plantar vertices flush on y = 0. */
    flattenSole: boolean;
  }): Vec3[] => {
    const ring: Vec3[] = [];
    for (let i = 0; i < n; i++) {
      const { ca, sa } = dirs[i];
      // Horizontal medial/lateral coordinate with rounded corners on upper half and crisp base on sole
      const widthScale = ca >= 0 ? spec.halfWMed : spec.halfWLat;
      const xShape = Math.sign(ca) * Math.pow(Math.abs(ca), sa < 0 ? 0.80 : 0.90);
      const xMed = spec.xShiftMed + xShape * widthScale;

      const zOff = ca >= 0 ? ca * spec.zMedBias : (-ca) * spec.zLatBias;
      const z = spec.zCenter + zOff;

      let y: number;
      if (sa <= -0.18) {
        // Plantar sole surface: flat ground contact with optional medial arch hollow
        const archMask = clamp((ca + 0.15) / 1.15, 0, 1);
        const arch = spec.archLift * archMask * archMask;
        y = spec.bottomY + arch + spec.tipLift;
        if (spec.flattenSole && spec.archLift <= 1e-5 && spec.tipLift <= 1e-5) {
          y = 0;
        }
      } else if (sa < 0.08) {
        // Lower side bevel transitioning gently off the sole edge
        const tSide = (sa - (-0.18)) / 0.26;
        const sideMidY = lerp(spec.topHeightLat, spec.topHeightMed, (ca + 1) * 0.5) * 0.42;
        const archMask = clamp((ca + 0.15) / 1.15, 0, 1);
        const baseSoleY = spec.bottomY + spec.archLift * archMask * archMask + spec.tipLift;
        y = lerp(baseSoleY, Math.max(baseSoleY + 0.002 * fs, sideMidY), tSide);
      } else {
        // Dorsal arch sloping smoothly from higher medial crest to lower lateral edge
        const dorsalH = lerp(spec.topHeightLat, spec.topHeightMed, clamp((ca + 1) * 0.5, 0, 1));
        const dome = Math.pow(clamp(sa, 0, 1), spec.topRoundExp);
        const sideMidY = dorsalH * 0.42;
        y = lerp(sideMidY, dorsalH, dome) + spec.tipLift * 0.5;
      }

      ring.push(toWorldPoint(xMed, y, z));
    }
    return ring;
  };

  // --- Ring 1: Ankle / malleoli hinge (y ~ 0.050m, 50/50 weight) ---
  // Subtle inner/outer malleoli bumps (medial slightly higher & fuller) and gentle Achilles taper behind.
  const ringAnkleHinge: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const { ca, sa } = dirs[i];
    const medBulge = ca > 0.35 ? (ca - 0.35) * 0.005 * fs : 0;
    const latBulge = ca < -0.35 ? (-ca - 0.35) * 0.004 * fs : 0;
    const malleolusY = ca > 0.3 ? 0.003 * fs : ca < -0.3 ? -0.002 * fs : 0;
    const rearEase = sa < -0.3 ? 0.94 : 1.0;
    const frontEase = sa > 0.3 ? 1.05 : 1.0;
    const w = (shinHW * 1.03 + medBulge + latBulge) * rearEase;
    const d = shinHD * 1.03 * frontEase;
    const xMed = ca * w;
    const z = sa * d + (sa > 0 ? sa * 0.005 * fs : sa * 0.003 * fs);
    const y = ankleY + 0.003 * fs + malleolusY;
    ringAnkleHinge.push(toWorldPoint(xMed, y, z));
  }

  // --- Ring 2: Distal ankle / upper heel cup & talus front (15/85 weight) ---
  // Strictly monotonic along Z (front sweeps smoothly to +0.026*fs, never past ring 3/4!).
  const heelHalfW = Math.max(shinHW * 1.02, footW * 0.78);
  const ringTalusHeel: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const { ca, sa } = dirs[i];
    const isFront = clamp((sa + 1) * 0.5, 0, 1); // 0 = heel back, 1 = front instep
    const w = lerp(heelHalfW * 0.96, Math.max(shinHW * 1.0, footW * 0.78), isFront);
    const xMed = ca * w;
    const zBack = -0.044 * fs;
    const zFront = 0.028 * fs;
    const z = lerp(zBack, zFront, isFront);
    const archSideDip = ca < 0 ? 0.003 * fs * (-ca) : 0;
    const y = lerp(0.026 * fs, 0.056 * fs, Math.pow(isFront, 0.88)) - archSideDip;
    ringTalusHeel.push(toWorldPoint(xMed, y, z));
  }

  // --- Ring 3: Heel contact pad & high instep bridge (0/100 foot weight) ---
  // Solid flat heel pad on y = 0.000; strictly monotonic front slope (zFront = 0.042*fs < arch z=0.058*fs).
  const ringHeelBase: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const { ca, sa } = dirs[i];
    const isFront = clamp((sa + 1) * 0.5, 0, 1);
    const w = lerp(heelHalfW, footW * 0.82, isFront);
    const xMed = ca * w;
    const zBack = -0.046 * fs;
    const zFront = 0.044 * fs;
    const z = lerp(zBack, zFront, isFront);
    let y: number;
    if (sa <= -0.20) {
      y = 0;
    } else if (sa < 0.15) {
      const tSide = (sa + 0.20) / 0.35;
      y = lerp(0, 0.024 * fs, tSide);
    } else {
      const latDrop = ca < 0 ? 0.008 * fs * (-ca) : 0;
      y = lerp(0.024 * fs, 0.050 * fs, Math.pow(clamp((sa - 0.15) / 0.85, 0, 1), 0.78)) - latDrop;
    }
    ringHeelBase.push(toWorldPoint(xMed, y, z));
  }

  // --- Ring 4: Midfoot / subtle plantar arch (strictly ahead of ringHeelBase!) ---
  const ringArch = makeFootCrossRing({
    zCenter: 0.062 * fs,
    halfWMed: footW * 0.76,
    halfWLat: footW * 0.88,
    topHeightMed: 0.046 * fs,
    topHeightLat: 0.034 * fs,
    bottomY: 0,
    archLift: 0.006 * fs,
    tipLift: 0,
    zMedBias: 0.004 * fs,
    zLatBias: -0.003 * fs,
    topRoundExp: 0.76,
    xShiftMed: 0,
    flattenSole: false,
  });

  // --- Ring 5: Forefoot / ball of foot (widest, healthy adult volume, flush on y = 0) ---
  const ringBall = makeFootCrossRing({
    zCenter: 0.106 * fs,
    halfWMed: footW * 0.96,
    halfWLat: footW * 0.98,
    topHeightMed: 0.036 * fs,
    topHeightLat: 0.028 * fs,
    bottomY: 0,
    archLift: 0,
    tipLift: 0,
    zMedBias: 0.007 * fs,
    zLatBias: -0.006 * fs,
    topRoundExp: 0.72,
    xShiftMed: 0.002 * fs,
    flattenSole: true,
  });

  // --- Ring 6: MTP / toe knuckle transition (asymmetric big-toe forward line) ---
  const ringToeKnuckle = makeFootCrossRing({
    zCenter: 0.138 * fs,
    halfWMed: footW * 0.86,
    halfWLat: footW * 0.80,
    topHeightMed: 0.028 * fs,
    topHeightLat: 0.022 * fs,
    bottomY: 0,
    archLift: 0,
    tipLift: 0.0005 * fs,
    zMedBias: 0.009 * fs,
    zLatBias: -0.010 * fs,
    topRoundExp: 0.68,
    xShiftMed: 0.003 * fs,
    flattenSole: true,
  });

  // --- Ring 7: Rounded toe tip rim ---
  const ringToeTip = makeFootCrossRing({
    zCenter: 0.156 * fs,
    halfWMed: footW * 0.60,
    halfWLat: footW * 0.56,
    topHeightMed: 0.020 * fs,
    topHeightLat: 0.016 * fs,
    bottomY: 0.0018 * fs,
    archLift: 0,
    tipLift: 0.0020 * fs,
    zMedBias: 0.008 * fs,
    zLatBias: -0.012 * fs,
    topRoundExp: 0.75,
    xShiftMed: 0.004 * fs,
    flattenSole: false,
  });

  // Assemble the full chain starting at the caller's distal shin guard ring.
  const chain: Array<{ pts: Vec3[]; uvV: number; lowerW: number; footW: number }> = [
    { pts: proxShinRing, uvV: proxShinUv[0]?.[1] ?? 0.9, lowerW: 0.85, footW: 0.15 },
    { pts: ringAnkleHinge, uvV: 0.94, lowerW: 0.5, footW: 0.5 },
    { pts: ringTalusHeel, uvV: 0.98, lowerW: 0.15, footW: 0.85 },
    { pts: ringHeelBase, uvV: 1.04, lowerW: 0, footW: 1 },
    { pts: ringArch, uvV: 1.12, lowerW: 0, footW: 1 },
    { pts: ringBall, uvV: 1.24, lowerW: 0, footW: 1 },
    { pts: ringToeKnuckle, uvV: 1.34, lowerW: 0, footW: 1 },
    { pts: ringToeTip, uvV: 1.40, lowerW: 0, footW: 1 },
  ];

  // Guarantee exact right-handed parity: medialSign isn't needed for ring winding because
  // `proxShinRing` already came from `lowerLegFrame` with CCW ordering around +along.
  void medialSign;

  const tris: RawBodyTri[] = [];
  for (let i = 0; i < chain.length - 1; i++) {
    const a = chain[i];
    const b = chain[i + 1];
    emitLoftRingStrip(
      tris,
      a.pts,
      b.pts,
      i === 0 ? proxShinUv : makeUvRow(n, a.uvV),
      makeUvRow(n, b.uvV),
      { diagonal: 'auto', meta },
    );
  }

  // Close rounded toe cap facing forward (+Z)
  emitPoleFreeCap(tris, ringToeTip, [0, 0.08, 1], 0.004 * fs, false, meta);

  const weights: Array<{ key: string; lowerWeight: number; footWeight: number }> = [];
  for (const r of chain) {
    for (const p of r.pts) {
      weights.push({ key: keyFor(p), lowerWeight: r.lowerW, footWeight: r.footW });
    }
  }
  // Register toe cap center vertices implicitly via fallback (footWeight = 1)
  return { tris, weights };
}

/**
 * Compiles `lowerLeg.<side>` welded continuously to a sculpted bare `foot.<side>`.
 * Used when `sculptedFeet: true`, `footMode === 'bare'`, and `continuousKnees` is disabled on `side`.
 */
export function buildContinuousShinAndBareFoot(
  recipe: BodyGuideRecipe,
  frames: Record<BodyRegionId, RegionFrame>,
  side: 'L' | 'R',
): FootBuildResult {
  const lowerId: BodyRegionId = `lowerLeg.${side}`;
  const footId: BodyRegionId = `foot.${side}`;
  const lower = recipe.regions[lowerId]!;
  const lowerFrame = frames[lowerId];
  const footFrame = frames[footId]!;
  const isLeft = side === 'L';

  const tProxGuard = 1 - ANKLE_BLEND_SPAN;
  const minSectionGap = 0.04;
  const samples: SampledSection[] = [sampleSectionAt(lower.sections, 0)];
  for (const s of lower.sections) {
    if (s.t > 1e-4 && s.t < tProxGuard - minSectionGap) {
      samples.push(sampleSectionAt(lower.sections, s.t));
    }
  }
  samples.push({ ...sampleSectionAt(lower.sections, tProxGuard), t: tProxGuard });

  const shinRings = samples.map((s) => buildShinRing(lowerFrame, s, isLeft));
  const tris: RawBodyTri[] = [];
  const meta: TriMeta = { pieceId: lowerId, layerId: 'base', materialRole: 'base' };
  const uvs = samples.map((s) => makeUvRow(s.polygon.length, s.t));

  for (let i = 0; i < shinRings.length - 1; i++) {
    emitLoftRingStrip(tris, shinRings[i].pts, shinRings[i + 1].pts, uvs[i], uvs[i + 1], {
      diagonal: lower.diagonal,
      creaseEdges: samples[i].creaseEdges,
      meta,
    });
  }

  // Proximal (knee) cap only — NO internal cap at the ankle!
  const negAlong: Vec3 = [-lowerFrame.along[0], -lowerFrame.along[1], -lowerFrame.along[2]];
  emitPoleFreeCap(tris, shinRings[0].pts, negAlong, lower.capStart === 'flat' ? 0 : 0.005, lower.capStart === 'flat', meta);

  const lastShinRing = shinRings[shinRings.length - 1];
  const lastShinUv = uvs[uvs.length - 1];
  const footExt = emitSculptedBareFootChain({
    side,
    lowerLegFrame: lowerFrame,
    lowerLegSections: lower.sections,
    footFrame,
    proxShinRing: lastShinRing.pts,
    proxShinUv: lastShinUv,
    meta,
  });
  tris.push(...footExt.tris);

  const weightLookup = new Map<string, [number, number]>();
  for (let i = 0; i < shinRings.length - 1; i++) {
    for (const p of shinRings[i].pts) {
      weightLookup.set(keyFor(p), [1, 0]);
    }
  }
  for (const w of footExt.weights) {
    weightLookup.set(w.key, [w.lowerWeight, w.footWeight]);
  }

  const compiled = compileBodyTriangles(tris, Math.max(lower.creaseAngleDeg, 54));
  const metrics = inspectCompiledGeometry(compiled.positions);

  const lowerBoneIdx = CANONICAL_BONES.indexOf(lowerId);
  const footBoneIdx = CANONICAL_BONES.indexOf(footId);
  const vertexCount = tris.length * 3;
  const skinIndices = new Uint16Array(vertexCount * 4);
  const skinWeights = new Float32Array(vertexCount * 4);

  for (let i = 0; i < tris.length; i++) {
    const tri = tris[i];
    const corners: Vec3[] = [tri.a, tri.b, tri.c];
    for (let k = 0; k < 3; k++) {
      const vi = i * 3 + k;
      const p = corners[k];
      const found = weightLookup.get(keyFor(p));
      const [lw, fw] = found ?? (p[1] >= 0.09 ? [1, 0] : [0, 1]);
      if (fw <= 1e-6) {
        skinIndices[vi * 4] = lowerBoneIdx;
        skinWeights[vi * 4] = 1;
      } else if (lw <= 1e-6) {
        skinIndices[vi * 4] = footBoneIdx;
        skinWeights[vi * 4] = 1;
      } else {
        const sum = lw + fw;
        skinIndices[vi * 4] = lowerBoneIdx;
        skinIndices[vi * 4 + 1] = footBoneIdx;
        skinWeights[vi * 4] = lw / sum;
        skinWeights[vi * 4 + 1] = fw / sum;
      }
    }
  }

  return {
    regionId: lowerId,
    slot: lowerFrame.slot,
    bone: lowerId,
    layerId: 'base',
    pieceId: lowerId,
    materialRole: 'base',
    positions: compiled.positions,
    normals: compiled.normals,
    outlineNormals: compiled.outlineNormals,
    uvs: compiled.uvs,
    skinIndices,
    skinWeights,
    diagnostics: {
      triangleCount: compiled.triangleCount,
      ...metrics,
    },
  };
}

/**
 * Compiles a sculpted watertight ankle boot on `foot.<side>` when `footMode === 'boot'`.
 * Features:
 * - Flat heel block (`y = 0`) + lifted waist/arch sole cutout (`y = 0.008 * fs`)
 * - Flat forefoot outsole (`y = 0`) + subtle sole welt step + almond toe box
 * - Snug ankle-boot shaft hugging the actual `lowerLeg` radius up to `y = 0.118m` with rolled top cuff
 * - Normalized 2-bone LBS weights (`lowerLeg` ↔ `foot`) so the cuff tracks the shin cleanly during walk poses
 */
export function buildSculptedBootFoot(
  recipe: BodyGuideRecipe,
  frames: Record<BodyRegionId, RegionFrame>,
  side: 'L' | 'R',
): FootBuildResult {
  const lowerId: BodyRegionId = `lowerLeg.${side}`;
  const footId: BodyRegionId = `foot.${side}`;
  const lower = recipe.regions[lowerId]!;
  const lowerFrame = frames[lowerId];
  const footFrame = frames[footId]!;
  const isLeft = side === 'L';
  const fs = inferFootScale(footFrame);
  const worldXFromMedial = (baseX: number, medial: number): number =>
    baseX + (isLeft ? -medial : medial);

  const ankleY = lowerLegFrameEndY(lowerFrame);
  const cuffTopY = ankleY + 0.072 * fs;
  const cuffInfo = sampleShinCenterAndRadiiAtY(lowerFrame, lower.sections, cuffTopY, isLeft);
  const ankleInfo = sampleShinCenterAndRadiiAtY(lowerFrame, lower.sections, ankleY + 0.010 * fs, isLeft);

  const baseX = ankleInfo.center[0];
  const baseZ = ankleInfo.center[2];
  const shinHW = ankleInfo.halfW;
  const shinHD = ankleInfo.halfD;
  const bootW = lerp(0.039, 0.046, clamp((shinHW - 0.020) / 0.015, 0, 1)) * fs;

  const n = 10;
  // Exact CCW angles in (across, forward) matching `lowerLegFrame` winding (det = +1).
  // For left leg (+X), +across (-X) is medial; for right leg (-X), +across (-X) is lateral,
  // so reversing the contour order on right leg preserves both exact X-mirroring and outward normals.
  const baseDirs: Array<{ ca: number; sa: number }> = Array.from({ length: n }, (_, i) => {
    const ang = ((i + 0.5) / n) * Math.PI * 2;
    return { ca: Math.cos(ang), sa: Math.sin(ang) };
  });
  const dirs = isLeft ? baseDirs : baseDirs.slice().reverse();

  const toWorldPoint = (xMedial: number, y: number, z: number): Vec3 => [
    worldXFromMedial(baseX, xMedial),
    Math.max(0, y),
    baseZ + z,
  ];

  // Boot ring builder for the upper cuff -> ankle -> heel shaft (horizontal/tilted planes)
  const makeShaftRing = (spec: {
    y: number;
    zOffset: number;
    halfW: number;
    halfDFront: number;
    halfDBack: number;
    centerX: number;
  }): Vec3[] => {
    const ring: Vec3[] = [];
    for (let i = 0; i < n; i++) {
      const { ca, sa } = dirs[i];
      const d = sa >= 0 ? spec.halfDFront : spec.halfDBack;
      const xWorld = spec.centerX + (isLeft ? -ca * spec.halfW : ca * spec.halfW);
      const zWorld = baseZ + spec.zOffset + sa * d;
      ring.push([xWorld, Math.max(0, spec.y), zWorld]);
    }
    return ring;
  };

  // Boot cross-section ring builder for midfoot -> ball -> toe (vertical planes along +Z)
  const makeBootCrossRing = (spec: {
    zCenter: number;
    halfWMed: number;
    halfWLat: number;
    topHeightMed: number;
    topHeightLat: number;
    soleBottomY: number;
    soleWeltExtra: number;
    weltHeightY: number;
    zMedBias: number;
    zLatBias: number;
    xShiftMed: number;
    flattenSole: boolean;
  }): Vec3[] => {
    const ring: Vec3[] = [];
    for (let i = 0; i < n; i++) {
      const { ca, sa } = dirs[i];
      const baseHalfW = ca >= 0 ? spec.halfWMed : spec.halfWLat;
      const zOff = ca >= 0 ? ca * spec.zMedBias : (-ca) * spec.zLatBias;
      const z = spec.zCenter + zOff;

      let xMed: number;
      let y: number;
      if (sa <= -0.22) {
        // Outsole bottom contact pad
        const edgeX = Math.sign(ca) * Math.pow(Math.abs(ca), 0.72);
        xMed = spec.xShiftMed + edgeX * (baseHalfW + spec.soleWeltExtra);
        y = spec.flattenSole ? 0 : spec.soleBottomY;
      } else if (sa < 0.08) {
        // Crisp sole welt ledge step!
        const tWelt = (sa + 0.22) / 0.30;
        const flare = lerp(spec.soleWeltExtra, 0, tWelt * 0.75);
        const edgeX = Math.sign(ca) * Math.pow(Math.abs(ca), 0.78);
        xMed = spec.xShiftMed + edgeX * (baseHalfW + flare);
        y = lerp(spec.soleBottomY, spec.weltHeightY, tWelt);
      } else {
        // Sculpted structured upper vamp
        const edgeX = Math.sign(ca) * Math.pow(Math.abs(ca), 0.88);
        xMed = spec.xShiftMed + edgeX * baseHalfW;
        const dorsalH = lerp(spec.topHeightLat, spec.topHeightMed, clamp((ca + 1) * 0.5, 0, 1));
        const dome = Math.pow(clamp(sa, 0, 1), 0.72);
        y = lerp(spec.weltHeightY, dorsalH, dome);
      }
      ring.push(toWorldPoint(xMed, y, z));
    }
    return ring;
  };

  // --- Boot cuff tucked cleanly inside the shin so there is ZERO gap from any angle ---
  const cuffInner = makeShaftRing({
    y: cuffTopY - 0.002 * fs,
    zOffset: cuffInfo.center[2] - baseZ,
    halfW: cuffInfo.halfW * 0.90,
    halfDFront: cuffInfo.halfD * 0.90,
    halfDBack: cuffInfo.halfD * 0.90,
    centerX: cuffInfo.center[0],
  });
  const cuffTop = makeShaftRing({
    y: cuffTopY,
    zOffset: cuffInfo.center[2] - baseZ,
    halfW: cuffInfo.halfW + 0.0065 * fs,
    halfDFront: cuffInfo.halfD + 0.0065 * fs,
    halfDBack: cuffInfo.halfD + 0.0060 * fs,
    centerX: cuffInfo.center[0],
  });
  const cuffLip = makeShaftRing({
    y: cuffTopY - 0.015 * fs,
    zOffset: cuffInfo.center[2] - baseZ,
    halfW: cuffInfo.halfW + 0.0072 * fs,
    halfDFront: cuffInfo.halfD + 0.0072 * fs,
    halfDBack: cuffInfo.halfD + 0.0065 * fs,
    centerX: cuffInfo.center[0],
  });
  const shaftMid = makeShaftRing({
    y: ankleY + 0.036 * fs,
    zOffset: (cuffInfo.center[2] - baseZ) * 0.45,
    halfW: shinHW + 0.0048 * fs,
    halfDFront: shinHD + 0.0055 * fs,
    halfDBack: shinHD + 0.0048 * fs,
    centerX: lerp(ankleInfo.center[0], cuffInfo.center[0], 0.45),
  });
  // Ankle flex zone (50/50 weight)
  const bootAnkle = makeShaftRing({
    y: ankleY + 0.006 * fs,
    zOffset: 0.002 * fs,
    halfW: shinHW + 0.0055 * fs,
    halfDFront: shinHD + 0.011 * fs,
    halfDBack: shinHD + 0.009 * fs,
    centerX: ankleInfo.center[0],
  });

  // Transition ring turning into solid heel counter (rear drops) and smooth instep vamp (monotonic Z!)
  const bootHeelW = Math.max(shinHW + 0.006 * fs, bootW * 0.80);
  const bootHeelVamp: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const { ca, sa } = dirs[i];
    const isFront = clamp((sa + 1) * 0.5, 0, 1);
    const w = lerp(bootHeelW * 0.96, bootW * 0.80, isFront);
    const xMed = ca * w;
    const zBack = -0.050 * fs;
    const zFront = 0.030 * fs;
    const z = lerp(zBack, zFront, isFront);
    const y = lerp(0.028 * fs, 0.058 * fs, Math.pow(isFront, 0.88));
    bootHeelVamp.push(toWorldPoint(xMed, y, z));
  }

  // Grounded flat block heel (flat at y = 0, strictly monotonic front edge z = +0.046*fs < waist z = +0.064*fs!)
  const bootHeelBase: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const { ca, sa } = dirs[i];
    const isFront = clamp((sa + 1) * 0.5, 0, 1);
    const w = lerp(bootHeelW, bootW * 0.84, isFront) + (sa < 0.08 ? 0.003 * fs : 0);
    const xMed = ca * w;
    const zBack = -0.052 * fs;
    const zFront = 0.046 * fs;
    const z = lerp(zBack, zFront, isFront);
    let y: number;
    if (sa <= -0.20) {
      y = 0;
    } else if (sa < 0.12) {
      y = lerp(0, 0.016 * fs, (sa + 0.20) / 0.32);
    } else {
      y = lerp(0.016 * fs, 0.052 * fs, Math.pow(clamp((sa - 0.12) / 0.88, 0, 1), 0.76));
    }
    bootHeelBase.push(toWorldPoint(xMed, y, z));
  }

  // Sculpted waist/arch cutout (strictly monotonic forward of heel base!)
  const bootWaist = makeBootCrossRing({
    zCenter: 0.062 * fs,
    halfWMed: bootW * 0.76,
    halfWLat: bootW * 0.80,
    topHeightMed: 0.048 * fs,
    topHeightLat: 0.040 * fs,
    soleBottomY: 0.009 * fs,
    soleWeltExtra: 0.0020 * fs,
    weltHeightY: 0.016 * fs,
    zMedBias: 0.003 * fs,
    zLatBias: -0.003 * fs,
    xShiftMed: 0,
    flattenSole: false,
  });

  // Grounded forefoot outsole with crisp welt step (flush y = 0!)
  const bootBall = makeBootCrossRing({
    zCenter: 0.106 * fs,
    halfWMed: bootW * 0.94,
    halfWLat: bootW * 0.94,
    topHeightMed: 0.040 * fs,
    topHeightLat: 0.034 * fs,
    soleBottomY: 0,
    soleWeltExtra: 0.0036 * fs,
    weltHeightY: 0.012 * fs,
    zMedBias: 0.005 * fs,
    zLatBias: -0.005 * fs,
    xShiftMed: 0.001 * fs,
    flattenSole: true,
  });

  // Tapered fuller almond toe box
  const bootToeMid = makeBootCrossRing({
    zCenter: 0.140 * fs,
    halfWMed: bootW * 0.80,
    halfWLat: bootW * 0.76,
    topHeightMed: 0.032 * fs,
    topHeightLat: 0.027 * fs,
    soleBottomY: 0.0005 * fs,
    soleWeltExtra: 0.0030 * fs,
    weltHeightY: 0.011 * fs,
    zMedBias: 0.005 * fs,
    zLatBias: -0.007 * fs,
    xShiftMed: 0.002 * fs,
    flattenSole: false,
  });

  // Sleek closed toe tip with gentle toe spring
  const bootToeTip = makeBootCrossRing({
    zCenter: 0.160 * fs,
    halfWMed: bootW * 0.50,
    halfWLat: bootW * 0.48,
    topHeightMed: 0.023 * fs,
    topHeightLat: 0.020 * fs,
    soleBottomY: 0.0030 * fs,
    soleWeltExtra: 0.0018 * fs,
    weltHeightY: 0.011 * fs,
    zMedBias: 0.004 * fs,
    zLatBias: -0.007 * fs,
    xShiftMed: 0.003 * fs,
    flattenSole: false,
  });

  const chain: Array<{ pts: Vec3[]; uvV: number; hard?: boolean; lowerW: number; footW: number }> = [
    { pts: cuffInner, uvV: 0.0, hard: true, lowerW: 1.0, footW: 0.0 },
    { pts: cuffTop, uvV: 0.06, hard: true, lowerW: 1.0, footW: 0.0 },
    { pts: cuffLip, uvV: 0.14, hard: false, lowerW: 1.0, footW: 0.0 },
    { pts: shaftMid, uvV: 0.28, hard: false, lowerW: 0.85, footW: 0.15 },
    { pts: bootAnkle, uvV: 0.42, hard: false, lowerW: 0.50, footW: 0.50 },
    { pts: bootHeelVamp, uvV: 0.56, hard: false, lowerW: 0.15, footW: 0.85 },
    { pts: bootHeelBase, uvV: 0.68, hard: false, lowerW: 0.0, footW: 1.0 },
    { pts: bootWaist, uvV: 0.78, hard: false, lowerW: 0.0, footW: 1.0 },
    { pts: bootBall, uvV: 0.88, hard: false, lowerW: 0.0, footW: 1.0 },
    { pts: bootToeMid, uvV: 0.95, hard: false, lowerW: 0.0, footW: 1.0 },
    { pts: bootToeTip, uvV: 1.0, hard: false, lowerW: 0.0, footW: 1.0 },
  ];

  const tris: RawBodyTri[] = [];
  const meta: TriMeta = { pieceId: footId, layerId: 'base', materialRole: 'base' };
  for (let i = 0; i < chain.length - 1; i++) {
    const a = chain[i];
    const b = chain[i + 1];
    emitLoftRingStrip(
      tris,
      a.pts,
      b.pts,
      makeUvRow(n, a.uvV),
      makeUvRow(n, b.uvV),
      { diagonal: 'auto', hard: Boolean(a.hard && b.hard), meta },
    );
  }

  // Watertight caps: top cuff tucked inside shin (+Y), toe tip (+Z)
  emitPoleFreeCap(tris, cuffInner, [0, 1, 0], 0, true, meta);
  emitPoleFreeCap(tris, bootToeTip, [0, 0.08, 1], 0.004 * fs, false, meta);

  const weightLookup = new Map<string, [number, number]>();
  for (const r of chain) {
    for (const p of r.pts) {
      weightLookup.set(keyFor(p), [r.lowerW, r.footW]);
    }
  }

  const compiled = compileBodyTriangles(tris, 40);
  const metrics = inspectCompiledGeometry(compiled.positions);

  const lowerBoneIdx = CANONICAL_BONES.indexOf(lowerId);
  const footBoneIdx = CANONICAL_BONES.indexOf(footId);
  const vertexCount = tris.length * 3;
  const skinIndices = new Uint16Array(vertexCount * 4);
  const skinWeights = new Float32Array(vertexCount * 4);

  for (let i = 0; i < tris.length; i++) {
    const tri = tris[i];
    const corners: Vec3[] = [tri.a, tri.b, tri.c];
    for (let k = 0; k < 3; k++) {
      const vi = i * 3 + k;
      const p = corners[k];
      const found = weightLookup.get(keyFor(p));
      const [lw, fw] = found ?? (p[1] > cuffTopY - 0.01 ? [1, 0] : [0, 1]);
      if (fw <= 1e-6) {
        skinIndices[vi * 4] = lowerBoneIdx;
        skinWeights[vi * 4] = 1;
      } else if (lw <= 1e-6) {
        skinIndices[vi * 4] = footBoneIdx;
        skinWeights[vi * 4] = 1;
      } else {
        const sum = lw + fw;
        skinIndices[vi * 4] = lowerBoneIdx;
        skinIndices[vi * 4 + 1] = footBoneIdx;
        skinWeights[vi * 4] = lw / sum;
        skinWeights[vi * 4 + 1] = fw / sum;
      }
    }
  }

  return {
    regionId: footId,
    slot: footFrame.slot,
    bone: footId,
    layerId: 'base',
    pieceId: footId,
    materialRole: 'base',
    positions: compiled.positions,
    normals: compiled.normals,
    outlineNormals: compiled.outlineNormals,
    uvs: compiled.uvs,
    skinIndices,
    skinWeights,
    diagnostics: {
      triangleCount: compiled.triangleCount,
      ...metrics,
    },
  };
}

function lowerLegFrameEndY(frame: RegionFrame): number {
  return frame.end[1];
}
