import { describe, expect, it } from 'vitest';
import {
  createDuchessTargetHairRecipe,
  createGunwomanHairRecipe,
  createLongPonytailHairRecipe,
  createMidnightDuchessHairRecipe,
  createRegularHumanHairRecipe,
  hairRecipeSchema,
  parseHairRecipe,
  serializeHairRecipe,
} from './recipe';
import { compileHairRecipe } from './compiler';
import {
  detectHairCollisions,
  getGuideAdjustment,
  resetAllGuideAdjustments,
  resetGuideAdjustment,
  resolveGuideWithFit,
  setGuideAdjustment,
} from './fitting';
import { createHairRuntime } from './runtime';
import { appendHairSweep, type HairBuffers } from './sweep';

function emptyBuffers(): HairBuffers {
  return { positions: [], colors: [], weights: [], groups: [], uvs: [], tangents: [], indices: [] };
}

describe('low-poly hair geometry and fitting foundation', () => {
  it('round-trips Duchess target and Gunwoman recipes within guide/point budgets', () => {
    const duchess = createDuchessTargetHairRecipe();
    const gunwoman = createGunwomanHairRecipe();

    expect(duchess.id).toBe('duchess_target_bob_v1');
    expect(gunwoman.id).toBe('gunwoman_hair_v1');
    expect(duchess.id).not.toBe(createMidnightDuchessHairRecipe().id);

    for (const recipe of [duchess, gunwoman]) {
      expect(parseHairRecipe(serializeHairRecipe(recipe))).toEqual(recipe);
      expect(recipe.guides.length).toBeLessThanOrEqual(32);
      for (const g of recipe.guides) {
        expect(g.points.length).toBeGreaterThanOrEqual(2);
        expect(g.points.length).toBeLessThanOrEqual(6);
      }
      const high = compileHairRecipe(recipe, 'high');
      const low = compileHairRecipe(recipe, 'low');
      expect(high.position.every(Number.isFinite)).toBe(true);
      expect(high.tangent.every(Number.isFinite)).toBe(true);
      expect(low.index.length).toBeLessThan(high.index.length);
      expect(high.diagnostics).toEqual([]);
    }
  });

  it('produces finite tips and distinct cross-sections for sculpted parallel-transport sweeps', () => {
    const pts = [[0, 0.8, 0.2], [0.18, 0.2, 0.3], [0.08, -0.5, 0.2]];
    const counts: Record<string, number> = {};
    for (const section of ['wedge', 'lens', 'ribbon'] as const) {
      const buf = emptyBuffers();
      const span = appendHairSweep(buf, pts, 0.24, 0xf2ece1, {
        form: 'angular',
        steps: 8,
        section,
        thickness: 0.45,
        taper: 0.72,
        twist: 12,
        group: 0,
        moving: true,
        profile: 'sculpted',
      });
      expect(span.count).toBeGreaterThan(0);
      expect(buf.positions.every(Number.isFinite)).toBe(true);
      expect(buf.tangents.every(Number.isFinite)).toBe(true);
      // Shared finite tip vertex matches final curve position
      const last = buf.positions.length - 3;
      expect(buf.positions[last + 1]).toBeCloseTo(-0.5, 3);
      counts[section] = span.count;
    }
    expect(counts.wedge).not.toBe(counts.lens);
  });

  it('keeps manual offsets separate from calculated head-width fit and restores deterministically', () => {
    const base = createDuchessTargetHairRecipe();
    const targetId = 'dt_brow_sweep_main';
    const guide = base.guides.find((g) => g.id === targetId)!;

    const withAdj = setGuideAdjustment(base, targetId, {
      rootOffset: [0.04, 0.02, 0.01],
      pointOffsets: [[0.03, 0, 0]],
    });
    expect(parseHairRecipe(serializeHairRecipe(withAdj))).toEqual(withAdj);
    expect(getGuideAdjustment(withAdj, targetId)?.rootOffset).toEqual([0.04, 0.02, 0.01]);

    // Rejects duplicate adjustment guide IDs
    const dup = { ...withAdj, adjustments: [...withAdj.adjustments!, withAdj.adjustments![0]] };
    expect(hairRecipeSchema.safeParse(dup).success).toBe(false);

    // Deterministic head width scaling and restore
    const compiledWide = compileHairRecipe(withAdj, 'low', { headWidth: 1.2 });
    const compiledBase = compileHairRecipe(withAdj, 'low', { headWidth: 1 });
    const compiledRestored = compileHairRecipe(withAdj, 'low', { headWidth: 1 });
    expect(compiledWide.position).not.toEqual(compiledBase.position);
    expect(compiledRestored.position).toEqual(compiledBase.position);

    // Manual offset is additive and separate from scaled guide X
    const scaled = resolveGuideWithFit(guide, getGuideAdjustment(withAdj, targetId), 1.2);
    expect(scaled.points[0][0]).toBeCloseTo(guide.points[0][0] * 1.2 + 0.03, 6);

    // Per-lock reset removes only that lock's adjustment
    const twoAdj = setGuideAdjustment(withAdj, 'dt_side_l', { rootOffset: [-0.02, 0, 0] });
    const afterOneReset = resetGuideAdjustment(twoAdj, targetId);
    expect(getGuideAdjustment(afterOneReset, targetId)).toBeUndefined();
    expect(getGuideAdjustment(afterOneReset, 'dt_side_l')?.rootOffset).toEqual([-0.02, 0, 0]);

    const afterAllReset = resetAllGuideAdjustments(afterOneReset);
    expect(afterAllReset.adjustments).toBeUndefined();
  });

  it('reports collision warnings without mutating legacy recipes or dynamics', () => {
    const duchess = createDuchessTargetHairRecipe();
    // Force a bang guide below eye line via manual offset
    const lowered = setGuideAdjustment(duchess, 'dt_brow_sweep_main', {
      rootOffset: [0, -0.45, 0],
    });
    const compiledLowered = compileHairRecipe(lowered, 'low');
    const warnings = detectHairCollisions(compiledLowered, lowered);
    expect(warnings.some((w) => w.guideId === 'dt_brow_sweep_main' && w.kind === 'eye')).toBe(true);

    // Legacy Regular Human remains completely unchanged when no adjustments are present
    const legacy = createRegularHumanHairRecipe();
    expect(legacy.adjustments).toBeUndefined();
    const a = compileHairRecipe(legacy, 'low');
    const b = compileHairRecipe(legacy, 'low', { headWidth: 1 });
    expect(a.position).toEqual(b.position);

    // Dynamics stability on both new recipes
    for (const recipe of [duchess, createGunwomanHairRecipe()]) {
      const rt = createHairRuntime(recipe, 'low');
      rt.update(0.016, 4);
      rt.update(0.016, -2);
      rt.reset();
      rt.dispose();
    }
  });

  it('enforces target bounding volume, cream platinum tone, and finite long hair bounds', () => {
    const duchess = createDuchessTargetHairRecipe();
    expect(duchess.coverage.volume).toBeGreaterThanOrEqual(1.2);
    expect(duchess.coverage.volume).toBeLessThanOrEqual(1.3);
    expect(duchess.rimStrength).toBeLessThanOrEqual(0.25);

    const duchessCompiled = compileHairRecipe(duchess, 'high');
    const duchessWidth = duchessCompiled.bounds.max[0] - duchessCompiled.bounds.min[0];
    expect(duchessWidth).toBeGreaterThan(2.0);
    expect(duchessCompiled.bounds.min[1]).toBeLessThan(-0.9);
    expect(duchessCompiled.position.every(Number.isFinite)).toBe(true);

    const gunwoman = createGunwomanHairRecipe();
    const gunwomanCompiled = compileHairRecipe(gunwoman, 'high');
    expect(gunwomanCompiled.bounds.min[1]).toBeLessThan(-3.5);
    expect(gunwomanCompiled.position.every(Number.isFinite)).toBe(true);
    expect(gunwoman.guides.some((g) => g.id === 'gw_bang_c')).toBe(true);

    // Extended ±8 head-local coordinate bound stays version-compatible
    const extended = hairRecipeSchema.safeParse({
      ...gunwoman,
      guides: gunwoman.guides.map((g, idx) =>
        idx === 0 ? { ...g, points: [[0, -0.5, 0.2], [0, -7.5, -0.2]] } : g,
      ),
    });
    expect(extended.success).toBe(true);
  });

  it('round-trips generic tapered long ponytail recipe with finite bounds and stable teleport reset', () => {
    const ponytail = createLongPonytailHairRecipe();
    expect(ponytail.id).toBe('long_ponytail_v1');
    expect(parseHairRecipe(serializeHairRecipe(ponytail))).toEqual(ponytail);
    expect(ponytail.guides.length).toBeLessThanOrEqual(32);
    for (const g of ponytail.guides) {
      expect(g.points.length).toBeGreaterThanOrEqual(2);
      expect(g.points.length).toBeLessThanOrEqual(6);
    }
    expect(ponytail.dynamics?.fixedGroups).toEqual([0, 1]);
    expect(ponytail.guides.some((g) => g.group === 2)).toBe(true);

    const compiled = compileHairRecipe(ponytail, 'high');
    expect(compiled.position.every(Number.isFinite)).toBe(true);
    expect(compiled.tangent.every(Number.isFinite)).toBe(true);
    expect(compiled.bounds.min[1]).toBeLessThan(-2.5);
    expect(compiled.diagnostics).toEqual([]);

    const rt = createHairRuntime(ponytail, 'low');
    rt.update(0.016, 4);
    rt.update(0.016, -2);
    rt.reset();
    rt.dispose();
  });

  it('extends Gunwoman rear sheets to waist and side locks to mid-chest with damped, collision-safe motion', () => {
    const gunwoman = createGunwomanHairRecipe();
    const compiled = compileHairRecipe(gunwoman, 'high');
    expect(compiled.bounds.min[1]).toBeLessThan(-5.0);
    expect(compiled.diagnostics).toEqual([]);

    const rearCenter = gunwoman.guides.find((g) => g.id === 'gw_rear_sheet_c')!;
    expect(rearCenter.points[rearCenter.points.length - 1][1]).toBeLessThanOrEqual(-6.1);
    expect(rearCenter.points[rearCenter.points.length - 1][2]).toBeLessThan(-0.6);

    const sideLockL = gunwoman.guides.find((g) => g.id === 'gw_side_lock_l')!;
    expect(sideLockL.points[sideLockL.points.length - 1][1]).toBeLessThanOrEqual(-4.15);
    expect(sideLockL.points[sideLockL.points.length - 1][2]).toBeGreaterThan(0.35);

    // Motion test on both extended Gunwoman hair and ponytail
    for (const recipe of [gunwoman, createLongPonytailHairRecipe()]) {
      const rt = createHairRuntime(recipe, 'low');
      const mesh = rt.group.children[0] as import('three').Mesh;
      const posAttr = mesh.geometry.getAttribute('position');
      const restPos = new Float32Array(rt.data.position);

      for (let step = 0; step < 6; step++) {
        rt.update(0.016, 8);
      }

      let maxDynDisp = 0;
      for (let i = 0; i < posAttr.count; i++) {
        const dx = posAttr.getX(i) - restPos[i * 3];
        const dy = posAttr.getY(i) - restPos[i * 3 + 1];
        const dz = posAttr.getZ(i) - restPos[i * 3 + 2];
        const dist = Math.hypot(dx, dy, dz);
        expect(Number.isFinite(dist)).toBe(true);
        if (rt.data.weights[i] === 0) {
          expect(dist).toBe(0);
        } else {
          maxDynDisp = Math.max(maxDynDisp, dist);
        }
      }
      expect(maxDynDisp).toBeGreaterThan(0.01);
      expect(maxDynDisp).toBeLessThanOrEqual(0.75);

      // Teleport reset restores exact rest coordinates
      rt.reset();
      for (let i = 0; i < posAttr.count; i++) {
        expect(posAttr.getX(i)).toBeCloseTo(restPos[i * 3], 6);
        expect(posAttr.getY(i)).toBeCloseTo(restPos[i * 3 + 1], 6);
        expect(posAttr.getZ(i)).toBeCloseTo(restPos[i * 3 + 2], 6);
      }
      rt.dispose();
    }
  });
});
