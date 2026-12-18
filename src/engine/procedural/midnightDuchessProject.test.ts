import { describe, expect, it } from 'vitest';
import { createElegantHumanBodyRecipe, createElegantHumanPreset, createRegularHumanPreset } from '../body/starters';
import { createRegularHumanHairRecipe } from '../hair/recipe';
import { createMidnightDuchessProject, createMidnightDuchessBodyRecipe } from './midnightDuchessProject';
import { createProceduralActor, makeCharacterDocument, readCharacterDocument } from './runtime';

describe('Midnight Duchess showcase preset', () => {
  it('combines Elegant Human proportions, Gothic Crimson illustrated face, platinum bob, and tailored dark wardrobe without altering hand or foot geometry', () => {
    const elegant = createElegantHumanPreset();
    const elegantBody = createElegantHumanBodyRecipe();
    const regular = createRegularHumanPreset();
    const duchess = createMidnightDuchessProject();

    expect(duchess.name).toBe('Midnight Duchess');
    expect(duchess.buildMode).toBe('procedural');
    expect(duchess.proportions).toEqual(elegant.proportions);

    // Hand and foot geometry must remain completely identical to Elegant Human
    const duchessBody = createMidnightDuchessBodyRecipe();
    for (const regionId of ['hand.L', 'hand.R', 'foot.L', 'foot.R'] as const) {
      expect(duchessBody.regions[regionId]).toEqual(elegantBody.regions[regionId]);
    }

    // Gothic Crimson illustrated face with editable config
    expect(duchess.proceduralBody.face).toBe('illustrated');
    expect(duchess.proceduralBody.faceConfig?.presetId).toBe('gothic_crimson');
    expect(duchess.proceduralBody.faceConfig?.eyes.length).toBe(2);
    expect(duchess.proceduralBody.faceConfig?.lips.enabled).toBe(true);

    // Platinum bob reuses Regular Human bob guide layout
    const regularHair = createRegularHumanHairRecipe();
    expect(duchess.proceduralBody.hair).toBe('authored');
    expect(duchess.proceduralBody.hairRecipe?.id).toBe('midnight_duchess_bob_v1');
    expect(duchess.proceduralBody.hairRecipe?.guides.length).toBe(regularHair.guides.length);

    // Tailored dark fitted top + structured skirt
    expect(duchess.proceduralBody.wardrobe?.map((w) => w.kind)).toEqual([
      'fitted_top',
      'structured_skirt',
    ]);

    // Existing presets stay intact
    expect(regular.proceduralBody.face).toBe('eyes');
    expect(regular.proceduralBody.wardrobe).toBeUndefined();
    expect(elegant.proceduralBody.face).toBe('eyes');
    expect(elegant.proceduralBody.wardrobe).toBeUndefined();
  });

  it('round-trips through CharacterDojo JSON document preserving illustrated faceConfig, wardrobe, and hair', () => {
    const original = createMidnightDuchessProject();
    // Mutate an editable face setting to confirm custom edits survive round-trip
    original.proceduralBody.faceConfig!.eyes[0].irisColor = '#c41838';
    original.proceduralBody.faceConfig!.lips.upperColor = '#5e1024';

    const doc = makeCharacterDocument(original);
    const serialized = JSON.stringify(doc);
    const restored = readCharacterDocument(JSON.parse(serialized)).project;

    expect(restored.name).toBe('Midnight Duchess');
    expect(restored.proceduralBody.face).toBe('illustrated');
    expect(restored.proceduralBody.faceConfig?.presetId).toBe('gothic_crimson');
    expect(restored.proceduralBody.faceConfig?.eyes[0].irisColor).toBe('#c41838');
    expect(restored.proceduralBody.faceConfig?.lips.upperColor).toBe('#5e1024');
    expect(restored.proceduralBody.wardrobe?.length).toBe(2);
    expect(restored.proceduralBody.hairRecipe?.id).toBe('midnight_duchess_bob_v1');
  });

  it('compiles and animates cleanly across idle, walk, and run in both Noir and Painterly looks', () => {
    for (const look of ['noir_ps1', 'painterly_anime'] as const) {
      const project = createMidnightDuchessProject({ look });
      const doc = makeCharacterDocument(project);
      const actor = createProceduralActor(doc);

      let meshCount = 0;
      let hasFaceGroup = false;
      let hasAuthoredHair = false;
      let wardrobeMeshes = 0;
      actor.object.traverse((obj) => {
        if (obj.name === 'procedural_authored_hair') hasAuthoredHair = true;
        if (obj.name === 'procedural_face') hasFaceGroup = true;
        if (obj.userData.wardrobeKind) wardrobeMeshes += 1;
        if ('isMesh' in obj && obj.isMesh) meshCount += 1;
      });

      expect(meshCount).toBeGreaterThan(10);
      expect(hasFaceGroup).toBe(true);
      expect(hasAuthoredHair).toBe(true);
      expect(wardrobeMeshes).toBeGreaterThanOrEqual(2);

      for (const state of ['idle', 'walk', 'run'] as const) {
        actor.update(0.16, state);
        actor.object.updateMatrixWorld(true);
        for (const bone of Object.values(actor.rig.bones)) {
          expect(Number.isFinite(bone.position.x)).toBe(true);
          expect(Number.isFinite(bone.position.y)).toBe(true);
          expect(Number.isFinite(bone.position.z)).toBe(true);
        }
      }

      actor.dispose();
    }
  });
});
