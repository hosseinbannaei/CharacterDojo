import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import regularHumanFixture from '../../../docs/fixtures/regular-human-v1.character.json';
import {
  createBrokenShadowRecipe,
  createElegantHumanPreset,
  createRegularHumanPreset,
} from '../body/starters';
import { evaluateProceduralMotion } from '../motion/proceduralMotion';
import { createCanonicalRig } from '../rig/canonicalRig';
import { CharacterProjectV1Schema } from '../schema/characterSchema';
import {
  DEFAULT_MATERIAL_ENHANCEMENTS,
  RECOMMENDED_MATERIAL_ENHANCEMENTS,
  SURFACE_CLASS_ID,
} from '../shaders/materialSurface';
import { createStylizedMaterialBundle } from '../shaders/noirToonMaterial';
import { assembleProceduralCharacter } from './assemble';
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

function collectDrawnStats(root: THREE.Object3D): {
  totalMeshes: number;
  visibleMeshes: number;
  nonOutlineMeshes: number;
  outlineMeshes: number;
  drawnTotalTris: number;
  drawnNonOutlineTris: number;
  drawnOutlineTris: number;
} {
  let totalMeshes = 0;
  let visibleMeshes = 0;
  let nonOutlineMeshes = 0;
  let outlineMeshes = 0;
  let drawnTotalTris = 0;
  let drawnNonOutlineTris = 0;
  let drawnOutlineTris = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    totalMeshes += 1;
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
  });

  return {
    totalMeshes,
    visibleMeshes,
    nonOutlineMeshes,
    outlineMeshes,
    drawnTotalTris,
    drawnNonOutlineTris,
    drawnOutlineTris,
  };
}

const PREVIEW_10C_OPTIONS: ProceduralActorOptions = {
  face: { animate: true },
  body: { continuousKnees: 'both', continuousElbows: 'both' },
  materialEnhancements: RECOMMENDED_MATERIAL_ENHANCEMENTS,
};

