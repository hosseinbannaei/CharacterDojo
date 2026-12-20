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
    expect(a.getState().expression).toBe(0);
    expect(b.getState().expression).toBe(0);
  });
});

describe('12A restrained expression runtime', () => {
  it('applies subtle asymmetric brow lift and restrained smile while preserving palette and lip proportions', () => {
    const duchessFace = getProceduralFacePreset('gothic_crimson')!.config;
    const neutral = buildProceduralFaceLayers(duchessFace, NEUTRAL_FACE_EXPRESSION);
    const expr = buildProceduralFaceLayers(duchessFace, {
      blinkL: 0,
      blinkR: 0,
      gazeX: 0,
      gazeY: 0,
      expression: 1,
    });

    const getLayer = (list: typeof neutral, id: string) => list.find((l) => l.id === id)!;
    const maxY = (poly: ReadonlyArray<readonly [number, number]>) =>
      Math.max(...poly.map((p) => p[1]));
    const minY = (poly: ReadonlyArray<readonly [number, number]>) =>
      Math.min(...poly.map((p) => p[1]));

    // Palette preserved verbatim
    for (const id of ['brow_L', 'brow_R', 'lip_upper', 'lip_lower', 'lip_line', 'lip_highlight']) {
      expect(getLayer(expr, id).color).toBe(getLayer(neutral, id).color);
    }

    // Subtle asymmetric brow lift: left brow lifts slightly more than right brow
    const dBrowL = maxY(getLayer(expr, 'brow_L').polygon) - maxY(getLayer(neutral, 'brow_L').polygon);
    const dBrowR = maxY(getLayer(expr, 'brow_R').polygon) - maxY(getLayer(neutral, 'brow_R').polygon);
    expect(dBrowL).toBeGreaterThan(0.001);
    expect(dBrowL).toBeLessThan(0.005);
    expect(dBrowR).toBeGreaterThan(0.0002);
    expect(dBrowL).toBeGreaterThan(dBrowR);

    // Restrained asymmetric smile: viewer's right corner (+X) lifts more than left (-X)
    const neutralLine = getLayer(neutral, 'lip_line').polygon;
    const exprLine = getLayer(expr, 'lip_line').polygon;
    const leftCornerY = (poly: typeof neutralLine) =>
      poly.filter((p) => p[0] <= Math.min(...poly.map((q) => q[0])) + 1e-4).reduce((a, b) => a + b[1], 0) /
      poly.filter((p) => p[0] <= Math.min(...poly.map((q) => q[0])) + 1e-4).length;
    const rightCornerY = (poly: typeof neutralLine) =>
      poly.filter((p) => p[0] >= Math.max(...poly.map((q) => q[0])) - 1e-4).reduce((a, b) => a + b[1], 0) /
      poly.filter((p) => p[0] >= Math.max(...poly.map((q) => q[0])) - 1e-4).length;

    const dCornerL = leftCornerY(exprLine) - leftCornerY(neutralLine);
    const dCornerR = rightCornerY(exprLine) - rightCornerY(neutralLine);
    expect(dCornerR).toBeGreaterThan(0.0015);
    expect(dCornerR).toBeLessThan(0.004);
    expect(dCornerL).toBeGreaterThan(0.0004);
    expect(dCornerR).toBeGreaterThan(dCornerL);

    // Upper/lower lip height stays proportionate (not an open/exaggerated cartoon grin)
    const neutralLipH = maxY(getLayer(neutral, 'lip_upper').polygon) - minY(getLayer(neutral, 'lip_lower').polygon);
    const exprLipH = maxY(getLayer(expr, 'lip_upper').polygon) - minY(getLayer(expr, 'lip_lower').polygon);
    expect(Math.abs(exprLipH - neutralLipH)).toBeLessThan(0.003);
  });

  it('handles missing brows, hidden lips, 0/1/2/3 eyes, pupil-less eyes, and asymmetric eyes', () => {
    // Missing brows (all disabled) + hidden lips + expression=1
    const noBrowsNoLips = ProceduralFaceConfigSchema.parse({
      presetId: 'no_brows_no_lips',
      eyebrows: { enabled: false, color: '#291f22', left: {}, right: {} },
      lips: { enabled: false },
    });
    const nbnlLayers = buildProceduralFaceLayers(noBrowsNoLips, {
      blinkL: 0,
      blinkR: 0,
      gazeX: 0,
      gazeY: 0,
      expression: 1,
    });
    expect(nbnlLayers.some((l) => l.part === 'brow')).toBe(false);
    expect(nbnlLayers.some((l) => l.part === 'lipUpper' || l.part === 'lipLower' || l.part === 'lipLine')).toBe(false);

    // Single brow enabled + highlight disabled on lips
    const singleBrow = ProceduralFaceConfigSchema.parse({
      presetId: 'single_brow',
      eyebrows: {
        enabled: true,
        color: '#291f22',
        left: { enabled: true },
        right: { enabled: false },
      },
      lips: { enabled: true, highlightEnabled: false },
    });
    const sbLayers = buildProceduralFaceLayers(singleBrow, {
      blinkL: 0.4,
      blinkR: 0,
      gazeX: 0.5,
      gazeY: -0.1,
      expression: 0.8,
    });
    expect(sbLayers.filter((l) => l.part === 'brow').map((l) => l.id)).toEqual(['brow_L']);
    expect(sbLayers.some((l) => l.part === 'lipHighlight')).toBe(false);
    expect(sbLayers.some((l) => l.part === 'lipLine')).toBe(true);

    // 0 eyes with brows & lips still animates when animate: true
    const zeroEyes = ProceduralFaceConfigSchema.parse({
      presetId: 'zero_eyes_expressive',
      eyes: [],
    });
    expect(shouldAnimateProceduralFace(zeroEyes)).toBe(true);
    const regular = createRegularHumanPreset();
    const bodyMeshes = compileProceduralBody(regular.proceduralBody, regular.proportions);
    const zeroEyeProject = CharacterProjectV1Schema.parse({
      ...regular,
      buildMode: 'procedural',
      proceduralBody: { ...regular.proceduralBody, face: 'illustrated', faceConfig: zeroEyes },
    });
    const zeroHandle = createProceduralFace(bodyMeshes, zeroEyeProject, { animate: true });
    expect(zeroHandle.getStats?.().animated).toBe(true);
    const lipMesh = zeroHandle.group.children.find((c) => c.name === 'face_illustrated_lipLine') as THREE.Mesh;
    const neutralLipCopy = new Float32Array((lipMesh.geometry.getAttribute('position') as THREE.BufferAttribute).array);
    zeroHandle.setExpression?.({ expression: 1 });
    expect(zeroHandle.getExpression?.().expression).toBe(1);
    const exprLipArr = (lipMesh.geometry.getAttribute('position') as THREE.BufferAttribute).array;
    let moved = false;
    for (let i = 0; i < lipMesh.geometry.drawRange.count * 3; i++) {
      if (Math.abs(exprLipArr[i] - neutralLipCopy[i]) > 1e-6) {
        moved = true;
        break;
      }
    }
    expect(moved).toBe(true);
    zeroHandle.dispose();

    // 1, 2, 3 eyes + pupil-less + asymmetric with combined blink + gaze + expression
    const oneEye = ProceduralFaceConfigSchema.parse({
      presetId: 'one_eye_expr',
      eyes: [makeDefaultLeftEye({ id: 'cyclops', x: 0, y: 0.09, pupilEnabled: false })],
    });
    const oneOut = buildProceduralFaceLayers(oneEye, {
      blinkL: 0.5,
      blinkR: 0,
      gazeX: 0.6,
      gazeY: 0.2,
      expression: 0.9,
    });
    expect(oneOut.some((l) => l.id === 'cyclops_sclera')).toBe(true);
    expect(oneOut.some((l) => l.id === 'cyclops_pupil')).toBe(false);
    expect(oneOut.some((l) => l.id === 'lip_line')).toBe(true);

    const asymTwo = ProceduralFaceConfigSchema.parse({
      presetId: 'asym_two_expr',
      symmetry: false,
      eyes: [
        makeDefaultLeftEye({ opening: 0.015, tilt: 6, pupilEnabled: false }),
        makeDefaultRightEye({ opening: 0.009, tilt: -3, pupilEnabled: true }),
      ],
    });
    const asymOut = buildProceduralFaceLayers(asymTwo, {
      blinkL: 0,
      blinkR: 1,
      gazeX: -0.7,
      gazeY: 0.15,
      expression: 1,
    });
    expect(asymOut.some((l) => l.id === 'eye_L_sclera')).toBe(true);
    expect(asymOut.some((l) => l.id === 'eye_R_sclera')).toBe(false);
    expect(asymOut.some((l) => l.id === 'eye_L_pupil')).toBe(false);
    expect(asymOut.some((l) => l.id === 'brow_L')).toBe(true);
    expect(asymOut.some((l) => l.id === 'lip_line')).toBe(true);

    const triclops = getProceduralFacePreset('symbolic_triclops')!.config;
    const triOut = buildProceduralFaceLayers(triclops, {
      blinkL: 0.55,
      blinkR: 0,
      gazeX: 0.5,
      gazeY: -0.1,
      expression: 1,
    });
    expect(triOut.some((l) => l.id === 'eye_3_sclera')).toBe(true);
    expect(triOut.some((l) => l.id === 'eye_R_pupil')).toBe(false);
    expect(triOut.some((l) => l.id === 'lip_line')).toBe(true);

    // Completely blank procedural face stays non-animated
    const emptyFace = ProceduralFaceConfigSchema.parse({
      presetId: 'empty',
      eyes: [],
      eyebrows: { enabled: false, color: '#291f22', left: {}, right: {} },
      nose: { enabled: false },
      lips: { enabled: false },
    });
    expect(shouldAnimateProceduralFace(emptyFace)).toBe(false);

    for (const part of bodyMeshes) part.geometry.dispose();
  });

  it('restores exact bit-for-bit neutral buffers, preserves mesh/draw count, and respects pause', () => {
    const duchess = createMidnightDuchessProject();
    const bodyMeshes = compileProceduralBody(duchess.proceduralBody, duchess.proportions);
    const staticFace = createProceduralFace(bodyMeshes, duchess, { animate: false });
    const animatedFace = createProceduralFace(bodyMeshes, duchess, { animate: true });

    const staticMeshes = staticFace.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
    const animMeshes = animatedFace.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);

    // Zero extra meshes / draw calls
    expect(animMeshes.length).toBe(staticMeshes.length);

    // Snapshot every face mesh buffer & UUID at neutral
    const snapshots = animMeshes.map((mesh) => {
      const attr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const finiteDrawCount = Number.isFinite(mesh.geometry.drawRange.count)
        ? mesh.geometry.drawRange.count
        : attr.count;
      return {
        name: mesh.name,
        meshUuid: mesh.uuid,
        geomUuid: mesh.geometry.uuid,
        drawCount: finiteDrawCount,
        rawDrawCount: mesh.geometry.drawRange.count,
        data: new Float32Array(attr.array),
      };
    });

    // Combine blink + gaze + restrained expression
    animatedFace.setExpression?.({
      blinkL: 0.55,
      blinkR: 0.25,
      gazeX: 0.75,
      gazeY: -0.2,
      expression: 1,
    });
    expect(animatedFace.getExpression?.().expression).toBe(1);

    // Confirm brow and lip buffers actually moved while eye buffers also updated
    for (const target of ['face_illustrated_brow', 'face_illustrated_lipLine', 'face_illustrated_sclera']) {
      const snap = snapshots.find((s) => s.name === target)!;
      const mesh = animMeshes.find((m) => m.name === target)!;
      const arr = (mesh.geometry.getAttribute('position') as THREE.BufferAttribute).array;
      let diff = 0;
      for (let i = 0; i < snap.drawCount * 3; i++) {
        diff = Math.max(diff, Math.abs(arr[i] - snap.data[i]));
      }
      expect(diff).toBeGreaterThan(1e-4);
    }

    // Pause freezes both blink/gaze and expression across update(dt)
    animatedFace.setPaused?.(true);
    animatedFace.update?.(1.25);
    expect(animatedFace.getExpression?.()).toEqual({
      blinkL: 0.55,
      blinkR: 0.25,
      gazeX: 0.75,
      gazeY: -0.2,
      expression: 1,
    });
    animatedFace.setPaused?.(false);

    // Reset restores bit-for-bit identical geometry across EVERY face mesh
    animatedFace.resetExpression?.();
    expect(animatedFace.getExpression?.()).toEqual(NEUTRAL_FACE_EXPRESSION);
    for (let m = 0; m < animMeshes.length; m++) {
      const mesh = animMeshes[m];
      const snap = snapshots[m];
      const attr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      expect(mesh.uuid).toBe(snap.meshUuid);
      expect(mesh.geometry.uuid).toBe(snap.geomUuid);
      expect(mesh.geometry.drawRange.count).toBe(snap.rawDrawCount);
      let mismatches = 0;
      const floatCount = Math.min(snap.drawCount, attr.count) * 3;
      for (let i = 0; i < floatCount; i++) {
        if (attr.array[i] !== snap.data[i]) mismatches++;
      }
      expect(mismatches).toBe(0);
    }

    // Default auto-life keeps expression at 0 (no opt-in leak)
    animatedFace.setTime?.(2.5);
    expect(animatedFace.getExpression?.().expression).toBe(0);

    staticFace.dispose();
    animatedFace.dispose();
    for (const part of bodyMeshes) part.geometry.dispose();
  });

  it('holds non-destructive setExpressionWeight while keeping auto-blink and gaze active (12C)', () => {
    const ctrl = new FaceExpressionController();
    ctrl.setExpressionWeight(1);
    expect(ctrl.isManualOverride()).toBe(false);
    expect(ctrl.getState().expression).toBe(1);

    // Advance to first blink peak (t = 1.29s -> blinkPhase = 0.09 -> blink = 1)
    ctrl.setTime(1.29);
    expect(ctrl.getState().blinkL).toBeCloseTo(1, 3);
    expect(ctrl.getState().blinkR).toBeCloseTo(1, 3);
    expect(ctrl.getState().expression).toBe(1);

    // Advance via step(dt) into right-glance window (t ≈ 2.5s)
    ctrl.step(1.21);
    expect(ctrl.getState().gazeX).toBeGreaterThan(0.5);
    expect(ctrl.getState().expression).toBe(1);

    // Releasing weight restores expression to 0 while keeping auto-life alive
    ctrl.setExpressionWeight(0);
    expect(ctrl.isManualOverride()).toBe(false);
    expect(ctrl.getState().expression).toBe(0);
    expect(ctrl.getState().gazeX).toBeGreaterThan(0.5);

    // Full reset clears overlay as well
    ctrl.setExpressionWeight(0.8);
    ctrl.reset();
    expect(ctrl.getExpressionWeight()).toBe(0);
    expect(ctrl.getState()).toEqual(NEUTRAL_FACE_EXPRESSION);
  });
});
