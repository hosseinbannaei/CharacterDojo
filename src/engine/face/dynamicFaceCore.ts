import {
  createDefaultMouthState,
  EMOTIONS,
  resolvePartPose,
  type CageOffsets,
  type Emotion,
  type FaceAperture,
  type FaceCrop,
  type FaceDocument,
  type FaceExpressionPreset,
  type FaceLighting,
  type FaceMouthState,
  type FacePose,
  type FaceRepeat,
  type FaceTransform,
  type FaceWaveform,
  type MouthLayer,
  type PrimitiveKind,
  type PrimitiveParams,
  type Vec2,
  type Vec3,
  type Vec4,
  type Viseme,
} from './dynamicFaceSchema';

/**
 * Pure TypeScript runtime core for DynamicFaceEngine:
 * - 7D normalized emotion weight engine with radial barycentric 2D pad
 * - Channel-aware interpolation (unwrapped rotation, log scale, area-preserving squash, hysteresis)
 * - 4x4 bicubic Bezier FFD + Jacobian inversion check + semantic macro handles
 * - Procedural blink, wink, gaze, speech/viseme layers
 * - Pure-TS 2D mesh generator (with interior rings + dynamic waveLine ribbon + repeat expansion)
 *
 * Zero imports from Three.js, React, or DOM APIs.
 */

export const EMOTION_COUNT = EMOTIONS.length; // 7

export type EmotionWeights = Float32Array; // length 7 in EMOTIONS order

export function createEmotionWeights(active: Emotion = 'neutral'): EmotionWeights {
  const w = new Float32Array(EMOTION_COUNT);
  const idx = EMOTIONS.indexOf(active);
  w[idx >= 0 ? idx : 0] = 1;
  return w;
}

export function emotionWeightsFromRecord(rec: Partial<Record<Emotion, number>>): EmotionWeights {
  const w = new Float32Array(EMOTION_COUNT);
  for (let i = 0; i < EMOTION_COUNT; i++) {
    const val = rec[EMOTIONS[i]];
    w[i] = typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 0;
  }
  return normalizeEmotionWeights(w);
}

export function emotionWeightsToRecord(w: EmotionWeights): Record<Emotion, number> {
  const out = {} as Record<Emotion, number>;
  for (let i = 0; i < EMOTION_COUNT; i++) out[EMOTIONS[i]] = w[i] ?? 0;
  return out;
}

export function normalizeEmotionWeights(w: EmotionWeights): EmotionWeights {
  let sum = 0;
  for (let i = 0; i < EMOTION_COUNT; i++) {
    const v = Number.isFinite(w[i]) && w[i] > 0 ? w[i] : 0;
    w[i] = v;
    sum += v;
  }
  if (sum <= 1e-8) {
    w.fill(0);
    w[0] = 1;
  } else {
    const inv = 1 / sum;
    for (let i = 0; i < EMOTION_COUNT; i++) w[i] *= inv;
  }
  return w;
}

/** Frame-rate independent exponential damping toward target weights. */
export function dampEmotionWeights(
  current: EmotionWeights,
  target: EmotionWeights,
  dt: number,
  tau = 0.085,
): void {
  if (tau <= 1e-5 || dt <= 0) {
    for (let i = 0; i < EMOTION_COUNT; i++) current[i] = target[i];
    return;
  }
  const alpha = 1 - Math.exp(-Math.max(0, dt) / tau);
  for (let i = 0; i < EMOTION_COUNT; i++) {
    current[i] += (target[i] - current[i]) * alpha;
  }
  normalizeEmotionWeights(current);
}

// Fixed radial 6-sector layout around neutral (0,0) inspired by Russell's circumplex.
// Order matches EMOTIONS indices 1..6.
export const OUTER_EMOTIONS: readonly Emotion[] = [
  'happy',
  'surprise',
  'fear',
  'angry',
  'disgust',
  'sad',
] as const;

export const EMOTION_PAD_VERTICES: Readonly<Record<Emotion, Vec2>> = {
  neutral: [0, 0],
  happy: [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)],           // upper-right (30°)
  surprise: [0, 1],                                                // top (90°)
  fear: [Math.cos((5 * Math.PI) / 6), Math.sin((5 * Math.PI) / 6)],// upper-left (150°)
  angry: [Math.cos((7 * Math.PI) / 6), Math.sin((7 * Math.PI) / 6)],// lower-left (210°)
  disgust: [0, -1],                                                // bottom (270°)
  sad: [Math.cos((11 * Math.PI) / 6), Math.sin((11 * Math.PI) / 6)],// lower-right (330°)
};

/**
 * Map a 2D pad point (roughly within unit circle/hexagon) into normalized 7D weights
 * using convex barycentric interpolation on the active radial sector triangle.
 * Guarantees w_i >= 0, sum(w) === 1, and exact authored poses at center & corners.
 */
export function padToEmotionWeights(padX: number, padY: number, out?: EmotionWeights): EmotionWeights {
  const w = out ?? new Float32Array(EMOTION_COUNT);
  w.fill(0);
  const px = Number.isFinite(padX) ? padX : 0;
  const py = Number.isFinite(padY) ? padY : 0;
  const r = Math.hypot(px, py);
  if (r < 1e-6) {
    w[0] = 1;
    return w;
  }

  // Shift angle so sector 0 starts at 30° (`happy`) and sweeps CCW in 60° increments
  let angle = Math.atan2(py, px) - Math.PI / 6;
  while (angle < 0) angle += Math.PI * 2;
  const sectorFloat = angle / (Math.PI / 3);
  const sector = Math.floor(sectorFloat) % 6;
  const nextSector = (sector + 1) % 6;

  const emoA = OUTER_EMOTIONS[sector];
  const emoB = OUTER_EMOTIONS[nextSector];
  const a = EMOTION_PAD_VERTICES[emoA];
  const b = EMOTION_PAD_VERTICES[emoB];

  // Solve p = u*a + v*b via 2x2 determinant (origin is neutral!)
  const det = a[0] * b[1] - a[1] * b[0];
  let u = (px * b[1] - py * b[0]) / det;
  let v = (a[0] * py - a[1] * px) / det;
  u = Math.max(0, u);
  v = Math.max(0, v);

  // Radially clamp onto the outer edge of the hexagon (u + v <= 1)
  const uv = u + v;
  if (uv > 1) {
    const inv = 1 / uv;
    u *= inv;
    v *= inv;
  }
  const wNeutral = Math.max(0, 1 - u - v);

  w[0] = wNeutral;
  w[EMOTIONS.indexOf(emoA)] = u;
  w[EMOTIONS.indexOf(emoB)] = v;
  return normalizeEmotionWeights(w);
}

/** Inverse projection: display dot position inside the 2D pad for any 7D weight vector. */
export function emotionWeightsToPad(w: EmotionWeights): Vec2 {
  let x = 0;
  let y = 0;
  for (let i = 0; i < EMOTION_COUNT; i++) {
    const v = EMOTION_PAD_VERTICES[EMOTIONS[i]];
    x += v[0] * (w[i] ?? 0);
    y += v[1] * (w[i] ?? 0);
  }
  return [x, y];
}

// ---------------------------------------------------------------------------
// Channel-aware interpolation helpers
// ---------------------------------------------------------------------------

/** Unwrapped shortest-arc angle blending in degrees using weighted reference. */
export function blendAngleDeg(angles: readonly number[], weights: EmotionWeights): number {
  let sinSum = 0;
  let cosSum = 0;
  const degToRad = Math.PI / 180;
  for (let i = 0; i < EMOTION_COUNT; i++) {
    const w = weights[i];
    if (w <= 1e-6) continue;
    const rad = angles[i] * degToRad;
    sinSum += Math.sin(rad) * w;
    cosSum += Math.cos(rad) * w;
  }
  if (Math.hypot(sinSum, cosSum) <= 1e-7) return angles[0] ?? 0;
  return Math.atan2(sinSum, cosSum) / degToRad;
}

