import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import regularHumanFixture from '../../../docs/fixtures/regular-human-v1.character.json';
import {
  createBrokenShadowRecipe,
  createElegantHumanPreset,
  createRegularHumanPreset,
} from '../body/starters';
import { NEUTRAL_FACE_EXPRESSION } from '../face/faceExpression';
import { buildProceduralFaceLayers } from '../face/illustratedFace';
import { getProceduralFacePreset } from '../face/proceduralFaceSchema';
import { CharacterProjectV1Schema } from '../schema/characterSchema';
import { createDollProject } from './dollProject';
import { makeCharacterDocument, readCharacterDocument } from './document';
import { createMidnightDuchessProject } from './midnightDuchessProject';
import { createProceduralActor, type ProceduralActorOptions } from './runtime';

function polygonArea(polygon: ReadonlyArray<readonly [number, number]>): number {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) {
    const [x1, y1] = polygon[i];
    const [x2, y2] = polygon[(i + 1) % polygon.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) * 0.5;
}

function collectRenderStats(root: THREE.Object3D): {
  totalMeshes: number;
  visibleMeshes: number;
  totalTriangles: number;
  nonOutlineTriangles: number;
  faceMeshes: number;
  faceTriangles: number;
} {
  let totalMeshes = 0;
  let visibleMeshes = 0;
  let totalTriangles = 0;
  let nonOutlineTriangles = 0;
  let faceMeshes = 0;
  let faceTriangles = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    totalMeshes += 1;
    if (!mesh.visible) return;
    visibleMeshes += 1;
    const idx = mesh.geometry.index;
    const pos = mesh.geometry.getAttribute('position');
    const tris = idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
    totalTriangles += tris;
    if (!mesh.userData.isOutline) {
      nonOutlineTriangles += tris;
    }
    if (mesh.parent?.name === 'procedural_face_group' || obj.name.startsWith('face_')) {
      faceMeshes += 1;
      faceTriangles += tris;
    }
  });

  return {
    totalMeshes,
    visibleMeshes,
    totalTriangles,
    nonOutlineTriangles,
    faceMeshes,
    faceTriangles,
  };
}

function measureUpdateMs(
  fn: () => void,
  warmupFrames = 5,
  sampleFrames = 40,
): { medianMs: number; avgMs: number; p95Ms: number } {
  for (let i = 0; i < warmupFrames; i++) fn();
  const times: number[] = [];
  for (let i = 0; i < sampleFrames; i++) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  const sorted = [...times].sort((a, b) => a - b);
  const sum = times.reduce((a, b) => a + b, 0);
  return {
    medianMs: sorted[Math.floor(sorted.length * 0.5)],
    avgMs: sum / times.length,
    p95Ms: sorted[Math.floor(sorted.length * 0.95)],
  };
}

