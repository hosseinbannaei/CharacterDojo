import { describe, expect, it } from 'vitest';
import {
  createHairHistory,
  duplicateGuide,
  findMirrorGuideId,
  mirrorGuideToCounterpart,
  pushHairHistory,
  redoHairHistory,
  reorderGuide,
  resetSingleGuide,
  undoHairHistory,
  updateGuidePoint,
  updateGuideProps,
  updateGuideRoot,
} from './authoring';
import { getGuideAdjustment, resolveGuideWithFit, setGuideAdjustment } from './fitting';
import { createDuchessTargetHairRecipe } from './recipe';
import { useCharacterStore } from '../../store/useCharacterStore';

describe('hair guide authoring operations', () => {
  it('clamps root azimuth and elevation within valid scalp bounds', () => {
    const recipe = createDuchessTargetHairRecipe();
    const updated = updateGuideRoot(recipe, 'dt_temple_l1', { azimuth: 240, elevation: 120 });
    const guide = updated.guides.find((g) => g.id === 'dt_temple_l1')!;
    expect(guide.root.azimuth).toBe(180);
    expect(guide.root.elevation).toBe(85);
  });

  it('updates bend/tip points and scalar guide properties', () => {
    const recipe = createDuchessTargetHairRecipe();
    let updated = updateGuidePoint(recipe, 'dt_temple_l1', 1, [0.35, -0.75, 0.22]);
    updated = updateGuideProps(updated, 'dt_temple_l1', {
      width: 0.28,
      taper: 0.9,
      thickness: 0.55,
      twist: 16,
    });
    const guide = updated.guides.find((g) => g.id === 'dt_temple_l1')!;
    expect(guide.points[1]).toEqual([0.35, -0.75, 0.22]);
    expect(guide.width).toBe(0.28);
    expect(guide.taper).toBe(0.9);
    expect(guide.thickness).toBe(0.55);
    expect(guide.twist).toBe(16);
  });

  it('finds and mirrors L/R counterpart guides', () => {
    const recipe = createDuchessTargetHairRecipe();
    expect(findMirrorGuideId(recipe, 'dt_temple_l1')).toBe('dt_temple_r1');
    const edited = updateGuideRoot(
      updateGuideProps(recipe, 'dt_temple_l1', { twist: 20, width: 0.3 }),
      'dt_temple_l1',
      { azimuth: 48, elevation: 60 },
    );
    const mirrored = mirrorGuideToCounterpart(edited, 'dt_temple_l1');
    const right = mirrored.guides.find((g) => g.id === 'dt_temple_r1')!;
    expect(right.root.azimuth).toBe(-48);
    expect(right.root.elevation).toBe(60);
    expect(right.twist).toBe(-20);
    expect(right.width).toBe(0.3);
  });

  it('duplicates and reorders guides cleanly', () => {
    const recipe = createDuchessTargetHairRecipe();
    const { recipe: duped, newGuideId } = duplicateGuide(recipe, 'dt_temple_l1');
    expect(duped.guides.length).toBe(recipe.guides.length + 1);
    expect(duped.guides.some((g) => g.id === newGuideId)).toBe(true);

    const idxBefore = duped.guides.findIndex((g) => g.id === newGuideId);
    const reordered = reorderGuide(duped, newGuideId, 'up');
    const idxAfter = reordered.guides.findIndex((g) => g.id === newGuideId);
    expect(idxAfter).toBe(idxBefore - 1);
  });

  it('resets a single guide back to baseline and clears its adjustment', () => {
    const baseline = createDuchessTargetHairRecipe();
    let edited = updateGuideProps(baseline, 'dt_temple_l1', { width: 0.5 });
    edited = setGuideAdjustment(edited, 'dt_temple_l1', { rootOffset: [0.1, 0, 0] });
    const reset = resetSingleGuide(edited, 'dt_temple_l1', baseline);
    const guide = reset.guides.find((g) => g.id === 'dt_temple_l1')!;
    expect(guide.width).toBe(baseline.guides.find((g) => g.id === 'dt_temple_l1')!.width);
    expect(reset.adjustments?.find((a) => a.guideId === 'dt_temple_l1')).toBeUndefined();
  });

  it('supports undo and redo history snapshots', () => {
    const r0 = createDuchessTargetHairRecipe();
    const r1 = updateGuideProps(r0, 'dt_temple_l1', { width: 0.31 });
    const r2 = updateGuideProps(r1, 'dt_temple_l1', { width: 0.42 });

    let history = createHairHistory(10);
    history = pushHairHistory(history, r0);
    history = pushHairHistory(history, r1);

    const undone = undoHairHistory(history, r2)!;
    expect(undone.recipe.guides.find((g) => g.id === 'dt_temple_l1')!.width).toBe(0.31);
    const redone = redoHairHistory(undone.state, undone.recipe)!;
    expect(redone.recipe.guides.find((g) => g.id === 'dt_temple_l1')!.width).toBe(0.42);
  });

  it('mirrors and duplicates manual adjustments consistently', () => {
    const base = createDuchessTargetHairRecipe();
    const withAdj = setGuideAdjustment(base, 'dt_temple_l1', {
      rootOffset: [0.05, 0.02, -0.01],
      pointOffsets: [[0.08, -0.04, 0.02]],
    });

    const mirrored = mirrorGuideToCounterpart(withAdj, 'dt_temple_l1');
    const rightAdj = getGuideAdjustment(mirrored, 'dt_temple_r1');
    expect(rightAdj?.rootOffset).toEqual([-0.05, 0.02, -0.01]);
    expect(rightAdj?.pointOffsets[0]).toEqual([-0.08, -0.04, 0.02]);

    const { recipe: duped, newGuideId } = duplicateGuide(withAdj, 'dt_temple_l1');
    const dupAdj = getGuideAdjustment(duped, newGuideId);
    expect(dupAdj?.rootOffset).toEqual([0.05, 0.02, -0.01]);
    expect(dupAdj?.pointOffsets[0]).toEqual([0.08, -0.04, 0.02]);
  });

  it('roundtrips head width fitting without corrupting manual adjustments', () => {
    const base = createDuchessTargetHairRecipe();
    const withAdj = setGuideAdjustment(base, 'dt_temple_l1', {
      rootOffset: [0.02, 0, 0],
      pointOffsets: [[0.05, -0.02, 0.01]],
    });
    const guide = withAdj.guides.find((g) => g.id === 'dt_temple_l1')!;
    const adj = getGuideAdjustment(withAdj, 'dt_temple_l1');

    const atDefault = resolveGuideWithFit(guide, adj, 1);
    const atWide = resolveGuideWithFit(guide, adj, 1.25);
    const restored = resolveGuideWithFit(guide, adj, 1);

    expect(atWide.points[0][0]).not.toBeCloseTo(atDefault.points[0][0], 4);
    expect(restored.points).toEqual(atDefault.points);
    expect(restored.rootOffset).toEqual(atDefault.rootOffset);
  });

  it('commits, undoes, and redoes through shared store history', () => {
    const base = createDuchessTargetHairRecipe();
    const edited = updateGuideProps(base, 'dt_temple_l1', { width: 0.44 });
    const store = useCharacterStore.getState();
    store.updateProceduralBody({ hair: 'authored', hairRecipe: base });
    store.resetHairHistory(base);

    useCharacterStore.getState().commitHairRecipe(edited);
    expect(useCharacterStore.getState().project.proceduralBody.hairRecipe!.guides.find((g) => g.id === 'dt_temple_l1')!.width).toBe(0.44);
    expect(useCharacterStore.getState().hairHistory.past.length).toBe(1);

    expect(useCharacterStore.getState().undoHairRecipe()).toBe(true);
    expect(useCharacterStore.getState().project.proceduralBody.hairRecipe!.guides.find((g) => g.id === 'dt_temple_l1')!.width).toBe(
      base.guides.find((g) => g.id === 'dt_temple_l1')!.width,
    );

    expect(useCharacterStore.getState().redoHairRecipe()).toBe(true);
    expect(useCharacterStore.getState().project.proceduralBody.hairRecipe!.guides.find((g) => g.id === 'dt_temple_l1')!.width).toBe(0.44);
  });
});
