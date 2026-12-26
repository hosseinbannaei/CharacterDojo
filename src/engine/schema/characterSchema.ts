import { z } from 'zod';
import { bodyGuideRecipeSchema, bodyMotifKindSchema } from '../body/recipe';
import { AnatomyConfigSchema } from '../anatomy/anatomySchema';
import { ProceduralFaceConfigSchema } from '../face/proceduralFaceSchema';
import { hairRecipeSchema } from '../hair/recipe';
import { headRecipeSchema } from '../head/headRecipe';

export const CANONICAL_BONES = [
  'root',
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'shoulder.L',
  'upperArm.L',
  'lowerArm.L',
  'hand.L',
  'shoulder.R',
  'upperArm.R',
  'lowerArm.R',
  'hand.R',
  'upperLeg.L',
  'lowerLeg.L',
  'foot.L',
  'upperLeg.R',
  'lowerLeg.R',
  'foot.R',
] as const;

export type CanonicalBoneName = (typeof CANONICAL_BONES)[number];

export const PART_SLOTS = [
  'head',
  'neck',
  'torso',
  'pelvis',
  'upperArm',
  'lowerArm',
  'hand',
  'upperLeg',
  'lowerLeg',
  'foot',
  'hair',
  'accessory',
  'weapon',
] as const;

export type PartSlot = (typeof PART_SLOTS)[number];

export const ProportionsSchema = z.object({
  height: z.number().min(0.75).max(1.4).default(1.0),
  bulk: z.number().min(0.65).max(1.6).default(1.0),
  shoulderWidth: z.number().min(0.75).max(1.5).default(1.0),
  headScale: z.number().min(0.7).max(1.5).default(1.0),
  weaponScale: z.number().min(0.6).max(1.8).default(1.0),
  torsoLength: z.number().min(0.7).max(1.45).default(1.0),
  armLength: z.number().min(0.7).max(1.5).default(1.0),
  legLength: z.number().min(0.7).max(1.5).default(1.0),
  hipWidth: z.number().min(0.75).max(1.5).default(1.0),
  torsoBulk: z.number().min(0.65).max(1.7).default(1.0),
  armThickness: z.number().min(0.55).max(1.8).default(1.0),
  legThickness: z.number().min(0.55).max(1.8).default(1.0),
  handScale: z.number().min(0.7).max(1.6).default(1.0),
  footScale: z.number().min(0.7).max(1.6).default(1.0),
});
export type ProportionsConfig = z.infer<typeof ProportionsSchema>;

export const FaceMaskSchema = z.object({
  presetId: z.string().default('glowing_eyes'),
  customSvg: z.string().default(''),
  color: z.string().default('#e2f1ff'),
  emissiveIntensity: z.number().min(0).max(3).default(1.4),
  scale: z.number().min(0.4).max(1.8).default(1.0),
  offsetY: z.number().min(-0.3).max(0.3).default(0.02),
  tilt: z.number().min(-25).max(25).default(0),
});
export type FaceMaskConfig = z.infer<typeof FaceMaskSchema>;

export const MaterialStyleSchema = z.object({
  preset: z.enum(['noir_ps1', 'painterly_anime', 'dota_grim', 'arcane_rim', 'cel_sharp', 'bronze_knight']).default('noir_ps1'),
  primaryColor: z.string().default('#2b303b'),
  secondaryColor: z.string().default('#495264'),
  accentColor: z.string().default('#38bdf8'),
  rimColor: z.string().default('#93c5fd'),
  rimIntensity: z.number().min(0).max(2).default(0.75),
  outlineColor: z.string().default('#09090b'),
  outlineWidth: z.number().min(0).max(0.05).default(0.014),
  toonBands: z.number().int().min(2).max(5).default(3),
  flatShading: z.boolean().default(true),
  ps1Snap: z.number().min(0).max(1).default(0.15),
  referenceLighting: z.boolean().optional(),
});
export type MaterialStyleConfig = z.infer<typeof MaterialStyleSchema>;

export const MotionStateSchema = z.enum(['idle', 'walk', 'run', 'melee', 'cast', 'ranged', 'twitch']);
export type MotionState = z.infer<typeof MotionStateSchema>;

