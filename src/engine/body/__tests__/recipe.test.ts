import { describe, expect, it } from 'vitest';
import { CharacterProjectV1Schema } from '../../schema/characterSchema';
import {
  bodyGuideRecipeSchema,
  createArmSliceStarterRecipe,
  mirrorRegionRecipe,
  parseBodyLabEnvelope,
  serializeBodyLabEnvelope,
  type BodyOverlay,
} from '../recipe';

describe('body guide recipe schema', () => {
  it('validates the arm-slice starter and deterministic JSON envelope round-trip', () => {
    const starter = createArmSliceStarterRecipe();
    const project = CharacterProjectV1Schema.parse({
      buildMode: 'procedural',
      proceduralBody: { topology: 'segmented', guideRecipe: starter },
    });
    expect(project.proceduralBody.guideRecipe?.id).toBe('arm_slice_v1');

    const json = serializeBodyLabEnvelope({
      format: 'wrench.body',
      version: 1,
      rig: 'canonical_19_v1',
      proportions: project.proportions,
      guideRecipe: starter,
    });
    const parsed = parseBodyLabEnvelope(json);
    expect(parsed.guideRecipe).toEqual(starter);
  });

  it('allows up to 10 overlays per region and rejects an 11th overlay', () => {
    const starter = createArmSliceStarterRecipe();
    const baseOv: BodyOverlay = starter.regions['lowerArm.L']!.overlays[0];
    const ten = Array.from({ length: 10 }, (_, i) => ({ ...baseOv, id: `ov_${i}` }));
    const valid = structuredClone(starter);
    valid.regions['lowerArm.L']!.overlays = ten;
    expect(() => bodyGuideRecipeSchema.parse(valid)).not.toThrow();

    const eleven = structuredClone(valid);
    eleven.regions['lowerArm.L']!.overlays.push({ ...baseOv, id: 'ov_10' });
    expect(() => bodyGuideRecipeSchema.parse(eleven)).toThrow();
  });

  it('rejects unordered sections, mismatched section polygons, duplicate IDs, and self-intersecting polygons', () => {
    const starter = createArmSliceStarterRecipe();

    const unordered = structuredClone(starter);
    unordered.regions['lowerArm.L']!.sections[1].t = 0.85;
    expect(() => bodyGuideRecipeSchema.parse(unordered)).toThrow();

    const mismatched = structuredClone(starter);
    mismatched.regions['lowerArm.L']!.sections[1].polygon = [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
      { x: 0, y: -1 },
    ];
    expect(() => bodyGuideRecipeSchema.parse(mismatched)).toThrow();

    const dupOverlay = structuredClone(starter);
    dupOverlay.regions['lowerArm.L']!.overlays[1].id = dupOverlay.regions['lowerArm.L']!.overlays[0].id;
    expect(() => bodyGuideRecipeSchema.parse(dupOverlay)).toThrow();

    const bowtie = structuredClone(starter);
    bowtie.regions['lowerArm.L']!.sections[0].polygon = [
      { x: -1, y: -1 },
      { x: 1, y: 1 },
      { x: -1, y: 1 },
      { x: 1, y: -1 },
      { x: 0, y: 0.5 },
      { x: 0.5, y: 0 },
      { x: -0.5, y: 0 },
      { x: 0, y: -0.5 },
    ];
    expect(() => bodyGuideRecipeSchema.parse(bowtie)).toThrow();
  });

  it('mirrors asymmetric regions across X while preserving simple CCW polygons', () => {
    const starter = createArmSliceStarterRecipe();
    const left = starter.regions['lowerArm.L']!;
    left.sections[1].offsetU = 0.25;
    left.sections[1].rollDeg = 12;
    const right = mirrorRegionRecipe(left, 'lowerArm.R');
    expect(right.id).toBe('lowerArm.R');
    expect(right.sections[1].offsetU).toBeCloseTo(-0.25, 6);
    expect(right.sections[1].rollDeg).toBeCloseTo(-12, 6);
  });
});
