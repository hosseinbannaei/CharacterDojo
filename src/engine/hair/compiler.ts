import * as THREE from 'three';
import { headProfile, headSection, scalpRoot } from './scalp';
import { hairRecipeSchema, type HairRecipe } from './recipe';
import { appendHairSweep, type HairBuffers } from './sweep';
import { getGuideAdjustment, resolveGuideWithFit } from './fitting';

export type HairDetail='low'|'high';
export type CompileHairOptions={lockStyle?:'legacy'|'layered'|'sculpted'; headWidth?:number};
export type GuideBinding={id:string; root:[number,number,number]; start:number; count:number};
export type CompiledHair={
  position:Float32Array; tint:Float32Array; uv:Float32Array; tangent:Float32Array; index:Uint32Array;
  weights:Float32Array; groups:Uint8Array; bindings:GuideBinding[];
  bounds:{min:[number,number,number]; max:[number,number,number]};
  diagnostics:string[];
};

function resolveLockProfile(recipe:HairRecipe, options?:CompileHairOptions):'closed'|'layered'|'sculpted' {
  if(options?.lockStyle==='sculpted') return 'sculpted';
  if(options?.lockStyle==='layered') return 'layered';
  if(options?.lockStyle==='legacy') return 'closed';
  if(recipe.id==='duchess_target_bob_v1' || recipe.id==='gunwoman_hair_v1') return 'sculpted';
  return recipe.id.includes('_layered_') ? 'layered' : 'closed';
}

function serratedWave(theta:number, seed:number):number {
  const phase=(seed%97)*0.17;
  const saw1=2*Math.abs(((theta/(Math.PI*2)*7+phase)%1+1)%1-.5)-1;
  const saw2=Math.sin(theta*11+phase*2.3);
  return saw1*0.65+saw2*0.35;
}

