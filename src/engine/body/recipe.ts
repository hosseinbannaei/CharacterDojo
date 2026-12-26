import { z } from 'zod';
import { BODY_JOINT_IDS, BODY_REGION_IDS, mirrorSideId, type BodyJointId, type BodyRegionId } from './frames';
import { ensureCCW, isSimplePolygon, mirrorPolygonU, type Vec2 } from './kernel';

export const BODY_LAB_RECIPE_STORAGE_KEY = 'character-dojo.body-lab.recipe.v1';

const SAFE_ID = /^[a-zA-Z0-9_.-]{1,48}$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const finite = (min: number, max: number) => z.number().finite().min(min).max(max);

export function makePolygonPreset(
  preset: 'hexagon' | 'octagon' | 'wedge' | 'shield' | 'oval' | 'boot',
): Vec2[] {
  let pts: Vec2[];
  switch (preset) {
    case 'hexagon':
      pts = Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2;
        return { x: Number(Math.cos(a).toFixed(4)), y: Number(Math.sin(a).toFixed(4)) };
      });
      break;
    case 'octagon':
      pts = Array.from({ length: 8 }, (_, i) => {
        const a = ((i + 0.5) / 8) * Math.PI * 2;
        return { x: Number(Math.cos(a).toFixed(4)), y: Number(Math.sin(a).toFixed(4)) };
      });
      break;
    case 'wedge':
      // Chamfered 6-gon suitable for palms, deltoid shields, and forearm planes
      pts = [
        { x: 0.95, y: 0.15 },
        { x: 0.52, y: 0.88 },
        { x: -0.52, y: 0.88 },
        { x: -0.95, y: 0.15 },
        { x: -0.58, y: -0.82 },
        { x: 0.58, y: -0.82 },
      ];
      break;
    case 'shield':
      // Broad front sternum / shoulder outer edge (+y -> +forward), tapered back (-y)
      pts = [
        { x: 0.96, y: 0.35 },
        { x: 0.55, y: 0.92 },
        { x: -0.55, y: 0.92 },
        { x: -0.96, y: 0.35 },
        { x: -0.55, y: -0.55 },
        { x: 0, y: -0.98 },
        { x: 0.55, y: -0.55 },
      ];
      break;
    case 'boot':
      // Flat sole (-y) with arched instep (+y)
      pts = [
        { x: 0.92, y: -0.35 },
        { x: 0.65, y: 0.72 },
        { x: 0, y: 0.98 },
        { x: -0.65, y: 0.72 },
        { x: -0.92, y: -0.35 },
        { x: -0.78, y: -0.92 },
        { x: 0, y: -0.95 },
        { x: 0.78, y: -0.92 },
      ];
      break;
    case 'oval':
    default:
      pts = Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return { x: Number(Math.cos(a).toFixed(4)), y: Number((Math.sin(a) * 0.92).toFixed(4)) };
      });
      break;
  }
  return ensureCCW(pts);
}

export const bodyVec2Schema = z.object({
  x: finite(-2, 2),
  y: finite(-2, 2),
}).strict();

export const bodySectionSchema = z.object({
  id: z.string().regex(SAFE_ID),
  t: finite(0, 1),
  widthRatio: finite(0.15, 3.0),
  depthRatio: finite(0.15, 3.0),
  offsetU: finite(-1.5, 1.5).default(0),
  offsetV: finite(-1.5, 1.5).default(0),
  rollDeg: finite(-180, 180).default(0),
  bevel: finite(0, 0.5).default(0),
  polygon: z.array(bodyVec2Schema).min(3).max(16).refine(
    (pts) => isSimplePolygon(pts),
    { message: 'Section polygon must be simple and non-degenerate' },
  ),
  creaseEdges: z.array(z.number().int().min(0).max(15)).max(16).default([]),
}).strict().superRefine((sec, ctx) => {
  for (let i = 0; i < sec.creaseEdges.length; i++) {
    if (sec.creaseEdges[i] >= sec.polygon.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['creaseEdges', i],
        message: 'Crease edge index out of polygon range',
      });
    }
  }
});

export type BodySection = z.infer<typeof bodySectionSchema>;

