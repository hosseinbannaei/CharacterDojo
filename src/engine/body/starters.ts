import { createRegularHumanHairRecipe, hairRecipeSchema, type HairGuide, type HairRecipe } from '../hair/recipe';
import { animeHeroineHeadRecipe, neutralHumanHeadRecipe } from '../head/headRecipe';
import {
  CharacterProjectV1Schema,
  MaterialStyleSchema,
  ProportionsSchema,
  type CharacterProjectV1,
} from '../schema/characterSchema';
import { BODY_REGION_IDS, mirrorSideId, type BodyJointId, type BodyRegionId } from './frames';
import {
  bodyGuideRecipeSchema,
  createArmSliceStarterRecipe,
  makePolygonPreset,
  mirrorRegionRecipe,
  type BodyGuideRecipe,
  type BodyJointConfig,
  type BodyRegionRecipe,
} from './recipe';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
  }
  return h >>> 0;
}

/** Stage 2 complete Plain Figure starter fitted to Jumper_06 + Bodies_Torsos + Limbs_Hands_Feet measurements. */
export function createPlainFigureRecipe(): BodyGuideRecipe {
  const armBase = createArmSliceStarterRecipe();
  const hex = makePolygonPreset('hexagon');
  const oct = makePolygonPreset('octagon');
  const shield = makePolygonPreset('shield');
  const wedge = makePolygonPreset('wedge');
  const boot = makePolygonPreset('boot');

  // Clear Stage 1 arm-slice demo overlays so the bare regular human has clean anatomy
  const cleanLowerArmL: BodyRegionRecipe = {
    ...armBase.regions['lowerArm.L']!,
    sections: [
      { id: 'elbow', t: 0, widthRatio: 0.96, depthRatio: 0.90, offsetU: 0, offsetV: -0.04, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'brachio', t: 0.22, widthRatio: 1.24, depthRatio: 1.06, offsetU: -0.10, offsetV: 0.04, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'forearm_taper', t: 0.70, widthRatio: 0.98, depthRatio: 0.88, offsetU: 0, offsetV: 0.02, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'wrist', t: 1, widthRatio: 0.82, depthRatio: 0.70, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [1, 5] },
    ],
    overlays: [],
  };

  const cleanUpperArmL: BodyRegionRecipe = {
    ...armBase.regions['upperArm.L']!,
    sections: [
      { id: 'proximal', t: 0, widthRatio: 0.94, depthRatio: 0.94, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'deltoid_insert', t: 0.28, widthRatio: 1.06, depthRatio: 1.02, offsetU: -0.05, offsetV: 0.04, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'bicep_mid', t: 0.65, widthRatio: 0.92, depthRatio: 0.96, offsetU: 0, offsetV: 0.03, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'elbow_top', t: 1, widthRatio: 0.88, depthRatio: 0.86, offsetU: 0, offsetV: -0.04, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
    ],
    overlays: [],
  };

  const cleanHandL: BodyRegionRecipe = {
    ...armBase.regions['hand.L']!,
    sections: [
      { id: 'wrist_base', t: 0, widthRatio: 0.78, depthRatio: 0.70, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: wedge, creaseEdges: [0, 3] },
      { id: 'knuckle_palm', t: 0.48, widthRatio: 1.06, depthRatio: 0.82, offsetU: 0, offsetV: 0.04, rollDeg: 0, bevel: 0, polygon: wedge, creaseEdges: [0, 3] },
      { id: 'finger_tip', t: 1, widthRatio: 0.74, depthRatio: 0.52, offsetU: 0, offsetV: 0.06, rollDeg: 0, bevel: 0, polygon: wedge, creaseEdges: [0, 3] },
    ],
    overlays: [],
  };

  const cleanShoulderL: BodyRegionRecipe = {
    ...armBase.regions['shoulder.L']!,
    creaseAngleDeg: 44,
    sections: [
      { id: 'clavicle', t: 0, widthRatio: 0.78, depthRatio: 0.88, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'deltoid_peak', t: 0.56, widthRatio: 1.06, depthRatio: 0.98, offsetU: -0.04, offsetV: 0.02, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'deltoid_cap', t: 1, widthRatio: 0.94, depthRatio: 0.92, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
    ],
    overlays: [],
  };

  const pelvis: BodyRegionRecipe = {
    id: 'pelvis',
    profileId: 'plain',
    diagonal: 'auto',
    creaseAngleDeg: 38,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    locked: false,
    sections: [
      { id: 'crotch', t: 0, widthRatio: 0.96, depthRatio: 0.78, offsetU: 0, offsetV: -0.04, rollDeg: 0, bevel: 0, polygon: wedge, creaseEdges: [] },
      { id: 'seat_mid', t: 0.45, widthRatio: 1.28, depthRatio: 1.24, offsetU: 0, offsetV: -0.22, rollDeg: 0, bevel: 0, polygon: wedge, creaseEdges: [0, 3] },
      { id: 'hip_crest', t: 1, widthRatio: 0.80, depthRatio: 0.86, offsetU: 0, offsetV: 0.02, rollDeg: 0, bevel: 0, polygon: wedge, creaseEdges: [] },
    ],
    overlays: [],
  };

  const waist: BodyRegionRecipe = {
    id: 'waist',
    profileId: 'plain',
    diagonal: 'auto',
    creaseAngleDeg: 40,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    locked: false,
    sections: [
      { id: 'lower_waist', t: 0, widthRatio: 0.88, depthRatio: 0.96, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: shield, creaseEdges: [] },
      { id: 'navel_pinch', t: 0.45, widthRatio: 0.74, depthRatio: 0.92, offsetU: 0, offsetV: 0.06, rollDeg: 0, bevel: 0, polygon: shield, creaseEdges: [] },
      { id: 'rib_base', t: 1, widthRatio: 0.70, depthRatio: 0.86, offsetU: 0, offsetV: 0.05, rollDeg: 0, bevel: 0, polygon: shield, creaseEdges: [] },
    ],
    overlays: [],
  };

  const chest: BodyRegionRecipe = {
    id: 'chest',
    profileId: 'plain',
    diagonal: 'auto',
    creaseAngleDeg: 36,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    locked: false,
    sections: [
      { id: 'rib_lower', t: 0, widthRatio: 0.70, depthRatio: 0.84, offsetU: 0, offsetV: 0.03, rollDeg: 0, bevel: 0, polygon: shield, creaseEdges: [0, 3] },
      { id: 'sternum', t: 0.48, widthRatio: 1.10, depthRatio: 1.24, offsetU: 0, offsetV: 0.14, rollDeg: 0, bevel: 0, polygon: shield, creaseEdges: [0, 3] },
      { id: 'clavicle_shelf', t: 0.76, widthRatio: 1.20, depthRatio: 1.04, offsetU: 0, offsetV: 0.02, rollDeg: 0, bevel: 0, polygon: shield, creaseEdges: [0, 3] },
      { id: 'collar_top', t: 1, widthRatio: 0.78, depthRatio: 0.84, offsetU: 0, offsetV: -0.02, rollDeg: 0, bevel: 0, polygon: shield, creaseEdges: [] },
    ],
    overlays: [],
  };

  const neck: BodyRegionRecipe = {
    id: 'neck',
    profileId: 'plain',
    diagonal: 'auto',
    creaseAngleDeg: 44,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    locked: false,
    sections: [
      { id: 'clavicle_base', t: 0, widthRatio: 1.18, depthRatio: 1.08, offsetU: 0, offsetV: -0.04, rollDeg: 0, bevel: 0, polygon: hex, creaseEdges: [] },
      { id: 'neck_mid', t: 0.5, widthRatio: 0.94, depthRatio: 0.98, offsetU: 0, offsetV: -0.02, rollDeg: 0, bevel: 0, polygon: hex, creaseEdges: [] },
      { id: 'jaw_seat', t: 1, widthRatio: 0.88, depthRatio: 0.94, offsetU: 0, offsetV: -0.04, rollDeg: 0, bevel: 0, polygon: hex, creaseEdges: [] },
    ],
    overlays: [],
  };

  const upperLegL: BodyRegionRecipe = {
    id: 'upperLeg.L',
    profileId: 'plain',
    diagonal: 'auto',
    creaseAngleDeg: 40,
    capStart: 'recessed',
    capEnd: 'poleFree',
    locked: false,
    sections: [
      { id: 'hip_root', t: 0, widthRatio: 0.94, depthRatio: 0.98, offsetU: 0, offsetV: -0.04, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'quad_peak', t: 0.30, widthRatio: 1.08, depthRatio: 1.10, offsetU: -0.04, offsetV: 0.10, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'patella_top', t: 0.82, widthRatio: 0.88, depthRatio: 0.94, offsetU: 0, offsetV: 0.06, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'knee_hinge', t: 1, widthRatio: 0.84, depthRatio: 0.88, offsetU: 0, offsetV: -0.02, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
    ],
    overlays: [],
  };

  const lowerLegL: BodyRegionRecipe = {
    id: 'lowerLeg.L',
    profileId: 'plain',
    diagonal: 'auto',
    creaseAngleDeg: 38,
    capStart: 'recessed',
    capEnd: 'poleFree',
    locked: false,
    sections: [
      { id: 'knee_top', t: 0, widthRatio: 0.92, depthRatio: 0.94, offsetU: 0, offsetV: 0.02, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'calf_bloom', t: 0.32, widthRatio: 1.12, depthRatio: 1.22, offsetU: 0, offsetV: -0.28, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [2, 6] },
      { id: 'achilles', t: 0.78, widthRatio: 0.86, depthRatio: 0.92, offsetU: 0, offsetV: -0.08, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'ankle', t: 1, widthRatio: 0.80, depthRatio: 0.86, offsetU: -0.03, offsetV: 0, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
    ],
    overlays: [],
  };

  const footL: BodyRegionRecipe = {
    id: 'foot.L',
    profileId: 'plain',
    diagonal: 'auto',
    creaseAngleDeg: 28,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    locked: false,
    sections: [
      { id: 'heel', t: 0, widthRatio: 0.78, depthRatio: 0.86, offsetU: 0, offsetV: 0.04, rollDeg: 0, bevel: 0, polygon: boot, creaseEdges: [4, 7] },
      { id: 'arch', t: 0.35, widthRatio: 0.84, depthRatio: 0.90, offsetU: 0, offsetV: 0.02, rollDeg: 0, bevel: 0, polygon: boot, creaseEdges: [4, 7] },
      { id: 'ball', t: 0.72, widthRatio: 1.04, depthRatio: 0.72, offsetU: 0, offsetV: -0.08, rollDeg: 0, bevel: 0, polygon: boot, creaseEdges: [4, 7] },
      { id: 'toe', t: 1, widthRatio: 0.74, depthRatio: 0.48, offsetU: 0, offsetV: -0.14, rollDeg: 0, bevel: 0, polygon: boot, creaseEdges: [4, 7] },
    ],
    overlays: [],
  };

  // Plain figure defaults to clean seam joints everywhere
  const seamJoint: BodyJointConfig = { mode: 'seam', owner: 'parent', sizeRatio: 0.82, recess: 0.25, inset: 0.82, clearance: 0.06 };
  const joints: Record<BodyJointId, BodyJointConfig> = {
    'upperArm.L': seamJoint,
    'upperArm.R': seamJoint,
    'lowerArm.L': seamJoint,
    'lowerArm.R': seamJoint,
    'hand.L': seamJoint,
    'hand.R': seamJoint,
    'upperLeg.L': seamJoint,
    'upperLeg.R': seamJoint,
    'lowerLeg.L': seamJoint,
    'lowerLeg.R': seamJoint,
    'foot.L': seamJoint,
    'foot.R': seamJoint,
  };

  return bodyGuideRecipeSchema.parse({
    ...armBase,
    id: 'plain_figure_v1',
    starter: 'plain',
    seed: 101,
    regions: {
      ...armBase.regions,
      'shoulder.L': cleanShoulderL,
      'shoulder.R': mirrorRegionRecipe(cleanShoulderL, 'shoulder.R'),
      'upperArm.L': cleanUpperArmL,
      'upperArm.R': mirrorRegionRecipe(cleanUpperArmL, 'upperArm.R'),
      'lowerArm.L': cleanLowerArmL,
      'lowerArm.R': mirrorRegionRecipe(cleanLowerArmL, 'lowerArm.R'),
      'hand.L': cleanHandL,
      'hand.R': mirrorRegionRecipe(cleanHandL, 'hand.R'),
      pelvis,
      waist,
      chest,
      neck,
      'upperLeg.L': upperLegL,
      'lowerLeg.L': lowerLegL,
      'foot.L': footL,
      'upperLeg.R': mirrorRegionRecipe(upperLegL, 'upperLeg.R'),
      'lowerLeg.R': mirrorRegionRecipe(lowerLegL, 'lowerLeg.R'),
      'foot.R': mirrorRegionRecipe(footL, 'foot.R'),
    },
    joints,
  });
}

/** Stage 3 Ball-Jointed Doll starter: crisp bevel planes, broadened shoulders, visible ballCup joints & attached cuff. */
export function createJointedDollRecipe(): BodyGuideRecipe {
  const plain = createPlainFigureRecipe();
  const doll = structuredClone(plain);
  doll.id = 'jointed_doll_v1';
  doll.starter = 'doll';
  doll.seed = 202;

  // Broaden chest & shoulders, tighten waist, crisp bevel creases
  for (const sec of doll.regions.chest!.sections) {
    sec.widthRatio = Math.min(2.6, sec.widthRatio * 1.16);
  }
  doll.regions.chest!.creaseAngleDeg = 22;
  doll.regions.waist!.sections[1].widthRatio *= 0.84;

  for (const id of ['shoulder.L', 'shoulder.R', 'upperArm.L', 'upperArm.R'] as const) {
    const reg = doll.regions[id]!;
    reg.profileId = 'doll';
    reg.creaseAngleDeg = 22;
    for (const sec of reg.sections) sec.widthRatio *= 1.12;
  }
  for (const id of ['lowerArm.L', 'lowerArm.R', 'upperLeg.L', 'upperLeg.R', 'lowerLeg.L', 'lowerLeg.R'] as const) {
    const reg = doll.regions[id]!;
    reg.profileId = 'doll';
    reg.creaseAngleDeg = 24;
  }

  // Add flared gaiter cuff on lowerLeg.L/R so knee/ankle bend stays clean
  const legCuff = {
    id: 'doll_gaiter_cuff',
    type: 'cuff' as const,
    visible: true,
    tStart: 0.72,
    tEnd: 0.94,
    clearance: 0.006,
    thickness: 0.012,
    motif: 'stripe' as const,
    valueA: '#312e47',
    valueB: '#e2d9f3',
    motifScale: 4,
    seed: 202,
    addonShape: 'collar' as const,
    angleDeg: 0,
    curl: 0.5,
    taper: 0.45,
  };
  doll.regions['lowerLeg.L']!.overlays.push(legCuff);
  doll.regions['lowerLeg.R']!.overlays.push({ ...legCuff });

  // Visible action-figure ball-and-cup joints
  const ballCup: BodyJointConfig = {
    mode: 'ballCup',
    owner: 'parent',
    sizeRatio: 0.9,
    recess: 0.42,
    inset: 0.78,
    clearance: 0.12,
  };
  for (const jid of ['upperArm.L', 'upperArm.R', 'lowerArm.L', 'lowerArm.R', 'upperLeg.L', 'upperLeg.R', 'lowerLeg.L', 'lowerLeg.R'] as const) {
    doll.joints[jid] = { ...ballCup };
  }

  return bodyGuideRecipeSchema.parse(doll);
}

/** Stage 3 Broken Shadow starter: narrow silhouette, capped chest/arm fractures, sharp fin addon, animated tentacle. */
export function createBrokenShadowRecipe(): BodyGuideRecipe {
  const plain = createPlainFigureRecipe();
  const shadow = structuredClone(plain);
  shadow.id = 'broken_shadow_v1';
  shadow.starter = 'shadow';
  shadow.seed = 303;

  for (const reg of Object.values(shadow.regions)) {
    if (!reg) continue;
    reg.profileId = 'shadow';
    reg.creaseAngleDeg = 26;
    for (const sec of reg.sections) {
      sec.widthRatio = Math.max(0.45, sec.widthRatio * 0.84);
      sec.depthRatio = Math.max(0.45, sec.depthRatio * 0.86);
    }
  }

  // Deliberate 3-band capped fracture on chest (clear exposed gaps in rear 3/4 and arena)
  shadow.regions.chest!.fracture = {
    enabled: true,
    gapBias: 0.14,
    twistDeg: 9,
    intervals: [
      { pieceId: 'chest_shard_low', tStart: 0.0, tEnd: 0.27 },
      { pieceId: 'chest_shard_mid', tStart: 0.37, tEnd: 0.64 },
      { pieceId: 'chest_shard_top', tStart: 0.74, tEnd: 1.0 },
    ],
  };

  // Also add a clean 2-band capped break on lowerArm.L for silhouette contrast
  shadow.regions['lowerArm.L']!.overlays = [];
  shadow.regions['lowerArm.L']!.fracture = {
    enabled: true,
    gapBias: 0.12,
    twistDeg: -6,
    intervals: [
      { pieceId: 'forearm_L_prox', tStart: 0.0, tEnd: 0.44 },
      { pieceId: 'forearm_L_dist', tStart: 0.56, tEnd: 1.0 },
    ],
  };

  // One sharp fin add-on on shoulder.L/R and one tapered animated tentacle on chest rear/flank
  shadow.regions['shoulder.L']!.overlays.push({
    id: 'shadow_fin_L',
    type: 'addon',
    visible: true,
    tStart: 0.25,
    tEnd: 0.75,
    clearance: 0.004,
    thickness: 0.026,
    motif: 'solid',
    valueA: '#1e1b2e',
    valueB: '#a855f7',
    motifScale: 4,
    seed: 303,
    addonShape: 'fin',
    angleDeg: 145,
    curl: 0.3,
    taper: 0.15,
  });
  shadow.regions['shoulder.R']!.overlays.push({
    id: 'shadow_fin_R',
    type: 'addon',
    visible: true,
    tStart: 0.25,
    tEnd: 0.75,
    clearance: 0.004,
    thickness: 0.026,
    motif: 'solid',
    valueA: '#1e1b2e',
    valueB: '#a855f7',
    motifScale: 4,
    seed: 303,
    addonShape: 'fin',
    angleDeg: -145,
    curl: 0.3,
    taper: 0.15,
  });
  shadow.regions.chest!.overlays.push({
    id: 'shadow_tendril',
    type: 'tentacle',
    visible: true,
    tStart: 0.35,
    tEnd: 0.75,
    clearance: 0.004,
    thickness: 0.024,
    motif: 'solid',
    valueA: '#161322',
    valueB: '#c084fc',
    motifScale: 3,
    seed: 309,
    addonShape: 'spike',
    angleDeg: -130,
    curl: 0.85,
    taper: 0.18,
  });

  return bodyGuideRecipeSchema.parse(shadow);
}

/**
 * Deterministic, bounded seeded variation per region.
 * Preserves locked regions, anchors, and layer order; rolls back to `recipe` if validation fails.
 */
export function rerollBodyRecipe(
  recipe: BodyGuideRecipe,
  newSeed: number,
  options: { targetRegion?: BodyRegionId; allowAsymmetry?: boolean } = {},
): BodyGuideRecipe {
  const safeSeed = Math.max(0, Math.min(2_147_483_647, Math.floor(newSeed)));
  const draft = structuredClone(recipe);
  draft.seed = safeSeed;

  const ids = options.targetRegion ? [options.targetRegion] : (BODY_REGION_IDS.filter((id) => Boolean(draft.regions[id])) as BodyRegionId[]);
  for (const id of ids) {
    if (!options.allowAsymmetry && id.endsWith('.R') && !options.targetRegion) continue;
    const reg = draft.regions[id];
    if (!reg || reg.locked) continue;

    const rng = mulberry32(safeSeed ^ hashString(id));
    for (let i = 0; i < reg.sections.length; i++) {
      const sec = reg.sections[i];
      const wFactor = 0.88 + rng() * 0.24;
      const dFactor = 0.88 + rng() * 0.24;
      sec.widthRatio = Number(Math.max(0.35, Math.min(2.4, sec.widthRatio * wFactor)).toFixed(3));
      sec.depthRatio = Number(Math.max(0.35, Math.min(2.4, sec.depthRatio * dFactor)).toFixed(3));
    }

    if (!options.allowAsymmetry && id.endsWith('.L')) {
      const pairedId = mirrorSideId(id);
      const paired = draft.regions[pairedId];
      if (paired && !paired.locked) {
        draft.regions[pairedId] = mirrorRegionRecipe(reg, pairedId);
      }
    }
  }

  const parsed = bodyGuideRecipeSchema.safeParse(draft);
  return parsed.success ? parsed.data : recipe;
}

export interface FullCharacterPreset {
  id: string;
  label: string;
  proportions: CharacterProjectV1['proportions'];
  proceduralBody: CharacterProjectV1['proceduralBody'];
  material: CharacterProjectV1['material'];
  faceMask: CharacterProjectV1['faceMask'];
  parts: CharacterProjectV1['parts'];
}

/**
 * Authored reference-inspired character preset ("Crimson Academy"):
 * sleek black bangs + crimson streak + long layered hair, white blouse + red chest bow,
 * high-waisted burgundy corset & flared pleated miniskirt, bare thighs/knees, knee-high black boots.
 */
export function createCrimsonAcademyPreset(): FullCharacterPreset {
  const plain = createPlainFigureRecipe();
  const body = structuredClone(plain);
  body.id = 'crimson_academy_v1';
  body.starter = 'custom';
  body.seed = 404;

  // Refine base silhouette toward slender feminine proportions
  for (const reg of Object.values(body.regions)) {
    if (!reg) continue;
    reg.profileId = 'custom';
    reg.creaseAngleDeg = 46;
  }
  body.regions.waist!.sections[1].widthRatio = 0.72;
  body.regions.waist!.sections[1].depthRatio = 0.80;
  body.regions.chest!.sections[1].widthRatio = 1.02;
  body.regions.chest!.sections[1].depthRatio = 1.06;
  body.regions.chest!.sections[1].offsetV = 0.08;

  // Clear default arm overlays and omit horizontal shoulder blocks (upperArm starts smoothly inside chest)
  body.regions['lowerArm.L']!.overlays = [];
  body.regions['lowerArm.R']!.overlays = [];
  delete body.regions['shoulder.L'];
  delete body.regions['shoulder.R'];
  body.regions['upperArm.L']!.capStart = 'poleFree';
  body.regions['upperArm.R']!.capStart = 'poleFree';
  body.regions['upperArm.L']!.sections[0].widthRatio = 0.86;
  body.regions['upperArm.R']!.sections[0].widthRatio = 0.86;

  // 1. White blouse torso + collar + crimson ribbon bow + gold pin
  body.regions.neck!.overlays.push({
    id: 'blouse_collar',
    type: 'cuff',
    visible: true,
    tStart: 0.04,
    tEnd: 0.42,
    clearance: 0.006,
    thickness: 0.010,
    motif: 'solid',
    valueA: '#f4f2f7',
    valueB: '#dcd9e2',
    motifScale: 4,
    seed: 1,
    addonShape: 'collar',
    angleDeg: 0,
    curl: 0,
    taper: 0.45,
  });

  body.regions.chest!.overlays.push(
    {
      id: 'blouse_bodice',
      type: 'shell',
      visible: true,
      tStart: 0.02,
      tEnd: 0.98,
      clearance: 0.007,
      thickness: 0.008,
      motif: 'solid',
      valueA: '#f2f0f5',
      valueB: '#dcd8e2',
      motifScale: 6,
      seed: 2,
      addonShape: 'collar',
      angleDeg: 0,
      curl: 0,
      taper: 0.3,
    },
    {
      id: 'bow_tail_L',
      type: 'addon',
      visible: true,
      tStart: 0.72,
      tEnd: 0.94,
      clearance: 0.011,
      thickness: 0.024,
      motif: 'solid',
      valueA: '#a61924',
      valueB: '#6d1018',
      motifScale: 4,
      seed: 3,
      addonShape: 'fin',
      angleDeg: 72,
      curl: -1.45,
      taper: 0.95,
    },
    {
      id: 'bow_tail_R',
      type: 'addon',
      visible: true,
      tStart: 0.72,
      tEnd: 0.94,
      clearance: 0.011,
      thickness: 0.024,
      motif: 'solid',
      valueA: '#a61924',
      valueB: '#6d1018',
      motifScale: 4,
      seed: 4,
      addonShape: 'fin',
      angleDeg: 108,
      curl: -1.45,
      taper: 0.95,
    },
    {
      id: 'bow_pin',
      type: 'addon',
      visible: true,
      tStart: 0.84,
      tEnd: 0.95,
      clearance: 0.011,
      thickness: 0.011,
      motif: 'solid',
      valueA: '#d4a341',
      valueB: '#f3d078',
      motifScale: 4,
      seed: 5,
      addonShape: 'spike',
      angleDeg: 90,
      curl: 0,
      taper: 0.5,
    },
  );

  // 2. Blouse waist + high-waisted burgundy corset belt with buckle band
  body.regions.waist!.overlays.push(
    {
      id: 'blouse_waist',
      type: 'shell',
      visible: true,
      tStart: 0.42,
      tEnd: 0.99,
      clearance: 0.007,
      thickness: 0.008,
      motif: 'solid',
      valueA: '#f2f0f5',
      valueB: '#dcd8e2',
      motifScale: 4,
      seed: 6,
      addonShape: 'collar',
      angleDeg: 0,
      curl: 0,
      taper: 0.3,
    },
    {
      id: 'corset_belt',
      type: 'shell',
      visible: true,
      tStart: 0.02,
      tEnd: 0.48,
      clearance: 0.011,
      thickness: 0.010,
      motif: 'stripe',
      valueA: '#4f1b24',
      valueB: '#261a1e',
      motifScale: 2.5,
      seed: 7,
      addonShape: 'collar',
      angleDeg: 0,
      curl: 0,
      taper: 0.3,
    },
  );

  // 3. Flared pleated burgundy miniskirt on pelvis (bridging cleanly up into corset belt)
  body.regions.pelvis!.overlays.push({
    id: 'pleated_skirt',
    type: 'cuff',
    visible: true,
    tStart: 0.08,
    tEnd: 0.98,
    clearance: 0.013,
    thickness: 0.014,
    motif: 'stripe',
    valueA: '#5c202a',
    valueB: '#3e121a',
    motifScale: 16,
    seed: 8,
    addonShape: 'collar',
    angleDeg: 0,
    curl: 0,
    taper: 1.25,
  });

  // 4. White blouse sleeves + ruffled wrist cuffs
  for (const side of ['L', 'R'] as const) {
    body.regions[`upperArm.${side}`]!.overlays.push({
      id: `blouse_upper_${side}`,
      type: 'shell',
      visible: true,
      tStart: 0.02,
      tEnd: 0.98,
      clearance: 0.006,
      thickness: 0.007,
      motif: 'solid',
      valueA: '#f3f1f6',
      valueB: '#dedae4',
      motifScale: 4,
      seed: 10,
      addonShape: 'collar',
      angleDeg: 0,
      curl: 0,
      taper: 0.3,
    });
    body.regions[`lowerArm.${side}`]!.overlays.push(
      {
        id: `blouse_forearm_${side}`,
        type: 'shell',
        visible: true,
        tStart: 0.02,
        tEnd: 0.78,
        clearance: 0.007,
        thickness: 0.008,
        motif: 'solid',
        valueA: '#f3f1f6',
        valueB: '#dedae4',
        motifScale: 4,
        seed: 11,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.3,
      },
      {
        id: `blouse_ruffle_cuff_${side}`,
        type: 'cuff',
        visible: true,
        tStart: 0.78,
        tEnd: 0.96,
        clearance: 0.008,
        thickness: 0.011,
        motif: 'solid',
        valueA: '#f9f8fb',
        valueB: '#e5e2eb',
        motifScale: 4,
        seed: 12,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.85,
      },
    );

    // 5. Knee-high black lace-up boots (leaving knees t=0..0.14 bare skin)
    body.regions[`lowerLeg.${side}`]!.overlays.push(
      {
        id: `boot_shaft_${side}`,
        type: 'shell',
        visible: true,
        tStart: 0.08,
        tEnd: 0.99,
        clearance: 0.006,
        thickness: 0.009,
        motif: 'stripe',
        valueA: '#15161c',
        valueB: '#282c36',
        motifScale: 11,
        seed: 13,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.25,
      },
      {
        id: `boot_collar_${side}`,
        type: 'cuff',
        visible: true,
        tStart: 0.08,
        tEnd: 0.19,
        clearance: 0.008,
        thickness: 0.009,
        motif: 'solid',
        valueA: '#1c1e26',
        valueB: '#2f3440',
        motifScale: 4,
        seed: 14,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0,
        taper: 0.35,
      },
    );
    body.regions[`foot.${side}`]!.overlays.push({
      id: `boot_foot_${side}`,
      type: 'shell',
      visible: true,
      tStart: 0.0,
      tEnd: 1.0,
      clearance: 0.014,
      thickness: 0.012,
      motif: 'solid',
      valueA: '#14151b',
      valueB: '#252832',
      motifScale: 4,
      seed: 15,
      addonShape: 'collar',
      angleDeg: 0,
      curl: 0,
      taper: 0.3,
    });
  }

  // 6. Authored dynamic long black hair with full bangs, crimson streak, and warm chestnut tips
  const makeGuide = (
    id: string,
    azimuth: number,
    elevation: number,
    points: Array<[number, number, number]>,
    opts: Partial<HairGuide> = {},
  ): HairGuide => ({
    id,
    root: { azimuth, elevation },
    points,
    section: 'ribbon',
    width: 0.28,
    thickness: 0.55,
    taper: 0.6,
    twist: 0,
    form: 'soft',
    group: 0,
    color: '#16141b',
    visible: true,
    ...opts,
  });

  const hairRecipe: HairRecipe = hairRecipeSchema.parse({
    version: 1,
    scalp: 'dojo-head-v1',
    id: 'crimson_academy_hair_v1',
    seed: 404,
    coverage: {
      enabled: true,
      part: 0.03,
      frontHem: 0.34,
      backHem: -0.95,
      volume: 1.24,
    },
    guides: [
      // Full forehead bangs
      makeGuide('bang_c', 0, 68, [[0, -0.36, 0.26], [0.02, -0.78, 0.24]], { width: 0.34, group: 0 }),
      makeGuide('bang_l1', 18, 67, [[0.06, -0.38, 0.24], [0.10, -0.80, 0.21]], { width: 0.30, group: 0 }),
      makeGuide('bang_r1', -18, 67, [[-0.06, -0.38, 0.24], [-0.10, -0.80, 0.21]], { width: 0.30, group: 0 }),
      makeGuide('bang_l2', 36, 62, [[0.14, -0.44, 0.20], [0.18, -0.92, 0.16]], { width: 0.28, group: 0 }),
      makeGuide('bang_r2', -36, 62, [[-0.14, -0.44, 0.20], [-0.18, -0.92, 0.16]], { width: 0.28, group: 0 }),
      // Single crimson hair streak on upper-left bangs
      makeGuide('crimson_streak', 24, 68, [[0.08, -0.34, 0.28], [0.11, -0.70, 0.26]], {
        width: 0.11,
        thickness: 0.5,
        color: '#c91c28',
        group: 0,
      }),
      // Chest-length face-framing side locks (L/R)
      makeGuide('cheek_L', 58, 44, [[0.28, -0.95, 0.18], [0.44, -2.25, 0.22], [0.24, -3.55, 0.34]], {
        width: 0.28,
        taper: 0.55,
        group: 1,
      }),
      makeGuide('cheek_R', -58, 44, [[-0.28, -0.95, 0.18], [-0.44, -2.25, 0.22], [-0.24, -3.55, 0.34]], {
        width: 0.28,
        taper: 0.55,
        group: 1,
      }),
      // Warm auburn/chestnut under-locks peeking behind shoulder locks
      makeGuide('under_L', 86, 38, [[0.52, -1.10, 0.04], [0.85, -2.65, 0.06], [1.18, -3.95, 0.18]], {
        width: 0.32,
        taper: 0.5,
        color: '#572522',
        group: 1,
      }),
      makeGuide('under_R', -86, 38, [[-0.52, -1.10, 0.04], [-0.85, -2.65, 0.06], [-1.18, -3.95, 0.18]], {
        width: 0.32,
        taper: 0.5,
        color: '#572522',
        group: 1,
      }),
      // Long flowing back veil cascading past shoulders to mid-back/waist
      makeGuide('back_L1', 108, 44, [[0.46, -1.15, -0.14], [0.82, -2.85, -0.18], [1.10, -3.95, -0.02]], {
        width: 0.44,
        taper: 0.48,
        group: 2,
      }),
      makeGuide('back_R1', -108, 44, [[-0.46, -1.15, -0.14], [-0.82, -2.85, -0.18], [-1.10, -3.95, -0.02]], {
        width: 0.44,
        taper: 0.48,
        group: 2,
      }),
      makeGuide('back_L2', 142, 46, [[0.32, -1.20, -0.26], [0.56, -2.95, -0.34], [0.76, -3.98, -0.24]], {
        width: 0.48,
        taper: 0.48,
        group: 2,
      }),
      makeGuide('back_R2', -142, 46, [[-0.32, -1.20, -0.26], [-0.56, -2.95, -0.34], [-0.76, -3.98, -0.24]], {
        width: 0.48,
        taper: 0.48,
        group: 2,
      }),
      makeGuide('back_center', 180, 46, [[0, -1.25, -0.30], [0, -3.0, -0.38], [0, -3.99, -0.32]], {
        width: 0.52,
        taper: 0.48,
        group: 2,
      }),
    ],
  });

  const proportions = ProportionsSchema.parse({
    height: 1.0,
    bulk: 0.92,
    shoulderWidth: 0.88,
    headScale: 0.96,
    torsoLength: 0.96,
    armLength: 0.98,
    legLength: 1.07,
    hipWidth: 1.04,
    torsoBulk: 0.90,
    armThickness: 0.76,
    legThickness: 0.86,
    handScale: 0.86,
    footScale: 0.94,
  });

  const material = MaterialStyleSchema.parse({
    preset: 'noir_ps1',
    primaryColor: '#edd4ca', // Fair skin tone (face, neck, hands, thighs, knees)
    secondaryColor: '#f1eff4', // Crisp blouse base
    accentColor: '#9e1c26', // Crimson ribbon accent
    rimColor: '#fde8e8',
    rimIntensity: 0.55,
    outlineColor: '#161219',
    outlineWidth: 0.011,
    toonBands: 3,
    flatShading: false,
    ps1Snap: 0,
  });

  const proceduralBody = CharacterProjectV1Schema.parse({
    buildMode: 'procedural',
    proceduralBody: {
      topology: 'segmented',
      detail: 'isometric',
      profile: 'hourglass',
      face: 'eyes',
      hair: 'authored',
      hairRecipe,
      guideRecipe: bodyGuideRecipeSchema.parse(body),
      headRecipe: animeHeroineHeadRecipe(),
    },
  }).proceduralBody;

  return {
    id: 'crimson_academy',
    label: 'Crimson Academy (Ref)',
    proportions,
    proceduralBody,
    material,
    faceMask: CharacterProjectV1Schema.parse({
      faceMask: {
        presetId: 'glowing_eyes',
        color: '#b02a36',
        emissiveIntensity: 1.05,
        scale: 1.05,
        offsetY: 0.005,
        tilt: 0,
      },
    }).faceMask,
    parts: { weapon: 'weapon/none' },
  };
}

/**
 * Smooth 8-gon cross-section with a fuller anterior plane (+y) and tapered posterior spine (-y)
 * for organic chest and neck transitions on Regular Human.
 */
function makeRegularHumanTorsoPolygon(): Array<{ x: number; y: number }> {
  return [
    { x: 0.98, y: 0.12 },
    { x: 0.72, y: 0.74 },
    { x: 0.0, y: 0.96 },
    { x: -0.72, y: 0.74 },
    { x: -0.98, y: 0.12 },
    { x: -0.76, y: -0.64 },
    { x: 0.0, y: -0.94 },
    { x: 0.76, y: -0.64 },
  ];
}

/**
 * Smooth 10-gon oval cross-section for the neck and deltoid/upper-arm column
 * so curved anatomical transitions shade cleanly without stovepipe faceting.
 */
function makeRegularHumanOvalPolygon(sides = 10, backFullness = 0.96): Array<{ x: number; y: number }> {
  return Array.from({ length: sides }, (_, i) => {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    const x = Math.cos(a);
    const rawY = Math.sin(a);
    const y = rawY < 0 ? rawY * backFullness : rawY;
    return { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) };
  });
}

/**
 * Dedicated Regular Human body recipe derived from Jumper_06.blend + Wrench_Female_Base_01.blend
 * neutral torso/neck/deltoid transitions. Preserves pelvis, waist, legs, feet, forearm, and hand
 * while refining chest collar slope, neck trapezius/cervical taper, shoulder deltoid bridge,
 * and upper-arm continuity for both rest and raised-arm poses.
 */
export function createRegularHumanBodyRecipe(): BodyGuideRecipe {
  const base = structuredClone(createPlainFigureRecipe());
  const torsoPoly = makeRegularHumanTorsoPolygon();
  const neckPoly = makeRegularHumanOvalPolygon(10, 0.94);
  const shoulderPoly = makeRegularHumanOvalPolygon(10, 0.96);
  const armPoly = makeRegularHumanOvalPolygon(10, 0.96);

  // Chest: sloped clavicle/trapezius shelf that hands off cleanly into neck, shoulders, and waist
  base.regions.chest = {
    ...base.regions.chest!,
    creaseAngleDeg: 56,
    sections: [
      { id: 'rib_lower', t: 0, widthRatio: 0.78, depthRatio: 0.92, offsetU: 0, offsetV: 0.05, rollDeg: 0, bevel: 0, polygon: torsoPoly, creaseEdges: [] },
      { id: 'sternum', t: 0.40, widthRatio: 1.04, depthRatio: 1.15, offsetU: 0, offsetV: 0.10, rollDeg: 0, bevel: 0, polygon: torsoPoly, creaseEdges: [] },
      { id: 'pectoral_upper', t: 0.68, widthRatio: 1.18, depthRatio: 1.06, offsetU: 0, offsetV: 0.04, rollDeg: 0, bevel: 0, polygon: torsoPoly, creaseEdges: [] },
      { id: 'clavicle_slope', t: 0.88, widthRatio: 1.08, depthRatio: 0.90, offsetU: 0, offsetV: -0.02, rollDeg: 0, bevel: 0, polygon: torsoPoly, creaseEdges: [] },
      { id: 'collar_top', t: 1, widthRatio: 0.78, depthRatio: 0.80, offsetU: 0, offsetV: -0.04, rollDeg: 0, bevel: 0, polygon: torsoPoly, creaseEdges: [] },
    ],
  };

  // Neck: organic 5-section trapezius flare -> slender mid-column -> gentle forward cervical tilt into skull base
  base.regions.neck = {
    ...base.regions.neck!,
    creaseAngleDeg: 68,
    sections: [
      { id: 'trapezius_root', t: 0, widthRatio: 1.62, depthRatio: 1.18, offsetU: 0, offsetV: -0.05, rollDeg: 0, bevel: 0, polygon: neckPoly, creaseEdges: [] },
      { id: 'clavicle_flare', t: 0.22, widthRatio: 1.18, depthRatio: 1.02, offsetU: 0, offsetV: -0.03, rollDeg: 0, bevel: 0, polygon: neckPoly, creaseEdges: [] },
      { id: 'neck_waist', t: 0.48, widthRatio: 0.80, depthRatio: 0.86, offsetU: 0, offsetV: -0.01, rollDeg: 0, bevel: 0, polygon: neckPoly, creaseEdges: [] },
      { id: 'upper_throat', t: 0.72, widthRatio: 0.84, depthRatio: 0.94, offsetU: 0, offsetV: 0.02, rollDeg: 0, bevel: 0, polygon: neckPoly, creaseEdges: [] },
      { id: 'jaw_seat', t: 1, widthRatio: 0.88, depthRatio: 0.98, offsetU: 0, offsetV: 0.04, rollDeg: 0, bevel: 0, polygon: neckPoly, creaseEdges: [] },
    ],
  };

  // Shoulder.L: smooth clavicle/trapezius bridge sloping gently down (+u is down in shoulder.L frame)
  // into a rounded acromion/socket core that nests cleanly inside the upperArm deltoid crown
  const shoulderL: BodyRegionRecipe = {
    ...base.regions['shoulder.L']!,
    creaseAngleDeg: 64,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    sections: [
      { id: 'clavicle_root', t: 0, widthRatio: 0.88, depthRatio: 0.94, offsetU: 0.14, offsetV: -0.02, rollDeg: 0, bevel: 0, polygon: shoulderPoly, creaseEdges: [] },
      { id: 'trapezius_mid', t: 0.36, widthRatio: 0.86, depthRatio: 0.94, offsetU: 0.11, offsetV: 0.0, rollDeg: 0, bevel: 0, polygon: shoulderPoly, creaseEdges: [] },
      { id: 'acromion_blend', t: 0.72, widthRatio: 0.82, depthRatio: 0.90, offsetU: 0.10, offsetV: 0.0, rollDeg: 0, bevel: 0, polygon: shoulderPoly, creaseEdges: [] },
      { id: 'deltoid_socket', t: 0.92, widthRatio: 0.76, depthRatio: 0.84, offsetU: 0.12, offsetV: 0.0, rollDeg: 0, bevel: 0, polygon: shoulderPoly, creaseEdges: [] },
      { id: 'deltoid_tip', t: 1, widthRatio: 0.66, depthRatio: 0.74, offsetU: 0.14, offsetV: 0.0, rollDeg: 0, bevel: 0, polygon: shoulderPoly, creaseEdges: [] },
    ],
    overlays: [],
  };

  // UpperArm.L: rounded deltoid crown (+u is medial/inward in upperArm.L frame) that wraps the shoulder
  // pivot cleanly in both rest and raised-arm poses, then tapers naturally into bicep and elbow
  const upperArmL: BodyRegionRecipe = {
    ...base.regions['upperArm.L']!,
    creaseAngleDeg: 62,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    sections: [
      { id: 'deltoid_crown', t: 0, widthRatio: 0.72, depthRatio: 0.75, offsetU: 0.08, offsetV: 0.0, rollDeg: 0, bevel: 0, polygon: armPoly, creaseEdges: [] },
      { id: 'deltoid_upper', t: 0.08, widthRatio: 0.76, depthRatio: 0.78, offsetU: 0.06, offsetV: 0.01, rollDeg: 0, bevel: 0, polygon: armPoly, creaseEdges: [] },
      { id: 'deltoid_cap', t: 0.22, widthRatio: 0.78, depthRatio: 0.80, offsetU: 0.03, offsetV: 0.02, rollDeg: 0, bevel: 0, polygon: armPoly, creaseEdges: [] },
      { id: 'bicep_mid', t: 0.58, widthRatio: 0.76, depthRatio: 0.78, offsetU: 0.0, offsetV: 0.02, rollDeg: 0, bevel: 0, polygon: armPoly, creaseEdges: [] },
      { id: 'elbow_top', t: 1, widthRatio: 0.82, depthRatio: 0.82, offsetU: 0.0, offsetV: -0.03, rollDeg: 0, bevel: 0, polygon: armPoly, creaseEdges: [] },
    ],
    overlays: [],
  };

  base.regions['shoulder.L'] = shoulderL;
  base.regions['shoulder.R'] = mirrorRegionRecipe(shoulderL, 'shoulder.R');
  base.regions['upperArm.L'] = upperArmL;
  base.regions['upperArm.R'] = mirrorRegionRecipe(upperArmL, 'upperArm.R');

  return bodyGuideRecipeSchema.parse(base);
}

/**
 * Regular Human V1 starter fitted to Jumper_06.blend + BlenderNext neutral parts:
 * segmented low-poly human body, separate face controls, one editable bob hairstyle,
 * and clean neutral proportions (no baked meshes, no pre-attached outfit).
 */
export function createRegularHumanPreset(): FullCharacterPreset {
  const guideRecipe = createRegularHumanBodyRecipe();
  const headRecipe = neutralHumanHeadRecipe();
  const hairRecipe = createRegularHumanHairRecipe();
  const proportions = ProportionsSchema.parse({
    height: 1.0,
    bulk: 0.96,
    shoulderWidth: 0.98,
    headScale: 1.0,
    torsoLength: 1.0,
    armLength: 1.0,
    legLength: 1.0,
    hipWidth: 1.0,
    torsoBulk: 0.96,
    armThickness: 0.94,
    legThickness: 0.96,
    handScale: 0.95,
    footScale: 0.96,
  });
  const material = MaterialStyleSchema.parse({
    preset: 'noir_ps1',
    primaryColor: '#e8cfc2',
    secondaryColor: '#3f4756',
    accentColor: '#38bdf8',
    rimColor: '#93c5fd',
    rimIntensity: 0.55,
    outlineColor: '#09090b',
    outlineWidth: 0.012,
    toonBands: 3,
    flatShading: true,
    ps1Snap: 0.0,
  });
  const proceduralBody = CharacterProjectV1Schema.parse({
    buildMode: 'procedural',
    proceduralBody: {
      topology: 'segmented',
      detail: 'isometric',
      profile: 'neutral',
      face: 'eyes',
      hair: 'authored',
      hairRecipe,
      guideRecipe,
      headRecipe,
    },
  }).proceduralBody;

  return {
    id: 'regular_human_v1',
    label: 'Regular Human',
    proportions,
    proceduralBody,
    material,
    faceMask: CharacterProjectV1Schema.parse({
      faceMask: {
        presetId: 'glowing_eyes',
        color: '#2b3346',
        emissiveIntensity: 0.35,
        scale: 1.0,
        offsetY: 0.01,
        tilt: 0,
      },
    }).faceMask,
    parts: { weapon: 'weapon/none' },
  };
}

/**
 * Smooth 10-gon chest/ribcage cross-section for Elegant Human: fuller anterior chest contour,
 * gently rounded scapular/thoracic back plane, and soft lateral taper without blocky shield facets.
 */
function makeElegantTorsoPolygon(): Array<{ x: number; y: number }> {
  return [
    { x: 0.98, y: 0.08 },
    { x: 0.80, y: 0.66 },
    { x: 0.34, y: 0.96 },
    { x: -0.34, y: 0.96 },
    { x: -0.80, y: 0.66 },
    { x: -0.98, y: 0.08 },
    { x: -0.82, y: -0.60 },
    { x: -0.36, y: -0.94 },
    { x: 0.36, y: -0.94 },
    { x: 0.82, y: -0.60 },
  ];
}

/**
 * Smooth 10-gon waist cross-section for Elegant Human: sleek anterior abdomen with a
 * softly contoured lumbar posterior plane so the lower-back hollow reads cleanly in profile.
 */
function makeElegantWaistPolygon(): Array<{ x: number; y: number }> {
  return [
    { x: 0.98, y: 0.08 },
    { x: 0.80, y: 0.62 },
    { x: 0.34, y: 0.92 },
    { x: -0.34, y: 0.92 },
    { x: -0.80, y: 0.62 },
    { x: -0.98, y: 0.08 },
    { x: -0.82, y: -0.54 },
    { x: -0.36, y: -0.86 },
    { x: 0.36, y: -0.86 },
    { x: 0.82, y: -0.54 },
  ];
}

/**
 * Smooth 10-gon pelvis cross-section for Elegant Human: softly rounded lateral hips,
 * gently tucked anterior lower abdomen/pelvis, and fuller rounded gluteal contour.
 */
function makeElegantPelvisPolygon(): Array<{ x: number; y: number }> {
  return [
    { x: 0.99, y: 0.02 },
    { x: 0.82, y: 0.56 },
    { x: 0.36, y: 0.84 },
    { x: -0.36, y: 0.84 },
    { x: -0.82, y: 0.56 },
    { x: -0.99, y: 0.02 },
    { x: -0.84, y: -0.64 },
    { x: -0.38, y: -1.02 },
    { x: 0.38, y: -1.02 },
    { x: 0.84, y: -0.64 },
  ];
}

/**
 * Dedicated Elegant Human body recipe targeting mature ~7.5–8 heads adult proportions:
 * natural cervical-thoracic-lumbar-sacral spinal curvature, sculpted ribcage depth and chest profile,
 * defined natural waist with lumbar hollow, rounded pelvis and gluteal volume, smooth hip-to-thigh
 * transitions, and relaxed standing limb alignment.
 * Preserves Plain Figure and Regular Human recipes completely untouched.
 */
export function createElegantHumanBodyRecipe(): BodyGuideRecipe {
  const base = structuredClone(createPlainFigureRecipe());
  base.id = 'elegant_human_v1';
  base.starter = 'custom';
  base.seed = 202;

  const torsoPoly = makeElegantTorsoPolygon();
  const waistPoly = makeElegantWaistPolygon();
  const pelvisPoly = makeElegantPelvisPolygon();
  const neckPoly = makeRegularHumanOvalPolygon(10, 0.94);
  const shoulderPoly = makeRegularHumanOvalPolygon(10, 0.95);
  const limbPoly = makeRegularHumanOvalPolygon(10, 0.96);
  const handPoly = makePolygonPreset('wedge');
  const footPoly = makePolygonPreset('boot');

  // Pelvis: natural anterior tilt, fuller rounded gluteal volume, and smooth subgluteal/sacrum transitions
  base.regions.pelvis = {
    ...base.regions.pelvis!,
    profileId: 'custom',
    creaseAngleDeg: 64,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    sections: [
      { id: 'pelvic_floor', t: 0, widthRatio: 0.82, depthRatio: 0.94, offsetU: 0, offsetV: -0.08, rollDeg: 0, bevel: 0, polygon: pelvisPoly, creaseEdges: [] },
      { id: 'subgluteal', t: 0.16, widthRatio: 1.12, depthRatio: 1.18, offsetU: 0, offsetV: -0.11, rollDeg: 0, bevel: 0, polygon: pelvisPoly, creaseEdges: [] },
      { id: 'glute_peak', t: 0.38, widthRatio: 1.22, depthRatio: 1.28, offsetU: 0, offsetV: -0.11, rollDeg: 0, bevel: 0, polygon: pelvisPoly, creaseEdges: [] },
      { id: 'hip_full', t: 0.58, widthRatio: 1.24, depthRatio: 1.20, offsetU: 0, offsetV: -0.08, rollDeg: 0, bevel: 0, polygon: pelvisPoly, creaseEdges: [] },
      { id: 'sacrum_slope', t: 0.80, widthRatio: 1.04, depthRatio: 1.00, offsetU: 0, offsetV: 0.01, rollDeg: 0, bevel: 0, polygon: pelvisPoly, creaseEdges: [] },
      { id: 'waist_seat', t: 1, widthRatio: 0.86, depthRatio: 0.88, offsetU: 0, offsetV: 0.08, rollDeg: 0, bevel: 0, polygon: pelvisPoly, creaseEdges: [] },
    ],
    overlays: [],
  };

  // Waist: clearly defined natural waist with anatomical lumbar lordosis sweeping from sacrum to lower ribs
  base.regions.waist = {
    ...base.regions.waist!,
    profileId: 'custom',
    creaseAngleDeg: 62,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    sections: [
      { id: 'hip_blend', t: 0, widthRatio: 1.04, depthRatio: 1.12, offsetU: 0, offsetV: 0.00, rollDeg: 0, bevel: 0, polygon: waistPoly, creaseEdges: [] },
      { id: 'lower_lumbar', t: 0.24, widthRatio: 0.82, depthRatio: 0.90, offsetU: 0, offsetV: 0.18, rollDeg: 0, bevel: 0, polygon: waistPoly, creaseEdges: [] },
      { id: 'natural_waist', t: 0.48, widthRatio: 0.72, depthRatio: 0.84, offsetU: 0, offsetV: 0.28, rollDeg: 0, bevel: 0, polygon: waistPoly, creaseEdges: [] },
      { id: 'lower_ribs', t: 0.76, widthRatio: 0.78, depthRatio: 0.94, offsetU: 0, offsetV: 0.16, rollDeg: 0, bevel: 0, polygon: waistPoly, creaseEdges: [] },
      { id: 'rib_blend', t: 1, widthRatio: 0.80, depthRatio: 1.04, offsetU: 0, offsetV: 0.04, rollDeg: 0, bevel: 0, polygon: waistPoly, creaseEdges: [] },
    ],
    overlays: [],
  };

  // Chest: full anatomical ribcage depth, rounded bust profile (two-ring apex), and gentle thoracic kyphosis
  // aligned with Fitted Top sample rings (t=0.08, 0.50, chestTEnd) for clean clothing clearance
  base.regions.chest = {
    ...base.regions.chest!,
    profileId: 'custom',
    creaseAngleDeg: 60,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    sections: [
      { id: 'rib_lower', t: 0, widthRatio: 0.80, depthRatio: 0.94, offsetU: 0, offsetV: 0.06, rollDeg: 0, bevel: 0, polygon: torsoPoly, creaseEdges: [] },
      { id: 'underbust', t: 0.22, widthRatio: 0.91, depthRatio: 1.06, offsetU: 0, offsetV: 0.08, rollDeg: 0, bevel: 0, polygon: torsoPoly, creaseEdges: [] },
      { id: 'bust_lower', t: 0.38, widthRatio: 1.00, depthRatio: 1.22, offsetU: 0, offsetV: 0.10, rollDeg: 0, bevel: 0, polygon: torsoPoly, creaseEdges: [] },
      { id: 'bust_apex', t: 0.52, widthRatio: 1.05, depthRatio: 1.28, offsetU: 0, offsetV: 0.09, rollDeg: 0, bevel: 0, polygon: torsoPoly, creaseEdges: [] },
      { id: 'upper_chest', t: 0.70, widthRatio: 1.06, depthRatio: 1.16, offsetU: 0, offsetV: -0.02, rollDeg: 0, bevel: 0, polygon: torsoPoly, creaseEdges: [] },
      { id: 'clavicle_slope', t: 0.86, widthRatio: 1.04, depthRatio: 0.98, offsetU: 0, offsetV: -0.06, rollDeg: 0, bevel: 0, polygon: torsoPoly, creaseEdges: [] },
      { id: 'collar_top', t: 1, widthRatio: 0.84, depthRatio: 0.86, offsetU: 0, offsetV: -0.06, rollDeg: 0, bevel: 0, polygon: torsoPoly, creaseEdges: [] },
    ],
    overlays: [],
  };

  // Neck: shorter visual throat with graceful trapezius rise tucked cleanly inside top neckline
  base.regions.neck = {
    ...base.regions.neck!,
    profileId: 'custom',
    creaseAngleDeg: 68,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    sections: [
      { id: 'trapezius_root', t: 0, widthRatio: 1.66, depthRatio: 1.00, offsetU: 0, offsetV: -0.05, rollDeg: 0, bevel: 0, polygon: neckPoly, creaseEdges: [] },
      { id: 'clavicle_flare', t: 0.28, widthRatio: 1.18, depthRatio: 0.96, offsetU: 0, offsetV: -0.02, rollDeg: 0, bevel: 0, polygon: neckPoly, creaseEdges: [] },
      { id: 'neck_waist', t: 0.54, widthRatio: 0.78, depthRatio: 0.84, offsetU: 0, offsetV: 0.02, rollDeg: 0, bevel: 0, polygon: neckPoly, creaseEdges: [] },
      { id: 'upper_throat', t: 0.78, widthRatio: 0.82, depthRatio: 0.92, offsetU: 0, offsetV: 0.06, rollDeg: 0, bevel: 0, polygon: neckPoly, creaseEdges: [] },
      { id: 'jaw_seat', t: 1, widthRatio: 0.86, depthRatio: 0.96, offsetU: 0, offsetV: 0.09, rollDeg: 0, bevel: 0, polygon: neckPoly, creaseEdges: [] },
    ],
    overlays: [],
  };

  // Shoulder.L: gently sloped clavicle-to-acromion line seated slightly back on the thoracic plane (+u is down)
  const shoulderL: BodyRegionRecipe = {
    ...base.regions['shoulder.L']!,
    profileId: 'custom',
    creaseAngleDeg: 64,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    sections: [
      { id: 'clavicle_root', t: 0, widthRatio: 0.86, depthRatio: 0.90, offsetU: 0.07, offsetV: -0.08, rollDeg: 0, bevel: 0, polygon: shoulderPoly, creaseEdges: [] },
      { id: 'trapezius_mid', t: 0.38, widthRatio: 0.83, depthRatio: 0.88, offsetU: 0.09, offsetV: -0.07, rollDeg: 0, bevel: 0, polygon: shoulderPoly, creaseEdges: [] },
      { id: 'acromion_blend', t: 0.74, widthRatio: 0.78, depthRatio: 0.84, offsetU: 0.11, offsetV: -0.06, rollDeg: 0, bevel: 0, polygon: shoulderPoly, creaseEdges: [] },
      { id: 'deltoid_socket', t: 0.92, widthRatio: 0.72, depthRatio: 0.78, offsetU: 0.13, offsetV: -0.06, rollDeg: 0, bevel: 0, polygon: shoulderPoly, creaseEdges: [] },
      { id: 'deltoid_tip', t: 1, widthRatio: 0.64, depthRatio: 0.70, offsetU: 0.15, offsetV: -0.05, rollDeg: 0, bevel: 0, polygon: shoulderPoly, creaseEdges: [] },
    ],
    overlays: [],
  };

  // UpperArm.L: soft deltoid crown with subtle relaxed pullback toward the elbow
  const upperArmL: BodyRegionRecipe = {
    ...base.regions['upperArm.L']!,
    profileId: 'custom',
    creaseAngleDeg: 62,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    sections: [
      { id: 'deltoid_crown', t: 0, widthRatio: 0.74, depthRatio: 0.76, offsetU: 0.07, offsetV: -0.06, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'deltoid_upper', t: 0.10, widthRatio: 0.76, depthRatio: 0.78, offsetU: 0.05, offsetV: -0.05, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'deltoid_cap', t: 0.24, widthRatio: 0.76, depthRatio: 0.78, offsetU: 0.02, offsetV: -0.04, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'bicep_mid', t: 0.60, widthRatio: 0.72, depthRatio: 0.75, offsetU: 0.0, offsetV: -0.10, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'elbow_top', t: 1, widthRatio: 0.76, depthRatio: 0.76, offsetU: 0.0, offsetV: -0.28, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
    ],
    overlays: [],
  };

  // LowerArm.L: relaxed forearm carry sweeping gently forward from elbow to wrist (0.0 at wrist for hand continuity)
  const lowerArmL: BodyRegionRecipe = {
    ...base.regions['lowerArm.L']!,
    profileId: 'custom',
    creaseAngleDeg: 60,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    sections: [
      { id: 'elbow', t: 0, widthRatio: 0.82, depthRatio: 0.80, offsetU: 0.0, offsetV: -0.28, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'brachio', t: 0.22, widthRatio: 0.98, depthRatio: 0.88, offsetU: -0.06, offsetV: -0.14, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'forearm_taper', t: 0.65, widthRatio: 0.78, depthRatio: 0.72, offsetU: 0.0, offsetV: -0.02, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'wrist', t: 1, widthRatio: 0.66, depthRatio: 0.56, offsetU: 0.0, offsetV: 0.0, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
    ],
    overlays: [],
  };

  // Hand.L: slender palm and tapered fingers (preserved unchanged)
  const handL: BodyRegionRecipe = {
    ...base.regions['hand.L']!,
    profileId: 'custom',
    creaseAngleDeg: 46,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    sections: [
      { id: 'wrist_base', t: 0, widthRatio: 0.68, depthRatio: 0.56, offsetU: 0.0, offsetV: 0.0, rollDeg: 0, bevel: 0, polygon: handPoly, creaseEdges: [0, 3] },
      { id: 'knuckle_palm', t: 0.45, widthRatio: 0.92, depthRatio: 0.66, offsetU: 0.0, offsetV: 0.03, rollDeg: 0, bevel: 0, polygon: handPoly, creaseEdges: [0, 3] },
      { id: 'finger_tip', t: 1, widthRatio: 0.58, depthRatio: 0.40, offsetU: 0.0, offsetV: 0.05, rollDeg: 0, bevel: 0, polygon: handPoly, creaseEdges: [0, 3] },
    ],
    overlays: [],
  };

  // UpperLeg.L: smooth subgluteal-to-hamstring seating, gentle quadriceps curve, and relaxed knee transition
  const upperLegL: BodyRegionRecipe = {
    ...base.regions['upperLeg.L']!,
    profileId: 'custom',
    creaseAngleDeg: 62,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    sections: [
      { id: 'hip_root', t: 0, widthRatio: 0.92, depthRatio: 1.08, offsetU: 0.12, offsetV: -0.14, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'trochanter_swell', t: 0.16, widthRatio: 0.98, depthRatio: 1.12, offsetU: 0.04, offsetV: -0.02, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'quad_upper', t: 0.36, widthRatio: 0.96, depthRatio: 1.08, offsetU: 0.0, offsetV: 0.18, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'quad_lower', t: 0.62, widthRatio: 0.87, depthRatio: 0.96, offsetU: 0.0, offsetV: 0.14, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'distal_thigh', t: 0.84, widthRatio: 0.79, depthRatio: 0.86, offsetU: 0.0, offsetV: 0.07, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'knee_hinge', t: 1, widthRatio: 0.76, depthRatio: 0.82, offsetU: 0.0, offsetV: 0.04, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
    ],
    overlays: [],
  };

  // LowerLeg.L: clean knee transition, sculpted gastrocnemius counter-curve, slender Achilles and ankle taper
  const lowerLegL: BodyRegionRecipe = {
    ...base.regions['lowerLeg.L']!,
    profileId: 'custom',
    creaseAngleDeg: 60,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    sections: [
      { id: 'knee_top', t: 0, widthRatio: 0.80, depthRatio: 0.84, offsetU: 0.0, offsetV: 0.04, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'upper_calf', t: 0.16, widthRatio: 0.92, depthRatio: 1.00, offsetU: -0.02, offsetV: -0.14, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'calf_bloom', t: 0.34, widthRatio: 1.04, depthRatio: 1.20, offsetU: -0.02, offsetV: -0.34, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'achilles', t: 0.74, widthRatio: 0.72, depthRatio: 0.78, offsetU: 0.0, offsetV: -0.10, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
      { id: 'ankle', t: 1, widthRatio: 0.64, depthRatio: 0.70, offsetU: -0.02, offsetV: 0.0, rollDeg: 0, bevel: 0, polygon: limbPoly, creaseEdges: [] },
    ],
    overlays: [],
  };

  // Foot.L: refined slender foot aligned to the tapered ankle
  const footL: BodyRegionRecipe = {
    ...base.regions['foot.L']!,
    profileId: 'custom',
    creaseAngleDeg: 36,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    sections: [
      { id: 'heel', t: 0, widthRatio: 0.66, depthRatio: 0.78, offsetU: 0.0, offsetV: 0.02, rollDeg: 0, bevel: 0, polygon: footPoly, creaseEdges: [4, 7] },
      { id: 'arch', t: 0.35, widthRatio: 0.72, depthRatio: 0.82, offsetU: 0.0, offsetV: 0.0, rollDeg: 0, bevel: 0, polygon: footPoly, creaseEdges: [4, 7] },
      { id: 'ball', t: 0.72, widthRatio: 0.88, depthRatio: 0.66, offsetU: 0.0, offsetV: -0.08, rollDeg: 0, bevel: 0, polygon: footPoly, creaseEdges: [4, 7] },
      { id: 'toe', t: 1, widthRatio: 0.62, depthRatio: 0.42, offsetU: 0.0, offsetV: -0.14, rollDeg: 0, bevel: 0, polygon: footPoly, creaseEdges: [4, 7] },
    ],
    overlays: [],
  };

  base.regions['shoulder.L'] = shoulderL;
  base.regions['shoulder.R'] = mirrorRegionRecipe(shoulderL, 'shoulder.R');
  base.regions['upperArm.L'] = upperArmL;
  base.regions['upperArm.R'] = mirrorRegionRecipe(upperArmL, 'upperArm.R');
  base.regions['lowerArm.L'] = lowerArmL;
  base.regions['lowerArm.R'] = mirrorRegionRecipe(lowerArmL, 'lowerArm.R');
  base.regions['hand.L'] = handL;
  base.regions['hand.R'] = mirrorRegionRecipe(handL, 'hand.R');
  base.regions['upperLeg.L'] = upperLegL;
  base.regions['upperLeg.R'] = mirrorRegionRecipe(upperLegL, 'upperLeg.R');
  base.regions['lowerLeg.L'] = lowerLegL;
  base.regions['lowerLeg.R'] = mirrorRegionRecipe(lowerLegL, 'lowerLeg.R');
  base.regions['foot.L'] = footL;
  base.regions['foot.R'] = mirrorRegionRecipe(footL, 'foot.R');

  return bodyGuideRecipeSchema.parse(base);
}

/**
 * Elegant Human V1 preset: mature ~7.5–8 heads tall adult proportions on the shared canonical rig.
 * Reuses the same neutral head, face, hair, and material defaults as Regular Human for honest A/B comparison.
 */
export function createElegantHumanPreset(): FullCharacterPreset {
  const guideRecipe = createElegantHumanBodyRecipe();
  const headRecipe = neutralHumanHeadRecipe();
  const hairRecipe = createRegularHumanHairRecipe();
  const proportions = ProportionsSchema.parse({
    height: 1.0,
    bulk: 0.90,
    shoulderWidth: 0.88,
    headScale: 1.07,
    torsoLength: 0.91,
    armLength: 1.03,
    legLength: 1.09,
    hipWidth: 0.98,
    torsoBulk: 0.92,
    armThickness: 0.84,
    legThickness: 0.88,
    handScale: 0.88,
    footScale: 0.90,
  });
  const material = MaterialStyleSchema.parse({
    preset: 'noir_ps1',
    primaryColor: '#e8cfc2',
    secondaryColor: '#3f4756',
    accentColor: '#38bdf8',
    rimColor: '#93c5fd',
    rimIntensity: 0.55,
    outlineColor: '#09090b',
    outlineWidth: 0.012,
    toonBands: 3,
    flatShading: true,
    ps1Snap: 0.0,
  });
  const proceduralBody = CharacterProjectV1Schema.parse({
    buildMode: 'procedural',
    proceduralBody: {
      topology: 'segmented',
      detail: 'isometric',
      profile: 'neutral',
      face: 'eyes',
      hair: 'authored',
      hairRecipe,
      guideRecipe,
      headRecipe,
    },
  }).proceduralBody;

  return {
    id: 'elegant_human_v1',
    label: 'Elegant Human',
    proportions,
    proceduralBody,
    material,
    faceMask: CharacterProjectV1Schema.parse({
      faceMask: {
        presetId: 'glowing_eyes',
        color: '#2b3346',
        emissiveIntensity: 0.35,
        scale: 1.0,
        offsetY: 0.01,
        tilt: 0,
      },
    }).faceMask,
    parts: { weapon: 'weapon/none' },
  };
}
