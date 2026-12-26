import { z } from 'zod';

export const HAIR_LAB_RECIPE_STORAGE_KEY = 'character-dojo.hair-lab.recipe.v1';

const finite=(min:number,max:number)=>z.number().finite().min(min).max(max);
export const hairPointSchema=z.tuple([finite(-8,8),finite(-8,8),finite(-8,8)]);
export const hairGuideSchema=z.object({
  id:z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/),
  root:z.object({azimuth:finite(-180,180),elevation:finite(-10,85)}).strict(),
  points:z.array(hairPointSchema).min(2).max(6), // head-local offsets from the root
  section:z.enum(['lens','wedge','ribbon']),
  width:finite(.025,.8), thickness:finite(.05,1),
  taper:finite(.2,2), twist:finite(-180,180),
  form:z.enum(['angular','soft']), group:z.number().int().min(0).max(2),
  color:z.string().regex(/^#[0-9a-fA-F]{6}$/), visible:z.boolean()
}).strict();
export const hairDynamicsSchema=z.object({
  fixedGroups:z.array(z.number().int().min(0).max(2)).optional(),
  rearStiffness:finite(4,80).optional(),
  rearDamping:finite(1,30).optional(),
  rearImpulse:finite(0,6).optional(),
}).strict();
export const hairGuideAdjustmentSchema=z.object({
  version:z.literal(1),
  guideId:z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/),
  rootOffset:hairPointSchema.default([0,0,0]),
  pointOffsets:z.array(hairPointSchema).max(6).default([]),
}).strict();
export const hairRecipeSchema=z.object({
  version:z.literal(1), scalp:z.literal('dojo-head-v1'),
  id:z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/), seed:z.number().int().min(0).max(2147483647),
  coverage:z.object({
    enabled:z.boolean(), part:finite(-1,1), frontHem:finite(-.4,.65),
    backHem:finite(-1.3,.15), volume:finite(0.95,1.55)
  }).strict(),
  guides:z.array(hairGuideSchema).max(32),
  adjustments:z.array(hairGuideAdjustmentSchema).max(32).optional(),
  rimColor:z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  rimStrength:finite(0,2).optional(),
  dynamics:hairDynamicsSchema.optional(),
}).strict().superRefine((r,ctx)=>{
  const ids=new Set<string>();
  r.guides.forEach((g,i)=>{
    if(ids.has(g.id)) ctx.addIssue({code:z.ZodIssueCode.custom,path:['guides',i,'id'],message:'Duplicate guide ID'});
    ids.add(g.id);
  });
  const adjIds=new Set<string>();
  r.adjustments?.forEach((a,i)=>{
    if(adjIds.has(a.guideId)) ctx.addIssue({code:z.ZodIssueCode.custom,path:['adjustments',i,'guideId'],message:'Duplicate adjustment guide ID'});
    adjIds.add(a.guideId);
  });
});
export type HairRecipe=z.infer<typeof hairRecipeSchema>;
export type HairGuide=z.infer<typeof hairGuideSchema>;
export type HairGuideAdjustment=z.infer<typeof hairGuideAdjustmentSchema>;
export function emptyHairRecipe():HairRecipe {
  return {version:1,scalp:'dojo-head-v1',id:'custom',seed:17,
    coverage:{enabled:false,part:-.2,frontHem:.20,backHem:-.7,volume:1.2},guides:[]};
}
export function newHairGuide(id:string):HairGuide {
  return {id,root:{azimuth:35,elevation:50},points:[[.18,-.32,.10],[.24,-.72,.05],[.08,-1.05,.03]],
    section:'lens',width:.20,thickness:.52,taper:.68,twist:0,form:'angular',group:0,color:'#54465e',visible:true};
}
export function createDollHairRecipe():HairRecipe {
  return hairRecipeSchema.parse({
    version:1, scalp:'dojo-head-v1', id:'doll_hair_v1', seed:29,
    coverage:{enabled:true,part:-.10,frontHem:.60,backHem:-.23,volume:1.16},
    rimColor:'#e02438',
    rimStrength:1.15,
    dynamics:{fixedGroups:[0,1],rearStiffness:26,rearDamping:6.5,rearImpulse:2.6},
    guides:[
      // Crown cap locks (fixed group 0)
      {id:'doll_crown_l',root:{azimuth:-42,elevation:68},points:[[-.16,-.18,.08],[-.26,-.48,.02]],section:'lens',width:.28,thickness:.42,taper:.85,twist:0,form:'soft',group:0,color:'#4a1018',visible:true},
      {id:'doll_crown_r',root:{azimuth:42,elevation:68},points:[[.16,-.18,.08],[.26,-.48,.02]],section:'lens',width:.28,thickness:.42,taper:.85,twist:0,form:'soft',group:0,color:'#4a1018',visible:true},
      // Broken wedge fringe (fixed group 1)
      {id:'doll_fringe_l2',root:{azimuth:-36,elevation:56},points:[[-.10,-.26,.16],[-.14,-.56,.12],[-.08,-.78,.06]],section:'wedge',width:.17,thickness:.36,taper:1.35,twist:-8,form:'angular',group:1,color:'#52121b',visible:true},
      {id:'doll_fringe_l1',root:{azimuth:-13,elevation:60},points:[[-.04,-.24,.20],[-.06,-.50,.18],[-.02,-.70,.12]],section:'wedge',width:.19,thickness:.38,taper:1.4,twist:-4,form:'angular',group:1,color:'#5c1420',visible:true},
      {id:'doll_fringe_r1',root:{azimuth:13,elevation:60},points:[[.04,-.25,.20],[.07,-.54,.17],[.03,-.76,.11]],section:'wedge',width:.19,thickness:.38,taper:1.4,twist:4,form:'angular',group:1,color:'#5c1420',visible:true},
      {id:'doll_fringe_r2',root:{azimuth:36,elevation:56},points:[[.10,-.26,.16],[.14,-.52,.12],[.08,-.72,.06]],section:'wedge',width:.17,thickness:.36,taper:1.35,twist:8,form:'angular',group:1,color:'#52121b',visible:true},
      // Thin tapered cheek locks (fixed group 1)
      {id:'doll_cheek_l',root:{azimuth:-72,elevation:36},points:[[-.028,-.30,.12],[.02,-.79,.18],[-.015,-1.34,.12]],section:'lens',width:.075,thickness:.28,taper:1.65,twist:-12,form:'angular',group:1,color:'#461018',visible:true},
      {id:'doll_cheek_r',root:{azimuth:72,elevation:36},points:[[.018,-.31,.12],[-.025,-.77,.17],[.015,-1.26,.11]],section:'lens',width:.075,thickness:.28,taper:1.65,twist:12,form:'angular',group:1,color:'#461018',visible:true},
      // Tied rear mass (dynamic group 2)
      {id:'doll_rear_c',root:{azimuth:180,elevation:20},points:[[.035,-.27,-.18],[.06,-.73,-.17],[.01,-1.21,-.10],[-.02,-1.72,.02]],section:'lens',width:.29,thickness:.82,taper:.75,twist:0,form:'soft',group:2,color:'#3a0c14',visible:true},
    ],
  });
}
export function createRegularHumanHairRecipe():HairRecipe {
  return hairRecipeSchema.parse({
    version:1, scalp:'dojo-head-v1', id:'regular_human_bob_v1', seed:108,
    coverage:{enabled:true,part:0.12,frontHem:0.56,backHem:-0.52,volume:1.03},
    rimColor:'#d8c8bc',
    rimStrength:0.28,
    dynamics:{fixedGroups:[0,1],rearStiffness:38,rearDamping:9.0,rearImpulse:1.35},
    guides:[
      // Broad, softly parted sculpted bangs with natural rhythm and clean eye clearance (fixed group 0)
      {id:'rh_bang_c',root:{azimuth:10,elevation:62},points:[[0.05,-0.36,0.35],[0.09,-0.80,0.42]],section:'lens',width:0.34,thickness:0.21,taper:0.38,twist:4,form:'soft',group:0,color:'#dcc4ae',visible:true},
      {id:'rh_bang_r1',root:{azimuth:-20,elevation:62},points:[[-0.04,-0.35,0.35],[-0.08,-0.78,0.41]],section:'lens',width:0.30,thickness:0.21,taper:0.40,twist:-4,form:'soft',group:0,color:'#dac1ab',visible:true},
      {id:'rh_bang_wisp',root:{azimuth:-4,elevation:63},points:[[0.02,-0.34,0.36],[0.04,-0.74,0.43]],section:'ribbon',width:0.18,thickness:0.30,taper:0.56,twist:2,form:'soft',group:0,color:'#e0c8b3',visible:true},
      {id:'rh_bang_l1',root:{azimuth:34,elevation:58},points:[[0.12,-0.38,0.28],[0.17,-0.82,0.31]],section:'lens',width:0.25,thickness:0.22,taper:0.50,twist:8,form:'soft',group:0,color:'#d8bfa9',visible:true},
      {id:'rh_bang_r2',root:{azimuth:-38,elevation:58},points:[[-0.12,-0.38,0.28],[-0.17,-0.82,0.31]],section:'lens',width:0.25,thickness:0.22,taper:0.50,twist:-8,form:'soft',group:0,color:'#d8bfa9',visible:true},
      // Cheek-framing and primary side bob shells curving softly inward at jaw (fixed group 1)
      {id:'rh_cheek_l',root:{azimuth:54,elevation:50},points:[[0.22,-0.46,0.16],[0.24,-1.08,0.16],[0.07,-1.66,0.15]],section:'lens',width:0.23,thickness:0.25,taper:0.58,twist:8,form:'soft',group:1,color:'#d5bba4',visible:true},
      {id:'rh_cheek_r',root:{azimuth:-54,elevation:50},points:[[-0.22,-0.46,0.16],[-0.24,-1.08,0.16],[-0.07,-1.66,0.15]],section:'lens',width:0.23,thickness:0.25,taper:0.58,twist:-8,form:'soft',group:1,color:'#d5bba4',visible:true},
      {id:'rh_side_l',root:{azimuth:80,elevation:50},points:[[0.22,-0.48,0.04],[0.22,-1.10,0.04],[0.06,-1.65,0.06]],section:'lens',width:0.35,thickness:0.25,taper:0.42,twist:3,form:'soft',group:1,color:'#d1b69f',visible:true},
      {id:'rh_side_r',root:{azimuth:-80,elevation:50},points:[[-0.22,-0.48,0.04],[-0.22,-1.10,0.04],[-0.06,-1.65,0.06]],section:'lens',width:0.35,thickness:0.25,taper:0.42,twist:-3,form:'soft',group:1,color:'#d1b69f',visible:true},
      // Sleek layered rear bob canopy tapering cleanly into the nape without coplanar overlap (dynamic group 2)
      {id:'rh_rear_side_l',root:{azimuth:110,elevation:52},points:[[0.22,-0.48,-0.14],[0.22,-1.08,-0.16],[0.06,-1.60,-0.04]],section:'lens',width:0.38,thickness:0.25,taper:0.42,twist:0,form:'soft',group:2,color:'#ceb29a',visible:true},
      {id:'rh_rear_side_r',root:{azimuth:-110,elevation:52},points:[[-0.22,-0.48,-0.14],[-0.22,-1.08,-0.16],[-0.06,-1.60,-0.04]],section:'lens',width:0.38,thickness:0.25,taper:0.42,twist:0,form:'soft',group:2,color:'#ceb29a',visible:true},
      {id:'rh_back_l',root:{azimuth:144,elevation:53},points:[[0.14,-0.48,-0.23],[0.14,-1.08,-0.23],[0.04,-1.58,-0.05]],section:'lens',width:0.40,thickness:0.26,taper:0.42,twist:0,form:'soft',group:2,color:'#cbaf97',visible:true},
      {id:'rh_back_r',root:{azimuth:-144,elevation:53},points:[[-0.14,-0.48,-0.23],[-0.14,-1.08,-0.23],[-0.04,-1.58,-0.05]],section:'lens',width:0.40,thickness:0.26,taper:0.42,twist:0,form:'soft',group:2,color:'#cbaf97',visible:true},
      {id:'rh_back_c',root:{azimuth:180,elevation:54},points:[[0,-0.48,-0.29],[0,-1.08,-0.29],[0,-1.58,-0.10]],section:'lens',width:0.44,thickness:0.27,taper:0.40,twist:0,form:'soft',group:2,color:'#c8ab93',visible:true},
    ],
  });
}

