import { z } from 'zod';

export const Vec3Schema = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
export type Vec3 = z.infer<typeof Vec3Schema>;

export const HairMeshAnchorAttachmentSchema = z.object({
  curveId: z.string().min(1),
  /** Normalized arc-length position along host curve [0, 1] */
  t: z.number().finite().min(0).max(1),
  /** Optional radial offset from the host curve point */
  offset: Vec3Schema.optional(),
});
export type HairMeshAnchorAttachment = z.infer<typeof HairMeshAnchorAttachmentSchema>;

export const HairMeshAnchorSchema = z.object({
  id: z.string().min(1),
  pos: Vec3Schema,
  /** 0 = sharp corner, 1 = smooth Catmull-Rom curve */
  smooth: z.number().finite().min(0).max(1).default(1),
  /** Optional attachment so this endpoint slides along & follows another curve or crown ring */
  attachedTo: HairMeshAnchorAttachmentSchema.optional(),
});
export type HairMeshAnchor = z.infer<typeof HairMeshAnchorSchema>;

export const HairMeshCurveSchema = z.object({
  id: z.string().min(1),
  groupId: z.string().min(1),
  /** Ordered list of anchor IDs (welding = two curves referencing the same anchor ID) */
  anchorIds: z.array(z.string().min(1)).min(2),
  /** Global smoothing multiplier for this curve [0, 1] */
  roundness: z.number().finite().min(0).max(1).default(1),
  /** When true, curve connects last anchor back to first (e.g., crown rings) */
  closed: z.boolean().default(false),
  /** When true, this curve acts as a structural connector/guide (not directly extruded unless in a wall) */
  isConnector: z.boolean().default(false),
});
export type HairMeshCurve = z.infer<typeof HairMeshCurveSchema>;

export const HairMeshWallSurfaceSchema = z.object({
  bulge: z.number().finite().min(-0.2).max(0.2).default(0.008),
  widthSegments: z.number().int().min(1).max(16).default(3),
  /** -1 = auto push away from head center, 1 = force reverse */
  flipNormal: z.boolean().default(false),
  /** Optional slight tuck inward at the root & tip ends [0, 1] */
  endTaper: z.number().finite().min(0).max(1).default(0.35),
  /** Spread width columns symmetrically from center (-1 = edge dense, 0 = even, 1 = center dense) */
  spread: z.number().finite().min(-0.6).max(0.6).default(0),
});
export type HairMeshWallSurface = z.infer<typeof HairMeshWallSurfaceSchema>;

export const HairMeshWallSchema = z.object({
  id: z.string().min(1),
  groupId: z.string().min(1),
  curveAId: z.string().min(1),
  curveBId: z.string().min(1),
  surface: HairMeshWallSurfaceSchema.default({
    bulge: 0.008,
    widthSegments: 3,
    flipNormal: false,
    endTaper: 0.35,
    spread: 0,
  }),
  /** Optional second wall sharing the same two curves for instant 2-sided lock thickness */
  secondSurface: HairMeshWallSurfaceSchema.extend({ enabled: z.boolean().default(false) }).optional(),
  /** Cap open root/tip ends when secondSurface is enabled */
  capEnds: z.boolean().default(false),
  /** Optional per-wall longitudinal loop override (0 = inherit group loopStep) */
  lengthSegmentsOverride: z.number().int().min(0).max(48).default(0),
});
export type HairMeshWall = z.infer<typeof HairMeshWallSchema>;

export const ProfileShapeSchema = z.enum(['quad', 'trapezoid', 'triangle', 'circle', 'half_circle']);
export type ProfileShape = z.infer<typeof ProfileShapeSchema>;

export const HairMeshProfileModifierSchema = z.object({
  id: z.string().min(1),
  groupId: z.string().min(1),
  curveId: z.string().min(1),
  enabled: z.boolean().default(true),
  shape: ProfileShapeSchema.default('triangle'),
  /** Optional user-defined 2D cross-section polygon (overrides preset shape when length >= 3) */
  customProfile: z.array(z.tuple([z.number().finite(), z.number().finite()])).min(3).max(24).optional(),
  startRadius: z.number().finite().min(0.001).max(0.08).default(0.014),
  midRadius: z.number().finite().min(0.001).max(0.08).default(0.016),
  endRadius: z.number().finite().min(0.0002).max(0.08).default(0.002),
  /** Width-to-depth flattening ratio (1 = uniform, >1 = wider ribbon/lock) */
  aspect: z.number().finite().min(0.25).max(4).default(1.6),
  startRotDeg: z.number().finite().min(-180).max(180).default(0),
  midRotDeg: z.number().finite().min(-180).max(180).default(0),
  endRotDeg: z.number().finite().min(-180).max(180).default(0),
  collapseTip: z.boolean().default(true),
  /** Optional longitudinal curl wave amplitude & frequency */
  curlAmp: z.number().finite().min(0).max(0.04).default(0),
  curlFreq: z.number().finite().min(0).max(8).default(2),
  /** Optional twist in degrees root-to-tip */
  twistDeg: z.number().finite().min(-360).max(360).default(0),
  lengthSegmentsOverride: z.number().int().min(0).max(48).default(0),
});
export type HairMeshProfileModifier = z.infer<typeof HairMeshProfileModifierSchema>;

export const HairMeshGroupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  visible: z.boolean().default(true),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#141c2c'),
  symmetryX: z.boolean().default(false),
  /** Approximate spacing between quad loops along curves (in meters, head space ~0.23m tall) */
  loopStep: z.number().finite().min(0.006).max(0.08).default(0.022),
  /** Interior Laplacian smoothing iterations after conversion */
  relaxIterations: z.number().int().min(0).max(8).default(1),
  /** Optional normal faceting blend [0=smooth, 1=flat low-poly] */
  faceting: z.number().finite().min(0).max(1).default(0.1),
  /** Merge vertices along symmetry plane or welded seams when baking */
  weldThreshold: z.number().finite().min(0).max(0.005).default(0.0005),
});
export type HairMeshGroup = z.infer<typeof HairMeshGroupSchema>;

export const HairMeshProjectSchema = z.object({
  version: z.literal(1).default(1),
  id: z.string().min(1),
  name: z.string().min(1),
  /** Reference head mesh that this recipe was sculpted on */
  headRef: z.enum(['blender_generic', 'blender_planar']).default('blender_generic'),
  /** Head center used for automatic outward normal orientation */
  headCenter: Vec3Schema.default([0, 0.012, -0.008]),
  /** Include a thin dark fitted scalp cap beneath locks so parts never expose bare skin */
  scalpCap: z.object({
    enabled: z.boolean().default(true),
    offset: z.number().finite().min(-0.005).max(0.01).default(0.0012),
    frontCutY: z.number().finite().min(-0.02).max(0.11).default(0.045),
    backCutY: z.number().finite().min(-0.12).max(0.06).default(-0.055),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#0e1422'),
  }).default({
    enabled: true,
    offset: 0.0012,
    frontCutY: 0.045,
    backCutY: -0.055,
    color: '#0e1422',
  }),
  groups: z.array(HairMeshGroupSchema),
  anchors: z.array(HairMeshAnchorSchema),
  curves: z.array(HairMeshCurveSchema),
  walls: z.array(HairMeshWallSchema),
  profiles: z.array(HairMeshProfileModifierSchema).default([]),
});
export type HairMeshProject = z.infer<typeof HairMeshProjectSchema>;

export function cloneProject(p: HairMeshProject): HairMeshProject {
  return JSON.parse(JSON.stringify(p)) as HairMeshProject;
}
