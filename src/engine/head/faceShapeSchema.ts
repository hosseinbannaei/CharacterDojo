import { z } from 'zod';

/**
 * Versioned semantic face-proportion and sparse base-cage vertex delta schema.
 *
 * Units & reference frame:
 *   - Semantic parameters are normalized in [-1, 1] around 0 = neutral rest.
 *     When omitted or all zero, existing legacy head shapes remain 100% unchanged.
 *   - Sparse vertex deltas are stored in head-local meters (Y-up, +Z forward,
 *     viewer-right / anatomical-left = +X, viewer-left / anatomical-right = -X).
 *   - Vertex IDs always reference the un-subdivided base authoring cage (0..317).
 *     Subdivision vertices and duplicated facet vertices are never saved.
 */

export const FACE_SHAPE_VERSION = 1 as const;
export const MAX_VERTEX_DELTA_METERS = 0.04;
export const MAX_VERTEX_EDITS = 1300;
export const LEGACY_BASE_VERTEX_COUNT = 318;

export const FACE_ARCHETYPE_IDS = [
  'fem_porcelain',
  'fem_anime_sharp',
  'fem_semireal',
  'masc_bishounen',
  'masc_chiseled',
] as const;
export type FaceArchetypeId = (typeof FACE_ARCHETYPE_IDS)[number];

const weight01 = z.number().finite().min(0).max(1).default(0);

export const FaceArchetypeWeightsSchema = z.object({
  fem_porcelain: weight01,
  fem_anime_sharp: weight01,
  fem_semireal: weight01,
  masc_bishounen: weight01,
  masc_chiseled: weight01,
}).default({});
export type FaceArchetypeWeights = z.infer<typeof FaceArchetypeWeightsSchema>;

const unitParam = z.number().finite().min(-1).max(1).default(0);

export const FaceProfileCurvesSchema = z.object({
  craniumFullness: unitParam,
  foreheadCurve: unitParam,
  nasionDepth: unitParam,
  noseProfile: unitParam,
  lipPout: unitParam,
  chinDip: unitParam,
  jawSweep: unitParam,
  neckWidth: unitParam,
}).default({});
export type FaceProfileCurves = z.infer<typeof FaceProfileCurvesSchema>;
export type FaceProfileCurveKey = keyof FaceProfileCurves;

export const FaceBalanceParamsSchema = z.object({
  faceWidth: unitParam,
  faceLength: unitParam,
  faceDepth: unitParam,
  foreheadHeight: unitParam,
  foreheadAngle: unitParam,
  templeWidth: unitParam,
  midfaceHeight: unitParam,
  midfaceProjection: unitParam,
  lowerFaceHeight: unitParam,
}).default({});
export type FaceBalanceParams = z.infer<typeof FaceBalanceParamsSchema>;

export const FaceEyesParamsSchema = z.object({
  spacing: unitParam,
  height: unitParam,
  depth: unitParam,
  socketDepth: unitParam,
  width: unitParam,
  apertureHeight: unitParam,
  tilt: unitParam,
  innerCornerY: unitParam,
  outerCornerY: unitParam,
  upperLidFullness: unitParam,
  lowerLidFullness: unitParam,
  browRidgeHeight: unitParam,
}).default({});
export type FaceEyesParams = z.infer<typeof FaceEyesParamsSchema>;

export const FaceNoseParamsSchema = z.object({
  bridgeWidth: unitParam,
  bridgeLength: unitParam,
  bridgeHeight: unitParam,
  bridgeDepth: unitParam,
  bridgeProfile: unitParam,
  tipWidth: unitParam,
  tipHeight: unitParam,
  tipProjection: unitParam,
  tipRotation: unitParam,
  wingWidth: unitParam,
  wingFlare: unitParam,
  nostrilHeight: unitParam,
  baseHeight: unitParam,
  columellaDepth: unitParam,
}).default({});
export type FaceNoseParams = z.infer<typeof FaceNoseParamsSchema>;

export const FaceMouthParamsSchema = z.object({
  width: unitParam,
  positionY: unitParam,
  positionZ: unitParam,
  cornerTilt: unitParam,
  philtrumLength: unitParam,
  upperThickness: unitParam,
  upperProjection: unitParam,
  lowerThickness: unitParam,
  lowerProjection: unitParam,
  bowDepth: unitParam,
  seamCurve: unitParam,
  chinGap: unitParam,
}).default({});
export type FaceMouthParams = z.infer<typeof FaceMouthParamsSchema>;

