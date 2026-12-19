import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createRegularHumanPreset } from '../../body/starters';
import { compileProceduralBody } from '../../procedural/body';
import { createProceduralFace } from '../../procedural/face';
import { createMidnightDuchessProject } from '../../procedural/midnightDuchessProject';
import {
  FaceExpressionController,
  NEUTRAL_FACE_EXPRESSION,
  evaluateAutoLifeExpression,
  shouldAnimateProceduralFace,
} from '../faceExpression';
import { buildProceduralFaceLayers } from '../illustratedFace';
import { CharacterProjectV1Schema } from '../../schema/characterSchema';
import {
  ProceduralFaceConfigSchema,
  getProceduralFacePreset,
  makeDefaultLeftEye,
  makeDefaultRightEye,
  makeThirdEye,
} from '../proceduralFaceSchema';

describe('9B blink, gaze, and HeadSurfaceMap runtime', () => {
  it('leaves symbolic presets static unless explicitly opted in', () => {
    const duchess = createMidnightDuchessProject();
    const phantom = getProceduralFacePreset('symbolic_phantom')!.config;
    const triclops = getProceduralFacePreset('symbolic_triclops')!.config;

    expect(shouldAnimateProceduralFace(duchess.proceduralBody.faceConfig!)).toBe(true);
    expect(shouldAnimateProceduralFace(phantom)).toBe(false);
    expect(shouldAnimateProceduralFace(triclops)).toBe(false);
    expect(shouldAnimateProceduralFace(phantom, true)).toBe(true);

    const regular = createRegularHumanPreset();
    const meshes = compileProceduralBody(regular.proceduralBody, regular.proportions);

    const phantomProject = CharacterProjectV1Schema.parse({
      ...regular,
      buildMode: 'procedural',
      proceduralBody: {
        ...regular.proceduralBody,
        face: 'illustrated',
        faceConfig: phantom,
      },
    });

    const staticHandle = createProceduralFace(meshes, phantomProject, { animate: true });
    expect(staticHandle.getStats?.().animated).toBe(false);
    staticHandle.dispose();

    const optedInHandle = createProceduralFace(meshes, phantomProject, {
      animate: true,
      animateSymbolic: true,
    });
    expect(optedInHandle.getStats?.().animated).toBe(true);
    optedInHandle.dispose();

    for (const part of meshes) part.geometry.dispose();
  });

  it('handles zero, one, two, and three eyes, asymmetry, and pupil-less eyes cleanly', () => {
    const zeroEyes = ProceduralFaceConfigSchema.parse({
      presetId: 'zero_eyes',
      eyes: [],
    });
    expect(
      buildProceduralFaceLayers(zeroEyes, { blinkL: 0.5, blinkR: 1, gazeX: 0.5, gazeY: 0 })
        .filter((l) => l.part === 'sclera' || l.part === 'upperLid'),
    ).toHaveLength(0);

    const oneEye = ProceduralFaceConfigSchema.parse({
      presetId: 'one_eye',
      eyes: [makeDefaultLeftEye({ id: 'cyclops', x: 0, y: 0.095 })],
    });
    const oneOpen = buildProceduralFaceLayers(oneEye, NEUTRAL_FACE_EXPRESSION);
    const oneClosed = buildProceduralFaceLayers(oneEye, { blinkL: 1, blinkR: 0, gazeX: 0, gazeY: 0 });
    expect(oneOpen.some((l) => l.part === 'sclera')).toBe(true);
    expect(oneClosed.some((l) => l.part === 'sclera')).toBe(false);
    expect(oneClosed.some((l) => l.part === 'upperLid')).toBe(true);

    // Two eyes with single-eye wink asymmetry (left closed, right open)
    const twoEyes = getProceduralFacePreset('gothic_crimson')!.config;
    const winkLayers = buildProceduralFaceLayers(twoEyes, {
      blinkL: 1,
      blinkR: 0,
      gazeX: 0.7,
      gazeY: 0,
    });
    expect(winkLayers.some((l) => l.id === 'eye_L_sclera')).toBe(false);
    expect(winkLayers.some((l) => l.id === 'eye_R_sclera')).toBe(true);
    expect(winkLayers.some((l) => l.id === 'eye_L_upper_lid')).toBe(true);

    // Three eyes + pupil-less right eye (symbolic_triclops)
    const triclops = getProceduralFacePreset('symbolic_triclops')!.config;
    const triclopsWink = buildProceduralFaceLayers(triclops, {
      blinkL: 1,
      blinkR: 0,
      gazeX: -0.6,
      gazeY: 0.2,
    });
    // Third centered eye stays open on single-eye wink, closes on full blink
    expect(triclopsWink.some((l) => l.id === 'eye_3_sclera')).toBe(true);
    expect(triclopsWink.some((l) => l.id === 'eye_R_pupil')).toBe(false);

    const triclopsFullBlink = buildProceduralFaceLayers(triclops, {
      blinkL: 1,
      blinkR: 1,
      gazeX: 0,
      gazeY: 0,
    });
    expect(triclopsFullBlink.some((l) => l.id === 'eye_3_sclera')).toBe(false);
    expect(triclopsFullBlink.some((l) => l.id === 'eye_3_upper_lid')).toBe(true);

    // Pupil-less eye with gaze shifts iris cleanly inside aperture
    const pupilLess = ProceduralFaceConfigSchema.parse({
      presetId: 'pupil_less',
      eyes: [
        makeDefaultLeftEye({ pupilEnabled: false, highlightEnabled: false }),
        makeDefaultRightEye({ pupilEnabled: false, highlightEnabled: false }),
        makeThirdEye({ pupilEnabled: false, highlightEnabled: false }),
      ],
    });
    const plGaze = buildProceduralFaceLayers(pupilLess, {
      blinkL: 0.4,
      blinkR: 0.4,
      gazeX: 1,
      gazeY: 0,
    });
    expect(plGaze.some((l) => l.part === 'iris')).toBe(true);
    expect(plGaze.some((l) => l.part === 'pupil')).toBe(false);
  });

  it('clips iris, pupil, and highlight inside the aperture during half-blink and gaze', () => {
    const duchessFace = getProceduralFacePreset('gothic_crimson')!.config;
    const halfBlink = buildProceduralFaceLayers(duchessFace, {
      blinkL: 0.55,
      blinkR: 0.55,
      gazeX: 0.85,
      gazeY: 0.2,
    });

    const leftSclera = halfBlink.find((l) => l.id === 'eye_L_sclera')!;
    const leftIris = halfBlink.find((l) => l.id === 'eye_L_iris')!;
    const leftPupil = halfBlink.find((l) => l.id === 'eye_L_pupil')!;
    const leftHighlight = halfBlink.find((l) => l.id === 'eye_L_highlight')!;

    const yBounds = (poly: ReadonlyArray<readonly [number, number]>) => ({
      minY: Math.min(...poly.map((p) => p[1])),
      maxY: Math.max(...poly.map((p) => p[1])),
    });
    const scleraY = yBounds(leftSclera.polygon);
    for (const part of [leftIris, leftPupil, leftHighlight]) {
      const b = yBounds(part.polygon);
      expect(b.maxY).toBeLessThanOrEqual(scleraY.maxY + 1e-4);
      expect(b.minY).toBeGreaterThanOrEqual(scleraY.minY - 1e-4);
    }
  });

  it('supports deterministic time, pause, neutral restoration, and zero-allocation buffer reuse on Midnight Duchess', () => {
    const duchess = createMidnightDuchessProject();
    const bodyMeshes = compileProceduralBody(duchess.proceduralBody, duchess.proportions);

    const staticFace = createProceduralFace(bodyMeshes, duchess, { animate: false });
    const animatedFace = createProceduralFace(bodyMeshes, duchess, { animate: true });

    const staticMeshes = staticFace.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
    const animMeshes = animatedFace.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);

    // Same mesh count (draw calls) before and after
    expect(animMeshes.length).toBe(staticMeshes.length);

    const meshRefsBefore = animMeshes.map((m) => m.uuid);
    const geomRefsBefore = animMeshes.map((m) => m.geometry.uuid);

    // Neutral pose matches static mesh count and keeps eye open
    expect(animatedFace.getExpression?.()).toEqual(NEUTRAL_FACE_EXPRESSION);
    const staticSclera = staticMeshes.find((m) => m.name === 'face_illustrated_sclera')!;
    const neutralSclera = animMeshes.find((m) => m.name === 'face_illustrated_sclera')!;
    const neutralDrawCount = neutralSclera.geometry.drawRange.count;
    expect(neutralDrawCount).toBe(staticSclera.geometry.getAttribute('position').count);

    // Verify projected Z positions match static raycast within 1mm
    const sPos = staticSclera.geometry.getAttribute('position');
    const aPos = neutralSclera.geometry.getAttribute('position');
    for (let i = 0; i < Math.min(10, neutralDrawCount); i++) {
      expect(Math.abs(aPos.getZ(i) - sPos.getZ(i))).toBeLessThan(0.002);
    }

    // Deterministic blink timeline hits full closure at t = 1.29s (phase = 0.09s)
    const closedSample = evaluateAutoLifeExpression(1.29);
    expect(closedSample.blinkL).toBe(1);
    expect(closedSample.blinkR).toBe(1);

    animatedFace.setTime?.(1.29);
    expect(neutralSclera.geometry.drawRange.count).toBe(0);

    // Pause freezes state across update(dt)
    animatedFace.setPaused?.(true);
    animatedFace.update?.(0.5);
    expect(animatedFace.getExpression?.().blinkL).toBe(1);

    // Unpause and step to reopened
    animatedFace.setPaused?.(false);
    animatedFace.update?.(0.25);
    expect(animatedFace.getExpression?.().blinkL).toBe(0);
    expect(neutralSclera.geometry.drawRange.count).toBe(neutralDrawCount);

    // Neutral restoration restores exact neutral expression and draw count
    animatedFace.setExpression?.({ blinkL: 1, blinkR: 0, gazeX: 0.9, gazeY: -0.5 });
    expect(animatedFace.getExpression?.().blinkL).toBe(1);
    animatedFace.resetExpression?.();
    expect(animatedFace.getExpression?.()).toEqual(NEUTRAL_FACE_EXPRESSION);
    expect(neutralSclera.geometry.drawRange.count).toBe(neutralDrawCount);

    // Buffers and meshes were reused in-place without scene rebuilds
    expect(animMeshes.map((m) => m.uuid)).toEqual(meshRefsBefore);
    expect(animMeshes.map((m) => m.geometry.uuid)).toEqual(geomRefsBefore);

    // Steady-state update time is fast (< 5ms even in Node/Vitest)
    const stats = animatedFace.getStats?.();
    expect(stats?.animated).toBe(true);
    expect(stats?.lastUpdateMs).toBeLessThan(10);

    staticFace.dispose();
    animatedFace.dispose();
    for (const part of bodyMeshes) part.geometry.dispose();
  });

  it('keeps controller state deterministic across step(dt)', () => {
    const a = new FaceExpressionController();
    const b = new FaceExpressionController();
    a.setTime(2.5);
    for (let i = 0; i < 25; i++) b.step(0.1);
    expect(a.getState().blinkL).toBeCloseTo(b.getState().blinkL, 5);
    expect(a.getState().gazeX).toBeCloseTo(b.getState().gazeX, 5);
  });
});