export const bodyJointSchema = z.object({
  mode: z.enum(['seam', 'ballCup']),
  owner: z.enum(['parent', 'child']).default('parent'),
  sizeRatio: finite(0.35, 1.4).default(0.84),
  recess: finite(0.05, 0.85).default(0.36),
  inset: finite(0.4, 0.92).default(0.82),
  clearance: finite(0, 0.4).default(0.08),
}).strict();

export type BodyJointConfig = z.infer<typeof bodyJointSchema>;

export const fractureIntervalSchema = z.object({
  pieceId: z.string().regex(SAFE_ID),
  tStart: finite(0, 1),
  tEnd: finite(0, 1),
}).strict().refine((iv) => iv.tEnd - iv.tStart >= 0.04, {
  message: 'Fracture interval must have tEnd > tStart',
});

export const bodyFractureSchema = z.object({
  enabled: z.boolean(),
  gapBias: finite(0, 0.5).default(0.12),
  twistDeg: finite(-45, 45).default(8),
  intervals: z.array(fractureIntervalSchema).min(2).max(3),
}).strict().superRefine((f, ctx) => {
  const seen = new Set<string>();
  for (let i = 0; i < f.intervals.length; i++) {
    const cur = f.intervals[i];
    if (seen.has(cur.pieceId)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['intervals', i, 'pieceId'], message: 'Duplicate piece ID' });
    }
    seen.add(cur.pieceId);
    if (i > 0 && cur.tStart <= f.intervals[i - 1].tEnd) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['intervals', i, 'tStart'], message: 'Fracture intervals must be ordered and non-overlapping' });
    }
  }
});

export type BodyFractureConfig = z.infer<typeof bodyFractureSchema>;

export const BODY_MOTIF_KINDS = [
  'solid',
  'diamond',
  'stripe',
  'hem_stripe',
  'cross_lacing',
  'rose',
  'buttons',
] as const;

export const bodyMotifKindSchema = z.enum(BODY_MOTIF_KINDS);
export type BodyMotifKind = z.infer<typeof bodyMotifKindSchema>;

export const bodyOverlaySchema = z.object({
  id: z.string().regex(SAFE_ID),
  type: z.enum(['shell', 'cuff', 'addon', 'tentacle']),
  visible: z.boolean().default(true),
  tStart: finite(0, 1),
  tEnd: finite(0, 1),
  clearance: finite(0.001, 0.08).default(0.005),
  thickness: finite(0.002, 0.08).default(0.014),
  motif: bodyMotifKindSchema.default('solid'),
  valueA: z.string().regex(HEX_COLOR).default('#2b303b'),
  valueB: z.string().regex(HEX_COLOR).default('#93c5fd'),
  motifScale: finite(1, 16).default(5),
  seed: z.number().int().min(0).max(2147483647).default(17),
  addonShape: z.enum(['spike', 'fin', 'collar']).default('fin'),
  angleDeg: finite(-180, 180).default(0),
  curl: finite(-1.5, 1.5).default(0.55),
  taper: finite(0.05, 1.5).default(0.35),
}).strict().refine((ov) => ov.tEnd > ov.tStart + 0.01, {
  message: 'Overlay requires tEnd > tStart',
});

export type BodyOverlay = z.infer<typeof bodyOverlaySchema>;

export const bodyRegionSchema = z.object({
  id: z.enum(BODY_REGION_IDS),
  profileId: z.enum(['plain', 'doll', 'shadow', 'custom']).default('plain'),
  diagonal: z.enum(['auto', 'even', 'odd']).default('auto'),
  creaseAngleDeg: finite(0, 180).default(42),
  capStart: z.enum(['poleFree', 'flat', 'recessed']).default('poleFree'),
  capEnd: z.enum(['poleFree', 'flat', 'recessed']).default('poleFree'),
  locked: z.boolean().default(false),
  sections: z.array(bodySectionSchema).min(2).max(12),
  fracture: bodyFractureSchema.optional(),
  overlays: z.array(bodyOverlaySchema).max(10).default([]),
}).strict().superRefine((reg, ctx) => {
  const secIds = new Set<string>();
  const polyLen = reg.sections[0]?.polygon.length ?? 0;
  for (let i = 0; i < reg.sections.length; i++) {
    const s = reg.sections[i];
    if (secIds.has(s.id)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sections', i, 'id'], message: 'Duplicate section ID' });
    }
    secIds.add(s.id);
    if (i > 0 && s.t <= reg.sections[i - 1].t) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sections', i, 't'], message: 'Sections must have strictly increasing t' });
    }
    if (s.polygon.length !== polyLen) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sections', i, 'polygon'],
        message: 'Sections within a region must share polygon vertex count',
      });
    }
  }
  const ovIds = new Set<string>();
  for (let i = 0; i < reg.overlays.length; i++) {
    const ov = reg.overlays[i];
    if (ovIds.has(ov.id)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['overlays', i, 'id'], message: 'Duplicate overlay ID' });
    }
    ovIds.add(ov.id);
  }
});