export const FaceStructureParamsSchema = z.object({
  cheekboneHeight: unitParam,
  cheekboneWidth: unitParam,
  cheekboneProjection: unitParam,
  cheekVolume: unitParam,
  jawWidth: unitParam,
  jawAngle: unitParam,
  jawDepth: unitParam,
  chinWidth: unitParam,
  chinHeight: unitParam,
  chinProjection: unitParam,
  chinRoundness: unitParam,
}).default({});
export type FaceStructureParams = z.infer<typeof FaceStructureParamsSchema>;

export const FaceEarsParamsSchema = z.object({
  positionY: unitParam,
  width: unitParam,
  height: unitParam,
  outwardAngle: unitParam,
  lobeShape: unitParam,
}).default({});
export type FaceEarsParams = z.infer<typeof FaceEarsParamsSchema>;

export const FaceShapeParamsSchema = z.object({
  balance: FaceBalanceParamsSchema,
  eyes: FaceEyesParamsSchema,
  nose: FaceNoseParamsSchema,
  mouth: FaceMouthParamsSchema,
  structure: FaceStructureParamsSchema,
  ears: FaceEarsParamsSchema,
}).default({});
export type FaceShapeParams = z.infer<typeof FaceShapeParamsSchema>;

export type FaceShapeGroupKey = keyof FaceShapeParams;

export const FaceVertexDeltaSchema = z.object({
  vertexId: z.number().int().min(0).max(MAX_VERTEX_EDITS - 1),
  dx: z.number().finite().min(-MAX_VERTEX_DELTA_METERS).max(MAX_VERTEX_DELTA_METERS),
  dy: z.number().finite().min(-MAX_VERTEX_DELTA_METERS).max(MAX_VERTEX_DELTA_METERS),
  dz: z.number().finite().min(-MAX_VERTEX_DELTA_METERS).max(MAX_VERTEX_DELTA_METERS),
});
export type FaceVertexDelta = z.infer<typeof FaceVertexDeltaSchema>;

export const TopologyVertexEditsSchema = z.object({
  version: z.literal(FACE_SHAPE_VERSION).default(FACE_SHAPE_VERSION),
  mode: z.enum(['generic', 'planar', 'stylized']),
  topologySignature: z.string().min(1),
  units: z.literal('meters').default('meters'),
  space: z.literal('head_local').default('head_local'),
  deltas: z.array(FaceVertexDeltaSchema).max(MAX_VERTEX_EDITS).default([]),
}).superRefine((val, ctx) => {
  const maxVerts = val.mode === 'stylized' ? MAX_VERTEX_EDITS : LEGACY_BASE_VERTEX_COUNT;
  const seen = new Set<number>();
  for (let i = 0; i < val.deltas.length; i++) {
    const id = val.deltas[i].vertexId;
    if (id >= maxVerts) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Vertex ID ${id} exceeds max (${maxVerts - 1}) for ${val.mode} mode`,
        path: ['deltas', i, 'vertexId'],
      });
    }
    if (seen.has(id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Duplicate vertexId ${id} in vertexEdits.${val.mode}`,
        path: ['deltas', i, 'vertexId'],
      });
    }
    seen.add(id);
  }
});
export type TopologyVertexEdits = z.infer<typeof TopologyVertexEditsSchema>;

export const FaceShapeConfigSchema = z.object({
  version: z.literal(FACE_SHAPE_VERSION).default(FACE_SHAPE_VERSION),
  templateId: z.string().min(1).optional(),
  symmetry: z.boolean().default(true),
  archetypeWeights: FaceArchetypeWeightsSchema.optional(),
  profileCurves: FaceProfileCurvesSchema.optional(),
  params: FaceShapeParamsSchema,
  vertexEdits: z.object({
    generic: TopologyVertexEditsSchema.optional(),
    planar: TopologyVertexEditsSchema.optional(),
    stylized: TopologyVertexEditsSchema.optional(),
  }).optional(),
}).strict();
export type FaceShapeConfig = z.infer<typeof FaceShapeConfigSchema>;

export function createNeutralFaceShapeParams(): FaceShapeParams {
  return FaceShapeParamsSchema.parse({});
}

export function createDefaultFaceShapeConfig(templateId?: string): FaceShapeConfig {
  return FaceShapeConfigSchema.parse({
    version: FACE_SHAPE_VERSION,
    ...(templateId ? { templateId } : {}),
    symmetry: true,
    params: {},
  });
}

export function isFaceArchetypeWeightsZero(weights: FaceArchetypeWeights | undefined): boolean {
  if (!weights) return true;
  for (const v of Object.values(weights)) {
    if (Math.abs(v) > 1e-6) return false;
  }
  return true;
}

