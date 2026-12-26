import * as THREE from 'three';
import { headFrontDepth } from './scalp';

export type HairBuffers={positions:number[]; colors:number[]; weights:number[]; groups:number[]; uvs:number[]; tangents:number[]; indices:number[]};
export type SweepOptions={form:'angular'|'soft'; steps:number; section?:'lens'|'wedge'|'ribbon';
  thickness?:number; taper?:number; twist?:number; group?:number; moving?:boolean; facing?:boolean;
  profile?:'closed'|'layered'|'sculpted'};

type LayeredCrossSection={u:number[]; depth:number[]};
const LAYERED_SECTIONS:Record<'lens'|'wedge'|'ribbon', LayeredCrossSection>={
  wedge:{u:[1,0,-1], depth:[-.22,1,-.22]},
  lens:{u:[1,.36,-.36,-1], depth:[-.22,.72,.72,-.22]},
  ribbon:{u:[1,0,-1], depth:[-.08,.36,-.08]},
};

const SCULPTED_SECTIONS:Record<'lens'|'wedge'|'ribbon', LayeredCrossSection>={
  wedge:{u:[1,.18,-1], depth:[-.26,1.15,-.18]},
  lens:{u:[1,.40,-.40,-1], depth:[-.18,.78,.78,-.18]},
  ribbon:{u:[1,.35,-.35,-1], depth:[-.06,.22,.22,-.06]},
};

/**
 * Parallel-transport (Bishop frame) open sweep for sculpted low-poly recipes.
 * Produces smooth orientation along curved vertical/horizontal locks and finite zero-width tips.
 */
function appendSculptedHairSweep(out:HairBuffers, points:number[][], width:number, color:number, opt:SweepOptions) {
  const {positions,colors,weights,groups,uvs,tangents,indices}=out;
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p as [number,number,number])));
  const base=positions.length/3, tint=new THREE.Color(color);
  const section=SCULPTED_SECTIONS[opt.section??'lens'];
  const cols=section.u.length;
  const thickness=opt.thickness??.52;
  const taper=opt.taper??.68;
  const twistRad=THREE.MathUtils.degToRad(opt.twist??0);
  const group=opt.group??0;

  const sampleCenter=(t:number)=>{
    const c=curve.getPoint(t);
    if(opt.form==='angular') {
      const q=t*(points.length-1), k=Math.min(points.length-2,Math.floor(q));
      const a=new THREE.Vector3(...points[k] as [number,number,number]);
      const b=new THREE.Vector3(...points[k+1] as [number,number,number]);
      c.lerp(a.lerp(b,q-k),.65);
    }
    return c;
  };

  let prevTangent=curve.getTangent(0).normalize();
  const c0=sampleCenter(0);
  const initOut=new THREE.Vector3(c0.x,c0.y*.5,c0.z);
  if(initOut.lengthSq()<1e-5) initOut.set(0,0,1);
  initOut.normalize();
  let frameAcross=new THREE.Vector3().crossVectors(prevTangent,initOut);
  if(frameAcross.lengthSq()<1e-4) frameAcross.set(1,0,0);
  frameAcross.normalize();
  const qTransport=new THREE.Quaternion();

  for(let i=0;i<opt.steps;i++) {
    const t=i/opt.steps, c=sampleCenter(t), tangent=curve.getTangent(t).normalize();
    if(i>0) {
      qTransport.setFromUnitVectors(prevTangent,tangent);
      frameAcross.applyQuaternion(qTransport).normalize();
      // Re-orthogonalize against tangent to prevent numerical drift
      frameAcross.addScaledVector(tangent,-frameAcross.dot(tangent));
      if(frameAcross.lengthSq()<1e-6) frameAcross.set(1,0,0);
      frameAcross.normalize();
      prevTangent.copy(tangent);
    }
    const angle=twistRad*t;
    const across=frameAcross.clone().applyAxisAngle(tangent,angle).normalize();
    const normal=new THREE.Vector3().crossVectors(across,tangent).normalize();

    const rootSwell=THREE.MathUtils.smoothstep(t,0,.16);
    const w=width*(.52+.48*rootSwell)*Math.pow(Math.max(0,1-t),taper);
    const depthScale=thickness*(.32+.68*THREE.MathUtils.smoothstep(t,0,.18));
    const rootAO=THREE.MathUtils.lerp(.88,1,THREE.MathUtils.smoothstep(t,0,.26));
    const weight=opt.moving ? Math.pow(t,1.6) : 0;

    for(let j=0;j<cols;j++) {
      const u=section.u[j], d=section.depth[j];
      const v=c.clone().addScaledVector(across,u*w).addScaledVector(normal,d*w*depthScale);
      const edgeAO=Math.abs(u)>=.99 ? .94 : 1;
      const shade=rootAO*edgeAO;
      positions.push(v.x,v.y,v.z);
      colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
      uvs.push((u+1)*.5,t);
      tangents.push(tangent.x,tangent.y,tangent.z);
      weights.push(weight);
      groups.push(group);

      if(i<opt.steps-1 && j<cols-1) {
        const n=base+i*cols+j, next=n+1;
        indices.push(n,n+cols,next,next,n+cols,next+cols);
      }
    }
  }

  const tip=sampleCenter(1);
  const tipTangent=curve.getTangent(1).normalize();
  const tipIndex=positions.length/3;
  positions.push(tip.x,tip.y,tip.z);
  colors.push(tint.r,tint.g,tint.b);
  uvs.push(.5,1);
  tangents.push(tipTangent.x,tipTangent.y,tipTangent.z);
  weights.push(opt.moving ? 1 : 0);
  groups.push(group);

  const lastRing=base+(opt.steps-1)*cols;
  for(let j=0;j<cols-1;j++) {
    const n=lastRing+j;
    indices.push(n,tipIndex,n+1);
  }
  return {start:base,count:positions.length/3-base};
}

