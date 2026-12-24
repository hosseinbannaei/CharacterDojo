import { describe, expect, it } from 'vitest';
import {
  blendAngleDeg,
  blendLogPositive,
  buildFFDMacro,
  buildPrimitiveGeometry2D,
  buildWaveLineGeometry2D,
  checkFFDInversion,
  createEmotionWeights,
  createFaceRuntimeState,
  dampEmotionWeights,
  EMOTION_PAD_VERTICES,
  emotionWeightsToPad,
  evaluateFaceFrame,
  evaluateFFD2D,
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
