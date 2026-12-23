import * as THREE from 'three';
import {
  type BodyRegionId,
  type RegionFrame,
} from '../body/frames';
import {
  compileBodyTriangles,
  emitLoftRingStrip,
  inspectCompiledGeometry,
  type RawBodyTri,
  type TriMeta,
  type UV,
  type Vec3,
} from '../body/kernel';
import type { CompiledBodyMotif } from '../body/compiler';
import {
  CANONICAL_BONES,
  GARMENT_RING_SPEC_VERSION,
  GarmentRingSpecSchema,
  type CanonicalBoneName,
  type GarmentRing,
  type GarmentRingPoint,
  type GarmentRingSpec,
  type GarmentRingWeight,
  type WardrobeLayer,
} from '../schema/characterSchema';

export interface GarmentRingCrossingDiagnostic {
  ringId: string;
  edges: Array<[number, number]>;
}

export interface GarmentRingSpecDiagnostic {
  valid: boolean;
  crossingRings: GarmentRingCrossingDiagnostic[];
  zeroAreaRings: string[];
}

export interface CompiledGarmentRingDiagnostics {
  triangleCount: number;
  signedVolume: number;
  unpairedEdges: number;
  minTriangleArea: number;
  crossingRings: GarmentRingCrossingDiagnostic[];
  zeroAreaRings: string[];
}

export interface CompiledRingWardrobePart {
  layerId: string;
  pieceId: string;
  kind: WardrobeLayer['kind'];
  anchors: string[];
  bone: CanonicalBoneName;
  geometry: THREE.BufferGeometry;
  motif: CompiledBodyMotif;
  diagnostics: CompiledGarmentRingDiagnostics;
}

const REGION_TO_BONE: Partial<Record<string, CanonicalBoneName>> = {
  pelvis: 'hips',
  waist: 'spine',
  chest: 'chest',
  neck: 'neck',
  head: 'head',
  'shoulder.L': 'shoulder.L',
  'shoulder.R': 'shoulder.R',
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

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function rotateArray<T>(arr: T[], shift: number): T[] {
  const n = arr.length;
  if (n === 0) return [];
  const s = ((shift % n) + n) % n;
  if (s === 0) return arr.slice();
  return [...arr.slice(s), ...arr.slice(0, s)];
}

function makeUniqueId(base: string, existing: Set<string>): string {
  const clean = base.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 40) || 'id';
  if (!existing.has(clean)) return clean;
  let idx = 1;
  while (idx < 10000) {
    const candidate = `${clean}_${idx}`;
    if (!existing.has(candidate)) return candidate;
    idx++;
  }
  throw new Error(`Unable to allocate unique ID from base "${base}"`);
}

function normalizeWeights(weights: GarmentRingWeight[]): GarmentRingWeight[] {
  const merged = new Map<CanonicalBoneName, number>();
  for (const w of weights) {
    if (w.weight <= 0) continue;
    merged.set(w.bone, (merged.get(w.bone) ?? 0) + w.weight);
  }
  const entries = [...merged.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const sum = entries.reduce((acc, [, v]) => acc + v, 0);
  if (sum <= 1e-8) {
    return [{ bone: weights[0]?.bone ?? 'hips', weight: 1 }];
  }
  return entries.map(([bone, weight]) => ({ bone, weight: weight / sum }));
}

function interpolateWeights(
  a: GarmentRingWeight[] | undefined,
  b: GarmentRingWeight[] | undefined,
  t: number,
  fallbackBoneA: CanonicalBoneName,
  fallbackBoneB: CanonicalBoneName,
): GarmentRingWeight[] {
  const wa = a && a.length > 0 ? normalizeWeights(a) : [{ bone: fallbackBoneA, weight: 1 }];
  const wb = b && b.length > 0 ? normalizeWeights(b) : [{ bone: fallbackBoneB, weight: 1 }];
  const blended = new Map<CanonicalBoneName, number>();
  for (const entry of wa) {
    blended.set(entry.bone, (blended.get(entry.bone) ?? 0) + entry.weight * (1 - t));
  }
  for (const entry of wb) {
    blended.set(entry.bone, (blended.get(entry.bone) ?? 0) + entry.weight * t);
  }
  return normalizeWeights([...blended.entries()].map(([bone, weight]) => ({ bone, weight })));
}

function boneForAnchor(anchor: string): CanonicalBoneName {
  return REGION_TO_BONE[anchor] ?? 'hips';
}

export function validateGarmentRingSpec(spec: GarmentRingSpec): GarmentRingSpec {
  const parsed = GarmentRingSpecSchema.parse(spec);
  const ringIds = new Set<string>();
  for (const ring of parsed.rings) {
    if (ringIds.has(ring.id)) {
      throw new Error(`Duplicate garment ring id: "${ring.id}"`);
    }
    ringIds.add(ring.id);
    const pointIds = new Set<string>();
    for (const pt of ring.points) {
      if (pointIds.has(pt.id)) {
        throw new Error(`Duplicate point id "${pt.id}" in ring "${ring.id}"`);
      }
      pointIds.add(pt.id);
    }
  }
  return parsed;
}

export function computePolygonSignedArea(points: ReadonlyArray<{ x: number; y: number }>): number {
  const n = points.length;
  if (n < 3) return 0;
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    area2 += a.x * b.y - b.x * a.y;
  }
  return area2 * 0.5;
}

