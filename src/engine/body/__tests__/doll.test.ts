import { describe, expect, it } from 'vitest';
import { ProportionsSchema } from '../../schema/characterSchema';
import {
  DOLL_HIDDEN_ARM_REGION_IDS,
  createDollArmModules,
  createDollBodyRecipe,
  makeDollSkirtGeometry,
} from '../doll';
import { bodyGuideRecipeSchema } from '../recipe';
import { createJointedDollRecipe, createPlainFigureRecipe } from '../starters';

describe('Doll body recipe and floating arm modules', () => {
  it('creates a valid Doll body recipe with flared dress, narrow waist, boots, and arm modules', () => {
    const recipe = createDollBodyRecipe();
    expect(recipe.id).toBe('doll_body_v1');
    expect(recipe.starter).toBe('doll');
    expect(recipe.footMode).toBe('boot');
    expect(recipe.dollArms).toEqual({
      L: { kind: 'round', gap: 0.06, angleDeg: 0 },
      R: { kind: 'round', gap: 0.06, angleDeg: 0 },
    });
    const proportions = ProportionsSchema.parse({});
    const skirt = makeDollSkirtGeometry(recipe.dollSkirt!, proportions, false);
    const smooth = makeDollSkirtGeometry(recipe.dollSkirt!, proportions, true);
    skirt.computeBoundingBox();
    expect(skirt.boundingBox!.max.y - skirt.boundingBox!.min.y).toBeCloseTo(recipe.dollSkirt!.length);
    expect(smooth.getAttribute('position').count).toBeGreaterThan(skirt.getAttribute('position').count);
    skirt.dispose();
    smooth.dispose();
    expect(recipe.regions['lowerLeg.L']?.overlays.some((o) => o.id === 'doll_boot_cuff')).toBe(true);

    const modules = createDollArmModules(recipe);
    expect(modules.hiddenRegionIds).toEqual(DOLL_HIDDEN_ARM_REGION_IDS);
    expect(modules.group.getObjectByName('socket.L')).toBeDefined();
    expect(modules.group.getObjectByName('socket.R')).toBeDefined();
    expect(modules.group.getObjectByName('arm.L')).toBeDefined();
    expect(modules.group.getObjectByName('arm.R')).toBeDefined();
    expect(() => modules.dispose()).not.toThrow();
  });

  it('applies gap in meters to floating arm offset', () => {
    const recipe = createDollBodyRecipe({
      dollArms: {
        L: { kind: 'round', gap: 0.02, angleDeg: 0 },
        R: { kind: 'round', gap: 0.18, angleDeg: 0 },
      },
    });
    const modules = createDollArmModules(recipe);
    const armL = modules.group.getObjectByName('arm.L');
    const armR = modules.group.getObjectByName('arm.R');
    expect(armL?.position.y).toBeCloseTo(0.02, 5);
    expect(armR?.position.y).toBeCloseTo(0.18, 5);
    modules.dispose();
  });

  it('supports empty socket and side-swapped round/angular arms', () => {
    const recipeA = createDollBodyRecipe({
      dollArms: {
        L: { kind: 'empty', gap: 0.05, angleDeg: 0 },
        R: { kind: 'angular', gap: 0.1, angleDeg: 15 },
      },
    });
    const modA = createDollArmModules(recipeA);
    expect(modA.group.getObjectByName('socket.L')).toBeDefined();
    expect(modA.group.getObjectByName('arm.L')).toBeUndefined();
    expect(modA.group.getObjectByName('arm.R')).toBeDefined();
    modA.dispose();

    const recipeB = createDollBodyRecipe({
      dollArms: {
        L: { kind: 'angular', gap: 0.1, angleDeg: -15 },
        R: { kind: 'empty', gap: 0.05, angleDeg: 0 },
      },
    });
    const modB = createDollArmModules(recipeB);
    expect(modB.group.getObjectByName('socket.R')).toBeDefined();
    expect(modB.group.getObjectByName('arm.R')).toBeUndefined();
    expect(modB.group.getObjectByName('arm.L')).toBeDefined();
    modB.dispose();
  });

  it('preserves legacy recipes without dollArms', () => {
    const plain = createPlainFigureRecipe();
    const jointed = createJointedDollRecipe();
    expect(plain.dollArms).toBeUndefined();
    expect(jointed.dollArms).toBeUndefined();
    expect(() => bodyGuideRecipeSchema.parse(plain)).not.toThrow();
    expect(() => bodyGuideRecipeSchema.parse(jointed)).not.toThrow();

    const modules = createDollArmModules(jointed);
    expect(modules.group.getObjectByName('socket.L')).toBeDefined();
    expect(modules.group.getObjectByName('arm.L')).toBeDefined();
    modules.dispose();
  });
});
