import { describe, expect, it } from 'vitest';
import {
  GARMENT_TEMPLATES,
  canSaveWardrobe,
  createRingGarmentLayer,
  createWardrobeHistory,
  diagnoseGarmentRingSpec,
  findMirroredRingLayer,
  getLayerSide,
  inferTemplateIdFromLayer,
  pushWardrobeHistory,
  redoWardrobeHistory,
  resetSingleRingInSpec,
  resetWholeTemplateSpec,
  undoWardrobeHistory,
  updateRingInSpec,
  updateRingPointInSpec,
} from './wardrobeAuthoring';
import { insertGarmentRing, insertGarmentRingPoint, removeGarmentRing, removeGarmentRingPoint } from './wardrobeRings';
import { useCharacterStore } from '../../store/useCharacterStore';

describe('wardrobeAuthoring', () => {
  it('creates valid schema-compliant ring layers for all templates', () => {
    for (const tpl of GARMENT_TEMPLATES) {
      const layer = createRingGarmentLayer(tpl.id, `test_${tpl.id}`);
      expect(layer.kind).toBe('ring_garment');
      expect(layer.rings).toBeDefined();
      expect(layer.anchors.length).toBeGreaterThan(0);
      expect(inferTemplateIdFromLayer(layer)).toBe(tpl.id);
      expect(getLayerSide(layer)).toBe(tpl.side);

      const report = diagnoseGarmentRingSpec(layer.rings!);
      expect(report.valid).toBe(true);
      expect(report.errors).toEqual([]);
    }
  });

  it('finds mirrored L/R ring layers cleanly', () => {
    const left = createRingGarmentLayer('puffy_sleeve_L', 'sleeve_l_1');
    const right = createRingGarmentLayer('puffy_sleeve_R', 'sleeve_r_1');
    const skirt = createRingGarmentLayer('editable_skirt', 'skirt_1');
    const wardrobe = [left, right, skirt];

    expect(findMirroredRingLayer(wardrobe, left)?.id).toBe(right.id);
    expect(findMirroredRingLayer(wardrobe, right)?.id).toBe(left.id);
    expect(findMirroredRingLayer(wardrobe, skirt)).toBeNull();
  });

  it('supports updating ring transforms, points, resetting single ring and whole template', () => {
    const layer = createRingGarmentLayer('puffy_sleeve_L', 'puffy_sleeve_L_1');
    const baseline = layer.rings!;
    const targetRing = baseline.rings[1];
    const targetPt = targetRing.points[0];

    let spec = updateRingInSpec(baseline, targetRing.id, {
      distance: 0.42,
      scaleU: 2.3,
      rotation: [10, -15, 5],
      seamOrigin: 2,
    });
    spec = updateRingPointInSpec(spec, targetRing.id, targetPt.id, { x: 1.5, y: 0.25, crease: true });

    const editedRing = spec.rings.find((r) => r.id === targetRing.id)!;
    expect(editedRing.distance).toBeCloseTo(0.42);
    expect(editedRing.scaleU).toBeCloseTo(2.3);
    expect(editedRing.rotation).toEqual([10, -15, 5]);
    expect(editedRing.seamOrigin).toBe(2);
    expect(editedRing.points[0].crease).toBe(true);

    // Reset single ring restores only that ring
    const ringReset = resetSingleRingInSpec(spec, targetRing.id, baseline);
    const restoredRing = ringReset.rings.find((r) => r.id === targetRing.id)!;
    expect(restoredRing.distance).toBeCloseTo(targetRing.distance);
    expect(restoredRing.seamOrigin).toBe(targetRing.seamOrigin);
    expect(restoredRing.points[0].crease).toBe(targetPt.crease);

    // Reset whole template matches fresh baseline
    const fullReset = resetWholeTemplateSpec('puffy_sleeve_L');
    expect(fullReset).toEqual(baseline);
  });

  it('inserts and removes rings and points while preserving validity', () => {
    const layer = createRingGarmentLayer('editable_skirt', 'skirt_edit');
    let spec = layer.rings!;
    const beforeRings = spec.rings.length;

    spec = insertGarmentRing(spec, spec.rings[0].id, { t: 0.5 });
    expect(spec.rings.length).toBe(beforeRings + 1);
    expect(diagnoseGarmentRingSpec(spec).valid).toBe(true);

    const insertedRingId = spec.rings[1].id;
    const beforePts = spec.rings[1].points.length;
    spec = insertGarmentRingPoint(spec, insertedRingId, spec.rings[1].points[0].id, { t: 0.5, crease: true });
    expect(spec.rings[1].points.length).toBe(beforePts + 1);
    expect(spec.rings[1].points[1].crease).toBe(true);

    spec = removeGarmentRingPoint(spec, insertedRingId, spec.rings[1].points[1].id);
    expect(spec.rings[1].points.length).toBe(beforePts);

    spec = removeGarmentRing(spec, insertedRingId);
    expect(spec.rings.length).toBe(beforeRings);
    expect(diagnoseGarmentRingSpec(spec).valid).toBe(true);
  });

  it('detects self-intersecting rings and blocks invalid saves', () => {
    const layer = createRingGarmentLayer('collar_band', 'collar_bad');
    // Force a bow-tie self-intersection by swapping two non-adjacent vertices
    const ring = layer.rings!.rings[0];
    const pts = ring.points.map((p) => ({ ...p }));
    const tmp = { x: pts[0].x, y: pts[0].y };
    pts[0].x = pts[3].x;
    pts[0].y = pts[3].y;
    pts[3].x = tmp.x;
    pts[3].y = tmp.y;

    const invalidLayer = {
      ...layer,
      rings: {
        ...layer.rings!,
        rings: [{ ...ring, points: pts }, ...layer.rings!.rings.slice(1)],
      },
    };

    const check = canSaveWardrobe([invalidLayer]);
    expect(check.valid).toBe(false);
    expect(check.errors.length).toBeGreaterThan(0);
    expect(check.errors[0].layerId).toBe('collar_bad');
  });

  it('manages undo/redo history cleanly with depth limits and branch truncation', () => {
    const a = [createRingGarmentLayer('collar_band', 'c1')];
    const b = [createRingGarmentLayer('puffy_sleeve_L', 's1')];
    const c = [createRingGarmentLayer('editable_skirt', 'k1')];

    let history = createWardrobeHistory(2);
    history = pushWardrobeHistory(history, a);
    history = pushWardrobeHistory(history, b);

    // Undo b -> returns b, future has c
    const u1 = undoWardrobeHistory(history, c);
    expect(u1.snapshot?.[0].id).toBe('s1');
    expect(u1.history.future.length).toBe(1);

    // Redo -> returns c
    const r1 = redoWardrobeHistory(u1.history, u1.snapshot!);
    expect(r1.snapshot?.[0].id).toBe('k1');
    expect(r1.history.future.length).toBe(0);

    // New push after undo clears future
    const u2 = undoWardrobeHistory(r1.history, r1.snapshot!);
    const branched = pushWardrobeHistory(u2.history, a);
    expect(branched.future.length).toBe(0);
    expect(branched.past.length).toBe(2);
  });

  it('shares wardrobe undo/redo/selection in the store and clears history on loadProject', () => {
    const store = useCharacterStore.getState();
    const initialProject = store.project;
    const baseLayer = createRingGarmentLayer('collar_band', 'store_collar_1');
    store.resetWardrobeHistory();
    store.setWardrobeSelection({
      layerId: baseLayer.id,
      ringId: baseLayer.rings!.rings[0].id,
      pointId: baseLayer.rings!.rings[0].points[0].id,
    });
    store.commitWardrobe([baseLayer]);

    const afterCommit1 = useCharacterStore.getState();
    expect(afterCommit1.wardrobeHistory.past.length).toBe(1);
    expect(afterCommit1.project.proceduralBody.wardrobe?.[0].id).toBe('store_collar_1');
    expect(afterCommit1.wardrobeSelectedLayerId).toBe('store_collar_1');

    const editedSpec = updateRingPointInSpec(
      baseLayer.rings!,
      baseLayer.rings!.rings[0].id,
      baseLayer.rings!.rings[0].points[0].id,
      { x: 1.4 },
    );
    const editedLayer = { ...baseLayer, rings: editedSpec };
    store.commitWardrobe([editedLayer]);
    expect(useCharacterStore.getState().wardrobeHistory.past.length).toBe(2);

    expect(store.undoWardrobe()).toBe(true);
    expect(
      useCharacterStore.getState().project.proceduralBody.wardrobe?.[0].rings?.rings[0].points[0].x,
    ).toBeCloseTo(baseLayer.rings!.rings[0].points[0].x, 4);

    expect(store.redoWardrobe()).toBe(true);
    expect(
      useCharacterStore.getState().project.proceduralBody.wardrobe?.[0].rings?.rings[0].points[0].x,
    ).toBeCloseTo(1.4, 4);

    // Loading a project clears wardrobe history and selection
    store.loadProject(initialProject);
    const afterLoad = useCharacterStore.getState();
    expect(afterLoad.wardrobeHistory.past.length).toBe(0);
    expect(afterLoad.wardrobeHistory.future.length).toBe(0);
    expect(afterLoad.wardrobeSelectedLayerId).toBeNull();
  });
});