/** Geometric / logarithmic blend for strictly positive scale values. */
export function blendLogPositive(values: readonly number[], weights: EmotionWeights): number {
  let logSum = 0;
  for (let i = 0; i < EMOTION_COUNT; i++) {
    const w = weights[i];
    if (w <= 1e-6) continue;
    logSum += Math.log(Math.max(1e-4, values[i])) * w;
  }
  return Math.exp(logSum);
}

/** Shape swap with hysteresis so hover boundaries never flicker between primitives. */
export function resolveShapeWithHysteresis(
  current: PrimitiveKind,
  scores: Map<PrimitiveKind, number>,
  margin = 0.1,
): PrimitiveKind {
  let best: PrimitiveKind = current;
  let highest = scores.get(current) ?? 0;
  for (const [id, score] of scores) {
    if (score > highest) {
      highest = score;
      best = id;
    }
  }
  const active = scores.get(current) ?? 0;
  return highest > active + margin ? best : current;
}

// ---------------------------------------------------------------------------
// 4x4 Bicubic Bezier FFD + Jacobian safety + Artist Macro Handles
// ---------------------------------------------------------------------------

export function bernstein3(t: number): Vec4 {
  const s = 1 - t;
  return [s * s * s, 3 * t * s * s, 3 * t * t * s, t * t * t];
}

export function bernstein3Deriv(t: number): Vec4 {
  const s = 1 - t;
  return [-3 * s * s, 3 * s * (1 - 3 * t), 3 * t * (2 - 3 * t), 3 * t * t];
}

/** Evaluate 4x4 bicubic Bezier FFD patch on normalized cage UV in [0, 1]^2. */
export function evaluateFFD2D(u: number, v: number, cageOffsets: CageOffsets): Vec2 {
  const bu = bernstein3(u);
  const bv = bernstein3(v);
  let dx = 0;
  let dy = 0;
  for (let j = 0; j < 4; j++) {
    const bvj = bv[j];
    const row = j * 4;
    for (let i = 0; i < 4; i++) {
      const weight = bu[i] * bvj;
      const off = cageOffsets[row + i];
      dx += off[0] * weight;
      dy += off[1] * weight;
    }
  }
  return [u + dx, v + dy];
}

/** Determinant of local FFD Jacobian dP/d(u,v). Positive = orientation preserving. */
export function computeFFDJacobian(u: number, v: number, cageOffsets: CageOffsets): number {
  const bu = bernstein3(u);
  const bv = bernstein3(v);
  const dbu = bernstein3Deriv(u);
  const dbv = bernstein3Deriv(v);

  let dPxdu = 1;
  let dPydu = 0;
  let dPxdv = 0;
  let dPydv = 1;

  for (let j = 0; j < 4; j++) {
    const row = j * 4;
    for (let i = 0; i < 4; i++) {
      const off = cageOffsets[row + i];
      const wu = dbu[i] * bv[j];
      const wv = bu[i] * dbv[j];
      dPxdu += off[0] * wu;
      dPydu += off[1] * wu;
      dPxdv += off[0] * wv;
      dPydv += off[1] * wv;
    }
  }
  return dPxdu * dPydv - dPydu * dPxdv;
}

export interface FFDValidationResult {
  valid: boolean;
  minJacobian: number;
  invertedSamples: number;
}

/** Check sampled Jacobian determinants across [0,1]^2 for foldovers/inversions. */
export function checkFFDInversion(
  cageOffsets: CageOffsets,
  samples = 5,
  minAllowed = 0.05,
): FFDValidationResult {
  let minJacobian = Infinity;
  let invertedSamples = 0;
  const n = Math.max(2, samples);
  for (let j = 0; j < n; j++) {
    const v = j / (n - 1);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const det = computeFFDJacobian(u, v, cageOffsets);
      if (det < minJacobian) minJacobian = det;
      if (det < minAllowed) invertedSamples++;
    }
  }
  return { valid: invertedSamples === 0, minJacobian, invertedSamples };
}

