import { Color } from 'three';
import { z } from 'zod';
import { createDollBodyRecipe, type CreateDollBodyRecipeOptions } from '../body/doll';
import { dollArmSideSchema, type DollArmSideConfig } from '../body/recipe';
import { createDollHairRecipe } from '../hair/recipe';
import { createDollHeadRecipe } from '../head/headRecipe';
import {
  CharacterProjectV1Schema,
  ProceduralMotionSchema,
  ProportionsSchema,
  type CharacterProjectV1,
  type ProportionsConfig,
} from '../schema/characterSchema';

type MotionConfig = z.infer<typeof ProceduralMotionSchema>;

export const DOLL_VARIANT_PRESETS = ['scout', 'heavy', 'specter'] as const;
export type DollVariantPreset = (typeof DOLL_VARIANT_PRESETS)[number];

export const DollVariantPresetSchema = z.enum(DOLL_VARIANT_PRESETS);

export const DollHairOverridesSchema = z
  .object({
    hairLength: z.number().min(0.4).max(1.6).optional(),
    hairSpread: z.number().min(0.65).max(1.4).optional(),
    hairFlow: z.number().min(0).max(1).optional(),
    hairSheen: z.number().min(0).max(1).optional(),
    fringeColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  })
  .strict();

export const DollVariantOverridesSchema = z
  .object({
    proportions: ProportionsSchema.partial().optional(),
    leftArm: dollArmSideSchema.partial().optional(),
    rightArm: dollArmSideSchema.partial().optional(),
    hair: DollHairOverridesSchema.optional(),
    motion: ProceduralMotionSchema.partial().optional(),
  })
  .strict();

export type DollVariantOverrides = z.infer<typeof DollVariantOverridesSchema>;

export interface CreateDollProjectOptions {
  id?: string;
  name?: string;
  seed?: number;
  dollArms?: CreateDollBodyRecipeOptions['dollArms'];
  proportions?: Partial<ProportionsConfig>;
  hair?: z.infer<typeof DollHairOverridesSchema>;
  motion?: Partial<MotionConfig>;
}

const VARIANT_DEFAULTS: Record<
  DollVariantPreset,
  {
    proportions: Partial<ProportionsConfig>;
    dollArms: { L: DollArmSideConfig; R: DollArmSideConfig };
    hair: z.infer<typeof DollHairOverridesSchema>;
    motion: Partial<MotionConfig>;
  }
> = {
  scout: {
    proportions: {
      height: 0.96,
      bulk: 0.88,
      shoulderWidth: 0.92,
      legLength: 1.06,
      armThickness: 0.88,
    },
    dollArms: {
      L: { kind: 'round', gap: 0.055, angleDeg: -6 },
      R: { kind: 'empty', gap: 0.055, angleDeg: 6 },
    },
    hair: {
      hairLength: 0.72,
      hairSpread: 0.78,
      hairFlow: 0.65,
      hairSheen: 0.7,
      fringeColor: '#b8294e',
    },
    motion: {
      activeState: 'ranged',
    },
  },
  heavy: {
    proportions: {
      height: 1.04,
      bulk: 1.18,
      torsoBulk: 1.16,
      shoulderWidth: 1.16,
      armThickness: 1.14,
      legThickness: 1.12,
    },
    dollArms: {
      L: { kind: 'angular', gap: 0.075, angleDeg: -10 },
      R: { kind: 'angular', gap: 0.075, angleDeg: 10 },
    },
    hair: {
      hairLength: 0.48,
      hairSpread: 0.68,
      hairFlow: 0.3,
      hairSheen: 0.45,
      fringeColor: '#9e1f3e',
    },
    motion: {
      activeState: 'cast',
    },
  },
  specter: {
    proportions: {
      height: 1.02,
      bulk: 0.84,
      hipWidth: 0.8,
      shoulderWidth: 0.96,
      armLength: 1.08,
    },
    dollArms: {
      L: { kind: 'empty', gap: 0.08, angleDeg: 0 },
      R: { kind: 'angular', gap: 0.09, angleDeg: 12 },
    },
    hair: {
      hairLength: 0.95,
      hairSpread: 0.95,
      hairFlow: 0.85,
      hairSheen: 0.85,
      fringeColor: '#d9486d',
    },
    motion: {
      activeState: 'melee',
    },
  },
};

/**
 * Build a full Doll CharacterProjectV1 with dark dress, grey face, ruby hair highlight,
 * segmented body, optional dollArms, visible shoulder rims, blank face, booted dress, and authored hair.
 */
