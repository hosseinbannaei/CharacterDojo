import * as THREE from 'three';
import { compileHairRecipe, type HairDetail } from './compiler';
import type { HairRecipe } from './recipe';
import { createHairStudyShader, type HairShadingOptions } from '../shaders/noirToonMaterial';

/** Head-local runtime. The caller owns the head transform and calls dispose on replacement. */
export function createHairRuntime(
  recipe:HairRecipe,
  detail:HairDetail='high',
  options?:{shading?:HairShadingOptions; headWidth?:number; lockStyle?:'legacy'|'layered'|'sculpted'},
) {
  const data=compileHairRecipe(recipe,detail,{headWidth:options?.headWidth,lockStyle:options?.lockStyle}), group=new THREE.Group();
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(data.position.slice(),3));
  geometry.setAttribute('hairTint',new THREE.BufferAttribute(data.tint,3));
  geometry.setAttribute('uv',new THREE.BufferAttribute(data.uv,2));
  geometry.setAttribute('hairTangent',new THREE.BufferAttribute(data.tangent,3));
  geometry.setIndex(new THREE.BufferAttribute(data.index,1));
  geometry.computeVertexNormals();
  const material=createHairStudyShader(options?.shading);
  if (recipe.rimColor) {
    material.uniforms.uRimColor.value.set(recipe.rimColor);
  }
  if (recipe.rimStrength !== undefined) {
    material.uniforms.uRimStrength.value = recipe.rimStrength;
  }
  const fixedGroups = new Set<number>(recipe.dynamics?.fixedGroups ?? []);
  const rearStiffness = recipe.dynamics?.rearStiffness;
  const rearDamping = recipe.dynamics?.rearDamping;
  const rearImpulse = recipe.dynamics?.rearImpulse ?? 2.3;
  const mesh=new THREE.Mesh(geometry,material); group.add(mesh);
  mesh.frustumCulled=false;
  const position=geometry.getAttribute('position'), springs=[
    {lag:0,velocity:0},{lag:0,velocity:0},{lag:0,velocity:0}
  ];
  const isLongSheet = data.bounds.min[1] < -3.2;
  const MAX_LAG = isLongSheet ? 0.65 : 0.45;
  const MAX_VELOCITY = 8.0;
  let disposed=false;
  return {group,data,stats:{triangles:data.index.length/3,batches:data.index.length?1:0},
    update(dt:number,yawVelocity:number) {
      if(disposed || !Number.isFinite(dt) || !Number.isFinite(yawVelocity)) return;
      const step=THREE.MathUtils.clamp(dt,0,.04);
      const clampedYaw=THREE.MathUtils.clamp(yawVelocity,-12,12);
      springs.forEach((s,i)=>{
        if (fixedGroups.has(i)) { s.lag = 0; s.velocity = 0; return; }
        const k = rearStiffness ?? (28+i*8);
        const d = rearDamping ?? (7+i);
        s.velocity+=(-k*s.lag-d*s.velocity-clampedYaw*rearImpulse)*step;
        s.velocity=THREE.MathUtils.clamp(s.velocity,-MAX_VELOCITY,MAX_VELOCITY);
        s.lag=THREE.MathUtils.clamp(s.lag+s.velocity*step,-MAX_LAG,MAX_LAG);
        if (!Number.isFinite(s.lag) || !Number.isFinite(s.velocity)) { s.lag=0; s.velocity=0; }
      });
      for(let i=0;i<position.count;i++) {
        const w=data.weights[i];
        const rx=data.position[i*3], ry=data.position[i*3+1], rz=data.position[i*3+2];
        const lag=springs[data.groups[i]].lag*w;
        let nx=rx+lag, ny=ry, nz=rz+lag*.24;
        // Actor-space collision safeguards for head/face/neck/shoulders/chest using rest shape.
        if (w > 0) {
          if (ny < -1.1 && ny > -2.1) {
            const dist=Math.hypot(nx,nz+0.13);
            if (dist < 0.34 && dist > 1e-4) {
              const push=0.34/dist;
              nx*=push;
              nz=-0.13+(nz+0.13)*push;
            }
          } else if (ny <= -2.1) {
            if (rz >= 0) {
              if (Math.abs(nx) < 0.72 && nz < Math.max(rz, 0.36)) {
                nz = Math.max(nz, Math.min(rz, 0.36));
              }
            } else if (Math.abs(nx) < 0.85 && nz > Math.min(rz, -0.52)) {
              nz = Math.min(nz, Math.max(rz, -0.52));
            }
          } else if (nz > 0.08 && ny > -0.85 && ny < 0.35) {
            const faceZ=0.42;
            if (nz < faceZ && Math.abs(nx) < 0.42) nz=Math.max(nz,rz);
          }
        }
        position.setXYZ(i,nx,ny,nz);
      }
      position.needsUpdate=true;
      geometry.computeVertexNormals();
    },
    reset() {
      springs.forEach(s=>{s.lag=0;s.velocity=0;});
      for(let i=0;i<position.count;i++) {
        position.setXYZ(i,data.position[i*3],data.position[i*3+1],data.position[i*3+2]);
      }
      position.needsUpdate=true;
      geometry.computeVertexNormals();
    },
    dispose() { if(disposed) return; disposed=true; group.removeFromParent(); geometry.dispose(); material.dispose(); }
  };
}