export type BodyRegionRecipe = z.infer<typeof bodyRegionSchema>;

export const dollArmKindSchema = z.enum(['empty', 'round', 'angular']);
export type DollArmKind = z.infer<typeof dollArmKindSchema>;

export const dollArmSideSchema = z.object({
  kind: dollArmKindSchema.default('round'),
  gap: finite(0, 0.4).default(0.06),
  angleDeg: finite(-90, 90).default(0),
}).strict();

export type DollArmSideConfig = z.infer<typeof dollArmSideSchema>;

export const dollArmsSchema = z.object({
  L: dollArmSideSchema,
  R: dollArmSideSchema,
}).strict();

export type DollArmsConfig = z.infer<typeof dollArmsSchema>;

export const bodyGuideRecipeSchema = z.object({
  version: z.literal(1),
  rig: z.literal('canonical_19_v1'),
  id: z.string().regex(SAFE_ID),
  starter: z.enum(['plain', 'doll', 'shadow', 'custom']).default('plain'),
  seed: z.number().int().min(0).max(2147483647).default(101),
  handMode: z.enum(['open', 'grip']).default('open'),
  footMode: z.enum(['bare', 'boot']).default('bare'),
  regions: z.record(z.enum(BODY_REGION_IDS), bodyRegionSchema),
  joints: z.record(z.enum(BODY_JOINT_IDS), bodyJointSchema),
  dollArms: dollArmsSchema.optional(),
  dollSkirt: z.object({
    length: finite(0.28, 0.60),
    flare: finite(0.24, 0.50),
  }).strict().optional(),
}).strict().superRefine((recipe, ctx) => {
  for (const [key, region] of Object.entries(recipe.regions)) {
    if (region && key !== region.id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['regions', key, 'id'],
        message: `Region key ${key} does not match region.id ${region.id}`,
      });
    }
  }
});

export type BodyGuideRecipe = z.infer<typeof bodyGuideRecipeSchema>;

export const BodyLabProportionsSnapshotSchema = z.object({
  height: finite(0.75, 1.4).default(1.0),
  bulk: finite(0.65, 1.6).default(1.0),
  shoulderWidth: finite(0.75, 1.5).default(1.0),
  headScale: finite(0.7, 1.5).default(1.0),
  weaponScale: finite(0.6, 1.8).default(1.0),
  torsoLength: finite(0.7, 1.45).default(1.0),
  armLength: finite(0.7, 1.5).default(1.0),
  legLength: finite(0.7, 1.5).default(1.0),
  hipWidth: finite(0.75, 1.5).default(1.0),
  torsoBulk: finite(0.65, 1.7).default(1.0),
  armThickness: finite(0.55, 1.8).default(1.0),
  legThickness: finite(0.55, 1.8).default(1.0),
  handScale: finite(0.7, 1.6).default(1.0),
  footScale: finite(0.7, 1.6).default(1.0),
});

export const bodyLabEnvelopeSchema = z.object({
  format: z.literal('wrench.body'),
  version: z.literal(1),
  rig: z.literal('canonical_19_v1'),
  proportions: BodyLabProportionsSnapshotSchema,
  guideRecipe: bodyGuideRecipeSchema,
}).strict();

export type BodyLabEnvelope = z.infer<typeof bodyLabEnvelopeSchema>;

export function parseBodyGuideRecipe(json: string): BodyGuideRecipe {
  if (json.length > 500_000) throw new Error('Body recipe exceeds size limit.');
  return bodyGuideRecipeSchema.parse(JSON.parse(json));
}

