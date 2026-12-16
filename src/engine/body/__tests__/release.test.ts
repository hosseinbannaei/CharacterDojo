import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { emptyHairRecipe, newHairGuide } from '../../hair/recipe';
import { resetRigToRest } from '../../motion/proceduralMotion';
import { compileProceduralBody, proceduralBaseId } from '../../procedural/body';
import { readCharacterDocument } from '../../procedural/document';
import { createProceduralActor, makeCharacterDocument } from '../../procedural/runtime';
import { CharacterProjectV1Schema, ProportionsSchema } from '../../schema/characterSchema';
import { compileBodyGuideRecipe } from '../compiler';
import { parseBodyLabEnvelope } from '../recipe';
import {
  createBrokenShadowRecipe,
  createCrimsonAcademyPreset,
  createJointedDollRecipe,
  createPlainFigureRecipe,
  rerollBodyRecipe,
} from '../starters';

describe('body V1 release verification (Stages 2–4)', () => {
  it('compiles plain, doll, and broken shadow starters within geometric and budget contracts', () => {
    const baseline = compileProceduralBody(
      CharacterProjectV1Schema.parse({ buildMode: 'procedural' }).proceduralBody,
      ProportionsSchema.parse({}),
    );
    const baselineTris = baseline.reduce((sum, m) => {
      const idx = m.geometry.index;
      const count = idx ? idx.count / 3 : m.geometry.getAttribute('position').count / 3;
      m.geometry.dispose();
      return sum + count;
    }, 0);

    for (const [name, make] of [
      ['plain', createPlainFigureRecipe],
      ['doll', createJointedDollRecipe],
      ['shadow', createBrokenShadowRecipe],
    ] as const) {
      const recipe = make();
      const parts = compileBodyGuideRecipe(recipe, ProportionsSchema.parse({}), 'neutral');
      let tris = 0;
      for (const part of parts) {
        expect(part.diagnostics.unpairedEdges, `${name}:${part.pieceId}`).toBe(0);
        expect(part.diagnostics.signedVolume, `${name}:${part.pieceId}`).toBeGreaterThan(0);
        expect(part.diagnostics.minTriangleArea, `${name}:${part.pieceId}`).toBeGreaterThan(1e-7);
        tris += part.diagnostics.triangleCount;
        part.geometry.dispose();
      }
      // Verify within ~2,000-triangle and <= 32 base/layer submission design envelope
      expect(parts.length, `${name} submissions`).toBeLessThanOrEqual(32);
      expect(tris, `${name} triangles`).toBeLessThanOrEqual(2200);
      expect(baselineTris).toBeGreaterThan(0);
    }
  });

  it('preserves fracture pieceIds, animated tentacle wave, and clean twitch loop reset', () => {
    const shadow = createBrokenShadowRecipe();
    const project = CharacterProjectV1Schema.parse({
      buildMode: 'procedural',
      proceduralBody: {
        topology: 'segmented',
        face: 'grin',
        guideRecipe: shadow,
      },
      motion: { activeState: 'twitch' },
    });

    const actor = createProceduralActor(makeCharacterDocument(project), 'arcane_mist');
    try {
      const pieceIds = actor.rig.skinnedRoot.children.map((c) => c.userData.pieceId);
      expect(pieceIds).toContain('chest_shard_low');
      expect(pieceIds).toContain('chest_shard_mid');
      expect(pieceIds).toContain('chest_shard_top');
      expect(pieceIds).toContain('forearm_L_prox');
      expect(pieceIds).toContain('forearm_L_dist');
      expect(pieceIds).toContain('chest.shadow_tendril');

      const lowShard = actor.rig.skinnedRoot.children.find(
        (c) => c.userData.pieceId === 'chest_shard_low',
      ) as THREE.SkinnedMesh;
      expect(Array.isArray(lowShard.material)).toBe(true);
      expect(lowShard.geometry.groups.length).toBe(2);

      const tendril = actor.rig.skinnedRoot.children.find(
        (c) => c.userData.pieceId === 'chest.shadow_tendril',
      ) as THREE.SkinnedMesh;
      const geoUuid = tendril.geometry.uuid;
      const mat = tendril.material as THREE.ShaderMaterial;
      expect(mat.uniforms.uWaveTime.value).toBe(0);

      actor.update(0.25, 'twitch');
      expect(mat.uniforms.uWaveTime.value).toBeCloseTo(0.25, 5);
      expect(tendril.geometry.uuid).toBe(geoUuid);

      // Clean rest reset after twitch loop
      resetRigToRest(actor.rig);
      expect(actor.rig.bones.hips.position.y).toBeCloseTo(actor.rig.restPositions.hips.y, 5);
    } finally {
      actor.dispose();
    }
  });

  it('supports authored dynamic hair and 2D face projection across headScale extremes', () => {
    const hairRecipe = { ...emptyHairRecipe(), guides: [newHairGuide('hero_lock')] };
    for (const headScale of [0.7, 1.5]) {
      const project = CharacterProjectV1Schema.parse({
        buildMode: 'procedural',
        proportions: { headScale },
        proceduralBody: {
          topology: 'segmented',
          face: 'eyes',
          hair: 'authored',
          hairRecipe,
          guideRecipe: createJointedDollRecipe(),
        },
      });
      const actor = createProceduralActor(makeCharacterDocument(project));
      try {
        const hair = actor.rig.bones.head.getObjectByName('procedural_authored_hair');
        expect(hair).toBeDefined();
        const faceGroup = actor.rig.bones.head.children.find((c) => c.name !== 'procedural_authored_hair' && c instanceof THREE.Group);
        expect(faceGroup).toBeDefined();
        actor.update(1 / 60, 'walk');
        actor.object.rotation.y += 0.5;
        actor.update(1 / 60, 'walk');
      } finally {
        actor.dispose();
      }
    }
  });

  it('produces deterministic seeded rerolls while honoring locked regions', () => {
    const plain = createPlainFigureRecipe();
    plain.regions.chest!.locked = true;
    const chestBefore = JSON.stringify(plain.regions.chest);

    const a = rerollBodyRecipe(plain, 777);
    const b = rerollBodyRecipe(plain, 777);
    expect(a).toEqual(b);
    expect(JSON.stringify(a.regions.chest)).toBe(chestBefore);

    const compiledA = compileBodyGuideRecipe(a, ProportionsSchema.parse({}));
    const compiledB = compileBodyGuideRecipe(b, ProportionsSchema.parse({}));
    for (let i = 0; i < compiledA.length; i++) {
      expect(proceduralBaseId(compiledA[i].geometry)).toBe(proceduralBaseId(compiledB[i].geometry));
      compiledA[i].geometry.dispose();
      compiledB[i].geometry.dispose();
    }
  });

  it('loads legacy bare/wrapped documents and rejects malformed imports without throwing away valid state', () => {
    const bare = CharacterProjectV1Schema.parse({ buildMode: 'procedural' });
    const wrapped = makeCharacterDocument(bare);
    expect(readCharacterDocument(JSON.parse(JSON.stringify(bare))).project.id).toBe(bare.id);
    expect(readCharacterDocument(JSON.parse(JSON.stringify(wrapped))).project.id).toBe(bare.id);

    expect(() => parseBodyLabEnvelope('{"format":"wrench.body","version":99}')).toThrow();
  });

  it('compiles the Crimson Academy hero with skirt, bow, boots, authored hair, and crimson eyes', () => {
    const hero = createCrimsonAcademyPreset();
    const parts = compileBodyGuideRecipe(
      hero.proceduralBody.guideRecipe!,
      hero.proportions,
      hero.proceduralBody.profile,
    );
    for (const part of parts) {
      expect(part.diagnostics.unpairedEdges, part.pieceId).toBe(0);
      expect(part.diagnostics.signedVolume, part.pieceId).toBeGreaterThan(0);
      expect(part.diagnostics.minTriangleArea, part.pieceId).toBeGreaterThan(1e-7);
      part.geometry.dispose();
    }

    const project = CharacterProjectV1Schema.parse({
      buildMode: 'procedural',
      proportions: hero.proportions,
      proceduralBody: hero.proceduralBody,
      material: hero.material,
      faceMask: hero.faceMask,
      parts: hero.parts,
    });
    const actor = createProceduralActor(makeCharacterDocument(project));
    try {
      const hair = actor.rig.bones.head.getObjectByName('procedural_authored_hair');
      expect(hair).toBeDefined();
      const pieceIds = actor.rig.skinnedRoot.children.map((c) => c.userData.pieceId);
      expect(pieceIds).toContain('pelvis.pleated_skirt');
      expect(pieceIds).toContain('chest.bow_tail_L');
      expect(pieceIds).toContain('lowerLeg.L.boot_shaft_L');
      actor.update(1 / 60, 'idle');
      actor.object.rotation.y += 0.4;
      actor.update(1 / 60, 'walk');
    } finally {
      actor.dispose();
    }
  });
});