const PLATINUM_BOB_COLORS: Record<string, string> = {
  rh_bang_c: '#eceff6',
  rh_bang_r1: '#e8ecf4',
  rh_bang_wisp: '#f2f4fa',
  rh_bang_l1: '#e3e7f1',
  rh_bang_r2: '#e3e7f1',
  rh_cheek_l: '#dde2ee',
  rh_cheek_r: '#dde2ee',
  rh_side_l: '#d7dce9',
  rh_side_r: '#d7dce9',
  rh_rear_side_l: '#d0d6e5',
  rh_rear_side_r: '#d0d6e5',
  rh_back_l: '#cad1e1',
  rh_back_r: '#cad1e1',
  rh_back_c: '#c4cbdc',
};

export function createMidnightDuchessHairRecipe():HairRecipe {
  const base = createRegularHumanHairRecipe();
  return hairRecipeSchema.parse({
    ...base,
    id: 'midnight_duchess_bob_v1',
    seed: 148,
    rimColor: '#f5f7ff',
    rimStrength: 0.34,
    guides: base.guides.map((guide) => ({
      ...guide,
      color: PLATINUM_BOB_COLORS[guide.id] ?? '#dfe3ee',
    })),
  });
}

/**
 * Opt-in 11A Lucina-inspired layered platinum bob recipe.
 * Uses overlapping tapered open ribbons/wedges (`profile: 'layered'` via `_layered_` id)
 * with zero schema changes and full backwards compatibility with legacy recipes.
 */
