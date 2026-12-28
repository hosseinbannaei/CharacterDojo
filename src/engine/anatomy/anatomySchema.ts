import { z } from 'zod';
import {
  FaceDocumentSchema,
  FaceExpressionPresetSchema,
  validateFaceDocument,
} from '../face/dynamicFaceSchema';
import { FaceShapeConfigSchema } from '../head/faceShapeSchema';

export const AnatomyMorphsSchema = z.record(z.string(), z.number().finite().min(-1.5).max(2.0)).default({});
export type AnatomyMorphs = z.infer<typeof AnatomyMorphsSchema>;

export const AnatomyElongationSchema = z.object({
  legElongation: z.number().finite().min(0.8).max(1.35).default(1.0),
  torsoElongation: z.number().finite().min(0.85).max(1.25).default(1.0),
  waistCincher: z.number().finite().min(0.65).max(1.25).default(1.0),
  hipFlare: z.number().finite().min(0.8).max(1.35).default(1.0),
  bustSculpt: z.number().finite().min(0.75).max(1.4).default(1.0),
  shoulderSculpt: z.number().finite().min(0.8).max(1.25).default(1.0),
  neckElongation: z.number().finite().min(0.8).max(1.35).default(1.0),
  neckSlim: z.number().finite().min(0.75).max(1.25).default(1.0),
  thighSculpt: z.number().finite().min(0.75).max(1.3).default(1.0),
  calfSculpt: z.number().finite().min(0.75).max(1.3).default(1.0),
  headScale: z.number().finite().min(0.75).max(1.3).default(1.0),
  heelHeight: z.number().finite().min(0.0).max(0.14).default(0.0),
}).default({});
export type AnatomyElongation = z.infer<typeof AnatomyElongationSchema>;

export const AnatomySkinSchema = z.object({
  baseColor: z.string().default('#d8b09c'),
  subsurfaceColor: z.string().default('#c96b59'),
  blushColor: z.string().default('#b85258'),
  rimColor: z.string().default('#67e8f9'),
  rimIntensity: z.number().finite().min(0).max(2.5).default(1.35),
  lipColor: z.string().default('#6d1729'),
  lipGloss: z.number().finite().min(0).max(1.5).default(0.85),
  eyelinerColor: z.string().default('#0d0812'),
  eyelinerIntensity: z.number().finite().min(0).max(1.5).default(1.0),
  eyebrowColor: z.string().default('#0c101b'),
  eyeIrisColor: z.string().default('#f59e0b'),
  eyeIrisOuterColor: z.string().default('#451a03'),
  eyeGlowIntensity: z.number().finite().min(0).max(3.0).default(1.45),
  roughness: z.number().finite().min(0.15).max(0.95).default(0.42),
  stylizedMix: z.number().finite().min(0).max(1.0).default(0.55),
  expressionSmile: z.number().finite().min(0).max(1.0).default(0.22),
  expressionSlit: z.number().finite().min(0).max(1.0).default(0.32),
  expressionBrowArch: z.number().finite().min(-1.0).max(1.0).default(0.35),
}).default({});
export type AnatomySkin = z.infer<typeof AnatomySkinSchema>;

export const ShaderPresetIdSchema = z.enum([
  'noir_porcelain',
  'ink_crosshatch',
  'anime_cel',
  'retro_ps1',
  'graphic_shadow',
  'clay_sculpt',
]);
export type ShaderPresetId = z.infer<typeof ShaderPresetIdSchema>;

export const ProceduralPatternIdSchema = z.enum([
  'none',
  'zebra_stripes',
  'halftone_dots',
  'crosshatch',
  'cyber_hex',
  'marble_veins',
  'gradient_band',
]);
export type ProceduralPatternId = z.infer<typeof ProceduralPatternIdSchema>;

export const StudioLightingIdSchema = z.enum([
  'midnight_noir',
  'sculpt_studio',
  'portrait_studio',
  'golden_editorial',
  'graphic_shadow',
  'clay_studio',
]);
export type StudioLightingId = z.infer<typeof StudioLightingIdSchema>;

export const GraphicLookIdSchema = z.enum([
  'standard',
  'crimson_ink',
  'ink_portrait',
  'eclipse',
  'cut_ink',
  'neon_rain',
  'painterly_skin',
]);
export type GraphicLookId = z.infer<typeof GraphicLookIdSchema>;

export const GraphicLookControlsSchema = z.object({
  facePlaneSimplify: z.number().finite().min(0).max(1).default(0.78),
  bandThreshold: z.number().finite().min(-0.6).max(0.8).default(0.08),
  edgeSharpness: z.number().finite().min(0.005).max(0.5).default(0.045),
  shadowTint: z.string().default('#c47c72'),
  rimAmount: z.number().finite().min(0).max(2.0).default(0.72),
  inkDensity: z.number().finite().min(0).max(1.5).default(0.65),
}).default({});
export type GraphicLookControls = z.infer<typeof GraphicLookControlsSchema>;