function cross2(ox: number, oy: number, ax: number, ay: number, bx: number, by: number): number {
  return (ax - ox) * (by - oy) - (ay - oy) * (bx - ox);
}

function onSegment(px: number, py: number, qx: number, qy: number, rx: number, ry: number): boolean {
  const eps = 1e-9;
  return (
    rx >= Math.min(px, qx) - eps &&
    rx <= Math.max(px, qx) + eps &&
    ry >= Math.min(py, qy) - eps &&
    ry <= Math.max(py, qy) + eps
  );
}

function segmentsIntersect(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  d: { x: number; y: number },
): boolean {
  const eps = 1e-9;
  const d1 = cross2(c.x, c.y, d.x, d.y, a.x, a.y);
  const d2 = cross2(c.x, c.y, d.x, d.y, b.x, b.y);
  const d3 = cross2(a.x, a.y, b.x, b.y, c.x, c.y);
  const d4 = cross2(a.x, a.y, b.x, b.y, d.x, d.y);

  if (((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))) {
    return true;
  }
  if (Math.abs(d1) <= eps && onSegment(c.x, c.y, d.x, d.y, a.x, a.y)) return true;
  if (Math.abs(d2) <= eps && onSegment(c.x, c.y, d.x, d.y, b.x, b.y)) return true;
  if (Math.abs(d3) <= eps && onSegment(a.x, a.y, b.x, b.y, c.x, c.y)) return true;
  if (Math.abs(d4) <= eps && onSegment(a.x, a.y, b.x, b.y, d.x, d.y)) return true;
  return false;
}

export function detectPolygonSelfIntersections(
  points: ReadonlyArray<{ x: number; y: number }>,
): Array<[number, number]> {
  const n = points.length;
  const crossings: Array<[number, number]> = [];
  if (n < 4) return crossings;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent across wrap
      const c = points[j];
      const d = points[(j + 1) % n];
      if (segmentsIntersect(a, b, c, d)) {
        crossings.push([i, j]);
      }
    }
  }
  return crossings;
}

export function inspectGarmentRingSpec(spec: GarmentRingSpec): GarmentRingSpecDiagnostic {
  const crossingRings: GarmentRingCrossingDiagnostic[] = [];
  const zeroAreaRings: string[] = [];

  for (const ring of spec.rings) {
    const scaled = ring.points.map((p) => ({ x: p.x * ring.scaleU, y: p.y * ring.scaleV }));
    const area = Math.abs(computePolygonSignedArea(scaled));
    if (area <= 1e-7) {
      zeroAreaRings.push(ring.id);
    }
    const edges = detectPolygonSelfIntersections(scaled);
    if (edges.length > 0) {
      crossingRings.push({ ringId: ring.id, edges });
    }
  }

  return {
    valid: crossingRings.length === 0 && zeroAreaRings.length === 0,
    crossingRings,
    zeroAreaRings,
  };
}

/**
 * Arc-length perimeter resampling of a closed ring point loop.
 * Preserves the original source points when counts match, and preserves
 * crease flags from the closest source vertex when resampling.
 */
export function resampleRingPoints(
  points: ReadonlyArray<GarmentRingPoint>,
  targetCount: number,
  newIdPrefix = 'p',
): GarmentRingPoint[] {
  const n = points.length;
  if (targetCount < 3 || n < 3) {
    throw new Error('Ring perimeter resampling requires at least 3 source and target points.');
  }
  if (n === targetCount) {
    return points.map((p) => ({ ...p }));
  }

  const cum: number[] = [0];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cum.push(total);
  }

  if (total <= 1e-9) {
    const out: GarmentRingPoint[] = [];
    for (let i = 0; i < targetCount; i++) {
      out.push({ id: `${newIdPrefix}${i}`, x: points[0].x, y: points[0].y, crease: points[0].crease });
    }
    return out;
  }

  const out: GarmentRingPoint[] = [];
  for (let i = 0; i < targetCount; i++) {
    const dist = (i / targetCount) * total;
    let seg = 0;
    while (seg < n - 1 && cum[seg + 1] < dist) seg++;
    const segLen = Math.max(1e-9, cum[seg + 1] - cum[seg]);
    const localT = (dist - cum[seg]) / segLen;
    const a = points[seg];
    const b = points[(seg + 1) % n];
    const crease = localT < 0.5 ? a.crease : b.crease;
    out.push({
      id: `${newIdPrefix}${i}`,
      x: lerp(a.x, b.x, localT),
      y: lerp(a.y, b.y, localT),
      crease,
    });
  }
  return out;
}