export const ProceduralMotionSchema = z.object({
  activeState: MotionStateSchema.default('idle'),
  quantizeHz: z.number().min(0).max(60).default(24),
  idle: z.object({
    breathing: z.number().min(0).max(2).default(1.0),
    sway: z.number().min(0).max(2).default(0.8),
    stanceWidth: z.number().min(0.6).max(1.5).default(1.0),
    armRelax: z.number().min(0).max(1.5).default(0.8),
  }).default({}),
  walk: z.object({
    speed: z.number().min(0.4).max(2.0).default(1.0),
    stride: z.number().min(0.4).max(1.8).default(1.0),
    bounce: z.number().min(0).max(2.0).default(1.0),
    armSwing: z.number().min(0).max(2.0).default(1.0),
    lean: z.number().min(-0.4).max(0.5).default(0.08),
  }).default({}),
  run: z.object({
    speed: z.number().min(0.5).max(2.2).default(1.15),
    stride: z.number().min(0.5).max(1.8).default(1.2),
    forwardLean: z.number().min(0).max(0.6).default(0.24),
    armPump: z.number().min(0).max(2.0).default(1.2),
    armsBack: z.boolean().default(false),
  }).default({}),
  attack: z.object({
    speed: z.number().min(0.4).max(2.2).default(1.1),
    windup: z.number().min(0.1).max(0.6).default(0.28),
    power: z.number().min(0.4).max(1.8).default(1.1),
    torsoTwist: z.number().min(0).max(1.8).default(1.0),
  }).default({}),
});
export type ProceduralMotionConfig = z.infer<typeof ProceduralMotionSchema>;

export const AbilitySchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(['active', 'passive', 'toggle']),
  motionTrigger: MotionStateSchema.default('cast'),
  cooldown: z.number().min(0).default(6),
  manaCost: z.number().min(0).default(50),
  range: z.number().min(0).default(6),
});

export const BehaviorConfigSchema = z.object({
  archetype: z.enum(['assassin', 'juggernaut', 'mage', 'ranger', 'support']).default('assassin'),
  cameraProfile: z.enum(['isometric_moba', 'third_person_tab']).default('isometric_moba'),
  moveSpeed: z.number().min(1).max(15).default(5.2),
  turnRate: z.number().min(1).max(20).default(10.0),
  attackRange: z.number().min(0.5).max(20).default(2.0),
  attackRate: z.number().min(0.2).max(5).default(1.2),
  hitboxRadius: z.number().min(0.2).max(3).default(0.55),
  castPoint: z.number().min(0.05).max(1.5).default(0.25),
  abilities: z.array(AbilitySchema).default([
    { id: 'q_strike', name: 'Shadow Strike', type: 'active', motionTrigger: 'melee', cooldown: 5, manaCost: 40, range: 2.5 },
    { id: 'w_blink', name: 'Phase Step', type: 'active', motionTrigger: 'cast', cooldown: 10, manaCost: 60, range: 7.0 },
  ]),
  customTags: z.array(z.string()).default(['melee', 'agile', 'noir']),
});
export type BehaviorConfig = z.infer<typeof BehaviorConfigSchema>;

export const BuildModeSchema = z.enum(['modular', 'silhouette', 'procedural']);
export const ProceduralCorrectionSchema = z.object({
  version: z.literal(1),
  baseId: z.string().regex(/^[0-9a-f]{8}$/),
  offsets: z.array(z.number().finite().min(-2).max(2)).max(240_000),
});
export type ProceduralCorrection = z.infer<typeof ProceduralCorrectionSchema>;

export const RuffleCostumeSchema = z.object({
  ruff: z.number().finite().min(0).max(1.5).default(1),
  skirt: z.number().finite().min(0).max(1.5).default(1),
  diamonds: z.number().int().min(2).max(12).default(5),
  contrastGlove: z.boolean().default(true),
});

export const WardrobeLayerKindSchema = z.enum(['fitted_top', 'structured_skirt', 'ring_garment']);
export type WardrobeLayerKind = z.infer<typeof WardrobeLayerKindSchema>;

export const GARMENT_RING_SPEC_VERSION = 1 as const;

export const GarmentRingPointSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_.-]{1,48}$/),
  x: z.number().finite().min(-4).max(4),
  y: z.number().finite().min(-4).max(4),
  crease: z.boolean().default(false),
}).strict();
export type GarmentRingPoint = z.infer<typeof GarmentRingPointSchema>;

export const GarmentRingWeightSchema = z.object({
  bone: z.enum(CANONICAL_BONES),
  weight: z.number().finite().min(0).max(1),
}).strict();
export type GarmentRingWeight = z.infer<typeof GarmentRingWeightSchema>;

export const GarmentRingSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_.-]{1,48}$/),
  anchor: z.string().regex(/^[a-zA-Z0-9_.-]{1,32}$/),
  distance: z.number().finite().min(-0.5).max(1.5),
  offsetU: z.number().finite().min(-1).max(1).default(0),
  offsetV: z.number().finite().min(-1).max(1).default(0),
  rotation: z.tuple([
    z.number().finite().min(-180).max(180),
    z.number().finite().min(-180).max(180),
    z.number().finite().min(-180).max(180),
  ]).default([0, 0, 0]),
  scaleU: z.number().finite().min(0.1).max(6).default(1),
  scaleV: z.number().finite().min(0.1).max(6).default(1),
  seamOrigin: z.number().int().min(0).max(255).default(0),
  uCoord: z.number().finite().min(0).max(1).optional(),
  weights: z.array(GarmentRingWeightSchema).min(1).max(4).optional(),
  points: z.array(GarmentRingPointSchema).min(3).max(64),
}).strict();
export type GarmentRing = z.infer<typeof GarmentRingSchema>;