export function createMidnightDuchessLayeredBobRecipe():HairRecipe {
  return hairRecipeSchema.parse({
    version: 1,
    scalp: 'dojo-head-v1',
    id: 'midnight_duchess_layered_bob_v1',
    seed: 148,
    coverage: { enabled: true, part: 0.16, frontHem: 0.58, backHem: -0.46, volume: 1.0 },
    rimColor: '#f5f7ff',
    rimStrength: 0.34,
    dynamics: { fixedGroups: [0, 1], rearStiffness: 38, rearDamping: 9.0, rearImpulse: 1.35 },
    guides: [
      // Tier 1: Base forehead ribbons draping cleanly over the hairline (group 0, fixed)
      { id: 'mdl_bang_base_l', root: { azimuth: 29, elevation: 62 }, points: [[0.10, -0.34, 0.37], [0.16, -0.77, 0.42]], section: 'ribbon', width: 0.30, thickness: 0.28, taper: 0.44, twist: 6, form: 'soft', group: 0, color: '#dfe4f0', visible: true },
      { id: 'mdl_bang_base_c', root: { azimuth: 2, elevation: 64 }, points: [[0.03, -0.33, 0.42], [0.06, -0.75, 0.47]], section: 'ribbon', width: 0.30, thickness: 0.28, taper: 0.44, twist: 3, form: 'soft', group: 0, color: '#e4e8f3', visible: true },
      { id: 'mdl_bang_base_r', root: { azimuth: -25, elevation: 63 }, points: [[-0.08, -0.34, 0.40], [-0.15, -0.78, 0.44]], section: 'ribbon', width: 0.30, thickness: 0.28, taper: 0.44, twist: -6, form: 'soft', group: 0, color: '#dfe4f0', visible: true },
      // Tier 2: Asymmetric sharper wedge accent bangs layered cleanly in front (group 0, fixed)
      { id: 'mdl_bang_acc_l', root: { azimuth: 16, elevation: 64 }, points: [[0.08, -0.33, 0.45], [0.14, -0.74, 0.52]], section: 'wedge', width: 0.19, thickness: 0.42, taper: 0.58, twist: 9, form: 'soft', group: 0, color: '#f2f4fa', visible: true },
      { id: 'mdl_bang_acc_c', root: { azimuth: -7, elevation: 65 }, points: [[-0.04, -0.31, 0.48], [-0.08, -0.66, 0.54]], section: 'wedge', width: 0.16, thickness: 0.42, taper: 0.62, twist: -6, form: 'soft', group: 0, color: '#f5f7fc', visible: true },
      { id: 'mdl_bang_acc_r', root: { azimuth: -35, elevation: 61 }, points: [[-0.12, -0.34, 0.41], [-0.20, -0.79, 0.45]], section: 'wedge', width: 0.19, thickness: 0.42, taper: 0.56, twist: -10, form: 'soft', group: 0, color: '#edf0f8', visible: true },

      // Cheek-framing tapered wedge locks + primary side canopy + stepped accent layers (group 1, fixed)
      { id: 'mdl_cheek_l', root: { azimuth: 46, elevation: 55 }, points: [[0.20, -0.44, 0.28], [0.24, -0.98, 0.28], [0.10, -1.46, 0.24]], section: 'wedge', width: 0.21, thickness: 0.40, taper: 0.66, twist: 8, form: 'soft', group: 1, color: '#e6eaf4', visible: true },
      { id: 'mdl_cheek_r', root: { azimuth: -46, elevation: 55 }, points: [[-0.20, -0.44, 0.28], [-0.24, -1.02, 0.27], [-0.09, -1.54, 0.23]], section: 'wedge', width: 0.21, thickness: 0.40, taper: 0.64, twist: -8, form: 'soft', group: 1, color: '#e6eaf4', visible: true },
      { id: 'mdl_side_l', root: { azimuth: 76, elevation: 54 }, points: [[0.27, -0.48, 0.06], [0.29, -1.06, 0.05], [0.09, -1.62, 0.06]], section: 'lens', width: 0.38, thickness: 0.30, taper: 0.52, twist: 4, form: 'soft', group: 1, color: '#d7dce9', visible: true },
      { id: 'mdl_side_r', root: { azimuth: -76, elevation: 54 }, points: [[-0.27, -0.48, 0.06], [-0.29, -1.08, 0.05], [-0.09, -1.66, 0.06]], section: 'lens', width: 0.38, thickness: 0.30, taper: 0.52, twist: -4, form: 'soft', group: 1, color: '#d7dce9', visible: true },
      { id: 'mdl_side_acc_l', root: { azimuth: 64, elevation: 57 }, points: [[0.32, -0.42, 0.15], [0.35, -0.90, 0.15], [0.18, -1.32, 0.12]], section: 'wedge', width: 0.19, thickness: 0.40, taper: 0.62, twist: 10, form: 'soft', group: 1, color: '#eaedf6', visible: true },
      { id: 'mdl_side_acc_r', root: { azimuth: -64, elevation: 57 }, points: [[-0.32, -0.42, 0.15], [-0.35, -0.94, 0.14], [-0.17, -1.40, 0.12]], section: 'wedge', width: 0.19, thickness: 0.40, taper: 0.60, twist: -10, form: 'soft', group: 1, color: '#eaedf6', visible: true },

      // Overlapping rear bob canopy (clean nape clearance) + stepped rear wedge accents (group 2, dynamic)
      { id: 'mdl_rear_side_l', root: { azimuth: 105, elevation: 55 }, points: [[0.28, -0.48, -0.15], [0.30, -1.06, -0.18], [0.10, -1.58, -0.10]], section: 'lens', width: 0.40, thickness: 0.28, taper: 0.50, twist: 2, form: 'soft', group: 2, color: '#cfd5e4', visible: true },
      { id: 'mdl_rear_side_r', root: { azimuth: -105, elevation: 55 }, points: [[-0.28, -0.48, -0.15], [-0.30, -1.08, -0.18], [-0.10, -1.62, -0.10]], section: 'lens', width: 0.40, thickness: 0.28, taper: 0.50, twist: -2, form: 'soft', group: 2, color: '#cfd5e4', visible: true },
      { id: 'mdl_back_l', root: { azimuth: 140, elevation: 56 }, points: [[0.18, -0.48, -0.27], [0.19, -1.06, -0.31], [0.06, -1.55, -0.18]], section: 'lens', width: 0.42, thickness: 0.28, taper: 0.48, twist: 2, form: 'soft', group: 2, color: '#c8cfe0', visible: true },
      { id: 'mdl_back_r', root: { azimuth: -140, elevation: 56 }, points: [[-0.18, -0.48, -0.27], [-0.19, -1.08, -0.31], [-0.06, -1.59, -0.18]], section: 'lens', width: 0.42, thickness: 0.28, taper: 0.48, twist: -2, form: 'soft', group: 2, color: '#c8cfe0', visible: true },
      { id: 'mdl_back_c', root: { azimuth: 180, elevation: 57 }, points: [[0, -0.48, -0.35], [0, -1.06, -0.40], [0, -1.56, -0.23]], section: 'lens', width: 0.46, thickness: 0.30, taper: 0.46, twist: 0, form: 'soft', group: 2, color: '#c2cadc', visible: true },
      { id: 'mdl_rear_acc_l', root: { azimuth: 120, elevation: 57 }, points: [[0.29, -0.42, -0.24], [0.31, -0.88, -0.29], [0.16, -1.30, -0.24]], section: 'wedge', width: 0.20, thickness: 0.38, taper: 0.62, twist: 6, form: 'soft', group: 2, color: '#dde2ee', visible: true },
      { id: 'mdl_rear_acc_r', root: { azimuth: -120, elevation: 57 }, points: [[-0.29, -0.42, -0.24], [-0.31, -0.92, -0.29], [-0.16, -1.38, -0.24]], section: 'wedge', width: 0.20, thickness: 0.38, taper: 0.60, twist: -6, form: 'soft', group: 2, color: '#dde2ee', visible: true },
      { id: 'mdl_rear_acc_c', root: { azimuth: 168, elevation: 58 }, points: [[0.05, -0.42, -0.37], [0.06, -0.86, -0.42], [0.03, -1.28, -0.36]], section: 'wedge', width: 0.22, thickness: 0.38, taper: 0.62, twist: 4, form: 'soft', group: 2, color: '#d8deec', visible: true },
    ],
  });
}
export function createDuchessTargetHairRecipe():HairRecipe {
  return hairRecipeSchema.parse({
    version: 1,
    scalp: 'dojo-head-v1',
    id: 'duchess_target_bob_v1',
    seed: 214,
    coverage: { enabled: true, part: 0.38, frontHem: 0.56, backHem: -0.34, volume: 1.24 },
    rimColor: '#fff5e4',
    rimStrength: 0.22,
    dynamics: { fixedGroups: [0, 1], rearStiffness: 42, rearDamping: 9.5, rearImpulse: 1.2 },
    guides: [
      // Dominant broad angular platinum wedge sweeping from viewer-right crown (+24/+32) across brow to beyond viewer-left temple (-X)
      { id: 'dt_brow_sweep_main', root: { azimuth: 28, elevation: 68 }, points: [[-0.48, -0.34, 0.38], [-1.02, -0.68, 0.36], [-1.38, -0.88, 0.18]], section: 'wedge', width: 0.76, thickness: 0.46, taper: 0.58, twist: -8, form: 'angular', group: 0, color: '#f3ede0', visible: true },
      { id: 'dt_brow_sweep_edge', root: { azimuth: 18, elevation: 66 }, points: [[-0.42, -0.28, 0.47], [-0.90, -0.60, 0.48], [-1.22, -0.80, 0.30]], section: 'wedge', width: 0.56, thickness: 0.44, taper: 0.68, twist: -10, form: 'angular', group: 0, color: '#f6f1e6', visible: true },
      { id: 'dt_brow_counter', root: { azimuth: 42, elevation: 60 }, points: [[0.14, -0.34, 0.28], [0.24, -0.78, 0.24], [0.16, -1.16, 0.14]], section: 'wedge', width: 0.34, thickness: 0.40, taper: 0.72, twist: 8, form: 'angular', group: 0, color: '#e8dfcf', visible: true },
      // Widened angular temple and side bob locks extending to chin just above high collar (group 1, fixed)
      { id: 'dt_temple_l1', root: { azimuth: -48, elevation: 56 }, points: [[-0.28, -0.44, 0.27], [-0.36, -1.12, 0.25], [-0.14, -1.78, 0.17]], section: 'wedge', width: 0.38, thickness: 0.40, taper: 0.62, twist: -8, form: 'angular', group: 1, color: '#e6dcc9', visible: true },
      { id: 'dt_temple_r1', root: { azimuth: 50, elevation: 56 }, points: [[0.28, -0.44, 0.27], [0.36, -1.14, 0.25], [0.14, -1.80, 0.17]], section: 'wedge', width: 0.38, thickness: 0.40, taper: 0.62, twist: 8, form: 'angular', group: 1, color: '#e6dcc9', visible: true },
      { id: 'dt_side_l', root: { azimuth: -80, elevation: 54 }, points: [[-0.36, -0.48, 0.04], [-0.38, -1.18, 0.04], [-0.14, -1.84, 0.04]], section: 'lens', width: 0.52, thickness: 0.34, taper: 0.48, twist: -4, form: 'angular', group: 1, color: '#dfd3be', visible: true },
      { id: 'dt_side_r', root: { azimuth: 80, elevation: 54 }, points: [[0.36, -0.48, 0.04], [0.38, -1.18, 0.04], [0.14, -1.84, 0.04]], section: 'lens', width: 0.52, thickness: 0.34, taper: 0.48, twist: 4, form: 'angular', group: 1, color: '#dfd3be', visible: true },
      // Broad angular rear bob canopy ending at chin line above high collar (group 2, dynamic)
      { id: 'dt_rear_side_l', root: { azimuth: -112, elevation: 54 }, points: [[-0.34, -0.48, -0.18], [-0.36, -1.16, -0.22], [-0.12, -1.78, -0.10]], section: 'lens', width: 0.54, thickness: 0.32, taper: 0.46, twist: -2, form: 'angular', group: 2, color: '#d5c7b2', visible: true },
      { id: 'dt_rear_side_r', root: { azimuth: 112, elevation: 54 }, points: [[0.34, -0.48, -0.18], [0.36, -1.16, -0.22], [0.12, -1.78, -0.10]], section: 'lens', width: 0.54, thickness: 0.32, taper: 0.46, twist: 2, form: 'angular', group: 2, color: '#d5c7b2', visible: true },
      { id: 'dt_back_l', root: { azimuth: -146, elevation: 55 }, points: [[-0.22, -0.48, -0.28], [-0.22, -1.16, -0.34], [-0.08, -1.76, -0.18]], section: 'lens', width: 0.56, thickness: 0.32, taper: 0.44, twist: 0, form: 'angular', group: 2, color: '#cebfa7', visible: true },
      { id: 'dt_back_r', root: { azimuth: 146, elevation: 55 }, points: [[0.22, -0.48, -0.28], [0.22, -1.16, -0.34], [0.08, -1.76, -0.18]], section: 'lens', width: 0.56, thickness: 0.32, taper: 0.44, twist: 0, form: 'angular', group: 2, color: '#cebfa7', visible: true },
      { id: 'dt_back_c', root: { azimuth: 180, elevation: 56 }, points: [[0, -0.48, -0.34], [0, -1.18, -0.40], [0, -1.78, -0.20]], section: 'lens', width: 0.60, thickness: 0.34, taper: 0.44, twist: 0, form: 'angular', group: 2, color: '#c8b89f', visible: true },
    ],
  });
}