export function insertGarmentRing(
  spec: GarmentRingSpec,
  afterRingId: string,
  options?: { id?: string; t?: number },
): GarmentRingSpec {
  const valid = validateGarmentRingSpec(spec);
  const idx = valid.rings.findIndex((r) => r.id === afterRingId);
  if (idx < 0 || idx >= valid.rings.length - 1) {
    throw new Error(`Cannot insert ring after "${afterRingId}" (must be a non-final ring ID).`);
  }
  const t = options?.t ?? 0.5;
  if (!(t > 0 && t < 1)) {
    throw new Error(`Insert parameter t must be strictly between 0 and 1, received ${t}.`);
  }

  const a = valid.rings[idx];
  const b = valid.rings[idx + 1];
  const existingIds = new Set(valid.rings.map((r) => r.id));
  const id = options?.id && !existingIds.has(options.id)
    ? options.id
    : makeUniqueId(options?.id ?? `${a.id}_ins`, existingIds);

  const count = Math.max(a.points.length, b.points.length);
  const ptsA = resampleRingPoints(rotateArray(a.points, a.seamOrigin), count, `${id}_pa`);
  const ptsB = resampleRingPoints(rotateArray(b.points, b.seamOrigin), count, `${id}_pb`);
  const points: GarmentRingPoint[] = ptsA.map((pa, i) => ({
    id: `${id}_p${i}`,
    x: lerp(pa.x, ptsB[i].x, t),
    y: lerp(pa.y, ptsB[i].y, t),
    crease: pa.crease || ptsB[i].crease,
  }));

  const uA = a.uCoord ?? idx / (valid.rings.length - 1);
  const uB = b.uCoord ?? (idx + 1) / (valid.rings.length - 1);
  const weights = interpolateWeights(
    a.weights,
    b.weights,
    t,
    boneForAnchor(a.anchor),
    boneForAnchor(b.anchor),
  );

  const inserted: GarmentRing = {
    id,
    anchor: t <= 0.5 ? a.anchor : b.anchor,
    distance: lerp(a.distance, b.distance, t),
    offsetU: lerp(a.offsetU, b.offsetU, t),
    offsetV: lerp(a.offsetV, b.offsetV, t),
    rotation: [
      lerp(a.rotation[0], b.rotation[0], t),
      lerp(a.rotation[1], b.rotation[1], t),
      lerp(a.rotation[2], b.rotation[2], t),
    ],
    scaleU: lerp(a.scaleU, b.scaleU, t),
    scaleV: lerp(a.scaleV, b.scaleV, t),
    seamOrigin: 0,
    uCoord: lerp(uA, uB, t),
    weights,
    points,
  };

  const nextRings = [...valid.rings.slice(0, idx + 1), inserted, ...valid.rings.slice(idx + 1)];
  return validateGarmentRingSpec({ ...valid, rings: nextRings });
}

export function removeGarmentRing(spec: GarmentRingSpec, ringId: string): GarmentRingSpec {
  const valid = validateGarmentRingSpec(spec);
  if (valid.rings.length <= 2) {
    throw new Error('Cannot remove ring: at least 2 rings are required.');
  }
  const idx = valid.rings.findIndex((r) => r.id === ringId);
  if (idx < 0) {
    throw new Error(`Garment ring "${ringId}" not found.`);
  }
  const nextRings = valid.rings.filter((r) => r.id !== ringId);
  return validateGarmentRingSpec({ ...valid, rings: nextRings });
}

export function insertGarmentRingPoint(
  spec: GarmentRingSpec,
  ringId: string,
  afterPointId: string,
  options?: { id?: string; t?: number; crease?: boolean },
): GarmentRingSpec {
  const valid = validateGarmentRingSpec(spec);
  const rIdx = valid.rings.findIndex((r) => r.id === ringId);
  if (rIdx < 0) throw new Error(`Garment ring "${ringId}" not found.`);
  const ring = valid.rings[rIdx];
  const pIdx = ring.points.findIndex((p) => p.id === afterPointId);
  if (pIdx < 0) throw new Error(`Point "${afterPointId}" not found in ring "${ringId}".`);
  const t = options?.t ?? 0.5;
  if (!(t > 0 && t < 1)) {
    throw new Error(`Insert parameter t must be strictly between 0 and 1, received ${t}.`);
  }

  const a = ring.points[pIdx];
  const b = ring.points[(pIdx + 1) % ring.points.length];
  const existing = new Set(ring.points.map((p) => p.id));
  const id = options?.id && !existing.has(options.id)
    ? options.id
    : makeUniqueId(options?.id ?? `${a.id}_ins`, existing);

  const inserted: GarmentRingPoint = {
    id,
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    crease: options?.crease ?? (a.crease && b.crease),
  };

  const nextPoints = [...ring.points.slice(0, pIdx + 1), inserted, ...ring.points.slice(pIdx + 1)];
  const nextRings = valid.rings.slice();
  nextRings[rIdx] = { ...ring, points: nextPoints };
  return validateGarmentRingSpec({ ...valid, rings: nextRings });
}