describe('Round 9C integration & regressions', () => {
  it('tapers Midnight Duchess gothic lashes as blink -> 1 while keeping open eyes and Regular Human unchanged', () => {
    const duchessFace = getProceduralFacePreset('gothic_crimson')!.config;
    const regularFace = getProceduralFacePreset('illustrated_classic')!.config;

    const duchessOpen = buildProceduralFaceLayers(duchessFace, NEUTRAL_FACE_EXPRESSION);
    const duchessHalf = buildProceduralFaceLayers(duchessFace, { blinkL: 0.55, blinkR: 0.55, gazeX: 0, gazeY: 0 });
    const duchessClosed = buildProceduralFaceLayers(duchessFace, { blinkL: 1, blinkR: 1, gazeX: 0, gazeY: 0 });
    const duchessWink = buildProceduralFaceLayers(duchessFace, { blinkL: 1, blinkR: 0, gazeX: 0.35, gazeY: 0 });

    const openUpperArea = polygonArea(duchessOpen.find((l) => l.id === 'eye_L_upper_lid')!.polygon);
    const closedUpperArea = polygonArea(duchessClosed.find((l) => l.id === 'eye_L_upper_lid')!.polygon);
    const openLowerArea = polygonArea(duchessOpen.find((l) => l.id === 'eye_L_lower_lid')!.polygon);
    const closedLowerArea = polygonArea(duchessClosed.find((l) => l.id === 'eye_L_lower_lid')!.polygon);

    // Tapered closed upper lash & tucked lower lid are markedly slimmer than open stacked lids
    expect(closedUpperArea).toBeLessThan(openUpperArea * 0.55);
    expect(closedLowerArea).toBeLessThan(openLowerArea * 0.25);
    // Half-blink retains visible iris & sclera aperture
    expect(duchessHalf.some((l) => l.id === 'eye_L_iris')).toBe(true);
    expect(duchessHalf.some((l) => l.id === 'eye_L_sclera')).toBe(true);
    // Wink leaves right eye open and unchanged relative to neutral open
    expect(duchessWink.find((l) => l.id === 'eye_R_upper_lid')!.polygon).toEqual(
      duchessOpen.find((l) => l.id === 'eye_R_upper_lid')!.polygon,
    );
    expect(duchessWink.some((l) => l.id === 'eye_L_sclera')).toBe(false);

    // Regular Human open & closed remain clean and symmetric
    const regOpen = buildProceduralFaceLayers(regularFace, NEUTRAL_FACE_EXPRESSION);
    const regClosed = buildProceduralFaceLayers(regularFace, { blinkL: 1, blinkR: 1, gazeX: 0, gazeY: 0 });
    expect(regOpen.some((l) => l.id === 'eye_L_iris')).toBe(true);
    expect(regClosed.some((l) => l.id === 'eye_L_sclera')).toBe(false);
  });

  it('connects both continuous knees and blink/gaze behind opt-in preview while keeping defaults and pause clean', () => {
    const duchess = createMidnightDuchessProject();
    const doc = makeCharacterDocument(duchess);
    const roundTripped = readCharacterDocument(doc);
    expect(roundTripped.project).toEqual(duchess);

    // Default (opt-in OFF): continuousKnees off, face static
    const baseline = createProceduralActor(doc, 'dusk_arena');
    expect(baseline.face.getStats?.().animated).toBe(false);
    const baseLegMeshes = baseline.rig.skinnedRoot.children.filter(
      (c) =>
        (c.userData.regionId === 'upperLeg.L' ||
          c.userData.regionId === 'lowerLeg.L' ||
          c.userData.regionId === 'upperLeg.R' ||
          c.userData.regionId === 'lowerLeg.R') &&
        c.userData.layerId === 'base',
    );
    // Baseline keeps separate upperLeg + lowerLeg per side (4 base leg meshes)
    expect(baseLegMeshes).toHaveLength(4);

    // Opt-in 9C preview: both knees continuous + blink/gaze animated
    const previewOpts: ProceduralActorOptions = {
      body: { continuousKnees: 'both' },
      face: { animate: true },
    };
    const integrated = createProceduralActor(doc, 'dusk_arena', previewOpts);
    expect(integrated.face.getStats?.().animated).toBe(true);
    const weldedLegs = integrated.rig.skinnedRoot.children.filter(
      (c) =>
        (c.userData.regionId === 'upperLeg.L' ||
          c.userData.regionId === 'lowerLeg.L' ||
          c.userData.regionId === 'upperLeg.R' ||
          c.userData.regionId === 'lowerLeg.R') &&
        c.userData.layerId === 'base',
    );
    // Both sides welded into upperLeg.L and upperLeg.R (2 base leg meshes) with symmetric vertex counts
    expect(weldedLegs).toHaveLength(2);
    const leftLeg = weldedLegs.find((m) => m.userData.regionId === 'upperLeg.L') as THREE.SkinnedMesh;
    const rightLeg = weldedLegs.find((m) => m.userData.regionId === 'upperLeg.R') as THREE.SkinnedMesh;
    expect(leftLeg.geometry.getAttribute('position').count).toBe(
      rightLeg.geometry.getAttribute('position').count,
    );

    // Advance across blink peak (~1.24s) and verify animation + pause behavior
    for (let i = 0; i < 75; i++) integrated.update(1 / 60, 'walk');
    const exprMoving = { ...integrated.face.getExpression!() };
    expect(exprMoving.blinkL).toBeGreaterThan(0.1);

    // Pause freezes face expression even if update is called
    integrated.face.setPaused?.(true);
    integrated.update(0.25, 'walk');
    expect(integrated.face.getExpression?.()).toEqual(exprMoving);

    // Report measured geometry & CPU update deltas
    const baseStats = collectRenderStats(baseline.object);
    const intStats = collectRenderStats(integrated.object);

    const baseUpdate = measureUpdateMs(() => baseline.update(1 / 60, 'walk'));
    integrated.face.setPaused?.(false);
    const intUpdate = measureUpdateMs(() => integrated.update(1 / 60, 'walk'));

    const baseFaceUpdate = measureUpdateMs(() => baseline.face.update?.(1 / 60));
    const intFaceUpdate = measureUpdateMs(() => integrated.face.update?.(1 / 60));

    console.info(
      'ROUND9C_METRICS',
      JSON.stringify({
        baseline: {
          ...baseStats,
          actorUpdateMs: baseUpdate,
          faceUpdateMs: baseFaceUpdate,
        },
        integrated: {
          ...intStats,
          actorUpdateMs: intUpdate,
          faceUpdateMs: intFaceUpdate,
        },
        delta: {
          visibleMeshes: intStats.visibleMeshes - baseStats.visibleMeshes,
          totalTriangles: intStats.totalTriangles - baseStats.totalTriangles,
          nonOutlineTriangles: intStats.nonOutlineTriangles - baseStats.nonOutlineTriangles,
          actorMedianMs: Number((intUpdate.medianMs - baseUpdate.medianMs).toFixed(4)),
          faceMedianMs: Number((intFaceUpdate.medianMs - baseFaceUpdate.medianMs).toFixed(4)),
        },
      }),
    );

    baseline.dispose();
    integrated.dispose();
  });

  it('preserves legacy fixture, Regular Human, Elegant Human, Doll, and Shattered (Broken Shadow)', () => {
    const legacy = readCharacterDocument(regularHumanFixture);
    const regularPreset = createRegularHumanPreset();
    const regular = CharacterProjectV1Schema.parse({
      ...regularPreset,
      id: 'regular_human_test',
      name: 'Regular Human',
      buildMode: 'procedural',
    });
    const elegant = CharacterProjectV1Schema.parse({
      ...createElegantHumanPreset(),
      id: 'elegant_human_test',
      name: 'Elegant Human',
      buildMode: 'procedural',
    });
    const doll = createDollProject();
    const shattered = CharacterProjectV1Schema.parse({
      ...regularPreset,
      id: 'broken_shadow_test',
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

    for (const [label, proj] of [
      ['legacyFixture', legacy.project],
      ['regular', regular],
      ['elegant', elegant],
      ['doll', doll],
      ['shattered', shattered],
    ] as const) {
      const doc = makeCharacterDocument(proj);
      const baseActor = createProceduralActor(doc, 'dusk_arena');
      const optInActor = createProceduralActor(doc, 'sunlit_field', {
        body: { continuousKnees: 'both' },
        face: { animate: true },
      });

      baseActor.update(1 / 60, 'walk');
      optInActor.update(1 / 60, 'run');

      if (label === 'doll') {
        // Doll keeps floating arm modules and ball-cup legs untouched
        const dollArms = optInActor.rig.rootGroup.getObjectByName('arm.L');
        expect(dollArms).toBeTruthy();
        expect(collectRenderStats(optInActor.object).nonOutlineTriangles).toBe(
          collectRenderStats(baseActor.object).nonOutlineTriangles,
        );
      }

      if (label === 'shattered') {
        // Fractured leg intervals stay fractured even when continuousKnees is requested
        expect(collectRenderStats(optInActor.object).nonOutlineTriangles).toBe(
          collectRenderStats(baseActor.object).nonOutlineTriangles,
        );
      }

      baseActor.dispose();
      optInActor.dispose();
    }
  });
});