export const GarmentRingSpecSchema = z.object({
  version: z.literal(GARMENT_RING_SPEC_VERSION),
  creaseAngleDeg: z.number().finite().min(0).max(180).default(36),
  closeStart: z.boolean().default(false),
  closeEnd: z.boolean().default(false),
  rings: z.array(GarmentRingSchema).min(2).max(64),
}).strict();
export type GarmentRingSpec = z.infer<typeof GarmentRingSpecSchema>;

export const WardrobeLayerFitSchema = z.object({
  clearance: z.number().finite().min(0.002).max(0.06).default(0.008),
  thickness: z.number().finite().min(0.002).max(0.05).default(0.008),
  length: z.number().finite().min(0.15).max(1.0).default(0.85),
  flare: z.number().finite().min(0.05).max(0.6).default(0.28),
  hipEase: z.number().finite().min(0.0).max(0.15).default(0.025),
  waistOffset: z.number().finite().min(-0.12).max(0.12).default(0.0),
  sleeveLength: z.number().finite().min(0.0).max(1.0).default(0.72),
  neckline: z.number().finite().min(0.0).max(0.35).default(0.12),
}).strict();

export const WardrobeLayerStyleSchema = z.object({
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#f2ede4'),
  secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#d8cbb8'),
  motif: bodyMotifKindSchema.default('solid'),
  motifScale: z.number().finite().min(1).max(16).default(6),
}).strict();

export const WardrobeLayerSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_.-]{1,48}$/),
  name: z.string().min(1).max(48),
  kind: WardrobeLayerKindSchema,
  anchors: z.array(z.string()).min(1).max(10),
  visible: z.boolean().default(true),
  fit: WardrobeLayerFitSchema.default({}),
  style: WardrobeLayerStyleSchema.default({}),
  rings: GarmentRingSpecSchema.optional(),
}).strict();

export type WardrobeLayer = z.infer<typeof WardrobeLayerSchema>;

export const ProceduralBodySchema = z.object({
  version: z.literal(1).default(1),
  topology: z.enum(['segmented', 'continuous']).default('segmented'),
  detail: z.enum(['isometric', 'smooth', 'closeup']).default('isometric'),
  profile: z.enum(['neutral', 'vanguard', 'specter', 'hourglass']).default('specter'),
  face: z.enum(['eyes', 'visor', 'grin', 'illustrated', 'blank']).default('eyes'),
  faceConfig: ProceduralFaceConfigSchema.optional(),
  hair: z.enum(['none', 'crest', 'swept', 'twin-tails', 'authored']).default('none'),
  hairRecipe: hairRecipeSchema.optional(),
  hairLength: z.number().finite().min(0.4).max(1.6).default(1),
  hairSpread: z.number().finite().min(.65).max(1.4).default(1),
  hairFlow: z.number().finite().min(0).max(1).default(.65),
  hairSheen: z.number().finite().min(0).max(1).default(.6),
  fringeColor: z.string().regex(/^#[\da-f]{6}$/i).default('#e1dbea'),
  costume: RuffleCostumeSchema.optional(),
  wardrobe: z.array(WardrobeLayerSchema).max(10).optional(),
  cape: z.boolean().default(false),
  armor: z.boolean().default(false),
  rootElevation: z.number().finite().min(0).max(1.2).optional(),
  correction: ProceduralCorrectionSchema.optional(),
  guideRecipe: bodyGuideRecipeSchema.optional(),
  headRecipe: headRecipeSchema.optional(),
});
export type ProceduralBody = z.infer<typeof ProceduralBodySchema>;

export const CharacterProjectV1Schema = z.object({
  version: z.literal(1).default(1),
  id: z.string().default('char_001'),
  name: z.string().default('Shadow Warden'),
  skeleton: z.literal('canonical_19_v1').default('canonical_19_v1'),
  buildMode: BuildModeSchema.default('modular'),
  proceduralBody: ProceduralBodySchema.default({}),
  parts: z.record(z.string(), z.string().nullable()).default({}),
  proportions: ProportionsSchema.default({}),
  faceMask: FaceMaskSchema.default({}),
  material: MaterialStyleSchema.default({}),
  motion: ProceduralMotionSchema.default({}),
  behavior: BehaviorConfigSchema.default({}),
  anatomy: AnatomyConfigSchema.optional(),
});
export type CharacterProjectV1 = z.infer<typeof CharacterProjectV1Schema>;