export function createGunwomanHairRecipe():HairRecipe {
  return hairRecipeSchema.parse({
    version: 1,
    scalp: 'dojo-head-v1',
    id: 'gunwoman_hair_v1',
    seed: 317,
    coverage: { enabled: true, part: 0.0, frontHem: 0.58, backHem: -0.48, volume: 1.14 },
    rimColor: '#4e5870',
    rimStrength: 0.24,
    dynamics: { fixedGroups: [0], rearStiffness: 24, rearDamping: 6.8, rearImpulse: 2.1 },
    guides: [
      // Contiguous tapered bangs across brow with center lock (group 0, fixed)
      { id: 'gw_bang_c', root: { azimuth: 0, elevation: 64 }, points: [[0, -0.30, 0.38], [0.02, -0.64, 0.40], [0.03, -0.84, 0.34]], section: 'wedge', width: 0.28, thickness: 0.36, taper: 0.78, twist: 0, form: 'angular', group: 0, color: '#1b1d24', visible: true },
      { id: 'gw_bang_l1', root: { azimuth: 18, elevation: 63 }, points: [[0.08, -0.30, 0.36], [0.16, -0.62, 0.36], [0.22, -0.82, 0.30]], section: 'wedge', width: 0.28, thickness: 0.36, taper: 0.78, twist: 6, form: 'angular', group: 0, color: '#1b1d24', visible: true },
      { id: 'gw_bang_l2', root: { azimuth: 38, elevation: 59 }, points: [[0.16, -0.32, 0.28], [0.26, -0.66, 0.26], [0.30, -0.90, 0.18]], section: 'wedge', width: 0.26, thickness: 0.34, taper: 0.80, twist: 8, form: 'angular', group: 0, color: '#181a20', visible: true },
      { id: 'gw_bang_r1', root: { azimuth: -18, elevation: 63 }, points: [[-0.08, -0.30, 0.36], [-0.16, -0.62, 0.36], [-0.22, -0.82, 0.30]], section: 'wedge', width: 0.28, thickness: 0.36, taper: 0.78, twist: -6, form: 'angular', group: 0, color: '#1b1d24', visible: true },
      { id: 'gw_bang_r2', root: { azimuth: -38, elevation: 59 }, points: [[-0.16, -0.32, 0.28], [-0.26, -0.66, 0.26], [-0.30, -0.90, 0.18]], section: 'wedge', width: 0.26, thickness: 0.34, taper: 0.80, twist: -8, form: 'angular', group: 0, color: '#181a20', visible: true },
      // Off-center solid-looking rounded angular bun wrapping overlapping thicker lenses/wedges with wide arch (group 0, fixed)
      { id: 'gw_bun_a', root: { azimuth: 38, elevation: 72 }, points: [[0.22, 0.28, -0.06], [0.44, 0.36, -0.24], [0.28, 0.10, -0.44], [0.06, -0.08, -0.38]], section: 'lens', width: 0.38, thickness: 0.78, taper: 0.44, twist: 22, form: 'angular', group: 0, color: '#20232c', visible: true },
      { id: 'gw_bun_b', root: { azimuth: 56, elevation: 68 }, points: [[0.26, 0.18, -0.18], [0.42, 0.04, -0.38], [0.18, -0.14, -0.46]], section: 'wedge', width: 0.34, thickness: 0.74, taper: 0.48, twist: -20, form: 'angular', group: 0, color: '#191b22', visible: true },
      { id: 'gw_bun_c', root: { azimuth: 24, elevation: 76 }, points: [[0.14, 0.30, -0.14], [0.34, 0.26, -0.38], [0.18, 0.02, -0.42]], section: 'lens', width: 0.34, thickness: 0.72, taper: 0.48, twist: 14, form: 'angular', group: 0, color: '#232630', visible: true },
      // Two thicker graphic side locks descending to mid-chest (group 1, subtle sway)
      { id: 'gw_side_lock_l', root: { azimuth: 60, elevation: 50 }, points: [[0.24, -0.58, 0.26], [0.34, -1.62, 0.42], [0.20, -2.92, 0.56], [0.08, -4.25, 0.50]], section: 'lens', width: 0.24, thickness: 0.46, taper: 0.68, twist: 10, form: 'angular', group: 1, color: '#1a1c24', visible: true },
      { id: 'gw_side_lock_r', root: { azimuth: -60, elevation: 50 }, points: [[-0.24, -0.58, 0.26], [-0.34, -1.62, 0.42], [-0.20, -2.92, 0.56], [-0.08, -4.25, 0.50]], section: 'lens', width: 0.24, thickness: 0.46, taper: 0.68, twist: -10, form: 'angular', group: 1, color: '#1a1c24', visible: true },
      // Long broad rear mass to waist with overlapping sheets to close gaps (group 2, dynamic)
      { id: 'gw_rear_sheet_c', root: { azimuth: 180, elevation: 52 }, points: [[0, -0.64, -0.32], [0, -1.96, -0.58], [0, -3.48, -0.78], [0, -4.96, -0.80], [0, -6.35, -0.72]], section: 'ribbon', width: 0.68, thickness: 0.38, taper: 0.34, twist: 0, form: 'soft', group: 2, color: '#15171d', visible: true },
      { id: 'gw_rear_sheet_l1', root: { azimuth: 152, elevation: 52 }, points: [[0.14, -0.62, -0.30], [0.22, -1.92, -0.54], [0.20, -3.40, -0.72], [0.16, -4.82, -0.74], [0.10, -6.15, -0.66]], section: 'ribbon', width: 0.54, thickness: 0.36, taper: 0.38, twist: 4, form: 'soft', group: 2, color: '#171920', visible: true },
      { id: 'gw_rear_sheet_r1', root: { azimuth: -152, elevation: 52 }, points: [[-0.14, -0.62, -0.30], [-0.22, -1.92, -0.54], [-0.20, -3.40, -0.72], [-0.16, -4.82, -0.74], [-0.10, -6.15, -0.66]], section: 'ribbon', width: 0.54, thickness: 0.36, taper: 0.38, twist: -4, form: 'soft', group: 2, color: '#171920', visible: true },
      { id: 'gw_rear_sheet_l2', root: { azimuth: 118, elevation: 50 }, points: [[0.24, -0.60, -0.24], [0.34, -1.88, -0.46], [0.30, -3.28, -0.62], [0.24, -4.60, -0.64], [0.16, -5.85, -0.56]], section: 'ribbon', width: 0.48, thickness: 0.34, taper: 0.42, twist: 6, form: 'soft', group: 2, color: '#181a21', visible: true },
      { id: 'gw_rear_sheet_r2', root: { azimuth: -118, elevation: 50 }, points: [[-0.24, -0.60, -0.24], [-0.34, -1.88, -0.46], [-0.30, -3.28, -0.62], [-0.24, -4.60, -0.64], [-0.16, -5.85, -0.56]], section: 'ribbon', width: 0.48, thickness: 0.34, taper: 0.42, twist: -6, form: 'soft', group: 2, color: '#181a21', visible: true },
    ],
  });
}

