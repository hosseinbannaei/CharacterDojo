import { createElegantHumanBodyRecipe, createElegantHumanPreset } from '../body/starters';
import { bodyGuideRecipeSchema, type BodyGuideRecipe } from '../body/recipe';
import {
  cloneProceduralFaceConfig,
  PROCEDURAL_FACE_PRESETS,
  type ProceduralFaceConfig,
} from '../face/proceduralFaceSchema';
import {
  createDuchessTargetHairRecipe,
  createGunwomanHairRecipe,
} from '../hair/recipe';
import { createVesperHair } from '../hair/vesperHair';
import { neutralHumanHeadRecipe, type HeadRecipe } from '../head/headRecipe';
import {
  CharacterProjectV1Schema,
  type CharacterProjectV1,
  type WardrobeLayer,
} from '../schema/characterSchema';
import { createVesperWardrobe } from './vesperWardrobe';
import { createDefaultFittedTopLayer, createDefaultStructuredSkirtLayer } from './wardrobe';
import {
  createCustomSkirtRingSpec,
  createFittedBandRingSpec,
  createPuffySleeveRingSpec,
} from './wardrobeRings';

export interface CreateLowPolyPresetOptions {
  id?: string;
  name?: string;
  headRecipe?: HeadRecipe;
}

function getCrimsonFaceConfig(): ProceduralFaceConfig {
  const preset = PROCEDURAL_FACE_PRESETS.find((p) => p.id === 'gothic_crimson');
  if (!preset) {
    throw new Error('Missing gothic_crimson procedural face preset.');
  }
  return cloneProceduralFaceConfig(preset.config);
}

function getDuchessFaceConfig(): ProceduralFaceConfig {
  const cfg = getCrimsonFaceConfig();
  cfg.presetId = 'duchess_lowpoly_crimson';
  cfg.eyebrows.left.thickness = 0.72;
  cfg.eyebrows.right.thickness = 0.72;
  cfg.nose.width = 0.88;
  cfg.nose.thickness = 0.85;
  for (const eye of cfg.eyes) {
    eye.opening = Math.max(0.006, eye.opening * 0.82);
    eye.upperLashThickness = 0.82;
    eye.lowerLashThickness = 0.72;
    eye.irisColor = '#8d192b';
    eye.irisLowerColor = '#b8253a';
    eye.useSymbolColor = false;
  }
  cfg.lips.upperColor = '#661827';
  cfg.lips.lowerColor = '#822335';
  cfg.lips.lineColor = '#2b0b12';
  cfg.lips.cupidBow = 1.25;
  return cfg;
}

function getGunwomanFaceConfig(): ProceduralFaceConfig {
  const cfg = getCrimsonFaceConfig();
  cfg.presetId = 'gunwoman_lowpoly_crimson';
  cfg.eyebrows.left.thickness = 0.76;
  cfg.eyebrows.right.thickness = 0.76;
  cfg.nose.width = 0.92;
  cfg.nose.thickness = 0.82;
  for (const eye of cfg.eyes) {
    eye.opening = Math.min(0.022, eye.opening * 1.12);
    eye.upperLashThickness = 0.78;
    eye.lowerLashThickness = 0.68;
    eye.irisColor = '#9b1e30';
    eye.irisLowerColor = '#c92c42';
    eye.useSymbolColor = false;
  }
  cfg.lips.upperColor = '#8d3a44';
  cfg.lips.lowerColor = '#a84e58';
  cfg.lips.lineColor = '#4a1c22';
  cfg.lips.cupidBow = 0.85;
  return cfg;
}

/**
 * Low-poly target Midnight Duchess body recipe:
 * long black gloves from midway upper arm, dark gray tights, and tall below-knee
 * angular black boots. Collar is authored solely via the ring garment to avoid z-fighting.
 * Keeps hand/foot geometry untouched and never mutates legacy Midnight Duchess.
 */
