import { getGuideAdjustment, resetGuideAdjustment, setGuideAdjustment } from './fitting';
import { hairRecipeSchema, type HairGuide, type HairRecipe } from './recipe';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round4 = (v: number) => Number(v.toFixed(4));

export function updateGuideRoot(
  recipe: HairRecipe,
  guideId: string,
  root: Partial<HairGuide['root']>,
): HairRecipe {
  return hairRecipeSchema.parse({
    ...recipe,
    guides: recipe.guides.map((g) => {
      if (g.id !== guideId) return g;
      return {
        ...g,
        root: {
          azimuth: round4(clamp(root.azimuth ?? g.root.azimuth, -180, 180)),
          elevation: round4(clamp(root.elevation ?? g.root.elevation, -10, 85)),
        },
      };
    }),
  });
}

export function updateGuidePoint(
  recipe: HairRecipe,
  guideId: string,
  pointIndex: number,
  point: [number, number, number],
): HairRecipe {
  return hairRecipeSchema.parse({
    ...recipe,
    guides: recipe.guides.map((g) => {
      if (g.id !== guideId) return g;
      if (pointIndex < 0 || pointIndex >= g.points.length) return g;
      const nextPoints = g.points.map((p, i) =>
        i === pointIndex
          ? ([round4(clamp(point[0], -8, 8)), round4(clamp(point[1], -8, 8)), round4(clamp(point[2], -8, 8))] as [number, number, number])
          : p,
      );
      return { ...g, points: nextPoints };
    }),
  });
}

export type GuidePropPatch = Partial<
  Pick<HairGuide, 'width' | 'taper' | 'thickness' | 'twist' | 'section' | 'form' | 'group' | 'color' | 'visible'>
>;

export function updateGuideProps(
  recipe: HairRecipe,
  guideId: string,
  patch: GuidePropPatch,
): HairRecipe {
  return hairRecipeSchema.parse({
    ...recipe,
    guides: recipe.guides.map((g) => {
      if (g.id !== guideId) return g;
      return {
        ...g,
        width: patch.width !== undefined ? round4(clamp(patch.width, 0.025, 0.8)) : g.width,
        thickness: patch.thickness !== undefined ? round4(clamp(patch.thickness, 0.05, 1)) : g.thickness,
        taper: patch.taper !== undefined ? round4(clamp(patch.taper, 0.2, 2)) : g.taper,
        twist: patch.twist !== undefined ? round4(clamp(patch.twist, -180, 180)) : g.twist,
        section: patch.section ?? g.section,
        form: patch.form ?? g.form,
        group: patch.group ?? g.group,
        color: patch.color ?? g.color,
        visible: patch.visible ?? g.visible,
      };
    }),
  });
}

/** Finds a symmetric L/R counterpart guide ID by naming convention. */
export function findMirrorGuideId(recipe: HairRecipe, guideId: string): string | null {
  const candidates: string[] = [];
  if (/_l(\d*)$/i.test(guideId)) {
    candidates.push(guideId.replace(/_l(\d*)$/i, '_r$1'));
  } else if (/_r(\d*)$/i.test(guideId)) {
    candidates.push(guideId.replace(/_r(\d*)$/i, '_l$1'));
  }
  for (const cand of candidates) {
    if (recipe.guides.some((g) => g.id === cand)) return cand;
  }
  return null;
}

/** Mirrors source guide properties and control points onto its L/R counterpart. */
export function mirrorGuideToCounterpart(
  recipe: HairRecipe,
  sourceGuideId: string,
  explicitTargetId?: string,
): HairRecipe {
  const source = recipe.guides.find((g) => g.id === sourceGuideId);
  if (!source) return recipe;
  const targetId = explicitTargetId ?? findMirrorGuideId(recipe, sourceGuideId);
  if (!targetId || targetId === sourceGuideId) return recipe;
  const exists = recipe.guides.some((g) => g.id === targetId);
  if (!exists) return recipe;

  const next = hairRecipeSchema.parse({
    ...recipe,
    guides: recipe.guides.map((g) => {
      if (g.id !== targetId) return g;
      return {
        ...g,
        root: {
          azimuth: round4(clamp(-source.root.azimuth, -180, 180)),
          elevation: source.root.elevation,
        },
        points: source.points.map(([x, y, z]) => [round4(-x), y, z] as [number, number, number]),
        width: source.width,
        thickness: source.thickness,
        taper: source.taper,
        twist: round4(clamp(-source.twist, -180, 180)),
        section: source.section,
        form: source.form,
      };
    }),
  });
  const sourceAdj = getGuideAdjustment(recipe, sourceGuideId);
  if (sourceAdj) {
    return setGuideAdjustment(next, targetId, {
      rootOffset: [round4(-sourceAdj.rootOffset[0]), sourceAdj.rootOffset[1], sourceAdj.rootOffset[2]],
      pointOffsets: sourceAdj.pointOffsets.map(([x, y, z]) => [round4(-x), y, z] as [number, number, number]),
    });
  }
  return resetGuideAdjustment(next, targetId);
}

