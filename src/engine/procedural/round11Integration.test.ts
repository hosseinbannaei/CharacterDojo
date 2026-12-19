import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import regularHumanFixture from '../../../docs/fixtures/regular-human-v1.character.json';
import {
  createBrokenShadowRecipe,
  createCrimsonAcademyPreset,
  createElegantHumanPreset,
  createRegularHumanPreset,
} from '../body/starters';
import { createMidnightDuchessLayeredBobRecipe } from '../hair/recipe';
import { evaluateProceduralMotion } from '../motion/proceduralMotion';
import { createCanonicalRig } from '../rig/canonicalRig';
import { CharacterProjectV1Schema } from '../schema/characterSchema';
import { RECOMMENDED_MATERIAL_ENHANCEMENTS } from '../shaders/materialSurface';
import { createStylizedMaterialBundle } from '../shaders/noirToonMaterial';
import { assembleProceduralCharacter, RECOMMENDED_HAIR_SHADING } from './assemble';
import { createDollProject } from './dollProject';
import { makeCharacterDocument, readCharacterDocument } from './document';
import { createMidnightDuchessProject } from './midnightDuchessProject';
import { createProceduralActor, type ProceduralActorOptions } from './runtime';

function countDrawnTriangles(geometry: THREE.BufferGeometry): number {
  const idx = geometry.index;
  const pos = geometry.getAttribute('position');
  const maxCount = idx ? idx.count : pos ? pos.count : 0;
  const start = Math.max(0, geometry.drawRange.start);
  const rawCount = geometry.drawRange.count === Infinity ? maxCount : geometry.drawRange.count;
  const drawnVerts = Math.max(0, Math.min(maxCount - start, rawCount));
  return drawnVerts / 3;
}

function collectDrawnStats(root: THREE.Object3D) {
  let visibleMeshes = 0;
  let nonOutlineMeshes = 0;
  let outlineMeshes = 0;
  let drawnTotalTris = 0;
  let drawnNonOutlineTris = 0;
  let drawnOutlineTris = 0;
  let hairTris = 0;
  let hairMeshes = 0;
  let hairVerts = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (!mesh.visible) return;
    visibleMeshes += 1;
    const tris = countDrawnTriangles(mesh.geometry);
    drawnTotalTris += tris;
    if (mesh.userData.isOutline) {
      outlineMeshes += 1;
      drawnOutlineTris += tris;
    } else {
      nonOutlineMeshes += 1;
      drawnNonOutlineTris += tris;
    }
    let parent: THREE.Object3D | null = mesh.parent;
    while (parent) {
      if (parent.name === 'procedural_authored_hair') {
        hairMeshes += 1;
        hairTris += tris;
        hairVerts += mesh.geometry.getAttribute('position')?.count ?? 0;
        break;
      }
      parent = parent.parent;
    }
  });

  return {
    visibleMeshes,
    nonOutlineMeshes,
    outlineMeshes,
    drawnTotalTris,
    drawnNonOutlineTris,
    drawnOutlineTris,
    hairMeshes,
    hairTris,
    hairVerts,
  };
}

function findHairMesh(root: THREE.Object3D): THREE.Mesh | null {
  let found: THREE.Mesh | null = null;
  root.traverse((obj) => {
    if (obj.name === 'procedural_authored_hair') {
      obj.traverse((child) => {
        if (!found && child instanceof THREE.Mesh) found = child;
      });
    }
  });
  return found;
}

const PREVIEW_11C_OPTIONS: ProceduralActorOptions = {
  face: { animate: true },
  body: { continuousKnees: 'both', continuousElbows: 'both' },
  materialEnhancements: RECOMMENDED_MATERIAL_ENHANCEMENTS,
  hair: { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING },
};

