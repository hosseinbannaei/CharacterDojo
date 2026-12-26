import { describe, expect, it } from 'vitest';
import {
  applyFaceExpressionPreset,
  blendAngleDeg,
  blendLogPositive,
  buildFFDMacro,
  buildPrimitiveGeometry2D,
  buildSharedMouthLayer2D,
  buildWaveLineGeometry2D,
  checkFFDInversion,
  createEmotionWeights,
  createFaceRuntimeState,
  dampEmotionWeights,
  EMOTION_PAD_VERTICES,
  emotionWeightsToPad,
  evaluateAlmondLidCurves,
  evaluateFaceFrame,
  evaluateFFD2D,
  evaluateMouthContours,
  expandRepeatInstances,
  padToEmotionWeights,
  resolveShapeWithHysteresis,
} from '../dynamicFaceCore';
import { DYNAMIC_FACE_PRESETS } from '../dynamicFacePresets';
import {
  EMOTIONS,
  FaceDocumentSchema,
  validateFaceDocument,
  type PrimitiveKind,
} from '../dynamicFaceSchema';

describe('DynamicFaceEngine schema & presets', () => {
  it('validates all 5 showcase presets with zero semantic errors', () => {
    for (const preset of DYNAMIC_FACE_PRESETS) {
      const doc = preset.create();
      expect(() => FaceDocumentSchema.parse(doc)).not.toThrow();
      const issues = validateFaceDocument(doc);
      const errors = issues.filter((i) => i.severity === 'error');
      expect(errors, `Preset ${preset.id} had errors: ${JSON.stringify(errors)}`).toHaveLength(0);
    }
  });

  it('expands eldritch_ten repeat modifier to exactly 10 eyes', () => {
    const doc = DYNAMIC_FACE_PRESETS.find((p) => p.id === 'eldritch_ten')!.create();
    const eyeRing = doc.parts.find((p) => p.id === 'eldritch_eyes_sclera')!;
    const expanded = expandRepeatInstances(eyeRing.repeat);
    expect(expanded).toHaveLength(10);
  });

  it('catches duplicate part IDs and missing mask references', () => {
    const doc = DYNAMIC_FACE_PRESETS[0].create();
    const broken = structuredClone(doc);
    broken.parts.push(structuredClone(broken.parts[0]));
    broken.parts[0].masks.push({ maskId: 'non_existent_mask', operation: 'intersect' });
    const codes = validateFaceDocument(broken).map((i) => i.code);
    expect(codes).toContain('DUPLICATE_PART_ID');
    expect(codes).toContain('MISSING_MASK_REF');
  });
});

describe('Seven-emotion blend engine & barycentric pad', () => {
  it('recovers exact neutral center and all 6 outer hexagon corners', () => {
    for (const emo of EMOTIONS) {
      const [px, py] = EMOTION_PAD_VERTICES[emo];
      const w = padToEmotionWeights(px, py);
      const idx = EMOTIONS.indexOf(emo);
      expect(w[idx]).toBeCloseTo(1, 5);
      const sum = Array.from(w).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 5);
    }
  });

  it('radially clamps out-of-bounds pad inputs and keeps weights convex', () => {
    const w = padToEmotionWeights(10, 10);
    let sum = 0;
    for (let i = 0; i < w.length; i++) {
      expect(w[i]).toBeGreaterThanOrEqual(0);
      expect(w[i]).toBeLessThanOrEqual(1);
      sum += w[i];
    }
    expect(sum).toBeCloseTo(1, 5);
    const back = emotionWeightsToPad(w);
    expect(Math.hypot(back[0], back[1])).toBeLessThanOrEqual(1.001);
  });

  it('evaluates all 42 directed emotion transitions across all 5 presets with finite outputs', () => {
    for (const preset of DYNAMIC_FACE_PRESETS) {
      const doc = preset.create();
      const state = createFaceRuntimeState(doc, 'neutral');
      for (const from of EMOTIONS) {
        for (const to of EMOTIONS) {
          if (from === to) continue;
          state.weights = createEmotionWeights(from);
          state.targetWeights = createEmotionWeights(to);
          for (const step of [0, 0.25, 0.5, 0.75, 1]) {
            if (step === 0) {
              state.weights = createEmotionWeights(from);
            } else {
              dampEmotionWeights(state.weights, state.targetWeights, 0.08 * step, 0.06);
            }
            const frame = evaluateFaceFrame(
              doc,
              state,
              { gazeX: 0.4, gazeY: -0.2, blinkLeft: 0, blinkRight: 0, viseme: 'A', speechStrength: 0.5, scrubbing: true },
              0.016,
            );
            for (const [, p] of frame.parts) {
              expect(Number.isFinite(p.transform.position[0])).toBe(true);
              expect(Number.isFinite(p.transform.position[1])).toBe(true);
              expect(Number.isFinite(p.finalScale[0])).toBe(true);
              expect(Number.isFinite(p.finalScale[1])).toBe(true);
              expect(p.finalScale[0]).toBeGreaterThan(0);
              expect(p.finalScale[1]).toBeGreaterThan(0);
              expect(p.opacity).toBeGreaterThanOrEqual(0);
              expect(p.opacity).toBeLessThanOrEqual(1);
            }
          }
        }
      }
    }
  });

  it('blends angles along shortest arc and positive scales logarithmically', () => {
    const w = new Float32Array([0.5, 0.5, 0, 0, 0, 0, 0]);
    const angle = blendAngleDeg([170, -170, 0, 0, 0, 0, 0], w);
    expect(Math.abs(Math.abs(angle) - 180)).toBeLessThan(0.01);

    const s = blendLogPositive([0.5, 2.0, 1, 1, 1, 1, 1], w);
    expect(s).toBeCloseTo(1.0, 5);
  });

  it('prevents shape-swap flickering with hysteresis', () => {
    const scores = new Map<PrimitiveKind, number>([['ellipse', 0.48], ['ring', 0.52]]);
    // Margin is 0.10 -> 0.52 does not beat 0.48 + 0.10
    expect(resolveShapeWithHysteresis('ellipse', scores, 0.1)).toBe('ellipse');
    // Clearly winning -> switches
    scores.set('ring', 0.65);
    scores.set('ellipse', 0.35);
    expect(resolveShapeWithHysteresis('ellipse', scores, 0.1)).toBe('ring');
  });

  it('multiplicative blink never reopens an already closed eye', () => {
    const doc = DYNAMIC_FACE_PRESETS.find((p) => p.id === 'vesper_comic')!.create();
    const eye = doc.parts.find((p) => p.id === 'vesper_sclera_l')!;
    eye.poses.neutral.aperture.openness = 0.0;
    const state = createFaceRuntimeState(doc, 'neutral');
    const frame = evaluateFaceFrame(
      doc,
      state,
      { gazeX: 0, gazeY: 0, blinkLeft: 0.7, blinkRight: 0, viseme: 'rest', speechStrength: 0, scrubbing: true },
      0.016,
    );
    expect(frame.parts.get('vesper_sclera_l')!.aperture.openness).toBe(0);
  });
});