export function removeGarmentRingPoint(
  spec: GarmentRingSpec,
  ringId: string,
  pointId: string,
): GarmentRingSpec {
  const valid = validateGarmentRingSpec(spec);
  const rIdx = valid.rings.findIndex((r) => r.id === ringId);
  if (rIdx < 0) throw new Error(`Garment ring "${ringId}" not found.`);
  const ring = valid.rings[rIdx];
  if (ring.points.length <= 3) {
    throw new Error(`Cannot remove point from ring "${ringId}": at least 3 points are required.`);
  }
  const pIdx = ring.points.findIndex((p) => p.id === pointId);
  if (pIdx < 0) throw new Error(`Point "${pointId}" not found in ring "${ringId}".`);

  const nextPoints = ring.points.filter((p) => p.id !== pointId);
  const seamOrigin = ring.seamOrigin % nextPoints.length;
  const nextRings = valid.rings.slice();
  nextRings[rIdx] = { ...ring, points: nextPoints, seamOrigin };
  return validateGarmentRingSpec({ ...valid, rings: nextRings });
}

export function setGarmentRingPoint(
  spec: GarmentRingSpec,
  ringId: string,
  pointId: string,
  patch: Partial<Pick<GarmentRingPoint, 'x' | 'y' | 'crease'>>,
): GarmentRingSpec {
  const valid = validateGarmentRingSpec(spec);
  const rIdx = valid.rings.findIndex((r) => r.id === ringId);
  if (rIdx < 0) throw new Error(`Garment ring "${ringId}" not found.`);
  const ring = valid.rings[rIdx];
  const pIdx = ring.points.findIndex((p) => p.id === pointId);
  if (pIdx < 0) throw new Error(`Point "${pointId}" not found in ring "${ringId}".`);

  const nextPoints = ring.points.slice();
  nextPoints[pIdx] = { ...nextPoints[pIdx], ...patch };
  const nextRings = valid.rings.slice();
  nextRings[rIdx] = { ...ring, points: nextPoints };
  return validateGarmentRingSpec({ ...valid, rings: nextRings });
}

export function createEllipseRingPoints(
  count = 8,
  radiusX = 1,
  radiusY = 1,
  prefix = 'p',
): GarmentRingPoint[] {
  const pts: GarmentRingPoint[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    pts.push({
      id: `${prefix}${i}`,
      x: Math.cos(a) * radiusX,
      y: Math.sin(a) * radiusY,
      crease: false,
    });
  }
  return pts;
}

/**
 * Authored asymmetric puffy sleeve with narrow wrist cuff and wide puffed middle.
 */
export function createPuffySleeveRingSpec(
  side: 'L' | 'R',
  options?: { sides?: number; asymmetry?: number; midScale?: number; cuffScale?: number },
): GarmentRingSpec {
  const sides = options?.sides ?? 10;
  const asym = options?.asymmetry ?? 0.35;
  const midScale = options?.midScale ?? 1.95;
  const cuffScale = options?.cuffScale ?? 1.05;
  const upperAnchor = `upperArm.${side}`;
  const lowerAnchor = `lowerArm.${side}`;
  const dir = side === 'L' ? 1 : -1;

  const makePuffPoints = (prefix: string): GarmentRingPoint[] =>
    createEllipseRingPoints(sides, 1, 1, prefix).map((p) => ({
      ...p,
      // Explicitly asymmetric outward puff bias
      x: p.x * (p.x * dir > 0 ? 1 + asym : 1 - asym * 0.2),
    }));

  return validateGarmentRingSpec({
    version: GARMENT_RING_SPEC_VERSION,
    creaseAngleDeg: 40,
    closeStart: false,
    closeEnd: false,
    rings: [
      {
        id: `sleeve_${side}_cap`,
        anchor: upperAnchor,
        distance: 0.05,
        offsetU: 0,
        offsetV: 0,
        rotation: [0, 0, 0],
        scaleU: 1.15,
        scaleV: 1.15,
        seamOrigin: 0,
        uCoord: 0,
        weights: [{ bone: boneForAnchor(upperAnchor), weight: 1 }],
        points: createEllipseRingPoints(sides, 1, 1, 'cap'),
      },
      {
        id: `sleeve_${side}_puff_mid`,
        anchor: lowerAnchor,
        distance: 0.28,
        offsetU: dir * 0.14 * asym,
        offsetV: 0,
        rotation: [0, 0, 0],
        scaleU: midScale,
        scaleV: midScale * 0.92,
        seamOrigin: 0,
        uCoord: 0.52,
        weights: [
          { bone: boneForAnchor(upperAnchor), weight: 0.25 },
          { bone: boneForAnchor(lowerAnchor), weight: 0.75 },
        ],
        points: makePuffPoints('mid'),
      },
      {
        id: `sleeve_${side}_cuff`,
        anchor: lowerAnchor,
        distance: 0.88,
        offsetU: 0,
        offsetV: 0,
        rotation: [0, 0, 0],
        scaleU: cuffScale,
        scaleV: cuffScale,
        seamOrigin: 0,
        uCoord: 1,
        weights: [{ bone: boneForAnchor(lowerAnchor), weight: 1 }],
        points: createEllipseRingPoints(sides, 1, 1, 'cuff'),
      },
    ],
  });
}