export function createLowPolyMidnightDuchessBodyRecipe(): BodyGuideRecipe {
  const base = createElegantHumanBodyRecipe();
  base.id = 'low_poly_midnight_duchess_v1';

  for (const side of ['L', 'R'] as const) {
    base.regions[`upperArm.${side}`]!.overlays = [
      ...base.regions[`upperArm.${side}`]!.overlays,
      {
        id: `lp_duchess_glove_upper_${side}`,
        type: 'cuff',
        visible: true,
        tStart: 0.45,
        tEnd: 1.0,
        clearance: 0.003,
        thickness: 0.004,
        motif: 'solid',
        valueA: '#12141c',
        valueB: '#202430',
        motifScale: 4,
        seed: 111,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.05,
      },
    ];
    base.regions[`lowerArm.${side}`]!.overlays = [
      ...base.regions[`lowerArm.${side}`]!.overlays,
      {
        id: `lp_duchess_glove_lower_${side}`,
        type: 'cuff',
        visible: true,
        tStart: 0.0,
        tEnd: 1.0,
        clearance: 0.003,
        thickness: 0.004,
        motif: 'solid',
        valueA: '#12141c',
        valueB: '#202430',
        motifScale: 4,
        seed: 112,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.05,
      },
    ];
    base.regions[`upperLeg.${side}`]!.overlays = [
      ...base.regions[`upperLeg.${side}`]!.overlays,
      {
        id: `lp_duchess_tights_upper_${side}`,
        type: 'cuff',
        visible: true,
        tStart: 0.0,
        tEnd: 1.0,
        clearance: 0.002,
        thickness: 0.003,
        motif: 'solid',
        valueA: '#353844',
        valueB: '#444856',
        motifScale: 4,
        seed: 121,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.05,
      },
    ];
    base.regions[`lowerLeg.${side}`]!.overlays = [
      ...base.regions[`lowerLeg.${side}`]!.overlays,
      {
        id: `lp_duchess_tights_lower_${side}`,
        type: 'cuff',
        visible: true,
        tStart: 0.0,
        tEnd: 0.12,
        clearance: 0.002,
        thickness: 0.003,
        motif: 'solid',
        valueA: '#353844',
        valueB: '#444856',
        motifScale: 4,
        seed: 122,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.05,
      },
      {
        id: `lp_duchess_boot_${side}`,
        type: 'cuff',
        visible: true,
        tStart: 0.08,
        tEnd: 1.0,
        clearance: 0.005,
        thickness: 0.007,
        motif: 'solid',
        valueA: '#121319',
        valueB: '#222430',
        motifScale: 4,
        seed: 123,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.08,
      },
    ];
    base.regions[`hand.${side}`]!.overlays = [
      ...base.regions[`hand.${side}`]!.overlays,
      {
        id: `lp_duchess_glove_hand_${side}`,
        type: 'shell',
        visible: true,
        tStart: 0.0,
        tEnd: 1.0,
        clearance: 0.001,
        thickness: 0.0025,
        motif: 'solid',
        valueA: '#12141c',
        valueB: '#202430',
        motifScale: 4,
        seed: 131,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.05,
      },
    ];
    base.regions[`foot.${side}`]!.overlays = [
      ...base.regions[`foot.${side}`]!.overlays,
      {
        id: `lp_duchess_boot_foot_${side}`,
        type: 'shell',
        visible: true,
        tStart: 0.0,
        tEnd: 1.0,
        clearance: 0.0015,
        thickness: 0.0035,
        motif: 'solid',
        valueA: '#121319',
        valueB: '#222430',
        motifScale: 4,
        seed: 132,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.05,
      },
    ];
  }

  return bodyGuideRecipeSchema.parse(base);
}

/**
 * Low-poly target Midnight Duchess wardrobe built with garment ring helpers.
 * Placeholder `stripe` motif on the pleated skirt marks where the thin crimson
 * horizontal hem stripe belongs in the following shader pass.
 */