export function isFaceProfileCurvesZero(curves: FaceProfileCurves | undefined): boolean {
  if (!curves) return true;
  for (const v of Object.values(curves)) {
    if (Math.abs(v) > 1e-6) return false;
  }
  return true;
}

export function isFaceShapeParamsZero(params: FaceShapeParams | undefined): boolean {
  if (!params) return true;
  for (const group of Object.values(params)) {
    for (const v of Object.values(group)) {
      if (Math.abs(v) > 1e-6) return false;
    }
  }
  return true;
}

export function isFaceShapeConfigEmpty(config: FaceShapeConfig | undefined): boolean {
  if (!config) return true;
  if (!isFaceArchetypeWeightsZero(config.archetypeWeights)) return false;
  if (!isFaceProfileCurvesZero(config.profileCurves)) return false;
  if (!isFaceShapeParamsZero(config.params)) return false;
  if (config.vertexEdits?.generic?.deltas.length) return false;
  if (config.vertexEdits?.planar?.deltas.length) return false;
  if (config.vertexEdits?.stylized?.deltas.length) return false;
  return true;
}

export const FACE_ARCHETYPE_META: ReadonlyArray<{
  id: FaceArchetypeId;
  label: string;
  gender: 'feminine' | 'masculine';
  subtitle: string;
}> = [
  { id: 'fem_porcelain', label: 'Porcelain', gender: 'feminine', subtitle: 'Rounded cranium, upturned nose, full M-lips, soft heart jaw' },
  { id: 'fem_anime_sharp', label: 'Anime Sharp', gender: 'feminine', subtitle: 'Compact lower face, crisp V-taper chin, sleek cheek planes' },
  { id: 'fem_semireal', label: 'Semi-Real', gender: 'feminine', subtitle: 'Balanced oval face, sculpted cheekbones, poised jawline' },
  { id: 'masc_bishounen', label: 'Bishounen', gender: 'masculine', subtitle: 'Slender masculine, straight bridge, lean cheeks, angular chin' },
  { id: 'masc_chiseled', label: 'Chiseled', gender: 'masculine', subtitle: 'Strong brow overhang, broad square jaw, projecting chin' },
];

export const FACE_PROFILE_CURVE_META: ReadonlyArray<{
  key: FaceProfileCurveKey;
  label: string;
  minLabel: string;
  maxLabel: string;
}> = [
  { key: 'craniumFullness', label: 'Cranium Fullness', minLabel: 'Narrow', maxLabel: 'Full' },
  { key: 'foreheadCurve', label: 'Forehead Curve', minLabel: 'Sloped', maxLabel: 'Convex' },
  { key: 'nasionDepth', label: 'Nasion Dip', minLabel: 'Smooth', maxLabel: 'Deep' },
  { key: 'noseProfile', label: 'Nose Profile', minLabel: 'Upturned', maxLabel: 'Aquiline' },
  { key: 'lipPout', label: 'Lip Pout', minLabel: 'Flat', maxLabel: 'Full' },
  { key: 'chinDip', label: 'Chin Dip', minLabel: 'Soft', maxLabel: 'Sculpted' },
  { key: 'jawSweep', label: 'Jaw Sweep', minLabel: 'V-Line', maxLabel: 'Square' },
  { key: 'neckWidth', label: 'Neck Width', minLabel: 'Slender', maxLabel: 'Broad' },
];

export interface FaceControlMeta {
  group: FaceShapeGroupKey;
  key: string;
  label: string;
  minLabel: string;
  maxLabel: string;
  step?: number;
}