/**
 * Custom skirt volume authored via independent waist / hip / hem rings.
 */
export function createCustomSkirtRingSpec(options?: {
  sides?: number;
  waistScale?: number;
  midScale?: number;
  hemScale?: number;
}): GarmentRingSpec {
  const sides = options?.sides ?? 12;
  const waistScale = options?.waistScale ?? 1.05;
  const midScale = options?.midScale ?? 1.48;
  const hemScale = options?.hemScale ?? 1.85;
  return validateGarmentRingSpec({
    version: GARMENT_RING_SPEC_VERSION,
    creaseAngleDeg: 32,
    closeStart: false,
    closeEnd: false,
    rings: [
      {
        id: 'skirt_waist',
        anchor: 'waist',
        distance: 0.18,
        offsetU: 0,
        offsetV: 0,
        rotation: [0, 0, 0],
        scaleU: waistScale,
        scaleV: waistScale,
        seamOrigin: 0,
        uCoord: 1,
        weights: [{ bone: 'hips', weight: 1 }],
        points: createEllipseRingPoints(sides, 1, 1, 'w'),
      },
      {
        id: 'skirt_hip',
        anchor: 'pelvis',
        distance: 0.45,
        offsetU: 0,
        offsetV: 0,
        rotation: [0, 0, 0],
        scaleU: midScale,
        scaleV: midScale * 0.96,
        seamOrigin: 0,
        uCoord: 0.5,
        weights: [
          { bone: 'hips', weight: 0.85 },
          { bone: 'upperLeg.L', weight: 0.075 },
          { bone: 'upperLeg.R', weight: 0.075 },
        ],
        points: createEllipseRingPoints(sides, 1, 1, 'm'),
      },
      {
        id: 'skirt_hem',
        anchor: 'pelvis',
        distance: -0.25,
        offsetU: 0,
        offsetV: 0,
        rotation: [0, 0, 0],
        scaleU: hemScale,
        scaleV: hemScale,
        seamOrigin: 0,
        uCoord: 0,
        weights: [
          { bone: 'hips', weight: 0.72 },
          { bone: 'upperLeg.L', weight: 0.14 },
          { bone: 'upperLeg.R', weight: 0.14 },
        ],
        points: createEllipseRingPoints(sides, 1, 1, 'h'),
      },
    ],
  });
}

/**
 * Fitted collar, arm, leg, or boot band derived purely from a host region frame.
 */
export function createFittedBandRingSpec(
  anchor: BodyRegionId,
  options?: { startT?: number; endT?: number; radialScale?: number; sides?: number; idPrefix?: string },
): GarmentRingSpec {
  const startT = options?.startT ?? 0.2;
  const endT = options?.endT ?? 0.8;
  const radialScale = options?.radialScale ?? 1.04;
  const sides = options?.sides ?? 8;
  const prefix = options?.idPrefix ?? anchor.replace(/[^a-zA-Z0-9_]/g, '_');
  const bone = boneForAnchor(anchor);

  return validateGarmentRingSpec({
    version: GARMENT_RING_SPEC_VERSION,
    creaseAngleDeg: 36,
    closeStart: false,
    closeEnd: false,
    rings: [
      {
        id: `${prefix}_start`,
        anchor,
        distance: startT,
        offsetU: 0,
        offsetV: 0,
        rotation: [0, 0, 0],
        scaleU: radialScale,
        scaleV: radialScale,
        seamOrigin: 0,
        uCoord: 0,
        weights: [{ bone, weight: 1 }],
        points: createEllipseRingPoints(sides, 1, 1, 's'),
      },
      {
        id: `${prefix}_end`,
        anchor,
        distance: endT,
        offsetU: 0,
        offsetV: 0,
        rotation: [0, 0, 0],
        scaleU: radialScale,
        scaleV: radialScale,
        seamOrigin: 0,
        uCoord: 1,
        weights: [{ bone, weight: 1 }],
        points: createEllipseRingPoints(sides, 1, 1, 'e'),
      },
    ],
  });
}

function makeUvRow(n: number, v: number): UV[] {
  const row: UV[] = [];
  for (let i = 0; i < n; i++) row.push([i / n, v]);
  return row;
}