export function parseBodyLabEnvelope(json: string): BodyLabEnvelope {
  if (json.length > 500_000) throw new Error('Body file exceeds size limit.');
  const raw: unknown = JSON.parse(json);
  if (raw && typeof raw === 'object' && 'format' in raw) {
    return bodyLabEnvelopeSchema.parse(raw);
  }
  const guideRecipe = bodyGuideRecipeSchema.parse(raw);
  return bodyLabEnvelopeSchema.parse({
    format: 'wrench.body',
    version: 1,
    rig: 'canonical_19_v1',
    proportions: BodyLabProportionsSnapshotSchema.parse({}),
    guideRecipe,
  });
}

export function serializeBodyLabEnvelope(envelope: BodyLabEnvelope): string {
  return JSON.stringify(bodyLabEnvelopeSchema.parse(envelope), null, 2);
}

/** Mirrors an authored region across character X=0 into its opposite side ID, preserving independent editability. */
export function mirrorRegionRecipe(source: BodyRegionRecipe, targetId?: BodyRegionId): BodyRegionRecipe {
  const nextId = targetId ?? mirrorSideId(source.id);
  const neg = (v: number) => (v === 0 ? 0 : -v);
  return bodyRegionSchema.parse({
    ...source,
    id: nextId,
    sections: source.sections.map((sec) => ({
      ...sec,
      offsetU: neg(sec.offsetU),
      rollDeg: neg(sec.rollDeg),
      polygon: mirrorPolygonU(sec.polygon),
    })),
    overlays: source.overlays.map((ov) => ({
      ...ov,
      angleDeg: neg(ov.angleDeg),
    })),
  });
}

/** Mirrors a joint config to the paired side ID. */
export function mirrorJointRecord(
  joints: Partial<Record<BodyJointId, BodyJointConfig>>,
  sourceJoint: BodyJointId,
): Partial<Record<BodyJointId, BodyJointConfig>> {
  const cfg = joints[sourceJoint];
  if (!cfg) return joints;
  return {
    ...joints,
    [mirrorSideId(sourceJoint)]: { ...cfg },
  };
}