/**
 * Generic editable tapered long ponytail recipe for motion comparison.
 * Rigid cap/root groups (0, 1) stay anchored to the head while the long rear tail (group 2)
 * uses damped secondary motion.
 */
export function createLongPonytailHairRecipe():HairRecipe {
  return hairRecipeSchema.parse({
    version: 1,
    scalp: 'dojo-head-v1',
    id: 'long_ponytail_v1',
    seed: 409,
    coverage: { enabled: true, part: 0.0, frontHem: 0.56, backHem: -0.42, volume: 1.08 },
    rimColor: '#c9d2e6',
    rimStrength: 0.24,
    dynamics: { fixedGroups: [0, 1], rearStiffness: 22, rearDamping: 6.2, rearImpulse: 2.2 },
    guides: [
      // Rigid crown/brow cap locks (group 0, fixed)
      { id: 'pt_crown_l', root: { azimuth: -46, elevation: 62 }, points: [[-0.14, -0.24, 0.16], [-0.22, -0.58, 0.08]], section: 'lens', width: 0.30, thickness: 0.34, taper: 0.65, twist: -4, form: 'soft', group: 0, color: '#3b4252', visible: true },
      { id: 'pt_crown_r', root: { azimuth: 46, elevation: 62 }, points: [[0.14, -0.24, 0.16], [0.22, -0.58, 0.08]], section: 'lens', width: 0.30, thickness: 0.34, taper: 0.65, twist: 4, form: 'soft', group: 0, color: '#3b4252', visible: true },
      { id: 'pt_bang_l', root: { azimuth: -20, elevation: 62 }, points: [[-0.08, -0.32, 0.30], [-0.14, -0.70, 0.32]], section: 'wedge', width: 0.22, thickness: 0.32, taper: 0.85, twist: -6, form: 'soft', group: 0, color: '#434c5e', visible: true },
      { id: 'pt_bang_r', root: { azimuth: 20, elevation: 62 }, points: [[0.08, -0.32, 0.30], [0.14, -0.70, 0.32]], section: 'wedge', width: 0.22, thickness: 0.32, taper: 0.85, twist: 6, form: 'soft', group: 0, color: '#434c5e', visible: true },
      // Rigid side/tie root anchor (group 1, fixed)
      { id: 'pt_tie_root', root: { azimuth: 180, elevation: 44 }, points: [[0, -0.14, -0.18], [0, -0.36, -0.44], [0, -0.56, -0.62]], section: 'lens', width: 0.26, thickness: 0.68, taper: 0.55, twist: 0, form: 'soft', group: 1, color: '#2e3440', visible: true },
      // Damped tapered long ponytail strands (group 2, dynamic)
      { id: 'pt_tail_main', root: { azimuth: 180, elevation: 40 }, points: [[0, -0.38, -0.56], [0, -1.36, -0.82], [0, -2.58, -0.90], [0, -3.78, -0.78]], section: 'lens', width: 0.40, thickness: 0.62, taper: 0.92, twist: 0, form: 'soft', group: 2, color: '#3b4252', visible: true },
      { id: 'pt_tail_l', root: { azimuth: 164, elevation: 40 }, points: [[0.10, -0.40, -0.54], [0.16, -1.32, -0.78], [0.14, -2.42, -0.84], [0.06, -3.48, -0.72]], section: 'wedge', width: 0.26, thickness: 0.48, taper: 1.05, twist: 6, form: 'soft', group: 2, color: '#434c5e', visible: true },
      { id: 'pt_tail_r', root: { azimuth: -164, elevation: 40 }, points: [[-0.10, -0.40, -0.54], [-0.16, -1.32, -0.78], [-0.14, -2.42, -0.84], [-0.06, -3.48, -0.72]], section: 'wedge', width: 0.26, thickness: 0.48, taper: 1.05, twist: -6, form: 'soft', group: 2, color: '#434c5e', visible: true },
    ],
  });
}