function resolveExtrapolatedRegionPoint(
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

export function resolveRingControlPointWorldPosition(
  ring: GarmentRing,
  point: Pick<GarmentRingPoint, 'x' | 'y'>,
  frame: RegionFrame,
  radialOutset = 0,
): Vec3 {
  const clampedT = Math.max(0, Math.min(1, ring.distance));
  const neutralW = lerp(frame.neutralHalfWidthStart, frame.neutralHalfWidthEnd, clampedT);
  const neutralD = lerp(frame.neutralHalfDepthStart, frame.neutralHalfDepthEnd, clampedT);
  const offU = neutralW * ring.offsetU;
  const offV = neutralD * ring.offsetV;
  const center = resolveExtrapolatedRegionPoint(frame, ring.distance, offU, offV);
  const localU = point.x * (neutralW * ring.scaleU + radialOutset);
  const localV = point.y * (neutralD * ring.scaleV + radialOutset);
  const world = resolveExtrapolatedRegionPoint(frame, ring.distance, offU + localU, offV + localV);
  if (ring.rotation[0] === 0 && ring.rotation[1] === 0 && ring.rotation[2] === 0) {
    return world;
  }
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(ring.rotation[0]),
    THREE.MathUtils.degToRad(ring.rotation[1]),
    THREE.MathUtils.degToRad(ring.rotation[2]),
    'XYZ',
  );
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const tmp = new THREE.Vector3(
    world[0] - center[0],
    world[1] - center[1],
    world[2] - center[2],
  ).applyQuaternion(quat);
  return [center[0] + tmp.x, center[1] + tmp.y, center[2] + tmp.z];
}

export function worldPointToRingLocal(
  worldPoint: Vec3,
  ring: GarmentRing,
  frame: RegionFrame,
  radialOutset = 0,
): { x: number; y: number } {
  const clampedT = Math.max(0, Math.min(1, ring.distance));
  const neutralW = lerp(frame.neutralHalfWidthStart, frame.neutralHalfWidthEnd, clampedT);
  const neutralD = lerp(frame.neutralHalfDepthStart, frame.neutralHalfDepthEnd, clampedT);
  const offU = neutralW * ring.offsetU;
  const offV = neutralD * ring.offsetV;
  const center = resolveExtrapolatedRegionPoint(frame, ring.distance, offU, offV);

  const tmp = new THREE.Vector3(
    worldPoint[0] - center[0],
    worldPoint[1] - center[1],
    worldPoint[2] - center[2],
  );
  if (ring.rotation[0] !== 0 || ring.rotation[1] !== 0 || ring.rotation[2] !== 0) {
    const euler = new THREE.Euler(
      THREE.MathUtils.degToRad(ring.rotation[0]),
      THREE.MathUtils.degToRad(ring.rotation[1]),
      THREE.MathUtils.degToRad(ring.rotation[2]),
      'XYZ',
    );
    const quat = new THREE.Quaternion().setFromEuler(euler).invert();
    tmp.applyQuaternion(quat);
  }

  const localU = tmp.x * frame.across[0] + tmp.y * frame.across[1] + tmp.z * frame.across[2];
  const localV = tmp.x * frame.forward[0] + tmp.y * frame.forward[1] + tmp.z * frame.forward[2];
  const denomU = neutralW * ring.scaleU + radialOutset;
  const denomV = neutralD * ring.scaleV + radialOutset;
  return {
    x: Math.abs(denomU) > 1e-6 ? localU / denomU : 0,
    y: Math.abs(denomV) > 1e-6 ? localV / denomV : 0,
  };
}

function resolveRingWorldPositions(
  ring: GarmentRing,
  frame: RegionFrame,
  targetSides: number,
  radialOutset: number,
): { points: Vec3[]; creases: boolean[] } {
  const rotated = rotateArray(ring.points, ring.seamOrigin);
  const resampled = resampleRingPoints(rotated, targetSides, `${ring.id}_p`);
  const points: Vec3[] = resampled.map((pt) =>
    resolveRingControlPointWorldPosition(ring, pt, frame, radialOutset),
  );
  return { points, creases: resampled.map((p) => p.crease) };
}

function ringCentroid(ring: Vec3[]): Vec3 {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  const n = ring.length || 1;
  for (const p of ring) {
    sx += p[0];
    sy += p[1];
    sz += p[2];
  }
  return [sx / n, sy / n, sz / n];
}

function triSignedVolume(a: Vec3, b: Vec3, c: Vec3): number {
  return (
    a[0] * (b[1] * c[2] - b[2] * c[1]) +
    a[1] * (b[2] * c[0] - b[0] * c[2]) +
    a[2] * (b[0] * c[1] - b[1] * c[0])
  ) / 6;
}

function computeTrianglesSignedVolume(tris: ReadonlyArray<RawBodyTri>): number {
  let vol = 0;
  for (const t of tris) {
    vol += triSignedVolume(t.a, t.b, t.c);
  }
  return vol;
}

function reverseTriangleWinding(
  tris: RawBodyTri[],
  triWeights: Array<[GarmentRingWeight[], GarmentRingWeight[], GarmentRingWeight[]]>,
): void {
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i];
    const tmpV = t.b;
    t.b = t.c;
    t.c = tmpV;
    const tmpUv = t.uvB;
    t.uvB = t.uvC;
    t.uvC = tmpUv;
    const w = triWeights[i];
    if (w) {
      const tmpW = w[1];
      w[1] = w[2];
      w[2] = tmpW;
    }
  }
}

