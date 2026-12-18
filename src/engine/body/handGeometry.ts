import {
  emitLoftRingStrip,
  emitRecessedSocket,
  type RawBodyTri,
  type TriMeta,
  type UV,
  type Vec3,
} from './kernel';
import type { RegionFrame } from './frames';
import type { BodyGuideRecipe, BodyJointConfig, BodyRegionRecipe, BodySection } from './recipe';

export interface ProceduralHandOptions {
  frame: RegionFrame;
  region: BodyRegionRecipe;
  handMode?: BodyGuideRecipe['handMode'];
  proxJoint?: BodyJointConfig;
  meta: TriMeta;
}

interface LocalHandPoint {
  t: number;
  /** Positive = palm (medial / inward toward body), Negative = dorsum (lateral / outward). */
  palmU: number;
  /** Positive = radial / thumb & index side (+forward / anterior), Negative = ulnar / pinky side (-forward / posterior). */
  breadthV: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleHandRatio(
  sections: BodySection[],
  targetT: number,
): { widthRatio: number; depthRatio: number; offsetU: number; offsetV: number } {
  if (sections.length === 0) {
    return { widthRatio: 0.85, depthRatio: 0.72, offsetU: 0, offsetV: 0 };
  }
  if (targetT <= sections[0].t) {
    const s = sections[0];
    return { widthRatio: s.widthRatio, depthRatio: s.depthRatio, offsetU: s.offsetU, offsetV: s.offsetV };
  }
  const last = sections[sections.length - 1];
  if (targetT >= last.t) {
    return { widthRatio: last.widthRatio, depthRatio: last.depthRatio, offsetU: last.offsetU, offsetV: last.offsetV };
  }
  for (let i = 0; i < sections.length - 1; i++) {
    const a = sections[i];
    const b = sections[i + 1];
    if (targetT >= a.t && targetT <= b.t) {
      const span = Math.max(1e-6, b.t - a.t);
      const alpha = (targetT - a.t) / span;
      return {
        widthRatio: lerp(a.widthRatio, b.widthRatio, alpha),
        depthRatio: lerp(a.depthRatio, b.depthRatio, alpha),
        offsetU: lerp(a.offsetU, b.offsetU, alpha),
        offsetV: lerp(a.offsetV, b.offsetV, alpha),
      };
    }
  }
  return { widthRatio: last.widthRatio, depthRatio: last.depthRatio, offsetU: last.offsetU, offsetV: last.offsetV };
}

function resolveHandPoint(
  frame: RegionFrame,
  palmSignU: number,
  p: LocalHandPoint,
): Vec3 {
  const cx = frame.start[0] + (frame.end[0] - frame.start[0]) * p.t;
  const cy = frame.start[1] + (frame.end[1] - frame.start[1]) * p.t;
  const cz = frame.start[2] + (frame.end[2] - frame.start[2]) * p.t;
  const uMeters = palmSignU * p.palmU;
  const vMeters = p.breadthV;
  return [
    cx + frame.across[0] * uMeters + frame.forward[0] * vMeters,
    cy + frame.across[1] * uMeters + frame.forward[1] * vMeters,
    cz + frame.across[2] * uMeters + frame.forward[2] * vMeters,
  ];
}

function makeUvRow(n: number, v: number): UV[] {
  const row: UV[] = [];
  for (let i = 0; i < n; i++) {
    row.push([i / n, v]);
  }
  return row;
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function normalize3(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  if (l < 1e-9) return [0, 1, 0];
  return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * Economical watertight cap (`n - 2` triangles for an `n`-gon ring) that preserves
 * exact shared ring vertices (`unpairedEdges === 0`) and outward orientation.
 */
function emitEconomicalCap(
  tris: RawBodyTri[],
  ring: Vec3[],
  outwardDir: Vec3,
  meta: TriMeta,
): void {
  const n = ring.length;
  if (n < 3) return;
  const p0 = ring[0];
  for (let i = 1; i < n - 1; i++) {
    const p1 = ring[i];
    const p2 = ring[i + 1];
    const normal = cross3(sub3(p1, p0), sub3(p2, p0));
    if (dot3(normal, outwardDir) < 0) {
      tris.push({
        a: [p0[0], p0[1], p0[2]],
        b: [p2[0], p2[1], p2[2]],
        c: [p1[0], p1[1], p1[2]],
        uvA: [0.5, 0.5],
        uvB: [0.5, 0.5],
        uvC: [0.5, 0.5],
        hard: false,
        pieceId: meta.pieceId,
        layerId: meta.layerId,
        materialRole: meta.materialRole,
      });
    } else {
      tris.push({
        a: [p0[0], p0[1], p0[2]],
        b: [p1[0], p1[1], p1[2]],
        c: [p2[0], p2[1], p2[2]],
        uvA: [0.5, 0.5],
        uvB: [0.5, 0.5],
        uvC: [0.5, 0.5],
        hard: false,
        pieceId: meta.pieceId,
        layerId: meta.layerId,
        materialRole: meta.materialRole,
      });
    }
  }
}

/**
 * Emits a watertight tapered tubular digit (thumb or index finger) along a 3D spine
 * using a right-handed (side, along, normal) frame so outward normals are guaranteed
 * for both left and right hands.
 */
function emitSculptedDigit(
  tris: RawBodyTri[],
  spine: Vec3[],
  radii: Array<[number, number]>,
  refUp: Vec3,
  sides: number,
  meta: TriMeta,
): void {
  const rings: Vec3[][] = [];
  const uvs: UV[][] = [];

  for (let i = 0; i < spine.length; i++) {
    const prev = spine[Math.max(0, i - 1)];
    const next = spine[Math.min(spine.length - 1, i + 1)];
    const along = normalize3(sub3(next, prev));

    // Project refUp orthogonal to along to form a stable dorsal/palmar axis
    const d = dot3(refUp, along);
    let up: Vec3 = [
      refUp[0] - along[0] * d,
      refUp[1] - along[1] * d,
      refUp[2] - along[2] * d,
    ];
    if (Math.hypot(up[0], up[1], up[2]) < 1e-5) {
      const fb: Vec3 = Math.abs(along[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      const fd = dot3(fb, along);
      up = [fb[0] - along[0] * fd, fb[1] - along[1] * fd, fb[2] - along[2] * fd];
    }
    const forward = normalize3(up);
    // cross(along, forward) gives right-handed (across, along, forward) with det = +1
    const across = normalize3(cross3(along, forward));

    const [rAcross, rForward] = radii[i];
    const c = spine[i];
    const ring: Vec3[] = [];
    for (let k = 0; k < sides; k++) {
      const ang = Math.PI * 0.5 + (k / sides) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      // Slight dorsal/palmar pad flattening on the distal rings
      const padFlatten = i >= spine.length - 2 && sa < 0 ? 0.88 : 1.0;
      const u = ca * rAcross;
      const v = sa * rForward * padFlatten;
      ring.push([
        c[0] + across[0] * u + forward[0] * v,
        c[1] + across[1] * u + forward[1] * v,
        c[2] + across[2] * u + forward[2] * v,
      ]);
    }
    rings.push(ring);
    uvs.push(makeUvRow(sides, i / Math.max(1, spine.length - 1)));
  }

  for (let i = 0; i < rings.length - 1; i++) {
    emitLoftRingStrip(tris, rings[i], rings[i + 1], uvs[i], uvs[i + 1], {
      diagonal: 'auto',
      meta,
    });
  }

  const startDir = normalize3(sub3(spine[0], spine[1]));
  const endDir = normalize3(sub3(spine[spine.length - 1], spine[spine.length - 2]));
  emitEconomicalCap(tris, rings[0], startDir, meta);
  emitEconomicalCap(tris, rings[rings.length - 1], endDir, meta);
}

/**
 * Builds an anatomical, economical PS2-era human hand in the region's canonical frame:
 * - Seamless 8-gon wrist continuity matching `lowerArm` at t = 0
 * - Sculpted palm with cupped hollow, convex dorsum, thenar/hypothenar fullness, and subtle pronation
 * - Arched metacarpal knuckle line with natural stepped finger lengths (middle longest, pinky shortest)
 * - Subtle finger separation via a distinct sculpted index finger + gently grooved 3-finger (middle/ring/pinky) cascade
 * - Anatomically placed opposing 3-segment thumb emerging from the anterior-palmar thenar eminence
 * - Respects `region.handMode` ('open' relaxed curl vs 'grip' closed curl) and `proportions.handScale`
 * - Exact bilateral L/R mirror symmetry with guaranteed outward normals and watertight manifold topology
 */
export function emitProceduralHandPiece(opts: ProceduralHandOptions): RawBodyTri[] {
  const { frame, region, proxJoint, meta } = opts;
  const tris: RawBodyTri[] = [];
  const isLeft = region.id === 'hand.L';
  // In canonical right-handed arm frame:
  // hand.L (+X): +across points toward -X (medial/inward toward body) -> palmSignU = +1
  // hand.R (-X): +across points toward -X (lateral/outward)           -> palmSignU = -1
  const palmSignU = isLeft ? 1 : -1;
  const isGrip = (opts.handMode ?? 'open') === 'grip';
  const curl = isGrip ? 1.0 : 0.38;

  // Read recipe scale cues so Regular Human, Elegant Human, Vanguard, Specter all preserve their intended delicacy/bulk
  const wristSec = sampleHandRatio(region.sections, 0);
  const palmSec = sampleHandRatio(region.sections, 0.48);
  const tipSec = sampleHandRatio(region.sections, 1.0);

  const wristHalfU = frame.neutralHalfWidthStart * wristSec.widthRatio;
  const wristHalfV = frame.neutralHalfDepthStart * wristSec.depthRatio;

  // Normalize scale factor from recipe palm ratios (Regular Human ~1.0, Elegant Human ~0.85)
  const palmScale = Math.max(0.72, Math.min(1.35, palmSec.widthRatio / 1.04));
  const thicknessScale = Math.max(0.72, Math.min(1.35, palmSec.depthRatio / 0.80));
  const tipScale = Math.max(0.70, Math.min(1.30, tipSec.widthRatio / 0.74));

  // Hand anatomical dimensions scaled cleanly by frame.length (0.11 * handScale)
  const handLen = frame.length; // ~0.11m base; fingers extend to t ~ 1.36 (~15.0cm total)
  const palmHalfBreadth = Math.max(wristHalfV * 1.18, handLen * 0.345 * palmScale); // ~3.8cm half-width -> 7.6cm palm
  const palmHalfThick = Math.max(0.010, handLen * 0.132 * thicknessScale); // ~1.45cm half-thick -> 2.9cm palm

  // Slight natural relaxed pronation cant (~9 deg): palm faces mostly medial and slightly posterior
  const pronationRad = 0.15;
  const cosP = Math.cos(pronationRad);
  const sinP = Math.sin(pronationRad);

  const applyCant = (
    t: number,
    palmU: number,
    breadthV: number,
    cantWeight: number,
  ): LocalHandPoint => {
    const a = pronationRad * cantWeight;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // Rotate in (palmU, breadthV) plane so palm tilts slightly posteriorly (-V) as hand moves distally
    return {
      t,
      palmU: palmU * ca + breadthV * sa,
      breadthV: -palmU * sa + breadthV * ca,
    };
  };

  // --- PART 1: Continuous 8-sided Wrist -> Carpal -> Palm -> Grouped 3-Finger Cascade (Middle, Ring, Pinky) ---
  // 8-vertex ring around the cross-section in local (palmU, breadthV) coordinates:
  // Order in (palmU, breadthV) when palmSignU = +1 is CCW:
  //   0: radial edge (+breadthV, 0)
  //   1: dorsal radial (+0.52*breadthV, -dorsal)
  //   2: dorsal center (0, -dorsal)
  //   3: dorsal ulnar (-0.58*breadthV, -dorsal)
  //   4: ulnar/pinky edge (-breadthV, 0)
  //   5: palmar ulnar / hypothenar (-0.58*breadthV, +palmar)
  //   6: palmar center / hollow (0, +palmar)
  //   7: palmar radial / thenar (+0.52*breadthV, +palmar)
  interface PalmRingSpec {
    tBase: number;
    /** [uMin(-dorsal), uMax(+palmar)] half-thicknesses */
    dorsalThick: number;
    palmarThick: number;
    /** [vPinky(-), vRadial(+)] half-breadths */
    vRadial: number;
    vPinky: number;
    /** Palmward curve offset (+palmU) */
    curveU: number;
    /** Slight radial/ulnar shift (+breadthV) */
    shiftV: number;
    /** Palmar hollow depth at center (k=6) */
    palmHollow: number;
    /** Thenar eminence swell (k=7) */
    thenarSwell: number;
    /** Hypothenar swell (k=5) */
    hypothenarSwell: number;
    /** Dorsal ridge / subtle groove modulation on fingers */
    fingerGroove: number;
    /** Per-vertex longitudinal arch offsets along t (for knuckle arch & stepped finger tips) */
    dtRadial: number;
    dtMid: number;
    dtRing: number;
    dtPinky: number;
    /** How strongly the relaxed pronation cant applies (0 at wrist to match forearm, 1 at palm/fingers) */
    cantWeight: number;
    /** Roundness factor for corners (0.707 = octagon/ellipse, 0.84 = squared palm) */
    cornerFactor: number;
  }

  const palmRings: PalmRingSpec[] = [
    // r0: Wrist base (tucked cleanly inside forearm wrist with matched octagon proportions for seamless continuity)
    {
      tBase: proxJoint?.mode === 'ballCup' ? 0.0 : -0.04,
      dorsalThick: wristHalfU * 0.90,
      palmarThick: wristHalfU * 0.90,
      vRadial: wristHalfV * 1.02,
      vPinky: wristHalfV * 1.02,
      curveU: 0,
      shiftV: 0,
      palmHollow: 0,
      thenarSwell: 0,
      hypothenarSwell: 0,
      fingerGroove: 0,
      dtRadial: 0,
      dtMid: 0,
      dtRing: 0,
      dtPinky: 0,
      cantWeight: 0.0,
      cornerFactor: 0.72,
    },
    // r1: Carpal / wrist neck (smooth taper from forearm into subtle wrist constriction before palm broadens)
    {
      tBase: 0.18,
      dorsalThick: lerp(wristHalfU * 0.80, palmHalfThick * 1.08, 0.55),
      palmarThick: lerp(wristHalfU * 0.82, palmHalfThick * 1.22, 0.55),
      vRadial: lerp(wristHalfV * 1.02, palmHalfBreadth * 0.82, 0.55),
      vPinky: lerp(wristHalfV * 1.02, palmHalfBreadth * 0.78, 0.55),
      curveU: handLen * 0.012,
      shiftV: handLen * 0.006,
      palmHollow: palmHalfThick * 0.10,
      thenarSwell: palmHalfThick * 0.42,
      hypothenarSwell: palmHalfThick * 0.18,
      fingerGroove: 0,
      dtRadial: 0.01,
      dtMid: 0.015,
      dtRing: 0.0,
      dtPinky: -0.02,
      cantWeight: 0.38,
      cornerFactor: 0.76,
    },
    // r2: Metacarpal knuckle arch (broadest palm, gently convex dorsum & cupped palm)
    {
      tBase: 0.60,
      dorsalThick: palmHalfThick * 1.02,
      palmarThick: palmHalfThick * 0.96,
      vRadial: palmHalfBreadth * 0.94,
      vPinky: palmHalfBreadth * 0.88,
      curveU: handLen * (0.045 + curl * 0.03),
      shiftV: handLen * 0.008,
      palmHollow: palmHalfThick * 0.24,
      thenarSwell: palmHalfThick * 0.18,
      hypothenarSwell: palmHalfThick * 0.14,
      fingerGroove: palmHalfThick * 0.08,
      dtRadial: 0.03,
      dtMid: 0.065,
      dtRing: 0.01,
      dtPinky: -0.075,
      cantWeight: 1.0,
      cornerFactor: 0.82,
    },
    // r3: Proximal phalanges of Middle + Ring + Pinky (nested closely at web, subtle air separation distally)
    {
      tBase: 0.88,
      dorsalThick: palmHalfThick * 0.74,
      palmarThick: palmHalfThick * 0.70,
      vRadial: palmHalfBreadth * 0.55,
      vPinky: palmHalfBreadth * 0.84,
      curveU: handLen * (0.115 + curl * 0.13),
      shiftV: -handLen * 0.008,
      palmHollow: 0,
      thenarSwell: 0,
      hypothenarSwell: 0,
      fingerGroove: palmHalfThick * 0.22,
      dtRadial: 0.04,
      dtMid: 0.07,
      dtRing: 0.01,
      dtPinky: -0.10,
      cantWeight: 1.0,
      cornerFactor: 0.80,
    },
    // r4: Middle phalanges (natural relaxed cascade curl, crisp middle/ring/pinky groove)
    {
      tBase: 1.12 - curl * 0.07,
      dorsalThick: palmHalfThick * 0.58 * tipScale,
      palmarThick: palmHalfThick * 0.54 * tipScale,
      vRadial: palmHalfBreadth * 0.48,
      vPinky: palmHalfBreadth * 0.74,
      curveU: handLen * (0.205 + curl * 0.27),
      shiftV: -handLen * 0.015,
      palmHollow: 0,
      thenarSwell: 0,
      hypothenarSwell: 0,
      fingerGroove: palmHalfThick * 0.26,
      dtRadial: 0.05,
      dtMid: 0.08,
      dtRing: 0.01,
      dtPinky: -0.125,
      cantWeight: 1.0,
      cornerFactor: 0.78,
    },
    // r5: Fingertip arch (middle longest, ring stepped, pinky shortest & gently curled inward)
    {
      tBase: 1.29 - curl * 0.14,
      dorsalThick: palmHalfThick * 0.34 * tipScale,
      palmarThick: palmHalfThick * 0.32 * tipScale,
      vRadial: palmHalfBreadth * 0.38,
      vPinky: palmHalfBreadth * 0.56,
      curveU: handLen * (0.285 + curl * 0.37),
      shiftV: -handLen * 0.022,
      palmHollow: 0,
      thenarSwell: 0,
      hypothenarSwell: 0,
      fingerGroove: palmHalfThick * 0.18,
      dtRadial: 0.04,
      dtMid: 0.075,
      dtRing: -0.01,
      dtPinky: -0.15,
      cantWeight: 1.0,
      cornerFactor: 0.74,
    },
  ];

  const worldRings: Vec3[][] = [];
  const uvRings: UV[][] = [];

  for (let ri = 0; ri < palmRings.length; ri++) {
    const r = palmRings[ri];
    const cf = r.cornerFactor;
    const midV = (r.vRadial - r.vPinky) * 0.5 + r.shiftV;
    const radEdgeV = r.vRadial + r.shiftV;
    const ulnEdgeV = -r.vPinky + r.shiftV;

    // 8-vertex contour in (palmU, breadthV), CCW when palmSignU = +1
    const localRing: LocalHandPoint[] = [
      // 0: radial edge
      applyCant(r.tBase + r.dtRadial, r.curveU, radEdgeV, r.cantWeight),
      // 1: dorsal radial (index/middle knuckle)
      applyCant(
        r.tBase + r.dtMid,
        r.curveU - r.dorsalThick * cf,
        lerp(midV, radEdgeV, 0.52),
        r.cantWeight,
      ),
      // 2: dorsal center (middle-ring groove on fingers, convex back on palm)
      applyCant(
        r.tBase + lerp(r.dtMid, r.dtRing, 0.5),
        r.curveU - r.dorsalThick + r.fingerGroove,
        midV,
        r.cantWeight,
      ),
      // 3: dorsal ulnar (ring/pinky knuckle)
      applyCant(
        r.tBase + r.dtRing,
        r.curveU - r.dorsalThick * cf,
        lerp(midV, ulnEdgeV, 0.56),
        r.cantWeight,
      ),
      // 4: ulnar/pinky edge
      applyCant(r.tBase + r.dtPinky, r.curveU + (ri >= 3 ? handLen * 0.03 * (ri - 2) : 0), ulnEdgeV, r.cantWeight),
      // 5: palmar ulnar (hypothenar)
      applyCant(
        r.tBase + r.dtRing,
        r.curveU + (r.palmarThick + r.hypothenarSwell) * cf + (ri >= 3 ? handLen * 0.02 * (ri - 2) : 0),
        lerp(midV, ulnEdgeV, 0.56),
        r.cantWeight,
      ),
      // 6: palmar center (cupped palm hollow / inter-finger groove)
      applyCant(
        r.tBase + lerp(r.dtMid, r.dtRing, 0.5),
        r.curveU + r.palmarThick - r.palmHollow - r.fingerGroove,
        midV,
        r.cantWeight,
      ),
      // 7: palmar radial (thenar pad)
      applyCant(
        r.tBase + r.dtMid,
        r.curveU + (r.palmarThick + r.thenarSwell) * cf,
        lerp(midV, radEdgeV, 0.52),
        r.cantWeight,
      ),
    ];

    // Preserve CCW 2D winding in (across, forward) when palmSignU = -1 (hand.R)
    // while keeping index 0 anchored on the exact mirrored radial edge vertex.
    const ordered = palmSignU > 0 ? localRing : [localRing[0], ...localRing.slice(1).reverse()];
    worldRings.push(ordered.map((lp) => resolveHandPoint(frame, palmSignU, lp)));
    uvRings.push(makeUvRow(ordered.length, ri / (palmRings.length - 1)));
  }

  for (let i = 0; i < worldRings.length - 1; i++) {
    emitLoftRingStrip(tris, worldRings[i], worldRings[i + 1], uvRings[i], uvRings[i + 1], {
      diagonal: region.diagonal,
      meta,
    });
  }

  const negAlong: Vec3 = [-frame.along[0], -frame.along[1], -frame.along[2]];
  if (proxJoint?.mode === 'ballCup' && proxJoint.owner === 'parent') {
    const r = Math.min(wristHalfU, wristHalfV);
    emitRecessedSocket(tris, worldRings[0], negAlong, r * proxJoint.recess, proxJoint.inset, meta);
  } else if (region.capStart === 'recessed') {
    const r = Math.min(wristHalfU, wristHalfV);
    emitRecessedSocket(tris, worldRings[0], negAlong, r * 0.25, 0.82, meta);
  } else {
    emitEconomicalCap(tris, worldRings[0], negAlong, meta);
  }
  emitEconomicalCap(tris, worldRings[worldRings.length - 1], frame.along, meta);

  // Reference palm-normal direction in world space (used to orient digit cross-sections cleanly)
  const palmNormalWorld = normalize3([
    frame.across[0] * (palmSignU * cosP) - frame.forward[0] * sinP,
    frame.across[1] * (palmSignU * cosP) - frame.forward[1] * sinP,
    frame.across[2] * (palmSignU * cosP) - frame.forward[2] * sinP,
  ]);

  // --- PART 2: Distinct Sculpted Index Finger (5-sided, 4 rings = 36 tris) ---
  // Seated cleanly inside the radial knuckle of the palm, touching near the web and opening
  // into a subtle, graceful relaxed separation from the middle/ring/pinky cascade.
  const indexCurl = curl * 0.80;
  const indexVBase = palmHalfBreadth * 0.73;
  const indexRadAcross = palmHalfBreadth * 0.22;
  const indexRadThick = palmHalfThick * 0.62;

  const indexSpine: Vec3[] = [
    resolveHandPoint(frame, palmSignU, applyCant(0.50, handLen * 0.042, indexVBase - palmHalfBreadth * 0.06, 1.0)),
    resolveHandPoint(frame, palmSignU, applyCant(0.84, handLen * (0.082 + indexCurl * 0.10), indexVBase, 1.0)),
    resolveHandPoint(frame, palmSignU, applyCant(1.08 - indexCurl * 0.05, handLen * (0.148 + indexCurl * 0.22), indexVBase - palmHalfBreadth * 0.02, 1.0)),
    resolveHandPoint(frame, palmSignU, applyCant(1.25 - indexCurl * 0.11, handLen * (0.205 + indexCurl * 0.32), indexVBase - palmHalfBreadth * 0.07, 1.0)),
  ];

  emitSculptedDigit(
    tris,
    indexSpine,
    [
      [indexRadAcross * 0.94, indexRadThick * 0.84],
      [indexRadAcross * 0.92, indexRadThick * 0.86],
      [indexRadAcross * 0.76 * tipScale, indexRadThick * 0.72 * tipScale],
      [indexRadAcross * 0.52 * tipScale, indexRadThick * 0.48 * tipScale],
    ],
    palmNormalWorld,
    5,
    { ...meta, pieceId: `${region.id}.index` },
  );

  // --- PART 3: Sculpted Opposing Thumb (5-sided, 4 rings = 36 tris) ---
  // Deeply integrated inside the anterior-palmar thenar eminence so no proximal corner
  // pokes out dorsally, flowing smoothly through the thumb web into a relaxed opposing curve.
  const thumbRad = palmHalfBreadth * 0.27;
  const thumbThick = palmHalfThick * 0.76;
  const thumbInward = isGrip ? 0.25 : 0.14;

  const thumbSpine: Vec3[] = [
    // Deeply nested inside the palmar thenar pad (keeps dorsal-radial silhouette clean)
    resolveHandPoint(frame, palmSignU, applyCant(0.22, palmHalfThick * 0.42, palmHalfBreadth * 0.38, 0.65)),
    // Carpometacarpal / thenar bridge angling anterior & palmward
    resolveHandPoint(frame, palmSignU, applyCant(0.41, palmHalfThick * 0.90 + handLen * 0.028, palmHalfBreadth * 0.92, 0.88)),
    // Proximal phalanx / IP joint curving forward-down-inward
    resolveHandPoint(frame, palmSignU, applyCant(0.62, palmHalfThick * 1.22 + handLen * (0.078 + thumbInward * 0.32), palmHalfBreadth * (1.12 - (isGrip ? 0.16 : 0)), 1.0)),
    // Distal pad gently opposing the index finger
    resolveHandPoint(frame, palmSignU, applyCant(0.80, palmHalfThick * 1.18 + handLen * (0.125 + thumbInward * 0.56), palmHalfBreadth * (0.98 - (isGrip ? 0.26 : 0)), 1.0)),
  ];

  emitSculptedDigit(
    tris,
    thumbSpine,
    [
      [thumbRad * 1.18, thumbThick * 1.06],
      [thumbRad * 1.04, thumbThick * 0.96],
      [thumbRad * 0.84, thumbThick * 0.80],
      [thumbRad * 0.62, thumbThick * 0.56],
    ],
    palmNormalWorld,
    5,
    { ...meta, pieceId: `${region.id}.thumb` },
  );

  return tris;
}
