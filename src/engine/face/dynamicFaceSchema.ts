import { z } from 'zod';

/**
 * Pure TypeScript schema for DynamicFaceEngine (Zod 3 compatible).
 * Zero imports from Three.js, React, or DOM APIs so the core runs anywhere
 * (Node, Web Workers, tests, alternate renderers).
 */

export const EMOTIONS = [
  'neutral',
  'happy',
  'sad',
  'angry',
  'fear',
  'surprise',
  'disgust',
] as const;

export const EmotionSchema = z.enum(EMOTIONS);
export type Emotion = z.infer<typeof EmotionSchema>;

export const FACE_EXPRESSION_PRESETS = [
  'neutral',
  'smirk',
  'happy',
  'sad',
  'angry',
  'fear',
  'surprise',
  'disgust',
] as const;
export const FaceExpressionPresetSchema = z.enum(FACE_EXPRESSION_PRESETS);
export type FaceExpressionPreset = z.infer<typeof FaceExpressionPresetSchema>;

export const VISEMES = ['rest', 'closed', 'A', 'E', 'I', 'O', 'U', 'FV', 'L'] as const;
export const VisemeSchema = z.enum(VISEMES);
export type Viseme = z.infer<typeof VisemeSchema>;

export const ATTACHMENT_MODES = ['planar', 'curved', 'surface', 'floating'] as const;
export const AttachmentModeSchema = z.enum(ATTACHMENT_MODES);
export type AttachmentMode = z.infer<typeof AttachmentModeSchema>;

export const PRIMITIVE_KINDS = [
  'ellipse',
  'rect',
  'roundedRect',
  'diamond',
  'heart',
  'star',
  'cross',
  'crescent',
  'almond',
  'browArc',
  'lipShape',
  'noseShadow',
  'ring',
  'waveLine',
  'polygon',
] as const;
export const PrimitiveKindSchema = z.enum(PRIMITIVE_KINDS);
export type PrimitiveKind = z.infer<typeof PrimitiveKindSchema>;

const FiniteNum = z.number().finite();
const UnitNum = FiniteNum.min(0).max(1);
const PositiveNum = FiniteNum.positive();
export const Vec2Schema = z.tuple([FiniteNum, FiniteNum]);
export const Vec3Schema = z.tuple([FiniteNum, FiniteNum, FiniteNum]);
export const Vec4Schema = z.tuple([FiniteNum, FiniteNum, FiniteNum, FiniteNum]);
export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export type Vec4 = [number, number, number, number];

export const FaceTransformSchema = z.object({
  /** Center position in normalized face-domain coordinates (face-y-up). */
  position: Vec2Schema,
  /** Pivot offset relative to local shape origin for rotation/scale/shear. */
  pivot: Vec2Schema,
  /** Rotation in degrees (CCW positive in face-y-up). */
  rotation: FiniteNum,
  /** Positive local scale [sx, sy]; keep mirroring separate to avoid inversion. */
  scale: z.tuple([PositiveNum, PositiveNum]),
  /** Linear shear [hx, hy]. */
  shear: Vec2Schema,
  /** Area-preserving stretch/squash exponent when preserveArea is true (sx=exp(k), sy=exp(-k)). */
  stretch: FiniteNum,
  preserveArea: z.boolean(),
  mirrorX: z.boolean(),
  mirrorY: z.boolean(),
  /** Physical offset along the surface normal (in head-local meters). */
  normalOffset: FiniteNum,
  /** 0 = flat tangent/planar, 1 = full curvature wrapping. */
  wrap: UnitNum,
});
export type FaceTransform = z.infer<typeof FaceTransformSchema>;

export const FaceCropSchema = z.object({
  left: UnitNum,
  right: UnitNum,
  top: UnitNum,
  bottom: UnitNum,
  softness: FiniteNum.min(0).max(0.5),
});
export type FaceCrop = z.infer<typeof FaceCropSchema>;

export const FaceLightingSchema = z.object({
  /** Normalized blend weights: [unlit, toon, matched, glass]. */
  weights: z.tuple([UnitNum, UnitNum, UnitNum, UnitNum]),
  /** Linear-ish RGB additive emission color [0..1+]. */
  emission: Vec3Schema,
  emissionStrength: FiniteNum.min(0).max(8),
  /** How much scene lighting shadows affect non-emissive terms. */
  shadowInfluence: UnitNum,
  /** Floor preventing dark scenes from erasing expressions. */
  minimumLight: UnitNum,
  rimStrength: FiniteNum.min(0).max(4),
  rimPower: PositiveNum,
  roughness: UnitNum,
  /** Optional scanline overlay for cyber visors & digital displays. */
  scanlines: UnitNum.default(0),
  /** Optional glass specular reflection strength (diagonal studio streak + Fresnel). */
  glassReflect: FiniteNum.min(0).max(3).default(0),
});
export type FaceLighting = z.infer<typeof FaceLightingSchema>;