function pushCapFan(
  tris: RawBodyTri[],
  triWeights: Array<[GarmentRingWeight[], GarmentRingWeight[], GarmentRingWeight[]]>,
  ring: Vec3[],
  weights: GarmentRingWeight[],
  vCoord: number,
  reverse: boolean,
  meta: TriMeta,
): void {
  const n = ring.length;
  const center = ringCentroid(ring);
  const uvCenter: UV = [0.5, vCoord];
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    const uv0: UV = [i / n, vCoord];
    const uv1: UV = [next / n, vCoord];
    if (reverse) {
      tris.push({ a: center, b: ring[next], c: ring[i], uvA: uvCenter, uvB: uv1, uvC: uv0, hard: true, ...meta });
    } else {
      tris.push({ a: center, b: ring[i], c: ring[next], uvA: uvCenter, uvB: uv0, uvC: uv1, hard: true, ...meta });
    }
    triWeights.push([weights, weights, weights]);
  }
}

function exactVec3Equal(a: Vec3, b: Vec3): boolean {
  return a === b || (a[0] === b[0] && a[1] === b[1] && a[2] === b[2]);
}

function vertexWeightForStrip(
  v: Vec3,
  ringA: Vec3[],
  ringB: Vec3[],
  wA: GarmentRingWeight[],
  wB: GarmentRingWeight[],
): GarmentRingWeight[] {
  for (let i = 0; i < ringA.length; i++) {
    if (exactVec3Equal(v, ringA[i])) return wA;
  }
  for (let i = 0; i < ringB.length; i++) {
    if (exactVec3Equal(v, ringB[i])) return wB;
  }
  return interpolateWeights(wA, wB, 0.5, wA[0].bone, wB[0].bone);
}

function fixSeamWrapUV(tris: RawBodyTri[], trisBefore: number, n: number): void {
  const lastQuadStart = trisBefore + (n - 1) * 2;
  for (let k = lastQuadStart; k < tris.length; k++) {
    const t = tris[k];
    if (t.uvA[0] === 0) t.uvA = [1, t.uvA[1]];
    if (t.uvB[0] === 0) t.uvB = [1, t.uvB[1]];
    if (t.uvC[0] === 0) t.uvC = [1, t.uvC[1]];
  }
}

function recordStripWeights(
  triWeights: Array<[GarmentRingWeight[], GarmentRingWeight[], GarmentRingWeight[]]>,
  tris: RawBodyTri[],
  trisBefore: number,
  ringA: Vec3[],
  ringB: Vec3[],
  wA: GarmentRingWeight[],
  wB: GarmentRingWeight[],
): void {
  for (let k = trisBefore; k < tris.length; k++) {
    const t = tris[k];
    triWeights.push([
      vertexWeightForStrip(t.a, ringA, ringB, wA, wB),
      vertexWeightForStrip(t.b, ringA, ringB, wA, wB),
      vertexWeightForStrip(t.c, ringA, ringB, wA, wB),
    ]);
  }
}

/**
 * Compile a `GarmentRingSpec` into a watertight thick-shell skinned wardrobe part
 * derived solely from host region frames (independent of body mesh geometry).
 */