describe('4x4 Bezier FFD & 2D primitive geometry', () => {
  it('passes Jacobian safety for identity and healthy macro presets, detects inverted lattice', () => {
    const reset = buildFFDMacro('reset', 1);
    expect(evaluateFFD2D(0.5, 0.5, reset)).toEqual([0.5, 0.5]);
    expect(checkFFDInversion(reset).valid).toBe(true);
    expect(checkFFDInversion(buildFFDMacro('smile', 0.85)).valid).toBe(true);

    // Deliberately cross left and right columns to force negative Jacobian foldover
    const folded = buildFFDMacro('reset', 1);
    for (let j = 0; j < 4; j++) {
      folded[j * 4 + 0] = [1.5, 0];
      folded[j * 4 + 3] = [-1.5, 0];
    }
    const res = checkFFDInversion(folded);
    expect(res.valid).toBe(false);
    expect(res.invertedSamples).toBeGreaterThan(0);
  });

  it('generates valid non-degenerate geometry for waveLine and core primitives', () => {
    const wave = buildWaveLineGeometry2D(0.5, {
      amplitude: 0.12,
      frequency: 3,
      phase: 0.5,
      thickness: 0.08,
      glitch: 0.3,
      dash: 0,
      arch: -0.4,
      segments: 32,
      roundCaps: true,
    });
    expect(wave.indices.length).toBe(32 * 6);
    expect(wave.positions.every((n) => Number.isFinite(n))).toBe(true);

    for (const kind of ['almond', 'browArc', 'lipShape', 'noseShadow', 'heart', 'star', 'ring', 'crescent', 'diamond'] as const) {
      const geo = buildPrimitiveGeometry2D(kind, {
        rx: 0.25,
        ry: 0.12,
        cornerRadius: 0.03,
        innerRatio: 0.65,
        points: 5,
        upperArch: 0.8,
        lowerArch: 0.6,
        upperPeak: 0.45,
        innerDrop: -0.15,
        outerLift: 0.2,
        thickness: 0.12,
        cupidBow: 0.9,
        gradient: true,
        segments: 24,
        rings: 3,
      });
      expect(geo.indices.length).toBeGreaterThan(0);
      expect(geo.positions.every((n) => Number.isFinite(n))).toBe(true);
    }
  });
});