export function parseHairRecipe(json:string):HairRecipe {
  if(json.length>200000) throw new Error('Recipe exceeds the size limit');
  return hairRecipeSchema.parse(JSON.parse(json));
}
export function serializeHairRecipe(recipe:HairRecipe):string {
  return JSON.stringify(hairRecipeSchema.parse(recipe),null,2);
}

const DUCHESS_BASE_RECIPE_IDS = new Set([
  'midnight_duchess_bob_v1',
  'midnight_duchess_hair_v1',
]);

let cachedCanonicalDuchessBaseJson: string | null = null;

function getCanonicalDuchessBaseJson(): string {
  if (cachedCanonicalDuchessBaseJson === null) {
    cachedCanonicalDuchessBaseJson = serializeHairRecipe(createMidnightDuchessHairRecipe());
  }
  return cachedCanonicalDuchessBaseJson;
}

/**
 * Returns true only when `recipe` is an unmodified Midnight Duchess base recipe
 * (`midnight_duchess_bob_v1` or its `midnight_duchess_hair_v1` alias).
 * Any edit to guides, points, coverage, seed, rim, or dynamics returns false.
 */
export function isUntouchedMidnightDuchessBaseRecipe(recipe: HairRecipe): boolean {
  if (!DUCHESS_BASE_RECIPE_IDS.has(recipe.id)) return false;
  return serializeHairRecipe({ ...recipe, id: 'midnight_duchess_bob_v1' }) === getCanonicalDuchessBaseJson();
}

/**
 * Explicitly resolves an untouched enhanced preset into its editable source recipe
 * before editing begins. Already-customized or non-matching recipes are cloned as-is.
 */
export function resolveEditableHairRecipe(
  recipe: HairRecipe,
  options?: { useLayeredDuchessBob?: boolean },
): HairRecipe {
  if (options?.useLayeredDuchessBob && isUntouchedMidnightDuchessBaseRecipe(recipe)) {
    return createMidnightDuchessLayeredBobRecipe();
  }
  return parseHairRecipe(serializeHairRecipe(recipe));
}
