import { AnatomyConfigSchema, type AnatomyConfig } from './anatomySchema';
import { CharacterProjectV1Schema, type CharacterProjectV1, type WardrobeLayer } from '../schema/characterSchema';
import { createDefaultBlenderHeadParams } from '../head/blenderHeadRuntime';
import { createVesperComicFaceDoc } from '../face/dynamicFacePresets';
import type { FaceDocument } from '../face/dynamicFaceSchema';
import {
  createDefaultFittedTopLayer,
  createDefaultStructuredSkirtLayer,
} from '../procedural/wardrobe';

/**
 * Shared neutral CharacterProjectV1 base shell for high-detail anatomy characters.
 * Replaces the legacy `createRegularHumanPreset()` dependency in anatomy factories.
 */
export function createAnatomyProjectBase(options?: {
  id?: string;
  name?: string;
  wardrobe?: WardrobeLayer[];
}): CharacterProjectV1 {
  return CharacterProjectV1Schema.parse({
    version: 1,
    skeleton: 'canonical_19_v1',
    id: options?.id ?? 'human_anatomy_v1',
    name: options?.name ?? 'New Human',
    buildMode: 'procedural',
    proceduralBody: {
      topology: 'segmented',
      detail: 'closeup',
      profile: 'neutral',
      face: 'blank',
      cape: false,
      armor: false,
      ...(options?.wardrobe ? { wardrobe: options.wardrobe } : {}),
    },
    proportions: {
      height: 1.0,
      bulk: 1.0,
      shoulderWidth: 1.0,
      headScale: 1.0,
      weaponScale: 1.0,
      torsoLength: 1.0,
      armLength: 1.0,
      legLength: 1.0,
      hipWidth: 1.0,
      torsoBulk: 1.0,
      armThickness: 1.0,
      legThickness: 1.0,
      handScale: 1.0,
      footScale: 1.0,
    },
    parts: {
      weapon: 'weapon/none',
    },
    material: {
      preset: 'noir_ps1',
      primaryColor: '#e2c2ad',
      secondaryColor: '#2d3340',
      accentColor: '#94a3b8',
      rimColor: '#cbd5e1',
      rimIntensity: 0.65,
      outlineColor: '#14171f',
      outlineWidth: 0.0,
      toonBands: 3,
      flatShading: false,
      ps1Snap: 0.0,
      referenceLighting: true,
    },
    motion: {
      activeState: 'idle',
      idle: { breatheAmp: 0.025, swaySpeed: 1.1, postureLean: 0.0 },
      locomotion: { walkSpeed: 1.0, runSpeed: 1.65, strideLength: 0.52, armSwing: 0.42 },
      attack: { style: 'slash', windup: 0.25, speed: 1.1 },
    },
  });
}

/** Neutral open-eyed, relaxed-mouth FaceDocument built on the shared DynamicFaceEngine. */
export function createNeutralHumanFaceDoc(): FaceDocument {
  const doc = structuredClone(createVesperComicFaceDoc());
  doc.id = 'human_neutral';
  doc.name = 'Neutral Human';
  doc.description = 'Natural open eyes with warm hazel-brown irises and relaxed neutral lips on the shared dynamic face runtime.';

  for (const part of doc.parts) {
    if (part.id.startsWith('vesper_iris_')) {
      part.poses.neutral.tint = [0.22, 0.14, 0.09];
      part.poses.neutral.secondaryTint = [0.56, 0.36, 0.20];
      part.poses.neutral.lighting.emission = [0, 0, 0];
      part.poses.neutral.lighting.emissionStrength = 0;
    } else if (part.id === 'vesper_lips') {
      part.poses.neutral.opacity = 0.58;
      part.poses.neutral.tint = [0.68, 0.40, 0.40];
      part.poses.neutral.secondaryTint = [0.48, 0.26, 0.28];
    } else if (part.id === 'vesper_lips_lower') {
      part.poses.neutral.opacity = 0.64;
      part.poses.neutral.tint = [0.74, 0.46, 0.45];
      part.poses.neutral.secondaryTint = [0.52, 0.30, 0.31];
    } else if (part.id === 'vesper_lip_highlight') {
      part.poses.neutral.opacity = 0.16;
    }
  }
  return doc;
}

/** Simple clean fitted starter outfit compiled through the shared anatomy wardrobe system. */
export function createNewHumanWardrobe(): WardrobeLayer[] {
  const top = createDefaultFittedTopLayer('human_fitted_top');
  top.name = 'Fitted Tank';
  top.style = {
    ...top.style,
    primaryColor: '#2f3747',
    secondaryColor: '#475266',
    motif: 'solid',
  };

  const skirt = createDefaultStructuredSkirtLayer('human_fitted_skirt');
  skirt.name = 'Simple Skirt';
  skirt.fit = {
    ...skirt.fit,
    length: 0.34,
    flare: 0.06,
  };
  skirt.style = {
    ...skirt.style,
    primaryColor: '#1e2430',
    secondaryColor: '#2d3646',
    motif: 'solid',
  };

  return [top, skirt];
}

/**
 * Clean, neutral, editable anatomy configuration for new human characters.
 * No Vesper costume, no casting pose, no blood VFX, neutral flat A-pose stance.
 */
