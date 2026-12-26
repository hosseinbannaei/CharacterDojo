import { z } from 'zod';

export const HEAD_LAB_RECIPE_STORAGE_KEY = 'character-dojo.head-lab.recipe.v1';

const SAFE_ID = /^[a-zA-Z0-9_.-]{1,48}$/;
const finite = (min: number, max: number) => z.number().finite().min(min).max(max);

export const HEAD_CONTROL_IDS = [
  'crown',
  'forehead',
  'innerForehead',
  'outerForehead',
  'brow',
  'noseBridge',
  'noseTip',
  'lips',
  'chin',
  'eyeSocket',
  'cheekbone',
  'innerCheek',
  'outerCheek',
  'innerLowerFace',
  'outerLowerFace',
  'temple',
  'jawCorner',
  'occiput',
  'nape',
] as const;

export type HeadControlId = (typeof HEAD_CONTROL_IDS)[number];

export const headControlOffsetSchema = z.tuple([
  finite(-0.35, 0.35),
  finite(-0.35, 0.35),
  finite(-0.35, 0.35),
]);

export const headRecipeSchema = z.object({
  version: z.literal(1),
  id: z.string().regex(SAFE_ID),
  style: z.enum(['anime', 'comic', 'stylized_human', 'doll']).default('anime'),
  // Cranium & Occiput
  craniumWidth: finite(0.55, 1.05).default(0.73),
  craniumDepth: finite(0.60, 1.15).default(0.84),
  occiputBulge: finite(0.65, 1.25).default(0.96),
  foreheadSlope: finite(-0.18, 0.18).default(-0.04),
  browProjection: finite(0.55, 1.05).default(0.76),
  // Face planes, eye socket, cheekbones & nose
  facePlaneWidth: finite(0.35, 0.85).default(0.53),
  eyeSocketDepth: finite(0.0, 0.16).default(0.065),
  cheekboneWidth: finite(0.45, 0.90).default(0.62),
  cheekDepth: finite(0.40, 0.90).default(0.62),
  noseBridge: finite(0.0, 0.22).default(0.055),
  noseTipForward: finite(0.02, 0.28).default(0.125),
  noseTipY: finite(-0.55, -0.15).default(-0.32),
  // Lower face, lips, jaw & chin
  lipProjection: finite(-0.04, 0.14).default(0.055),
  jawWidth: finite(0.25, 0.72).default(0.40),
  jawCornerY: finite(-0.75, -0.32).default(-0.56),
  jawAngleZ: finite(-0.15, 0.35).default(0.06),
  chinWidth: finite(0.06, 0.32).default(0.115),
  chinForward: finite(0.42, 0.85).default(0.63),
  chinPoint: finite(-0.08, 0.12).default(0.02),
  // Fine symmetric point offsets (applied mirrored across X=0)
  controlOffsets: z.record(z.enum(HEAD_CONTROL_IDS), headControlOffsetSchema).default({}),
  // Optional independent left-side (-X) point offsets when symmetry is disabled
  controlOffsetsLeft: z.record(z.enum(HEAD_CONTROL_IDS), headControlOffsetSchema).optional(),
  // Ears & shading
  showEars: z.boolean().default(true),
  earScale: finite(0.4, 1.6).default(0.92),
  creaseAngleDeg: finite(0, 180).default(44),
  // Opt-in structural topology mode (omitted on legacy stock recipes)
  topology: z.enum(['stock', 'showcase_adult']).optional(),
}).strict();

export type HeadRecipe = z.infer<typeof headRecipeSchema>;

/** Sleek anime heroine head tuned to the turnaround front + side reference sheet. */
export function animeHeroineHeadRecipe(): HeadRecipe {
  return headRecipeSchema.parse({
    version: 1,
    id: 'anime_heroine_v1',
    style: 'anime',
    craniumWidth: 0.72,
    craniumDepth: 0.84,
    occiputBulge: 0.96,
    foreheadSlope: -0.05,
    browProjection: 0.75,
    facePlaneWidth: 0.52,
    eyeSocketDepth: 0.068,
    cheekboneWidth: 0.61,
    cheekDepth: 0.61,
    noseBridge: 0.048,
    noseTipForward: 0.12,
    noseTipY: -0.33,
    lipProjection: 0.05,
    jawWidth: 0.39,
    jawCornerY: -0.57,
    jawAngleZ: 0.06,
    chinWidth: 0.11,
    chinForward: 0.62,
    chinPoint: 0.025,
    controlOffsets: {},
    showEars: true,
    earScale: 0.88,
    creaseAngleDeg: 45,
  });
}