describe('Round 10C integration (elbows, sleeves, and material/outline wiring)', () => {
  it('tags skin vs dark_cloth, binds outlineSkin on Duchess, and resets cleanly to default + bundle.outline on Doll', () => {
    const duchess = createMidnightDuchessProject();
    const doll = createDollProject();
    const rig = createCanonicalRig();
    const bundle = createStylizedMaterialBundle(duchess.material, RECOMMENDED_MATERIAL_ENHANCEMENTS);

    const duchessActor = assembleProceduralCharacter(
      rig,
      duchess,
      bundle,
      false,
      PREVIEW_10C_OPTIONS.face,
      PREVIEW_10C_OPTIONS.body,
    );

    expect(bundle.primary.uniforms.uSurfaceClass.value).toBe(SURFACE_CLASS_ID.skin);
    expect(bundle.secondary.uniforms.uSurfaceClass.value).toBe(SURFACE_CLASS_ID.dark_cloth);
    expect(bundle.primary.uniforms.uWarmSkinShadow.value).toBe(1);
    expect(bundle.secondary.uniforms.uDarkClothReadability.value).toBe(1);
    expect(bundle.outlineSkin.uniforms.uSelectiveOutlines.value).toBe(1);

    const headMesh = rig.skinnedRoot.children.find((c) => c.userData.regionId === 'head') as THREE.Mesh;
    const headOutline = headMesh.children.find((c) => c.userData.isOutline) as THREE.Mesh;
    expect(headOutline.material).toBe(bundle.outlineSkin);

    const skirtMesh = rig.skinnedRoot.children.find((c) => c.userData.wardrobeKind === 'structured_skirt') as THREE.SkinnedMesh;
    const skirtMat = skirtMesh.material as THREE.ShaderMaterial;
    const skirtOutline = skirtMesh.children.find((c) => c.userData.isOutline) as THREE.Mesh;
    expect(skirtMat.uniforms.uSurfaceClass.value).toBe(SURFACE_CLASS_ID.dark_cloth);
    expect(skirtMat.uniforms.uDarkClothReadability.value).toBe(1);
    expect(skirtOutline.material).toBe(bundle.outline);

    const chokerMesh = rig.skinnedRoot.children.find((c) => c.userData.layerId === 'duchess_choker_band') as THREE.SkinnedMesh;
    expect((chokerMesh.material as THREE.ShaderMaterial).uniforms.uSurfaceClass.value).toBe(SURFACE_CLASS_ID.dark_cloth);

    // Reusing the same bundle on Doll must reset primary/secondary surface class and keep bundle.outline
    duchessActor.dispose();
    bundle.update(doll.material, 'dusk_arena');
    const dollActor = assembleProceduralCharacter(
      rig,
      doll,
      bundle,
      false,
      PREVIEW_10C_OPTIONS.face,
      PREVIEW_10C_OPTIONS.body,
    );

    expect(bundle.primary.uniforms.uSurfaceClass.value).toBe(SURFACE_CLASS_ID.default);
    expect(bundle.secondary.uniforms.uSurfaceClass.value).toBe(SURFACE_CLASS_ID.default);
    const dollHead = rig.skinnedRoot.children.find((c) => c.userData.regionId === 'head') as THREE.Mesh;
    const dollHeadOutline = dollHead.children.find((c) => c.userData.isOutline) as THREE.Mesh;
    expect(dollHeadOutline.material).toBe(bundle.outline);

    dollActor.dispose();
    bundle.dispose();
    rig.helper.dispose();
    rig.skeleton.dispose();
  });

  it('preserves Clay reset parity between baseline and 10C preview across primary, secondary, and custom shaders', () => {
    const duchess = createMidnightDuchessProject();
    const rigBase = createCanonicalRig();
    const rigPrev = createCanonicalRig();
    const bundleBase = createStylizedMaterialBundle(duchess.material, DEFAULT_MATERIAL_ENHANCEMENTS);
    const bundlePrev = createStylizedMaterialBundle(duchess.material, RECOMMENDED_MATERIAL_ENHANCEMENTS);
    bundleBase.update(duchess.material, 'neutral_clay');
    bundlePrev.update(duchess.material, 'neutral_clay');

    const actorBase = assembleProceduralCharacter(rigBase, duchess, bundleBase, false);
    const actorPrev = assembleProceduralCharacter(
      rigPrev,
      duchess,
      bundlePrev,
      false,
      PREVIEW_10C_OPTIONS.face,
      PREVIEW_10C_OPTIONS.body,
    );

    expect(bundlePrev.primary.uniforms.uClayMode.value).toBe(1);
    expect(bundleBase.primary.uniforms.uClayMode.value).toBe(1);
    expect(bundlePrev.outline.uniforms.uOutlineWidth.value).toBe(0);
    expect(bundlePrev.outlineSkin.uniforms.uOutlineWidth.value).toBe(0);

    const wardrobePrev = rigPrev.skinnedRoot.children.find((c) => c.userData.wardrobeKind === 'structured_skirt') as THREE.Mesh;
    const wardrobeBase = rigBase.skinnedRoot.children.find((c) => c.userData.wardrobeKind === 'structured_skirt') as THREE.Mesh;
    expect((wardrobePrev.material as THREE.ShaderMaterial).uniforms.uClayMode.value).toBe(
      (wardrobeBase.material as THREE.ShaderMaterial).uniforms.uClayMode.value,
    );
    expect((wardrobePrev.material as THREE.ShaderMaterial).uniforms.uToonBands.value).toBe(
      (wardrobeBase.material as THREE.ShaderMaterial).uniforms.uToonBands.value,
    );

    actorBase.dispose();
    actorPrev.dispose();
    bundleBase.dispose();
    bundlePrev.dispose();
    rigBase.helper.dispose();
    rigBase.skeleton.dispose();
    rigPrev.helper.dispose();
    rigPrev.skeleton.dispose();
  });

  it('verifies all presets, legacy fixture, motions, document round-trip, and drawn mesh/triangle deltas', () => {
    const duchess34 = createMidnightDuchessProject();
    const duchessLong = createMidnightDuchessProject();
    duchessLong.proceduralBody.wardrobe = duchessLong.proceduralBody.wardrobe?.map((l) =>
      l.kind === 'fitted_top' ? { ...l, fit: { ...l.fit, sleeveLength: 0.72 } } : l,
    );

    const regularPreset = createRegularHumanPreset();
    const regular = CharacterProjectV1Schema.parse({
      ...regularPreset,
      id: 'regular_human_10c',
      name: 'Regular Human',
      buildMode: 'procedural',
    });
    const elegant = CharacterProjectV1Schema.parse({
      ...createElegantHumanPreset(),
      id: 'elegant_human_10c',
      name: 'Elegant Human',
      buildMode: 'procedural',
    });
    const doll = createDollProject();
    const shattered = CharacterProjectV1Schema.parse({
      ...regularPreset,
      id: 'broken_shadow_10c',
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
    const legacy = readCharacterDocument(regularHumanFixture).project;

    const deltas: Record<string, unknown> = {};

    for (const [label, proj] of [
      ['duchess_34', duchess34],
      ['duchess_long_072', duchessLong],
      ['regular_human', regular],
      ['elegant_human', elegant],
      ['doll', doll],
      ['broken_shadow', shattered],
      ['legacy_fixture', legacy],
    ] as const) {
      const doc = makeCharacterDocument(proj);
      const roundTripped = readCharacterDocument(JSON.parse(JSON.stringify(doc)));
      expect(JSON.parse(JSON.stringify(roundTripped.project))).toEqual(
        JSON.parse(JSON.stringify(proj)),
      );

      for (const lighting of ['dusk_arena', 'sunlit_field'] as const) {
        const baseActor = createProceduralActor(doc, lighting);
        const prevActor = createProceduralActor(doc, lighting, PREVIEW_10C_OPTIONS);

        for (const state of ['idle', 'walk', 'run', 'melee'] as const) {
          baseActor.update(1 / 60, state);
          prevActor.update(1 / 60, state);
          evaluateProceduralMotion(prevActor.rig, { ...proj.motion, activeState: state }, 0.45);
          prevActor.rig.rootGroup.updateMatrixWorld(true);
          for (const bone of Object.values(prevActor.rig.bones)) {
            expect(Number.isFinite(bone.position.x)).toBe(true);
            expect(Number.isFinite(bone.quaternion.w)).toBe(true);
          }
        }

        if (lighting === 'dusk_arena') {
          const baseStats = collectDrawnStats(baseActor.object);
          const prevStats = collectDrawnStats(prevActor.object);
          deltas[label] = {
            base: baseStats,
            preview: prevStats,
            delta: {
              visibleMeshes: prevStats.visibleMeshes - baseStats.visibleMeshes,
              nonOutlineMeshes: prevStats.nonOutlineMeshes - baseStats.nonOutlineMeshes,
              drawnNonOutlineTris: prevStats.drawnNonOutlineTris - baseStats.drawnNonOutlineTris,
              drawnTotalTris: prevStats.drawnTotalTris - baseStats.drawnTotalTris,
            },
          };

          if (label === 'doll' || label === 'broken_shadow') {
            expect(prevStats.visibleMeshes).toBe(baseStats.visibleMeshes);
            expect(prevStats.drawnTotalTris).toBe(baseStats.drawnTotalTris);
          }
          if (label === 'duchess_long_072') {
            // Both knees (-2) + both elbows (-2) + both long sleeves (-2) = -6 base meshes (-12 w/ outlines)
            expect(prevStats.nonOutlineMeshes - baseStats.nonOutlineMeshes).toBe(-6);
            expect(prevStats.visibleMeshes - baseStats.visibleMeshes).toBe(-12);
          }
        }

        baseActor.dispose();
        prevActor.dispose();
      }
    }

    console.info('ROUND10C_DRAWN_METRICS', JSON.stringify(deltas));
  });
});