export const HeadLandmarkOverrideSchema = z.object({
  baseQuadId: z.number().int().min(0),
  u: z.number().finite().min(0).max(1),
  v: z.number().finite().min(0).max(1),
  normalOffset: z.number().finite().min(-0.05).max(0.05).optional(),
  locked: z.boolean().optional(),
});

export const HeadLandmarkMapSchema = z.object({
  version: z.number().int().min(1),
  mode: z.enum(['generic', 'planar', 'stylized']),
  topologySignature: z.string().min(1),
  overrides: z.record(z.string(), HeadLandmarkOverrideSchema).default({}),
});

export const PartShaderOverrideSchema = z.object({
  preset: ShaderPresetIdSchema.default('noir_porcelain'),
  pattern: ProceduralPatternIdSchema.default('none'),
  patternColor: z.string().default('#182032'),
  patternScale: z.number().finite().min(1).max(32).default(10),
  patternStrength: z.number().finite().min(0).max(1).default(0.45),
  outlineStrength: z.number().finite().min(0).max(1).default(0.28),
  ditherStrength: z.number().finite().min(0).max(1).default(0.0),
  rimColor: z.string().default('#67e8f9'),
  rimIntensity: z.number().finite().min(0).max(2.5).default(1.2),
  roughness: z.number().finite().min(0.1).max(0.95).default(0.48),
  toonBands: z.number().int().min(2).max(6).default(3),
}).default({});
export type PartShaderOverride = z.infer<typeof PartShaderOverrideSchema>;

export const AnatomyHeadParamsSchema = z.object({
  mode: z.enum(['generic', 'planar', 'stylized']).default('generic'),
  subdivLevel: z.number().int().min(-1).max(2).default(-1),
  feminine: z.number().finite().min(0).max(1).default(0.80),
  jawWidth: z.number().finite().min(0.75).max(1.25).default(0.96),
  chinWidth: z.number().finite().min(0.65).max(1.3).default(0.86),
  chinLength: z.number().finite().min(0.85).max(1.2).default(0.95),
  cheekbone: z.number().finite().min(0.75).max(1.3).default(0.99),
  noseScale: z.number().finite().min(0.7).max(1.35).default(0.86),
  browRidge: z.number().finite().min(-0.5).max(1.0).default(-0.34),
  lipFullness: z.number().finite().min(0.6).max(1.5).default(1.04),
  upperLipVolume: z.number().finite().min(-1).max(1).optional(),
  lowerLipVolume: z.number().finite().min(-1).max(1).optional(),
  craniumWidth: z.number().finite().min(0.85).max(1.2).default(1.03),
  craniumDepth: z.number().finite().min(0.85).max(1.2).default(0.99),
  vLine: z.number().finite().min(0).max(1).default(0.72),
  faceSmooth: z.number().finite().min(0).max(1).default(0.85),
  faceNormalSmooth: z.number().finite().min(0).max(1).optional(),
  cheekBlush: z.number().finite().min(0).max(1).optional(),
  comicShading: z.number().finite().min(0).max(1).optional(),
  faceStylePreset: z.string().min(1).optional(),
  landmarkMaps: z.object({
    generic: HeadLandmarkMapSchema.optional(),
    planar: HeadLandmarkMapSchema.optional(),
    stylized: HeadLandmarkMapSchema.optional(),
  }).optional(),
  faceShape: FaceShapeConfigSchema.optional(),
}).default({});
export type AnatomyHeadParams = z.infer<typeof AnatomyHeadParamsSchema>;

export const AnatomyDynamicFaceConfigSchema = z.object({
  enabled: z.boolean().default(true),
  presetId: z.string().min(1).default('vesper_comic'),
  defaultExpression: FaceExpressionPresetSchema.default('neutral'),
  document: FaceDocumentSchema.optional(),
}).superRefine((val, ctx) => {
  if (!val.document) return;
  const issues = validateFaceDocument(val.document);
  for (const issue of issues) {
    if (issue.severity === 'error') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `[dynamicFace:${issue.code}] ${issue.message}`,
      });
    }
  }
});
export type AnatomyDynamicFaceConfig = z.infer<typeof AnatomyDynamicFaceConfigSchema>;

export const AnatomyHairSchema = z.object({
  enabled: z.boolean().default(true),
  style: z.enum(['vesper_bob', 'none']).default('vesper_bob'),
  source: z.enum(['hairmesh', 'hairmesh_side', 'hairmesh_twins', 'hairmesh_violet', 'shibu_cc0', 'procedural', 'off']).default('shibu_cc0'),
  baseColor: z.string().default('#070b14'),
  highlightColor: z.string().default('#3b6a96'),
  secondaryHighlightColor: z.string().default('#7dd3fc'),
  length: z.number().finite().min(0.55).max(1.5).default(1.02),
  volume: z.number().finite().min(0.6).max(1.8).default(1.32),
  curlStrength: z.number().finite().min(0.0).max(1.8).default(1.05),
  asymmetry: z.number().finite().min(-1.0).max(1.0).default(0.48),
  bangsSweep: z.number().finite().min(-1.0).max(1.0).default(0.52),
  flyaways: z.number().finite().min(0.0).max(1.5).default(0.0),
  gloss: z.number().finite().min(0.0).max(1.5).default(1.1),
  waveBands: z.number().finite().min(0.0).max(1.0).default(0.9),
  physicsStrength: z.number().finite().min(0.0).max(1.5).default(0.75),
}).default({});
export type AnatomyHair = z.infer<typeof AnatomyHairSchema>;

