import { createElegantHumanBodyRecipe, createElegantHumanPreset } from '../body/starters';
import { bodyGuideRecipeSchema, type BodyGuideRecipe } from '../body/recipe';
import {
  cloneProceduralFaceConfig,
  PROCEDURAL_FACE_PRESETS,
  type ProceduralFaceConfig,
} from '../face/proceduralFaceSchema';
import { createMidnightDuchessHairRecipe } from '../hair/recipe';
import { neutralHumanHeadRecipe } from '../head/headRecipe';
import {
  CharacterProjectV1Schema,
  type CharacterProjectV1,
  type WardrobeLayer,
} from '../schema/characterSchema';
import {
  createDefaultFittedTopLayer,
  createDefaultStructuredSkirtLayer,
} from './wardrobe';

export interface CreateMidnightDuchessOptions {
  id?: string;
  name?: string;
  look?: 'noir_ps1' | 'painterly_anime';
}

function getGothicCrimsonFaceConfig(): ProceduralFaceConfig {
  const preset = PROCEDURAL_FACE_PRESETS.find((p) => p.id === 'gothic_crimson');
  if (!preset) {
    throw new Error('Missing gothic_crimson procedural face preset.');
  }
  return cloneProceduralFaceConfig(preset.config);
}

/**
 * Reuse the Elegant Human body recipe directly (preserving all proportions, joints,
 * and untouched hand/foot geometry) and layer only a restrained gothic choker and
 * crimson corset waist ribbon on neck/waist.
 */
export function createMidnightDuchessBodyRecipe(): BodyGuideRecipe {
  const base = createElegantHumanBodyRecipe();
  base.id = 'midnight_duchess_v1';

  base.regions.neck!.overlays = [
    ...base.regions.neck!.overlays,
    {
      id: 'duchess_choker_band',
      type: 'cuff',
      visible: true,
      tStart: 0.40,
      tEnd: 0.56,
      clearance: 0.004,
      thickness: 0.005,
      motif: 'solid',
      valueA: '#13141d',
      valueB: '#222434',
      motifScale: 4,
      seed: 41,
      addonShape: 'collar',
      angleDeg: 0,
      curl: 0,
      taper: 0.15,
    },
    {
      id: 'duchess_choker_crimson',
      type: 'cuff',
      visible: true,
      tStart: 0.46,
      tEnd: 0.50,
      clearance: 0.006,
      thickness: 0.004,
      motif: 'solid',
      valueA: '#9a1730',
      valueB: '#c22543',
      motifScale: 4,
      seed: 42,
      addonShape: 'collar',
      angleDeg: 0,
      curl: 0,
      taper: 0.15,
    },
  ];

  base.regions.waist!.overlays = [
    ...base.regions.waist!.overlays,
    {
      id: 'duchess_waist_ribbon',
      type: 'cuff',
      visible: true,
      tStart: 0.08,
      tEnd: 0.22,
      clearance: 0.017,
      thickness: 0.006,
      motif: 'solid',
      valueA: '#8b142a',
      valueB: '#b4203b',
      motifScale: 6,
      seed: 43,
      addonShape: 'collar',
      angleDeg: 0,
      curl: 0,
      taper: 0.12,
    },
  ];

  return bodyGuideRecipeSchema.parse(base);
}

/**
 * Tailored gothic wardrobe reusing the existing fitted_top and structured_skirt systems:
 * obsidian fitted corset top with 3/4 sleeves and open collar, plus a pleated midnight
 * skirt with restrained deep oxblood undertones and generous motion clearance.
 */
export function createMidnightDuchessWardrobe(): WardrobeLayer[] {
  const top = createDefaultFittedTopLayer('duchess_fitted_top');
  top.name = 'Midnight Corset Top';
  top.fit = {
    ...top.fit,
    clearance: 0.009,
    thickness: 0.008,
    length: 0.86,
    flare: 0.08,
    hipEase: 0.012,
    waistOffset: 0.0,
    sleeveLength: 0.50,
    neckline: 0.22,
  };
  top.style = {
    primaryColor: '#222434',
    secondaryColor: '#342538',
    motif: 'solid',
    motifScale: 6,
  };

  const skirt = createDefaultStructuredSkirtLayer('duchess_structured_skirt');
  skirt.name = 'Duchess Pleated Skirt';
  skirt.fit = {
    ...skirt.fit,
    clearance: 0.012,
    thickness: 0.009,
    length: 0.40,
    flare: 0.30,
    hipEase: 0.028,
    waistOffset: 0.0,
    sleeveLength: 0.0,
    neckline: 0.0,
  };
  skirt.style = {
    primaryColor: '#1b1d2a',
    secondaryColor: '#5c182c',
    motif: 'stripe',
    motifScale: 12,
  };

  return [top, skirt];
}

/**
 * Midnight Duchess showcase preset:
 * Combines Elegant Human proportions, Gothic Crimson illustrated face, porcelain skin,
 * platinum bob hair, dark fitted top, structured skirt, and restrained crimson accents.
 */
export function createMidnightDuchessProject(
  options: CreateMidnightDuchessOptions = {},
): CharacterProjectV1 {
  const elegant = createElegantHumanPreset();
  const guideRecipe = createMidnightDuchessBodyRecipe();
  const headRecipe = neutralHumanHeadRecipe();
  const hairRecipe = createMidnightDuchessHairRecipe();
  const faceConfig = getGothicCrimsonFaceConfig();
  const wardrobe = createMidnightDuchessWardrobe();
  const look = options.look ?? 'noir_ps1';

  const material = look === 'painterly_anime'
    ? {
        preset: 'painterly_anime' as const,
        primaryColor: '#e8dcd7',
        secondaryColor: '#222434',
        accentColor: '#9e1934',
        rimColor: '#e8dff0',
        rimIntensity: 0.20,
        outlineColor: '#241820',
        outlineWidth: 0.0,
        toonBands: 3,
        flatShading: false,
        ps1Snap: 0.0,
      }
    : {
        preset: 'noir_ps1' as const,
        primaryColor: '#e8dcd7',
        secondaryColor: '#222434',
        accentColor: '#9e1934',
        rimColor: '#c9d2e8',
        rimIntensity: 0.42,
        outlineColor: '#09090d',
        outlineWidth: 0.010,
        toonBands: 3,
        flatShading: false,
        ps1Snap: 0.0,
      };

  return CharacterProjectV1Schema.parse({
    id: options.id ?? 'midnight_duchess_v1',
    name: options.name ?? 'Midnight Duchess',
    buildMode: 'procedural',
    proportions: elegant.proportions,
    parts: { weapon: 'weapon/none' },
    material,
    faceMask: {
      presetId: 'glowing_eyes',
      color: '#a6122c',
      emissiveIntensity: 0.35,
      scale: 1.0,
      offsetY: 0.01,
      tilt: 0,
    },
    proceduralBody: {
      topology: 'segmented',
      detail: 'isometric',
      profile: 'neutral',
      face: 'illustrated',
      faceConfig,
      hair: 'authored',
      hairRecipe,
      wardrobe,
      cape: false,
      armor: false,
      guideRecipe,
      headRecipe,
    },
    motion: {
      activeState: 'idle',
    },
  });
}