export function createDollProject(options: CreateDollProjectOptions = {}): CharacterProjectV1 {
  const seed = options.seed ?? 204;
  const guideRecipe = createDollBodyRecipe({ dollArms: options.dollArms });
  guideRecipe.seed = seed;

  const headRecipe = createDollHeadRecipe();
  const hairRecipe = createDollHairRecipe();
  const hair = options.hair;
  hairRecipe.seed = seed;
  const hairLength = hair?.hairLength ?? 0.78;
  const hairSpread = hair?.hairSpread ?? 0.88;
  const tailFlow = hair?.hairFlow ?? 0.65;
  for (const guide of hairRecipe.guides) {
    if (guide.group === 2) {
      guide.points = guide.points.map(([x, y, z]) => [
        x * hairSpread,
        y * hairLength / 0.78,
        z * (0.5 + tailFlow * 0.77),
      ]);
      guide.width *= hairSpread / 0.88;
    }
    if (guide.id.includes('fringe') && hair?.fringeColor) {
      guide.color = '#' + new Color(hair.fringeColor).multiplyScalar(0.21).getHexString();
    }
  }
  if (hair?.fringeColor) hairRecipe.rimColor = hair.fringeColor;
  if (hair?.hairSheen !== undefined) hairRecipe.rimStrength = hair.hairSheen * 1.65;

  const raw: CharacterProjectV1 = CharacterProjectV1Schema.parse({
    id: options.id ?? 'doll_default',
    name: options.name ?? 'Doll',
    buildMode: 'procedural',
    proportions: { headScale: 1.12, ...options.proportions },
    parts: { weapon: 'weapon/none' },
    material: {
      primaryColor: '#8c929e', // grey face / doll body
      secondaryColor: '#161822', // dark dress
      accentColor: '#b8294e', // ruby hair highlight
      rimColor: '#c3b8b9',
      rimIntensity: 0.36,
      outlineColor: '#0b0c10',
      outlineWidth: 0.004,
    },
    proceduralBody: {
      topology: 'segmented',
      profile: 'specter',
      detail: 'isometric',
      hair: 'authored',
      hairLength,
      hairSpread,
      hairFlow: tailFlow,
      hairSheen: options.hair?.hairSheen ?? 0.7,
      fringeColor: options.hair?.fringeColor ?? '#b8294e',
      face: 'blank',
      cape: false,
      armor: false,
      guideRecipe,
      headRecipe,
      hairRecipe,
    },
    motion: {
      activeState: 'idle',
      ...(options.motion ?? {}),
    },
  });

  return raw;
}

/**
 * Build one of the three distinct Doll variants (`scout`, `heavy`, `specter`)
 * with deterministic seed and optional typed overrides.
 */
export function createDollVariantProject(
  preset: DollVariantPreset,
  options: {
    id?: string;
    name?: string;
    seed?: number;
    overrides?: DollVariantOverrides;
  } = {},
): CharacterProjectV1 {
  const validPreset = DollVariantPresetSchema.parse(preset);
  const base = VARIANT_DEFAULTS[validPreset];
  const parsedOverrides = DollVariantOverridesSchema.parse(options.overrides ?? {});

  return createDollProject({
    id: options.id ?? `doll_${validPreset}`,
    name: options.name ?? `Doll (${validPreset})`,
    seed: options.seed ?? (validPreset === 'scout' ? 301 : validPreset === 'heavy' ? 302 : 303),
    proportions: { ...base.proportions, ...parsedOverrides.proportions },
    dollArms: {
      L: { ...base.dollArms.L, ...parsedOverrides.leftArm },
      R: { ...base.dollArms.R, ...parsedOverrides.rightArm },
    },
    hair: { ...base.hair, ...parsedOverrides.hair },
    motion: { ...base.motion, ...parsedOverrides.motion },
  });
}

/**
 * Floating Doll preset: shorter stature on the Doll family, both legs intact,
 * configurable arm gaps, and a non-destructive root elevation offset (separate from stature).
 */
export function createFloatingDollProject(options: CreateDollProjectOptions & { rootElevation?: number } = {}): CharacterProjectV1 {
  const base = createDollProject({
    id: options.id ?? 'floating_doll_v1',
    name: options.name ?? 'Floating Doll',
    seed: options.seed ?? 208,
    proportions: { height: 0.84, headScale: 1.15, ...options.proportions },
    dollArms: options.dollArms ?? {
      L: { kind: 'round', gap: 0.08, angleDeg: -8 },
      R: { kind: 'round', gap: 0.08, angleDeg: 8 },
    },
    hair: options.hair,
    motion: options.motion ?? { activeState: 'idle' },
  });
  return CharacterProjectV1Schema.parse({
    ...base,
    proceduralBody: {
      ...base.proceduralBody,
      rootElevation: options.rootElevation ?? 0.24,
    },
  });
}
