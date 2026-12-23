import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createRegularHumanPreset } from '../body/starters';
import {
  isUntouchedMidnightDuchessBaseRecipe,
  resolveEditableHairRecipe,
} from '../hair/recipe';
import { CharacterProjectV1Schema } from '../schema/characterSchema';
import { RECOMMENDED_HAIR_SHADING } from './assemble';
import { makeCharacterDocument, readCharacterDocument } from './document';
import { createMidnightDuchessProject } from './midnightDuchessProject';
import { createProceduralActor } from './runtime';

function findHairPositions(root: THREE.Object3D): { recipeId: string; positions: Float32Array } {
  const group = root.getObjectByName('procedural_authored_hair');
  expect(group).toBeDefined();
  let mesh: THREE.Mesh | null = null;
  group!.traverse((child) => {
    if (!mesh && child instanceof THREE.Mesh) mesh = child;
  });
  expect(mesh).not.toBeNull();
  const attr = mesh!.geometry.getAttribute('position') as THREE.BufferAttribute;
  return {
    recipeId: String(group!.userData.hairRecipeId),
    positions: new Float32Array(attr.array as Float32Array),
  };
}

function maxPositionDelta(a: Float32Array, b: Float32Array): number {
  expect(a.length).toBe(b.length);
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d > max) max = d;
  }
  return max;
}