describe('Vesper eye mirroring, lid closure & shared mouth seam regressions', () => {
  it('mirrors left and right eye corner heights identically after rotation and mirrorX', () => {
    const doc = DYNAMIC_FACE_PRESETS.find((p) => p.id === 'vesper_comic')!.create();
    const state = createFaceRuntimeState(doc, 'neutral');
    const frame = evaluateFaceFrame(
      doc,
      state,
      { gazeX: 0, gazeY: 0, blinkLeft: 0, blinkRight: 0, viseme: 'rest', speechStrength: 0, scrubbing: true },
      0,
    );
    const scL = doc.parts.find((p) => p.id === 'vesper_sclera_l')!;
    const scR = doc.parts.find((p) => p.id === 'vesper_sclera_r')!;
    const stL = frame.parts.get('vesper_sclera_l')!;
    const stR = frame.parts.get('vesper_sclera_r')!;

    const projectCorner = (part: typeof scR, st: typeof stR, u: number) => {
      const c = evaluateAlmondLidCurves(u, part.primitiveParams, st.aperture.openness);
      const rad = (st.transform.rotation * Math.PI) / 180;
      const sx = c.x * st.finalScale[0];
      const sy = c.upperY * st.finalScale[1];
      const rx = sx * Math.cos(rad) - sy * Math.sin(rad);
      const ry = sx * Math.sin(rad) + sy * Math.cos(rad);
      const mx = st.transform.mirrorX ? -1 : 1;
      return [st.transform.position[0] + rx * mx, st.transform.position[1] + ry] as const;
    };

    const innerL = projectCorner(scL, stL, 0);
    const innerR = projectCorner(scR, stR, 0);
    const outerL = projectCorner(scL, stL, 1);
    const outerR = projectCorner(scR, stR, 1);

    expect(innerL[0]).toBeCloseTo(-innerR[0], 5);
    expect(innerL[1]).toBeCloseTo(innerR[1], 5);
    expect(outerL[0]).toBeCloseTo(-outerR[0], 5);
    expect(outerL[1]).toBeCloseTo(outerR[1], 5);
    expect(outerR[1]).toBeGreaterThan(innerR[1]);
  });

  it('closes almond upper and lower lid curves together with zero gap when openness is 0', () => {
    const doc = DYNAMIC_FACE_PRESETS.find((p) => p.id === 'vesper_comic')!.create();
    const scR = doc.parts.find((p) => p.id === 'vesper_sclera_r')!;
    for (let i = 0; i <= 10; i++) {
      const c = evaluateAlmondLidCurves(i / 10, scR.primitiveParams, 0);
      expect(c.upperY).toBeCloseTo(c.lowerY, 6);
    }
  });

  it('keeps shared mouth inner edges coincident when closed and highlight inside lower lip when open', () => {
    const closed = evaluateMouthContours(0.295, 0.095, {
      openness: 0, cornerLiftL: 0.1, cornerLiftR: 0.1, width: 1, fullness: 1, cupidBow: 1, curveArch: 0.1,
    });
    for (let i = 0; i < closed.seam.length; i++) {
      expect(closed.upperInner[i][1]).toBeCloseTo(closed.seam[i][1], 6);
      expect(closed.lowerInner[i][1]).toBeCloseTo(closed.seam[i][1], 6);
    }

    const surpriseMouth = {
      openness: 0.85, cornerLiftL: -0.05, cornerLiftR: -0.05, width: 0.72, fullness: 1.04, cupidBow: 1, curveArch: 0,
    };
    const open = evaluateMouthContours(0.295, 0.095, surpriseMouth);
    const mid = Math.floor(open.seam.length / 2);
    expect(open.upperInner[mid][1]).toBeGreaterThan(open.lowerInner[mid][1] + 0.04);

    const hl = buildSharedMouthLayer2D(0.295, 0.095, surpriseMouth, 'highlight');
    const maxLowerInnerY = open.lowerInner[mid][1];
    const minLowerOuterY = open.lowerOuter[mid][1];
    for (let i = 1; i < hl.positions.length; i += 2) {
      expect(hl.positions[i]).toBeLessThanOrEqual(maxLowerInnerY + 1e-5);
      expect(hl.positions[i]).toBeGreaterThanOrEqual(minLowerOuterY - 1e-5);
    }
  });

  it('smirk lifts only the right corner distinctly from neutral and happy', () => {
    const doc = DYNAMIC_FACE_PRESETS.find((p) => p.id === 'vesper_comic')!.create();
    const state = createFaceRuntimeState(doc, 'neutral');
    const neutral = evaluateFaceFrame(
      doc, state, { gazeX: 0, gazeY: 0, blinkLeft: 0, blinkRight: 0, viseme: 'rest', speechStrength: 0, scrubbing: true }, 0,
    );
    applyFaceExpressionPreset(state, 'smirk', true);
    const smirk = evaluateFaceFrame(
      doc, state, { gazeX: 0, gazeY: 0, blinkLeft: 0, blinkRight: 0, viseme: 'rest', speechStrength: 0, scrubbing: true }, 0,
    );
    const nm = neutral.parts.get('vesper_lips')!.mouth!;
    const sm = smirk.parts.get('vesper_lips')!.mouth!;
    expect(sm.cornerLiftR - nm.cornerLiftR).toBeGreaterThan(0.45);
    expect(Math.abs(sm.cornerLiftL - nm.cornerLiftL)).toBeLessThan(0.1);
  });
});