export const FACE_SHAPE_GROUP_META: ReadonlyArray<{
  key: FaceShapeGroupKey;
  label: string;
  description: string;
  cameraHint: 'front' | 'profile' | 'three_quarter';
  controls: ReadonlyArray<FaceControlMeta>;
}> = [
  {
    key: 'balance',
    label: 'Head Balance',
    description: 'Broad cranial & facial third proportions (neck seat stays locked).',
    cameraHint: 'front',
    controls: [
      { group: 'balance', key: 'faceWidth', label: 'Face Width', minLabel: 'Narrow', maxLabel: 'Wide' },
      { group: 'balance', key: 'faceLength', label: 'Face Length', minLabel: 'Short', maxLabel: 'Long' },
      { group: 'balance', key: 'faceDepth', label: 'Face Depth', minLabel: 'Shallow', maxLabel: 'Deep' },
      { group: 'balance', key: 'foreheadHeight', label: 'Forehead Height', minLabel: 'Low', maxLabel: 'Tall' },
      { group: 'balance', key: 'foreheadAngle', label: 'Forehead Angle', minLabel: 'Flat', maxLabel: 'Sloped' },
      { group: 'balance', key: 'templeWidth', label: 'Temple Width', minLabel: 'Narrow', maxLabel: 'Wide' },
      { group: 'balance', key: 'midfaceHeight', label: 'Midface Height', minLabel: 'Compact', maxLabel: 'Long' },
      { group: 'balance', key: 'midfaceProjection', label: 'Midface Depth', minLabel: 'Recessed', maxLabel: 'Forward' },
      { group: 'balance', key: 'lowerFaceHeight', label: 'Lower Face', minLabel: 'Short', maxLabel: 'Long' },
    ],
  },
  {
    key: 'eyes',
    label: 'Orbits & Eyes',
    description: '3D eye socket, lid opening, spacing and brow ridge.',
    cameraHint: 'front',
    controls: [
      { group: 'eyes', key: 'spacing', label: 'Eye Spacing', minLabel: 'Close', maxLabel: 'Wide' },
      { group: 'eyes', key: 'height', label: 'Vertical Pos', minLabel: 'Lower', maxLabel: 'Higher' },
      { group: 'eyes', key: 'depth', label: 'Eye Depth', minLabel: 'Deep', maxLabel: 'Forward' },
      { group: 'eyes', key: 'socketDepth', label: 'Socket Depth', minLabel: 'Soft', maxLabel: 'Hollow' },
      { group: 'eyes', key: 'width', label: 'Eye Width', minLabel: 'Narrow', maxLabel: 'Wide' },
      { group: 'eyes', key: 'apertureHeight', label: 'Eye Height', minLabel: 'Slit', maxLabel: 'Open' },
      { group: 'eyes', key: 'tilt', label: 'Eye Tilt', minLabel: 'Downturn', maxLabel: 'Upturn' },
      { group: 'eyes', key: 'innerCornerY', label: 'Inner Corner', minLabel: 'Down', maxLabel: 'Up' },
      { group: 'eyes', key: 'outerCornerY', label: 'Outer Corner', minLabel: 'Down', maxLabel: 'Up' },
      { group: 'eyes', key: 'upperLidFullness', label: 'Upper Lid', minLabel: 'Tight', maxLabel: 'Full' },
      { group: 'eyes', key: 'lowerLidFullness', label: 'Lower Lid', minLabel: 'Flat', maxLabel: 'Full' },
      { group: 'eyes', key: 'browRidgeHeight', label: 'Brow Ridge', minLabel: 'Low', maxLabel: 'High' },
    ],
  },
  {
    key: 'nose',
    label: 'Nose',
    description: 'Independent bridge, tip, nasal wing, nostril and columella shaping.',
    cameraHint: 'profile',
    controls: [
      { group: 'nose', key: 'bridgeWidth', label: 'Bridge Width', minLabel: 'Thin', maxLabel: 'Broad' },
      { group: 'nose', key: 'bridgeLength', label: 'Bridge Length', minLabel: 'Short', maxLabel: 'Long' },
      { group: 'nose', key: 'bridgeHeight', label: 'Bridge Height', minLabel: 'Low', maxLabel: 'High' },
      { group: 'nose', key: 'bridgeDepth', label: 'Bridge Depth', minLabel: 'Flat', maxLabel: 'Tall' },
      { group: 'nose', key: 'bridgeProfile', label: 'Bridge Curve', minLabel: 'Concave', maxLabel: 'Convex' },
      { group: 'nose', key: 'tipWidth', label: 'Tip Width', minLabel: 'Pinch', maxLabel: 'Round' },
      { group: 'nose', key: 'tipHeight', label: 'Tip Height', minLabel: 'Low', maxLabel: 'High' },
      { group: 'nose', key: 'tipProjection', label: 'Tip Projection', minLabel: 'Short', maxLabel: 'Long' },
      { group: 'nose', key: 'tipRotation', label: 'Tip Tilt', minLabel: 'Down', maxLabel: 'Up' },
      { group: 'nose', key: 'wingWidth', label: 'Wing Width', minLabel: 'Narrow', maxLabel: 'Wide' },
      { group: 'nose', key: 'wingFlare', label: 'Wing Flare', minLabel: 'Tucked', maxLabel: 'Flared' },
      { group: 'nose', key: 'nostrilHeight', label: 'Nostril Height', minLabel: 'Low', maxLabel: 'High' },
      { group: 'nose', key: 'baseHeight', label: 'Base Height', minLabel: 'Low', maxLabel: 'High' },
      { group: 'nose', key: 'columellaDepth', label: 'Columella', minLabel: 'Tucked', maxLabel: 'Forward' },
    ],
  },
  {
    key: 'mouth',
    label: 'Mouth & Lips',
    description: 'Placement, philtrum, independent upper/lower thickness & projection.',
    cameraHint: 'front',
    controls: [
      { group: 'mouth', key: 'width', label: 'Mouth Width', minLabel: 'Compact', maxLabel: 'Wide' },
      { group: 'mouth', key: 'positionY', label: 'Vertical Pos', minLabel: 'Low', maxLabel: 'High' },
      { group: 'mouth', key: 'positionZ', label: 'Depth Pos', minLabel: 'Back', maxLabel: 'Forward' },
      { group: 'mouth', key: 'cornerTilt', label: 'Corner Tilt', minLabel: 'Down', maxLabel: 'Up' },
      { group: 'mouth', key: 'philtrumLength', label: 'Philtrum', minLabel: 'Short', maxLabel: 'Long' },
      { group: 'mouth', key: 'upperThickness', label: 'Upper Thick', minLabel: 'Thin', maxLabel: 'Full' },
      { group: 'mouth', key: 'upperProjection', label: 'Upper Depth', minLabel: 'Flat', maxLabel: 'Out' },
      { group: 'mouth', key: 'lowerThickness', label: 'Lower Thick', minLabel: 'Thin', maxLabel: 'Full' },
      { group: 'mouth', key: 'lowerProjection', label: 'Lower Depth', minLabel: 'Flat', maxLabel: 'Out' },
      { group: 'mouth', key: 'bowDepth', label: 'Bow Depth', minLabel: 'Soft', maxLabel: 'Sharp' },
      { group: 'mouth', key: 'seamCurve', label: 'Seam Curve', minLabel: 'Arc Down', maxLabel: 'Arc Up' },
      { group: 'mouth', key: 'chinGap', label: 'Chin Gap', minLabel: 'Tight', maxLabel: 'Tall' },
    ],
  },
  {
    key: 'structure',
    label: 'Cheek, Jaw & Chin',
    description: 'Zygomatic volume, mandibular taper and chin silhouette.',
    cameraHint: 'three_quarter',
    controls: [
      { group: 'structure', key: 'cheekboneHeight', label: 'Cheek Height', minLabel: 'Low', maxLabel: 'High' },
      { group: 'structure', key: 'cheekboneWidth', label: 'Cheek Width', minLabel: 'Narrow', maxLabel: 'Wide' },
      { group: 'structure', key: 'cheekboneProjection', label: 'Cheek Depth', minLabel: 'Flat', maxLabel: 'Prominent' },
      { group: 'structure', key: 'cheekVolume', label: 'Cheek Volume', minLabel: 'Lean', maxLabel: 'Full' },
      { group: 'structure', key: 'jawWidth', label: 'Jaw Width', minLabel: 'Narrow', maxLabel: 'Wide' },
      { group: 'structure', key: 'jawAngle', label: 'Jaw Angle', minLabel: 'Soft', maxLabel: 'Sharp' },
      { group: 'structure', key: 'jawDepth', label: 'Jaw Depth', minLabel: 'Short', maxLabel: 'Deep' },
      { group: 'structure', key: 'chinWidth', label: 'Chin Width', minLabel: 'Pointed', maxLabel: 'Broad' },
      { group: 'structure', key: 'chinHeight', label: 'Chin Height', minLabel: 'Short', maxLabel: 'Long' },
      { group: 'structure', key: 'chinProjection', label: 'Chin Depth', minLabel: 'Tucked', maxLabel: 'Forward' },
      { group: 'structure', key: 'chinRoundness', label: 'Chin Shape', minLabel: 'Flat', maxLabel: 'Rounded' },
    ],
  },
  {
    key: 'ears',
    label: 'Ears',
    description: 'Outer ear height, sizing, flare angle and lobe contour.',
    cameraHint: 'three_quarter',
    controls: [
      { group: 'ears', key: 'positionY', label: 'Ear Height', minLabel: 'Low', maxLabel: 'High' },
      { group: 'ears', key: 'width', label: 'Ear Width', minLabel: 'Narrow', maxLabel: 'Wide' },
      { group: 'ears', key: 'height', label: 'Ear Length', minLabel: 'Short', maxLabel: 'Tall' },
      { group: 'ears', key: 'outwardAngle', label: 'Outward Flare', minLabel: 'Tucked', maxLabel: 'Out' },
      { group: 'ears', key: 'lobeShape', label: 'Lobe Shape', minLabel: 'Tapered', maxLabel: 'Full' },
    ],
  },
];