export const FaceApertureSchema = z.object({
  /** Vertical aperture openness [0 = closed, 1 = wide open]. */
  openness: UnitNum,
  /** Upper lid slope (tilt). */
  lidSlope: FiniteNum.min(-2).max(2),
  /** Lid arch curvature. */
  lidCurvature: FiniteNum.min(-2).max(2),
});
export type FaceAperture = z.infer<typeof FaceApertureSchema>;

export const FaceWaveformSchema = z.object({
  amplitude: FiniteNum.min(0).max(2),
  frequency: FiniteNum.min(0).max(24),
  phase: FiniteNum,
  thickness: FiniteNum.min(0.004).max(0.8),
  glitch: UnitNum,
  dash: UnitNum,
  arch: FiniteNum.min(-1.5).max(1.5),
  segments: z.number().int().min(4).max(96),
  roundCaps: z.boolean(),
});
export type FaceWaveform = z.infer<typeof FaceWaveformSchema>;

export const MOUTH_LAYERS = ['full', 'interior', 'upperLip', 'lowerLip', 'seam', 'highlight'] as const;
export const MouthLayerSchema = z.enum(MOUTH_LAYERS);
export type MouthLayer = z.infer<typeof MouthLayerSchema>;

/** Shared corner-to-corner mouth parameters driving upper lip, lower lip, parting seam, interior, and highlight. */
export const FaceMouthStateSchema = z.object({
  /** 0 = closed (coincident inner edges), 1 = open showing bounded dark interior. */
  openness: UnitNum.default(0),
  /** Viewer-left corner lift (-1 = down, +1 = up). */
  cornerLiftL: FiniteNum.min(-1.5).max(1.5).default(0),
  /** Viewer-right corner lift (-1 = down, +1 = up). */
  cornerLiftR: FiniteNum.min(-1.5).max(1.5).default(0),
  /** Horizontal mouth width multiplier. */
  width: FiniteNum.min(0.4).max(1.8).default(1.0),
  /** Vertical lip fullness multiplier. */
  fullness: FiniteNum.min(0.3).max(2.0).default(1.0),
  /** Cupid's bow definition (0 = flat, 1 = natural, 2 = pronounced). */
  cupidBow: FiniteNum.min(0).max(2.0).default(1.0),
  /** Mid-seam arch (+1 = upward smile curve, -1 = downward frown curve). */
  curveArch: FiniteNum.min(-1.5).max(1.5).default(0),
});
export type FaceMouthState = z.infer<typeof FaceMouthStateSchema>;

export const CageOffsetsSchema = z.array(Vec2Schema).length(16);
export type CageOffsets = Vec2[];

export const FacePoseSchema = z.object({
  transform: FaceTransformSchema,
  opacity: UnitNum,
  /** RGB tint [0..1]. */
  tint: Vec3Schema,
  /** Optional secondary gradient tint (used by iris / lip / glass). */
  secondaryTint: Vec3Schema.optional(),
  crop: FaceCropSchema,
  /** 16 offsets for 4x4 bicubic Bezier FFD control points (row-major j=0..3, i=0..3). */
  cageOffsets: CageOffsetsSchema,
  aperture: FaceApertureSchema,
  waveform: FaceWaveformSchema,
  /** Optional shared mouth state (used by synchronized lip/seam/interior layers). */
  mouth: FaceMouthStateSchema.optional(),
  /** Optional discrete shape swap for this emotion (evaluated with hysteresis). */
  primitiveId: PrimitiveKindSchema.optional(),
  /** Artistic compositing order (independent from physical normalOffset). */
  layer: z.number().int(),
  lighting: FaceLightingSchema,
});
export type FacePose = z.infer<typeof FacePoseSchema>;