export function createLowPolyMidnightDuchessWardrobe(): WardrobeLayer[] {
  const bodice = createDefaultFittedTopLayer('lp_duchess_bodice');
  bodice.name = 'Duchess Sleeveless Bodice';
  bodice.fit = {
    ...bodice.fit,
    clearance: 0.007,
    thickness: 0.007,
    length: 0.84,
    flare: 0.05,
    hipEase: 0.008,
    waistOffset: 0.0,
    sleeveLength: 0.0,
    neckline: 0.28,
  };
  bodice.style = {
    primaryColor: '#121b2e',
    secondaryColor: '#1d2a44',
    motif: 'solid',
    motifScale: 4,
  };

  const collar: WardrobeLayer = {
    id: 'lp_duchess_collar_ring',
    name: 'Duchess High Collar',
    kind: 'ring_garment',
    anchors: ['neck'],
    visible: true,
    fit: {
      clearance: 0.005,
      thickness: 0.005,
      length: 0.44,
      flare: 0.05,
      hipEase: 0,
      waistOffset: 0,
      sleeveLength: 0,
      neckline: 0,
    },
    style: {
      primaryColor: '#1e2330',
      secondaryColor: '#2d3447',
      motif: 'solid',
      motifScale: 4,
    },
    rings: createFittedBandRingSpec('neck', {
      startT: 0.14,
      endT: 0.58,
      radialScale: 1.05,
      sides: 10,
      idPrefix: 'duchess_collar',
    }),
  };
  if (collar.rings) {
    // Simple tapered high collar silhouette with a small front rim dip
    for (const ring of collar.rings.rings) {
      ring.points = ring.points.map((p) => (p.y > 0.72 ? { ...p, y: p.y * 0.92 } : p));
    }
  }

  const skirt = createDefaultStructuredSkirtLayer('lp_duchess_pleated_skirt');
  skirt.name = 'Duchess Wide Pleated Skirt';
  skirt.fit = {
    ...skirt.fit,
    clearance: 0.011,
    thickness: 0.008,
    length: 0.42,
    flare: 0.48,
    hipEase: 0.024,
    waistOffset: 0.0,
    sleeveLength: 0.0,
    neckline: 0.0,
  };
  skirt.style = {
    primaryColor: '#151926',
    secondaryColor: '#a81d34',
    motif: 'hem_stripe',
    motifScale: 10,
  };
  skirt.rings = createCustomSkirtRingSpec({
    sides: 12,
    waistScale: 1.02,
    midScale: 1.72,
    hemScale: 2.38,
  });
  skirt.rings.rings[0].distance = 0.45;
  skirt.rings.rings[0].offsetV = 0.0;
  skirt.rings.rings[1].distance = 0.18;
  skirt.rings.rings[2].distance = -0.5;
  // Subtle alternating radial pleats/creases on mid and hem rings
  skirt.rings.rings[1].points = skirt.rings.rings[1].points.map((p, i) => {
    const k = i % 2 === 0 ? 1.05 : 0.95;
    return { ...p, x: p.x * k, y: p.y * k, crease: true };
  });
  skirt.rings.rings[2].points = skirt.rings.rings[2].points.map((p, i) => {
    const k = i % 2 === 0 ? 1.08 : 0.92;
    return { ...p, x: p.x * k, y: p.y * k, crease: true };
  });

  return [bodice, collar, skirt];
}