export function createNewHumanAnatomyConfig(): AnatomyConfig {
  const defaultHead = createDefaultBlenderHeadParams();
  return AnatomyConfigSchema.parse({
    enabled: true,
    basePack: 'mpfb2_cc0_v1',
    subdivisionLevel: 0,
    detailLevel: 0.90,
    lowPolyFaceting: 0.02,
    portrait: { anime: 0.2, toon: 0.15, mask: false },
    faceStyle: 'sculpted_3d',
    dollSmoothness: 0.94,
    noirMood: 0.45,
    pose: 'rest',
    lightingMood: 'studio',
    studioLighting: 'portrait_studio',
    graphicLook: 'painterly_skin',
    head: {
      mode: defaultHead.mode,
      subdivLevel: -1,
      feminine: defaultHead.feminine,
      jawWidth: 1.0,
      chinWidth: 0.96,
      chinLength: 0.98,
      cheekbone: 1.0,
      noseScale: defaultHead.noseScale,
      browRidge: -0.28,
      lipFullness: 1.08,
      upperLipVolume: 0.08,
      lowerLipVolume: 0.12,
      craniumWidth: defaultHead.craniumWidth,
      craniumDepth: defaultHead.craniumDepth,
      vLine: 0.25,
      faceSmooth: defaultHead.faceSmooth ?? 0.85,
    },
    dynamicFace: {
      enabled: true,
      presetId: 'vesper_comic',
      defaultExpression: 'neutral',
      document: createNeutralHumanFaceDoc(),
    },
    morphs: {
      female_cau: 0.65,
      female_asi: 0.35,
      ideal_proportions: 0.65,
      weight_min: 0.28,
      muscle_max: 0.14,
      bust_cup_incr: 0.20,
      bust_firm_incr: 0.42,
      underbust_decr: 0.28,
      waist_decr: 0.32,
      hips_incr: 0.14,
      shoulder_decr: 0.08,
      stomach_tone: 0.38,
      neck_slim: 0.22,
      upperleg_long: 0.16,
      lowerleg_long: 0.18,
      calf_decr: 0.10,
      ankle_slim: 0.28,
      upperarm_slim: 0.18,
      lowerarm_slim: 0.18,
      wrist_slim: 0.24,
      cheek_bones_incr: 0.22,
      chin_height_decr: 0.04,
      nose_width_decr: 0.22,
      nose_point_slim: 0.24,
      mouth_cupidsbow: 0.32,
      upperlip_vol_incr: 0.22,
      lowerlip_vol_incr: 0.26,
    },
    elongation: {
      legElongation: 1.04,
      torsoElongation: 1.0,
      waistCincher: 0.94,
      hipFlare: 1.02,
      bustSculpt: 1.02,
      shoulderSculpt: 0.99,
      neckElongation: 1.02,
      neckSlim: 0.96,
      thighSculpt: 1.0,
      calfSculpt: 0.98,
      headScale: 0.94,
      heelHeight: 0.0,
    },
    skin: {
      baseColor: '#e9c4ae',
      subsurfaceColor: '#c48374',
      blushColor: '#bd7070',
      rimColor: '#e2e8f0',
      rimIntensity: 0.58,
      lipColor: '#bc4d63',
      lipGloss: 0.45,
      eyelinerColor: '#261b1f',
      eyelinerIntensity: 0.55,
      eyebrowColor: '#2a201d',
      eyeIrisColor: '#389a9b',
      eyeIrisOuterColor: '#11253b',
      eyeGlowIntensity: 0.0,
      roughness: 0.44,
      stylizedMix: 0.45,
      expressionSmile: 0.0,
      expressionSlit: 0.0,
      expressionBrowArch: 0.15,
    },
    hair: {
      enabled: true,
      style: 'vesper_bob',
      source: 'hairmesh',
      baseColor: '#281d42',
      highlightColor: '#5c463c',
      secondaryHighlightColor: '#a8968a',
      length: 1.0,
      volume: 1.18,
      curlStrength: 0.95,
      asymmetry: 0.30,
      bangsSweep: 0.45,
      flyaways: 0.0,
      gloss: 0.72,
      waveBands: 0.75,
      physicsStrength: 0.70,
    },
    outfit: {
      enabled: false,
      style: 'none',
      baseColor: '#2f3747',
      ridgeColor: '#475266',
      rimGlintColor: '#94a3b8',
      roughness: 0.62,
      clearcoat: 0.0,
      ridgeHeight: 0.2,
      cutoutScale: 0.0,
      gloveLength: 0.0,
      necklineDrop: 0.0,
      bootLength: 0.0,
      heelHeight: 0.0,
      showBloodVfx: false,
    },
  });
}

export function createNewHumanProject(options?: { id?: string; name?: string }): CharacterProjectV1 {
  const base = createAnatomyProjectBase({
    id: options?.id ?? 'new_human_v1',
    name: options?.name ?? 'New Human',
    wardrobe: createNewHumanWardrobe(),
  });
  return CharacterProjectV1Schema.parse({
    ...base,
    anatomy: createNewHumanAnatomyConfig(),
  });
}