function uniqueGuideId(recipe: HairRecipe, baseId: string): string {
  const existing = new Set(recipe.guides.map((g) => g.id));
  const stem = baseId.replace(/_copy\d*$/, '').slice(0, 38);
  let idx = 1;
  while (existing.has(`${stem}_copy${idx}`)) idx += 1;
  return `${stem}_copy${idx}`;
}

export function duplicateGuide(
  recipe: HairRecipe,
  guideId: string,
): { recipe: HairRecipe; newGuideId: string } {
  const idx = recipe.guides.findIndex((g) => g.id === guideId);
  if (idx < 0 || recipe.guides.length >= 32) {
    return { recipe, newGuideId: guideId };
  }
  const source = recipe.guides[idx];
  const newId = uniqueGuideId(recipe, source.id);
  const copy: HairGuide = {
    ...source,
    id: newId,
    root: {
      azimuth: round4(clamp(source.root.azimuth + (source.root.azimuth >= 0 ? -6 : 6), -180, 180)),
      elevation: source.root.elevation,
    },
    points: source.points.map((p) => [...p] as [number, number, number]),
  };
  const nextGuides = [...recipe.guides];
  nextGuides.splice(idx + 1, 0, copy);
  let nextRecipe = hairRecipeSchema.parse({ ...recipe, guides: nextGuides });
  const sourceAdj = getGuideAdjustment(recipe, source.id);
  if (sourceAdj) {
    nextRecipe = setGuideAdjustment(nextRecipe, newId, {
      rootOffset: [...sourceAdj.rootOffset] as [number, number, number],
      pointOffsets: sourceAdj.pointOffsets.map((p) => [...p] as [number, number, number]),
    });
  }
  return {
    recipe: nextRecipe,
    newGuideId: newId,
  };
}

export function reorderGuide(
  recipe: HairRecipe,
  guideId: string,
  direction: 'up' | 'down',
): HairRecipe {
  const idx = recipe.guides.findIndex((g) => g.id === guideId);
  if (idx < 0) return recipe;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= recipe.guides.length) return recipe;
  const nextGuides = [...recipe.guides];
  const temp = nextGuides[idx];
  nextGuides[idx] = nextGuides[swapIdx];
  nextGuides[swapIdx] = temp;
  return hairRecipeSchema.parse({ ...recipe, guides: nextGuides });
}

export function resetSingleGuide(
  recipe: HairRecipe,
  guideId: string,
  baselineRecipe?: HairRecipe,
): HairRecipe {
  let next = resetGuideAdjustment(recipe, guideId);
  const baseGuide = baselineRecipe?.guides.find((g) => g.id === guideId);
  if (!baseGuide) return next;
  next = {
    ...next,
    guides: next.guides.map((g) =>
      g.id === guideId
        ? {
            ...baseGuide,
            root: { ...baseGuide.root },
            points: baseGuide.points.map((p) => [...p] as [number, number, number]),
          }
        : g,
    ),
  };
  return hairRecipeSchema.parse(next);
}

export interface HairHistoryState {
  past: HairRecipe[];
  future: HairRecipe[];
  maxSize: number;
}

export function createHairHistory(maxSize = 30): HairHistoryState {
  return { past: [], future: [], maxSize };
}

export function pushHairHistory(state: HairHistoryState, snapshot: HairRecipe): HairHistoryState {
  const nextPast = [...state.past, snapshot];
  if (nextPast.length > state.maxSize) nextPast.shift();
  return { ...state, past: nextPast, future: [] };
}

export function undoHairHistory(
  state: HairHistoryState,
  current: HairRecipe,
): { state: HairHistoryState; recipe: HairRecipe } | null {
  if (state.past.length === 0) return null;
  const previous = state.past[state.past.length - 1];
  return {
    state: {
      ...state,
      past: state.past.slice(0, -1),
      future: [current, ...state.future].slice(0, state.maxSize),
    },
    recipe: previous,
  };
}

export function redoHairHistory(
  state: HairHistoryState,
  current: HairRecipe,
): { state: HairHistoryState; recipe: HairRecipe } | null {
  if (state.future.length === 0) return null;
  const next = state.future[0];
  return {
    state: {
      ...state,
      past: [...state.past, current].slice(-state.maxSize),
      future: state.future.slice(1),
    },
    recipe: next,
  };
}
