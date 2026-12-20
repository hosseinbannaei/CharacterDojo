import {
  getEyeBlinkAmount,
  getRestrainedBrowDeltas,
  getRestrainedSmileDeltas,
  NEUTRAL_FACE_EXPRESSION,
  type FaceExpressionState,
} from './faceExpression';
import {
  DEFAULT_PROCEDURAL_FACE_CONFIG,
  type ProceduralBrowSide,
  type ProceduralEyeUnit,
  type ProceduralFaceConfig,
} from './proceduralFaceSchema';

export type Point2D = readonly [number, number];
export type CubicBezier2D = readonly [Point2D, Point2D, Point2D, Point2D];

export type IllustratedFacePart =
  | 'sclera'
  | 'iris'
  | 'irisLower'
  | 'pupil'
  | 'highlight'
  | 'upperLid'
  | 'upperCrease'
  | 'lowerLid'
  | 'brow'
  | 'nose'
  | 'lipUpper'
  | 'lipLower'
  | 'lipLine'
  | 'lipHighlight';

export interface IllustratedFaceLayer {
  id: string;
  part: IllustratedFacePart;
  polygon: ReadonlyArray<Point2D>;
  color: string;
  /** Monotonic micro-depth index (higher sits cleanly over lower). */
  depth: number;
  /** Triangle subdivision depth when projecting onto the 3D head mesh. */
  subdivide: number;
  /** When true, Step 2 Symbol Color overrides this layer's base color. */
  useSymbolColor?: boolean;
  /** Glow multiplier applied with faceMask.emissiveIntensity (0 = matte/unlit). */
  emissiveScale?: number;
}

export interface IllustratedFacePalette {
  ink: string;
  brow: string;
  crease: string;
  sclera: string;
  iris: string;
  irisLower: string;
  pupil: string;
  highlight: string;
  noseShadow: string;
  lipUpper: string;
  lipLower: string;
  lipLine: string;
  lipHighlight: string;
}

export interface TaperedStrokeSpec {
  curve: CubicBezier2D;
  /** Half-widths sampled along t in [0, 1]; linearly interpolated. */
  widths: ReadonlyArray<number>;
  /** Normal bias in [-1, 1]: 0 = symmetric, +1 = all toward +normal, -1 = all toward -normal. */
  bias?: number;
  segments?: number;
}

export interface IllustratedFaceSpec {
  palette: IllustratedFacePalette;
  eye: {
    /** Left-side (-X) upper aperture curve from inner corner to outer corner. */
    upperCurve: CubicBezier2D;
    /** Left-side (-X) lower aperture curve from inner corner to outer corner. */
    lowerCurve: CubicBezier2D;
    segments: number;
  };
  upperLid: TaperedStrokeSpec;
  upperCrease: TaperedStrokeSpec;
  lowerLid: TaperedStrokeSpec;
  iris: {
    center: Point2D;
    rx: number;
    ry: number;
    segments: number;
    lowerGlowOffset: Point2D;
    lowerGlowRx: number;
    lowerGlowRy: number;
  };
  pupil: {
    center: Point2D;
    rx: number;
    ry: number;
    segments: number;
  };
  highlight: {
    /** Offset from each eye's iris center (shared light direction, not X-mirrored). */
    offsetFromIris: Point2D;
    rx: number;
    ry: number;
    segments: number;
  };
  brow: TaperedStrokeSpec;
  nose: {
    /** Subtle underside shadow crescent at the nose tip / subnasale break. */
    shadowCurve: CubicBezier2D;
    widths: ReadonlyArray<number>;
    segments: number;
  };
  lips: {
    /** Right-half (+X, from x=0 to +corner) upper lip top contour; mirrored to -X. */
    upperTopHalf: CubicBezier2D;
    /** Right-half (+X, from x=0 to +corner) mouth parting curve; mirrored to -X. */
    partingHalf: CubicBezier2D;
    /** Right-half (+X, from x=0 to +corner) lower lip bottom contour; mirrored to -X. */
    lowerBottomHalf: CubicBezier2D;
    partingWidths: ReadonlyArray<number>;
    highlightCenter: Point2D;
    highlightRx: number;
    highlightRy: number;
    segments: number;
  };
}

/**
 * Mature, composed illustrated human face tuned for the Regular Human head.
 * All shapes are defined in head-local 2D meters (left side -X mirrored to +X)
 * so every contour can be edited independently in code.
 */
