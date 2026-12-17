import { z } from 'zod';

export const HAIR_LAB_RECIPE_STORAGE_KEY = 'character-dojo.hair-lab.recipe.v1';

const finite=(min:number,max:number)=>z.number().finite().min(min).max(max);
export const hairPointSchema=z.tuple([finite(-4,4),finite(-4,4),finite(-4,4)]);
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
export const hairRecipeSchema=z.object({
  version:z.literal(1), scalp:z.literal('dojo-head-v1'),
  id:z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/), seed:z.number().int().min(0).max(2147483647),
  coverage:z.object({
    enabled:z.boolean(), part:finite(-1,1), frontHem:finite(-.4,.65),
    backHem:finite(-1.3,.15), volume:finite(1.16,1.55)
  }).strict(),
  guides:z.array(hairGuideSchema).max(32),
  rimColor:z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  rimStrength:finite(0,2).optional(),
  dynamics:hairDynamicsSchema.optional(),
}).strict().superRefine((r,ctx)=>{
  const ids=new Set<string>();
  r.guides.forEach((g,i)=>{
    if(ids.has(g.id)) ctx.addIssue({code:z.ZodIssueCode.custom,path:['guides',i,'id'],message:'Duplicate guide ID'});
    ids.add(g.id);
  });
});
export type HairRecipe=z.infer<typeof hairRecipeSchema>;
export type HairGuide=z.infer<typeof hairGuideSchema>;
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
    coverage:{enabled:true,part:0.06,frontHem:0.32,backHem:-0.82,volume:1.22},
    rimColor:'#d8c8bc',
    rimStrength:0.35,
    dynamics:{fixedGroups:[0,1],rearStiffness:34,rearDamping:8.0,rearImpulse:1.8},
    guides:[
      // Parted forehead bangs (matched to Jumper_06.Hair overhang)
      {id:'rh_bang_c',root:{azimuth:2,elevation:68},points:[[0.0,-0.32,0.22],[0.03,-0.66,0.18]],section:'ribbon',width:0.32,thickness:0.46,taper:0.65,twist:0,form:'soft',group:0,color:'#d8bfa9',visible:true},
      {id:'rh_bang_l',root:{azimuth:24,elevation:64},points:[[0.08,-0.34,0.20],[0.14,-0.70,0.16]],section:'ribbon',width:0.28,thickness:0.46,taper:0.65,twist:4,form:'soft',group:0,color:'#d8bfa9',visible:true},
      {id:'rh_bang_r',root:{azimuth:-24,elevation:64},points:[[-0.08,-0.34,0.20],[-0.14,-0.70,0.16]],section:'ribbon',width:0.28,thickness:0.46,taper:0.65,twist:-4,form:'soft',group:0,color:'#d8bfa9',visible:true},
      // Cheek-framing bob locks
      {id:'rh_side_l',root:{azimuth:62,elevation:42},points:[[0.22,-0.55,0.12],[0.26,-1.18,0.10],[0.16,-1.68,0.14]],section:'lens',width:0.26,thickness:0.52,taper:0.65,twist:0,form:'soft',group:1,color:'#d2b7a0',visible:true},
      {id:'rh_side_r',root:{azimuth:-62,elevation:42},points:[[-0.22,-0.55,0.12],[-0.26,-1.18,0.10],[-0.16,-1.68,0.14]],section:'lens',width:0.26,thickness:0.52,taper:0.65,twist:0,form:'soft',group:1,color:'#d2b7a0',visible:true},
      // Layered rear bob mass tapering cleanly at nape
      {id:'rh_back_l',root:{azimuth:118,elevation:38},points:[[0.24,-0.62,-0.12],[0.28,-1.28,-0.18],[0.18,-1.72,-0.08]],section:'lens',width:0.38,thickness:0.58,taper:0.62,twist:0,form:'soft',group:2,color:'#ccb098',visible:true},
      {id:'rh_back_r',root:{azimuth:-118,elevation:38},points:[[-0.24,-0.62,-0.12],[-0.28,-1.28,-0.18],[-0.18,-1.72,-0.08]],section:'lens',width:0.38,thickness:0.58,taper:0.62,twist:0,form:'soft',group:2,color:'#ccb098',visible:true},
      {id:'rh_back_c',root:{azimuth:180,elevation:36},points:[[0,-0.65,-0.18],[0,-1.32,-0.24],[0,-1.74,-0.14]],section:'lens',width:0.44,thickness:0.62,taper:0.60,twist:0,form:'soft',group:2,color:'#c6a990',visible:true},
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