export function compileRingGarmentPart(
  layer: WardrobeLayer,
  frames: Record<BodyRegionId, RegionFrame>,
  stackOffset: Record<string, number>,
): CompiledRingWardrobePart {
  if (!layer.rings) {
    throw new Error(`Wardrobe layer "${layer.id}" is missing rings spec.`);
  }
  const spec = validateGarmentRingSpec(layer.rings);
  const specDiag = inspectGarmentRingSpec(spec);

  const targetSides = Math.max(...spec.rings.map((r) => r.points.length));
  const { clearance, thickness } = layer.fit;
  let outerRings: Vec3[][] = [];
  let innerRings: Vec3[][] = [];
  let ringCreases: boolean[][] = [];
  let vCoords: number[] = [];
  let ringWeights: GarmentRingWeight[][] = [];

  for (let i = 0; i < spec.rings.length; i++) {
    const ring = spec.rings[i];
    const frame = frames[ring.anchor as BodyRegionId];
    if (!frame) {
      throw new Error(`Unknown host frame anchor "${ring.anchor}" on ring "${ring.id}".`);
    }
    const anchorStack = stackOffset[ring.anchor] ?? 0;
    const inner = resolveRingWorldPositions(ring, frame, targetSides, anchorStack + clearance);
    const outer = resolveRingWorldPositions(ring, frame, targetSides, anchorStack + clearance + thickness);
    innerRings.push(inner.points);
    outerRings.push(outer.points);
    ringCreases.push(outer.creases);
    vCoords.push(ring.uCoord ?? i / (spec.rings.length - 1));
    ringWeights.push(
      ring.weights && ring.weights.length > 0
        ? normalizeWeights(ring.weights)
        : [{ bone: boneForAnchor(ring.anchor), weight: 1 }],
    );
  }

  const closeStart = spec.closeStart;
  const closeEnd = spec.closeEnd;

  const tris: RawBodyTri[] = [];
  const triWeights: Array<[GarmentRingWeight[], GarmentRingWeight[], GarmentRingWeight[]]> = [];
  const meta: TriMeta = { pieceId: `${layer.id}.rings`, layerId: layer.id, materialRole: 'base' };

  const creaseEdgesForBand = (idxA: number, idxB: number): Set<number> => {
    const set = new Set<number>();
    const ca = ringCreases[idxA];
    const cb = ringCreases[idxB];
    for (let j = 0; j < targetSides; j++) {
      if (ca[j] || cb[j]) set.add(j);
    }
    return set;
  };

  for (let i = 0; i < outerRings.length - 1; i++) {
    const before = tris.length;
    const creaseEdges = creaseEdgesForBand(i, i + 1);
    emitLoftRingStrip(tris, outerRings[i], outerRings[i + 1], makeUvRow(targetSides, vCoords[i]), makeUvRow(targetSides, vCoords[i + 1]), {
      meta,
      creaseEdges: creaseEdges.size > 0 ? creaseEdges : undefined,
    });
    fixSeamWrapUV(tris, before, targetSides);
    recordStripWeights(triWeights, tris, before, outerRings[i], outerRings[i + 1], ringWeights[i], ringWeights[i + 1]);
  }
  for (let i = innerRings.length - 1; i > 0; i--) {
    const before = tris.length;
    const creaseEdges = creaseEdgesForBand(i, i - 1);
    emitLoftRingStrip(tris, innerRings[i], innerRings[i - 1], makeUvRow(targetSides, vCoords[i]), makeUvRow(targetSides, vCoords[i - 1]), {
      meta,
      creaseEdges: creaseEdges.size > 0 ? creaseEdges : undefined,
    });
    fixSeamWrapUV(tris, before, targetSides);
    recordStripWeights(triWeights, tris, before, innerRings[i], innerRings[i - 1], ringWeights[i], ringWeights[i - 1]);
  }

  if (closeStart) {
    pushCapFan(tris, triWeights, outerRings[0], ringWeights[0], 0, true, meta);
    pushCapFan(tris, triWeights, innerRings[0], ringWeights[0], 0, false, meta);
  } else {
    const before = tris.length;
    emitLoftRingStrip(tris, innerRings[0], outerRings[0], makeUvRow(targetSides, 0), makeUvRow(targetSides, 0.05), { hard: true, meta });
    fixSeamWrapUV(tris, before, targetSides);
    recordStripWeights(triWeights, tris, before, innerRings[0], outerRings[0], ringWeights[0], ringWeights[0]);
  }

  const last = outerRings.length - 1;
  if (closeEnd) {
    pushCapFan(tris, triWeights, outerRings[last], ringWeights[last], 1, false, meta);
    pushCapFan(tris, triWeights, innerRings[last], ringWeights[last], 1, true, meta);
  } else {
    const before = tris.length;
    emitLoftRingStrip(tris, outerRings[last], innerRings[last], makeUvRow(targetSides, 0.95), makeUvRow(targetSides, 1), { hard: true, meta });
    fixSeamWrapUV(tris, before, targetSides);
    recordStripWeights(triWeights, tris, before, outerRings[last], innerRings[last], ringWeights[last], ringWeights[last]);
  }

  if (computeTrianglesSignedVolume(tris) < 0) {
    reverseTriangleWinding(tris, triWeights);
  }

  const compiled = compileBodyTriangles(tris, spec.creaseAngleDeg);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(compiled.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(compiled.normals, 3));
  geometry.setAttribute('_outlineNormal', new THREE.Float32BufferAttribute(compiled.outlineNormals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(compiled.uvs, 2));

  const primaryBone = spec.rings[0].weights?.[0]?.bone ?? boneForAnchor(spec.rings[0].anchor);
  const defaultIdx = CANONICAL_BONES.indexOf(primaryBone);
  const count = compiled.positions.length / 3;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const triIdx = Math.floor(i / 3);
    const cornerIdx = i % 3;
    const found = triWeights[triIdx]?.[cornerIdx];
    if (!found || found.length === 0) {
      skinIndices[i * 4] = defaultIdx;
      skinWeights[i * 4] = 1;
      continue;
    }
    for (let j = 0; j < 4; j++) {
      if (j < found.length) {
        skinIndices[i * 4 + j] = CANONICAL_BONES.indexOf(found[j].bone);
        skinWeights[i * 4 + j] = found[j].weight;
      } else {
        skinIndices[i * 4 + j] = 0;
        skinWeights[i * 4 + j] = 0;
      }
    }
  }
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeights, 4));

  const metrics = inspectCompiledGeometry(compiled.positions);
  return {
    layerId: layer.id,
    pieceId: meta.pieceId,
    kind: layer.kind,
    anchors: [...new Set(spec.rings.map((r) => r.anchor))],
    bone: primaryBone,
    geometry,
    motif: {
      kind: layer.style.motif,
      valueA: layer.style.primaryColor,
      valueB: layer.style.secondaryColor,
      scale: layer.style.motifScale,
    },
    diagnostics: {
      triangleCount: compiled.triangleCount,
      ...metrics,
      crossingRings: specDiag.crossingRings,
      zeroAreaRings: specDiag.zeroAreaRings,
    },
  };
}
