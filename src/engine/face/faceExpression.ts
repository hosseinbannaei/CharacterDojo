import type { ProceduralEyeUnit, ProceduralFaceConfig } from './proceduralFaceSchema';

export interface FaceExpressionState {
  /** Left eye (-X) blink amount: 0 = open, 1 = closed. */
  blinkL: number;
  /** Right eye (+X) blink amount: 0 = open, 1 = closed. */
  blinkR: number;
  /** Restrained horizontal gaze [-1, 1] (+X = viewer's right / character's left). */
  gazeX: number;
  /** Restrained vertical gaze [-1, 1] (+Y = up). */
  gazeY: number;
  /** Optional temporary restrained expression weight [0, 1] (subtle brow lift + asymmetric smile). */
  expression?: number;
}

export const NEUTRAL_FACE_EXPRESSION: Readonly<FaceExpressionState> = Object.freeze({
  blinkL: 0,
  blinkR: 0,
  gazeX: 0,
  gazeY: 0,
  expression: 0,
});

export interface RestrainedBrowDeltas {
  left: { yOffset: number; arch: number; tilt: number };
  right: { yOffset: number; arch: number; tilt: number };
}

export interface RestrainedSmileDeltas {
  leftWidthScale: number;
  rightWidthScale: number;
  leftCornerLift: number;
  rightCornerLift: number;
  centerDrop: number;
  highlightShiftX: number;
  highlightShiftY: number;
}

/**
 * Compute subtle, composed brow deltas for Midnight Duchess's mature gothic character:
 * a gentle asymmetric lift / poised interest with no cartoonish arch exaggeration.
 */
export function getRestrainedBrowDeltas(weight: number): RestrainedBrowDeltas {
  const e = clamp01(weight);
  return {
    left: {
      yOffset: 0.0012 * e,
      arch: 0.0014 * e,
      tilt: 1.4 * e,
    },
    right: {
      yOffset: 0.0003 * e,
      arch: 0.0005 * e,
      tilt: 0.4 * e,
    },
  };
}

/**
 * Compute restrained, slightly asymmetric smile deltas preserving upper/lower lip
 * proportions and gothic palette. Viewer's right (+X) lifts slightly more to pair
 * diagonally with the subtle left (-X) brow lift.
 */