/** Stronger planar comic / Western stylized head with wider jaw and pronounced brow/nose. */
export function comicStylizedHeadRecipe(): HeadRecipe {
  return headRecipeSchema.parse({
    version: 1,
    id: 'comic_stylized_v1',
    style: 'comic',
    craniumWidth: 0.74,
    craniumDepth: 0.86,
    occiputBulge: 0.94,
    foreheadSlope: -0.02,
    browProjection: 0.82,
    facePlaneWidth: 0.58,
    eyeSocketDepth: 0.085,
    cheekboneWidth: 0.68,
    cheekDepth: 0.64,
    noseBridge: 0.088,
    noseTipForward: 0.165,
    noseTipY: -0.34,
    lipProjection: 0.068,
    jawWidth: 0.52,
    jawCornerY: -0.56,
    jawAngleZ: 0.04,
    chinWidth: 0.20,
    chinForward: 0.65,
    chinPoint: 0.0,
    controlOffsets: {},
    showEars: true,
    earScale: 1.02,
    creaseAngleDeg: 36,
  });
}

/** Regular / Elegant Human low-poly head with sculpted adult profile and balanced front silhouette. */
export function neutralHumanHeadRecipe(): HeadRecipe {
  return headRecipeSchema.parse({
    version: 1,
    id: 'human_lowpoly_v1',
    style: 'stylized_human',
    craniumWidth: 0.78,
    craniumDepth: 0.90,
    occiputBulge: 0.92,
    foreheadSlope: -0.025,
    browProjection: 0.80,
    facePlaneWidth: 0.56,
    eyeSocketDepth: 0.068,
    cheekboneWidth: 0.68,
    cheekDepth: 0.67,
    noseBridge: 0.022,
    noseTipForward: 0.098,
    noseTipY: -0.32,
    lipProjection: 0.048,
    jawWidth: 0.53,
    jawCornerY: -0.61,
    jawAngleZ: 0.04,
    chinWidth: 0.175,
    chinForward: 0.735,
    chinPoint: 0.0,
    controlOffsets: {},
    showEars: false,
    earScale: 0.92,
    creaseAngleDeg: 78,
  });
}

/** Blank tapered stylized Doll head with smooth face planes and V-tapered jaw/chin. */
export function createDollHeadRecipe(): HeadRecipe {
  return headRecipeSchema.parse({
    version: 1,
    id: 'doll_head_v1',
    style: 'doll',
    craniumWidth: 0.75,
    craniumDepth: 0.84,
    occiputBulge: 0.96,
    foreheadSlope: -0.02,
    browProjection: 0.74,
    facePlaneWidth: 0.50,
    eyeSocketDepth: 0.018,
    cheekboneWidth: 0.59,
    cheekDepth: 0.62,
    noseBridge: 0.015,
    noseTipForward: 0.035,
    noseTipY: -0.32,
    lipProjection: 0.012,
    jawWidth: 0.32,
    jawCornerY: -0.58,
    jawAngleZ: 0.08,
    chinWidth: 0.085,
    chinForward: 0.64,
    chinPoint: 0.035,
    controlOffsets: {},
    showEars: false,
    earScale: 0.75,
    creaseAngleDeg: 105,
  });
}

/** Opt-in showcase mature adult female head recipe with refined cranial, nasal, lip, and chin topology. */
export function createShowcaseAdultHeadRecipe(): HeadRecipe {
  return headRecipeSchema.parse({
    version: 1,
    id: 'showcase_adult_v1',
    style: 'stylized_human',
    topology: 'showcase_adult',
    craniumWidth: 0.77,
    craniumDepth: 0.90,
    occiputBulge: 0.95,
    foreheadSlope: -0.022,
    browProjection: 0.80,
    facePlaneWidth: 0.55,
    eyeSocketDepth: 0.072,
    cheekboneWidth: 0.67,
    cheekDepth: 0.66,
    noseBridge: 0.032,
    noseTipForward: 0.125,
    noseTipY: -0.32,
    lipProjection: 0.058,
    jawWidth: 0.49,
    jawCornerY: -0.62,
    jawAngleZ: 0.04,
    chinWidth: 0.19,
    chinForward: 0.725,
    chinPoint: -0.005,
    controlOffsets: {},
    showEars: false,
    earScale: 0.90,
    creaseAngleDeg: 82,
  });
}

export function parseHeadRecipe(json: string): HeadRecipe {
  if (json.length > 100_000) throw new Error('Head recipe exceeds size limit.');
  return headRecipeSchema.parse(JSON.parse(json));
}

export function serializeHeadRecipe(recipe: HeadRecipe): string {
  return JSON.stringify(headRecipeSchema.parse(recipe), null, 2);
}
