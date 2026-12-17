import { describe, expect, it } from 'vitest';
import { createDollHairRecipe, createRegularHumanHairRecipe, emptyHairRecipe, newHairGuide, hairRecipeSchema, parseHairRecipe, serializeHairRecipe } from './recipe';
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
});
