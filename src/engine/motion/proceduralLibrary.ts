import * as THREE from 'three';
import type { CanonicalRig } from '../rig/canonicalRig';
import type { CanonicalBoneName } from '../schema/characterSchema';
import {
  PROCEDURAL_ANIMATION_RECIPES,
  PROCEDURAL_RECIPE_SUMMARY,
  type DctTrack,
  type ProceduralAnimationRecipe,
} from './proceduralRecipes';

const DEG2RAD = Math.PI / 180;
const _recipeEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _recipeQuat = new THREE.Quaternion();

export { PROCEDURAL_ANIMATION_RECIPES, PROCEDURAL_RECIPE_SUMMARY };
export type { DctTrack, ProceduralAnimationRecipe };

/**
 * Evaluates a compact DCT-II cosine harmonic track at normalized time `u ∈ [0, 1]`.
 */
export function evaluateDctTrack(track: DctTrack, u: number): number {
  const clampedU = Math.max(0, Math.min(1, u));
  const [dc, coeffs] = track;
  let value = dc;
  for (let i = 0; i < coeffs.length; i += 1) {
    value += coeffs[i]! * Math.cos(Math.PI * (i + 1) * clampedU);
  }
  return value;
}

export function getProceduralRecipeById(id: string): ProceduralAnimationRecipe | undefined {
  return PROCEDURAL_ANIMATION_RECIPES.find((r) => r.id === id);
}

export function listProceduralRecipesByCategory(category: string): ProceduralAnimationRecipe[] {
  return PROCEDURAL_ANIMATION_RECIPES.filter((r) => r.category === category);
}

export function searchProceduralRecipes(query: string): ProceduralAnimationRecipe[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...PROCEDURAL_ANIMATION_RECIPES];
  return PROCEDURAL_ANIMATION_RECIPES.filter(
    (r) =>
      r.id.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      r.category.toLowerCase().includes(q),
  );
}

/**
 * Evaluates any of the 136 data-verified procedural animation recipes directly onto a CanonicalRig
 * using zero baked keyframes. Supports smooth blending (0..1) and relative-delta composition.
 */
export function applyProceduralRecipeToRig(
  rig: CanonicalRig,
  recipe: ProceduralAnimationRecipe,
  timeSec: number,
  blendWeight = 1.0,
): void {
  const w = Math.max(0, Math.min(1, blendWeight));
  if (w <= 1e-4) return;
  const dur = Math.max(0.05, recipe.durationSec);
  const rawU = recipe.loop ? ((timeSec % dur) + dur) % dur / dur : Math.max(0, Math.min(1, timeSec / dur));

  const hipOffsetY = evaluateDctTrack(recipe.hipY, rawU);
  rig.bones.hips.position.y = rig.restPositions.hips.y + hipOffsetY * w;

  for (const [boneName, axes] of Object.entries(recipe.bones)) {
    const bone = rig.bones[boneName as CanonicalBoneName];
    if (!bone) continue;
    const rx = axes.x ? (evaluateDctTrack(axes.x, rawU) - axes.x[0]) * DEG2RAD * w : 0;
    const ry = axes.y ? (evaluateDctTrack(axes.y, rawU) - axes.y[0]) * DEG2RAD * w : 0;
    const rz = axes.z ? (evaluateDctTrack(axes.z, rawU) - axes.z[0]) * DEG2RAD * w : 0;
    _recipeEuler.set(rx, ry, rz, 'YXZ');
    _recipeQuat.setFromEuler(_recipeEuler);
    bone.quaternion.multiply(_recipeQuat);
  }
}

export function getProceduralLibraryStats(): {
  totalRecipes: number;
  categories: Record<string, number>;
  meanRmseDeg: number;
  meanPearsonR: number;
} {
  const categories: Record<string, number> = {};
  for (const r of PROCEDURAL_ANIMATION_RECIPES) {
    categories[r.category] = (categories[r.category] ?? 0) + 1;
  }
  return {
    totalRecipes: PROCEDURAL_ANIMATION_RECIPES.length,
    categories,
    meanRmseDeg: PROCEDURAL_RECIPE_SUMMARY.meanRmseDeg,
    meanPearsonR: PROCEDURAL_RECIPE_SUMMARY.meanPearsonR,
  };
}