export const DEFAULT_ILLUSTRATED_FACE_SPEC: IllustratedFaceSpec = {
  palette: {
    ink: '#151118',
    brow: '#291f22',
    crease: '#7a584d',
    sclera: '#f4eee9',
    iris: '#472c23',
    irisLower: '#7d523c',
    pupil: '#120e14',
    highlight: '#fffaf5',
    noseShadow: '#735047',
    lipUpper: '#76303c',
    lipLower: '#91424e',
    lipLine: '#32141c',
    lipHighlight: '#bf7982',
  },
  eye: {
    // Relaxed, mature almond eye: flatter composed upper lid, slight upward outer tilt,
    // moderate width so the far eye keeps clean cheek margin in 3/4 view
    upperCurve: [
      [-0.0165, 0.0802],
      [-0.0265, 0.0898],
      [-0.0420, 0.0898],
      [-0.0522, 0.0846],
    ],
    lowerCurve: [
      [-0.0165, 0.0802],
      [-0.0270, 0.0758],
      [-0.0418, 0.0764],
      [-0.0522, 0.0846],
    ],
    segments: 12,
  },
  upperLid: {
    // Bold tapered dark upper lashline thickening toward outer corner into a sleek winged flick
    curve: [
      [-0.0158, 0.0802],
      [-0.0268, 0.0906],
      [-0.0445, 0.0908],
      [-0.0588, 0.0884],
    ],
    widths: [0.0006, 0.0022, 0.0036, 0.0040, 0.0024, 0.0004],
    bias: 0.30,
    segments: 14,
  },
  upperCrease: {
    // Subtle, readable orbital eyelid fold above the upper lashline
    curve: [
      [-0.0185, 0.0860],
      [-0.0280, 0.0946],
      [-0.0422, 0.0950],
      [-0.0518, 0.0910],
    ],
    widths: [0.0003, 0.0010, 0.0011, 0.0008, 0.0003],
    bias: 0,
    segments: 10,
  },
  lowerLid: {
    // Delicate outer-half lower lashline accent
    curve: [
      [-0.0235, 0.0772],
      [-0.0335, 0.0764],
      [-0.0442, 0.0784],
      [-0.0524, 0.0842],
    ],
    widths: [0.0003, 0.0009, 0.0012, 0.0006],
    bias: -0.25,
    segments: 10,
  },
  iris: {
    // Tucked ~30% beneath the relaxed upper lid and meeting the lower lid for a poised gaze
    center: [-0.0342, 0.0846],
    rx: 0.0086,
    ry: 0.0088,
    segments: 14,
    lowerGlowOffset: [0, -0.0040],
    lowerGlowRx: 0.0056,
    lowerGlowRy: 0.0030,
  },
  pupil: {
    center: [-0.0342, 0.0836],
    rx: 0.0042,
    ry: 0.0044,
    segments: 10,
  },
  highlight: {
    // Crisp upper-left catchlight shared across both eyes for consistent key light
    offsetFromIris: [-0.0031, 0.0018],
    rx: 0.0019,
    ry: 0.0017,
    segments: 8,
  },
  brow: {
    // Sleek, composed brow: flatter medial line, refined outer-third arch, crisp tapered tail
    curve: [
      [-0.0145, 0.1008],
      [-0.0280, 0.1050],
      [-0.0425, 0.1062],
      [-0.0558, 0.1006],
    ],
    widths: [0.0023, 0.0027, 0.0023, 0.0013, 0.0004],
    bias: 0.1,
    segments: 12,
  },
  nose: {
    // Understated, delicate underside shadow right beneath the nose tip
    shadowCurve: [
      [-0.0078, 0.0518],
      [-0.0032, 0.0490],
      [0.0032, 0.0490],
      [0.0078, 0.0518],
    ],
    widths: [0.0004, 0.0015, 0.0017, 0.0015, 0.0004],
    segments: 8,
  },
  lips: {
    // Sculptural Cupid's bow upper lip, fuller lower lip, poised restrained parting line
    upperTopHalf: [
      [0.0, 0.0282],
      [0.0044, 0.0308],
      [0.0124, 0.0282],
      [0.0202, 0.0242],
    ],
    partingHalf: [
      [0.0, 0.0226],
      [0.0064, 0.0233],
      [0.0138, 0.0236],
      [0.0206, 0.0246],
    ],
    lowerBottomHalf: [
      [0.0, 0.0156],
      [0.0064, 0.0158],
      [0.0138, 0.0190],
      [0.0196, 0.0240],
    ],
    partingWidths: [0.0011, 0.0009, 0.0006, 0.0003],
    highlightCenter: [0.0, 0.0190],
    highlightRx: 0.0054,
    highlightRy: 0.0014,
    segments: 8,
  },
};

export function sampleCubicBezier(curve: CubicBezier2D, segments: number): Point2D[] {
  const [p0, p1, p2, p3] = curve;
  const count = Math.max(2, Math.floor(segments));
  const out: Point2D[] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const u = 1 - t;
    const u2 = u * u;
    const t2 = t * t;
    const x = u2 * u * p0[0] + 3 * u2 * t * p1[0] + 3 * u * t2 * p2[0] + t2 * t * p3[0];
    const y = u2 * u * p0[1] + 3 * u2 * t * p1[1] + 3 * u * t2 * p2[1] + t2 * t * p3[1];
    out.push([x, y]);
  }
  return out;
}

function sampleWidthProfile(widths: ReadonlyArray<number>, t: number): number {
  if (widths.length === 0) return 0.001;
  if (widths.length === 1) return widths[0];
  const scaled = Math.max(0, Math.min(1, t)) * (widths.length - 1);
  const idx = Math.floor(scaled);
  const next = Math.min(widths.length - 1, idx + 1);
  const frac = scaled - idx;
  return widths[idx] + (widths[next] - widths[idx]) * frac;
}

/**
 * Expand a 2D curve into a smooth, closed tapered ribbon polygon.
 * Ensures consistent upward-oriented normal (+Y bias) regardless of left-to-right direction.
 */
export function buildTaperedStrokePolygon(spec: TaperedStrokeSpec): Point2D[] {
  const segments = spec.segments ?? 12;
  const spine = sampleCubicBezier(spec.curve, segments);
  const bias = spec.bias ?? 0;
  const top: Point2D[] = [];
  const bottom: Point2D[] = [];

  for (let i = 0; i < spine.length; i++) {
    const prev = spine[Math.max(0, i - 1)];
    const next = spine[Math.min(spine.length - 1, i + 1)];
    let tx = next[0] - prev[0];
    let ty = next[1] - prev[1];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;

    // Perpendicular normal oriented so ny >= 0 when curve runs horizontally
    let nx = -ty;
    let ny = tx;
    if (ny < 0 || (Math.abs(ny) < 1e-6 && nx < 0)) {
      nx = -nx;
      ny = -ny;
    }

    const t = i / (spine.length - 1);
    const halfW = Math.max(0.00015, sampleWidthProfile(spec.widths, t));
    const upperOffset = halfW * (1 + bias);
    const lowerOffset = halfW * (1 - bias);

    const [px, py] = spine[i];
    top.push([px + nx * upperOffset, py + ny * upperOffset]);
    bottom.push([px - nx * lowerOffset, py - ny * lowerOffset]);
  }

  return [...top, ...bottom.reverse()];
}

