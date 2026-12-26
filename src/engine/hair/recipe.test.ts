import { describe, expect, it } from 'vitest';
import { createDollHairRecipe, createMidnightDuchessHairRecipe, createMidnightDuchessLayeredBobRecipe, createRegularHumanHairRecipe, emptyHairRecipe, newHairGuide, hairRecipeSchema, parseHairRecipe, serializeHairRecipe } from './recipe';
import { compileHairRecipe } from './compiler';
import { createHairRuntime } from './runtime';
import { scalpRoot } from './scalp';

describe('editable hair recipes',()=>{
  it('round trips portable data and rejects invalid or duplicate guides',()=>{
    const recipe=emptyHairRecipe();
    recipe.coverage.enabled=true; recipe.guides.push(newHairGuide('first'));
    expect(parseHairRecipe(serializeHairRecipe(recipe))).toEqual(recipe);
    expect(hairRecipeSchema.safeParse({...recipe,version:2}).success).toBe(false);
    expect(hairRecipeSchema.safeParse({...recipe,guides:[recipe.guides[0],recipe.guides[0]]}).success).toBe(false);
    expect(hairRecipeSchema.safeParse({...recipe,guides:[{...recipe.guides[0],width:Infinity}]}).success).toBe(false);
  });
  it('compiles deterministic finite geometry and binds roots to pinned vertices',()=>{
    const recipe=emptyHairRecipe(); recipe.coverage.enabled=true;
    const guide=newHairGuide('left'); guide.group=2; recipe.guides.push(guide);
    const a=compileHairRecipe(recipe), b=compileHairRecipe(recipe);
    expect(a.position).toEqual(b.position); expect(a.index).toEqual(b.index);
    expect(a.position.every(Number.isFinite)).toBe(true);
    const binding=a.bindings[0];
    expect(binding.root).toEqual(scalpRoot(guide.root.azimuth,guide.root.elevation,recipe.coverage.volume));
    const withoutCoverage = compileHairRecipe({ ...recipe, coverage: { ...recipe.coverage, enabled: false } });
    expect(withoutCoverage.bindings[0].root).toEqual(scalpRoot(guide.root.azimuth,guide.root.elevation));
    expect(withoutCoverage.bindings[0].root[2]).toBeLessThan(binding.root[2]);
    expect(binding.count).toBeGreaterThan(0);
    expect(a.weights[binding.start]).toBe(0); expect(a.groups[binding.start]).toBe(2);
    expect(a.weights[binding.start+binding.count-1]).toBeGreaterThan(0);
    expect(compileHairRecipe(recipe,'low').index.length).toBeLessThan(a.index.length);
    const runtime=createHairRuntime(recipe);
    runtime.update(.016,3); runtime.update(.016,0); runtime.reset(); runtime.dispose();
  });
  it('builds Doll hair recipe with fixed crown/fringe and dynamic rear response',()=>{
    const doll=createDollHairRecipe();
    expect(parseHairRecipe(serializeHairRecipe(doll))).toEqual(doll);
    expect(doll.rimColor).toBe('#e02438');
    expect(doll.dynamics?.fixedGroups).toEqual([0,1]);
    const runtime=createHairRuntime(doll,'low');
    const mesh=runtime.group.children[0] as import('three').Mesh;
    const mat=mesh.material as import('../shaders/noirToonMaterial').HairStudyShaderMaterial;
    expect(mat.uniforms.uRimColor.value.getHexString()).toBe('e02438');
    expect(mat.uniforms.uRimStrength.value).toBeCloseTo(1.15);
    runtime.update(.016,4);
    runtime.reset();
    runtime.dispose();

    const baseRuntime=createHairRuntime(emptyHairRecipe(),'low');
    const baseMat=(baseRuntime.group.children[0] as import('three').Mesh).material as import('../shaders/noirToonMaterial').HairStudyShaderMaterial;
    expect(baseMat.uniforms.uRimStrength.value).toBe(0);
    baseRuntime.dispose();
  });
  it('builds Regular Human bob recipe with clean scalp coverage, eye clearance, and rear physics',()=>{
    const regular=createRegularHumanHairRecipe();
    expect(parseHairRecipe(serializeHairRecipe(regular))).toEqual(regular);
    expect(regular.coverage.enabled).toBe(true);
    expect(regular.dynamics?.fixedGroups).toEqual([0,1]);
    const high=compileHairRecipe(regular,'high');
    const low=compileHairRecipe(regular,'low');
    expect(high.position.every(Number.isFinite)).toBe(true);
    expect(low.position.every(Number.isFinite)).toBe(true);
    expect(low.index.length).toBeLessThan(high.index.length);
    expect(high.diagnostics).toEqual([]);
    // Bang guides (group 0) stay above eye sockets (y = -0.03) so eye clearance holds
    for (const b of high.bindings.filter((x) => x.id.startsWith('rh_bang_'))) {
      let minY = Infinity;
      for (let i = b.start; i < b.start + b.count; i++) {
        minY = Math.min(minY, high.position[i * 3 + 1]);
      }
      expect(minY).toBeGreaterThan(0.0);
    }
    const runtime=createHairRuntime(regular,'low');
    runtime.update(.016,4);
    runtime.update(.016,-4);
    runtime.reset();
    runtime.dispose();
  });
  it('builds opt-in 11A layered Midnight Duchess bob with sharp tips, outward normals, eye/neck clearance, and lower cost',()=>{
    const base=createMidnightDuchessHairRecipe();
    const layered=createMidnightDuchessLayeredBobRecipe();
    expect(parseHairRecipe(serializeHairRecipe(layered))).toEqual(layered);
    expect(layered.id).toBe('midnight_duchess_layered_bob_v1');
    expect(layered.coverage.enabled).toBe(true);
    expect(layered.dynamics?.fixedGroups).toEqual([0,1]);

    const baseHigh=compileHairRecipe(base,'high');
    const baseLow=compileHairRecipe(base,'low');
    const layHigh=compileHairRecipe(layered,'high');
    const layHigh2=compileHairRecipe(layered,'high');
    const layLow=compileHairRecipe(layered,'low');

    // Deterministic & finite
    expect(layHigh.position).toEqual(layHigh2.position);
    expect(layHigh.index).toEqual(layHigh2.index);
    expect(layHigh.position.every(Number.isFinite)).toBe(true);
    expect(layLow.position.every(Number.isFinite)).toBe(true);
    expect(layHigh.diagnostics).toEqual([]);
    expect(layLow.diagnostics).toEqual([]);

    // Legacy recipes untouched
    expect(baseHigh.index.length/3).toBe(3744);
    expect(baseLow.index.length/3).toBe(2040);

    // Significantly fewer triangles at both detail settings
    expect(layLow.index.length).toBeLessThan(layHigh.index.length);
    expect(layHigh.index.length/3).toBeLessThan(baseHigh.index.length/3*0.5);
    expect(layLow.index.length/3).toBeLessThan(baseLow.index.length/3*0.5);

    // Eye clearance on bangs (group 0)
    for (const b of layHigh.bindings.filter((x) => x.id.startsWith('mdl_bang_'))) {
      let minY = Infinity;
      for (let i = b.start; i < b.start + b.count; i++) {
        minY = Math.min(minY, layHigh.position[i * 3 + 1]);
      }
      expect(minY).toBeGreaterThan(0.0);
    }

    // Back-of-neck clearance on rear canopy/accents (group 2)
    for (const b of layHigh.bindings.filter((x) => x.id.startsWith('mdl_back_') || x.id.startsWith('mdl_rear_acc_'))) {
      const tipIdx = b.start + b.count - 1;
      const tipY = layHigh.position[tipIdx * 3 + 1];
      const tipZ = layHigh.position[tipIdx * 3 + 2];
      // Neck cylinder is centered at z=-0.13 with radius ~0.32..0.43 below y=-0.95
      if (tipY < -0.95) expect(tipZ).toBeLessThan(-0.52);
    }

    // Outward-facing normals on layered guide triangles (dot(triNormal, centroidOutward) > 0)
    const guideStart = layHigh.bindings[0].start;
    let outward = 0, total = 0;
    for (let i = 0; i < layHigh.index.length; i += 3) {
      const ia = layHigh.index[i], ib = layHigh.index[i + 1], ic = layHigh.index[i + 2];
      if (ia < guideStart || ib < guideStart || ic < guideStart) continue;
      const ax = layHigh.position[ia * 3], ay = layHigh.position[ia * 3 + 1], az = layHigh.position[ia * 3 + 2];
      const bx = layHigh.position[ib * 3], by = layHigh.position[ib * 3 + 1], bz = layHigh.position[ib * 3 + 2];
      const cx = layHigh.position[ic * 3], cy = layHigh.position[ic * 3 + 1], cz = layHigh.position[ic * 3 + 2];
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3, mz = (az + bz + cz) / 3;
      if (nx * mx + ny * my * 0.5 + nz * mz > 0) outward++;
      total++;
    }
    expect(outward / total).toBeGreaterThan(0.85);

    const runtime=createHairRuntime(layered,'high');
    runtime.update(.016,3);
    runtime.reset();
    runtime.dispose();
  });
  it('emits normalized per-vertex strand tangents matching position length for layered and legacy recipes',()=>{
    for (const recipe of [createMidnightDuchessLayeredBobRecipe(), createRegularHumanHairRecipe()]) {
      const compiled=compileHairRecipe(recipe,'high');
      expect(compiled.tangent.length).toBe(compiled.position.length);
      expect(compiled.tangent.every(Number.isFinite)).toBe(true);
      for (let i=0;i<compiled.tangent.length;i+=3) {
        const len=Math.hypot(compiled.tangent[i],compiled.tangent[i+1],compiled.tangent[i+2]);
        expect(len).toBeCloseTo(1,3);
      }
      const rt=createHairRuntime(recipe,'high',{shading:{rootDarkening:1,anisotropicHighlight:1}});
      const mesh=rt.group.children[0] as import('three').Mesh;
      const tanAttr=mesh.geometry.getAttribute('hairTangent');
      const mat=mesh.material as import('../shaders/noirToonMaterial').HairStudyShaderMaterial;
      expect(tanAttr?.count).toBe(compiled.position.length/3);
      expect(mat.uniforms.uHairRootDarkening.value).toBe(1);
      expect(mat.uniforms.uHairAnisoHighlight.value).toBe(1);
      rt.dispose();
    }
  });
});