/** Stage 1 arm-slice starter implementing the blueprint's shoulder-to-hand prototype values. */
export function createArmSliceStarterRecipe(): BodyGuideRecipe {
  const hex = makePolygonPreset('hexagon');
  const oct = makePolygonPreset('octagon');
  const wedge = makePolygonPreset('wedge');

  const shoulderL: BodyRegionRecipe = {
    id: 'shoulder.L',
    profileId: 'plain',
    diagonal: 'auto',
    creaseAngleDeg: 38,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    locked: false,
    sections: [
      { id: 'clavicle', t: 0, widthRatio: 0.92, depthRatio: 0.88, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: hex, creaseEdges: [0, 3] },
      { id: 'deltoid_peak', t: 0.58, widthRatio: 1.18, depthRatio: 1.05, offsetU: -0.08, offsetV: 0.04, rollDeg: 0, bevel: 0, polygon: hex, creaseEdges: [0, 3] },
      { id: 'deltoid_cap', t: 1, widthRatio: 0.96, depthRatio: 0.92, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: hex, creaseEdges: [] },
    ],
    overlays: [],
  };

  const upperArmL: BodyRegionRecipe = {
    id: 'upperArm.L',
    profileId: 'plain',
    diagonal: 'auto',
    creaseAngleDeg: 40,
    capStart: 'recessed',
    capEnd: 'poleFree',
    locked: false,
    sections: [
      { id: 'proximal', t: 0, widthRatio: 0.96, depthRatio: 0.94, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'deltoid_insert', t: 0.28, widthRatio: 1.08, depthRatio: 1.04, offsetU: -0.06, offsetV: 0.05, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'bicep_mid', t: 0.65, widthRatio: 0.95, depthRatio: 0.98, offsetU: 0, offsetV: 0.04, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'elbow_top', t: 1, widthRatio: 0.88, depthRatio: 0.86, offsetU: 0, offsetV: -0.05, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
    ],
    overlays: [],
  };

  // Concrete blueprint forearm example: t=0, .22, .70, 1 with 0.055, 0.067, 0.047, 0.033 m half-widths
  // and 0.047, 0.052, 0.037, 0.026 m half-depths at neutral build.
  const lowerArmL: BodyRegionRecipe = {
    id: 'lowerArm.L',
    profileId: 'plain',
    diagonal: 'auto',
    creaseAngleDeg: 42,
    capStart: 'recessed',
    capEnd: 'poleFree',
    locked: false,
    sections: [
      { id: 'elbow', t: 0, widthRatio: 0.965, depthRatio: 0.887, offsetU: 0, offsetV: -0.04, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'brachio', t: 0.22, widthRatio: 1.253, depthRatio: 1.045, offsetU: -0.14, offsetV: 0.06, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'forearm_taper', t: 0.70, widthRatio: 1.026, depthRatio: 0.868, offsetU: 0, offsetV: 0.02, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [] },
      { id: 'wrist', t: 1, widthRatio: 0.805, depthRatio: 0.682, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: oct, creaseEdges: [1, 5] },
    ],
    overlays: [
      {
        id: 'sleeve_pattern',
        type: 'shell',
        visible: true,
        tStart: 0.30,
        tEnd: 0.77,
        clearance: 0.005,
        thickness: 0.006,
        motif: 'diamond',
        valueA: '#2a3242',
        valueB: '#cbd5e1',
        motifScale: 5,
        seed: 17,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0.5,
        taper: 0.35,
      },
      {
        id: 'wrist_cuff',
        type: 'cuff',
        visible: true,
        tStart: 0.82,
        tEnd: 0.97,
        clearance: 0.006,
        thickness: 0.011,
        motif: 'solid',
        valueA: '#d4a359',
        valueB: '#f5deb3',
        motifScale: 4,
        seed: 23,
        addonShape: 'collar',
        angleDeg: 0,
        curl: 0.5,
        taper: 0.25,
      },
    ],
  };

  const handL: BodyRegionRecipe = {
    id: 'hand.L',
    profileId: 'plain',
    diagonal: 'auto',
    creaseAngleDeg: 32,
    capStart: 'poleFree',
    capEnd: 'poleFree',
    locked: false,
    sections: [
      { id: 'wrist_base', t: 0, widthRatio: 0.76, depthRatio: 0.66, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: wedge, creaseEdges: [0, 3] },
      { id: 'knuckle_palm', t: 0.48, widthRatio: 1.05, depthRatio: 0.74, offsetU: 0, offsetV: 0.04, rollDeg: 0, bevel: 0, polygon: wedge, creaseEdges: [0, 3] },
      { id: 'finger_tip', t: 1, widthRatio: 0.72, depthRatio: 0.48, offsetU: 0, offsetV: 0.08, rollDeg: 0, bevel: 0, polygon: wedge, creaseEdges: [0, 3] },
    ],
    overlays: [],
  };

  return bodyGuideRecipeSchema.parse({
    version: 1,
    rig: 'canonical_19_v1',
    id: 'arm_slice_v1',
    starter: 'plain',
    seed: 101,
    handMode: 'open',
    footMode: 'bare',
    regions: {
      'shoulder.L': shoulderL,
      'upperArm.L': upperArmL,
      'lowerArm.L': lowerArmL,
      'hand.L': handL,
      'shoulder.R': mirrorRegionRecipe(shoulderL, 'shoulder.R'),
      'upperArm.R': mirrorRegionRecipe(upperArmL, 'upperArm.R'),
      'lowerArm.R': mirrorRegionRecipe(lowerArmL, 'lowerArm.R'),
      'hand.R': mirrorRegionRecipe(handL, 'hand.R'),
    },
    joints: {
      'upperArm.L': { mode: 'seam', owner: 'parent', sizeRatio: 0.85, recess: 0.35, inset: 0.82, clearance: 0.08 },
      'upperArm.R': { mode: 'seam', owner: 'parent', sizeRatio: 0.85, recess: 0.35, inset: 0.82, clearance: 0.08 },
      'lowerArm.L': { mode: 'ballCup', owner: 'parent', sizeRatio: 0.84, recess: 0.38, inset: 0.82, clearance: 0.08 },
      'lowerArm.R': { mode: 'ballCup', owner: 'parent', sizeRatio: 0.84, recess: 0.38, inset: 0.82, clearance: 0.08 },
      'hand.L': { mode: 'seam', owner: 'parent', sizeRatio: 0.78, recess: 0.25, inset: 0.82, clearance: 0.06 },
      'hand.R': { mode: 'seam', owner: 'parent', sizeRatio: 0.78, recess: 0.25, inset: 0.82, clearance: 0.06 },
    },
  });
}
