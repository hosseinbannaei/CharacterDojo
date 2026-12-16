import * as THREE from 'three';
import { headFrontDepth } from './scalp';

export type HairBuffers={positions:number[]; colors:number[]; weights:number[]; groups:number[]; uvs:number[]; indices:number[]};
export type SweepOptions={form:'angular'|'soft'; steps:number; section?:'lens'|'wedge'|'ribbon';
  thickness?:number; taper?:number; twist?:number; group?:number; moving?:boolean; facing?:boolean};

export function appendHairSweep(out:HairBuffers, points:number[][], width:number, color:number, opt:SweepOptions) {
  const {positions,colors,weights,groups,uvs,indices}=out;
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p as [number,number,number])));
  const base=positions.length/3, tint=new THREE.Color(color), sides=6;
  for(let i=0;i<=opt.steps;i++) {
    const t=i/opt.steps, c=curve.getPoint(t), tangent=curve.getTangent(t);
    if(opt.form==='angular') {
      const q=t*(points.length-1), k=Math.min(points.length-2,Math.floor(q));
      const a=new THREE.Vector3(...points[k] as [number,number,number]);
      const b=new THREE.Vector3(...points[k+1] as [number,number,number]);
      c.lerp(a.lerp(b,q-k),.65);
    }
    if(opt.facing && !opt.moving && c.y<1.04 && c.y>-.2)
      c.z=Math.max(c.z,Math.sqrt(Math.max(0,1-c.x*c.x-c.y*c.y))*.99+.065);
    const outward=opt.facing ? new THREE.Vector3(0,0,1) : new THREE.Vector3(c.x,c.y*.7,c.z).normalize();
    const across=new THREE.Vector3().crossVectors(tangent,outward).normalize();
    if(across.lengthSq()<.01) across.set(1,0,0);
    const normal=new THREE.Vector3().crossVectors(across,tangent).normalize();
    const angle=THREE.MathUtils.degToRad(opt.twist??0)*t;
    across.applyAxisAngle(tangent,angle); normal.applyAxisAngle(tangent,angle);
    const w=width*Math.pow(Math.max(.00001,Math.sin(Math.PI*(.12+.88*t))),opt.taper??.68);
    for(let j=0;j<sides;j++) {
      const a=j/sides*Math.PI*2, u=Math.cos(a);
      let depth=Math.sin(a);
      if(opt.section==='wedge') depth= j===1 ? 1.35 : j===2 ? .55 : depth;
      if(opt.section==='ribbon') depth*=.25;
      const v=c.clone().addScaledVector(across,u*w).addScaledVector(normal,depth*w*(opt.thickness??.52));
      if(opt.facing && !opt.moving) v.z=Math.max(v.z,headFrontDepth(v.x,v.y)+.045);
      positions.push(v.x,v.y,v.z); colors.push(tint.r,tint.g,tint.b); uvs.push((u+1)*.5,t);
      weights.push(opt.moving ? Math.pow(t,1.6) : 0); groups.push(opt.group??0);
      if(i<opt.steps) {
        const n=base+i*sides+j, next=base+i*sides+(j+1)%sides;
        indices.push(n,n+sides,next,next,n+sides,next+sides);
      }
    }
  }
  return {start:base,count:positions.length/3-base};
}