export const AnatomyOutfitSchema = z.object({
  enabled: z.boolean().default(true),
  style: z.enum(['vesper_lacquer', 'violet_harlequin', 'none']).default('vesper_lacquer'),
  baseColor: z.string().default('#24040c'),
  ridgeColor: z.string().default('#8c1028'),
  rimGlintColor: z.string().default('#ff2e58'),
  roughness: z.number().finite().min(0.04).max(0.7).default(0.11),
  clearcoat: z.number().finite().min(0.0).max(1.0).default(1.0),
  ridgeHeight: z.number().finite().min(0.2).max(2.0).default(1.0),
  cutoutScale: z.number().finite().min(0.0).max(1.5).default(1.0),
  gloveLength: z.number().finite().min(0.0).max(1.0).default(0.84),
  necklineDrop: z.number().finite().min(0.0).max(1.5).default(1.0),
  bootLength: z.number().finite().min(0.0).max(1.2).default(0.95),
  heelHeight: z.number().finite().min(0.0).max(0.14).default(0.095),
  showBloodVfx: z.boolean().default(true),
}).default({});
export type AnatomyOutfit = z.infer<typeof AnatomyOutfitSchema>;

// Optional so older recipes retain the Blender head and their saved landmark maps.
export const portraitPresets = {
  classical: { label: 'Classical', anime: 0, toon: 0 },
  porcelain: { label: 'Porcelain', anime: 0.35, toon: 0 },
  doll: { label: 'Doll', anime: 0, toon: 0.25 },
  blend: { label: 'Blend', anime: 0.20, toon: 0.15 },
} as const;

export const PORTRAIT_MASK_DEFAULTS = {
  tightness: 50,
  clearanceMm: 1.0,
} as const;

export const AnatomyConfigSchema = z.object({
  portrait: z.object({
    anime: z.number().min(0).max(0.45),
    toon: z.number().min(0).max(0.35),
    mask: z.boolean().default(false),
    maskTightness: z.number().finite().min(0).max(100).default(PORTRAIT_MASK_DEFAULTS.tightness),
    maskClearanceMm: z.number().finite().min(0).max(5).default(PORTRAIT_MASK_DEFAULTS.clearanceMm),
  }).optional(),
  enabled: z.boolean().default(true),
  basePack: z.literal('mpfb2_cc0_v1').default('mpfb2_cc0_v1'),
  subdivisionLevel: z.union([z.literal(0), z.literal(1)]).default(0),
  /**
   * Continuous detail level / LOD slider (0.0 = Retro Ultra-Low ~2.8k tris,
   * 0.25 = Low-Poly ~5.2k, 0.50 = Stylized Mid ~9.0k, 0.75 = MPFB2 Base ~26.7k,
   * 1.00 = Smooth CC1 ~107k). Always derived from the same base topology!
   */
  detailLevel: z.number().finite().min(0.0).max(1.0).default(0.50),
  /** Planar faceting blend for stylized low-poly character looks (0 = smooth, 1 = crisp facets). */
  lowPolyFaceting: z.number().finite().min(0.0).max(1.0).default(0.22),
  /** Face rendering mode: smooth porcelain doll head with 2D illustrated face, or 3D sculpted features. */
  faceStyle: z.enum(['doll_2d', 'sculpted_3d']).default('doll_2d'),
  /** Smoothing strength applied to the MPFB2 facial features in doll_2d mode (0..1). */
  dollSmoothness: z.number().finite().min(0.0).max(1.0).default(0.95),
  /** Darker Astral Chain-inspired noir shading intensity (0 = studio soft, 1 = deep noir). */
  noirMood: z.number().finite().min(0.0).max(1.0).default(0.88),
  pose: z.enum(['rest', 'contrapposto', 'vesper_cast']).default('vesper_cast'),
  lightingMood: z.enum(['studio', 'vesper_noir']).default('vesper_noir'),
  studioLighting: StudioLightingIdSchema.default('sculpt_studio'),
  graphicLook: GraphicLookIdSchema.optional(),
  lookControls: GraphicLookControlsSchema.optional(),
  head: AnatomyHeadParamsSchema.optional(),
  dynamicFace: AnatomyDynamicFaceConfigSchema.optional(),
  partShaders: z.object({
    body: PartShaderOverrideSchema.optional(),
    head: PartShaderOverrideSchema.optional(),
    hair: PartShaderOverrideSchema.optional(),
  }).default({}),
  morphs: AnatomyMorphsSchema,
  elongation: AnatomyElongationSchema,
  skin: AnatomySkinSchema,
  hair: AnatomyHairSchema,
  outfit: AnatomyOutfitSchema,
}).strict();

export type AnatomyConfig = z.infer<typeof AnatomyConfigSchema>;
