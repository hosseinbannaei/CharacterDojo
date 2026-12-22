import { describe, expect, it } from 'vitest';
import {
  evaluateDctTrack,
  getProceduralLibraryStats,
  listProceduralRecipesByCategory,
  PROCEDURAL_ANIMATION_RECIPES,
  PROCEDURAL_RECIPE_SUMMARY,
  searchProceduralRecipes,
} from '../proceduralLibrary';

describe('proceduralLibrary (100+ data-verified CMU-derived recipes)', () => {
  it('contains at least 100 distinct procedural recipes with zero failed clips', () => {
    expect(PROCEDURAL_ANIMATION_RECIPES.length).toBeGreaterThanOrEqual(100);
    expect(PROCEDURAL_RECIPE_SUMMARY.failedClips).toBe(0);
    const ids = new Set(PROCEDURAL_ANIMATION_RECIPES.map((r) => r.id));
    expect(ids.size).toBe(PROCEDURAL_ANIMATION_RECIPES.length);
  });

  it('meets quantitative DCT-II reconstruction fidelity thresholds', () => {
    expect(PROCEDURAL_RECIPE_SUMMARY.meanPearsonR).toBeGreaterThan(0.9);
    expect(PROCEDURAL_RECIPE_SUMMARY.meanRmseDeg).toBeLessThan(5.0);
  });

  it('evaluates DCT tracks smoothly and deterministically across [0, 1]', () => {
    const val0 = evaluateDctTrack([10, [4, -2]], 0);
    const valMid = evaluateDctTrack([10, [4, -2]], 0.5);
    const val1 = evaluateDctTrack([10, [4, -2]], 1);
    expect(val0).toBeCloseTo(12, 5);
    expect(valMid).toBeCloseTo(12, 5);
    expect(val1).toBeCloseTo(4, 5);
  });

  it('indexes diverse locomotion, parkour, acrobatics, combat, and interaction categories', () => {
    const stats = getProceduralLibraryStats();
    expect(stats.totalRecipes).toBeGreaterThanOrEqual(100);
    expect(listProceduralRecipesByCategory('parkour_jump').length).toBeGreaterThanOrEqual(10);
    expect(listProceduralRecipesByCategory('combat_melee').length).toBeGreaterThanOrEqual(10);
    expect(listProceduralRecipesByCategory('acrobatics').length).toBeGreaterThanOrEqual(10);
    expect(searchProceduralRecipes('walk').length).toBeGreaterThanOrEqual(10);
  });
});