export function createLowPolyMidnightDuchessProject(
  options: CreateLowPolyPresetOptions = {},
): CharacterProjectV1 {
  const elegant = createElegantHumanPreset();
  const guideRecipe = createLowPolyMidnightDuchessBodyRecipe();
  const headRecipe = options.headRecipe ?? neutralHumanHeadRecipe();
  const hairRecipe = createDuchessTargetHairRecipe();
  const faceConfig = getDuchessFaceConfig();
  const wardrobe = createLowPolyMidnightDuchessWardrobe();

  return CharacterProjectV1Schema.parse({
    id: options.id ?? 'low_poly_midnight_duchess_v1',
    name: options.name ?? 'Midnight Duchess (Low-poly)',
    buildMode: 'procedural',
    proportions: elegant.proportions,
    parts: { weapon: 'weapon/none' },
    material: {
      preset: 'painterly_anime',
      primaryColor: '#d8ae94',
      secondaryColor: '#121b2e',
      accentColor: '#a81d34',
      rimColor: '#e9eef8',
      rimIntensity: 0.16,
      outlineColor: '#18141b',
      outlineWidth: 0.0,
      toonBands: 3,
      flatShading: false,
      ps1Snap: 0.0,
      referenceLighting: true,
    },
    faceMask: {
      presetId: 'glowing_eyes',
      color: '#a81d34',
      emissiveIntensity: 0.25,
      scale: 1.0,
      offsetY: 0.01,
      tilt: 0,
    },
    proceduralBody: {
      topology: 'segmented',
      detail: 'closeup',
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

/**
 * Gothic Gunwoman body recipe in neutral rest proportions:
 * rose-patterned forearm sleeves and tights placeholders (`diamond` motif),
 * red fingerless glove wraps, and short black angular heeled ankle boots.
 */
export function createGothicGunwomanBodyRecipe(): BodyGuideRecipe {
  const base = createElegantHumanBodyRecipe();
  base.id = 'gothic_gunwoman_v1';

  for (const side of ['L', 'R'] as const) {
    base.regions[`lowerArm.${side}`]!.overlays = [
      ...base.regions[`lowerArm.${side}`]!.overlays,
      {
        id: `gw_rose_sleeve_${side}`,
        type: 'cuff',
        visible: true,
        tStart: 0.18,
        tEnd: 0.90,
        clearance: 0.002,
        thickness: 0.003,
        motif: 'rose',
        valueA: '#3a2b27',
        valueB: '#1b1012',
        motifScale: 2.5,
        seed: 211,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.05,
      },
    ];
    base.regions[`upperLeg.${side}`]!.overlays = [
      ...base.regions[`upperLeg.${side}`]!.overlays,
      {
        id: `gw_rose_tights_upper_${side}`,
        type: 'cuff',
        visible: true,
        tStart: 0.0,
        tEnd: 1.0,
        clearance: 0.002,
        thickness: 0.003,
        motif: 'rose',
        valueA: '#3a2b27',
        valueB: '#1b1012',
        motifScale: 2.5,
        seed: 221,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.05,
      },
    ];
    base.regions[`lowerLeg.${side}`]!.overlays = [
      ...base.regions[`lowerLeg.${side}`]!.overlays,
      {
        id: `gw_rose_tights_lower_${side}`,
        type: 'cuff',
        visible: true,
        tStart: 0.0,
        tEnd: 0.68,
        clearance: 0.002,
        thickness: 0.003,
        motif: 'rose',
        valueA: '#3a2b27',
        valueB: '#1b1012',
        motifScale: 2.5,
        seed: 222,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.05,
      },
      {
        id: `gw_ankle_boot_${side}`,
        type: 'cuff',
        visible: true,
        tStart: 0.64,
        tEnd: 1.0,
        clearance: 0.005,
        thickness: 0.007,
        motif: 'solid',
        valueA: '#131318',
        valueB: '#26232c',
        motifScale: 4,
        seed: 223,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.06,
      },
    ];
    base.regions[`hand.${side}`]!.overlays = [
      ...base.regions[`hand.${side}`]!.overlays,
      {
        id: `gw_glove_hand_${side}`,
        type: 'shell',
        visible: true,
        tStart: 0.0,
        tEnd: 1.0,
        clearance: 0.001,
        thickness: 0.0025,
        motif: 'solid',
        valueA: '#7e1928',
        valueB: '#a12338',
        motifScale: 4,
        seed: 231,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.05,
      },
    ];
    base.regions[`foot.${side}`]!.overlays = [
      ...base.regions[`foot.${side}`]!.overlays,
      {
        id: `gw_boot_foot_${side}`,
        type: 'shell',
        visible: true,
        tStart: 0.0,
        tEnd: 1.0,
        clearance: 0.0015,
        thickness: 0.0035,
        motif: 'solid',
        valueA: '#131318',
        valueB: '#26232c',
        motifScale: 4,
        seed: 232,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.05,
      },
    ];
  }

  return bodyGuideRecipeSchema.parse(base);
}

/**
 * Gothic Gunwoman wardrobe built with garment ring helpers:
 * red fitted corset bodice, wide short dark scarlet puff sleeves (`createPuffySleeveRingSpec`),
 * and high-waist flared mini skirt with `diamond` placeholder for pale X lacing.
 */
export function createGothicGunwomanWardrobe(): WardrobeLayer[] {
  const corset = createDefaultFittedTopLayer('gw_corset_bodice');
  corset.name = 'Gunwoman Red Corset Bodice';
  corset.fit = {
    ...corset.fit,
    clearance: 0.007,
    thickness: 0.007,
    length: 0.80,
    flare: 0.05,
    hipEase: 0.006,
    waistOffset: 0.0,
    sleeveLength: 0.0,
    neckline: 0.34,
  };
  corset.style = {
    primaryColor: '#8b1c2c',
    secondaryColor: '#b4283c',
    motif: 'buttons',
    motifScale: 6,
  };

  const choker: WardrobeLayer = {
    id: 'gw_choker_ring',
    name: 'Gunwoman Choker',
    kind: 'ring_garment',
    anchors: ['neck'],
    visible: true,
    fit: {
      clearance: 0.004,
      thickness: 0.004,
      length: 0.15,
      flare: 0.05,
      hipEase: 0,
      waistOffset: 0,
      sleeveLength: 0,
      neckline: 0,
    },
    style: {
      primaryColor: '#1a161c',
      secondaryColor: '#8b1c2c',
      motif: 'solid',
      motifScale: 4,
    },
    rings: createFittedBandRingSpec('neck', {
      startT: 0.24,
      endT: 0.36,
      radialScale: 1.05,
      sides: 10,
      idPrefix: 'gw_choker',
    }),
  };

  const makePuffSleeve = (side: 'L' | 'R'): WardrobeLayer => {
    const rings = createPuffySleeveRingSpec(side, {
      sides: 10,
      asymmetry: 0.34,
      midScale: 2.08,
      cuffScale: 1.18,
    });
    // Cap starts mid-upper arm to keep shoulders exposed; puff swells mid-upper arm and flares toward elbow cuff.
    rings.rings[0].anchor = `upperArm.${side}`;
    rings.rings[0].distance = 0.32;
    rings.rings[0].scaleU = 1.18;
    rings.rings[0].scaleV = 1.18;
    rings.rings[0].weights = [{ bone: `upperArm.${side}`, weight: 1 }];

    rings.rings[1].anchor = `upperArm.${side}`;
    rings.rings[1].distance = 0.72;
    rings.rings[1].scaleU = 2.08;
    rings.rings[1].scaleV = 1.92;
    rings.rings[1].weights = [
      { bone: `upperArm.${side}`, weight: 0.8 },
      { bone: `lowerArm.${side}`, weight: 0.2 },
    ];

    rings.rings[2].anchor = `lowerArm.${side}`;
    rings.rings[2].distance = 0.14;
    rings.rings[2].scaleU = 1.24;
    rings.rings[2].scaleV = 1.18;
    rings.rings[2].weights = [
      { bone: `upperArm.${side}`, weight: 0.2 },
      { bone: `lowerArm.${side}`, weight: 0.8 },
    ];

    return {
      id: `gw_puff_sleeve_${side}`,
      name: `Gunwoman Puff Sleeve ${side}`,
      kind: 'ring_garment',
      anchors: [`upperArm.${side}`, `lowerArm.${side}`],
      visible: true,
      fit: {
        clearance: 0.008,
        thickness: 0.006,
        length: 0.6,
        flare: 0.2,
        hipEase: 0,
        waistOffset: 0,
        sleeveLength: 0,
        neckline: 0,
      },
      style: {
        primaryColor: '#6f1626',
        secondaryColor: '#23161d',
        motif: 'solid',
        motifScale: 6,
      },
      rings,
    };
  };

  const skirt = createDefaultStructuredSkirtLayer('gw_flared_mini_skirt');
  skirt.name = 'Gunwoman Flared Mini Skirt';
  skirt.fit = {
    ...skirt.fit,
    clearance: 0.011,
    thickness: 0.008,
    length: 0.38,
    flare: 0.46,
    hipEase: 0.024,
    waistOffset: 0.0,
    sleeveLength: 0.0,
    neckline: 0.0,
  };
  skirt.style = {
    primaryColor: '#1b1922',
    secondaryColor: '#d8cfd2',
    motif: 'cross_lacing',
    motifScale: 5,
  };
  skirt.rings = createCustomSkirtRingSpec({
    sides: 12,
    waistScale: 1.02,
    midScale: 1.68,
    hemScale: 2.26,
  });
  skirt.rings.rings[0].distance = 0.45;
  skirt.rings.rings[1].distance = 0.18;
  skirt.rings.rings[2].distance = -0.5;

  return [corset, choker, makePuffSleeve('L'), makePuffSleeve('R'), skirt];
}

function getVesperFaceConfig(): ProceduralFaceConfig {
  const cfg = getCrimsonFaceConfig();
  cfg.presetId = 'vesper_lowpoly_amber';
  cfg.eyebrows.left.thickness = 0.68;
  cfg.eyebrows.right.thickness = 0.68;
  cfg.eyebrows.left.arch = 0.0078;
  cfg.eyebrows.right.arch = 0.0078;
  cfg.eyebrows.left.yOffset = Math.min(0.024, cfg.eyebrows.left.yOffset + 0.004);
  cfg.eyebrows.right.yOffset = Math.min(0.024, cfg.eyebrows.right.yOffset + 0.004);
  cfg.nose.width = 0.84;
  cfg.nose.thickness = 0.8;
  for (const eye of cfg.eyes) {
    eye.opening = Math.min(0.022, Math.max(0.011, eye.opening * 1.04));
    eye.upperLashThickness = 0.92;
    eye.lowerLashThickness = 0.72;
    eye.irisColor = '#c9821e';
    eye.irisLowerColor = '#f0b342';
    eye.useSymbolColor = false;
  }
  cfg.lips.upperColor = '#6b1c2e';
  cfg.lips.lowerColor = '#8d2940';
  cfg.lips.lineColor = '#280811';
  cfg.lips.cupidBow = 1.2;
  return cfg;
}

/**
 * Vesper body recipe: adult tall 7.8-heads silhouette with cinched waist,
 * smooth athletic hips, fuller shaped chest, tapered shoulders, and slimmer neck.
 * Head shape is authored via `headRecipe`.
 */
export function createVesperBodyRecipe(): BodyGuideRecipe {
  const base = createElegantHumanBodyRecipe();
  base.id = 'vesper_v1';

  // Pelvis: smooth athletic hip flare with balanced gluteal contour
  for (const section of base.regions.pelvis!.sections) {
    if (section.id === 'pelvic_floor') {
      section.widthRatio *= 1.04;
      section.depthRatio *= 1.04;
    } else if (section.id === 'subgluteal' || section.id === 'glute_peak') {
      section.widthRatio *= 1.14;
      section.depthRatio *= 1.12;
    } else if (section.id === 'hip_full') {
      section.widthRatio *= 1.15;
      section.depthRatio *= 1.09;
    } else if (section.id === 'sacrum_slope') {
      section.widthRatio *= 1.02;
      section.depthRatio *= 1.01;
    } else {
      section.widthRatio *= 0.88;
      section.depthRatio *= 0.90;
    }
  }

  // Waist: distinct cinch with smooth transitions into hips and ribcage
  for (const section of base.regions.waist!.sections) {
    if (section.id === 'hip_blend') {
      section.widthRatio *= 0.96;
      section.depthRatio *= 0.95;
    } else if (section.id === 'lower_lumbar') {
      section.widthRatio *= 0.83;
      section.depthRatio *= 0.86;
    } else if (section.id === 'natural_waist') {
      section.widthRatio *= 0.78;
      section.depthRatio *= 0.82;
    } else if (section.id === 'lower_ribs') {
      section.widthRatio *= 0.86;
      section.depthRatio *= 0.90;
    } else {
      section.widthRatio *= 0.88;
      section.depthRatio *= 0.93;
    }
  }

  // Chest: fuller shaped bust tapering to a sleek ribcage and clavicle
  for (const section of base.regions.chest!.sections) {
    if (section.id === 'rib_lower') {
      section.widthRatio *= 0.90;
      section.depthRatio *= 0.95;
    } else if (section.id === 'underbust') {
      section.widthRatio *= 0.96;
      section.depthRatio *= 1.04;
    } else if (section.id === 'bust_lower') {
      section.widthRatio *= 1.08;
      section.depthRatio *= 1.16;
      section.offsetV += 0.03;
    } else if (section.id === 'bust_apex') {
      section.widthRatio *= 1.10;
      section.depthRatio *= 1.20;
      section.offsetV += 0.04;
    } else if (section.id === 'upper_chest') {
      section.widthRatio *= 0.98;
      section.depthRatio *= 1.02;
    } else if (section.id === 'clavicle_slope') {
      section.widthRatio *= 0.90;
      section.depthRatio *= 0.94;
    } else {
      section.widthRatio *= 0.84;
      section.depthRatio *= 0.88;
    }
  }

  // Neck: slimmer, graceful taper from trapezius to jaw
  for (const section of base.regions.neck!.sections) {
    if (section.id === 'trapezius_root') {
      section.widthRatio *= 0.88;
      section.depthRatio *= 0.90;
    } else {
      section.widthRatio *= 0.82;
      section.depthRatio *= 0.86;
    }
  }

  // Shoulders: elegant tapered slope on both sides
  for (const side of ['L', 'R'] as const) {
    for (const section of base.regions[`shoulder.${side}`]!.sections) {
      section.widthRatio *= 0.92;
      section.depthRatio *= 0.94;
    }
  }

  return bodyGuideRecipeSchema.parse(base);
}

export function createVesperProject(
  options: CreateLowPolyPresetOptions = {},
): CharacterProjectV1 {
  const elegant = createElegantHumanPreset();
  const guideRecipe = createVesperBodyRecipe();
  const headRecipe = options.headRecipe ?? {
    ...neutralHumanHeadRecipe(),
    id: 'vesper_head_v1',
  };
  const hairRecipe = createVesperHair();
  const faceConfig = getVesperFaceConfig();
  const wardrobe = createVesperWardrobe();

  return CharacterProjectV1Schema.parse({
    id: options.id ?? 'vesper_v1',
    name: options.name ?? 'Vesper',
    buildMode: 'procedural',
    proportions: {
      ...elegant.proportions,
      height: 1.08,
      headScale: 0.92,
      shoulderWidth: elegant.proportions.shoulderWidth * 0.96,
      armThickness: elegant.proportions.armThickness * 1.12,
      hipWidth: elegant.proportions.hipWidth * 1.12,
      legLength: elegant.proportions.legLength * 1.08,
    },
    parts: { weapon: 'weapon/none' },
    material: {
      preset: 'painterly_anime',
      primaryColor: '#c48f6b',
      secondaryColor: '#1a1520',
      accentColor: '#7d2438',
      rimColor: '#f2d9b8',
      rimIntensity: 0.18,
      outlineColor: '#1a1116',
      outlineWidth: 0.0,
      toonBands: 3,
      flatShading: false,
      ps1Snap: 0.0,
      referenceLighting: true,
    },
    faceMask: {
      presetId: 'glowing_eyes',
      color: '#d9962b',
      emissiveIntensity: 0.25,
      scale: 1.0,
      offsetY: 0.01,
      tilt: 0,
    },
    proceduralBody: {
      topology: 'segmented',
      detail: 'closeup',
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

export function createGothicGunwomanProject(
  options: CreateLowPolyPresetOptions = {},
): CharacterProjectV1 {
  const elegant = createElegantHumanPreset();
  const guideRecipe = createGothicGunwomanBodyRecipe();
  const headRecipe = options.headRecipe ?? neutralHumanHeadRecipe();
  const hairRecipe = createGunwomanHairRecipe();
  const faceConfig = getGunwomanFaceConfig();
  const wardrobe = createGothicGunwomanWardrobe();

  return CharacterProjectV1Schema.parse({
    id: options.id ?? 'gothic_gunwoman_v1',
    name: options.name ?? 'Gothic Gunwoman',
    buildMode: 'procedural',
    proportions: elegant.proportions,
    parts: { weapon: 'weapon/pistol' },
    material: {
      preset: 'painterly_anime',
      primaryColor: '#d6a78c',
      secondaryColor: '#8b1c2c',
      accentColor: '#b81f38',
      rimColor: '#e4d5d8',
      rimIntensity: 0.18,
      outlineColor: '#161217',
      outlineWidth: 0.0,
      toonBands: 3,
      flatShading: false,
      ps1Snap: 0.0,
      referenceLighting: true,
    },
    faceMask: {
      presetId: 'glowing_eyes',
      color: '#c41e3a',
      emissiveIntensity: 0.35,
      scale: 1.0,
      offsetY: 0.01,
      tilt: 0,
    },
    proceduralBody: {
      topology: 'segmented',
      detail: 'closeup',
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