function appendLayeredHairSweep(out:HairBuffers, points:number[][], width:number, color:number, opt:SweepOptions) {
  const {positions,colors,weights,groups,uvs,tangents,indices}=out;
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p as [number,number,number])));
  const base=positions.length/3, tint=new THREE.Color(color);
  const section=LAYERED_SECTIONS[opt.section??'lens'];
  const cols=section.u.length;
  const thickness=opt.thickness??.52;
  const taper=opt.taper??.68;
  const twistRad=THREE.MathUtils.degToRad(opt.twist??0);
  const group=opt.group??0;

  const sampleCenter=(t:number)=>{
    const c=curve.getPoint(t);
    if(opt.form==='angular') {
      const q=t*(points.length-1), k=Math.min(points.length-2,Math.floor(q));
      const a=new THREE.Vector3(...points[k] as [number,number,number]);
      const b=new THREE.Vector3(...points[k+1] as [number,number,number]);
      c.lerp(a.lerp(b,q-k),.65);
    }
    if(opt.facing && !opt.moving && c.y<1.04 && c.y>-.2)
      c.z=Math.max(c.z,Math.sqrt(Math.max(0,1-c.x*c.x-c.y*c.y))*.99+.065);
    return c;
  };

  for(let i=0;i<opt.steps;i++) {
    const t=i/opt.steps, c=sampleCenter(t), tangent=curve.getTangent(t).normalize();
    const outward=opt.facing ? new THREE.Vector3(0,0,1) : new THREE.Vector3(c.x,c.y*.7,c.z).normalize();
    const across=new THREE.Vector3().crossVectors(tangent,outward).normalize();
    if(across.lengthSq()<.01) across.set(1,0,0);
    const normal=new THREE.Vector3().crossVectors(across,tangent).normalize();
    const angle=twistRad*t;
    across.applyAxisAngle(tangent,angle); normal.applyAxisAngle(tangent,angle);

    const rootSwell=THREE.MathUtils.smoothstep(t,0,.18);
    const w=width*(.48+.52*rootSwell)*Math.pow(Math.max(0,1-t),taper);
    const depthScale=thickness*(.28+.72*THREE.MathUtils.smoothstep(t,0,.20));
    const rootAO=THREE.MathUtils.lerp(.86,1,THREE.MathUtils.smoothstep(t,0,.28));
    const weight=opt.moving ? Math.pow(t,1.6) : 0;

    for(let j=0;j<cols;j++) {
      const u=section.u[j], d=section.depth[j];
      const v=c.clone().addScaledVector(across,u*w).addScaledVector(normal,d*w*depthScale);
      if(opt.facing && !opt.moving) v.z=Math.max(v.z,headFrontDepth(v.x,v.y)+.045);
      const edgeAO=Math.abs(u)>=.99 ? .93 : 1;
      const shade=rootAO*edgeAO;
      positions.push(v.x,v.y,v.z);
      colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
      uvs.push((u+1)*.5,t);
      tangents.push(tangent.x,tangent.y,tangent.z);
      weights.push(weight);
      groups.push(group);

      if(i<opt.steps-1 && j<cols-1) {
        const n=base+i*cols+j, next=n+1;
        indices.push(n,n+cols,next,next,n+cols,next+cols);
      }
    }
  }

  // True zero-width shared tip vertex (eliminates blunt ends & degenerate quads)
  const tip=sampleCenter(1);
  const tipTangent=curve.getTangent(1).normalize();
  const tipIndex=positions.length/3;
  positions.push(tip.x,tip.y,tip.z);
  colors.push(tint.r,tint.g,tint.b);
  uvs.push(.5,1);
  tangents.push(tipTangent.x,tipTangent.y,tipTangent.z);
  weights.push(opt.moving ? 1 : 0);
  groups.push(group);

  const lastRing=base+(opt.steps-1)*cols;
  for(let j=0;j<cols-1;j++) {
    const n=lastRing+j;
    indices.push(n,tipIndex,n+1);
  }
  return {start:base,count:positions.length/3-base};
}

