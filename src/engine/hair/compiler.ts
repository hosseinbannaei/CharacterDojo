import * as THREE from 'three';
import { headProfile, headSection, scalpRoot } from './scalp';
import { hairRecipeSchema, type HairRecipe } from './recipe';
import { appendHairSweep, type HairBuffers } from './sweep';

export type HairDetail='low'|'high';
export type GuideBinding={id:string; root:[number,number,number]; start:number; count:number};
export type CompiledHair={
  position:Float32Array; tint:Float32Array; uv:Float32Array; index:Uint32Array;
  weights:Float32Array; groups:Uint8Array; bindings:GuideBinding[];
  bounds:{min:[number,number,number]; max:[number,number,number]};
  diagnostics:string[];
};

/** Deterministic head-local geometry. No renderer, browser state, or asset loading. */
export function compileHairRecipe(input:HairRecipe, detail:HairDetail='high'):CompiledHair {
  const recipe=hairRecipeSchema.parse(input);
  const out:HairBuffers={positions:[],colors:[],uvs:[],indices:[],weights:[],groups:[]};
  const bindings:GuideBinding[]=[], diagnostics:string[]=[];
  if(recipe.coverage.enabled) {
    const c=recipe.coverage, count=detail==='high'?48:24;
    const vLift=Math.max(0,c.volume-1.0);
    const roof:[number,number][]=[
      [1.11+vLift*.28,.14*c.volume],
      [1.06+vLift*.24,.40*c.volume],
      [0.96+vLift*.18,.63*c.volume],
      [0.80+vLift*.10,.77*c.volume],
    ];
    const baseHex = recipe.guides.find((g) => g.visible)?.color ?? '#383744';
    const tint=new THREE.Color(baseHex), start=out.positions.length/3;
    const rows=8;
    for(let r=0;r<rows;r++) for(let i=0;i<=count;i++) {
      const s=(i%count)/count*12, k=Math.floor(s), u=s-k;
      const a=headSection[k], b=headSection[(k+1)%12];
      const x=THREE.MathUtils.lerp(a[0],b[0],u), z=THREE.MathUtils.lerp(a[1],b[1],u);
      const edge=THREE.MathUtils.lerp(c.backHem,c.frontHem+c.part*x*.18,THREE.MathUtils.smoothstep(z,0,.8));
      let y:number, px:number, pz:number;
      if(r<4) {
        const [h,scale]=roof[r]; y=h;
        px=x*scale+c.part*-.14*(1-r/3); pz=z*scale;
      } else {
        y=THREE.MathUtils.lerp(.57,edge,[0,.48,1,1][r-4]);
        const [w,f,bk]=headProfile(y), bevel=r===7?.90:1;
        px=x*w*c.volume*bevel; pz=z*(z>=0?f:bk)*c.volume*bevel;
        if(r===7) y+=.055;
      }
      out.positions.push(px,y,pz); out.colors.push(tint.r,tint.g,tint.b);
      out.uvs.push(i/count*8,r/(rows-1)); out.weights.push(0); out.groups.push(0);
      if(r && i<count) {
        const v=start+r*(count+1)+i, prev=v-count-1;
        out.indices.push(prev,v,prev+1,prev+1,v,v+1);
      }
    }
    const pole=out.positions.length/3;
    out.positions.push(c.part*-.14,1.125+vLift*.28,0); out.colors.push(tint.r,tint.g,tint.b);
    out.uvs.push(.5,0); out.weights.push(0); out.groups.push(0);
    for(let i=0;i<count;i++) out.indices.push(pole,start+i,start+i+1);
  }
  for(const guide of recipe.guides) {
    const root=scalpRoot(guide.root.azimuth,guide.root.elevation,recipe.coverage.enabled ? recipe.coverage.volume : undefined);
    if(!guide.visible) { bindings.push({id:guide.id,root,start:out.positions.length/3,count:0}); continue; }
    const points=[root,...guide.points.map(p=>p.map((v,i)=>v+root[i]))];
    const span=appendHairSweep(out,points,guide.width,parseInt(guide.color.slice(1),16),{
      form:guide.form,steps:detail==='high'?18:10,section:guide.section,thickness:guide.thickness,
      taper:guide.taper,twist:guide.twist,group:guide.group,moving:true
    });
    bindings.push({id:guide.id,root,...span});
    if(guide.points.some(p=>p.every(v=>Math.abs(v)<.06))) diagnostics.push(guide.id+': control point is very close to its root');
  }
  const pos=new Float32Array(out.positions), box=new THREE.Box3();
  for(let i=0;i<pos.length;i+=3) box.expandByPoint(new THREE.Vector3(pos[i],pos[i+1],pos[i+2]));
  if(box.isEmpty()) box.set(new THREE.Vector3(),new THREE.Vector3());
  return {position:pos,tint:new Float32Array(out.colors),uv:new Float32Array(out.uvs),
    index:new Uint32Array(out.indices),weights:new Float32Array(out.weights),groups:new Uint8Array(out.groups),
    bindings,bounds:{min:box.min.toArray() as [number,number,number],max:box.max.toArray() as [number,number,number]},diagnostics};
}