export function getRestrainedSmileDeltas(weight: number): RestrainedSmileDeltas {
  const e = clamp01(weight);
  return {
    leftWidthScale: 1 + 0.025 * e,
    rightWidthScale: 1 + 0.055 * e,
    leftCornerLift: 0.0009 * e,
    rightCornerLift: 0.0024 * e,
    centerDrop: -0.0002 * e,
    highlightShiftX: 0.0005 * e,
    highlightShiftY: 0.0001 * e,
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function clampSigned(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-1, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function clampFaceExpressionState(
  state: Partial<FaceExpressionState> = {},
): FaceExpressionState {
  return {
    blinkL: clamp01(state.blinkL ?? 0),
    blinkR: clamp01(state.blinkR ?? 0),
    gazeX: clampSigned(state.gazeX ?? 0),
    gazeY: clampSigned(state.gazeY ?? 0),
    expression: clamp01(state.expression ?? 0),
  };
}

/**
 * Determine whether a face config should run idle blink/gaze/expression animation.
 * Symbolic presets remain static unless explicitly opted in.
 */
export function shouldAnimateProceduralFace(
  config: ProceduralFaceConfig,
  animateSymbolic = false,
): boolean {
  const hasAnimatableFeature =
    config.eyes.length > 0 || config.eyebrows.enabled || config.lips.enabled;
  if (!hasAnimatableFeature) return false;
  if (config.presetId.startsWith('symbolic_')) return Boolean(animateSymbolic);
  return true;
}

/**
 * Resolve the blink amount [0..1] for an arbitrary eye unit (supports 0, 1, 2, 3+ eyes).
 */
export function getEyeBlinkAmount(
  eye: ProceduralEyeUnit,
  _index: number,
  totalEyes: number,
  expression: FaceExpressionState,
): number {
  if (eye.x < -1e-4) return clamp01(expression.blinkL);
  if (eye.x > 1e-4) return clamp01(expression.blinkR);
  // Centered eye: single-eye cyclops blinks with either channel;
  // multi-eye forehead third eye blinks only on full two-eye blink (stays open on wink).
  if (totalEyes <= 1) {
    return Math.max(clamp01(expression.blinkL), clamp01(expression.blinkR));
  }
  return Math.min(clamp01(expression.blinkL), clamp01(expression.blinkR));
}

/**
 * Deterministic idle blink + restrained lateral gaze timeline for a given `time` in seconds.
 * - Blink: 3.6s cycle, ~0.07s close, ~0.03s closed hold, ~0.11s open (matches research timing).
 * - Gaze: smooth restrained saccades between center and subtle left/right glances.
 */
export function evaluateAutoLifeExpression(timeSeconds: number): FaceExpressionState {
  const t = Math.max(0, Number.isFinite(timeSeconds) ? timeSeconds : 0);

  // Blink cycle (3.6s period, first blink at t = 1.2s)
  const blinkPeriod = 3.6;
  const blinkPhase = (t + 2.4) % blinkPeriod;
  let blink = 0;
  if (blinkPhase < 0.075) {
    blink = smoothstep(0, 0.075, blinkPhase);
  } else if (blinkPhase < 0.105) {
    blink = 1;
  } else if (blinkPhase < 0.215) {
    blink = 1 - smoothstep(0.105, 0.215, blinkPhase);
  }

  // Subtle restrained lateral gaze (10.0s cycle)
  const gazePeriod = 10.0;
  const gp = t % gazePeriod;
  let gazeX = 0;
  let gazeY = 0;
  if (gp >= 2.0 && gp < 4.5) {
    const enter = smoothstep(2.0, 2.22, gp);
    const exit = 1 - smoothstep(4.2, 4.5, gp);
    gazeX = 0.65 * Math.min(enter, exit);
    gazeY = 0.08 * Math.min(enter, exit);
  } else if (gp >= 6.0 && gp < 8.6) {
    const enter = smoothstep(6.0, 6.22, gp);
    const exit = 1 - smoothstep(8.3, 8.6, gp);
    gazeX = -0.60 * Math.min(enter, exit);
    gazeY = -0.05 * Math.min(enter, exit);
  }

  return {
    blinkL: blink,
    blinkR: blink,
    gazeX,
    gazeY,
    expression: 0,
  };
}

export class FaceExpressionController {
  private state: FaceExpressionState = { ...NEUTRAL_FACE_EXPRESSION };
  private elapsed = 0;
  private paused = false;
  private manualOverride = false;
  private expressionOverlay = 0;
  private dirty = true;

  getState(): Readonly<FaceExpressionState> {
    return this.state;
  }

  getElapsedTime(): number {
    return this.elapsed;
  }

  getExpressionWeight(): number {
    return this.expressionOverlay;
  }

  isPaused(): boolean {
    return this.paused;
  }

  isManualOverride(): boolean {
    return this.manualOverride;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  setTime(timeSeconds: number): void {
    this.manualOverride = false;
    this.elapsed = Math.max(0, Number.isFinite(timeSeconds) ? timeSeconds : 0);
    const auto = evaluateAutoLifeExpression(this.elapsed);
    this.applyState({ ...auto, expression: this.expressionOverlay });
  }

  /**
   * Non-destructive restrained expression channel [0, 1].
   * Does NOT enable manualOverride, so auto-blink and gaze continue running.
   */
  setExpressionWeight(weight: number): void {
    const nextWeight = clamp01(weight);
    this.expressionOverlay = nextWeight;
    this.applyState({
      ...this.state,
      expression: nextWeight,
    });
  }

  setExpression(partial: Partial<FaceExpressionState>): void {
    this.manualOverride = true;
    this.applyState(
      clampFaceExpressionState({
        ...this.state,
        ...partial,
      }),
    );
  }

  reset(): void {
    this.manualOverride = false;
    this.elapsed = 0;
    this.expressionOverlay = 0;
    this.applyState(NEUTRAL_FACE_EXPRESSION);
  }

  step(dt: number): boolean {
    if (this.paused || this.manualOverride) return this.consumeDirty();
    if (!Number.isFinite(dt) || dt <= 0) return this.consumeDirty();
    this.elapsed += dt;
    const auto = evaluateAutoLifeExpression(this.elapsed);
    this.applyState({ ...auto, expression: this.expressionOverlay });
    return this.consumeDirty();
  }

  consumeDirty(): boolean {
    const wasDirty = this.dirty;
    this.dirty = false;
    return wasDirty;
  }

  private applyState(next: FaceExpressionState): void {
    const nextExpr = next.expression ?? 0;
    const prevExpr = this.state.expression ?? 0;
    if (
      Math.abs(next.blinkL - this.state.blinkL) > 1e-5 ||
      Math.abs(next.blinkR - this.state.blinkR) > 1e-5 ||
      Math.abs(next.gazeX - this.state.gazeX) > 1e-5 ||
      Math.abs(next.gazeY - this.state.gazeY) > 1e-5 ||
      Math.abs(nextExpr - prevExpr) > 1e-5
    ) {
      this.state = next;
      this.dirty = true;
    }
  }
}
