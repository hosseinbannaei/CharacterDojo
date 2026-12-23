import type { CompiledHair } from './compiler';
import { hairGuideAdjustmentSchema, type HairGuide, type HairGuideAdjustment, type HairRecipe } from './recipe';

export type HeadFitOptions = {
  headWidth?: number;
  eyeLineY?: number;
  collarY?: number;
  neckRadius?: number;
  neckCenterZ?: number;
};

export type HairCollisionWarning = {
  guideId: string;
  kind: 'eye' | 'neck' | 'collar';
  severity: 'info' | 'warning';
  message: string;
  minClearance: number;
};

export const DEFAULT_HEAD_FIT_OPTIONS: Required<HeadFitOptions> = {
  headWidth: 1,
  eyeLineY: 0,
  collarY: -1.45,
  neckRadius: 0.34,
  neckCenterZ: -0.13,
};

export function getGuideAdjustment(
  recipe: HairRecipe,
  guideId: string,
): HairGuideAdjustment | undefined {
  return recipe.adjustments?.find((a) => a.guideId === guideId);
}

/**
 * Sets or updates a versioned manual adjustment for a single guide in head-local units,
 * keeping it completely separate from calculated head-width fitting.
 */
export function setGuideAdjustment(
  recipe: HairRecipe,
  guideId: string,
  patch: {
    rootOffset?: [number, number, number];
    pointOffsets?: [number, number, number][];
  },
): HairRecipe {
  const existing = getGuideAdjustment(recipe, guideId);
  const nextAdj = hairGuideAdjustmentSchema.parse({
    version: 1,
    guideId,
    rootOffset: patch.rootOffset ?? existing?.rootOffset ?? [0, 0, 0],
    pointOffsets: patch.pointOffsets ?? existing?.pointOffsets ?? [],
  });
  const rest = (recipe.adjustments ?? []).filter((a) => a.guideId !== guideId);
  return { ...recipe, adjustments: [...rest, nextAdj] };
}

/** Per-lock reset: removes manual adjustments for one guide while preserving all others. */
export function resetGuideAdjustment(recipe: HairRecipe, guideId: string): HairRecipe {
  if (!recipe.adjustments?.length) return recipe;
  const next = recipe.adjustments.filter((a) => a.guideId !== guideId);
  if (next.length === 0) {
    const clone = { ...recipe };
    delete clone.adjustments;
    return clone;
  }
  return { ...recipe, adjustments: next };
}

/** Clears all manual guide adjustments from a recipe. */
export function resetAllGuideAdjustments(recipe: HairRecipe): HairRecipe {
  if (!recipe.adjustments?.length) return recipe;
  const clone = { ...recipe };
  delete clone.adjustments;
  return clone;
}

/**
 * Deterministically combines calculated head-width scaling with optional manual
 * head-local offsets. Restoring `headWidth` to `1` yields the exact original guide
 * positions (plus any manual offsets).
 */
export function resolveGuideWithFit(
  guide: HairGuide,
  adjustment: HairGuideAdjustment | undefined,
  headWidth = 1,
): {
  rootOffset: [number, number, number];
  points: [number, number, number][];
} {
  const scaleX = Number.isFinite(headWidth) && headWidth > 0 ? headWidth : 1;
  const ro = adjustment?.rootOffset ?? [0, 0, 0];
  const rootOffset: [number, number, number] = [ro[0], ro[1], ro[2]];
  const points: [number, number, number][] = guide.points.map((p, i) => {
    const po = adjustment?.pointOffsets[i] ?? [0, 0, 0];
    return [p[0] * scaleX + po[0], p[1] + po[1], p[2] + po[2]];
  });
  return { rootOffset, points };
}

function isBangGuide(id: string): boolean {
  return id.includes('bang') || id.includes('brow') || id.includes('fringe');
}

function isRearGuide(id: string): boolean {
  return id.includes('back_') || id.includes('rear_');
}

/**
 * Non-destructive collision check against eye line, neck cylinder, and high collar plane.
 */
export function detectHairCollisions(
  compiled: CompiledHair,
  recipe: HairRecipe,
  options?: HeadFitOptions,
): HairCollisionWarning[] {
  const cfg = { ...DEFAULT_HEAD_FIT_OPTIONS, ...options };
  const warnings: HairCollisionWarning[] = [];
  const checkCollar = recipe.id === 'duchess_target_bob_v1';

  for (const binding of compiled.bindings) {
    if (binding.count === 0) continue;
    let minY = Infinity;
    let minNeckClearance = Infinity;
    let hasNeckSample = false;

    for (let i = binding.start; i < binding.start + binding.count; i++) {
      const x = compiled.position[i * 3];
      const y = compiled.position[i * 3 + 1];
      const z = compiled.position[i * 3 + 2];
      if (y < minY) minY = y;
      if (y < -0.95) {
        hasNeckSample = true;
        const dist = Math.hypot(x, z - cfg.neckCenterZ);
        const clearance = dist - cfg.neckRadius;
        if (clearance < minNeckClearance) minNeckClearance = clearance;
      }
    }

    if (isBangGuide(binding.id) && minY < cfg.eyeLineY) {
      warnings.push({
        guideId: binding.id,
        kind: 'eye',
        severity: 'warning',
        message: `${binding.id}: dips below eye line (y=${minY.toFixed(2)})`,
        minClearance: minY - cfg.eyeLineY,
      });
    }

    if (isRearGuide(binding.id) && hasNeckSample && minNeckClearance < 0) {
      warnings.push({
        guideId: binding.id,
        kind: 'neck',
        severity: 'warning',
        message: `${binding.id}: intersects neck clearance (${minNeckClearance.toFixed(2)})`,
        minClearance: minNeckClearance,
      });
    }

    if (checkCollar && minY < cfg.collarY) {
      warnings.push({
        guideId: binding.id,
        kind: 'collar',
        severity: 'warning',
        message: `${binding.id}: dips below high collar line (y=${minY.toFixed(2)})`,
        minClearance: minY - cfg.collarY,
      });
    }
  }

  return warnings;
}
