import { AnatomyConfigSchema, type AnatomyConfig } from './anatomySchema';
import { CharacterProjectV1Schema, type CharacterProjectV1 } from '../schema/characterSchema';
import { createAnatomyProjectBase } from './humanPreset';
import { createDefaultBlenderHeadParams } from '../head/blenderHeadRuntime';
import { createVesperComicFaceDoc } from '../face/dynamicFacePresets';

/**
 * Default Vesper character recipe built on CharacterDojo's CC0 MPFB2 hybrid
 * deformable anatomy foundation. Every proportion, facial feature, hair lock
 * setting, garment cutout, lacquer tone, and pose remains 100% user-editable!
 */
export function createVesperAnatomyConfig(): AnatomyConfig {
  const defaultHead = createDefaultBlenderHeadParams();
  return AnatomyConfigSchema.parse({
    enabled: true,
    basePack: 'mpfb2_cc0_v1',
    subdivisionLevel: 0,
    detailLevel: 0.92,
    lowPolyFaceting: 0.04,
    faceStyle: 'doll_2d',
    dollSmoothness: 0.96,
    noirMood: 0.88,
    pose: 'rest',
    lightingMood: 'vesper_noir',
    studioLighting: 'portrait_studio',
    graphicLook: 'painterly_skin',
    head: {
      mode: defaultHead.mode,
      subdivLevel: -1,
      feminine: defaultHead.feminine,
      jawWidth: 1.02,
      chinWidth: 0.98,
      chinLength: 0.99,
      cheekbone: 1.00,
      noseScale: defaultHead.noseScale,
      browRidge: defaultHead.browRidge,
      lipFullness: 1.22,
      upperLipVolume: 0.17,
      lowerLipVolume: 0.22,
      craniumWidth: defaultHead.craniumWidth,
      craniumDepth: defaultHead.craniumDepth,
      vLine: 0.18,
      faceSmooth: defaultHead.faceSmooth ?? 0.85,
    },
    dynamicFace: {
      enabled: true,
      presetId: 'vesper_comic',
      defaultExpression: 'neutral',
      document: structuredClone(createVesperComicFaceDoc()),
    },
    morphs: {
      // Base adult female identity (CC0 MPFB2 blend)
      female_cau: 0.72,
      female_asi: 0.28,
      ideal_proportions: 0.80,
      height_max: 0.14,
      weight_min: 0.42,
      muscle_max: 0.18,

      // Sleek athletic hourglass silhouette matching reference proportions
      bust_cup_incr: 0.30,
      bust_firm_incr: 0.55,
      bust_up: 0.28,
      bust_dist_decr: 0.12,
      underbust_decr: 0.42,
      waist_decr: 0.52,
      hips_incr: 0.22,
      hip_width_incr: 0.14,
      hip_depth_incr: 0.12,
      hip_waist_up: 0.15,
      buttocks_incr: 0.20,
      shoulder_decr: 0.10,
      stomach_tone: 0.60,
      pelvis_tone: 0.42,
      neck_slim: 0.38,
      neck_long: 0.24,

      // Long elegant sculpted limbs & slender fingers
      upperleg_long: 0.32,
      lowerleg_long: 0.36,
      thigh_incr: 0.06,
      calf_decr: 0.18,
      knee_slim: 0.32,
      ankle_slim: 0.48,
      upperarm_slim: 0.32,
      lowerarm_slim: 0.32,
      wrist_slim: 0.42,
      fingers_long: 0.48,
      hand_slim: 0.30,
      foot_small: 0.30,

      // Sculpted mature beauty face: broader softly rounded chin, visible lower jaw
      head_inv_tri: 0.08,
      head_diamond: 0.10,
      head_width_decr: 0.04,
      head_age_decr: 0.18,
      cheek_bones_incr: 0.36,
      cheek_vol_decr: 0.08,
      cheek_inner_decr: 0.06,
      chin_height_decr: 0.06,
      chin_width_decr: 0.04,
      chin_prominent_incr: 0.08,
      chin_triangle: 0.0,
      jaw_angle_in: 0.04,

      // Open almond eyes with level gaze
      eye_scale_incr: 0.16,
      eye_height_decr: 0.08,
      eye_outer_up: 0.20,
      eye_inner_down: 0.10,
      eye_eyefold_up: 0.28,
      eyebrows_angle_up: 0.32,

      // Slender sculpted nose
      nose_width_decr: 0.34,
      nose_point_slim: 0.38,
      nose_nostrils_slim: 0.32,
      nose_point_up: 0.12,
      nose_curve_concave: 0.16,

      // Fuller neutral wine-colored lips
      mouth_width_incr: 0.05,
      mouth_angles_up: 0.0,
      mouth_cupidsbow: 0.42,
      upperlip_vol_incr: 0.36,
      upperlip_height_incr: 0.24,
      lowerlip_vol_incr: 0.40,
      lowerlip_height_incr: 0.22,
    },
    elongation: {
      legElongation: 1.11,
      torsoElongation: 0.99,
      waistCincher: 0.88,
      hipFlare: 1.05,
      bustSculpt: 1.05,
      shoulderSculpt: 0.99,
      neckElongation: 1.07,
      neckSlim: 0.92,
      thighSculpt: 0.98,
      calfSculpt: 0.94,
      headScale: 0.90,
      heelHeight: 0.092,
    },
    skin: {
      baseColor: '#f6c9b0',
      subsurfaceColor: '#c47c72',
      blushColor: '#b85a62',
      rimColor: '#ffe3de',
      rimIntensity: 0.72,
      lipColor: '#681024',
      lipGloss: 0.82,
      eyelinerColor: '#2d1a1f',
      eyelinerIntensity: 0.62,
      eyebrowColor: '#0a0d16',
      eyeIrisColor: '#f59e0b',
      eyeIrisOuterColor: '#451a03',
      eyeGlowIntensity: 1.55,
      roughness: 0.40,
      stylizedMix: 0.55,
      expressionSmile: 0.0,
      expressionSlit: 0.08,
      expressionBrowArch: 0.38,
    },
    hair: {
      enabled: true,
      style: 'vesper_bob',
      source: 'hairmesh',
      baseColor: '#110d19',
      highlightColor: '#3b2442',
      secondaryHighlightColor: '#d7c8d6',
      length: 1.02,
      volume: 1.34,
      curlStrength: 1.08,
      asymmetry: 0.48,
      bangsSweep: 0.52,
      flyaways: 0.0,
      gloss: 1.15,
      waveBands: 0.92,
      physicsStrength: 0.75,
    },
    outfit: {
      enabled: true,
      style: 'vesper_lacquer',
      baseColor: '#22030b',
      ridgeColor: '#8e0f27',
      rimGlintColor: '#ff2e58',
      roughness: 0.11,
      clearcoat: 1.0,
      ridgeHeight: 0.98,
      cutoutScale: 1.0,
      gloveLength: 0.84,
      necklineDrop: 1.0,
      bootLength: 0.95,
      heelHeight: 0.092,
      showBloodVfx: true,
    },
  });
}

export function createVesperAnatomyProject(options?: { id?: string; name?: string }): CharacterProjectV1 {
  const base = createAnatomyProjectBase({
    id: options?.id ?? 'vesper_anatomy_v2',
    name: options?.name ?? 'Vesper',
  });
  return CharacterProjectV1Schema.parse({
    ...base,
    material: {
      preset: 'noir_ps1',
      primaryColor: '#d9b29e',
      secondaryColor: '#3a0814',
      accentColor: '#e69422',
      rimColor: '#7dd3fc',
      rimIntensity: 1.05,
      outlineColor: '#09090b',
      outlineWidth: 0.0,
      toonBands: 3,
      flatShading: false,
      ps1Snap: 0.0,
      referenceLighting: true,
    },
    anatomy: createVesperAnatomyConfig(),
  });
}