describe('Hair editable source persistence gate', () => {
  it('preserves untouched Midnight Duchess substitution and alias behavior', () => {
    const duchess = createMidnightDuchessProject();
    expect(isUntouchedMidnightDuchessBaseRecipe(duchess.proceduralBody.hairRecipe!)).toBe(true);

    const doc = makeCharacterDocument(duchess);
    const legacyActor = createProceduralActor(doc, 'dusk_arena', {
      hair: { useLayeredDuchessBob: false },
    });
    const enhancedActor = createProceduralActor(doc, 'dusk_arena', {
      hair: { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING },
    });

    expect(findHairPositions(legacyActor.object).recipeId).toBe('midnight_duchess_bob_v1');
    expect(findHairPositions(enhancedActor.object).recipeId).toBe('midnight_duchess_layered_bob_v1');

    const aliased = structuredClone(duchess);
    aliased.proceduralBody.hairRecipe!.id = 'midnight_duchess_hair_v1';
    expect(isUntouchedMidnightDuchessBaseRecipe(aliased.proceduralBody.hairRecipe!)).toBe(true);
    const aliasEnhanced = createProceduralActor(makeCharacterDocument(aliased), 'dusk_arena', {
      hair: { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING },
    });
    expect(findHairPositions(aliasEnhanced.object).recipeId).toBe('midnight_duchess_layered_bob_v1');

    legacyActor.dispose();
    enhancedActor.dispose();
    aliasEnhanced.dispose();
  });

  it('never substitutes a customized recipe even when it keeps the base or alias id', () => {
    for (const id of ['midnight_duchess_bob_v1', 'midnight_duchess_hair_v1'] as const) {
      const original = createMidnightDuchessProject();
      original.proceduralBody.hairRecipe!.id = id;
      const originalDoc = makeCharacterDocument(original);
      const originalActor = createProceduralActor(originalDoc, 'dusk_arena', {
        hair: { useLayeredDuchessBob: false },
      });
      const originalHair = findHairPositions(originalActor.object);

      const edited = structuredClone(original);
      const fringe = edited.proceduralBody.hairRecipe!.guides.find((g) => g.id === 'rh_bang_c')!;
      const tipIndex = fringe.points.length - 1;
      const editedTip: [number, number, number] = [
        fringe.points[tipIndex][0] + 0.14,
        fringe.points[tipIndex][1] - 0.08,
        fringe.points[tipIndex][2] + 0.11,
      ];
      fringe.points[tipIndex] = editedTip;

      expect(isUntouchedMidnightDuchessBaseRecipe(edited.proceduralBody.hairRecipe!)).toBe(false);

      const saved = JSON.parse(JSON.stringify(makeCharacterDocument(edited)));
      const reloaded = readCharacterDocument(saved);
      const reloadedFringe = reloaded.project.proceduralBody.hairRecipe!.guides.find((g) => g.id === 'rh_bang_c')!;
      expect(reloadedFringe.points[tipIndex]).toEqual(editedTip);

      const disabledActor = createProceduralActor(reloaded, 'dusk_arena', {
        hair: { useLayeredDuchessBob: false },
      });
      const enabledActor = createProceduralActor(reloaded, 'dusk_arena', {
        hair: { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING },
      });

      const disabledHair = findHairPositions(disabledActor.object);
      const enabledHair = findHairPositions(enabledActor.object);

      expect(disabledHair.recipeId).toBe(id);
      expect(enabledHair.recipeId).toBe(id);
      expect(maxPositionDelta(disabledHair.positions, enabledHair.positions)).toBe(0);
      expect(maxPositionDelta(originalHair.positions, enabledHair.positions)).toBeGreaterThan(0.05);

      originalActor.dispose();
      disabledActor.dispose();
      enabledActor.dispose();
    }
  });

  it('resolves enhanced bob explicitly into editable source and persists edited fringe tips across reload', () => {
    const duchess = createMidnightDuchessProject();
    const resolved = resolveEditableHairRecipe(duchess.proceduralBody.hairRecipe!, {
      useLayeredDuchessBob: true,
    });
    expect(resolved.id).toBe('midnight_duchess_layered_bob_v1');
    expect(duchess.proceduralBody.hairRecipe!.id).toBe('midnight_duchess_bob_v1');

    const baseResolvedProject = structuredClone(duchess);
    baseResolvedProject.proceduralBody.hairRecipe = structuredClone(resolved);
    const baseResolvedActor = createProceduralActor(makeCharacterDocument(baseResolvedProject), 'dusk_arena', {
      hair: { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING },
    });
    const baseResolvedHair = findHairPositions(baseResolvedActor.object);

    const editedProject = structuredClone(baseResolvedProject);
    const fringe = editedProject.proceduralBody.hairRecipe!.guides.find((g) => g.id === 'mdl_bang_acc_c')!;
    const tipIndex = fringe.points.length - 1;
    const editedTip: [number, number, number] = [
      fringe.points[tipIndex][0] + 0.12,
      fringe.points[tipIndex][1] - 0.10,
      fringe.points[tipIndex][2] + 0.09,
    ];
    fringe.points[tipIndex] = editedTip;

    const saved = JSON.parse(JSON.stringify(makeCharacterDocument(editedProject)));
    const reloaded = readCharacterDocument(saved);
    const reloadedFringe = reloaded.project.proceduralBody.hairRecipe!.guides.find((g) => g.id === 'mdl_bang_acc_c')!;
    expect(reloadedFringe.points[tipIndex]).toEqual(editedTip);

    const disabledActor = createProceduralActor(reloaded, 'dusk_arena', {
      hair: { useLayeredDuchessBob: false },
    });
    const enabledActor = createProceduralActor(reloaded, 'dusk_arena', {
      hair: { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING },
    });

    const disabledHair = findHairPositions(disabledActor.object);
    const enabledHair = findHairPositions(enabledActor.object);

    expect(disabledHair.recipeId).toBe('midnight_duchess_layered_bob_v1');
    expect(enabledHair.recipeId).toBe('midnight_duchess_layered_bob_v1');
    expect(maxPositionDelta(disabledHair.positions, enabledHair.positions)).toBe(0);
    expect(maxPositionDelta(baseResolvedHair.positions, enabledHair.positions)).toBeGreaterThan(0.05);

    baseResolvedActor.dispose();
    disabledActor.dispose();
    enabledActor.dispose();
  });

  it('leaves Regular Human untouched with enhancement disabled and enabled', () => {
    const preset = createRegularHumanPreset();
    const regular = CharacterProjectV1Schema.parse({
      ...preset,
      id: 'regular_human_persistence',
      name: 'Regular Human',
      buildMode: 'procedural',
    });
    expect(isUntouchedMidnightDuchessBaseRecipe(regular.proceduralBody.hairRecipe!)).toBe(false);

    const doc = makeCharacterDocument(regular);
    const disabledActor = createProceduralActor(doc, 'dusk_arena', {
      hair: { useLayeredDuchessBob: false },
    });
    const enabledActor = createProceduralActor(doc, 'dusk_arena', {
      hair: { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING },
    });

    const disabledHair = findHairPositions(disabledActor.object);
    const enabledHair = findHairPositions(enabledActor.object);

    expect(disabledHair.recipeId).toBe('regular_human_bob_v1');
    expect(enabledHair.recipeId).toBe('regular_human_bob_v1');
    expect(maxPositionDelta(disabledHair.positions, enabledHair.positions)).toBe(0);

    disabledActor.dispose();
    enabledActor.dispose();
  });
});