/** Artist-friendly semantic FFD macros returning 16 cage offsets. */
export function buildFFDMacro(
  preset: 'reset' | 'smile' | 'frown' | 'arch' | 'angryTilt' | 'squash' | 'puff',
  strength = 1.0,
): CageOffsets {
  const out: CageOffsets = Array.from({ length: 16 }, () => [0, 0] as Vec2);
  const s = strength;
  for (let j = 0; j < 4; j++) {
    const v = j / 3;
    for (let i = 0; i < 4; i++) {
      const u = i / 3;
      const idx = j * 4 + i;
      const edgeX = Math.abs(u - 0.5) * 2; // 0 center, 1 corners
      const midX = 1 - edgeX;
      switch (preset) {
        case 'smile':
          out[idx] = [(u - 0.5) * 0.08 * s, (edgeX * edgeX - 0.3) * 0.24 * s];
          break;
        case 'frown':
          out[idx] = [(u - 0.5) * -0.04 * s, (0.35 - edgeX * edgeX) * 0.24 * s];
          break;
        case 'arch':
          out[idx] = [0, midX * 0.22 * s * (0.4 + 0.6 * v)];
          break;
        case 'angryTilt':
          out[idx] = [0, (u - 0.5) * 0.28 * s * (0.5 + 0.5 * v)];
          break;
        case 'squash':
          out[idx] = [(u - 0.5) * 0.20 * s, -(v - 0.5) * 0.22 * s];
          break;
        case 'puff': {
          const bul = Math.sin(v * Math.PI);
          out[idx] = [(u - 0.5) * 0.24 * s * bul, (v - 0.5) * 0.08 * s];
          break;
        }
        case 'reset':
        default:
          break;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Repeat / Array Modifier Expansion (10 eyes, halos, mirrorX, scatter)
// ---------------------------------------------------------------------------

export interface RepeatInstance {
  offset: Vec2;
  rotationDeg: number;
  scale: number;
  mirrorX: boolean;
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function expandRepeatInstances(repeat: FaceRepeat): RepeatInstance[] {
  const mode = repeat.mode;
  const count = Math.max(1, Math.floor(repeat.count));
  const out: RepeatInstance[] = [];

  if (mode === 'none') {
    out.push({ offset: [0, 0], rotationDeg: 0, scale: 1, mirrorX: false });
    return out;
  }

  if (mode === 'mirrorX') {
    out.push({ offset: [0, 0], rotationDeg: 0, scale: 1, mirrorX: false });
    out.push({ offset: [0, 0], rotationDeg: 0, scale: 1, mirrorX: true });
    return out;
  }

  if (mode === 'line') {
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : i / (count - 1) - 0.5;
      out.push({
        offset: [t * repeat.span, 0],
        rotationDeg: repeat.rotationOffset * i,
        scale: 1,
        mirrorX: false,
      });
    }
    return out;
  }

  const ry = repeat.radiusY ?? repeat.radius;
  if (mode === 'ring') {
    const startRad = (repeat.startAngle * Math.PI) / 180;
    for (let i = 0; i < count; i++) {
      const a = startRad + (i / count) * Math.PI * 2;
      const deg = (a * 180) / Math.PI;
      out.push({
        offset: [Math.cos(a) * repeat.radius, Math.sin(a) * ry],
        rotationDeg: (repeat.followTangent ? deg - 90 : 0) + repeat.rotationOffset,
        scale: 1,
        mirrorX: false,
      });
    }
    return out;
  }

  if (mode === 'arc') {
    const startRad = (repeat.startAngle * Math.PI) / 180;
    const endRad = (repeat.endAngle * Math.PI) / 180;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const a = startRad + (endRad - startRad) * t;
      const deg = (a * 180) / Math.PI;
      out.push({
        offset: [Math.cos(a) * repeat.radius, Math.sin(a) * ry],
        rotationDeg: (repeat.followTangent ? deg - 90 : 0) + repeat.rotationOffset,
        scale: 1,
        mirrorX: false,
      });
    }
    return out;
  }

  // scatter (deterministic seeded ellipse distribution)
  const rng = mulberry32(repeat.seed);
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng());
    const jitter = 1 + (rng() * 2 - 1) * repeat.scaleJitter;
    out.push({
      offset: [Math.cos(a) * r * repeat.radius, Math.sin(a) * r * ry],
      rotationDeg: (rng() * 2 - 1) * repeat.rotationOffset,
      scale: Math.max(0.25, jitter),
      mirrorX: false,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Face Runtime Instance & Evaluator
// ---------------------------------------------------------------------------

export interface FaceControlInput {
  gazeX: number;
  gazeY: number;
  blinkLeft: number;
  blinkRight: number;
  viseme: Viseme;
  speechStrength: number;
  /** Disable damping when scrubbing a pose for precision authoring. */
  scrubbing?: boolean;
}

export interface FaceRuntimeState {
  weights: EmotionWeights;
  targetWeights: EmotionWeights;
  /** Optional named expression override weight for asymmetric presets like 'smirk' (0..1). */
  smirkWeight: number;
  targetSmirkWeight: number;
  time: number;
  blinkTimer: number;
  blinkDuration: number;
  nextBlinkIn: number;
  blinkValue: number;
  steppedAccum: number;
  activeShapes: Map<string, PrimitiveKind>;
  lastFrame: EvaluatedFaceFrame | null;
}

export interface EvaluatedPartState {
  partId: string;
  visible: boolean;
  primitive: PrimitiveKind;
  transform: FaceTransform;
  /** Computed scale including area-preserving stretch & speech/blink modifiers. */
  finalScale: Vec2;
  opacity: number;
  tint: Vec3;
  secondaryTint: Vec3;
  crop: FaceCrop;
  cageOffsets: CageOffsets;
  aperture: FaceAperture;
  waveform: FaceWaveform;
  mouth?: FaceMouthState;
  layer: number;
  lighting: FaceLighting;
  /** Resolved blink closure applied to this part (0..1). */
  appliedBlink: number;
}

export interface EvaluatedFaceFrame {
  time: number;
  weights: EmotionWeights;
  blinkValue: number;
  parts: Map<string, EvaluatedPartState>;
}

const VISEME_MOD: Record<Viseme, { open: number; wide: number }> = {
  rest: { open: 0, wide: 0 },
  closed: { open: -0.9, wide: 0.02 },
  A: { open: 0.95, wide: 0.1 },
  E: { open: 0.42, wide: 0.28 },
  I: { open: 0.22, wide: 0.34 },
  O: { open: 0.85, wide: -0.25 },
  U: { open: 0.55, wide: -0.35 },
  FV: { open: 0.16, wide: 0.18 },
  L: { open: 0.5, wide: 0.05 },
};

export function createFaceRuntimeState(
  doc: FaceDocument,
  initialEmotion: FaceExpressionPreset = 'neutral',
): FaceRuntimeState {
  const activeShapes = new Map<string, PrimitiveKind>();
  for (const part of doc.parts) {
    activeShapes.set(part.id, part.poses.neutral.primitiveId ?? part.primitive);
  }
  const rng = mulberry32(doc.style.seed);
  const isSmirk = initialEmotion === 'smirk';
  const baseEmotion: Emotion = isSmirk ? 'neutral' : initialEmotion;
  return {
    weights: createEmotionWeights(baseEmotion),
    targetWeights: createEmotionWeights(baseEmotion),
    smirkWeight: isSmirk ? 1 : 0,
    targetSmirkWeight: isSmirk ? 1 : 0,
    time: 0,
    blinkTimer: -1,
    blinkDuration: 0.15,
    nextBlinkIn: 2.0 + rng() * 2.5,
    blinkValue: 0,
    steppedAccum: 0,
    activeShapes,
    lastFrame: null,
  };
}

/** Apply a canonical 7-emotion or named asymmetric preset ('smirk') to runtime state. */
export function applyFaceExpressionPreset(
  state: FaceRuntimeState,
  preset: FaceExpressionPreset,
  immediate = false,
): void {
  if (preset === 'smirk') {
    state.targetWeights = createEmotionWeights('neutral');
    state.targetSmirkWeight = 1;
    if (immediate) {
      state.weights = createEmotionWeights('neutral');
      state.smirkWeight = 1;
    }
  } else {
    state.targetWeights = createEmotionWeights(preset);
    state.targetSmirkWeight = 0;
    if (immediate) {
      state.weights = createEmotionWeights(preset);
      state.smirkWeight = 0;
    }
  }
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/** Asymmetric blink envelope: fast close (35%), brief hold (15%), smoother reopen (50%). */
function evaluateBlinkEnvelope(t: number): number {
  if (t <= 0 || t >= 1) return 0;
  if (t < 0.35) {
    const u = t / 0.35;
    return u * u * (3 - 2 * u);
  }
  if (t < 0.5) return 1;
  const u = (t - 0.5) / 0.5;
  return 1 - (u * u * (3 - 2 * u));
}

export function evaluateFaceFrame(
  doc: FaceDocument,
  state: FaceRuntimeState,
  input: FaceControlInput,
  dt: number,
): EvaluatedFaceFrame {
  const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
  state.time += safeDt;

  // Optional stepped animation (Guilty Gear / comic held-frame feel)
  const steppedFps = doc.style.steppedFps;
  if (steppedFps > 0 && state.lastFrame && !input.scrubbing) {
    state.steppedAccum += safeDt;
    if (state.steppedAccum < 1 / steppedFps) {
      return state.lastFrame;
    }
    state.steppedAccum = 0;
  }

  // Time-domain damping on 7D emotion weights + optional smirk preset weight
  const tau = input.scrubbing ? 0 : doc.style.dampingTau;
  dampEmotionWeights(state.weights, state.targetWeights, safeDt, tau);
  if (tau <= 1e-5 || safeDt <= 0) {
    state.smirkWeight = state.targetSmirkWeight;
  } else {
    const a = 1 - Math.exp(-Math.max(0, safeDt) / tau);
    state.smirkWeight += (state.targetSmirkWeight - state.smirkWeight) * a;
  }
  const smirk = clamp01(state.smirkWeight);

  // Automatic procedural blink state machine
  if (doc.style.autoBlink && !input.scrubbing) {
    if (state.blinkTimer >= 0) {
      state.blinkTimer += safeDt;
      const p = state.blinkTimer / state.blinkDuration;
      if (p >= 1) {
        state.blinkTimer = -1;
        state.blinkValue = 0;
        const hash = Math.abs(Math.sin(state.time * 12.9898 + doc.style.seed) * 43758.5453) % 1;
        state.nextBlinkIn = 2.2 + hash * 3.0;
      } else {
        state.blinkValue = evaluateBlinkEnvelope(p);
      }
    } else {
      state.nextBlinkIn -= safeDt;
      if (state.nextBlinkIn <= 0) {
        state.blinkTimer = 0;
        state.blinkDuration = 0.15;
      }
    }
  } else {
    state.blinkValue = 0;
  }

  const w = state.weights;
  const partsOut = new Map<string, EvaluatedPartState>();
  const visMod = VISEME_MOD[input.viseme];
  const speechAmt = clamp01(input.speechStrength);

  for (const part of doc.parts) {
    const poses: FacePose[] = EMOTIONS.map((e) => resolvePartPose(part, e));

    // Blend transform channels according to semantic meaning
    let px = 0;
    let py = 0;
    let pvx = 0;
    let pvy = 0;
    let shx = 0;
    let shy = 0;
    let stretch = 0;
    let normalOffset = 0;
    let wrap = 0;
    let opacity = 0;
    let r = 0;
    let g = 0;
    let b = 0;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let cL = 0;
    let cR = 0;
    let cT = 0;
    let cB = 0;
    let cS = 0;
    let apOpen = 0;
    let apSlope = 0;
    let apCurve = 0;
    let wAmp = 0;
    let wFreq = 0;
    let wPhase = 0;
    let wThick = 0;
    let wGlitch = 0;
    let wDash = 0;
    let wArch = 0;
    let hasMouth = false;
    let mOpen = 0;
    let mLiftL = 0;
    let mLiftR = 0;
    let mWidth = 0;
    let mFull = 0;
    let mCupid = 0;
    let mArch = 0;
    let l0 = 0;
    let l1 = 0;
    let l2 = 0;
    let l3 = 0;
    let em0 = 0;
    let em1 = 0;
    let em2 = 0;
    let emStr = 0;
    let shadInf = 0;
    let minLight = 0;
    let rimStr = 0;
    let rimPow = 0;
    let rough = 0;
    let scan = 0;
    let gRefl = 0;

    const rotArr: number[] = new Array(EMOTION_COUNT);
    const sxArr: number[] = new Array(EMOTION_COUNT);
    const syArr: number[] = new Array(EMOTION_COUNT);
    const cage: CageOffsets = Array.from({ length: 16 }, () => [0, 0] as Vec2);
    const shapeScores = new Map<PrimitiveKind, number>();
    let bestLayerWeight = -1;
    let bestLayer = poses[0].layer;

    for (let i = 0; i < EMOTION_COUNT; i++) {
      const wi = w[i];
      const p = poses[i];
      rotArr[i] = p.transform.rotation;
      sxArr[i] = p.transform.scale[0];
      syArr[i] = p.transform.scale[1];
      if (wi <= 1e-6) continue;

      px += p.transform.position[0] * wi;
      py += p.transform.position[1] * wi;
      pvx += p.transform.pivot[0] * wi;
      pvy += p.transform.pivot[1] * wi;
      shx += p.transform.shear[0] * wi;
      shy += p.transform.shear[1] * wi;
      stretch += p.transform.stretch * wi;
      normalOffset += p.transform.normalOffset * wi;
      wrap += p.transform.wrap * wi;
      opacity += p.opacity * wi;

      r += p.tint[0] * wi;
      g += p.tint[1] * wi;
      b += p.tint[2] * wi;
      const sec = p.secondaryTint ?? p.tint;
      sr += sec[0] * wi;
      sg += sec[1] * wi;
      sb += sec[2] * wi;

      cL += p.crop.left * wi;
      cR += p.crop.right * wi;
      cT += p.crop.top * wi;
      cB += p.crop.bottom * wi;
      cS += p.crop.softness * wi;

      apOpen += p.aperture.openness * wi;
      apSlope += p.aperture.lidSlope * wi;
      apCurve += p.aperture.lidCurvature * wi;

      wAmp += p.waveform.amplitude * wi;
      wFreq += p.waveform.frequency * wi;
      wPhase += p.waveform.phase * wi;
      wThick += p.waveform.thickness * wi;
      wGlitch += p.waveform.glitch * wi;
      wDash += p.waveform.dash * wi;
      wArch += p.waveform.arch * wi;

      if (p.mouth) {
        hasMouth = true;
        mOpen += p.mouth.openness * wi;
        mLiftL += p.mouth.cornerLiftL * wi;
        mLiftR += p.mouth.cornerLiftR * wi;
        mWidth += p.mouth.width * wi;
        mFull += p.mouth.fullness * wi;
        mCupid += p.mouth.cupidBow * wi;
        mArch += p.mouth.curveArch * wi;
      }

      const lw = p.lighting.weights;
      l0 += lw[0] * wi;
      l1 += lw[1] * wi;
      l2 += lw[2] * wi;
      l3 += lw[3] * wi;
      em0 += p.lighting.emission[0] * wi;
      em1 += p.lighting.emission[1] * wi;
      em2 += p.lighting.emission[2] * wi;
      emStr += p.lighting.emissionStrength * wi;
      shadInf += p.lighting.shadowInfluence * wi;
      minLight += p.lighting.minimumLight * wi;
      rimStr += p.lighting.rimStrength * wi;
      rimPow += p.lighting.rimPower * wi;
      rough += p.lighting.roughness * wi;
      scan += p.lighting.scanlines * wi;
      gRefl += p.lighting.glassReflect * wi;

      for (let k = 0; k < 16; k++) {
        cage[k][0] += p.cageOffsets[k][0] * wi;
        cage[k][1] += p.cageOffsets[k][1] * wi;
      }

      const prim = p.primitiveId ?? part.primitive;
      shapeScores.set(prim, (shapeScores.get(prim) ?? 0) + wi);
      if (wi > bestLayerWeight) {
        bestLayerWeight = wi;
        bestLayer = p.layer;
      }
    }

    // Normalize lighting blend weights
    const lSum = l0 + l1 + l2 + l3;
    const invL = lSum > 1e-6 ? 1 / lSum : 1;

    const rotation = blendAngleDeg(rotArr, w);
    let sx = blendLogPositive(sxArr, w);
    let sy = blendLogPositive(syArr, w);

    // Optional area-preserving squash/stretch
    if (poses[0].transform.preserveArea && Math.abs(stretch) > 1e-5) {
      const k = Math.exp(stretch);
      sx *= k;
      sy /= k;
    } else if (Math.abs(stretch) > 1e-5) {
      sx *= Math.exp(stretch);
    }

    // Layer 2: Gaze offset
    px += input.gazeX * part.bindings.gazeX * 0.14;
    py += input.gazeY * part.bindings.gazeY * 0.10;

    // Layer 3: Subtle idle breath bob
    if (part.bindings.bob > 0) {
      py += Math.sin(state.time * 1.9) * part.bindings.bob * 0.015;
    }

    // Layer 4: Speech / visemes (mouths & talking visor waves)
    const sp = part.bindings.speech * speechAmt;
    let resolvedMouth: FaceMouthState | undefined;
    if (hasMouth) {
      resolvedMouth = {
        openness: clamp01(mOpen),
        cornerLiftL: mLiftL,
        cornerLiftR: mLiftR,
        width: Math.max(0.4, mWidth || 1.0),
        fullness: Math.max(0.3, mFull || 1.0),
        cupidBow: Math.max(0, mCupid),
        curveArch: mArch,
      };
      // Apply subtle asymmetric smirk override (one lifted corner, quiet smile arch)
      if (smirk > 1e-4 && part.role === 'mouth') {
        resolvedMouth.cornerLiftL += 0.04 * smirk;
        resolvedMouth.cornerLiftR += 0.68 * smirk;
        resolvedMouth.curveArch += 0.16 * smirk;
        resolvedMouth.width *= 1 + 0.06 * smirk;
      }
      if (sp > 1e-4) {
        const openAdd = visMod.open > 0 ? visMod.open * 0.65 * sp : visMod.open * 0.5 * sp;
        resolvedMouth.openness = clamp01(resolvedMouth.openness + openAdd);
        resolvedMouth.width = Math.max(0.45, Math.min(1.8, resolvedMouth.width * (1 + visMod.wide * 0.22 * sp)));
      }
    } else if (sp > 1e-4) {
      const scaleYAdd = Math.max(-0.55, visMod.open * 0.72 * sp);
      const scaleXAdd = visMod.wide * 0.25 * sp;
      sy = Math.max(0.18, sy * (1 + scaleYAdd));
      sx = Math.max(0.35, sx * (1 + scaleXAdd));
      if (part.primitive === 'waveLine') {
        wAmp = Math.max(wAmp, Math.abs(visMod.open) * 0.16 * sp);
      }
    }

    // Subtle composed smirk tweaks: slight lower-lid rise & minimal brow poise
    if (smirk > 1e-4) {
      if (part.role === 'eye_sclera') {
        apOpen = clamp01(apOpen - (part.id.endsWith('_r') ? 0.11 : 0.06) * smirk);
        py += 0.004 * smirk;
      } else if (part.role === 'brow') {
        py += (part.id.endsWith('_r') ? 0.020 : -0.006) * smirk;
        // minimal brow poise
      } else if (part.role === 'mouth') {
        py += 0.008 * smirk;
      }
    }

    // Layer 5: Multiplicative Blink & Wink (never reopens an already closed eye!)
    let wink = 0;
    if (part.bindings.winkSide === 'left') wink = clamp01(input.blinkLeft);
    else if (part.bindings.winkSide === 'right') wink = clamp01(input.blinkRight);
    else if (part.bindings.winkSide === 'both') wink = Math.max(clamp01(input.blinkLeft), clamp01(input.blinkRight));
    const autoB = state.blinkValue * part.bindings.blink;
    const totalClosure = 1 - (1 - autoB) * (1 - wink);
    const finalApertureOpen = clamp01(apOpen * (1 - totalClosure));

    // Resolve discrete shape with hysteresis
    const prevShape = state.activeShapes.get(part.id) ?? part.primitive;
    const resolvedShape = resolveShapeWithHysteresis(prevShape, shapeScores, 0.1);
    state.activeShapes.set(part.id, resolvedShape);

    partsOut.set(part.id, {
      partId: part.id,
      visible: part.visible,
      primitive: resolvedShape,
      transform: {
        position: [px, py],
        pivot: [pvx, pvy],
        rotation,
        scale: [sx, sy],
        shear: [shx, shy],
        stretch,
        preserveArea: poses[0].transform.preserveArea,
        mirrorX: poses[0].transform.mirrorX,
        mirrorY: poses[0].transform.mirrorY,
        normalOffset,
        wrap: clamp01(wrap),
      },
      finalScale: [sx, sy],
      opacity: clamp01(opacity),
      tint: [r, g, b],
      secondaryTint: [sr, sg, sb],
      crop: {
        left: clamp01(cL),
        right: clamp01(cR),
        top: clamp01(cT),
        bottom: clamp01(cB),
        softness: Math.max(0.001, cS),
      },
      cageOffsets: cage,
      aperture: {
        openness: finalApertureOpen,
        lidSlope: apSlope,
        lidCurvature: apCurve,
      },
      waveform: {
        amplitude: wAmp,
        frequency: wFreq,
        phase: wPhase + state.time * part.bindings.waveSpeed,
        thickness: Math.max(0.004, wThick),
        glitch: clamp01(wGlitch),
        dash: clamp01(wDash),
        arch: wArch,
        segments: poses[0].waveform.segments,
        roundCaps: poses[0].waveform.roundCaps,
      },
      mouth: resolvedMouth,
      layer: bestLayer,
      lighting: {
        weights: [l0 * invL, l1 * invL, l2 * invL, l3 * invL],
        emission: [em0, em1, em2],
        emissionStrength: Math.max(0, emStr),
        shadowInfluence: clamp01(shadInf),
        minimumLight: clamp01(minLight),
        rimStrength: Math.max(0, rimStr),
        rimPower: Math.max(0.25, rimPow),
        roughness: clamp01(rough),
        scanlines: clamp01(scan),
        glassReflect: Math.max(0, gRefl),
      },
      appliedBlink: totalClosure,
    });
  }

  const frame: EvaluatedFaceFrame = {
    time: state.time,
    weights: new Float32Array(w),
    blinkValue: state.blinkValue,
    parts: partsOut,
  };
  state.lastFrame = frame;
  return frame;
}

// ---------------------------------------------------------------------------
// Pure-TS 2D Geometry Builders (deformation-ready interior tessellation!)
// ---------------------------------------------------------------------------

export interface FaceGeometry2D {
  /** XY positions in face-domain units centered around [0,0], length = vertCount * 2. */
  positions: Float32Array;
  /** Local UV in [0,1]^2 matching the primitive bounds (never rebuilt per frame!). */
  localUV: Float32Array;
  /** Normalized cage UV in [0,1]^2 for 4x4 Bezier FFD. */
  cageUV: Float32Array;
  indices: Uint16Array;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
}

function finalizeRadialGrid(
  contourFn: (angle: number) => Vec2,
  segments: number,
  rings: number,
  centerY = 0,
): FaceGeometry2D {
  const seg = Math.max(8, segments);
  const rCount = Math.max(1, rings);
  const vertCount = 1 + rCount * seg;
  const positions = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  positions[0] = 0;
  positions[1] = centerY;
  minX = 0;
  maxX = 0;
  minY = centerY;
  maxY = centerY;

  // Precompute contour ring relative to (0, centerY)
  const ringPts: Vec2[] = [];
  for (let s = 0; s < seg; s++) {
    ringPts.push(contourFn((s / seg) * Math.PI * 2));
  }

  for (let ri = 1; ri <= rCount; ri++) {
    const t = ri / rCount;
    for (let s = 0; s < seg; s++) {
      const idx = 1 + (ri - 1) * seg + s;
      const x = ringPts[s][0] * t;
      const y = centerY + (ringPts[s][1] - centerY) * t;
      positions[idx * 2] = x;
      positions[idx * 2 + 1] = y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  // Center fan
  for (let s = 0; s < seg; s++) {
    const next = (s + 1) % seg;
    indices.push(0, 1 + s, 1 + next);
  }
  // Concentric quad rings
  for (let ri = 1; ri < rCount; ri++) {
    const inner = 1 + (ri - 1) * seg;
    const outer = 1 + ri * seg;
    for (let s = 0; s < seg; s++) {
      const next = (s + 1) % seg;
      indices.push(inner + s, outer + s, outer + next);
      indices.push(inner + s, outer + next, inner + next);
    }
  }

  const spanX = Math.max(1e-5, maxX - minX);
  const spanY = Math.max(1e-5, maxY - minY);
  const localUV = new Float32Array(vertCount * 2);
  const cageUV = new Float32Array(vertCount * 2);
  for (let i = 0; i < vertCount; i++) {
    const u = (positions[i * 2] - minX) / spanX;
    const v = (positions[i * 2 + 1] - minY) / spanY;
    localUV[i * 2] = u;
    localUV[i * 2 + 1] = v;
    cageUV[i * 2] = u;
    cageUV[i * 2 + 1] = v;
  }

  return {
    positions,
    localUV,
    cageUV,
    indices: new Uint16Array(indices),
    bounds: { minX, maxX, minY, maxY },
  };
}

function buildGridQuad(rx: number, ry: number, segX: number, segY: number): FaceGeometry2D {
  const nx = Math.max(2, segX);
  const ny = Math.max(2, segY);
  const vertCount = (nx + 1) * (ny + 1);
  const positions = new Float32Array(vertCount * 2);
  const localUV = new Float32Array(vertCount * 2);
  const cageUV = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let j = 0; j <= ny; j++) {
    const v = j / ny;
    const y = (v * 2 - 1) * ry;
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      const x = (u * 2 - 1) * rx;
      const idx = j * (nx + 1) + i;
      positions[idx * 2] = x;
      positions[idx * 2 + 1] = y;
      localUV[idx * 2] = u;
      localUV[idx * 2 + 1] = v;
      cageUV[idx * 2] = u;
      cageUV[idx * 2 + 1] = v;
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + 1;
      const c = a + (nx + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  return {
    positions,
    localUV,
    cageUV,
    indices: new Uint16Array(indices),
    bounds: { minX: -rx, maxX: rx, minY: -ry, maxY: ry },
  };
}

function buildRibbonStrip(
  centerPts: Vec2[],
  halfWidths: number[],
): FaceGeometry2D {
  const n = Math.max(2, centerPts.length);
  const vertCount = n * 2;
  const positions = new Float32Array(vertCount * 2);
  const localUV = new Float32Array(vertCount * 2);
  const cageUV = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < n; i++) {
    const p = centerPts[i];
    const prev = centerPts[Math.max(0, i - 1)];
    const next = centerPts[Math.min(n - 1, i + 1)];
    let tx = next[0] - prev[0];
    let ty = next[1] - prev[1];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    const nx = -ty;
    const ny = tx;
    const hw = halfWidths[i];

    const lx = p[0] + nx * hw;
    const ly = p[1] + ny * hw;
    const rx = p[0] - nx * hw;
    const ry = p[1] - ny * hw;
    positions[i * 4] = lx;
    positions[i * 4 + 1] = ly;
    positions[i * 4 + 2] = rx;
    positions[i * 4 + 3] = ry;

    const u = i / (n - 1);
    localUV[i * 4] = u;
    localUV[i * 4 + 1] = 1;
    localUV[i * 4 + 2] = u;
    localUV[i * 4 + 3] = 0;

    minX = Math.min(minX, lx, rx);
    maxX = Math.max(maxX, lx, rx);
    minY = Math.min(minY, ly, ry);
    maxY = Math.max(maxY, ly, ry);
  }

  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, d, a, d, c);
  }

  const spanX = Math.max(1e-5, maxX - minX);
  const spanY = Math.max(1e-5, maxY - minY);
  for (let i = 0; i < vertCount; i++) {
    cageUV[i * 2] = (positions[i * 2] - minX) / spanX;
    cageUV[i * 2 + 1] = (positions[i * 2 + 1] - minY) / spanY;
  }

  return {
    positions,
    localUV,
    cageUV,
    indices: new Uint16Array(indices),
    bounds: { minX, maxX, minY, maxY },
  };
}

/** Build a live procedural waveLine / digital-line ribbon mesh. */
export function buildWaveLineGeometry2D(
  rx: number,
  waveform: FaceWaveform,
): FaceGeometry2D {
  const seg = Math.max(6, Math.min(96, Math.floor(waveform.segments)));
  const pts: Vec2[] = [];
  const halfWidths: number[] = [];
  const halfT = Math.max(0.004, waveform.thickness * 0.5);

  for (let i = 0; i <= seg; i++) {
    const t = i / seg; // 0..1
    const u = t * 2 - 1; // -1..1
    const x = u * rx;
    // Soft arch parabola + sine wave + deterministic glitch step
    const archY = waveform.arch * (1 - u * u) * rx * 0.4;
    const sineY = Math.sin(u * Math.PI * waveform.frequency + waveform.phase) * waveform.amplitude;
    let glitchY = 0;
    if (waveform.glitch > 0.005) {
      const bucket = Math.floor(t * 11 + waveform.phase * 0.7);
      const h = Math.sin(bucket * 91.7 + waveform.phase * 3.1);
      glitchY = (h > 0.35 ? 1 : h < -0.35 ? -1 : 0) * waveform.glitch * waveform.amplitude * 1.4;
    }
    pts.push([x, archY + sineY + glitchY]);

    // Taper ends slightly if roundCaps
    let w = halfT;
    if (waveform.roundCaps) {
      const edge = Math.sin(t * Math.PI);
      w = halfT * Math.max(0.22, Math.pow(edge, 0.35));
    }
    halfWidths.push(w);
  }
  return buildRibbonStrip(pts, halfWidths);
}

/**
 * Shared canonical almond eye upper & lower lid curve evaluator (u in [0, 1] from inner -X to outer +X).
 * Guarantees sclera, aperture mask, upper lashline, and lower lid accent share the exact same contour!
 */
export function evaluateAlmondLidCurves(
  u: number,
  params: Pick<PrimitiveParams, 'rx' | 'ry' | 'upperArch' | 'lowerArch' | 'upperPeak' | 'innerDrop' | 'outerLift'>,
  openness = 1.0,
): { x: number; upperY: number; lowerY: number; closedY: number } {
  const clampedU = clamp01(u);
  const ca = clampedU * 2 - 1;
  const env = Math.pow(Math.max(0, 1 - ca * ca), 0.72);
  const cornerBlend = params.innerDrop * (1 - clampedU) + params.outerLift * clampedU;
  const peakShift = Math.exp(-Math.pow((clampedU - params.upperPeak) / 0.32, 2)) * 0.32;
  const openY = cornerBlend * params.ry + params.upperArch * (0.85 + peakShift) * env * params.ry;
  const lowerOpenY = cornerBlend * params.ry - params.lowerArch * env * params.ry;
  // Closed lashline gently bows slightly downward like a relaxed closed eyelid
  const closedY = cornerBlend * params.ry - params.lowerArch * 0.42 * env * params.ry;
  const op = clamp01(openness);
  return {
    x: ca * params.rx,
    upperY: closedY + (openY - closedY) * op,
    lowerY: closedY + (lowerOpenY - closedY) * op,
    closedY,
  };
}

/** Build a tapered upper eyeliner (with subtle sleek wing) or delicate lower lid sliver tracking the exact almond contour. */
export function buildAlmondLashGeometry2D(
  params: Pick<PrimitiveParams, 'rx' | 'ry' | 'upperArch' | 'lowerArch' | 'upperPeak' | 'innerDrop' | 'outerLift' | 'thickness' | 'segments'>,
  edge: 'upper' | 'lower',
  openness = 1.0,
): FaceGeometry2D {
  const seg = Math.max(16, params.segments);
  const pts: Vec2[] = [];
  const halfWidths: number[] = [];
  const baseT = Math.max(0.012, params.thickness * 0.5);

  if (edge === 'upper') {
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const sample = evaluateAlmondLidCurves(t, params, openness);
      pts.push([sample.x, sample.upperY + baseT * 0.36]);
      // R4 hierarchy: ultra-fine tear duct -> emphatic outer-third mass -> sharp crisp wing
      const innerFade = Math.pow(Math.min(1, t * 2.8), 1.35);
      const outerMass = 0.42 + 1.05 * Math.exp(-Math.pow((t - 0.78) / 0.28, 2));
      const wingTaper = 1 - 0.48 * Math.pow(Math.max(0, (t - 0.84) / 0.16), 1.5);
      halfWidths.push(Math.max(0.0025, baseT * innerFade * outerMass * wingTaper));
    }
    // Sharp graphic outward wing flick continuing from the outer third
    const outerPt = evaluateAlmondLidCurves(1, params, openness);
    const prevPt = evaluateAlmondLidCurves(0.90, params, openness);
    const wLen = params.rx * 0.28;
    const dx = outerPt.x - prevPt.x;
    const dy = (outerPt.upperY - prevPt.upperY) * 0.35 + (openness < 0.2 ? -0.003 : 0.010);
    const dLen = Math.hypot(dx, dy) || 1;
    const ux = dx / dLen;
    const uy = Math.max(-0.20, Math.min(0.48, dy / dLen + (openness > 0.25 ? 0.32 : 0.04)));
    pts.push([outerPt.x + ux * wLen * 0.52, outerPt.upperY + baseT * 0.38 + uy * wLen * 0.52]);
    halfWidths.push(baseT * 0.58);
    pts.push([outerPt.x + ux * wLen, outerPt.upperY + baseT * 0.44 + uy * wLen]);
    halfWidths.push(0.002);
  } else {
    // R4 hierarchy: break lower contour — delicate outer-third accent only, inner edge vanishes!
    for (let i = 0; i <= seg; i++) {
      const t = 0.54 + (i / seg) * 0.44;
      const sample = evaluateAlmondLidCurves(t, params, openness);
      pts.push([sample.x, sample.lowerY - baseT * 0.16]);
      const env = Math.sin((i / seg) * Math.PI);
      halfWidths.push(Math.max(0.0015, baseT * 0.30 * env));
    }
  }
  return buildRibbonStrip(pts, halfWidths);
}

export interface SharedMouthContours {
  seam: Vec2[];
  upperInner: Vec2[];
  lowerInner: Vec2[];
  upperOuter: Vec2[];
  lowerOuter: Vec2[];
  openness: number;
}

/**
 * Compute synchronized upper lip, lower lip, mouth interior, and parting seam
 * from ONE shared corner-to-corner parting curve.
 * When openness === 0, upperInner and lowerInner are identically coincident with seam!
 */
export function evaluateMouthContours(
  rx: number,
  ry: number,
  mouth: FaceMouthState,
  segments = 28,
): SharedMouthContours {
  const seg = Math.max(12, Math.min(64, Math.floor(segments)));
  const halfW = rx * Math.max(0.4, mouth.width);
  const full = Math.max(0.3, mouth.fullness);
  const open = clamp01(mouth.openness);
  const bow = Math.max(0, mouth.cupidBow);

  const seam: Vec2[] = [];
  const upperInner: Vec2[] = [];
  const lowerInner: Vec2[] = [];
  const upperOuter: Vec2[] = [];
  const lowerOuter: Vec2[] = [];

  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const u = t * 2 - 1; // -1 = viewer left, +1 = viewer right
    const absU = Math.abs(u);
    const x = u * halfW;

    // Asymmetric corner lift blends smoothly across center (0 at center, full at outer corners)
    const cornerW = Math.pow(absU, 1.85);
    const cornerLift = (u < 0 ? mouth.cornerLiftL : mouth.cornerLiftR) * cornerW * ry * 0.58;
    // Gentle mid-seam smile/frown curve
    const archY = mouth.curveArch * (u * u - 0.35) * ry * 0.34;
    // Subtle natural Cupid's dip at midline on the parting curve
    const midDip = -Math.exp(-Math.pow(u / 0.22, 2)) * 0.08 * bow * ry;
    const seamY = cornerLift + archY + midDip;

    // Smooth opening profile (zero at corners, maximum near center)
    const env = Math.pow(Math.max(0, 1 - u * u), 0.72);
    const gap = open * ry * 0.92 * env;
    const uInY = seamY + gap * 0.42;
    const lInY = seamY - gap * 0.58;

    // Upper lip outer contour: refined M-shaped Cupid's bow, tapering cleanly to corners
    const cupidDip = Math.exp(-Math.pow(u / 0.16, 2)) * bow * 0.26;
    const cupidLobe = Math.exp(-Math.pow((absU - 0.24) / 0.22, 2)) * bow * 0.24;
    const upperThick = env * ry * full * (0.52 + cupidLobe - cupidDip);
    // Lower lip outer contour: slightly fuller plush center, tapering cleanly to corners
    const lowerThick = env * ry * full * (0.68 + 0.10 * Math.exp(-Math.pow(u / 0.42, 2)));

    seam.push([x, seamY]);
    upperInner.push([x, uInY]);
    lowerInner.push([x, lInY]);
    upperOuter.push([x, uInY + Math.max(0, upperThick)]);
    lowerOuter.push([x, lInY - Math.max(0, lowerThick)]);
  }

  return { seam, upperInner, lowerInner, upperOuter, lowerOuter, openness: open };
}

function buildBandGeometry2D(topPts: Vec2[], bottomPts: Vec2[]): FaceGeometry2D {
  const n = Math.max(2, Math.min(topPts.length, bottomPts.length));
  const vertCount = n * 2;
  const positions = new Float32Array(vertCount * 2);
  const localUV = new Float32Array(vertCount * 2);
  const cageUV = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < n; i++) {
    const tp = topPts[i];
    const bp = bottomPts[i];
    positions[i * 4] = tp[0];
    positions[i * 4 + 1] = tp[1];
    positions[i * 4 + 2] = bp[0];
    positions[i * 4 + 3] = bp[1];
    const u = i / (n - 1);
    localUV[i * 4] = u;
    localUV[i * 4 + 1] = 1;
    localUV[i * 4 + 2] = u;
    localUV[i * 4 + 3] = 0;
    minX = Math.min(minX, tp[0], bp[0]);
    maxX = Math.max(maxX, tp[0], bp[0]);
    minY = Math.min(minY, tp[1], bp[1]);
    maxY = Math.max(maxY, tp[1], bp[1]);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, d, a, d, c);
  }
  const spanX = Math.max(1e-5, maxX - minX);
  const spanY = Math.max(1e-5, maxY - minY);
  for (let i = 0; i < vertCount; i++) {
    cageUV[i * 2] = (positions[i * 2] - minX) / spanX;
    cageUV[i * 2 + 1] = (positions[i * 2 + 1] - minY) / spanY;
  }
  return {
    positions,
    localUV,
    cageUV,
    indices: new Uint16Array(indices),
    bounds: { minX, maxX, minY, maxY },
  };
}

/** Build any synchronized layer of a shared-seam mouth from ONE FaceMouthState. */
export function buildSharedMouthLayer2D(
  rx: number,
  ry: number,
  mouth: FaceMouthState,
  layer: MouthLayer,
  segments = 28,
): FaceGeometry2D {
  const c = evaluateMouthContours(rx, ry, mouth, segments);
  switch (layer) {
    case 'upperLip':
      return buildBandGeometry2D(c.upperOuter, c.upperInner);
    case 'lowerLip':
      return buildBandGeometry2D(c.lowerInner, c.lowerOuter);
    case 'interior':
      return buildBandGeometry2D(c.upperInner, c.lowerInner);
    case 'seam': {
      // Razor-thin seam tucked strictly inside [0.04..0.96] of the shared parting curve
      const start = 1;
      const end = c.seam.length - 1;
      const subPts = c.seam.slice(start, end);
      const subW = subPts.map((_, idx) => {
        const t = idx / Math.max(1, subPts.length - 1);
        const taper = Math.sin(t * Math.PI);
        return Math.max(0.0018, ry * 0.055 * Math.pow(taper, 0.55));
      });
      return buildRibbonStrip(subPts, subW);
    }
    case 'highlight': {
      // Restrained soft gloss ellipse seated cleanly inside the lower lip body (never stretches into open mouth!)
      const midIdx = Math.floor(c.lowerInner.length / 2);
      const lipThick = Math.abs(c.lowerInner[midIdx][1] - c.lowerOuter[midIdx][1]);
      const cy = (c.lowerInner[midIdx][1] + c.lowerOuter[midIdx][1]) * 0.5;
      const halfH = Math.max(0.003, Math.min(lipThick * 0.22, ry * 0.14));
      const halfW = rx * mouth.width * 0.30;
      return finalizeRadialGrid((a) => [Math.cos(a) * halfW, cy + Math.sin(a) * halfH], 16, 2, cy);
    }
    case 'full':
    default:
      return buildBandGeometry2D(c.upperOuter, c.lowerOuter);
  }
}

/** Generate clean deformation-ready 2D geometry for any primitive kind. */
export function buildPrimitiveGeometry2D(
  kind: PrimitiveKind,
  params: PrimitiveParams,
  waveform?: FaceWaveform,
  mouth?: FaceMouthState,
): FaceGeometry2D {
  const { rx, ry, segments, rings } = params;

  switch (kind) {
    case 'rect':
    case 'roundedRect':
      return buildGridQuad(rx, ry, Math.max(4, Math.floor(segments / 2)), Math.max(3, rings + 2));

    case 'ellipse':
      return finalizeRadialGrid((a) => [Math.cos(a) * rx, Math.sin(a) * ry], segments, rings);

    case 'diamond':
      return finalizeRadialGrid((a) => {
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const denom = Math.abs(ca) + Math.abs(sa) || 1;
        return [(ca / denom) * rx, (sa / denom) * ry];
      }, Math.max(16, segments), rings);

    case 'heart':
      return finalizeRadialGrid((a) => {
        const s = Math.sin(a);
        const x = 16 * s * s * s;
        const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
        return [(x / 16) * rx, ((y + 2) / 16) * ry];
      }, Math.max(24, segments), rings);

    case 'star': {
      const pts = Math.max(3, params.points);
      const inner = params.innerRatio * 0.68;
      return finalizeRadialGrid((a) => {
        const period = (Math.PI * 2) / pts;
        const mod = ((a % period) + period) % period;
        const t = Math.abs(mod / (period * 0.5) - 1);
        const r = inner + (1 - inner) * t;
        return [Math.cos(a + Math.PI / 2) * r * rx, Math.sin(a + Math.PI / 2) * r * ry];
      }, Math.max(pts * 4, segments), rings);
    }

    case 'cross': {
      const arm = Math.max(0.18, params.innerRatio * 0.42);
      return finalizeRadialGrid((a) => {
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const ax = Math.abs(ca);
        const ay = Math.abs(sa);
        let r = 1;
        if (ax > arm && ay > arm) {
          r = Math.min(arm / ax, arm / ay);
        } else {
          r = 1 / Math.max(ax, ay, 1e-4);
          r = Math.min(r, 1.0);
        }
        return [ca * r * rx, sa * r * ry];
      }, Math.max(24, segments), rings);
    }

    case 'crescent': {
      const seg = Math.max(16, segments);
      const pts: Vec2[] = [];
      const halfWidths: number[] = [];
      for (let i = 0; i <= seg; i++) {
        const t = i / seg;
        const u = t * 2 - 1;
        const x = u * rx;
        const y = -Math.sin(t * Math.PI) * ry * 0.65;
        pts.push([x, y]);
        halfWidths.push(Math.max(0.005, Math.sin(t * Math.PI) * ry * 0.45));
      }
      return buildRibbonStrip(pts, halfWidths);
    }

    case 'almond': {
      // Stylized anime / comic-noir eye contour derived from evaluateAlmondLidCurves
      const { segments, rings } = params;
      return finalizeRadialGrid((a) => {
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const u = (ca + 1) * 0.5; // 0 = inner, 1 = outer
        const sample = evaluateAlmondLidCurves(u, params, 1.0);
        return [sample.x, sa >= 0 ? sample.upperY : sample.lowerY];
      }, Math.max(28, segments), Math.max(2, rings));
    }

    case 'browArc': {
      if (params.lidEdge === 'upper' || params.lidEdge === 'lower') {
        return buildAlmondLashGeometry2D(params, params.lidEdge, 1.0);
      }
      const seg = Math.max(12, segments);
      const pts: Vec2[] = [];
      const halfWidths: number[] = [];
      const tMax = params.thickness * 0.5;
      for (let i = 0; i <= seg; i++) {
        const t = i / seg;
        const u = t * 2 - 1;
        const x = u * rx;
        const peak = Math.exp(-Math.pow((t - params.upperPeak) / 0.36, 2));
        const y = (peak * params.upperArch - 0.15 * u * u) * ry;
        pts.push([x, y]);
        // Slightly fuller inner brow, razor-tapered outer tail
        const taper = (1 - 0.65 * Math.pow(t, 1.8)) * Math.sin(Math.min(1, t * 4) * (Math.PI / 2));
        halfWidths.push(Math.max(0.004, tMax * taper));
      }
      return buildRibbonStrip(pts, halfWidths);
    }

    case 'lipShape': {
      if (params.mouthLayer) {
        return buildSharedMouthLayer2D(
          rx,
          ry,
          mouth ?? createDefaultMouthState({ cupidBow: params.cupidBow }),
          params.mouthLayer,
          segments,
        );
      }
      const seg = Math.max(20, segments);
      const { upperArch, lowerArch, cupidBow } = params;
      return finalizeRadialGrid((a) => {
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const env = Math.pow(Math.max(0, 1 - ca * ca), 0.68);
        const cornerLift = ca * ca * params.outerLift * ry;
        let y: number;
        if (sa >= 0) {
          // Subtle M-shaped cupid bow notch at center
          const dip = Math.exp(-Math.pow(ca / 0.18, 2)) * cupidBow * 0.28;
          const lobe = Math.exp(-Math.pow((Math.abs(ca) - 0.24) / 0.22, 2)) * cupidBow * 0.24;
          y = cornerLift + env * (upperArch + lobe - dip) * ry;
        } else {
          y = cornerLift - env * lowerArch * ry;
        }
        return [ca * rx, y];
      }, seg, Math.max(2, rings));
    }

    case 'noseShadow': {
      // Minimalist R4 directional wedge shadow on the side of the nose tip (zero horizontal bar!)
      const poly: Vec2[] = [
        [rx * 0.10, ry * 0.92],
        [rx * 0.62, ry * 0.18],
        [rx * 0.42, -ry * 0.62],
        [-rx * 0.08, -ry * 0.88],
        [rx * 0.08, -ry * 0.22],
      ];
      return buildPolygonGeometry2D(poly, rings);
    }

    case 'ring': {
      const seg = Math.max(20, segments);
      const ir = params.innerRatio;
      const vertCount = seg * 2;
      const positions = new Float32Array(vertCount * 2);
      const localUV = new Float32Array(vertCount * 2);
      const cageUV = new Float32Array(vertCount * 2);
      const indices: number[] = [];

      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const ox = ca * rx;
        const oy = sa * ry;
        const ix = ca * rx * ir;
        const iy = sa * ry * ir;
        positions[i * 4] = ox;
        positions[i * 4 + 1] = oy;
        positions[i * 4 + 2] = ix;
        positions[i * 4 + 3] = iy;
        const ou = ca * 0.5 + 0.5;
        const ov = sa * 0.5 + 0.5;
        const iu = ca * ir * 0.5 + 0.5;
        const iv = sa * ir * 0.5 + 0.5;
        localUV[i * 4] = ou;
        localUV[i * 4 + 1] = ov;
        localUV[i * 4 + 2] = iu;
        localUV[i * 4 + 3] = iv;
        cageUV[i * 4] = ou;
        cageUV[i * 4 + 1] = ov;
        cageUV[i * 4 + 2] = iu;
        cageUV[i * 4 + 3] = iv;

        const next = (i + 1) % seg;
        const a0 = i * 2;
        const b0 = a0 + 1;
        const a1 = next * 2;
        const b1 = a1 + 1;
        indices.push(a0, a1, b1, a0, b1, b0);
      }
      return {
        positions,
        localUV,
        cageUV,
        indices: new Uint16Array(indices),
        bounds: { minX: -rx, maxX: rx, minY: -ry, maxY: ry },
      };
    }

    case 'waveLine':
      return buildWaveLineGeometry2D(
        rx,
        waveform ?? {
          amplitude: 0.06,
          frequency: 2,
          phase: 0,
          thickness: Math.max(0.02, params.thickness * 0.28),
          glitch: 0,
          dash: 0,
          arch: 0,
          segments: Math.max(16, segments),
          roundCaps: true,
        },
      );

    case 'polygon': {
      const verts = params.vertices && params.vertices.length >= 3
        ? params.vertices
        : [[-rx, -ry], [rx, -ry], [0, ry]] as Vec2[];
      return buildPolygonGeometry2D(verts, rings);
    }
  }
}

function buildPolygonGeometry2D(verts: readonly Vec2[], rings = 2): FaceGeometry2D {
  const n = verts.length;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    cx += verts[i][0];
    cy += verts[i][1];
  }
  cx /= n;
  cy /= n;

  const rCount = Math.max(1, rings);
  const vertCount = 1 + rCount * n;
  const positions = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  positions[0] = cx;
  positions[1] = cy;
  let minX = cx;
  let maxX = cx;
  let minY = cy;
  let maxY = cy;

  for (let ri = 1; ri <= rCount; ri++) {
    const t = ri / rCount;
    for (let i = 0; i < n; i++) {
      const idx = 1 + (ri - 1) * n + i;
      const x = cx + (verts[i][0] - cx) * t;
      const y = cy + (verts[i][1] - cy) * t;
      positions[idx * 2] = x;
      positions[idx * 2 + 1] = y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  for (let i = 0; i < n; i++) {
    indices.push(0, 1 + i, 1 + ((i + 1) % n));
  }
  for (let ri = 1; ri < rCount; ri++) {
    const inner = 1 + (ri - 1) * n;
    const outer = 1 + ri * n;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      indices.push(inner + i, outer + i, outer + next, inner + i, outer + next, inner + next);
    }
  }

  const spanX = Math.max(1e-5, maxX - minX);
  const spanY = Math.max(1e-5, maxY - minY);
  const localUV = new Float32Array(vertCount * 2);
  const cageUV = new Float32Array(vertCount * 2);
  for (let i = 0; i < vertCount; i++) {
    const u = (positions[i * 2] - minX) / spanX;
    const v = (positions[i * 2 + 1] - minY) / spanY;
    localUV[i * 2] = u;
    localUV[i * 2 + 1] = v;
    cageUV[i * 2] = u;
    cageUV[i * 2 + 1] = v;
  }
  return {
    positions,
    localUV,
    cageUV,
    indices: new Uint16Array(indices),
    bounds: { minX, maxX, minY, maxY },
  };
}