export function appendHairSweep(out:HairBuffers, points:number[][], width:number, color:number, opt:SweepOptions) {
  if(opt.profile==='sculpted') return appendSculptedHairSweep(out,points,width,color,opt);
  if(opt.profile==='layered') return appendLayeredHairSweep(out,points,width,color,opt);
  const {positions,colors,weights,groups,uvs,tangents,indices}=out;
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p as [number,number,number])));
  const base=positions.length/3, tint=new THREE.Color(color), sides=6;
  for(let i=0;i<=opt.steps;i++) {
    const t=i/opt.steps, c=curve.getPoint(t), tangent=curve.getTangent(t).normalize();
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
    const w=width*Math.pow(Math.max(.00001,Math.sin(Math.PI*(.22+.78*t))),opt.taper??.68);
    for(let j=0;j<sides;j++) {
      const a=j/sides*Math.PI*2, u=Math.cos(a);
      let depth=Math.sin(a);
      if(opt.section==='wedge') depth= j===1 ? 1.35 : j===2 ? .55 : depth;
      if(opt.section==='ribbon') depth*=.25;
      const v=c.clone().addScaledVector(across,u*w).addScaledVector(normal,depth*w*(opt.thickness??.52));
      if(opt.facing && !opt.moving) v.z=Math.max(v.z,headFrontDepth(v.x,v.y)+.045);
      positions.push(v.x,v.y,v.z); colors.push(tint.r,tint.g,tint.b); uvs.push((u+1)*.5,t);
      tangents.push(tangent.x,tangent.y,tangent.z);
      weights.push(opt.moving ? Math.pow(t,1.6) : 0); groups.push(opt.group??0);
      if(i<opt.steps) {
        const n=base+i*sides+j, next=base+i*sides+(j+1)%sides;
        indices.push(n,n+sides,next,next,n+sides,next+sides);
      }
    }
  }
  return {start:base,count:positions.length/3-base};
}