/** Sparse per-emotion override merged on top of a part's `neutral` pose. */
export const FacePoseOverrideSchema = z.object({
  transform: FaceTransformSchema.partial().optional(),
  opacity: UnitNum.optional(),
  tint: Vec3Schema.optional(),
  secondaryTint: Vec3Schema.optional(),
  crop: FaceCropSchema.partial().optional(),
  cageOffsets: CageOffsetsSchema.optional(),
  aperture: FaceApertureSchema.partial().optional(),
  waveform: FaceWaveformSchema.partial().optional(),
  mouth: FaceMouthStateSchema.partial().optional(),
  primitiveId: PrimitiveKindSchema.optional(),
  layer: z.number().int().optional(),
  lighting: FaceLightingSchema.partial().optional(),
});
export type FacePoseOverride = z.infer<typeof FacePoseOverrideSchema>;

export const FaceRepeatSchema = z.object({
  mode: z.enum(['none', 'mirrorX', 'line', 'arc', 'ring', 'scatter']),
  count: z.number().int().min(1).max(32).default(1),
  /** Span in face-domain units (for line) or arc angle in degrees (for arc). */
  span: FiniteNum.default(0.8),
  /** Radius in face-domain units (for arc, ring, scatter). */
  radius: FiniteNum.min(0).default(0.4),
  /** Vertical radius override for elliptical rings/arcs. */
  radiusY: FiniteNum.min(0).optional(),
  /** Starting angle in degrees (0 = +X, 90 = +Y). */
  startAngle: FiniteNum.default(0),
  /** Ending angle in degrees (for arc). */
  endAngle: FiniteNum.default(180),
  /** Deterministic seed for scatter mode. */
  seed: z.number().int().default(1337),
  /** Random scale jitter [0..0.8] for scatter mode. */
  scaleJitter: FiniteNum.min(0).max(0.8).default(0),
  /** Extra rotation offset in degrees per instance. */
  rotationOffset: FiniteNum.default(0),
  /** Align repeated copies tangent to the ring/arc. */
  followTangent: z.boolean().default(false),
});
export type FaceRepeat = z.infer<typeof FaceRepeatSchema>;

export const FaceBindingsSchema = z.object({
  /** How strongly automatic blink closes this part's aperture or squashes it [0..1]. */
  blink: UnitNum.default(0),
  /** Wink channel membership. */
  winkSide: z.enum(['none', 'left', 'right', 'both']).default('none'),
  /** Gaze tracking multipliers (face-domain units at gaze = ±1). */
  gazeX: FiniteNum.min(-1).max(1).default(0),
  gazeY: FiniteNum.min(-1).max(1).default(0),
  /** How strongly speech/visemes affect aperture/scale [0..1]. */
  speech: UnitNum.default(0),
  /** Continuous subtle idle breathing/bobbing amplitude. */
  bob: FiniteNum.min(0).max(0.5).default(0),
  /** Waveform animation speed (radians/sec) for waveLine primitives. */
  waveSpeed: FiniteNum.min(-20).max(20).default(0),
});
export type FaceBindings = z.infer<typeof FaceBindingsSchema>;

export const FaceMaskRefSchema = z.object({
  maskId: z.string().min(1),
  operation: z.enum(['intersect', 'subtract', 'union']).default('intersect'),
});
export type FaceMaskRef = z.infer<typeof FaceMaskRefSchema>;

export const FaceMaskSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('ellipse'),
    center: Vec2Schema,
    radius: z.tuple([PositiveNum, PositiveNum]),
    softness: FiniteNum.min(0).max(0.2).default(0.015),
    /** Optional part ID whose live transform moves this mask. */
    ownerPartId: z.string().optional(),
  }),
  z.object({
    type: z.literal('roundedRect'),
    center: Vec2Schema,
    halfSize: z.tuple([PositiveNum, PositiveNum]),
    cornerRadius: FiniteNum.min(0).default(0.04),
    softness: FiniteNum.min(0).max(0.2).default(0.015),
    ownerPartId: z.string().optional(),
  }),
  z.object({
    type: z.literal('aperture'),
    center: Vec2Schema,
    radius: z.tuple([PositiveNum, PositiveNum]),
    /** Part ID that drives dynamic openness/lidSlope/lidCurvature. */
    controllerPartId: z.string().min(1),
    softness: FiniteNum.min(0).max(0.2).default(0.012),
    /** Optional outer mirror flip for right/left symmetric eyes. */
    mirrorX: z.boolean().default(false),
  }),
  z.object({
    type: z.literal('window'),
    ownerPartId: z.string().min(1),
    cornerRadius: FiniteNum.min(0).default(0.08),
    padding: FiniteNum.min(-0.5).max(0.5).default(0),
    softness: FiniteNum.min(0).max(0.2).default(0.015),
  }),
]);
export type FaceMask = z.infer<typeof FaceMaskSchema>;

