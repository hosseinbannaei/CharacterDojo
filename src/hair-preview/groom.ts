import * as THREE from 'three';
import type { HairForm } from './bob';
import { headProfile, headSection } from '../engine/hair/head';
import { appendHairSweep } from '../engine/hair/sweep';
import { createHairStudyShader } from '../engine/shaders/noirToonMaterial';

export type PreviewStyle = 'bob' | 'harlequin' | 'cascade';
export function createPreviewGroom(style: PreviewStyle, quality: 'low' | 'high', hairline: number, form: HairForm = 'angular') {
  const group = new THREE.Group();
  const positions: number[] = [], colors: number[] = [], weights: number[] = [], regions: number[] = [], uvs: number[] = [], tangents: number[] = [], indices: number[] = [];
  const palette = [0x363243,0x443b50,0x54465e,0x68546f,0x98779b];
  const steps = quality === 'high' ? 18 : 10;
  // Closed, pinched lens sections give each guide a readable side silhouette.
  function sheet(points: number[][], width: number, color: number, tail = false, facing = false) {
    const buffers={positions,colors,weights,groups:regions,uvs,tangents,indices};
    appendHairSweep(buffers,points,width,color,{form,steps,facing,moving:tail,group:points[0][0]<0?0:1});
  }
  // Side-swept fringe, leaving an open face.
  const fringe = style==='harlequin' ? [
    [[-.22,1.02,.11],[.13,.94,.59],[.56,.65,.87],[.82,.13,.76]],
    [[-.25,1.02,.17],[.03,.86,.75],[.40,.56,.94],[.68,.30,.87]],
    [[-.26,1.01,.19],[-.53,.85,.65],[-.78,.52,.80],[-.94,.03,.58]]
  ] : [
    [[.06,1.04,.06],[-.26,.93,.63],[-.66,.62,.87],[-.91,.13,.64]],
    [[.10,1.04,.08],[.37,.92,.65],[.66,.61,.87],[.88,.20,.68]]
  ];
  fringe.forEach((p,i)=>sheet(p,.19,palette[i===1?3:1],false,true));
  if(style === 'cascade') {
    // A short crossing lock breaks the center part into staggered points.
    sheet([[.02,1.04,.12],[-.12,.90,.66],[-.35,.66,.89],[-.52,.39,.96]],
      .17,palette[2],false,true);
    for(const side of [-1,1]) {
      const s=side;
      sheet([[s*.64,.70,.53],[s*.95,.29,.56],[s*.96,-.19,.48],
        [s*.84,-.57,.53],[s*(s<0?.70:.78),s<0?-.91:-.78,.59]],
        .22,palette[s<0?2:1],false,false);
      sheet([[s*.85,.48,.20],[s*1.02,.03,.12],[s*1.00,-.40,.05],[s*.91,-.72,.13]],
        .17,palette[1],false,false);
    }
  } else {
    sheet([[-.72,.62,.56],[-.99,.22,.50],[-1.00,-.20,.39],[-.92,-.56,.47],[-.80,-.77,.56]],
      .18,palette[2],false,false);
  }
  if(style==='harlequin') {
    for (const side of [-1,1]) {
      const s=side, length=s<0?1:.82;
      // Each tail fans into separated blades, with empty space between their tips.
      for (let k=0;k<4;k++) {
        const spread=(k-1.5)*.30;
        sheet([[s*.80,.18,-.40],[s*(1.10+k*.035),-.18,-.48+k*.12],
          [s*(1.34+spread*.5),-.95*length,-.38+k*.13],
          [s*(1.48+spread),-1.65*length,-.31+k*.12],
          [s*(1.34+spread*1.65),-(2.05+k*.17)*length,-.32+k*.13]],
          .19-k*.014,palette[k===2?2:k===0?1:0],true,true);
      }

    }
  } else {
    for(let k=0;k<9;k++) {
      const a=Math.PI*.55+k/8*Math.PI*.9;
      const x=Math.sin(a), z=Math.cos(a);
      sheet([[x*.85,.22,z*.85],[x*1.05,-.42,z*1.05],
        [x*1.18,-1.13,z*1.15],[x*1.04+.18,-1.80-(k%3)*.17,z*1.24]],
        .25,palette[k%3===0?2:1],true);
    }
  }
  // Sample the skull planes at a curved, asymmetric hairline.
  const tint = new THREE.Color(palette[0]);
  const count=48;
  const roof=[[1.19,.045],[1.15,.42],[1.04,.72],[.83,.99]];
  const rows=roof.length+5;
  const crownStart=positions.length/3;
  for(let j=0;j<rows;j++) {
    for(let i=0;i<count;i++) {
      const seg=i/4, k=Math.floor(seg), u=seg-k;
      const a=headSection[k], b=headSection[(k+1)%12];
      const x=THREE.MathUtils.lerp(a[0],b[0],u), z=THREE.MathUtils.lerp(a[1],b[1],u);
      const frontEdge=.35 + (hairline-.42)*.7 + .19*x - .16*Math.abs(x);
      const rearEdge=style==='cascade' ? -.66 + .09*Math.cos(i/count*Math.PI*12) : -.24 + .08*x;
      const edge=THREE.MathUtils.lerp(rearEdge,frontEdge,THREE.MathUtils.smoothstep(z,0,.78));
      let y:number, px:number, pz:number;
      if(j<roof.length) {
        const [height,scale]=roof[j];
        y=height; px=x*scale; pz=z*scale;
      } else {
        const t=(j-roof.length)/4;
        y=THREE.MathUtils.lerp(.57,edge,t);
        const [w,f,back]=headProfile(y);
        px=x*w*1.17; pz=z*(z>=0?f:back)*1.17;
      }
      positions.push(px,y,pz);
      colors.push(tint.r,tint.g,tint.b); weights.push(0); regions.push(0);
      uvs.push(i/count,j/(rows-1));
      tangents.push(0,-1,0);
      if(j) {
        const n=crownStart+j*count+i, next=crownStart+j*count+(i+1)%count;
        indices.push(n-count,n,next-count,next-count,n,next);
      }
    }
  }
  const pole=positions.length/3;
  positions.push(0,1.193,0); colors.push(tint.r,tint.g,tint.b);
  weights.push(0); regions.push(0); uvs.push(.5,0); tangents.push(0,-1,0);
  for(let i=0;i<count;i++) indices.push(pole,crownStart+i,crownStart+(i+1)%count);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('hairTint',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setAttribute('hairTangent',new THREE.Float32BufferAttribute(tangents,3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const material=createHairStudyShader();
  const mesh=new THREE.Mesh(geometry,material); group.add(mesh);
  const rest = Float32Array.from(geometry.getAttribute('position').array);
  const pos=geometry.getAttribute('position');
  const springs = [{ lag: 0, velocity: 0 }, { lag: 0, velocity: 0 }];
  return {group, stats:{triangles:indices.length/3,batches:1},
    update(dt: number, yawVelocity: number) {
      // Damped spring drives the free ends; roots have zero displacement.
      const step=Math.min(dt,.04);
      springs.forEach((spring, region) => {
        const stiffness = region ? 42 : 29, damping = region ? 9 : 7;
        spring.velocity += (-stiffness*spring.lag-damping*spring.velocity-yawVelocity*2.3)*step;
        spring.lag += spring.velocity*step;
      });
      for(let i=0;i<pos.count;i++) {
        const lag = springs[regions[i]].lag;
        pos.setXYZ(i,rest[i*3]+lag*weights[i],rest[i*3+1],rest[i*3+2]+lag*weights[i]*.24);
      }
      pos.needsUpdate=true;
    },
    dispose(){ group.removeFromParent(); geometry.dispose(); material.dispose(); }
  };
}







