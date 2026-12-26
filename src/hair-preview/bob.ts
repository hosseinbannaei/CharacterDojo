import * as THREE from 'three';
import { headSection, headProfile } from '../engine/hair/head';
import { createHairStudyShader } from '../engine/shaders/noirToonMaterial';

export type HairForm = 'angular' | 'soft';

/** Continuous bob shell, with an inset hem and a swept, offset crown. */
export function createBob(form: HairForm, quality: 'low' | 'high', hairline: number) {
  const group=new THREE.Group(), soft=form==='soft';
  const n=soft && quality==='high' ? 48 : 24;
  const edges=[.10,.14,.04,-.46,-.94,-.77,-.73,-.70,-.66,-.62,-.60,-.61,-.64,-.63,-.64,-.69,-.72,-.76,-.81,-.96,-.69,-.15,.22,.19,.14];
  const positions:number[]=[], tint:number[]=[], uv:number[]=[], index:number[]=[], weights:number[]=[], regions:number[]=[];
  const color=new THREE.Color('#383744');
  // Horizontal roof rings stay outside the skull before the hem begins.
  // Extra clearance accounts for chords between the angular samples.
  const roof=[
    [1.19,.045,-.18], [1.15,.42,-.13], [1.04,.72,-.07], [.83,.99,0],
  ];
  const rows=roof.length+4;
  for(let r=0;r<rows;r++) {
    for(let i=0;i<=n;i++) {
      const s=(i%n)/n*24, k=Math.floor(s), f=s-k;
      const edgeAt=(v:number)=>edges[(v+24)%24];
      let edge=THREE.MathUtils.lerp(edgeAt(k),edgeAt(k+1),f);
      if(soft) {
        const smoothEdge=(j:number)=>(edgeAt(j-1)+2*edgeAt(j)+edgeAt(j+1))/4;
        edge=THREE.MathUtils.lerp(smoothEdge(k),smoothEdge(k+1),f);
      }
      const seg=s/2, a=headSection[Math.floor(seg)], b=headSection[(Math.floor(seg)+1)%12];
      const u=seg-Math.floor(seg);
      const x=THREE.MathUtils.lerp(a[0],b[0],u), z=THREE.MathUtils.lerp(a[1],b[1],u);
      edge+=(hairline-.42)*Math.max(0,z)*.6;
      let y:number, radius:number, depth:number, shift=0;
      if(r<roof.length) {
        const [height,scale,offset]=roof[r];
        y=height; radius=scale; depth=scale; shift=offset;
      } else {
        const t=[0,.48,1,1][r-roof.length];
        y=THREE.MathUtils.lerp(.57,edge,t);
        const [w,front,back]=headProfile(y);
        const low=THREE.MathUtils.smoothstep(-y,.25,.85);
        const bevel=r===rows-1 ? .90 : 1;
        radius=Math.max(w,.86*low)*1.17*bevel;
        depth=Math.max(z>=0?front:back,.94*low)*1.17*bevel;
        if(r===rows-1) y+=.055;
      }
      positions.push(x*radius+shift,y,z*depth);
      const shade=1 + .08*Math.cos(s*Math.PI/3)*THREE.MathUtils.smoothstep(r/(rows-1),.35,.7);
      tint.push(color.r*shade,color.g*shade,color.b*shade);
      const t=r/(rows-1);
      uv.push(i/n*8,t);
      weights.push(Math.pow(Math.max(0,t-.45)/.55,2)*.22);
      regions.push(x<0?0:1);
      if(r && i<n) {
        const v=r*(n+1)+i, prev=v-(n+1);
        index.push(prev,v,prev+1,prev+1,v,v+1);
      }
    }
  }
  const pole=positions.length/3;
  positions.push(-.18,1.193,0); tint.push(color.r,color.g,color.b); uv.push(.5,0); weights.push(0); regions.push(0);
  for(let i=0;i<n;i++) index.push(pole,i,i+1);
  const geometry=new THREE.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('hairTint',new THREE.Float32BufferAttribute(tint,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.computeVertexNormals();
  // Weld the shading across the UV seam.
  const normals=geometry.getAttribute('normal');
  for(let r=0;r<rows;r++) {
    const a=r*(n+1), b=a+n;
    const v=new THREE.Vector3().fromBufferAttribute(normals,a).add(new THREE.Vector3().fromBufferAttribute(normals,b)).normalize();
    normals.setXYZ(a,v.x,v.y,v.z); normals.setXYZ(b,v.x,v.y,v.z);
  }
  const material=createHairStudyShader();
  material.defines = {...material.defines, WRENCH_BOB_STUDY: 1};
  const mesh=new THREE.Mesh(geometry,material); group.add(mesh);
  const pos=geometry.getAttribute('position'), rest=Float32Array.from(pos.array);
  const springs=[{lag:0,v:0},{lag:0,v:0}];
  return {group,stats:{triangles:index.length/3,batches:1},
    update(dt:number,yawVelocity:number) {
      springs.forEach((s,i)=>{
        s.v+=(-(i?42:29)*s.lag-(i?9:7)*s.v-yawVelocity*2.3)*Math.min(dt,.04);
        s.lag+=s.v*Math.min(dt,.04);
      });
      for(let i=0;i<pos.count;i++) pos.setX(i,rest[i*3]+springs[regions[i]].lag*weights[i]);
      pos.needsUpdate=true;
    },
    dispose(){group.removeFromParent(); geometry.dispose(); material.dispose();}
  };
}