export const PrimitiveParamsSchema = z.object({
  /** Half-width in face-domain units (before scale). */
  rx: PositiveNum.default(0.2),
  /** Half-height in face-domain units (before scale). */
  ry: PositiveNum.default(0.1),
  /** Corner radius (roundedRect). */
  cornerRadius: FiniteNum.min(0).default(0.05),
  /** Ring inner radius ratio [0.05..0.95]. */
  innerRatio: FiniteNum.min(0.05).max(0.95).default(0.68),
  /** Star points (star). */
  points: z.number().int().min(3).max(16).default(5),
  /** Almond upper/lower curve shaping. */
  upperArch: FiniteNum.min(-0.8).max(1.8).default(0.85),
  lowerArch: FiniteNum.min(-0.8).max(1.8).default(0.55),
  upperPeak: FiniteNum.min(0.15).max(0.85).default(0.42),
  innerDrop: FiniteNum.min(-0.6).max(0.6).default(-0.18),
  outerLift: FiniteNum.min(-0.6).max(0.6).default(0.22),
  /** Brow / lip thickness & cupid bow shaping. */
  thickness: FiniteNum.min(0.01).max(1.0).default(0.22),
  cupidBow: FiniteNum.min(0).max(2.0).default(0.9),
  /** Optional custom 2D polygon vertices (normalized around [0,0]). */
  vertices: z.array(Vec2Schema).optional(),
  /** Optional vertical gradient blend (e.g. iris top -> bottom or lip top -> bottom). */
  gradient: z.boolean().default(false),
  /** Tessellation rings/segments hint for curved surface wrapping. */
  segments: z.number().int().min(6).max(64).default(24),
  rings: z.number().int().min(1).max(8).default(3),
  /** Optional shared-seam lip layer role when primitive === 'lipShape'. */
  mouthLayer: MouthLayerSchema.optional(),
  /** Optional controller part ID whose live mouth/transform drives this synchronized mouth layer. */
  mouthControllerPartId: z.string().optional(),
  /** Optional controller part ID whose aperture openness tracks this lash/lid stroke. */
  lidControllerPartId: z.string().optional(),
  /** Vertical offset weight when tracking a controller eye lid ('upper' | 'lower'). */
  lidEdge: z.enum(['upper', 'lower']).optional(),
});
export type PrimitiveParams = z.infer<typeof PrimitiveParamsSchema>;

export const FacePartSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /** Open-ended semantic role: never a closed enum so non-humanoid faces are first-class. */
  role: z.string().min(1),
  visible: z.boolean().default(true),
  primitive: PrimitiveKindSchema,
  primitiveParams: PrimitiveParamsSchema.default({}),
  repeat: FaceRepeatSchema.default({ mode: 'none', count: 1 }),
  attachment: AttachmentModeSchema.default('surface'),
  masks: z.array(FaceMaskRefSchema).default([]),
  bindings: FaceBindingsSchema.default({}),
  swapPolicy: z.enum(['immediate', 'masked', 'crossfade']).default('immediate'),
  /** Full base pose for neutral + sparse overrides for any other emotions. */
  poses: z.object({
    neutral: FacePoseSchema,
    happy: FacePoseOverrideSchema.optional(),
    sad: FacePoseOverrideSchema.optional(),
    angry: FacePoseOverrideSchema.optional(),
    fear: FacePoseOverrideSchema.optional(),
    surprise: FacePoseOverrideSchema.optional(),
    disgust: FacePoseOverrideSchema.optional(),
  }),
});
export type FacePart = z.infer<typeof FacePartSchema>;

export const FaceStyleConfigSchema = z.object({
  /** Optional stepped/comic animation (0 = smooth, e.g. 12 = 12fps Guilty Gear feel). */
  steppedFps: FiniteNum.min(0).max(60).default(0),
  /** Default time-domain damping constant in seconds (0.06..0.12 typical). */
  dampingTau: FiniteNum.min(0).max(0.5).default(0.085),
  /** Enable automatic procedural blinking. */
  autoBlink: z.boolean().default(true),
  /** Soft fade start/end dot(N, V) for surface-bound parts at profile angles. */
  profileFadeStart: FiniteNum.min(0).max(1).default(0.26),
  profileFadeEnd: FiniteNum.min(-0.2).max(1).default(0.02),
  /** Deterministic blink seed for crowd desync. */
  seed: z.number().int().default(42),
});
export type FaceStyleConfig = z.infer<typeof FaceStyleConfigSchema>;