export function buildEllipsePolygon(
  center: Point2D,
  rx: number,
  ry: number,
  segments = 12,
): Point2D[] {
  const count = Math.max(6, Math.floor(segments));
  const out: Point2D[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    out.push([center[0] + Math.cos(angle) * rx, center[1] + Math.sin(angle) * ry]);
  }
  return out;
}

export function mirrorPolygonX(polygon: ReadonlyArray<Point2D>): Point2D[] {
  return [...polygon].reverse().map(([x, y]) => [-x, y] as const);
}

/**
 * Evaluate Y along a monotonic-in-X polyline for a given X, clamping at endpoints.
 */
function samplePolylineYAtX(polyline: ReadonlyArray<Point2D>, x: number): number {
  const first = polyline[0];
  const last = polyline[polyline.length - 1];
  const ascending = last[0] >= first[0];
  if (ascending ? x <= first[0] : x >= first[0]) return first[1];
  if (ascending ? x >= last[0] : x <= last[0]) return last[1];
  for (let i = 0; i < polyline.length - 1; i++) {
    const a = polyline[i];
    const b = polyline[i + 1];
    const inSeg = ascending ? x >= a[0] && x <= b[0] : x <= a[0] && x >= b[0];
    if (inSeg) {
      const dx = b[0] - a[0];
      const t = Math.abs(dx) < 1e-9 ? 0 : (x - a[0]) / dx;
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return last[1];
}

/**
 * Clamp a polygon vertically inside the upper and lower eye aperture curves
 * so the iris, pupil, and highlights never bleed outside the sclera or above the upper lid.
 */
export function clipPolygonToAperture(
  polygon: ReadonlyArray<Point2D>,
  upperCurve: ReadonlyArray<Point2D>,
  lowerCurve: ReadonlyArray<Point2D>,
  margin = 0.0002,
): Point2D[] {
  const minX = Math.min(upperCurve[0][0], upperCurve[upperCurve.length - 1][0]) + margin;
  const maxX = Math.max(upperCurve[0][0], upperCurve[upperCurve.length - 1][0]) - margin;
  const clamped: Point2D[] = [];
  for (const [rawX, rawY] of polygon) {
    const x = Math.max(minX, Math.min(maxX, rawX));
    const upperY = samplePolylineYAtX(upperCurve, x) - margin;
    const lowerY = samplePolylineYAtX(lowerCurve, x) + margin;
    const y = upperY > lowerY ? Math.max(lowerY, Math.min(upperY, rawY)) : (upperY + lowerY) * 0.5;
    if (
      clamped.length === 0 ||
      Math.hypot(x - clamped[clamped.length - 1][0], y - clamped[clamped.length - 1][1]) > 1e-5
    ) {
      clamped.push([x, y]);
    }
  }
  return clamped;
}

function buildSymmetricHalfCurve(halfRight: CubicBezier2D, segments: number): Point2D[] {
  const right = sampleCubicBezier(halfRight, segments);
  const left = right
    .slice(1)
    .reverse()
    .map(([x, y]) => [-x, y] as const);
  return [...left, ...right];
}

function buildLipPartingPolygonFromSpine(
  spine: ReadonlyArray<Point2D>,
  widths: ReadonlyArray<number>,
): Point2D[] {
  const mid = (spine.length - 1) / 2;
  const top: Point2D[] = [];
  const bottom: Point2D[] = [];
  for (let i = 0; i < spine.length; i++) {
    const distFromCenter = Math.abs(i - mid) / Math.max(1, mid);
    const halfW = Math.max(0.00015, sampleWidthProfile(widths, distFromCenter));
    const [px, py] = spine[i];
    top.push([px, py + halfW]);
    bottom.push([px, py - halfW]);
  }
  return [...top, ...bottom.reverse()];
}

function buildLipPartingPolygon(
  partingHalf: CubicBezier2D,
  widths: ReadonlyArray<number>,
  segments: number,
): Point2D[] {
  const spine = buildSymmetricHalfCurve(partingHalf, segments);
  return buildLipPartingPolygonFromSpine(spine, widths);
}

function buildAsymmetricFullCurve(
  leftHalfPositiveX: CubicBezier2D,
  rightHalfPositiveX: CubicBezier2D,
  segments: number,
): Point2D[] {
  const right = sampleCubicBezier(rightHalfPositiveX, segments);
  const left = sampleCubicBezier(leftHalfPositiveX, segments)
    .slice(1)
    .reverse()
    .map(([x, y]) => [-x, y] as const);
  return [...left, ...right];
}

/**
 * Compile an IllustratedFaceSpec into ordered 2D vector layers ready for
 * 3D head-surface projection.
 */
export function buildIllustratedFaceLayers(
  spec: IllustratedFaceSpec = DEFAULT_ILLUSTRATED_FACE_SPEC,
): IllustratedFaceLayer[] {
  const { palette } = spec;
  const layers: IllustratedFaceLayer[] = [];

  const leftUpper = sampleCubicBezier(spec.eye.upperCurve, spec.eye.segments);
  const leftLower = sampleCubicBezier(spec.eye.lowerCurve, spec.eye.segments);
  const leftSclera: Point2D[] = [...leftUpper, ...leftLower.slice(1, -1).reverse()];

  const leftIrisRaw = buildEllipsePolygon(
    spec.iris.center,
    spec.iris.rx,
    spec.iris.ry,
    spec.iris.segments,
  );
  const leftIris = clipPolygonToAperture(leftIrisRaw, leftUpper, leftLower, 0.00025);

  const leftIrisLowerRaw = buildEllipsePolygon(
    [
      spec.iris.center[0] + spec.iris.lowerGlowOffset[0],
      spec.iris.center[1] + spec.iris.lowerGlowOffset[1],
    ],
    spec.iris.lowerGlowRx,
    spec.iris.lowerGlowRy,
    10,
  );
  const leftIrisLower = clipPolygonToAperture(leftIrisLowerRaw, leftUpper, leftLower, 0.00045);

  const leftPupilRaw = buildEllipsePolygon(
    spec.pupil.center,
    spec.pupil.rx,
    spec.pupil.ry,
    spec.pupil.segments,
  );
  const leftPupil = clipPolygonToAperture(leftPupilRaw, leftUpper, leftLower, 0.00035);

  const leftHighlightCenter: Point2D = [
    spec.iris.center[0] + spec.highlight.offsetFromIris[0],
    spec.iris.center[1] + spec.highlight.offsetFromIris[1],
  ];
  const leftHighlight = clipPolygonToAperture(
    buildEllipsePolygon(
      leftHighlightCenter,
      spec.highlight.rx,
      spec.highlight.ry,
      spec.highlight.segments,
    ),
    leftUpper,
    leftLower,
    0.0004,
  );

  // Right eye (+X) aperture for clipping the non-mirrored catchlight cleanly
  const rightUpper = leftUpper.map(([x, y]) => [-x, y] as const);
  const rightLower = leftLower.map(([x, y]) => [-x, y] as const);
  const rightIrisCenter: Point2D = [-spec.iris.center[0], spec.iris.center[1]];
  const rightHighlightCenter: Point2D = [
    rightIrisCenter[0] + spec.highlight.offsetFromIris[0],
    rightIrisCenter[1] + spec.highlight.offsetFromIris[1],
  ];
  const rightHighlight = clipPolygonToAperture(
    buildEllipsePolygon(
      rightHighlightCenter,
      spec.highlight.rx,
      spec.highlight.ry,
      spec.highlight.segments,
    ),
    rightUpper,
    rightLower,
    0.0004,
  );

  const leftUpperLid = buildTaperedStrokePolygon(spec.upperLid);
  const leftUpperCrease = buildTaperedStrokePolygon(spec.upperCrease);
  const leftLowerLid = buildTaperedStrokePolygon(spec.lowerLid);
  const leftBrow = buildTaperedStrokePolygon(spec.brow);

  const pushBilateral = (
    baseId: string,
    part: IllustratedFacePart,
    leftPoly: ReadonlyArray<Point2D>,
    color: string,
    depth: number,
    subdivide: number,
  ) => {
    layers.push({ id: `${baseId}_L`, part, polygon: leftPoly, color, depth, subdivide });
    layers.push({
      id: `${baseId}_R`,
      part,
      polygon: mirrorPolygonX(leftPoly),
      color,
      depth,
      subdivide,
    });
  };

  // Eyes: back-to-front monotonic depth order
  pushBilateral('sclera', 'sclera', leftSclera, palette.sclera, 0, 1);
  pushBilateral('iris', 'iris', leftIris, palette.iris, 1, 0);
  pushBilateral('iris_lower', 'irisLower', leftIrisLower, palette.irisLower, 1.5, 0);
  pushBilateral('pupil', 'pupil', leftPupil, palette.pupil, 2, 0);
  layers.push({
    id: 'highlight_L',
    part: 'highlight',
    polygon: leftHighlight,
    color: palette.highlight,
    depth: 3,
    subdivide: 0,
  });
  layers.push({
    id: 'highlight_R',
    part: 'highlight',
    polygon: rightHighlight,
    color: palette.highlight,
    depth: 3,
    subdivide: 0,
  });
  pushBilateral('lower_lid', 'lowerLid', leftLowerLid, palette.ink, 3.5, 0);
  pushBilateral('upper_lid', 'upperLid', leftUpperLid, palette.ink, 4, 1);
  pushBilateral('upper_crease', 'upperCrease', leftUpperCrease, palette.crease, 1, 0);

  // Separate brows
  pushBilateral('brow', 'brow', leftBrow, palette.brow, 1, 1);

  // Subtle nose underside accent
  const noseShadow = buildTaperedStrokePolygon({
    curve: spec.nose.shadowCurve,
    widths: spec.nose.widths,
    bias: 0,
    segments: spec.nose.segments,
  });
  layers.push({
    id: 'nose_shadow',
    part: 'nose',
    polygon: noseShadow,
    color: palette.noseShadow,
    depth: 1,
    subdivide: 0,
  });

  // Shaped lips
  const upperTop = buildSymmetricHalfCurve(spec.lips.upperTopHalf, spec.lips.segments);
  const parting = buildSymmetricHalfCurve(spec.lips.partingHalf, spec.lips.segments);
  const lowerBottom = buildSymmetricHalfCurve(spec.lips.lowerBottomHalf, spec.lips.segments);

  const upperLipPolygon: Point2D[] = [...upperTop, ...parting.slice(1, -1).reverse()];
  const lowerLipPolygon: Point2D[] = [...parting, ...lowerBottom.slice(1, -1).reverse()];
  const lipLinePolygon = buildLipPartingPolygon(
    spec.lips.partingHalf,
    spec.lips.partingWidths,
    spec.lips.segments,
  );
  const lipHighlightPolygon = buildEllipsePolygon(
    spec.lips.highlightCenter,
    spec.lips.highlightRx,
    spec.lips.highlightRy,
    8,
  );

  layers.push({
    id: 'lip_lower',
    part: 'lipLower',
    polygon: lowerLipPolygon,
    color: palette.lipLower,
    depth: 0.5,
    subdivide: 1,
  });
  layers.push({
    id: 'lip_upper',
    part: 'lipUpper',
    polygon: upperLipPolygon,
    color: palette.lipUpper,
    depth: 1,
    subdivide: 1,
  });
  layers.push({
    id: 'lip_line',
    part: 'lipLine',
    polygon: lipLinePolygon,
    color: palette.lipLine,
    depth: 2.5,
    subdivide: 0,
  });
  layers.push({
    id: 'lip_highlight',
    part: 'lipHighlight',
    polygon: lipHighlightPolygon,
    color: palette.lipHighlight,
    depth: 2,
    subdivide: 0,
  });

  return layers;
}

function transformEyePolygon(
  polygon: ReadonlyArray<Point2D>,
  cx: number,
  cy: number,
  angleRad: number,
): Point2D[] {
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  return polygon.map(([lx, ly]) => [
    cx + lx * cosA - ly * sinA,
    cy + lx * sinA + ly * cosA,
  ] as const);
}

function buildEyeUnitLayers(
  eye: ProceduralEyeUnit,
  index: number,
  layers: IllustratedFaceLayer[],
  blink = 0,
  gazeX = 0,
  gazeY = 0,
): void {
  if (!eye.enabled) return;

  const side = eye.x < -1e-4 ? -1 : eye.x > 1e-4 ? 1 : 0;
  // Direction from inner corner to outer corner in eye-local X
  const dir = side === -1 ? -1 : 1;
  const halfW = eye.width * 0.5;
  const innerX = -dir * halfW;
  const outerX = dir * halfW;
  const innerY = eye.innerDrop;
  const outerY = eye.outerLift;

  const peakT = eye.upperPeak;
  const archH = eye.opening * (0.38 + eye.upperArch * 0.42);
  const lowerH = eye.opening * (0.32 + eye.lowerArch * 0.36);

  const upperY1 = innerY * 0.25 + archH;
  const upperY2 = outerY * 0.25 + archH;
  const lowerY1 = innerY * 0.35 - lowerH;
  const lowerY2 = outerY * 0.35 - lowerH;
  const closedY1 = innerY * 0.32 - lowerH * 0.62;
  const closedY2 = outerY * 0.32 - lowerH * 0.52;

  const upperC1Y = upperY1 + (closedY1 - upperY1) * blink;
  const upperC2Y = upperY2 + (closedY2 - upperY2) * blink;
  const lowerC1Y = lowerY1 + (closedY1 - lowerY1) * blink;
  const lowerC2Y = lowerY2 + (closedY2 - lowerY2) * blink;

  const upperCurve: CubicBezier2D = [
    [innerX, innerY],
    [innerX + dir * eye.width * (peakT * 0.58), upperC1Y],
    [innerX + dir * eye.width * (peakT + (1 - peakT) * 0.48), upperC2Y],
    [outerX, outerY],
  ];
  const lowerCurve: CubicBezier2D = [
    [innerX, innerY],
    [innerX + dir * eye.width * 0.30, lowerC1Y],
    [innerX + dir * eye.width * 0.70, lowerC2Y],
    [outerX, outerY],
  ];

  const localUpper = sampleCubicBezier(upperCurve, 12);
  const localLower = sampleCubicBezier(lowerCurve, 12);
  const localSclera: Point2D[] = [...localUpper, ...localLower.slice(1, -1).reverse()];

  // Positive tilt lifts the outer corner on both sides; centered eyes rotate CCW directly
  const angleRad = ((eye.tilt * Math.PI) / 180) * (side === -1 ? -1 : 1);
  const toWorld = (poly: ReadonlyArray<Point2D>) =>
    transformEyePolygon(poly, eye.x, eye.y, angleRad);

  const prefix = eye.id || `eye_${index}`;
  const apertureOpen = blink < 0.94;

  if (eye.scleraEnabled && apertureOpen) {
    layers.push({
      id: `${prefix}_sclera`,
      part: 'sclera',
      polygon: toWorld(localSclera),
      color: eye.scleraColor,
      depth: 0,
      subdivide: 1,
      emissiveScale: eye.scleraEmissive ? 0.65 : 0,
    });
  }

  // Iris & lower glow in eye-local space, clipped cleanly to the unrotated aperture
  const irisRx = 0.0086 * eye.irisSize;
  const irisRy = irisRx * eye.irisAspect;
  const cosInv = Math.cos(-angleRad);
  const sinInv = Math.sin(-angleRad);
  const maxGazeX = Math.min(eye.width * 0.16, 0.0052);
  const maxGazeY = Math.min(eye.opening * 0.22, 0.0024);
  const worldGazeX = gazeX * maxGazeX;
  const worldGazeY = gazeY * maxGazeY;
  const localGazeX = worldGazeX * cosInv - worldGazeY * sinInv;
  const localGazeY = worldGazeX * sinInv + worldGazeY * cosInv;
  const irisCenter: Point2D = [eye.irisOffsetX + localGazeX, eye.irisOffsetY + localGazeY];

  if (eye.irisEnabled && apertureOpen) {
    const localIris = clipPolygonToAperture(
      buildEllipsePolygon(irisCenter, irisRx, irisRy, 14),
      localUpper,
      localLower,
      0.00025,
    );
    if (localIris.length >= 3) {
      layers.push({
        id: `${prefix}_iris`,
        part: 'iris',
        polygon: toWorld(localIris),
        color: eye.irisColor,
        depth: 1,
        subdivide: 0,
        useSymbolColor: eye.useSymbolColor,
        emissiveScale: 0.65,
      });
    }

    const localIrisLower = clipPolygonToAperture(
      buildEllipsePolygon(
        [irisCenter[0], irisCenter[1] - irisRy * 0.45],
        irisRx * 0.65,
        irisRy * 0.34,
        10,
      ),
      localUpper,
      localLower,
      0.00045,
    );
    if (localIrisLower.length >= 3) {
      layers.push({
        id: `${prefix}_iris_lower`,
        part: 'irisLower',
        polygon: toWorld(localIrisLower),
        color: eye.irisLowerColor,
        depth: 1.5,
        subdivide: 0,
        useSymbolColor: eye.useSymbolColor,
        emissiveScale: 0.65,
      });
    }
  }

  if (eye.pupilEnabled && apertureOpen) {
    const pupilRy = irisRy * eye.pupilSize;
    const pupilRx = pupilRy * eye.pupilSlit;
    const pupilCenter: Point2D = [irisCenter[0], irisCenter[1] - 0.0010];
    const localPupil = clipPolygonToAperture(
      buildEllipsePolygon(pupilCenter, pupilRx, pupilRy, 10),
      localUpper,
      localLower,
      0.00035,
    );
    if (localPupil.length >= 3) {
      layers.push({
        id: `${prefix}_pupil`,
        part: 'pupil',
        polygon: toWorld(localPupil),
        color: eye.pupilColor,
        depth: 2,
        subdivide: 0,
      });
    }
  }

  if (eye.highlightEnabled && apertureOpen) {
    // Transform world-space catchlight offset into eye-local space so key-light stays consistent
    const cosInv = Math.cos(-angleRad);
    const sinInv = Math.sin(-angleRad);
    const hlx = eye.highlightOffsetX * cosInv - eye.highlightOffsetY * sinInv;
    const hly = eye.highlightOffsetX * sinInv + eye.highlightOffsetY * cosInv;
    const hlCenter: Point2D = [irisCenter[0] + hlx, irisCenter[1] + hly];
    const localHighlight = clipPolygonToAperture(
      buildEllipsePolygon(hlCenter, 0.0019 * eye.highlightSize, 0.0017 * eye.highlightSize, 8),
      localUpper,
      localLower,
      0.0004,
    );
    if (localHighlight.length >= 3) {
      layers.push({
        id: `${prefix}_highlight`,
        part: 'highlight',
        polygon: toWorld(localHighlight),
        color: eye.highlightColor,
        depth: 3,
        subdivide: 0,
        emissiveScale: 0.35,
      });
    }
  }

  const b = Math.max(0, Math.min(1, blink));

  if (eye.lowerLashEnabled) {
    const closedLowerTarget = Math.min(eye.lowerLashThickness, 0.85) * 0.28;
    const tScale = eye.lowerLashThickness + (closedLowerTarget - eye.lowerLashThickness) * b;
    const lowerLidY1 = (innerY * 0.55 - lowerH * 0.45) * (1 - blink) + closedY1 * blink;
    const lowerLidY2 = (innerY * 0.25 - lowerH * 0.72) * (1 - blink) + closedY1 * blink;
    const lowerLidY3 = (outerY * 0.25 - lowerH * 0.48) * (1 - blink) + closedY2 * blink;
    const lowerLidCurve: CubicBezier2D = [
      [innerX + dir * eye.width * 0.20, lowerLidY1],
      [innerX + dir * eye.width * 0.48, lowerLidY2],
      [innerX + dir * eye.width * 0.78, lowerLidY3],
      [outerX + dir * 0.0002, outerY - 0.0004 * (1 - b)],
    ];
    const localLowerLid = buildTaperedStrokePolygon({
      curve: lowerLidCurve,
      widths: [0.0003, 0.0009, 0.0012, 0.0006].map((w) => w * tScale),
      bias: -0.25 * (1 - b),
      segments: 10,
    });
    layers.push({
      id: `${prefix}_lower_lid`,
      part: 'lowerLid',
      polygon: toWorld(localLowerLid),
      color: eye.lashColor,
      depth: 3.5,
      subdivide: 0,
    });
  }

  if (eye.upperLashEnabled) {
    const closedUpperTarget = Math.min(eye.upperLashThickness, 0.92) * 0.72;
    const tScale = eye.upperLashThickness + (closedUpperTarget - eye.upperLashThickness) * b;
    const wingExt = 0.0066 * eye.upperLashWing;
    const wingLift = 0.0038 * eye.upperLashWing * (1 - 0.55 * blink);
    const upperLidCurve: CubicBezier2D = [
      [innerX - dir * 0.0007, innerY],
      [innerX + dir * eye.width * (peakT * 0.60), upperC1Y + 0.0008 * (1 - blink)],
      [innerX + dir * eye.width * (peakT + (1 - peakT) * 0.54), upperC2Y + 0.0010 * (1 - blink)],
      [outerX + dir * wingExt, outerY + wingLift],
    ];
    const localUpperLid = buildTaperedStrokePolygon({
      curve: upperLidCurve,
      widths: [0.0006, 0.0022, 0.0036, 0.0040, 0.0024, 0.0004].map((w) => w * tScale),
      bias: 0.30 * (1 - 0.5 * b),
      segments: 14,
    });
    layers.push({
      id: `${prefix}_upper_lid`,
      part: 'upperLid',
      polygon: toWorld(localUpperLid),
      color: eye.lashColor,
      depth: 4,
      subdivide: 1,
    });
  }

  if (eye.creaseEnabled) {
    const creaseDrop1 = 0.35 * (upperY1 - closedY1) * blink;
    const creaseDrop2 = 0.35 * (upperY2 - closedY2) * blink;
    const creaseCurve: CubicBezier2D = [
      [innerX + dir * 0.0020, innerY + 0.0058 - creaseDrop1 * 0.3],
      [innerX + dir * eye.width * (peakT * 0.62), innerY * 0.20 + archH + 0.0052 - creaseDrop1],
      [innerX + dir * eye.width * (peakT + (1 - peakT) * 0.50), outerY * 0.20 + archH + 0.0054 - creaseDrop2],
      [outerX - dir * 0.0004, outerY + 0.0064 - creaseDrop2 * 0.3],
    ];
    const localCrease = buildTaperedStrokePolygon({
      curve: creaseCurve,
      widths: [0.0003, 0.0010, 0.0011, 0.0008, 0.0003],
      bias: 0,
      segments: 10,
    });
    layers.push({
      id: `${prefix}_upper_crease`,
      part: 'upperCrease',
      polygon: toWorld(localCrease),
      color: eye.creaseColor,
      depth: 1,
      subdivide: 0,
    });
  }
}

function buildBrowSidePolygon(brow: ProceduralBrowSide, side: -1 | 1): Point2D[] {
  const base = DEFAULT_ILLUSTRATED_FACE_SPEC.brow.curve;
  const cx = -0.035;
  const cy = 0.1032;
  const archDelta = brow.arch - 0.0054;
  const tiltRad = (-brow.tilt * Math.PI) / 180;
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);

  const transformPoint = ([bx, by]: Point2D, archWeight: number): Point2D => {
    const dx = (bx - cx) * brow.length;
    const dy = by - cy + archDelta * archWeight;
    const rx = cx + dx * cosT - dy * sinT + brow.xOffset;
    const ry = cy + dx * sinT + dy * cosT + brow.yOffset;
    return [rx, ry];
  };

  const leftCurve: CubicBezier2D = [
    transformPoint(base[0], 0),
    transformPoint(base[1], 0.72),
    transformPoint(base[2], 1.0),
    transformPoint(base[3], 0.15),
  ];
  const poly = buildTaperedStrokePolygon({
    curve: leftCurve,
    widths: DEFAULT_ILLUSTRATED_FACE_SPEC.brow.widths.map((w) => w * brow.thickness),
    bias: DEFAULT_ILLUSTRATED_FACE_SPEC.brow.bias,
    segments: DEFAULT_ILLUSTRATED_FACE_SPEC.brow.segments,
  });
  return side === -1 ? poly : mirrorPolygonX(poly);
}

/**
 * Compile an editable ProceduralFaceConfig into ordered 2D vector layers
 * supporting arbitrary eye counts, asymmetry, and individual feature toggles.
 */
export function buildProceduralFaceLayers(
  config: ProceduralFaceConfig = DEFAULT_PROCEDURAL_FACE_CONFIG,
  expression: FaceExpressionState = NEUTRAL_FACE_EXPRESSION,
): IllustratedFaceLayer[] {
  const layers: IllustratedFaceLayer[] = [];
  const rawExpr = expression.expression ?? 0;
  const expr = Number.isFinite(rawExpr) ? Math.max(0, Math.min(1, rawExpr)) : 0;

  // Eyes (arbitrary count 0..N, each independently configurable)
  for (let i = 0; i < config.eyes.length; i++) {
    const eye = config.eyes[i];
    const blink = getEyeBlinkAmount(eye, i, config.eyes.length, expression);
    buildEyeUnitLayers(eye, i, layers, blink, expression.gazeX, expression.gazeY);
  }

  // Eyebrows (exact neutral path when expr === 0 for bit-for-bit restoration)
  if (config.eyebrows.enabled) {
    const browDeltas = expr > 0 ? getRestrainedBrowDeltas(expr) : null;
    if (config.eyebrows.left.enabled) {
      const leftBrow = browDeltas
        ? {
            ...config.eyebrows.left,
            yOffset: config.eyebrows.left.yOffset + browDeltas.left.yOffset,
            arch: config.eyebrows.left.arch + browDeltas.left.arch,
            tilt: config.eyebrows.left.tilt + browDeltas.left.tilt,
          }
        : config.eyebrows.left;
      layers.push({
        id: 'brow_L',
        part: 'brow',
        polygon: buildBrowSidePolygon(leftBrow, -1),
        color: config.eyebrows.color,
        depth: 1,
        subdivide: 1,
      });
    }
    if (config.eyebrows.right.enabled) {
      const rightBrow = browDeltas
        ? {
            ...config.eyebrows.right,
            yOffset: config.eyebrows.right.yOffset + browDeltas.right.yOffset,
            arch: config.eyebrows.right.arch + browDeltas.right.arch,
            tilt: config.eyebrows.right.tilt + browDeltas.right.tilt,
          }
        : config.eyebrows.right;
      layers.push({
        id: 'brow_R',
        part: 'brow',
        polygon: buildBrowSidePolygon(rightBrow, 1),
        color: config.eyebrows.color,
        depth: 1,
        subdivide: 1,
      });
    }
  }

  // Nose underside accent
  if (config.nose.enabled) {
    const baseNose = DEFAULT_ILLUSTRATED_FACE_SPEC.nose;
    const noseCurve: CubicBezier2D = [
      [baseNose.shadowCurve[0][0] * config.nose.width, baseNose.shadowCurve[0][1] + config.nose.yOffset],
      [baseNose.shadowCurve[1][0] * config.nose.width, baseNose.shadowCurve[1][1] + config.nose.yOffset],
      [baseNose.shadowCurve[2][0] * config.nose.width, baseNose.shadowCurve[2][1] + config.nose.yOffset],
      [baseNose.shadowCurve[3][0] * config.nose.width, baseNose.shadowCurve[3][1] + config.nose.yOffset],
    ];
    const noseShadow = buildTaperedStrokePolygon({
      curve: noseCurve,
      widths: baseNose.widths.map((w) => w * config.nose.thickness),
      bias: 0,
      segments: baseNose.segments,
    });
    layers.push({
      id: 'nose_shadow',
      part: 'nose',
      polygon: noseShadow,
      color: config.nose.color,
      depth: 1,
      subdivide: 0,
    });
  }

  // Shaped lips (exact symmetric path when expr === 0 for bit-for-bit restoration)
  if (config.lips.enabled) {
    const lips = config.lips;
    const base = DEFAULT_ILLUSTRATED_FACE_SPEC.lips;
    const partCenterY = base.partingHalf[0][1];
    const w = lips.width;
    const dy = lips.yOffset;
    const lift = lips.cornerLift;

    const buildHalfCurves = (sideW: number, sideLift: number, centerDrop: number) => {
      const upperTopHalf: CubicBezier2D = [
        [0, partCenterY + (base.upperTopHalf[0][1] - partCenterY) * lips.upperFullness + centerDrop * 0.5 + dy],
        [
          base.upperTopHalf[1][0] * sideW,
          partCenterY +
            ((base.upperTopHalf[0][1] - partCenterY) +
              (base.upperTopHalf[1][1] - base.upperTopHalf[0][1]) * lips.cupidBow) *
              lips.upperFullness +
            centerDrop * 0.35 +
            dy,
        ],
        [
          base.upperTopHalf[2][0] * sideW,
          partCenterY + (base.upperTopHalf[2][1] - partCenterY) * lips.upperFullness + sideLift * 0.4 + dy,
        ],
        [base.upperTopHalf[3][0] * sideW, base.upperTopHalf[3][1] + sideLift + dy],
      ];

      const partingHalf: CubicBezier2D = [
        [0, base.partingHalf[0][1] + centerDrop + dy],
        [base.partingHalf[1][0] * sideW, base.partingHalf[1][1] + centerDrop * 0.5 + sideLift * 0.15 + dy],
        [base.partingHalf[2][0] * sideW, base.partingHalf[2][1] + sideLift * 0.55 + dy],
        [base.partingHalf[3][0] * sideW, base.partingHalf[3][1] + sideLift + dy],
      ];

      const lowerBottomHalf: CubicBezier2D = [
        [0, partCenterY + (base.lowerBottomHalf[0][1] - partCenterY) * lips.lowerFullness + centerDrop + dy],
        [
          base.lowerBottomHalf[1][0] * sideW,
          partCenterY + (base.lowerBottomHalf[1][1] - partCenterY) * lips.lowerFullness + centerDrop * 0.6 + dy,
        ],
        [
          base.lowerBottomHalf[2][0] * sideW,
          partCenterY + (base.lowerBottomHalf[2][1] - partCenterY) * lips.lowerFullness + sideLift * 0.4 + dy,
        ],
        [base.lowerBottomHalf[3][0] * sideW, base.lowerBottomHalf[3][1] + sideLift + dy],
      ];

      return { upperTopHalf, partingHalf, lowerBottomHalf };
    };

    let upperTop: Point2D[];
    let parting: Point2D[];
    let lowerBottom: Point2D[];
    let lipLinePolygon: Point2D[];
    let hlCenterX = 0;
    let hlCenterY = partCenterY + (base.highlightCenter[1] - partCenterY) * lips.lowerFullness + dy;

    if (expr === 0) {
      const sym = buildHalfCurves(w, lift, 0);
      upperTop = buildSymmetricHalfCurve(sym.upperTopHalf, base.segments);
      parting = buildSymmetricHalfCurve(sym.partingHalf, base.segments);
      lowerBottom = buildSymmetricHalfCurve(sym.lowerBottomHalf, base.segments);
      lipLinePolygon = buildLipPartingPolygon(sym.partingHalf, base.partingWidths, base.segments);
    } else {
      const smile = getRestrainedSmileDeltas(expr);
      const leftHalf = buildHalfCurves(
        w * smile.leftWidthScale,
        lift + smile.leftCornerLift,
        smile.centerDrop,
      );
      const rightHalf = buildHalfCurves(
        w * smile.rightWidthScale,
        lift + smile.rightCornerLift,
        smile.centerDrop,
      );
      upperTop = buildAsymmetricFullCurve(leftHalf.upperTopHalf, rightHalf.upperTopHalf, base.segments);
      parting = buildAsymmetricFullCurve(leftHalf.partingHalf, rightHalf.partingHalf, base.segments);
      lowerBottom = buildAsymmetricFullCurve(leftHalf.lowerBottomHalf, rightHalf.lowerBottomHalf, base.segments);
      lipLinePolygon = buildLipPartingPolygonFromSpine(parting, base.partingWidths);
      hlCenterX = smile.highlightShiftX * w;
      hlCenterY += smile.highlightShiftY + smile.centerDrop * 0.7;
    }

    const upperLipPolygon: Point2D[] = [...upperTop, ...parting.slice(1, -1).reverse()];
    const lowerLipPolygon: Point2D[] = [...parting, ...lowerBottom.slice(1, -1).reverse()];

    layers.push({
      id: 'lip_lower',
      part: 'lipLower',
      polygon: lowerLipPolygon,
      color: lips.lowerColor,
      depth: 0.5,
      subdivide: 1,
    });
    layers.push({
      id: 'lip_upper',
      part: 'lipUpper',
      polygon: upperLipPolygon,
      color: lips.upperColor,
      depth: 1,
      subdivide: 1,
    });
    layers.push({
      id: 'lip_line',
      part: 'lipLine',
      polygon: lipLinePolygon,
      color: lips.lineColor,
      depth: 2.5,
      subdivide: 0,
    });

    if (lips.highlightEnabled) {
      layers.push({
        id: 'lip_highlight',
        part: 'lipHighlight',
        polygon: buildEllipsePolygon(
          [hlCenterX, hlCenterY],
          base.highlightRx * w,
          base.highlightRy * lips.lowerFullness,
          8,
        ),
        color: lips.highlightColor,
        depth: 2,
        subdivide: 0,
      });
    }
  }

  return layers;
}
