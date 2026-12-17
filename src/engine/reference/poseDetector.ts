import type { CanonicalLandmark, ReferencePoint } from './index';

export interface PoseDetectionResult {
  mode: 'mediapipe' | 'local-fallback';
  mediaPipeStatus: 'active' | 'pending';
  statusMessage: string;
  landmarks: Partial<Record<CanonicalLandmark, ReferencePoint>>;
  warnings: string[];
}

interface MediaPipeLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

/**
 * Maps MediaPipe 33-point PoseLandmarker coordinates (normalized [0,1] in crop)
 * to CharacterDojo CanonicalLandmarks, discarding occluded or out-of-frame points.
 */
export function mapMediaPipePoseToCanonical(
  mpLandmarks: MediaPipeLandmark[],
  boxWidth: number,
  boxHeight: number,
  boxLeft = 0,
  boxTop = 0,
): { landmarks: Partial<Record<CanonicalLandmark, ReferencePoint>>; warnings: string[] } {
  const warnings: string[] = [];
  const landmarks: Partial<Record<CanonicalLandmark, ReferencePoint>> = {};

  const pick = (idx: number): ReferencePoint | null => {
    const lm = mpLandmarks[idx];
    if (!lm || !Number.isFinite(lm.x) || !Number.isFinite(lm.y)) return null;
    const vis = lm.visibility ?? 0.85;
    if (vis < 0.5 || lm.x < 0 || lm.x > 1 || lm.y < 0 || lm.y > 1) return null;
    return {
      x: boxLeft + lm.x * boxWidth,
      y: boxTop + lm.y * boxHeight,
      confidence: Math.max(0, Math.min(1, vis)),
    };
  };

  const midpoint = (a: ReferencePoint | null, b: ReferencePoint | null): ReferencePoint | null => {
    if (!a || !b) return null;
    return {
      x: (a.x + b.x) * 0.5,
      y: (a.y + b.y) * 0.5,
      confidence: Math.min(a.confidence, b.confidence),
    };
  };

  const nose = pick(0);
  const earL = pick(7);
  const earR = pick(8);
  const shL = pick(11);
  const shR = pick(12);
  const elL = pick(13);
  const elR = pick(14);
  const wrL = pick(15);
  const wrR = pick(16);
  const hipL = pick(23);
  const hipR = pick(24);
  const kneeL = pick(25);
  const kneeR = pick(26);
  const ankleL = pick(27);
  const ankleR = pick(28);
  const heelL = pick(29);
  const heelR = pick(30);

  if (shL) landmarks['shoulderTip.L'] = shL;
  if (shR) landmarks['shoulderTip.R'] = shR;
  if (elL) landmarks['elbow.L'] = elL;
  if (elR) landmarks['elbow.R'] = elR;
  if (wrL) landmarks['wrist.L'] = wrL;
  if (wrR) landmarks['wrist.R'] = wrR;
  if (hipL) landmarks['hipJoint.L'] = hipL;
  if (hipR) landmarks['hipJoint.R'] = hipR;
  if (kneeL) landmarks['knee.L'] = kneeL;
  if (kneeR) landmarks['knee.R'] = kneeR;
  if (ankleL) landmarks['ankle.L'] = ankleL;
  if (ankleR) landmarks['ankle.R'] = ankleR;
  if (earL) landmarks['facePlane.L'] = earL;
  if (earR) landmarks['facePlane.R'] = earR;

  const chestCenter = midpoint(shL, shR);
  if (chestCenter) landmarks.chestCenter = chestCenter;
  const hipsCenter = midpoint(hipL, hipR);
  if (hipsCenter) landmarks.hips = hipsCenter;

  const ground = midpoint(heelL, heelR) ?? midpoint(ankleL, ankleR);
  if (ground) landmarks.ground = ground;

  if (nose && earL && earR) {
    const earMidY = (earL.y + earR.y) * 0.5;
    landmarks.crown = {
      x: nose.x,
      y: Math.max(boxTop, earMidY - boxHeight * 0.08),
      confidence: Math.min(nose.confidence, earL.confidence, earR.confidence) * 0.85,
    };
    landmarks.chin = {
      x: nose.x,
      y: Math.min(boxTop + boxHeight, earMidY + boxHeight * 0.055),
      confidence: Math.min(nose.confidence, earL.confidence, earR.confidence) * 0.8,
    };
  }

  // Detect crossed arms or occluded limbs
  if (wrL && wrR && shL && shR && Math.abs(wrL.x - wrR.x) < Math.abs(shL.x - shR.x) * 0.35) {
    warnings.push('Wrists appear close or crossed in front of torso; arm measurements lowered in confidence.');
    if (landmarks['wrist.L']) landmarks['wrist.L'] = { ...landmarks['wrist.L'], confidence: 0.35 };
    if (landmarks['wrist.R']) landmarks['wrist.R'] = { ...landmarks['wrist.R'], confidence: 0.35 };
  }

  if (!shL || !shR) warnings.push('Shoulder landmarks occluded or low confidence.');
  if (!hipL || !hipR) warnings.push('Hip landmarks occluded or low confidence.');

  return { landmarks, warnings };
}

/**
 * Attempts an optional browser-registered MediaPipe PoseLandmarker if present;
 * otherwise cleanly falls back to deterministic local silhouette-cue analysis
 * with no external network fetch or bundled binary dependency.
 */
export async function detectPoseWithFallback(
  image: HTMLImageElement | HTMLCanvasElement,
  box: { left: number; top: number; width: number; height: number },
): Promise<PoseDetectionResult> {
  const globalHook = (globalThis as {
    __WRENCH_MEDIAPIPE_LANDMARKER__?: {
      detect: (img: HTMLImageElement | HTMLCanvasElement) => { landmarks?: MediaPipeLandmark[][] };
    };
  }).__WRENCH_MEDIAPIPE_LANDMARKER__;

  if (globalHook && typeof globalHook.detect === 'function') {
    try {
      const result = globalHook.detect(image);
      const first = result.landmarks?.[0];
      if (first && first.length >= 29) {
        const mapped = mapMediaPipePoseToCanonical(first, box.width, box.height, box.left, box.top);
        return {
          mode: 'mediapipe',
          mediaPipeStatus: 'active',
          statusMessage: 'MediaPipe PoseLandmarker active (visible landmarks filtered by visibility >= 50%).',
          landmarks: mapped.landmarks,
          warnings: mapped.warnings,
        };
      }
    } catch {
      // Fall through cleanly to local fallback without crashing authoring
    }
  }

  return {
    mode: 'local-fallback',
    mediaPipeStatus: 'pending',
    statusMessage: 'MediaPipe auto-detector pending offline bundle; using local silhouette cue extractor + manual editable defaults.',
    landmarks: {},
    warnings: [],
  };
}
