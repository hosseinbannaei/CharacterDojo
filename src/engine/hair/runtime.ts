import * as THREE from 'three';
import { compileHairRecipe, type HairDetail } from './compiler';
import type { HairRecipe } from './recipe';
import { createHairStudyShader, type HairShadingOptions } from '../shaders/noirToonMaterial';

/** Head-local runtime. The caller owns the head transform and calls dispose on replacement. */
export function createHairRuntime(
  recipe:HairRecipe,
  detail:HairDetail='high',
  options?:{shading?:HairShadingOptions},
) {
  const data=compileHairRecipe(recipe,detail), group=new THREE.Group();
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
  let disposed=false;
  return {group,data,stats:{triangles:data.index.length/3,batches:data.index.length?1:0},
    update(dt:number,yawVelocity:number) {
      if(disposed || !Number.isFinite(dt) || !Number.isFinite(yawVelocity)) return;
      const step=THREE.MathUtils.clamp(dt,0,.04);
      springs.forEach((s,i)=>{
        if (fixedGroups.has(i)) { s.lag = 0; s.velocity = 0; return; }
        const k = rearStiffness ?? (28+i*8);
        const d = rearDamping ?? (7+i);
        s.velocity+=(-k*s.lag-d*s.velocity-yawVelocity*rearImpulse)*step;
        s.lag+=s.velocity*step;
      });
      for(let i=0;i<position.count;i++) {
        const lag=springs[data.groups[i]].lag*data.weights[i];
        position.setXYZ(i,data.position[i*3]+lag,data.position[i*3+1],data.position[i*3+2]+lag*.24);
      }
      position.needsUpdate=true;
      geometry.computeVertexNormals();
    },
    reset() { springs.forEach(s=>{s.lag=0;s.velocity=0;}); },
    dispose() { if(disposed) return; disposed=true; group.removeFromParent(); geometry.dispose(); material.dispose(); }
  };
}