export const FaceDocumentSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().default(''),
  coordinateSystem: z.literal('face-y-up').default('face-y-up'),
  /** Scales normalized face-domain coordinates into head-local meters [sx, sy]. */
  faceScale: z.tuple([PositiveNum, PositiveNum]).default([0.066, 0.072]),
  /** Analytic cylinder radii [Rx, Rz] in head-local meters (used in `curved` mode). */
  surfaceRadius: z.tuple([PositiveNum, PositiveNum]).default([0.076, 0.082]),
  /** Head-local anchor offset [x, y, z] in meters (Blender CC0 generic head defaults). */
  anchorOffset: Vec3Schema.default([0, -0.024, 0.086]),
  style: FaceStyleConfigSchema.default({}),
  masks: z.record(z.string(), FaceMaskSchema).default({}),
  parts: z.array(FacePartSchema),
});
export type FaceDocument = z.infer<typeof FaceDocumentSchema>;

// ---------------------------------------------------------------------------
// Defaults & Pose Resolution Helpers
// ---------------------------------------------------------------------------

export function createZeroCage(): CageOffsets {
  return Array.from({ length: 16 }, () => [0, 0] as Vec2);
}

export function createDefaultTransform(partial?: Partial<FaceTransform>): FaceTransform {
  return {
    position: [0, 0],
    pivot: [0, 0],
    rotation: 0,
    scale: [1, 1],
    shear: [0, 0],
    stretch: 0,
    preserveArea: true,
    mirrorX: false,
    mirrorY: false,
    normalOffset: 0.0014,
    wrap: 1.0,
    ...partial,
  };
}

export function createDefaultCrop(partial?: Partial<FaceCrop>): FaceCrop {
  return {
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    softness: 0.02,
    ...partial,
  };
}

export function createDefaultLighting(partial?: Partial<FaceLighting>): FaceLighting {
  return {
    weights: [0.55, 0.25, 0.2, 0.0],
    emission: [0, 0, 0],
    emissionStrength: 0,
    shadowInfluence: 0.25,
    minimumLight: 0.72,
    rimStrength: 0.0,
    rimPower: 3.0,
    roughness: 0.35,
    scanlines: 0,
    glassReflect: 0,
    ...partial,
  };
}

export function createDefaultAperture(partial?: Partial<FaceAperture>): FaceAperture {
  return {
    openness: 1.0,
    lidSlope: 0,
    lidCurvature: 0.25,
    ...partial,
  };
}

export function createDefaultWaveform(partial?: Partial<FaceWaveform>): FaceWaveform {
  return {
    amplitude: 0.06,
    frequency: 2.0,
    phase: 0.0,
    thickness: 0.06,
    glitch: 0.0,
    dash: 0.0,
    arch: 0.0,
    segments: 28,
    roundCaps: true,
    ...partial,
  };
}

export function createDefaultMouthState(partial?: Partial<FaceMouthState>): FaceMouthState {
  return {
    openness: 0.0,
    cornerLiftL: 0.0,
    cornerLiftR: 0.0,
    width: 1.0,
    fullness: 1.0,
    cupidBow: 1.0,
    curveArch: 0.0,
    ...partial,
  };
}

export function createDefaultPose(partial?: Partial<FacePose>): FacePose {
  return {
    transform: createDefaultTransform(partial?.transform),
    opacity: partial?.opacity ?? 1,
    tint: partial?.tint ?? [1, 1, 1],
    secondaryTint: partial?.secondaryTint,
    crop: createDefaultCrop(partial?.crop),
    cageOffsets: partial?.cageOffsets ? partial.cageOffsets.map((p) => [p[0], p[1]]) : createZeroCage(),
    aperture: createDefaultAperture(partial?.aperture),
    waveform: createDefaultWaveform(partial?.waveform),
    mouth: partial?.mouth ? createDefaultMouthState(partial.mouth) : undefined,
    primitiveId: partial?.primitiveId,
    layer: partial?.layer ?? 0,
    lighting: createDefaultLighting(partial?.lighting),
  };
}