describe('Round 11C integration (layered bob + hair shading + assembled sync)', () => {
  it('substitutes 11A layered bob and enables 11B shading only on Duchess opt-in preview without mutating saved project', () => {
    const duchess = createMidnightDuchessProject();
    const originalHairId = duchess.proceduralBody.hairRecipe?.id;
    expect(originalHairId).toBe('midnight_duchess_bob_v1');

    const doc = makeCharacterDocument(duchess);
    const baseActor = createProceduralActor(doc, 'dusk_arena');
    const prevActor = createProceduralActor(doc, 'dusk_arena', PREVIEW_11C_OPTIONS);

    const baseHairGroup = baseActor.rig.bones.head.getObjectByName('procedural_authored_hair')!;
    const prevHairGroup = prevActor.rig.bones.head.getObjectByName('procedural_authored_hair')!;
    expect(baseHairGroup.userData.hairRecipeId).toBe('midnight_duchess_bob_v1');
    expect(prevHairGroup.userData.hairRecipeId).toBe('midnight_duchess_layered_bob_v1');

    const baseHairMesh = findHairMesh(baseActor.object)!;
    const prevHairMesh = findHairMesh(prevActor.object)!;
    const baseMat = baseHairMesh.material as THREE.ShaderMaterial;
    const prevMat = prevHairMesh.material as THREE.ShaderMaterial;

    expect(baseMat.uniforms.uHairRootDarkening.value).toBe(0);
    expect(baseMat.uniforms.uHairAnisoHighlight.value).toBe(0);
    expect(prevMat.uniforms.uHairRootDarkening.value).toBe(1);
    expect(prevMat.uniforms.uHairAnisoHighlight.value).toBe(1);
    expect(prevHairMesh.geometry.getAttribute('hairTangent')).toBeDefined();

    // Source project stays completely unmodified
    expect(duchess.proceduralBody.hairRecipe?.id).toBe('midnight_duchess_bob_v1');

    // Also matches the midnight_duchess_hair_v1 alias
    const aliased = structuredClone(duchess);
    aliased.proceduralBody.hairRecipe!.id = 'midnight_duchess_hair_v1';
    const aliasActor = createProceduralActor(makeCharacterDocument(aliased), 'dusk_arena', PREVIEW_11C_OPTIONS);
    const aliasHairGroup = aliasActor.rig.bones.head.getObjectByName('procedural_authored_hair')!;
    const aliasMat = findHairMesh(aliasActor.object)!.material as THREE.ShaderMaterial;
    expect(aliasHairGroup.userData.hairRecipeId).toBe('midnight_duchess_layered_bob_v1');
    expect(aliasMat.uniforms.uHairRootDarkening.value).toBe(1);
    expect(aliasMat.uniforms.uHairAnisoHighlight.value).toBe(1);

    // Already-layered recipe with custom color keeps its recipe and enables 11B shading
    const customLayered = structuredClone(duchess);
    const layeredRecipe = createMidnightDuchessLayeredBobRecipe();
    layeredRecipe.guides[0].color = '#123456';
    customLayered.proceduralBody.hairRecipe = layeredRecipe;
    const customActor = createProceduralActor(makeCharacterDocument(customLayered), 'dusk_arena', PREVIEW_11C_OPTIONS);
    const customMesh = findHairMesh(customActor.object)!;
    const tintAttr = customMesh.geometry.getAttribute('hairTint');
    expect(customActor.rig.bones.head.getObjectByName('procedural_authored_hair')!.userData.hairRecipeId)
      .toBe('midnight_duchess_layered_bob_v1');
    expect((customMesh.material as THREE.ShaderMaterial).uniforms.uHairRootDarkening.value).toBe(1);
    expect((customMesh.material as THREE.ShaderMaterial).uniforms.uHairAnisoHighlight.value).toBe(1);
    expect(tintAttr.count).toBeGreaterThan(0);

    baseActor.dispose();
    prevActor.dispose();
    aliasActor.dispose();
    customActor.dispose();
  });

  it('syncs Dusk Arena, Daylight, Painterly Anime, and Neutral Clay cleanly on hair without overwriting 11B uniforms', () => {
    const duchessNoir = createMidnightDuchessProject({ look: 'noir_ps1' });
    const duchessPainterly = createMidnightDuchessProject({ look: 'painterly_anime' });
    const rig = createCanonicalRig();
    const bundle = createStylizedMaterialBundle(duchessNoir.material, RECOMMENDED_MATERIAL_ENHANCEMENTS);

    const actor = assembleProceduralCharacter(
      rig,
      duchessNoir,
      bundle,
      false,
      PREVIEW_11C_OPTIONS.face,
      PREVIEW_11C_OPTIONS.body,
      PREVIEW_11C_OPTIONS.hair,
    );
    const hairMat = findHairMesh(rig.rootGroup)!.material as THREE.ShaderMaterial;

    // Dusk Arena
    bundle.update(duchessNoir.material, 'dusk_arena');
    actor.update(1 / 60);
    expect(hairMat.uniforms.uClayMode.value).toBe(0);
    expect(hairMat.uniforms.uPainterlyMode.value).toBe(0);
    expect(hairMat.uniforms.uLightDir.value.distanceTo(bundle.primary.uniforms.uLightDir.value)).toBeLessThan(1e-5);
    expect(hairMat.uniforms.uHairRootDarkening.value).toBe(1);
    expect(hairMat.uniforms.uHairAnisoHighlight.value).toBe(1);

    // Daylight (sunlit_field)
    bundle.update(duchessNoir.material, 'sunlit_field');
    actor.update(1 / 60);
    expect(hairMat.uniforms.uClayMode.value).toBe(0);
    expect(hairMat.uniforms.uKeyIntensity.value).toBeCloseTo(bundle.primary.uniforms.uKeyIntensity.value);
    expect(hairMat.uniforms.uKeyColor.value.equals(bundle.primary.uniforms.uKeyColor.value)).toBe(true);
    expect(hairMat.uniforms.uHairRootDarkening.value).toBe(1);
    expect(hairMat.uniforms.uHairAnisoHighlight.value).toBe(1);

    // Painterly Anime
    bundle.update(duchessPainterly.material, 'dusk_arena');
    actor.update(1 / 60);
    expect(hairMat.uniforms.uClayMode.value).toBe(0);
    expect(hairMat.uniforms.uPainterlyMode.value).toBe(1);
    expect(hairMat.uniforms.uHairRootDarkening.value).toBe(1);
    expect(hairMat.uniforms.uHairAnisoHighlight.value).toBe(1);

    // Neutral Clay reset must match baseline identically
    bundle.update(duchessNoir.material, 'neutral_clay');
    actor.update(1 / 60);
    expect(hairMat.uniforms.uClayMode.value).toBe(1);
    expect(hairMat.uniforms.uToonBands.value).toBe(5);
    expect(hairMat.fragmentShader).toContain('finalColor = vec3(0.42, 0.44, 0.48) * (keyLight + hemiLight);');
    expect(hairMat.uniforms.uHairRootDarkening.value).toBe(1);
    expect(hairMat.uniforms.uHairAnisoHighlight.value).toBe(1);

    actor.dispose();
    bundle.dispose();
    rig.helper.dispose();
    rig.skeleton.dispose();
  });

  it('preserves other hair recipes, legacy fixture, schema round-trip, motion lag, and measures drawn deltas at Low and High detail', () => {
    const duchessLow = createMidnightDuchessProject();
    duchessLow.proceduralBody.detail = 'isometric';
    const duchessHigh = createMidnightDuchessProject();
    duchessHigh.proceduralBody.detail = 'closeup';

    const regularPreset = createRegularHumanPreset();
    const regular = CharacterProjectV1Schema.parse({
      ...regularPreset,
      id: 'regular_human_11c',
      name: 'Regular Human',
      buildMode: 'procedural',
    });
    const elegant = CharacterProjectV1Schema.parse({
      ...createElegantHumanPreset(),
      id: 'elegant_human_11c',
      name: 'Elegant Human',
      buildMode: 'procedural',
    });
    const crimson = CharacterProjectV1Schema.parse({
      ...createCrimsonAcademyPreset(),
      id: 'crimson_academy_11c',
      name: 'Crimson Academy',
      buildMode: 'procedural',
    });
    const doll = createDollProject();
    const brokenShadow = CharacterProjectV1Schema.parse({
      ...regularPreset,
      id: 'broken_shadow_11c',
      name: 'Broken Shadow',
      buildMode: 'procedural',
      proceduralBody: {
        ...regularPreset.proceduralBody,
        topology: 'segmented',
        face: 'grin',
        guideRecipe: createBrokenShadowRecipe(),
      },
      motion: { ...regular.motion, activeState: 'twitch' },
    });
    const legacyFixture = readCharacterDocument(regularHumanFixture).project;

    const metrics: Record<string, unknown> = {};

    for (const [label, proj] of [
      ['duchess_low', duchessLow],
      ['duchess_high', duchessHigh],
      ['regular_human', regular],
      ['elegant_human', elegant],
      ['crimson_academy', crimson],
      ['doll', doll],
      ['broken_shadow', brokenShadow],
      ['legacy_fixture', legacyFixture],
    ] as const) {
      const doc = makeCharacterDocument(proj);
      const restored = readCharacterDocument(JSON.parse(JSON.stringify(doc)));
      expect(JSON.parse(JSON.stringify(restored.project))).toEqual(JSON.parse(JSON.stringify(proj)));

      const baseActor = createProceduralActor(doc, 'dusk_arena');
      const prevActor = createProceduralActor(doc, 'dusk_arena', PREVIEW_11C_OPTIONS);

      const baseStats = collectDrawnStats(baseActor.object);
      const prevStats = collectDrawnStats(prevActor.object);
      metrics[label] = {
        base: baseStats,
        preview: prevStats,
        delta: {
          visibleMeshes: prevStats.visibleMeshes - baseStats.visibleMeshes,
          hairTris: prevStats.hairTris - baseStats.hairTris,
          hairVerts: prevStats.hairVerts - baseStats.hairVerts,
          drawnNonOutlineTris: prevStats.drawnNonOutlineTris - baseStats.drawnNonOutlineTris,
          drawnTotalTris: prevStats.drawnTotalTris - baseStats.drawnTotalTris,
        },
      };

      const baseHairMesh = findHairMesh(baseActor.object);
      const prevHairMesh = findHairMesh(prevActor.object);

      if (label === 'duchess_low' || label === 'duchess_high') {
        expect(prevStats.hairTris).toBeLessThan(baseStats.hairTris * 0.5);
        expect(prevStats.hairMeshes).toBe(1);
        expect(baseStats.hairMeshes).toBe(1);
      } else if (baseHairMesh && prevHairMesh) {
        // Non-Duchess recipes keep exact hair geometry and legacy shading flags
        expect(prevStats.hairTris).toBe(baseStats.hairTris);
        expect(prevStats.hairVerts).toBe(baseStats.hairVerts);
        const prevMat = prevHairMesh.material as THREE.ShaderMaterial;
        expect(prevMat.uniforms.uHairRootDarkening.value).toBe(0);
        expect(prevMat.uniforms.uHairAnisoHighlight.value).toBe(0);
      }

      // Exercise head-turn hair lag and walk updates with finite vertices & normals
      for (const state of ['idle', 'walk', 'run'] as const) {
        prevActor.update(1 / 60, state);
        evaluateProceduralMotion(prevActor.rig, { ...proj.motion, activeState: state }, 0.35);
      }
      prevActor.rig.bones.head.rotation.y = 0.55;
      prevActor.rig.rootGroup.updateMatrixWorld(true);
      prevActor.update(1 / 60, 'walk');
      prevActor.rig.bones.head.rotation.y = -0.55;
      prevActor.rig.rootGroup.updateMatrixWorld(true);
      prevActor.update(1 / 60, 'walk');

      if (prevHairMesh) {
        const pos = prevHairMesh.geometry.getAttribute('position');
        const norm = prevHairMesh.geometry.getAttribute('normal');
        for (let i = 0; i < pos.count; i++) {
          expect(Number.isFinite(pos.getX(i))).toBe(true);
          expect(Number.isFinite(pos.getY(i))).toBe(true);
          expect(Number.isFinite(pos.getZ(i))).toBe(true);
          expect(Number.isFinite(norm.getX(i))).toBe(true);
        }
      }

      baseActor.dispose();
      prevActor.dispose();
    }

    console.info('ROUND11C_DRAWN_METRICS', JSON.stringify(metrics));
  });
});