/** Deterministic head-local geometry. No renderer, browser state, or asset loading. */
export function compileHairRecipe(input:HairRecipe, detail:HairDetail='high', options?:CompileHairOptions):CompiledHair {
  const recipe=hairRecipeSchema.parse(input);
  const profile=resolveLockProfile(recipe,options);
  const layered=profile!=='closed';
  const headWidth=options?.headWidth;
  const out:HairBuffers={positions:[],colors:[],uvs:[],tangents:[],indices:[],weights:[],groups:[]};
  const bindings:GuideBinding[]=[], diagnostics:string[]=[];
  if(recipe.coverage.enabled) {
    const c=recipe.coverage;
    const count=layered ? (detail==='high'?36:20) : (detail==='high'?48:24);
    const vLift=Math.max(0,c.volume-1.0);
    const roof:[number,number][]=layered
      ? [
          [1.12+vLift*.26,.18*c.volume],
          [1.05+vLift*.22,.40*c.volume],
          [0.95+vLift*.16,.58*c.volume],
          [0.80+vLift*.10,.74*c.volume],
        ]
      : [
          [1.11+vLift*.28,.14*c.volume],
          [1.06+vLift*.24,.40*c.volume],
          [0.96+vLift*.18,.63*c.volume],
          [0.80+vLift*.10,.77*c.volume],
        ];
    const baseHex = recipe.guides.find((g) => g.visible)?.color ?? '#383744';
    const tint=new THREE.Color(baseHex), start=out.positions.length/3;
    const rows=layered ? 7 : 8;
    for(let r=0;r<rows;r++) for(let i=0;i<=count;i++) {
      const s=(i%count)/count*12, k=Math.floor(s), u=s-k;
      const a=headSection[k], b=headSection[(k+1)%12];
      const x=THREE.MathUtils.lerp(a[0],b[0],u), z=THREE.MathUtils.lerp(a[1],b[1],u);
      const frontBlend=THREE.MathUtils.smoothstep(z,0,.8);
      let edge=THREE.MathUtils.lerp(c.backHem,c.frontHem+c.part*x*.18,frontBlend);
      if(layered) {
        const theta=Math.atan2(x,z);
        const wave=serratedWave(theta,recipe.seed);
        const amp=THREE.MathUtils.lerp(0.055,0.015,frontBlend);
        edge+=wave*amp-THREE.MathUtils.lerp(0.02,0.0,frontBlend);
      }
      let y:number, px:number, pz:number, shade=1;
      if(r<4) {
        const [h,scale]=roof[r]; y=h;
        if(layered) {
          const [w,f,bk]=headProfile(y);
          const fit=THREE.MathUtils.lerp(1.05,.99,frontBlend)*c.volume*1.04;
          px=x*Math.max(w*fit,scale*.95)+c.part*-.06*(1-r/3);
          pz=z*Math.max((z>=0?f:bk)*fit,scale*.95);
          shade=THREE.MathUtils.lerp(0.92,0.97,r/3);
        } else {
          px=x*scale+c.part*-.14*(1-r/3); pz=z*scale;
        }
      } else if(layered) {
        y=THREE.MathUtils.lerp(.57,edge,[0,.55,1][r-4]);
        const [w,f,bk]=headProfile(y);
        const bevel=r===rows-1?.94:1;
        // Tuck the front skirt slightly behind bangs so no horizontal cap crease peeks through.
        const frontRecess=THREE.MathUtils.lerp(1.0,.96,frontBlend);
        px=x*w*c.volume*bevel*frontRecess; pz=z*(z>=0?f:bk)*c.volume*bevel*frontRecess;
        if(r===rows-1) { y+=.03; shade=THREE.MathUtils.lerp(0.80,0.92,frontBlend); }
        else shade=THREE.MathUtils.lerp(0.96,0.92,(r-4)/1);
      } else {
        y=THREE.MathUtils.lerp(.57,edge,[0,.48,1,1][r-4]);
        const [w,f,bk]=headProfile(y), bevel=r===7?.90:1;
        px=x*w*c.volume*bevel; pz=z*(z>=0?f:bk)*c.volume*bevel;
        if(r===7) y+=.055;
      }
      out.positions.push(px,y,pz); out.colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
      out.uvs.push(i/count*8,r/(rows-1)); out.weights.push(0); out.groups.push(0);
      if(r && i<count) {
        const v=start+r*(count+1)+i, prev=v-count-1;
        out.indices.push(prev,v,prev+1,prev+1,v,v+1);
      }
    }
    const pole=out.positions.length/3;
    const poleShade=layered ? 0.90 : 1;
    out.positions.push(c.part*(layered?-.06:-.14),layered?1.135+vLift*.26:1.125+vLift*.28,0);
    out.colors.push(tint.r*poleShade,tint.g*poleShade,tint.b*poleShade);
    out.uvs.push(.5,0); out.weights.push(0); out.groups.push(0);
    for(let i=0;i<count;i++) out.indices.push(pole,start+i,start+i+1);
    const tmpTan=new THREE.Vector3();
    for(let r=0;r<rows;r++) for(let i=0;i<=count;i++) {
      const idx=start+r*(count+1)+i;
      const r0=r<rows-1 ? idx : idx-(count+1);
      const r1=r<rows-1 ? idx+(count+1) : idx;
      tmpTan.set(
        out.positions[r1*3]-out.positions[r0*3],
        out.positions[r1*3+1]-out.positions[r0*3+1],
        out.positions[r1*3+2]-out.positions[r0*3+2],
      );
      if(tmpTan.lengthSq()>1e-8) tmpTan.normalize(); else tmpTan.set(0,-1,0);
      out.tangents.push(tmpTan.x,tmpTan.y,tmpTan.z);
    }
    out.tangents.push(0,-1,0);
  }
  const guideSteps=layered ? (detail==='high'?12:7) : (detail==='high'?18:10);
  for(const guide of recipe.guides) {
    const baseRoot=scalpRoot(guide.root.azimuth,guide.root.elevation,recipe.coverage.enabled ? recipe.coverage.volume : undefined);
    const adj=getGuideAdjustment(recipe,guide.id);
    const hasFitOrAdj=adj!==undefined || (headWidth!==undefined && headWidth!==1);
    const resolved=hasFitOrAdj ? resolveGuideWithFit(guide,adj,headWidth??1) : null;
    const root:[number,number,number]=resolved
      ? [baseRoot[0]+resolved.rootOffset[0],baseRoot[1]+resolved.rootOffset[1],baseRoot[2]+resolved.rootOffset[2]]
      : baseRoot;
    const localPoints=resolved ? resolved.points : guide.points;
    if(!guide.visible) { bindings.push({id:guide.id,root,start:out.positions.length/3,count:0}); continue; }
    const points=[root,...localPoints.map(p=>p.map((v,i)=>v+root[i]))];
    const span=appendHairSweep(out,points,guide.width,parseInt(guide.color.slice(1),16),{
      form:guide.form,steps:guideSteps,section:guide.section,thickness:guide.thickness,
      taper:guide.taper,twist:guide.twist,group:guide.group,moving:true,
      profile,
    });
    bindings.push({id:guide.id,root,...span});
    if(localPoints.some(p=>p.every(v=>Math.abs(v)<.06))) diagnostics.push(guide.id+': control point is very close to its root');
  }
  const pos=new Float32Array(out.positions), box=new THREE.Box3();
  for(let i=0;i<pos.length;i+=3) box.expandByPoint(new THREE.Vector3(pos[i],pos[i+1],pos[i+2]));
  if(box.isEmpty()) box.set(new THREE.Vector3(),new THREE.Vector3());
  return {position:pos,tint:new Float32Array(out.colors),uv:new Float32Array(out.uvs),
    tangent:new Float32Array(out.tangents),
    index:new Uint32Array(out.indices),weights:new Float32Array(out.weights),groups:new Uint8Array(out.groups),
    bindings,bounds:{min:box.min.toArray() as [number,number,number],max:box.max.toArray() as [number,number,number]},diagnostics};
}
