import * as THREE from 'three';

export const profileRings = [
  [1,.06,.06,.06],[.87,.49,.49,.49],[.57,.83,.82,.84],
  [.18,.96,.94,.98],[-.15,.89,.88,.96],[-.40,.83,.83,.86],
  [-.72,.66,.76,.66],[-.98,.43,.66,.40],[-1.07,.22,.49,.20]
];
export const headSection = [[0,1],[.58,.97],[.88,.66],[1,.08],[.84,-.59],[.48,-.92],[0,-1],[-.48,-.92],[-.84,-.59],[-1,.08],[-.88,.66],[-.58,.97]];
export function headProfile(y: number) {
  const i=Math.max(0,profileRings.findIndex((r,j)=>j<profileRings.length-1 && y<=r[0] && y>=profileRings[j+1][0]));
  const a=profileRings[i], b=profileRings[i+1];
  const t=THREE.MathUtils.clamp((a[0]-y)/(a[0]-b[0]),0,1);
  return [1,2,3].map(k=>THREE.MathUtils.lerp(a[k],b[k],t));
}
export function headFrontDepth(x: number,y: number) {
  if(y>1 || y< -1.07) return -Infinity;
  const [w,f]=headProfile(y), q=Math.abs(x)/w;
  if(q>1) return -Infinity;
  const edge=[[0,1],[.58,.97],[.88,.66],[1,.08]];
  for(let i=1;i<edge.length;i++) {
    const a=edge[i-1], b=edge[i];
    if(q<=b[0]) return THREE.MathUtils.lerp(a[1],b[1],(q-a[0])/(b[0]-a[0]))*f;
  }
  return -Infinity;
}

/** Scalp coordinates use azimuth 0 at the forehead, positive toward +X. */
export function scalpRoot(azimuth:number, elevation:number, coverageVolume?:number): [number,number,number] {
  const a=((azimuth/360*12)%12+12)%12, k=Math.floor(a), t=a-k;
  const p=headSection[k], q=headSection[(k+1)%12];
  const x=THREE.MathUtils.lerp(p[0],q[0],t), z=THREE.MathUtils.lerp(p[1],q[1],t);
  const y=Math.sin(THREE.MathUtils.degToRad(elevation));
  const [w,f,b]=headProfile(y);
  // With no covering panel, anchor the guide against the skull itself.
  const scale = coverageVolume ?? 1.015;
  return [x*w*scale,y+(coverageVolume === undefined ? 0 : .035),z*(z>=0?f:b)*scale];
}