/** Merge a sparse emotion override cleanly onto the part's neutral base pose. */
export function resolvePartPose(part: FacePart, emotion: Emotion): FacePose {
  const base = part.poses.neutral;
  if (emotion === 'neutral') return base;
  const ov = part.poses[emotion];
  if (!ov) return base;
  return {
    transform: ov.transform ? { ...base.transform, ...ov.transform } : base.transform,
    opacity: ov.opacity ?? base.opacity,
    tint: ov.tint ?? base.tint,
    secondaryTint: ov.secondaryTint ?? base.secondaryTint,
    crop: ov.crop ? { ...base.crop, ...ov.crop } : base.crop,
    cageOffsets: ov.cageOffsets ?? base.cageOffsets,
    aperture: ov.aperture ? { ...base.aperture, ...ov.aperture } : base.aperture,
    waveform: ov.waveform ? { ...base.waveform, ...ov.waveform } : base.waveform,
    mouth: ov.mouth ? { ...createDefaultMouthState(base.mouth), ...ov.mouth } : base.mouth,
    primitiveId: ov.primitiveId ?? base.primitiveId,
    layer: ov.layer ?? base.layer,
    lighting: ov.lighting ? { ...base.lighting, ...ov.lighting } : base.lighting,
  };
}

export interface FaceValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  partId?: string;
}

/**
 * Semantic validator covering invariants Zod alone doesn't express:
 * duplicate part IDs, dangling mask/owner references, zero-sum lighting weights,
 * and nested window mask cycles.
 */
export function validateFaceDocument(doc: FaceDocument): FaceValidationIssue[] {
  const issues: FaceValidationIssue[] = [];
  const partIds = new Set<string>();

  for (const part of doc.parts) {
    if (partIds.has(part.id)) {
      issues.push({ severity: 'error', code: 'DUPLICATE_PART_ID', message: `Duplicate part id "${part.id}"`, partId: part.id });
    }
    partIds.add(part.id);
  }

  for (const [maskId, mask] of Object.entries(doc.masks)) {
    if (mask.type === 'aperture' && !partIds.has(mask.controllerPartId)) {
      issues.push({ severity: 'error', code: 'MISSING_MASK_CONTROLLER', message: `Aperture mask "${maskId}" references missing part "${mask.controllerPartId}"` });
    }
    if ((mask.type === 'window' || ((mask.type === 'ellipse' || mask.type === 'roundedRect') && mask.ownerPartId)) && mask.ownerPartId && !partIds.has(mask.ownerPartId)) {
      issues.push({ severity: 'error', code: 'MISSING_MASK_OWNER', message: `Mask "${maskId}" references missing owner part "${mask.ownerPartId}"` });
    }
  }

  // Detect simple window/mask owner cycles
  const partById = new Map(doc.parts.map((p) => [p.id, p]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const dfs = (id: string) => {
    if (visiting.has(id)) {
      issues.push({ severity: 'error', code: 'MASK_CYCLE', message: `Cyclic mask dependency involving "${id}"`, partId: id });
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    const part = partById.get(id);
    if (part) {
      for (const ref of part.masks) {
        const mask = doc.masks[ref.maskId];
        if (!mask) continue;
        const dep = mask.type === 'aperture' ? mask.controllerPartId : mask.ownerPartId;
        if (dep && dep !== id) dfs(dep);
      }
    }
    visiting.delete(id);
    visited.add(id);
  };

  for (const part of doc.parts) {
    for (const ref of part.masks) {
      if (!doc.masks[ref.maskId]) {
        issues.push({ severity: 'error', code: 'MISSING_MASK_REF', message: `Part "${part.id}" references missing mask "${ref.maskId}"`, partId: part.id });
      }
    }
    const w = part.poses.neutral.lighting.weights;
    if (w[0] + w[1] + w[2] + w[3] <= 1e-6) {
      issues.push({ severity: 'warning', code: 'ZERO_LIGHTING_WEIGHTS', message: `Part "${part.id}" has zero total lighting weights`, partId: part.id });
    }
    if (part.poses.neutral.crop.left + part.poses.neutral.crop.right >= 1.0) {
      issues.push({ severity: 'warning', code: 'INVERTED_CROP_X', message: `Part "${part.id}" neutral crop X collapses visibility`, partId: part.id });
    }
    if (part.poses.neutral.crop.top + part.poses.neutral.crop.bottom >= 1.0) {
      issues.push({ severity: 'warning', code: 'INVERTED_CROP_Y', message: `Part "${part.id}" neutral crop Y collapses visibility`, partId: part.id });
    }
    dfs(part.id);
  }

  return issues;
}
