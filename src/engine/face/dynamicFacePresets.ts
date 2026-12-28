import { buildFFDMacro } from './dynamicFaceCore';
import {
  createDefaultAperture,
  createDefaultCrop,
  createDefaultLighting,
  createDefaultMouthState,
  createDefaultPose,
  createDefaultTransform,
  createDefaultWaveform,
  FaceDocumentSchema,
  type FaceDocument,
  type FacePart,
  type FacePoseOverride,
  type Vec3,
} from './dynamicFaceSchema';

/**
 * Five radically distinct reference presets driven by the EXACT same
 * FaceDocument schema, runtime evaluator, and GLSL shader renderer:
 *
 * 1. vesper_comic  — Stylized comic-noir face tuned to blender_head_generic
 * 2. cyber_visor   — Fixed glossy glass visor shell + internal emissive digital eyes & wave mouth
 * 3. eldritch_ten  — 10 luminous eyes via repeat modifier + giant grin, zero nose
 * 4. glass_circles — Floating translucent squishable glass circles + cropped gaze orbs
 * 5. mono_wave     — Minimalist single digital/wave cyclops line + glitch angry + ring surprise
 */

function litUnlit(base = 0.85, toon = 0.15, emission: Vec3 = [0, 0, 0], emissionStrength = 0) {
  return createDefaultLighting({
    weights: [base, toon, Math.max(0, 1 - base - toon), 0],
    emission,
    emissionStrength,
    shadowInfluence: 0.2,
    minimumLight: 0.78,
  });
}

function litEmissive(color: Vec3, strength: number, scanlines = 0) {
  return createDefaultLighting({
    weights: [1, 0, 0, 0],
    emission: color,
    emissionStrength: strength,
    shadowInfluence: 0,
    minimumLight: 1.0,
    scanlines,
  });
}

function litGlass(reflect = 1.15, scanlines = 0.2) {
  return createDefaultLighting({
    weights: [0.1, 0.0, 0.05, 0.85],
    emission: [0, 0, 0],
    emissionStrength: 0,
    shadowInfluence: 0.1,
    minimumLight: 0.65,
    rimStrength: 0.45,
    rimPower: 2.2,
    roughness: 0.1,
    scanlines,
    glassReflect: reflect,
  });
}

function poseOv(partial: FacePoseOverride): FacePoseOverride {
  return partial;
}

// ---------------------------------------------------------------------------
// 1. VESPER COMIC-NOIR (exact measured landmarks on blender_head_generic/planar)
//    Canonical eye/brow runs inner (-X) -> outer (+X); left eye mirrors across X=0
//    AFTER identical rotation so both sides match to sub-pixel precision.
// ---------------------------------------------------------------------------
function makeVesperEyeGroup(
  side: -1 | 1,
  variant: 'study_a' | 'study_b' = 'study_b',
): FacePart[] {
  const s = side; // -1 = viewer left, +1 = viewer right
  const tag = side < 0 ? 'l' : 'r';
  const cx = s * 0.455; // headX = ±0.030m (centered in measured eye socket 0.020..0.043)
  const cy = 0.272;     // headY = -0.0044m (centered in measured eye socket)
  const maskId = `vesper_ap_${tag}`;
  const isLeft = side < 0; // Right eye (+X) is canonical; left eye (-X) mirrors across midline!
  const winkSide = side < 0 ? 'left' : 'right';

  // R4: long narrow sleek wedge with subtle upward outer wing
  const isA = variant === 'study_a';
  const neutralRot = isA ? 3.0 : 2.2;
  const scleraId = `vesper_sclera_${tag}`;
  const eyeParams = {
    rx: isA ? 0.236 : 0.244,
    ry: isA ? 0.072 : 0.104,
    cornerRadius: 0.02,
    innerRatio: 0.6,
    points: 5,
    upperArch: isA ? 0.78 : 0.90,
    lowerArch: isA ? 0.48 : 0.68,
    upperPeak: isA ? 0.48 : 0.50,
    innerDrop: -0.16,
    outerLift: isA ? 0.22 : 0.12,
    thickness: 0.18,
    cupidBow: 0.8,
    gradient: true,
    segments: 32,
    rings: 3,
  };

  const sclera: FacePart = {
    id: scleraId,
    name: `Eye Sclera (${tag.toUpperCase()})`,
    role: 'eye_sclera',
    visible: true,
    primitive: 'almond',
    primitiveParams: eyeParams,
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [{ maskId, operation: 'intersect' }],
    bindings: { blink: 1.0, winkSide, gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: neutralRot, normalOffset: 0.0014 }),
        // Warm shadow-tinted sclera (never stark screaming white wedges!)
        tint: isA ? [0.90, 0.85, 0.83] : [0.91, 0.88, 0.89],
        secondaryTint: isA ? [0.74, 0.64, 0.65] : [0.60, 0.50, 0.57],
        aperture: createDefaultAperture({
          openness: isA ? 0.82 : 0.90,
          lidSlope: 0.0,
          lidCurvature: 0.24,
        }),
        layer: 1,
        lighting: isA ? litUnlit(0.70, 0.30) : litUnlit(0.75, 0.25),
      }),
      happy: poseOv({
        transform: { position: [cx, cy + 0.010], scale: [1.04, 0.88], rotation: 5.5 },
        aperture: { openness: 0.56 },
      }),
      sad: poseOv({
        transform: { position: [cx, cy - 0.014], rotation: -7.0, scale: [0.98, 0.94] },
        aperture: { openness: 0.66 },
      }),
      angry: poseOv({
        transform: { position: [cx, cy - 0.010], rotation: 10.0, scale: [1.05, 0.78] },
        aperture: { openness: 0.58 },
      }),
      fear: poseOv({
        transform: { position: [cx, cy + 0.010], scale: [1.06, 1.18], rotation: -2.0 },
        aperture: { openness: 1.0 },
      }),
      surprise: poseOv({
        transform: { position: [cx, cy + 0.016], scale: [1.08, 1.24], rotation: 1.5 },
        aperture: { openness: 1.0 },
      }),
      disgust: poseOv({
        transform: { position: [cx, cy - 0.006], scale: [1.02, 0.80], rotation: 6.5 },
        aperture: { openness: 0.52 },
      }),
    },
  };

  const iris: FacePart = {
    id: `vesper_iris_${tag}`,
    name: `Iris (${tag.toUpperCase()})`,
    role: 'iris',
    visible: true,
    primitive: 'ellipse',
    primitiveParams: {
      rx: isA ? 0.088 : 0.110,
      ry: isA ? 0.088 : 0.110,
      cornerRadius: 0.02,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.8,
      lowerArch: 0.6,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.15,
      cupidBow: 0.8,
      gradient: true,
      segments: 28,
      rings: 3,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [{ maskId, operation: 'intersect' }],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0.50, gazeY: 0.34, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        // Tucked higher under emphatic upper lid for calm, focused R4 stare
        transform: createDefaultTransform({ position: [cx + (isA ? 0 : 0.0), cy + (isA ? 0.008 : 0.004)], normalOffset: 0.0018 }),
        tint: isA ? [0.24, 0.025, 0.068] : [0.16, 0.022, 0.055],
        secondaryTint: isA ? [0.68, 0.075, 0.16] : [0.74, 0.11, 0.22],
        layer: 2,
        lighting: litUnlit(0.95, 0.05, isA ? [0.62, 0.06, 0.14] : [0.45, 0.06, 0.12], isA ? 0.16 : 0.08),
      }),
      happy: poseOv({ transform: { position: [cx, cy + 0.012], scale: [1.02, 1.02] }, lighting: litUnlit(0.95, 0.05, [0.80, 0.10, 0.18], 0.24) }),
      sad: poseOv({ transform: { position: [cx, cy - 0.006], scale: [0.98, 0.98] } }),
      angry: poseOv({ transform: { position: [cx, cy + 0.004], scale: [0.94, 0.94] }, lighting: litUnlit(0.95, 0.05, [0.92, 0.06, 0.10], 0.38) }),
      fear: poseOv({ transform: { position: [cx, cy + 0.008], scale: [0.78, 0.78] } }),
      surprise: poseOv({ transform: { position: [cx, cy + 0.012], scale: [0.82, 0.82] } }),
      disgust: poseOv({ transform: { position: [cx, cy + 0.002], scale: [0.92, 0.92] } }),
    },
  };

  const pupil: FacePart = {
    id: `vesper_pupil_${tag}`,
    name: `Pupil (${tag.toUpperCase()})`,
    role: 'pupil',
    visible: true,
    primitive: 'ellipse',
    primitiveParams: {
      rx: 0.032,
      ry: 0.044,
      cornerRadius: 0.02,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.8,
      lowerArch: 0.6,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.15,
      cupidBow: 0.8,
      gradient: false,
      segments: 20,
      rings: 2,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [{ maskId, operation: 'intersect' }],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0.56, gazeY: 0.38, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [cx + (isA ? 0 : 0.0), cy + (isA ? 0.008 : 0.004)], normalOffset: 0.0021 }),
        tint: [0.035, 0.012, 0.042],
        layer: 3,
        lighting: litUnlit(1, 0),
      }),
      happy: poseOv({ transform: { position: [cx, cy + 0.012], scale: [1.10, 1.04] } }),
      angry: poseOv({ transform: { position: [cx, cy + 0.004], scale: [0.62, 1.10] } }),
      fear: poseOv({ transform: { position: [cx, cy + 0.008], scale: [0.54, 0.58] } }),
      surprise: poseOv({ transform: { position: [cx, cy + 0.012], scale: [0.64, 0.64] } }),
    },
  };

  const highlight: FacePart = {
    id: `vesper_glint_${tag}`,
    name: `Eye Catchlight (${tag.toUpperCase()})`,
    role: 'highlight',
    visible: variant !== 'study_a',
    primitive: 'ellipse',
    primitiveParams: {
      rx: isA ? 0.017 : 0.020,
      ry: isA ? 0.013 : 0.015,
      cornerRadius: 0.01,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.8,
      lowerArch: 0.6,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.1,
      cupidBow: 0.8,
      gradient: false,
      segments: 14,
      rings: 1,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [{ maskId, operation: 'intersect' }],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0.25, gazeY: 0.20, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        // One tiny, consistently directed upper-left catchlight on BOTH eyes!
        transform: createDefaultTransform({ position: [cx - (isA ? 0.028 : 0.020), cy + (isA ? 0.022 : 0.024)], rotation: -16, normalOffset: 0.0024 }),
        opacity: isA ? 0.0 : 0.86,
        tint: [1, 0.96, 0.94],
        layer: 4,
        lighting: litEmissive([1, 0.95, 0.94], 0.20),
      }),
      happy: poseOv({ transform: { position: [cx - 0.028, cy + 0.028], scale: [1.08, 1.08] } }),
      angry: poseOv({ transform: { position: [cx - 0.024, cy + 0.018], scale: [0.85, 0.85] } }),
    },
  };

  const upperLash: FacePart = {
    id: `vesper_lash_${tag}`,
    name: `Upper Eyeliner (${tag.toUpperCase()})`,
    role: 'eyelash',
    visible: true,
    primitive: 'browArc',
    primitiveParams: {
      ...eyeParams,
      thickness: isA ? 0.048 : 0.056,
      segments: 30,
      lidControllerPartId: scleraId,
      lidEdge: 'upper',
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: neutralRot, normalOffset: 0.0025 }),
        tint: isA ? [0.025, 0.014, 0.038] : [0.04, 0.02, 0.045],
        layer: 5,
        lighting: litUnlit(0.95, 0.05),
      }),
    },
  };

  const lowerLid: FacePart = {
    id: `vesper_lower_lid_${tag}`,
    name: `Lower Lid Accent (${tag.toUpperCase()})`,
    role: 'lower_lid',
    visible: true,
    primitive: 'browArc',
    primitiveParams: {
      ...eyeParams,
      thickness: isA ? 0.018 : 0.026,
      segments: 18,
      lidControllerPartId: scleraId,
      lidEdge: 'lower',
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: neutralRot, normalOffset: 0.0022 }),
        opacity: isA ? 0.38 : 0.56,
        tint: isA ? [0.16, 0.08, 0.11] : [0.16, 0.07, 0.11],
        layer: 4,
        lighting: litUnlit(0.92, 0.08),
      }),
    },
  };

  const brow: FacePart = {
    id: `vesper_brow_${tag}`,
    name: `Eyebrow (${tag.toUpperCase()})`,
    role: 'brow',
    visible: true,
    primitive: 'browArc',
    primitiveParams: {
      rx: 0.258,
      ry: 0.068,
      cornerRadius: 0.01,
      innerRatio: 0.6,
      points: 5,
      upperArch: isA ? 0.62 : 0.84,
      lowerArch: 0.5,
      upperPeak: isA ? 0.68 : 0.62,
      innerDrop: 0,
      outerLift: 0,
      thickness: isA ? 0.036 : 0.050,
      cupidBow: 0.8,
      gradient: false,
      segments: 24,
      rings: 2,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0.04, gazeY: 0.10, speech: 0, bob: 0.10, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        // Deliberate R4 inward-angled poised brow with sharp tapered tail (zero angry furrow!)
        transform: createDefaultTransform({ position: [cx - s * 0.014, cy + (isA ? 0.156 : 0.148)], mirrorX: isLeft, rotation: isA ? -3.2 : -1.5, normalOffset: 0.0018 }),
        tint: isA ? [0.06, 0.038, 0.075] : [0.055, 0.032, 0.058],
        layer: 6,
        lighting: litUnlit(0.92, 0.08),
      }),
      happy: poseOv({ transform: { position: [cx - s * 0.012, cy + 0.184], rotation: 1.5 } }),
      sad: poseOv({ transform: { position: [cx - s * 0.018, cy + 0.156], rotation: -12.0 } }),
      angry: poseOv({ transform: { position: [cx - s * 0.010, cy + 0.124], rotation: 12.0 } }),
      fear: poseOv({ transform: { position: [cx - s * 0.016, cy + 0.212], rotation: -9.5 } }),
      surprise: poseOv({ transform: { position: [cx - s * 0.012, cy + 0.238], rotation: 0.5 } }),
      disgust: poseOv({ transform: { position: [cx - s * 0.010, cy + 0.132], rotation: isLeft ? -4.0 : 10.0 } }),
    },
  };

  return [sclera, iris, pupil, highlight, lowerLid, upperLash, brow];
}

function buildVesperFaceVariant(variant: 'study_a' | 'study_b', id: string, name: string, description: string): FaceDocument {
  const isA = variant === 'study_a';
  const nose: FacePart = {
    id: 'vesper_nose',
    name: 'Nose Shadow',
    role: 'nose',
    visible: true,
    primitive: 'noseShadow',
    primitiveParams: {
      rx: 0.046,
      ry: 0.036,
      cornerRadius: 0.01,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.8,
      lowerArch: 0.6,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.1,
      cupidBow: 0.8,
      gradient: false,
      segments: 12,
      rings: 2,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        // Subtle lower-nose tip shadow seated cleanly under the tip (zero stray vertical line!)
        transform: createDefaultTransform({ position: [0.0, -0.258], scale: [0.78, 0.72], rotation: 0, normalOffset: 0.00026 }),
        opacity: isA ? 0.14 : 0.18,
        tint: [0.38, 0.22, 0.24],
        layer: 1,
        lighting: litUnlit(0.85, 0.15),
      }),
      disgust: poseOv({ transform: { position: [-0.018, -0.22], scale: [1.06, 0.9] }, opacity: 0.28 }),
      angry: poseOv({ transform: { position: [-0.018, -0.235], scale: [1.08, 0.95] }, opacity: 0.28 }),
    },
  };

  // Shared-seam mouth seated accurately on deformed blender_head_generic (-0.0656m) / planar (-0.0654m)
  const mouthY = -0.578;
  const mouthBaseParams = {
    rx: isA ? 0.262 : 0.295,
    ry: isA ? 0.068 : 0.106,
    cornerRadius: 0.02,
    innerRatio: 0.6,
    points: 5,
    upperArch: isA ? 0.36 : 0.56,
    lowerArch: isA ? 0.48 : 0.78,
    upperPeak: 0.5,
    innerDrop: 0,
    outerLift: 0,
    thickness: 0.12,
    cupidBow: isA ? 0.35 : 0.62,
    gradient: true,
    segments: 32,
    rings: 2,
  };

  const upperLip: FacePart = {
    id: 'vesper_lips',
    name: 'Mouth & Upper Lip',
    role: 'mouth',
    visible: true,
    primitive: 'lipShape',
    primitiveParams: {
      ...mouthBaseParams,
      mouthLayer: 'upperLip',
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 1.0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, mouthY], normalOffset: 0.0018 }),
        // Study A: nearly line-only lips; Study B: fuller neutral wine upper lip with plain closed seam
        opacity: isA ? 0.14 : 0.72,
        tint: isA ? [0.46, 0.075, 0.16] : [0.58, 0.18, 0.27],
        secondaryTint: isA ? [0.28, 0.032, 0.09] : [0.34, 0.08, 0.14],
        mouth: createDefaultMouthState({
          openness: 0.0,
          cornerLiftL: 0.0,
          cornerLiftR: isA ? 0.06 : 0.0,
          width: 1.0,
          fullness: isA ? 0.62 : 0.96,
          cupidBow: isA ? 0.35 : 0.62,
          curveArch: isA ? 0.04 : 0.02,
        }),
        layer: 4,
        lighting: litUnlit(0.76, 0.24),
      }),
      happy: poseOv({
        transform: { position: [0, mouthY + 0.012] },
        mouth: { openness: 0.24, cornerLiftL: 0.68, cornerLiftR: 0.72, width: 1.16, fullness: 0.92, curveArch: 0.52 },
      }),
      sad: poseOv({
        transform: { position: [0, mouthY - 0.020] },
        mouth: { openness: 0.0, cornerLiftL: -0.62, cornerLiftR: -0.62, width: 0.86, fullness: 0.86, curveArch: -0.40 },
      }),
      angry: poseOv({
        transform: { position: [0, mouthY - 0.008] },
        mouth: { openness: 0.10, cornerLiftL: -0.42, cornerLiftR: -0.42, width: 1.04, fullness: 0.76, curveArch: -0.30 },
      }),
      fear: poseOv({
        transform: { position: [0, mouthY - 0.014] },
        mouth: { openness: 0.48, cornerLiftL: -0.30, cornerLiftR: -0.30, width: 0.82, fullness: 0.90, curveArch: -0.22 },
      }),
      surprise: poseOv({
        transform: { position: [0, mouthY - 0.012] },
        mouth: { openness: 0.76, cornerLiftL: -0.04, cornerLiftR: -0.04, width: 0.70, fullness: 0.96, curveArch: 0.0 },
      }),
      disgust: poseOv({
        transform: { position: [0.02, mouthY - 0.004] },
        mouth: { openness: 0.06, cornerLiftL: -0.30, cornerLiftR: 0.26, width: 0.90, fullness: 0.80, curveArch: -0.28 },
      }),
    },
  };

  const lowerLip: FacePart = {
    id: 'vesper_lips_lower',
    name: 'Lower Lip',
    role: 'mouth_lower',
    visible: true,
    primitive: 'lipShape',
    primitiveParams: {
      ...mouthBaseParams,
      mouthLayer: 'lowerLip',
      mouthControllerPartId: 'vesper_lips',
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, mouthY], normalOffset: 0.0017 }),
        opacity: isA ? 0.22 : 0.82,
        tint: isA ? [0.56, 0.095, 0.20] : [0.64, 0.22, 0.30],
        secondaryTint: isA ? [0.38, 0.045, 0.12] : [0.42, 0.11, 0.18],
        layer: 3,
        lighting: litUnlit(0.76, 0.24),
      }),
    },
  };

  const mouthInterior: FacePart = {
    id: 'vesper_mouth_interior',
    name: 'Mouth Interior',
    role: 'mouth_interior',
    visible: true,
    primitive: 'lipShape',
    primitiveParams: {
      ...mouthBaseParams,
      mouthLayer: 'interior',
      mouthControllerPartId: 'vesper_lips',
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, mouthY], normalOffset: 0.0014 }),
        tint: [0.09, 0.014, 0.03],
        layer: 2,
        lighting: litUnlit(1, 0),
      }),
    },
  };

  const lipLine: FacePart = {
    id: 'vesper_lip_line',
    name: 'Lip Parting Seam',
    role: 'mouth_line',
    visible: true,
    primitive: 'lipShape',
    primitiveParams: {
      ...mouthBaseParams,
      mouthLayer: 'seam',
      mouthControllerPartId: 'vesper_lips',
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, mouthY], normalOffset: 0.0021 }),
        tint: isA ? [0.11, 0.018, 0.042] : [0.18, 0.04, 0.08],
        opacity: isA ? 0.88 : 0.72,
        layer: 5,
        lighting: litUnlit(1, 0),
      }),
      surprise: poseOv({ opacity: 0.12 }),
      fear: poseOv({ opacity: 0.20 }),
      happy: poseOv({ opacity: 0.35 }),
    },
  };

  const lipHighlight: FacePart = {
    id: 'vesper_lip_highlight',
    name: 'Lower Lip Gloss',
    role: 'mouth_highlight',
    visible: !isA,
    primitive: 'lipShape',
    primitiveParams: {
      ...mouthBaseParams,
      mouthLayer: 'highlight',
      mouthControllerPartId: 'vesper_lips',
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [-0.012, mouthY], scale: [0.62, 0.56], normalOffset: 0.00040 }),
        opacity: isA ? 0.0 : 0.22,
        tint: isA ? [0.95, 0.62, 0.64] : [0.96, 0.72, 0.74],
        layer: 4,
        lighting: litUnlit(0.85, 0.15),
      }),
    },
  };

  return FaceDocumentSchema.parse({
    version: 1,
    id,
    name,
    description,
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.076, 0.082],
    anchorOffset: [0, -0.024, 0.086],
    style: { steppedFps: 0, dampingTau: 0.08, autoBlink: true, profileFadeStart: 0.38, profileFadeEnd: 0.10, seed: 42 },
    masks: {
      vesper_ap_l: { type: 'aperture', center: [0, 0], radius: [eyeParamsRx(isA), eyeParamsRy(isA)], controllerPartId: 'vesper_sclera_l', softness: 0.009, mirrorX: false },
      vesper_ap_r: { type: 'aperture', center: [0, 0], radius: [eyeParamsRx(isA), eyeParamsRy(isA)], controllerPartId: 'vesper_sclera_r', softness: 0.009, mirrorX: false },
    },
    parts: [
      ...makeVesperEyeGroup(-1, variant),
      ...makeVesperEyeGroup(1, variant),
      nose,
      mouthInterior,
      lowerLip,
      upperLip,
      lipHighlight,
      lipLine,
    ],
  });
}

function eyeParamsRx(isA: boolean): number { return isA ? 0.236 : 0.244; }
function eyeParamsRy(isA: boolean): number { return isA ? 0.072 : 0.104; }

export function createVesperComicFaceDoc(): FaceDocument {
  return buildVesperFaceVariant(
    'study_b',
    'vesper_comic',
    'Vesper Comic-Noir',
    'R4-inspired minimal illustrated face: emphatic outer-third upper lids, broken lower contour, deep wine irises, angled brows, tiny nose wedge, and restrained half-smile.',
  );
}

export function createVesperStudyAFaceDoc(): FaceDocument {
  return buildVesperFaceVariant(
    'study_a',
    'vesper_study_a',
    'Vesper Study A (Line)',
    'Minimalist flat study with nearly line-only lips, quiet gaze, and zero eye catchlight.',
  );
}

/**
 * 6. VIOLET HARLEQUIN (R2) — charcoal skin, luminous violet star-pupil eyes,
 *    mischievous angled pale brows, spiky lower lash accents, and a wide
 *    triangular grin with clipped white teeth!
 */
export function createVioletHarlequinFaceDoc(): FaceDocument {
  const parts: FacePart[] = [];
  const masks: Record<string, FaceDocument['masks'][string]> = {};

  for (const side of [-1, 1] as const) {
    const tag = side < 0 ? 'l' : 'r';
    const isLeft = side < 0;
    const cx = side * 0.445;
    const cy = 0.268;
    const maskId = `vh_ap_${tag}`;
    const scleraId = `vh_sclera_${tag}`;
    const eyeParams = {
      rx: 0.235,
      ry: 0.145,
      cornerRadius: 0.02,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.92,
      lowerArch: 0.85,
      upperPeak: 0.46,
      innerDrop: -0.18,
      outerLift: 0.20,
      thickness: 0.18,
      cupidBow: 0.8,
      gradient: false,
      segments: 32,
      rings: 3,
    };
    masks[maskId] = {
      type: 'aperture',
      center: [0, 0],
      radius: [eyeParams.rx, eyeParams.ry],
      controllerPartId: scleraId,
      softness: 0.010,
      mirrorX: false,
    };

    // Dark void sclera inside charcoal eye sockets
    parts.push({
      id: scleraId,
      name: `Harlequin Eye Void (${tag.toUpperCase()})`,
      role: 'eye_sclera',
      visible: true,
      primitive: 'almond',
      primitiveParams: eyeParams,
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 1.0, winkSide: isLeft ? 'left' : 'right', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 6.0, normalOffset: 0.0014 }),
          tint: [0.06, 0.03, 0.12],
          aperture: createDefaultAperture({ openness: 0.95 }),
          layer: 1,
          lighting: litUnlit(0.95, 0.05),
        }),
        happy: poseOv({ aperture: { openness: 0.72 }, transform: { position: [cx, cy + 0.015] } }),
        angry: poseOv({ aperture: { openness: 0.68 }, transform: { rotation: 14.0 } }),
      },
    });

    // Glowing violet iris halo
    parts.push({
      id: `vh_iris_${tag}`,
      name: `Violet Iris (${tag.toUpperCase()})`,
      role: 'iris',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.118, ry: 0.118, cornerRadius: 0.02, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.15, cupidBow: 0.8, gradient: true, segments: 24, rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.50, gazeY: 0.36, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy + 0.004], normalOffset: 0.0018 }),
          tint: [0.52, 0.16, 0.96],
          secondaryTint: [0.82, 0.42, 1.0],
          layer: 2,
          lighting: litEmissive([0.68, 0.24, 1.0], 1.15),
        }),
      },
    });

    // Iconic luminous white-lavender 4-point star pupil!
    parts.push({
      id: `vh_star_${tag}`,
      name: `Star Pupil (${tag.toUpperCase()})`,
      role: 'pupil',
      visible: true,
      primitive: 'star',
      primitiveParams: {
        rx: 0.068, ry: 0.068, cornerRadius: 0, innerRatio: 0.22, points: 4,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.1, cupidBow: 0, gradient: false, segments: 16, rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.58, gazeY: 0.40, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy + 0.004], rotation: 0, normalOffset: 0.0022 }),
          tint: [0.96, 0.90, 1.0],
          layer: 3,
          lighting: litEmissive([0.92, 0.72, 1.0], 1.35),
        }),
      },
    });

    // Spiky upper lashliner
    parts.push({
      id: `vh_lash_${tag}`,
      name: `Upper Lash (${tag.toUpperCase()})`,
      role: 'eyelash',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        ...eyeParams,
        thickness: 0.050,
        segments: 24,
        lidControllerPartId: scleraId,
        lidEdge: 'upper',
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 6.0, normalOffset: 0.0024 }),
          tint: [0.03, 0.02, 0.06],
          layer: 5,
          lighting: litUnlit(1, 0),
        }),
      },
    });

    // Pale silver-ivory mischievous angled brow (contrasts strongly against charcoal skin!)
    parts.push({
      id: `vh_brow_${tag}`,
      name: `Harlequin Brow (${tag.toUpperCase()})`,
      role: 'brow',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        rx: 0.245, ry: 0.088, cornerRadius: 0.01, innerRatio: 0.6, points: 5,
        upperArch: 0.78, lowerArch: 0.5, upperPeak: 0.58, innerDrop: 0, outerLift: 0,
        thickness: 0.044, cupidBow: 0.8, gradient: false, segments: 20, rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.06, gazeY: 0.14, speech: 0, bob: 0.1, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx - side * 0.01, cy + 0.225], mirrorX: isLeft, rotation: -10.5, normalOffset: 0.0020 }),
          tint: [0.92, 0.90, 0.96],
          layer: 6,
          lighting: litUnlit(0.95, 0.05),
        }),
      },
    });

    // Tiny spiky violet/black lower tear-line tick under each eye (R2 motif!)
    parts.push({
      id: `vh_spike_${tag}`,
      name: `Lower Lash Spike (${tag.toUpperCase()})`,
      role: 'accent',
      visible: true,
      primitive: 'polygon',
      primitiveParams: {
        rx: 0.032, ry: 0.095, cornerRadius: 0, innerRatio: 0.5, points: 3,
        upperArch: 0, lowerArch: 0, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.02, cupidBow: 0, gradient: false, segments: 8, rings: 1,
        vertices: [[-0.022, 0.065], [0.022, 0.065], [0.0, -0.095]],
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.02, cy - 0.225], mirrorX: isLeft, rotation: -6, normalOffset: 0.0019 }),
          tint: [0.68, 0.34, 0.98],
          opacity: 0.86,
          layer: 4,
          lighting: litEmissive([0.62, 0.26, 1.0], 0.45),
        }),
      },
    });
  }

  // Wide mischievous triangular grin with crisp white teeth inside curved opening!
  const mouthY = -0.548;
  const grinParams = {
    rx: 0.495,
    ry: 0.175,
    cornerRadius: 0.02,
    innerRatio: 0.6,
    points: 5,
    upperArch: 0.42,
    lowerArch: 0.88,
    upperPeak: 0.5,
    innerDrop: 0,
    outerLift: 0.58,
    thickness: 0.14,
    cupidBow: 0.0,
    gradient: false,
    segments: 32,
    rings: 2,
  };

  parts.push({
    id: 'vh_grin_bg',
    name: 'Grin Outline',
    role: 'mouth_line',
    visible: true,
    primitive: 'lipShape',
    primitiveParams: { ...grinParams, mouthLayer: 'interior' },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0.9, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, mouthY], normalOffset: 0.0018 }),
        tint: [0.05, 0.03, 0.08],
        mouth: createDefaultMouthState({
          openness: 0.85,
          cornerLiftL: 1.05,
          cornerLiftR: 1.05,
          width: 1.10,
          fullness: 0.45,
          cupidBow: 0.0,
          curveArch: -0.55,
        }),
        layer: 3,
        lighting: litUnlit(1, 0),
      }),
      happy: poseOv({ mouth: { openness: 0.95, cornerLiftL: 1.25, cornerLiftR: 1.25, width: 1.18, curveArch: -0.68 } }),
      angry: poseOv({ mouth: { openness: 0.55, cornerLiftL: 0.65, cornerLiftR: 0.65, width: 1.12, curveArch: 0.1 } }),
    },
  });

  // Bright sharp jagged teeth clipped cleanly inside the grin interior using a curved polygon!
  const teethVerts: Array<[number, number]> = [];
  const toothCount = 7;
  for (let i = 0; i <= toothCount * 2; i++) {
    const t = i / (toothCount * 2);
    const x = (t * 2 - 1) * 0.44;
    const smileLift = Math.pow(Math.abs(t * 2 - 1), 1.8) * 0.11;
    const y = (i % 2 === 0 ? 0.048 : -0.052) + smileLift;
    teethVerts.push([x, y]);
  }
  teethVerts.push([0.44, 0.165]);
  teethVerts.push([0.0, 0.052]);
  teethVerts.push([-0.44, 0.165]);

  parts.push({
    id: 'vh_teeth',
    name: 'Sharp Grin Teeth',
    role: 'teeth',
    visible: true,
    primitive: 'polygon',
    primitiveParams: {
      rx: 0.44, ry: 0.12, cornerRadius: 0, innerRatio: 0.5, points: 3,
      upperArch: 0, lowerArch: 0, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
      thickness: 0.05, cupidBow: 0, gradient: false, segments: 20, rings: 2,
      vertices: teethVerts,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0.65, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, mouthY - 0.008], normalOffset: 0.0022 }),
        tint: [0.95, 0.94, 0.98],
        layer: 4,
        lighting: litUnlit(0.95, 0.05),
      }),
    },
  });

  // Lower ivory tooth smile rim
  parts.push({
    id: 'vh_grin_lower',
    name: 'Grin Lower Curve',
    role: 'mouth_lower',
    visible: true,
    primitive: 'browArc',
    primitiveParams: {
      rx: 0.47, ry: 0.145, cornerRadius: 0, innerRatio: 0.5, points: 5,
      upperArch: -0.78, lowerArch: 0, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
      thickness: 0.036, cupidBow: 0, gradient: false, segments: 28, rings: 1,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0.5, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, mouthY - 0.028], normalOffset: 0.0021 }),
        tint: [0.88, 0.86, 0.92],
        layer: 5,
        lighting: litUnlit(0.95, 0.05),
      }),
    },
  });

  return FaceDocumentSchema.parse({
    version: 1,
    id: 'violet_harlequin',
    name: 'Violet Harlequin',
    description: 'Charcoal jester face with luminous violet star pupils, pale mischievous brows, spiky lower ticks, and a wide triangular grin.',
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.076, 0.082],
    anchorOffset: [0, -0.024, 0.086],
    style: { steppedFps: 0, dampingTau: 0.08, autoBlink: true, profileFadeStart: 0.28, profileFadeEnd: 0.02, seed: 77 },
    masks,
    parts,
  });
}

// ---------------------------------------------------------------------------
// 2. CYBER VISOR (fixed glossy glass shell + independent emissive eyes & wave mouth)
// ---------------------------------------------------------------------------
export function createCyberVisorFaceDoc(): FaceDocument {
  const visorShell: FacePart = {
    id: 'visor_shell',
    name: 'Glass Visor Shell',
    role: 'visor',
    visible: true,
    primitive: 'roundedRect',
    primitiveParams: {
      rx: 0.96,
      ry: 0.44,
      cornerRadius: 0.14,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0,
      lowerArch: 0,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.1,
      cupidBow: 0,
      gradient: true,
      segments: 32,
      rings: 4,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'floating',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, 0.24], normalOffset: 0.016, wrap: 0.85 }),
        opacity: 0.86,
        tint: [0.03, 0.06, 0.12],
        secondaryTint: [0.01, 0.02, 0.06],
        layer: 10,
        lighting: litGlass(1.35, 0.35),
      }),
      // Visor physical shell NEVER squashes during emotions!
    },
  };

  const mkVisorEye = (side: -1 | 1): FacePart => ({
    id: side < 0 ? 'visor_eye_l' : 'visor_eye_r',
    name: `Display Eye (${side < 0 ? 'L' : 'R'})`,
    role: 'display_eye',
    visible: true,
    primitive: 'roundedRect',
    primitiveParams: {
      rx: 0.22,
      ry: 0.16,
      cornerRadius: 0.06,
      innerRatio: 0.7,
      points: 5,
      upperArch: 0,
      lowerArch: 0,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.08,
      cupidBow: 0,
      gradient: false,
      segments: 24,
      rings: 2,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'floating',
    masks: [{ maskId: 'visor_win', operation: 'intersect' }],
    bindings: { blink: 1.0, winkSide: side < 0 ? 'left' : 'right', gazeX: 0.75, gazeY: 0.48, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [side * 0.42, 0.25], normalOffset: 0.018, wrap: 0.85 }),
        tint: [0.22, 0.92, 1.0],
        layer: 12,
        lighting: litEmissive([0.18, 0.95, 1.0], 1.15, 0.28),
      }),
      happy: poseOv({
        transform: { position: [side * 0.42, 0.28], scale: [1.18, 0.55] },
        crop: createDefaultCrop({ bottom: 0.25 }),
        cageOffsets: buildFFDMacro('arch', 0.95),
        lighting: litEmissive([0.25, 1.0, 0.78], 1.25, 0.2),
      }),
      sad: poseOv({
        transform: { position: [side * 0.42, 0.20], rotation: -side * 18, scale: [1.0, 0.65] },
        lighting: litEmissive([0.32, 0.55, 1.0], 0.95, 0.35),
      }),
      angry: poseOv({
        transform: { position: [side * 0.42, 0.24], rotation: side * 24, scale: [1.22, 0.46] },
        lighting: litEmissive([1.0, 0.16, 0.28], 1.35, 0.4),
      }),
      fear: poseOv({
        transform: { position: [side * 0.42, 0.27], scale: [0.76, 1.22] },
        primitiveId: 'diamond',
        lighting: litEmissive([1.0, 0.86, 0.25], 1.2, 0.45),
      }),
      surprise: poseOv({
        transform: { position: [side * 0.42, 0.26], scale: [1.1, 1.2] },
        primitiveId: 'ring',
        lighting: litEmissive([0.55, 0.96, 1.0], 1.35, 0.15),
      }),
      disgust: poseOv({
        transform: { position: [side * 0.42, 0.23], rotation: side * 12, scale: [1.15, 0.35] },
        primitiveId: 'cross',
        lighting: litEmissive([0.75, 1.0, 0.25], 1.1, 0.4),
      }),
    },
  });

  const visorMouth: FacePart = {
    id: 'visor_mouth',
    name: 'Voice Wave Display',
    role: 'mouth',
    visible: true,
    primitive: 'waveLine',
    primitiveParams: {
      rx: 0.44,
      ry: 0.1,
      cornerRadius: 0,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0,
      lowerArch: 0,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.055,
      cupidBow: 0,
      gradient: false,
      segments: 36,
      rings: 1,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'curved',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 1.0, bob: 0, waveSpeed: 5.5 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, -0.58], normalOffset: 0.008 }),
        tint: [0.22, 0.92, 1.0],
        waveform: createDefaultWaveform({ amplitude: 0.032, frequency: 3.0, thickness: 0.048, segments: 36 }),
        layer: 12,
        lighting: litEmissive([0.18, 0.95, 1.0], 1.1),
      }),
      happy: poseOv({
        waveform: { amplitude: 0.06, frequency: 4.0, arch: -0.75, thickness: 0.055 },
        lighting: litEmissive([0.25, 1.0, 0.78], 1.25),
      }),
      angry: poseOv({
        waveform: { amplitude: 0.11, frequency: 6.5, glitch: 0.75, arch: 0.35 },
        lighting: litEmissive([1.0, 0.16, 0.28], 1.35),
      }),
      sad: poseOv({
        waveform: { amplitude: 0.015, frequency: 1.0, arch: 0.65 },
        lighting: litEmissive([0.32, 0.55, 1.0], 0.9),
      }),
      fear: poseOv({
        waveform: { amplitude: 0.09, frequency: 8.0, glitch: 0.55 },
        lighting: litEmissive([1.0, 0.86, 0.25], 1.2),
      }),
      surprise: poseOv({
        waveform: { amplitude: 0.12, frequency: 1.5, thickness: 0.065 },
        lighting: litEmissive([0.55, 0.96, 1.0], 1.35),
      }),
      disgust: poseOv({
        waveform: { amplitude: 0.05, frequency: 2.5, glitch: 0.4, arch: 0.4 },
        lighting: litEmissive([0.75, 1.0, 0.25], 1.1),
      }),
    },
  };

  return FaceDocumentSchema.parse({
    version: 1,
    id: 'cyber_visor',
    name: 'Cyber Visor',
    description: 'Fixed glossy glass visor shell with independent emissive digital eyes clipped to the visor window and a live voice-wave mouth.',
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.078, 0.084],
    anchorOffset: [0, -0.020, 0.088],
    style: { steppedFps: 0, dampingTau: 0.065, autoBlink: true, profileFadeStart: 0.25, profileFadeEnd: 0.02, seed: 108 },
    masks: {
      visor_win: { type: 'window', ownerPartId: 'visor_shell', cornerRadius: 0.12, padding: -0.05, softness: 0.015 },
    },
    parts: [visorShell, mkVisorEye(-1), mkVisorEye(1), visorMouth],
  });
}

// ---------------------------------------------------------------------------
// 3. ELDRITCH 10-EYE (repeat ring of 10 eyes + giant grin, zero nose)
// ---------------------------------------------------------------------------
export function createEldritchTenFaceDoc(): FaceDocument {
  const tenEyes: FacePart = {
    id: 'eldritch_eyes_sclera',
    name: 'Ten-Eye Ring (10x)',
    role: 'eye_ring',
    visible: true,
    primitive: 'almond',
    primitiveParams: {
      rx: 0.14,
      ry: 0.078,
      cornerRadius: 0.01,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.95,
      lowerArch: 0.95,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.12,
      cupidBow: 0.8,
      gradient: true,
      segments: 20,
      rings: 2,
    },
    repeat: {
      mode: 'ring',
      count: 10,
      span: 0,
      radius: 0.56,
      radiusY: 0.25,
      startAngle: 90,
      endAngle: 450,
      seed: 666,
      scaleJitter: 0,
      rotationOffset: 0,
      followTangent: true,
    },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 1.0, winkSide: 'both', gazeX: 0, gazeY: 0, speech: 0, bob: 0.35, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, 0.08], normalOffset: 0.0024 }),
        tint: [1.0, 0.78, 0.22],
        secondaryTint: [0.85, 0.10, 0.18],
        layer: 4,
        lighting: litEmissive([1.0, 0.28, 0.15], 0.95),
      }),
      happy: poseOv({ transform: { scale: [1.2, 0.72] }, lighting: litEmissive([1.0, 0.85, 0.22], 1.25) }),
      angry: poseOv({ transform: { scale: [1.3, 0.55] }, lighting: litEmissive([1.0, 0.08, 0.12], 1.5) }),
      fear: poseOv({ transform: { scale: [0.75, 1.35] }, lighting: litEmissive([0.95, 0.9, 1.0], 1.25) }),
      surprise: poseOv({ transform: { scale: [1.25, 1.35] }, primitiveId: 'ellipse' }),
      sad: poseOv({ transform: { scale: [0.9, 0.65] }, lighting: litEmissive([0.55, 0.18, 0.9], 0.9) }),
      disgust: poseOv({ transform: { scale: [1.1, 0.5] }, primitiveId: 'diamond' }),
    },
  };

  const tenPupils: FacePart = {
    id: 'eldritch_eyes_pupil',
    name: 'Ten-Eye Pupils (10x)',
    role: 'pupil',
    visible: true,
    primitive: 'diamond',
    primitiveParams: {
      rx: 0.032,
      ry: 0.068,
      cornerRadius: 0.01,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.8,
      lowerArch: 0.6,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.1,
      cupidBow: 0.8,
      gradient: false,
      segments: 16,
      rings: 1,
    },
    repeat: {
      mode: 'ring',
      count: 10,
      span: 0,
      radius: 0.56,
      radiusY: 0.25,
      startAngle: 90,
      endAngle: 450,
      seed: 666,
      scaleJitter: 0,
      rotationOffset: 0,
      followTangent: true,
    },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 1.0, winkSide: 'both', gazeX: 0.4, gazeY: 0.4, speech: 0, bob: 0.35, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, 0.08], normalOffset: 0.0030 }),
        tint: [0.05, 0.01, 0.04],
        layer: 5,
        lighting: litUnlit(1, 0),
      }),
      angry: poseOv({ transform: { scale: [0.55, 1.35] } }),
      fear: poseOv({ transform: { scale: [0.45, 0.45] } }),
      surprise: poseOv({ transform: { scale: [0.5, 0.5] } }),
    },
  };

  const giantMouth: FacePart = {
    id: 'eldritch_giant_mouth',
    name: 'Giant Crescent Grin',
    role: 'mouth',
    visible: true,
    primitive: 'crescent',
    primitiveParams: {
      rx: 0.72,
      ry: 0.34,
      cornerRadius: 0,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.8,
      lowerArch: 0.8,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.2,
      cupidBow: 0,
      gradient: true,
      segments: 32,
      rings: 2,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 1.0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, -0.56], normalOffset: 0.0022 }),
        tint: [0.06, 0.01, 0.025],
        secondaryTint: [0.55, 0.04, 0.14],
        layer: 3,
        lighting: litUnlit(0.9, 0.1, [0.55, 0.04, 0.12], 0.25),
      }),
      happy: poseOv({ transform: { position: [0, -0.42], scale: [1.18, 1.25] } }),
      angry: poseOv({ transform: { position: [0, -0.48], scale: [1.15, 1.45], rotation: 180 } }),
      sad: poseOv({ transform: { position: [0, -0.58], scale: [0.85, 0.9], rotation: 180 } }),
      fear: poseOv({ transform: { position: [0, -0.50], scale: [0.7, 1.35] }, primitiveId: 'ellipse' }),
      surprise: poseOv({ transform: { position: [0, -0.48], scale: [0.95, 1.45] }, primitiveId: 'ellipse' }),
      disgust: poseOv({ transform: { position: [0.08, -0.48], rotation: 14, scale: [0.92, 0.8] } }),
    },
  };

  return FaceDocumentSchema.parse({
    version: 1,
    id: 'eldritch_ten',
    name: 'Eldritch 10-Eye',
    description: 'Zero nose, 10 luminous eyes spawned via a single ring repeat modifier, and a giant expressive crescent grin.',
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.076, 0.082],
    anchorOffset: [0, -0.022, 0.086],
    style: { steppedFps: 0, dampingTau: 0.09, autoBlink: true, profileFadeStart: 0.22, profileFadeEnd: 0.02, seed: 666 },
    masks: {},
    parts: [tenEyes, tenPupils, giantMouth],
  });
}

// ---------------------------------------------------------------------------
// 4. FLOATING GLASS CIRCLES (detached glass lenses + cropped inner gaze orbs)
// ---------------------------------------------------------------------------
export function createGlassCirclesFaceDoc(): FaceDocument {
  const mkLens = (side: -1 | 1): FacePart[] => {
    const tag = side < 0 ? 'l' : 'r';
    const cx = side * 0.44;
    const cy = 0.26;
    const apId = `glass_ap_${tag}`;

    const lens: FacePart = {
      id: `glass_lens_${tag}`,
      name: `Glass Circle (${tag.toUpperCase()})`,
      role: 'glass_eye',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.29,
        ry: 0.29,
        cornerRadius: 0,
        innerRatio: 0.85,
        points: 5,
        upperArch: 0,
        lowerArch: 0,
        upperPeak: 0.5,
        innerDrop: 0,
        outerLift: 0,
        thickness: 0.1,
        cupidBow: 0,
        gradient: true,
        segments: 36,
        rings: 4,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'floating',
      masks: [],
      bindings: { blink: 1.0, winkSide: side < 0 ? 'left' : 'right', gazeX: 0, gazeY: 0, speech: 0, bob: 0.25, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], normalOffset: 0.017, wrap: 0.35 }),
          opacity: 0.78,
          tint: [0.55, 0.88, 1.0],
          secondaryTint: [0.18, 0.38, 0.72],
          aperture: createDefaultAperture({ openness: 0.96 }),
          layer: 10,
          lighting: litGlass(1.5, 0),
        }),
        happy: poseOv({
          transform: { position: [cx, cy + 0.03], scale: [1.08, 0.86], stretch: 0.08 },
          aperture: { openness: 0.65 },
          crop: createDefaultCrop({ bottom: 0.18 }),
        }),
        sad: poseOv({ transform: { position: [cx, cy - 0.03], scale: [0.94, 0.92], rotation: -side * 8 }, aperture: { openness: 0.72 } }),
        angry: poseOv({ transform: { position: [cx, cy - 0.01], rotation: side * 14, scale: [1.06, 0.82] }, crop: createDefaultCrop({ top: 0.28 }), aperture: { openness: 0.6 } }),
        fear: poseOv({ transform: { position: [cx, cy + 0.03], scale: [0.9, 1.12] }, aperture: { openness: 1.0 } }),
        surprise: poseOv({ transform: { position: [cx, cy + 0.04], scale: [1.14, 1.14] }, aperture: { openness: 1.0 } }),
        disgust: poseOv({ transform: { position: [cx, cy - 0.01], scale: [1.02, 0.78] }, crop: createDefaultCrop({ top: 0.22, bottom: 0.18 }), aperture: { openness: 0.56 } }),
      },
    };

    const rim: FacePart = {
      id: `glass_rim_${tag}`,
      name: `Glass Rim (${tag.toUpperCase()})`,
      role: 'glass_frame',
      visible: true,
      primitive: 'ring',
      primitiveParams: {
        rx: 0.30,
        ry: 0.30,
        cornerRadius: 0,
        innerRatio: 0.88,
        points: 5,
        upperArch: 0,
        lowerArch: 0,
        upperPeak: 0.5,
        innerDrop: 0,
        outerLift: 0,
        thickness: 0.1,
        cupidBow: 0,
        gradient: false,
        segments: 36,
        rings: 1,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'floating',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0.25, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], normalOffset: 0.019, wrap: 0.35 }),
          tint: [0.85, 0.94, 1.0],
          layer: 13,
          lighting: litEmissive([0.45, 0.85, 1.0], 0.35),
        }),
        angry: poseOv({ lighting: litEmissive([1.0, 0.22, 0.32], 0.65) }),
        happy: poseOv({ lighting: litEmissive([0.45, 1.0, 0.88], 0.55) }),
      },
    };

    const core: FacePart = {
      id: `glass_core_${tag}`,
      name: `Inner Iris Orb (${tag.toUpperCase()})`,
      role: 'iris',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.135,
        ry: 0.135,
        cornerRadius: 0,
        innerRatio: 0.6,
        points: 5,
        upperArch: 0,
        lowerArch: 0,
        upperPeak: 0.5,
        innerDrop: 0,
        outerLift: 0,
        thickness: 0.1,
        cupidBow: 0,
        gradient: true,
        segments: 24,
        rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'floating',
      masks: [{ maskId: apId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.85, gazeY: 0.72, speech: 0, bob: 0.25, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], normalOffset: 0.014, wrap: 0.35 }),
          tint: [0.95, 0.98, 1.0],
          secondaryTint: [0.15, 0.82, 1.0],
          layer: 9,
          lighting: litEmissive([0.22, 0.88, 1.0], 1.15),
        }),
        happy: poseOv({ primitiveId: 'heart', lighting: litEmissive([1.0, 0.38, 0.68], 1.25) }),
        angry: poseOv({ primitiveId: 'star', lighting: litEmissive([1.0, 0.18, 0.25], 1.3) }),
        surprise: poseOv({ transform: { scale: [0.68, 0.68] } }),
      },
    };

    return [lens, rim, core];
  };

  const smileWave: FacePart = {
    id: 'glass_smile',
    name: 'Wave Mouth',
    role: 'mouth',
    visible: true,
    primitive: 'waveLine',
    primitiveParams: {
      rx: 0.26,
      ry: 0.08,
      cornerRadius: 0,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0,
      lowerArch: 0,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.045,
      cupidBow: 0,
      gradient: false,
      segments: 28,
      rings: 1,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 1.0, bob: 0, waveSpeed: 2.0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, -0.58], normalOffset: 0.0032 }),
        tint: [0.75, 0.94, 1.0],
        waveform: createDefaultWaveform({ amplitude: 0.025, frequency: 2.0, thickness: 0.038, arch: -0.35 }),
        layer: 8,
        lighting: litEmissive([0.38, 0.88, 1.0], 0.85),
      }),
      happy: poseOv({ waveform: { amplitude: 0.035, arch: -0.95, frequency: 2.0 } }),
      sad: poseOv({ waveform: { amplitude: 0.015, arch: 0.9, frequency: 1.0 } }),
      angry: poseOv({ waveform: { amplitude: 0.06, glitch: 0.55, arch: 0.5 } }),
    },
  };

  return FaceDocumentSchema.parse({
    version: 1,
    id: 'glass_circles',
    name: 'Floating Glass Circles',
    description: 'Detached translucent glass circles with independent Fresnel reflections, metallic rims, cropped inner gaze orbs, and emotion primitive swaps.',
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.076, 0.082],
    anchorOffset: [0, -0.020, 0.086],
    style: { steppedFps: 0, dampingTau: 0.08, autoBlink: true, profileFadeStart: 0.25, profileFadeEnd: 0.02, seed: 77 },
    masks: {
      glass_ap_l: { type: 'aperture', center: [0, 0], radius: [0.27, 0.27], controllerPartId: 'glass_lens_l', softness: 0.014, mirrorX: false },
      glass_ap_r: { type: 'aperture', center: [0, 0], radius: [0.27, 0.27], controllerPartId: 'glass_lens_r', softness: 0.014, mirrorX: false },
    },
    parts: [...mkLens(-1), ...mkLens(1), smileWave],
  });
}

// ---------------------------------------------------------------------------
// 5. MONO WAVE (single digital/wave cyclops line!)
// ---------------------------------------------------------------------------
export function createMonoWaveFaceDoc(): FaceDocument {
  const waveEye: FacePart = {
    id: 'mono_wave_line',
    name: 'Cyclops Wave Line',
    role: 'wave_eye',
    visible: true,
    primitive: 'waveLine',
    primitiveParams: {
      rx: 0.84,
      ry: 0.28,
      cornerRadius: 0,
      innerRatio: 0.62,
      points: 5,
      upperArch: 0,
      lowerArch: 0,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.09,
      cupidBow: 0,
      gradient: false,
      segments: 48,
      rings: 1,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'curved',
    masks: [],
    bindings: { blink: 1.0, winkSide: 'both', gazeX: 0.35, gazeY: 0.45, speech: 0.35, bob: 0.15, waveSpeed: 4.5 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, 0.18], normalOffset: 0.008 }),
        tint: [0.95, 0.98, 1.0],
        waveform: createDefaultWaveform({ amplitude: 0.075, frequency: 2.0, thickness: 0.075, segments: 48 }),
        layer: 10,
        lighting: litEmissive([0.38, 0.94, 1.0], 1.35, 0.25),
      }),
      happy: poseOv({
        waveform: { amplitude: 0.13, frequency: 3.0, arch: -0.75, thickness: 0.088 },
        lighting: litEmissive([0.32, 1.0, 0.68], 1.45),
      }),
      sad: poseOv({
        waveform: { amplitude: 0.025, frequency: 1.0, arch: 0.65, thickness: 0.055 },
        lighting: litEmissive([0.38, 0.52, 1.0], 1.0),
      }),
      angry: poseOv({
        waveform: { amplitude: 0.18, frequency: 7.5, glitch: 0.9, thickness: 0.085 },
        lighting: litEmissive([1.0, 0.12, 0.22], 1.65, 0.45),
      }),
      fear: poseOv({
        waveform: { amplitude: 0.14, frequency: 10.0, glitch: 0.65, thickness: 0.05 },
        lighting: litEmissive([1.0, 0.88, 0.22], 1.4),
      }),
      surprise: poseOv({
        transform: { scale: [0.42, 1.22] },
        primitiveId: 'ring',
        lighting: litEmissive([0.95, 0.98, 1.0], 1.5),
      }),
      disgust: poseOv({
        transform: { rotation: -12 },
        waveform: { amplitude: 0.11, frequency: 4.0, glitch: 0.45, arch: 0.35 },
        lighting: litEmissive([0.75, 1.0, 0.22], 1.3),
      }),
    },
  };

  return FaceDocumentSchema.parse({
    version: 1,
    id: 'mono_wave',
    name: 'Mono Wave Line',
    description: 'Minimalist single digital/wave-line cyclops eye that morphs between sine, arch, glitch spikes, and a discrete surprised ring.',
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.076, 0.082],
    anchorOffset: [0, -0.020, 0.086],
    style: { steppedFps: 0, dampingTau: 0.07, autoBlink: true, profileFadeStart: 0.24, profileFadeEnd: 0.02, seed: 99 },
    masks: {},
    parts: [waveEye],
  });
}

// ---------------------------------------------------------------------------
// 7. SHARED SYMMETRIC HELPERS FOR NEW PRESET FAMILIES
//    (porcelain_doll, anime_sharp, noir_glow_eyes, noir_grin, masc_clean, masc_intense)
// ---------------------------------------------------------------------------

interface StandardNoseOptions {
  idPrefix: string;
  opacity: number;
  scale: [number, number];
  tint: Vec3;
  posY?: number;
}

function makeStandardNose(opts: StandardNoseOptions): FacePart {
  return {
    id: `${opts.idPrefix}_nose`,
    name: 'Nose Accent',
    role: 'nose',
    visible: true,
    primitive: 'noseShadow',
    primitiveParams: {
      rx: 0.044,
      ry: 0.032,
      cornerRadius: 0.01,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.8,
      lowerArch: 0.6,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.1,
      cupidBow: 0.8,
      gradient: false,
      segments: 12,
      rings: 2,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, opts.posY ?? -0.252], scale: opts.scale, normalOffset: 0.00078 }),
        opacity: opts.opacity,
        tint: opts.tint,
        layer: 1,
        lighting: litUnlit(0.85, 0.15),
      }),
      angry: poseOv({ opacity: Math.min(1, opts.opacity + 0.08) }),
      disgust: poseOv({ transform: { position: [0, (opts.posY ?? -0.252) + 0.025], scale: [opts.scale[0] * 1.1, opts.scale[1] * 0.9] } }),
    },
  };
}

interface StandardMouthOptions {
  idPrefix: string;
  mouthY: number;
  rx: number;
  ry: number;
  upperArch: number;
  lowerArch: number;
  cupidBow: number;
  upperTint: Vec3;
  upperSecondary: Vec3;
  lowerTint: Vec3;
  lowerSecondary: Vec3;
  seamTint: Vec3;
  upperOpacity: number;
  lowerOpacity: number;
  seamOpacity: number;
  glossOpacity?: number;
  glossTint?: Vec3;
  includeGloss: boolean;
  fullness?: number;
  curveArch?: number;
}

function makeStandardMouthGroup(opts: StandardMouthOptions): FacePart[] {
  const ctrlId = `${opts.idPrefix}_lips`;
  const baseParams = {
    rx: opts.rx,
    ry: opts.ry,
    cornerRadius: 0.02,
    innerRatio: 0.6,
    points: 5,
    upperArch: opts.upperArch,
    lowerArch: opts.lowerArch,
    upperPeak: 0.5,
    innerDrop: 0,
    outerLift: 0,
    thickness: 0.12,
    cupidBow: opts.cupidBow,
    gradient: true,
    segments: 40,
    rings: 4,
  };
  const fullness = opts.fullness ?? 0.92;
  const curveArch = opts.curveArch ?? 0.04;

  const upperLip: FacePart = {
    id: ctrlId,
    name: 'Upper Lip',
    role: 'mouth',
    visible: true,
    primitive: 'lipShape',
    primitiveParams: { ...baseParams, mouthLayer: 'upperLip' },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 1.0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, opts.mouthY], normalOffset: 0.00155 }),
        opacity: opts.upperOpacity,
        tint: opts.upperTint,
        secondaryTint: opts.upperSecondary,
        mouth: createDefaultMouthState({
          openness: 0.0,
          cornerLiftL: 0.02,
          cornerLiftR: 0.02,
          width: 1.0,
          fullness,
          cupidBow: opts.cupidBow,
          curveArch,
        }),
        layer: 4,
        lighting: litUnlit(0.76, 0.24),
      }),
      happy: poseOv({
        transform: { position: [0, opts.mouthY + 0.012] },
        mouth: { openness: 0.22, cornerLiftL: 0.68, cornerLiftR: 0.68, width: 1.14, fullness: fullness * 0.96, curveArch: 0.48 },
      }),
      sad: poseOv({
        transform: { position: [0, opts.mouthY - 0.018] },
        mouth: { openness: 0.0, cornerLiftL: -0.58, cornerLiftR: -0.58, width: 0.88, fullness: fullness * 0.90, curveArch: -0.36 },
      }),
      angry: poseOv({
        transform: { position: [0, opts.mouthY - 0.008] },
        mouth: { openness: 0.08, cornerLiftL: -0.44, cornerLiftR: -0.44, width: 1.04, fullness: fullness * 0.78, curveArch: -0.28 },
      }),
      fear: poseOv({
        transform: { position: [0, opts.mouthY - 0.014] },
        mouth: { openness: 0.44, cornerLiftL: -0.28, cornerLiftR: -0.28, width: 0.84, fullness: fullness * 0.92, curveArch: -0.20 },
      }),
      surprise: poseOv({
        transform: { position: [0, opts.mouthY - 0.010] },
        mouth: { openness: 0.72, cornerLiftL: -0.04, cornerLiftR: -0.04, width: 0.72, fullness: fullness * 1.02, curveArch: 0.0 },
      }),
      disgust: poseOv({
        transform: { position: [0.015, opts.mouthY - 0.004] },
        mouth: { openness: 0.06, cornerLiftL: -0.30, cornerLiftR: 0.24, width: 0.92, fullness: fullness * 0.84, curveArch: -0.24 },
      }),
    },
  };

  const lowerLip: FacePart = {
    id: `${opts.idPrefix}_lips_lower`,
    name: 'Lower Lip',
    role: 'mouth_lower',
    visible: true,
    primitive: 'lipShape',
    primitiveParams: { ...baseParams, mouthLayer: 'lowerLip', mouthControllerPartId: ctrlId },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, opts.mouthY], normalOffset: 0.00150 }),
        opacity: opts.lowerOpacity,
        tint: opts.lowerTint,
        secondaryTint: opts.lowerSecondary,
        layer: 3,
        lighting: litUnlit(0.76, 0.24),
      }),
    },
  };

  const interior: FacePart = {
    id: `${opts.idPrefix}_mouth_interior`,
    name: 'Mouth Interior',
    role: 'mouth_interior',
    visible: true,
    primitive: 'lipShape',
    primitiveParams: { ...baseParams, mouthLayer: 'interior', mouthControllerPartId: ctrlId },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, opts.mouthY], normalOffset: 0.00142 }),
        tint: [0.10, 0.02, 0.035],
        layer: 2,
        lighting: litUnlit(1, 0),
      }),
    },
  };

  const seam: FacePart = {
    id: `${opts.idPrefix}_lip_line`,
    name: 'Lip Parting Seam',
    role: 'mouth_line',
    visible: true,
    primitive: 'lipShape',
    primitiveParams: { ...baseParams, mouthLayer: 'seam', mouthControllerPartId: ctrlId },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, opts.mouthY], normalOffset: 0.00168 }),
        opacity: opts.seamOpacity,
        tint: opts.seamTint,
        layer: 5,
        lighting: litUnlit(1, 0),
      }),
      happy: poseOv({ opacity: 0.35 }),
      surprise: poseOv({ opacity: 0.14 }),
      fear: poseOv({ opacity: 0.22 }),
    },
  };

  const out: FacePart[] = [interior, lowerLip, upperLip];
  if (opts.includeGloss) {
    out.push({
      id: `${opts.idPrefix}_lip_highlight`,
      name: 'Lower Lip Gloss',
      role: 'mouth_highlight',
      visible: true,
      primitive: 'lipShape',
      primitiveParams: { ...baseParams, mouthLayer: 'highlight', mouthControllerPartId: ctrlId },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [-0.010, opts.mouthY], scale: [0.68, 0.58], normalOffset: 0.00175 }),
          opacity: opts.glossOpacity ?? 0.42,
          tint: opts.glossTint ?? [0.99, 0.84, 0.86],
          layer: 4,
          lighting: litUnlit(0.92, 0.08, [0.95, 0.82, 0.86], 0.14),
        }),
      },
    });
  }
  out.push(seam);
  return out;
}

function makeEyeshadowCrease(
  idPrefix: string,
  tag: 'l' | 'r',
  isLeft: boolean,
  cx: number,
  cy: number,
  rx: number,
  tint: Vec3,
  opacity: number,
  thickness: number,
  rotation: number,
): FacePart {
  return {
    id: `${idPrefix}_eyeshadow_${tag}`,
    name: `Eyeshadow Crease (${tag.toUpperCase()})`,
    role: 'accent',
    visible: true,
    primitive: 'browArc',
    primitiveParams: {
      rx: rx * 1.08,
      ry: rx * 0.30,
      cornerRadius: 0.01,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.88,
      lowerArch: 0.5,
      upperPeak: 0.52,
      innerDrop: 0,
      outerLift: 0,
      thickness,
      cupidBow: 0.8,
      gradient: true,
      segments: 28,
      rings: 2,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [cx, cy + 0.098], mirrorX: isLeft, rotation, normalOffset: 0.00074 }),
        opacity,
        tint,
        secondaryTint: [tint[0] * 0.80, tint[1] * 0.78, tint[2] * 0.82],
        layer: 0,
        lighting: litUnlit(0.90, 0.10),
      }),
      happy: poseOv({ transform: { position: [cx, cy + 0.108] } }),
      angry: poseOv({ transform: { position: [cx, cy + 0.084], rotation: rotation + 6 } }),
      surprise: poseOv({ transform: { position: [cx, cy + 0.118] } }),
    },
  };
}

function makeNostrilPair(idPrefix: string, opacity: number, tint: Vec3 = [0.227, 0.133, 0.125]): FacePart[] {
  return ([-1, 1] as const).map((side) => {
    const tag = side < 0 ? 'l' : 'r';
    const isLeft = side < 0;
    return {
      id: `${idPrefix}_nostril_${tag}`,
      name: `Nostril (${tag.toUpperCase()})`,
      role: 'accent',
      visible: true,
      primitive: 'ellipse' as const,
      primitiveParams: {
        rx: 0.038,
        ry: 0.016,
        cornerRadius: 0.01,
        innerRatio: 0.6,
        points: 5,
        upperArch: 0.8,
        lowerArch: 0.6,
        upperPeak: 0.5,
        innerDrop: 0,
        outerLift: 0,
        thickness: 0.08,
        cupidBow: 0.8,
        gradient: false,
        segments: 14,
        rings: 1,
      },
      repeat: { mode: 'none' as const, count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface' as const,
      masks: [],
      bindings: { blink: 0, winkSide: 'none' as const, gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate' as const,
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [side * 0.068, -0.258], mirrorX: isLeft, rotation: -16, normalOffset: 0.00108 }),
          opacity,
          tint,
          layer: 2,
          lighting: litUnlit(0.90, 0.10),
        }),
      },
    };
  });
}

// ---------------------------------------------------------------------------
// 8. PORCELAIN DOLL — large luminous almond eyes, limbal-ring depth, dual
//    catchlights, tapered winged upper lashes, feathered arched brows, subtle
//    nose-tip accent, soft sculpted rose-gloss lips.
// ---------------------------------------------------------------------------
export function createPorcelainDollFaceDoc(): FaceDocument {
  const parts: FacePart[] = [];
  const masks: Record<string, FaceDocument['masks'][string]> = {};

  const eyeParams = {
    rx: 0.286,
    ry: 0.146,
    cornerRadius: 0.02,
    innerRatio: 0.6,
    points: 5,
    upperArch: 0.94,
    lowerArch: 0.84,
    upperPeak: 0.44,
    innerDrop: -0.16,
    outerLift: 0.15,
    thickness: 0.18,
    cupidBow: 0.8,
    gradient: true,
    segments: 34,
    rings: 3,
  };

  for (const side of [-1, 1] as const) {
    const tag = side < 0 ? 'l' : 'r';
    const isLeft = side < 0;
    const cx = side * 0.470;
    const cy = 0.238;
    const maskId = `pd_ap_${tag}`;
    const scleraId = `pd_sclera_${tag}`;
    masks[maskId] = {
      type: 'aperture',
      center: [0, 0],
      radius: [eyeParams.rx, eyeParams.ry],
      controllerPartId: scleraId,
      softness: 0.010,
      mirrorX: false,
    };

    // Soft warm-taupe orbital eyeshadow wash sitting inside the recessed upper socket
    parts.push(makeEyeshadowCrease('pd', tag, isLeft, cx, cy, eyeParams.rx * 1.06, [0.42, 0.24, 0.25], 0.24, 0.074, 2.5));

    // Delicate double-eyelid crease line sitting cleanly above the upper lashline
    parts.push({
      id: `pd_crease_${tag}`,
      name: `Upper Lid Crease (${tag.toUpperCase()})`,
      role: 'eyelid',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        rx: eyeParams.rx * 0.88,
        ry: 0.056,
        cornerRadius: 0.01,
        innerRatio: 0.6,
        points: 5,
        upperArch: 0.90,
        lowerArch: 0.5,
        upperPeak: 0.48,
        innerDrop: -0.08,
        outerLift: 0.08,
        thickness: 0.013,
        cupidBow: 0.8,
        gradient: false,
        segments: 26,
        rings: 1,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0.05, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy + 0.118], mirrorX: isLeft, rotation: 2.0, normalOffset: 0.00072 }),
          opacity: 0.22,
          tint: [0.34, 0.19, 0.20],
          layer: 0,
          lighting: litUnlit(0.75, 0.25),
        }),
      },
    });

    parts.push({
      id: scleraId,
      name: `Porcelain Sclera (${tag.toUpperCase()})`,
      role: 'eye_sclera',
      visible: true,
      primitive: 'almond',
      primitiveParams: eyeParams,
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 1.0, winkSide: isLeft ? 'left' : 'right', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 2.0, normalOffset: 0.00078 }),
          tint: [0.92, 0.89, 0.90],
          secondaryTint: [0.76, 0.66, 0.69],
          aperture: createDefaultAperture({ openness: 0.90, lidSlope: 0, lidCurvature: 0.24 }),
          layer: 1,
          lighting: litUnlit(0.72, 0.28),
        }),
        happy: poseOv({ transform: { position: [cx, cy + 0.010], scale: [1.03, 0.90], rotation: 4.5 }, aperture: { openness: 0.62 } }),
        sad: poseOv({ transform: { position: [cx, cy - 0.012], rotation: -6.5 }, aperture: { openness: 0.70 } }),
        angry: poseOv({ transform: { position: [cx, cy - 0.008], rotation: 9.0, scale: [1.02, 0.80] }, aperture: { openness: 0.58 } }),
        fear: poseOv({ transform: { position: [cx, cy + 0.010], scale: [1.06, 1.16] }, aperture: { openness: 1.0 } }),
        surprise: poseOv({ transform: { position: [cx, cy + 0.014], scale: [1.08, 1.22] }, aperture: { openness: 1.0 } }),
        disgust: poseOv({ transform: { position: [cx, cy - 0.006], rotation: 5.5, scale: [1.01, 0.82] }, aperture: { openness: 0.54 } }),
      },
    });

    parts.push({
      id: `pd_iris_${tag}`,
      name: `Porcelain Iris (${tag.toUpperCase()})`,
      role: 'iris',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.168, ry: 0.172, cornerRadius: 0.02, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.15, cupidBow: 0.8, gradient: true, segments: 34, rings: 3,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.52, gazeY: 0.34, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          // Tucked gently under the upper lid with focused direct-to-viewer gaze alignment
          transform: createDefaultTransform({ position: [cx + side * 0.004, cy + 0.024], normalOffset: 0.00094 }),
          // Deep smoky espresso-plum upper iris warming into luminous amber-hazel lower crescent
          tint: [0.18, 0.12, 0.15],
          secondaryTint: [0.60, 0.44, 0.38],
          layer: 2,
          lighting: litUnlit(0.90, 0.10, [0.38, 0.25, 0.22], 0.06),
        }),
        happy: poseOv({ transform: { position: [cx + side * 0.004, cy + 0.032], scale: [1.03, 1.03] } }),
        angry: poseOv({ transform: { position: [cx + side * 0.004, cy + 0.020], scale: [0.95, 0.95] } }),
        surprise: poseOv({ transform: { position: [cx + side * 0.004, cy + 0.028], scale: [0.88, 0.88] } }),
      },
    });

    parts.push({
      id: `pd_pupil_${tag}`,
      name: `Porcelain Pupil (${tag.toUpperCase()})`,
      role: 'pupil',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.064, ry: 0.070, cornerRadius: 0.02, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.15, cupidBow: 0.8, gradient: false, segments: 22, rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.58, gazeY: 0.38, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.004, cy + 0.024], normalOffset: 0.00102 }),
          tint: [0.03, 0.02, 0.035],
          layer: 3,
          lighting: litUnlit(1, 0),
        }),
        happy: poseOv({ transform: { position: [cx + side * 0.004, cy + 0.032], scale: [1.08, 1.08] } }),
        angry: poseOv({ transform: { position: [cx + side * 0.004, cy + 0.020], scale: [0.76, 0.96] } }),
        surprise: poseOv({ transform: { position: [cx + side * 0.004, cy + 0.028], scale: [0.70, 0.70] } }),
      },
    });

    // Crisp directional studio catchlight (upper-left primary + tiny soft lower-right bounce)
    parts.push({
      id: `pd_glint_a_${tag}`,
      name: `Primary Catchlight (${tag.toUpperCase()})`,
      role: 'highlight',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.026, ry: 0.020, cornerRadius: 0.01, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.1, cupidBow: 0.8, gradient: false, segments: 14, rings: 1,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.25, gazeY: 0.20, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.004 - 0.044, cy + 0.052], rotation: -20, normalOffset: 0.00108 }),
          opacity: 0.94,
          tint: [1, 0.98, 0.96],
          layer: 4,
          lighting: litEmissive([1, 0.98, 0.96], 0.30),
        }),
        happy: poseOv({ transform: { position: [cx + side * 0.004 - 0.044, cy + 0.060], scale: [1.1, 1.1] } }),
      },
    });

    parts.push({
      id: `pd_glint_b_${tag}`,
      name: `Secondary Catchlight (${tag.toUpperCase()})`,
      role: 'highlight',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.011, ry: 0.009, cornerRadius: 0.01, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.1, cupidBow: 0.8, gradient: false, segments: 12, rings: 1,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.22, gazeY: 0.18, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.004 + 0.046, cy - 0.008], normalOffset: 0.00108 }),
          opacity: 0.68,
          tint: [0.98, 0.94, 0.92],
          layer: 4,
          lighting: litEmissive([0.98, 0.94, 0.92], 0.20),
        }),
        happy: poseOv({ transform: { position: [cx + side * 0.004 + 0.046, cy + 0.000], scale: [1.15, 1.15] } }),
      },
    });

    // Soft delicate lower lashline
    parts.push({
      id: `pd_lower_lid_${tag}`,
      name: `Lower Lashline (${tag.toUpperCase()})`,
      role: 'lower_lid',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        ...eyeParams,
        thickness: 0.022,
        segments: 24,
        lidControllerPartId: scleraId,
        lidEdge: 'lower',
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 2.0, normalOffset: 0.00116 }),
          opacity: 0.42,
          tint: [0.16, 0.11, 0.12],
          layer: 4,
          lighting: litUnlit(0.88, 0.12),
        }),
      },
    });

    // Velvety tapered winged upper lashline (refined weight, never clunky)
    parts.push({
      id: `pd_lash_${tag}`,
      name: `Winged Upper Lash (${tag.toUpperCase()})`,
      role: 'eyelash',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        ...eyeParams,
        thickness: 0.056,
        segments: 34,
        lidControllerPartId: scleraId,
        lidEdge: 'upper',
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 2.0, normalOffset: 0.00122 }),
          tint: [0.075, 0.052, 0.060],
          layer: 5,
          lighting: litUnlit(0.95, 0.05),
        }),
      },
    });

    // Natural editorial feathered brow (graceful lift above lid crease like R15 / R11)
    parts.push({
      id: `pd_brow_${tag}`,
      name: `Feathered Brow (${tag.toUpperCase()})`,
      role: 'brow',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        rx: 0.296, ry: 0.056, cornerRadius: 0.01, innerRatio: 0.6, points: 5,
        upperArch: 0.78, lowerArch: 0.45, upperPeak: 0.62, innerDrop: 0, outerLift: 0,
        thickness: 0.054, cupidBow: 0.8, gradient: false, segments: 28, rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.04, gazeY: 0.10, speech: 0, bob: 0.08, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx - side * 0.004, cy + 0.232], mirrorX: isLeft, rotation: -0.5, normalOffset: 0.00108 }),
          opacity: 0.80,
          tint: [0.20, 0.14, 0.14],
          layer: 6,
          lighting: litUnlit(0.84, 0.16),
        }),
        happy: poseOv({ transform: { position: [cx - side * 0.004, cy + 0.256], rotation: 2.0 } }),
        sad: poseOv({ transform: { position: [cx - side * 0.010, cy + 0.238], rotation: -10.5 } }),
        angry: poseOv({ transform: { position: [cx - side * 0.004, cy + 0.206], rotation: 10.5 } }),
        surprise: poseOv({ transform: { position: [cx - side * 0.004, cy + 0.290], rotation: 1.5 } }),
        fear: poseOv({ transform: { position: [cx - side * 0.010, cy + 0.272], rotation: -8.5 } }),
        disgust: poseOv({ transform: { position: [cx - side * 0.004, cy + 0.214], rotation: isLeft ? -4.0 : 9.0 } }),
      },
    });
  }

  parts.push(
    makeStandardNose({ idPrefix: 'pd', opacity: 0.07, scale: [0.68, 0.62], tint: [0.44, 0.24, 0.26] }),
    ...makeNostrilPair('pd', 0.24),
    ...makeStandardMouthGroup({
      idPrefix: 'pd',
      mouthY: -0.506,
      rx: 0.296,
      ry: 0.132,
      upperArch: 0.66,
      lowerArch: 0.90,
      cupidBow: 0.84,
      upperTint: [0.66, 0.34, 0.38],
      upperSecondary: [0.50, 0.22, 0.26],
      lowerTint: [0.80, 0.48, 0.50],
      lowerSecondary: [0.64, 0.32, 0.36],
      seamTint: [0.28, 0.11, 0.14],
      upperOpacity: 0.84,
      lowerOpacity: 0.82,
      seamOpacity: 0.56,
      includeGloss: true,
      glossOpacity: 0.22,
      glossTint: [0.99, 0.92, 0.91],
      fullness: 1.06,
      curveArch: 0.11,
    }),
  );

  return FaceDocumentSchema.parse({
    version: 1,
    id: 'porcelain_doll',
    name: 'Porcelain Doll',
    description: 'Luminous large almond eyes with limbal-ring depth, dual catchlights, winged upper lashes, feathered brows, and soft sculpted rose-gloss lips.',
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.076, 0.082],
    anchorOffset: [0, -0.024, 0.086],
    style: { steppedFps: 0, dampingTau: 0.08, autoBlink: true, profileFadeStart: 0.36, profileFadeEnd: 0.10, seed: 204 },
    masks,
    parts,
  });
}

// ---------------------------------------------------------------------------
// 9. ANIME SHARP — bold tapered upper lash wing, crisp high-contrast iris,
//    slender arched brows, minimal nose dot, petite graphic mouth line.
// ---------------------------------------------------------------------------
export function createAnimeSharpFaceDoc(): FaceDocument {
  const parts: FacePart[] = [];
  const masks: Record<string, FaceDocument['masks'][string]> = {};

  const eyeParams = {
    rx: 0.279,
    ry: 0.136,
    cornerRadius: 0.01,
    innerRatio: 0.6,
    points: 5,
    upperArch: 0.94,
    lowerArch: 0.72,
    upperPeak: 0.44,
    innerDrop: -0.18,
    outerLift: 0.24,
    thickness: 0.18,
    cupidBow: 0.8,
    gradient: true,
    segments: 32,
    rings: 3,
  };

  for (const side of [-1, 1] as const) {
    const tag = side < 0 ? 'l' : 'r';
    const isLeft = side < 0;
    const cx = side * 0.478;
    const cy = 0.242;
    const maskId = `an_ap_${tag}`;
    const scleraId = `an_sclera_${tag}`;
    masks[maskId] = {
      type: 'aperture',
      center: [0, 0],
      radius: [eyeParams.rx, eyeParams.ry],
      controllerPartId: scleraId,
      softness: 0.006,
      mirrorX: false,
    };

    // Soft smoky upper-lid crease shadow midway to brow
    parts.push(makeEyeshadowCrease('an', tag, isLeft, cx, cy, eyeParams.rx, [0.322, 0.243, 0.290], 0.15, 0.056, 3.5));

    parts.push({
      id: scleraId,
      name: `Anime Sclera (${tag.toUpperCase()})`,
      role: 'eye_sclera',
      visible: true,
      primitive: 'almond',
      primitiveParams: eyeParams,
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 1.0, winkSide: isLeft ? 'left' : 'right', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 3.5, normalOffset: 0.00082 }),
          tint: [0.98, 0.97, 0.99],
          secondaryTint: [0.80, 0.78, 0.86],
          aperture: createDefaultAperture({ openness: 0.94, lidSlope: 0, lidCurvature: 0.22 }),
          layer: 1,
          lighting: litUnlit(0.92, 0.08),
        }),
        happy: poseOv({ transform: { position: [cx, cy + 0.012], scale: [1.04, 0.86], rotation: 6.0 }, aperture: { openness: 0.54 } }),
        sad: poseOv({ transform: { position: [cx, cy - 0.014], rotation: -7.5 }, aperture: { openness: 0.68 } }),
        angry: poseOv({ transform: { position: [cx, cy - 0.010], rotation: 11.5, scale: [1.04, 0.76] }, aperture: { openness: 0.58 } }),
        fear: poseOv({ transform: { position: [cx, cy + 0.012], scale: [1.06, 1.18] }, aperture: { openness: 1.0 } }),
        surprise: poseOv({ transform: { position: [cx, cy + 0.016], scale: [1.08, 1.24] }, aperture: { openness: 1.0 } }),
        disgust: poseOv({ transform: { position: [cx, cy - 0.008], rotation: 7.0, scale: [1.02, 0.78] }, aperture: { openness: 0.50 } }),
      },
    });

    parts.push({
      id: `an_iris_${tag}`,
      name: `Anime Iris (${tag.toUpperCase()})`,
      role: 'iris',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.184, ry: 0.194, cornerRadius: 0.02, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.15, cupidBow: 0.8, gradient: true, segments: 32, rings: 3,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.54, gazeY: 0.36, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.018, cy + 0.028], normalOffset: 0.00098 }),
          tint: [0.08, 0.14, 0.34],
          secondaryTint: [0.22, 0.68, 0.96],
          layer: 2,
          lighting: litUnlit(0.95, 0.05, [0.16, 0.52, 0.85], 0.10),
        }),
        happy: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.036], scale: [1.03, 1.03] } }),
        angry: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.024], scale: [0.92, 0.92] } }),
        surprise: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.030], scale: [0.80, 0.80] } }),
      },
    });

    parts.push({
      id: `an_pupil_${tag}`,
      name: `Anime Pupil (${tag.toUpperCase()})`,
      role: 'pupil',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.060, ry: 0.076, cornerRadius: 0.02, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.15, cupidBow: 0.8, gradient: false, segments: 20, rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.60, gazeY: 0.40, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.018, cy + 0.028], normalOffset: 0.00106 }),
          tint: [0.02, 0.02, 0.06],
          layer: 3,
          lighting: litUnlit(1, 0),
        }),
        angry: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.024], scale: [0.68, 0.95] } }),
        surprise: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.030], scale: [0.62, 0.62] } }),
      },
    });

    // Crisp dual anime highlights
    parts.push({
      id: `an_glint_a_${tag}`,
      name: `Anime Catchlight A (${tag.toUpperCase()})`,
      role: 'highlight',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.036, ry: 0.028, cornerRadius: 0.01, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.1, cupidBow: 0.8, gradient: false, segments: 14, rings: 1,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.25, gazeY: 0.20, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.018 - 0.048, cy + 0.064], rotation: -14, normalOffset: 0.00112 }),
          opacity: 0.98,
          tint: [1, 1, 1],
          layer: 4,
          lighting: litEmissive([1, 1, 1], 0.40),
        }),
      },
    });

    parts.push({
      id: `an_glint_b_${tag}`,
      name: `Anime Catchlight B (${tag.toUpperCase()})`,
      role: 'highlight',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.015, ry: 0.015, cornerRadius: 0.01, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.1, cupidBow: 0.8, gradient: false, segments: 12, rings: 1,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.22, gazeY: 0.18, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.018 + 0.056, cy - 0.012], normalOffset: 0.00112 }),
          opacity: 0.88,
          tint: [0.92, 0.98, 1],
          layer: 4,
          lighting: litEmissive([0.92, 0.98, 1], 0.35),
        }),
      },
    });

    // Subtle soft lower-lid shadow/lash line
    parts.push({
      id: `an_lower_lid_${tag}`,
      name: `Anime Lower Lid (${tag.toUpperCase()})`,
      role: 'lower_lid',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        ...eyeParams,
        thickness: 0.022,
        segments: 24,
        lidControllerPartId: scleraId,
        lidEdge: 'lower',
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 3.5, normalOffset: 0.00120 }),
          opacity: 0.42,
          tint: [0.137, 0.102, 0.114], // #231a1d
          layer: 4,
          lighting: litUnlit(1, 0),
        }),
      },
    });

    // Bold tapered winged upper lash
    parts.push({
      id: `an_lash_${tag}`,
      name: `Bold Wing Lash (${tag.toUpperCase()})`,
      role: 'eyelash',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        ...eyeParams,
        thickness: 0.078,
        segments: 32,
        lidControllerPartId: scleraId,
        lidEdge: 'upper',
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 3.5, normalOffset: 0.00126 }),
          tint: [0.06, 0.05, 0.07],
          layer: 5,
          lighting: litUnlit(1, 0),
        }),
      },
    });

    // Lower, fuller, softer crisp arched brow
    parts.push({
      id: `an_brow_${tag}`,
      name: `Slender Brow (${tag.toUpperCase()})`,
      role: 'brow',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        rx: 0.258, ry: 0.064, cornerRadius: 0.01, innerRatio: 0.6, points: 5,
        upperArch: 0.80, lowerArch: 0.5, upperPeak: 0.62, innerDrop: 0, outerLift: 0,
        thickness: 0.042, cupidBow: 0.8, gradient: false, segments: 24, rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.04, gazeY: 0.12, speech: 0, bob: 0.08, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx - side * 0.012, cy + 0.186], mirrorX: isLeft, rotation: -1.5, normalOffset: 0.00114 }),
          tint: [0.094, 0.082, 0.094], // #181518
          layer: 6,
          lighting: litUnlit(1, 0),
        }),
        happy: poseOv({ transform: { position: [cx - side * 0.010, cy + 0.214], rotation: 2.0 } }),
        sad: poseOv({ transform: { position: [cx - side * 0.016, cy + 0.196], rotation: -13.0 } }),
        angry: poseOv({ transform: { position: [cx - side * 0.008, cy + 0.158], rotation: 14.0 } }),
        surprise: poseOv({ transform: { position: [cx - side * 0.010, cy + 0.252], rotation: 1.0 } }),
        fear: poseOv({ transform: { position: [cx - side * 0.016, cy + 0.232], rotation: -10.0 } }),
        disgust: poseOv({ transform: { position: [cx - side * 0.008, cy + 0.170], rotation: isLeft ? -4.0 : 10.0 } }),
      },
    });
  }

  parts.push(
    makeStandardNose({ idPrefix: 'an', opacity: 0.24, scale: [0.46, 0.42], tint: [0.22, 0.14, 0.18], posY: -0.244 }),
    ...makeStandardMouthGroup({
      idPrefix: 'an',
      mouthY: -0.556,
      rx: 0.253,
      ry: 0.072,
      upperArch: 0.34,
      lowerArch: 0.42,
      cupidBow: 0.24,
      upperTint: [0.42, 0.18, 0.24],
      upperSecondary: [0.28, 0.12, 0.16],
      lowerTint: [0.48, 0.22, 0.28],
      lowerSecondary: [0.34, 0.14, 0.20],
      seamTint: [0.06, 0.03, 0.06],
      upperOpacity: 0.16,
      lowerOpacity: 0.18,
      seamOpacity: 0.94,
      includeGloss: false,
      fullness: 0.58,
      curveArch: 0.05,
    }),
  );

  return FaceDocumentSchema.parse({
    version: 1,
    id: 'anime_sharp',
    name: 'Anime Sharp',
    description: 'High-contrast stylized anime eyes with bold winged upper lashes, crisp expressive iris, slender arched brows, minimal nose dot, and petite graphic mouth line.',
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.076, 0.082],
    anchorOffset: [0, -0.024, 0.086],
    style: { steppedFps: 0, dampingTau: 0.07, autoBlink: true, profileFadeStart: 0.34, profileFadeEnd: 0.08, seed: 305 },
    masks,
    parts,
  });
}

// ---------------------------------------------------------------------------
// 10. NOIR GLOW EYES — pure emissive glowing stylized almond/sharp eyes
//     (emissionStrength: 1.4, zero brow/nose/lip clutter). Easy color tint!
// ---------------------------------------------------------------------------
export function createNoirGlowEyesFaceDoc(): FaceDocument {
  const parts: FacePart[] = [];
  const masks: Record<string, FaceDocument['masks'][string]> = {};

  const eyeParams = {
    rx: 0.252,
    ry: 0.092,
    cornerRadius: 0.01,
    innerRatio: 0.6,
    points: 5,
    upperArch: 0.88,
    lowerArch: 0.58,
    upperPeak: 0.44,
    innerDrop: -0.22,
    outerLift: 0.26,
    thickness: 0.18,
    cupidBow: 0.8,
    gradient: false,
    segments: 32,
    rings: 3,
  };

  for (const side of [-1, 1] as const) {
    const tag = side < 0 ? 'l' : 'r';
    const isLeft = side < 0;
    const cx = side * 0.456;
    const cy = 0.268;
    const maskId = `ng_ap_${tag}`;
    const scleraId = `ng_eye_${tag}`;
    masks[maskId] = {
      type: 'aperture',
      center: [0, 0],
      radius: [eyeParams.rx, eyeParams.ry],
      controllerPartId: scleraId,
      softness: 0.006,
      mirrorX: false,
    };

    parts.push({
      id: scleraId,
      name: `Noir Glow Eye (${tag.toUpperCase()})`,
      role: 'eye_sclera',
      visible: true,
      primitive: 'almond',
      primitiveParams: eyeParams,
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 1.0, winkSide: isLeft ? 'left' : 'right', gazeX: 0.12, gazeY: 0.08, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 4.5, normalOffset: 0.0012 }),
          tint: [1, 1, 1],
          aperture: createDefaultAperture({ openness: 0.94, lidSlope: 0, lidCurvature: 0.18 }),
          layer: 5,
          lighting: litEmissive([1, 1, 1], 1.4),
        }),
        happy: poseOv({
          transform: { position: [cx, cy + 0.012], scale: [1.06, 0.80], rotation: 8.5 },
          aperture: { openness: 0.56 },
        }),
        sad: poseOv({
          transform: { position: [cx, cy - 0.014], rotation: -9.5, scale: [0.98, 0.92] },
          aperture: { openness: 0.66 },
        }),
        angry: poseOv({
          transform: { position: [cx, cy - 0.010], rotation: 15.0, scale: [1.08, 0.66] },
          aperture: { openness: 0.58 },
        }),
        fear: poseOv({
          transform: { position: [cx, cy + 0.012], scale: [1.04, 1.24], rotation: -2.0 },
          aperture: { openness: 1.0 },
        }),
        surprise: poseOv({
          transform: { position: [cx, cy + 0.016], scale: [1.10, 1.38], rotation: 1.0 },
          aperture: { openness: 1.0 },
        }),
        disgust: poseOv({
          transform: { position: [cx, cy - 0.008], rotation: 10.0, scale: [1.02, 0.68] },
          aperture: { openness: 0.48 },
        }),
      },
    });
  }

  return FaceDocumentSchema.parse({
    version: 1,
    id: 'noir_glow_eyes',
    name: 'Noir Glow Eyes',
    description: 'Pure emissive glowing sharp almond eyes with zero brow, nose, or lip clutter — built for pitch-black silhouettes and easy color tinting.',
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.076, 0.082],
    anchorOffset: [0, -0.024, 0.086],
    style: { steppedFps: 0, dampingTau: 0.07, autoBlink: true, profileFadeStart: 0.28, profileFadeEnd: 0.04, seed: 404 },
    masks,
    parts,
  });
}

// ---------------------------------------------------------------------------
// 11. NOIR GRIN — pure emissive glowing intense eyes + jagged graphic toothy
//     grin (emissionStrength: 1.3, high-contrast noir/symbiote silhouette).
// ---------------------------------------------------------------------------
export function createNoirGrinFaceDoc(): FaceDocument {
  const parts: FacePart[] = [];
  const masks: Record<string, FaceDocument['masks'][string]> = {};

  const eyeParams = {
    rx: 0.278,
    ry: 0.132,
    cornerRadius: 0.01,
    innerRatio: 0.6,
    points: 5,
    upperArch: 0.96,
    lowerArch: 0.72,
    upperPeak: 0.56,
    innerDrop: -0.28,
    outerLift: 0.34,
    thickness: 0.18,
    cupidBow: 0.8,
    gradient: false,
    segments: 32,
    rings: 3,
  };

  for (const side of [-1, 1] as const) {
    const tag = side < 0 ? 'l' : 'r';
    const isLeft = side < 0;
    const cx = side * 0.448;
    const cy = 0.272;
    const maskId = `ngrin_ap_${tag}`;
    const scleraId = `ngrin_eye_${tag}`;
    masks[maskId] = {
      type: 'aperture',
      center: [0, 0],
      radius: [eyeParams.rx, eyeParams.ry],
      controllerPartId: scleraId,
      softness: 0.006,
      mirrorX: false,
    };

    parts.push({
      id: scleraId,
      name: `Noir Grin Eye (${tag.toUpperCase()})`,
      role: 'eye_sclera',
      visible: true,
      primitive: 'almond',
      primitiveParams: eyeParams,
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 1.0, winkSide: isLeft ? 'left' : 'right', gazeX: 0.12, gazeY: 0.08, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 8.5, normalOffset: 0.0012 }),
          tint: [1, 1, 1],
          aperture: createDefaultAperture({ openness: 0.94, lidSlope: 0, lidCurvature: 0.24 }),
          layer: 5,
          lighting: litEmissive([1, 1, 1], 1.3),
        }),
        happy: poseOv({
          transform: { position: [cx, cy + 0.014], scale: [1.08, 0.88], rotation: 11.5 },
          aperture: { openness: 0.72 },
        }),
        sad: poseOv({
          transform: { position: [cx, cy - 0.012], rotation: -8.0, scale: [0.96, 0.88] },
          aperture: { openness: 0.64 },
        }),
        angry: poseOv({
          transform: { position: [cx, cy - 0.010], rotation: 18.0, scale: [1.10, 0.68] },
          aperture: { openness: 0.58 },
        }),
        fear: poseOv({
          transform: { position: [cx, cy + 0.014], scale: [1.06, 1.24], rotation: 0.0 },
          aperture: { openness: 1.0 },
        }),
        surprise: poseOv({
          transform: { position: [cx, cy + 0.018], scale: [1.12, 1.34], rotation: 2.0 },
          aperture: { openness: 1.0 },
        }),
        disgust: poseOv({
          transform: { position: [cx, cy - 0.008], rotation: 13.0, scale: [1.04, 0.70] },
          aperture: { openness: 0.50 },
        }),
      },
    });
  }

  // Jagged graphic symbiote-style toothy grin (pure emissive white)
  const mouthY = -0.530;
  const grinVerts: Array<[number, number]> = [];
  const toothPairs = 8;
  // Upper jagged edge (left -> right)
  for (let i = 0; i <= toothPairs * 2; i++) {
    const t = i / (toothPairs * 2);
    const x = (t * 2 - 1) * 0.56;
    const smileCurve = Math.pow(Math.abs(t * 2 - 1), 1.65) * 0.19;
    const toothDrop = i % 2 === 0 ? 0.068 : -0.022;
    grinVerts.push([x, smileCurve + toothDrop]);
  }
  // Lower jagged edge (right -> left)
  for (let i = toothPairs * 2; i >= 0; i--) {
    const t = i / (toothPairs * 2);
    const x = (t * 2 - 1) * 0.56;
    const smileCurve = Math.pow(Math.abs(t * 2 - 1), 1.65) * 0.19;
    const toothPeak = i % 2 === 0 ? -0.095 : -0.008;
    grinVerts.push([x, smileCurve + toothPeak]);
  }

  parts.push({
    id: 'ngrin_teeth',
    name: 'Noir Jagged Grin',
    role: 'teeth',
    visible: true,
    primitive: 'polygon',
    primitiveParams: {
      rx: 0.56, ry: 0.22, cornerRadius: 0, innerRatio: 0.5, points: 3,
      upperArch: 0, lowerArch: 0, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
      thickness: 0.04, cupidBow: 0, gradient: false, segments: 24, rings: 2,
      vertices: grinVerts,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0.85, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, mouthY], normalOffset: 0.0012 }),
        tint: [1, 1, 1],
        layer: 5,
        lighting: litEmissive([1, 1, 1], 1.3),
      }),
      happy: poseOv({ transform: { position: [0, mouthY + 0.014], scale: [1.10, 1.18] } }),
      sad: poseOv({ transform: { position: [0, mouthY - 0.024], scale: [0.84, 0.72], rotation: 180 } }),
      angry: poseOv({ transform: { position: [0, mouthY - 0.006], scale: [1.08, 1.24] } }),
      surprise: poseOv({ transform: { position: [0, mouthY - 0.012], scale: [0.82, 1.48] } }),
      fear: poseOv({ transform: { position: [0, mouthY - 0.010], scale: [0.92, 1.30] } }),
      disgust: poseOv({ transform: { position: [0.02, mouthY - 0.006], scale: [0.94, 0.88], rotation: -6 } }),
    },
  });

  return FaceDocumentSchema.parse({
    version: 1,
    id: 'noir_grin',
    name: 'Noir Grin',
    description: 'High-contrast silhouette face with wide glowing emissive eyes and a jagged graphic toothy grin.',
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.076, 0.082],
    anchorOffset: [0, -0.024, 0.086],
    style: { steppedFps: 0, dampingTau: 0.07, autoBlink: true, profileFadeStart: 0.28, profileFadeEnd: 0.04, seed: 409 },
    masks,
    parts,
  });
}

// ---------------------------------------------------------------------------
// 12. MASC CLEAN — restrained thinner upper lash (no flared wing), stronger
//     straighter masculine brows, focused iris proportions, subtle matte lips.
// ---------------------------------------------------------------------------
export function createMascCleanFaceDoc(): FaceDocument {
  const parts: FacePart[] = [];
  const masks: Record<string, FaceDocument['masks'][string]> = {};

  const eyeParams = {
    rx: 0.261,
    ry: 0.090,
    cornerRadius: 0.02,
    innerRatio: 0.6,
    points: 5,
    upperArch: 0.78,
    lowerArch: 0.62,
    upperPeak: 0.50,
    innerDrop: -0.06,
    outerLift: 0.0, // Clean straight masculine corner (no wing flick)
    thickness: 0.16,
    cupidBow: 0.8,
    gradient: true,
    segments: 32,
    rings: 3,
  };

  for (const side of [-1, 1] as const) {
    const tag = side < 0 ? 'l' : 'r';
    const isLeft = side < 0;
    const cx = side * 0.478;
    const cy = 0.246;
    const maskId = `mc_ap_${tag}`;
    const scleraId = `mc_sclera_${tag}`;
    masks[maskId] = {
      type: 'aperture',
      center: [0, 0],
      radius: [eyeParams.rx, eyeParams.ry],
      controllerPartId: scleraId,
      softness: 0.008,
      mirrorX: false,
    };

    parts.push({
      id: scleraId,
      name: `Clean Sclera (${tag.toUpperCase()})`,
      role: 'eye_sclera',
      visible: true,
      primitive: 'almond',
      primitiveParams: eyeParams,
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 1.0, winkSide: isLeft ? 'left' : 'right', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 0.5, normalOffset: 0.00082 }),
          tint: [0.92, 0.89, 0.88],
          secondaryTint: [0.68, 0.62, 0.62],
          aperture: createDefaultAperture({ openness: 0.90, lidSlope: 0, lidCurvature: 0.18 }),
          layer: 1,
          lighting: litUnlit(0.76, 0.24),
        }),
        happy: poseOv({ transform: { position: [cx, cy + 0.008], scale: [1.03, 0.88], rotation: 2.5 }, aperture: { openness: 0.62 } }),
        sad: poseOv({ transform: { position: [cx, cy - 0.010], rotation: -5.5 }, aperture: { openness: 0.68 } }),
        angry: poseOv({ transform: { position: [cx, cy - 0.008], rotation: 6.5, scale: [1.02, 0.80] }, aperture: { openness: 0.58 } }),
        fear: poseOv({ transform: { position: [cx, cy + 0.008], scale: [1.04, 1.14] }, aperture: { openness: 1.0 } }),
        surprise: poseOv({ transform: { position: [cx, cy + 0.012], scale: [1.06, 1.20] }, aperture: { openness: 1.0 } }),
        disgust: poseOv({ transform: { position: [cx, cy - 0.006], rotation: 4.5, scale: [1.01, 0.80] }, aperture: { openness: 0.54 } }),
      },
    });

    parts.push({
      id: `mc_iris_${tag}`,
      name: `Clean Iris (${tag.toUpperCase()})`,
      role: 'iris',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.132, ry: 0.132, cornerRadius: 0.02, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.15, cupidBow: 0.8, gradient: true, segments: 32, rings: 3,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.50, gazeY: 0.34, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.018, cy + 0.024], normalOffset: 0.00098 }),
          tint: [0.18, 0.24, 0.20],
          secondaryTint: [0.36, 0.44, 0.34],
          layer: 2,
          lighting: litUnlit(0.86, 0.14),
        }),
        angry: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.020], scale: [0.94, 0.94] } }),
        surprise: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.028], scale: [0.84, 0.84] } }),
      },
    });

    parts.push({
      id: `mc_pupil_${tag}`,
      name: `Clean Pupil (${tag.toUpperCase()})`,
      role: 'pupil',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.046, ry: 0.048, cornerRadius: 0.02, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.15, cupidBow: 0.8, gradient: false, segments: 20, rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.56, gazeY: 0.38, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.018, cy + 0.024], normalOffset: 0.00106 }),
          tint: [0.03, 0.03, 0.04],
          layer: 3,
          lighting: litUnlit(1, 0),
        }),
        angry: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.020], scale: [0.78, 0.95] } }),
        surprise: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.028], scale: [0.68, 0.68] } }),
      },
    });

    parts.push({
      id: `mc_glint_${tag}`,
      name: `Subtle Catchlight (${tag.toUpperCase()})`,
      role: 'highlight',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.018, ry: 0.015, cornerRadius: 0.01, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.1, cupidBow: 0.8, gradient: false, segments: 12, rings: 1,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.24, gazeY: 0.20, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.018 - 0.028, cy + 0.044], normalOffset: 0.00112 }),
          opacity: 0.78,
          tint: [0.98, 0.98, 0.99],
          layer: 4,
          lighting: litEmissive([0.98, 0.98, 0.99], 0.22),
        }),
      },
    });

    // Restrained thinner upper lash line (no flared wing)
    parts.push({
      id: `mc_lash_${tag}`,
      name: `Restrained Upper Lash (${tag.toUpperCase()})`,
      role: 'eyelash',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        ...eyeParams,
        thickness: 0.036,
        segments: 28,
        lidControllerPartId: scleraId,
        lidEdge: 'upper',
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 0.5, normalOffset: 0.00126 }),
          tint: [0.094, 0.082, 0.094],
          layer: 5,
          lighting: litUnlit(0.95, 0.05),
        }),
      },
    });

    // Stronger straighter masculine brow (lowered closer to eye)
    parts.push({
      id: `mc_brow_${tag}`,
      name: `Straight Masculine Brow (${tag.toUpperCase()})`,
      role: 'brow',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        rx: 0.274, ry: 0.036, cornerRadius: 0.01, innerRatio: 0.6, points: 5,
        upperArch: 0.34, lowerArch: 0.3, upperPeak: 0.66, innerDrop: 0, outerLift: 0,
        thickness: 0.058, cupidBow: 0.6, gradient: false, segments: 24, rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.04, gazeY: 0.08, speech: 0, bob: 0.06, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx - side * 0.016, cy + 0.122], mirrorX: isLeft, rotation: -0.5, normalOffset: 0.00114 }),
          tint: [0.094, 0.082, 0.094], // #181518
          layer: 6,
          lighting: litUnlit(0.90, 0.10),
        }),
        happy: poseOv({ transform: { position: [cx - side * 0.014, cy + 0.146], rotation: 1.5 } }),
        sad: poseOv({ transform: { position: [cx - side * 0.018, cy + 0.132], rotation: -10.5 } }),
        angry: poseOv({ transform: { position: [cx - side * 0.010, cy + 0.104], rotation: 9.5 } }),
        surprise: poseOv({ transform: { position: [cx - side * 0.014, cy + 0.182], rotation: 0.5 } }),
        fear: poseOv({ transform: { position: [cx - side * 0.018, cy + 0.164], rotation: -8.0 } }),
        disgust: poseOv({ transform: { position: [cx - side * 0.012, cy + 0.110], rotation: isLeft ? -3.0 : 8.5 } }),
      },
    });
  }

  parts.push(
    makeStandardNose({ idPrefix: 'mc', opacity: 0.20, scale: [0.84, 0.72], tint: [0.34, 0.24, 0.22] }),
    ...makeStandardMouthGroup({
      idPrefix: 'mc',
      mouthY: -0.558,
      rx: 0.380,
      ry: 0.078,
      upperArch: 0.36,
      lowerArch: 0.56,
      cupidBow: 0.38,
      upperTint: [0.620, 0.427, 0.400],     // #9e6d66 matte natural lip
      upperSecondary: [0.44, 0.28, 0.27],
      lowerTint: [0.620, 0.427, 0.400],     // #9e6d66
      lowerSecondary: [0.46, 0.30, 0.28],
      seamTint: [0.18, 0.09, 0.09],
      upperOpacity: 0.34,
      lowerOpacity: 0.38,
      seamOpacity: 0.78,
      includeGloss: false,
      fullness: 0.86,
      curveArch: 0.02,
    }),
  );

  return FaceDocumentSchema.parse({
    version: 1,
    id: 'masc_clean',
    name: 'Masc Clean',
    description: 'Clean masculine framing with restrained thin upper lashes, stronger straighter brows, focused irises, and matte natural lips.',
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.076, 0.082],
    anchorOffset: [0, -0.024, 0.086],
    style: { steppedFps: 0, dampingTau: 0.08, autoBlink: true, profileFadeStart: 0.36, profileFadeEnd: 0.10, seed: 501 },
    masks,
    parts,
  });
}

// ---------------------------------------------------------------------------
// 13. MASC INTENSE — sharper angular masculine brows with slight inner dip,
//     narrower intense eye framing, clean restrained lower-lid accent, matte lip.
// ---------------------------------------------------------------------------
export function createMascIntenseFaceDoc(): FaceDocument {
  const parts: FacePart[] = [];
  const masks: Record<string, FaceDocument['masks'][string]> = {};

  const eyeParams = {
    rx: 0.266,
    ry: 0.072,
    cornerRadius: 0.01,
    innerRatio: 0.6,
    points: 5,
    upperArch: 0.74,
    lowerArch: 0.50,
    upperPeak: 0.46,
    innerDrop: -0.06,
    outerLift: 0.0, // Clean straight masculine corner (no wing flick)
    thickness: 0.16,
    cupidBow: 0.8,
    gradient: true,
    segments: 32,
    rings: 3,
  };

  for (const side of [-1, 1] as const) {
    const tag = side < 0 ? 'l' : 'r';
    const isLeft = side < 0;
    const cx = side * 0.478;
    const cy = 0.244;
    const maskId = `mi_ap_${tag}`;
    const scleraId = `mi_sclera_${tag}`;
    masks[maskId] = {
      type: 'aperture',
      center: [0, 0],
      radius: [eyeParams.rx, eyeParams.ry],
      controllerPartId: scleraId,
      softness: 0.008,
      mirrorX: false,
    };

    parts.push({
      id: scleraId,
      name: `Intense Sclera (${tag.toUpperCase()})`,
      role: 'eye_sclera',
      visible: true,
      primitive: 'almond',
      primitiveParams: eyeParams,
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 1.0, winkSide: isLeft ? 'left' : 'right', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 2.0, normalOffset: 0.00082 }),
          tint: [0.90, 0.87, 0.86],
          secondaryTint: [0.64, 0.56, 0.58],
          aperture: createDefaultAperture({ openness: 0.86, lidSlope: 0, lidCurvature: 0.16 }),
          layer: 1,
          lighting: litUnlit(0.74, 0.26),
        }),
        happy: poseOv({ transform: { position: [cx, cy + 0.008], scale: [1.03, 0.88], rotation: 3.5 }, aperture: { openness: 0.62 } }),
        sad: poseOv({ transform: { position: [cx, cy - 0.010], rotation: -5.5 }, aperture: { openness: 0.68 } }),
        angry: poseOv({ transform: { position: [cx, cy - 0.008], rotation: 9.0, scale: [1.04, 0.78] }, aperture: { openness: 0.56 } }),
        fear: poseOv({ transform: { position: [cx, cy + 0.008], scale: [1.04, 1.18] }, aperture: { openness: 1.0 } }),
        surprise: poseOv({ transform: { position: [cx, cy + 0.012], scale: [1.06, 1.26] }, aperture: { openness: 1.0 } }),
        disgust: poseOv({ transform: { position: [cx, cy - 0.006], rotation: 6.0, scale: [1.02, 0.78] }, aperture: { openness: 0.50 } }),
      },
    });

    parts.push({
      id: `mi_iris_${tag}`,
      name: `Intense Iris (${tag.toUpperCase()})`,
      role: 'iris',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.127, ry: 0.127, cornerRadius: 0.02, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.15, cupidBow: 0.8, gradient: true, segments: 32, rings: 3,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.50, gazeY: 0.34, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.018, cy + 0.026], normalOffset: 0.00098 }),
          tint: [0.16, 0.18, 0.24],
          secondaryTint: [0.34, 0.44, 0.56],
          layer: 2,
          lighting: litUnlit(0.86, 0.14),
        }),
        angry: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.022], scale: [0.92, 0.92] } }),
        surprise: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.028], scale: [0.80, 0.80] } }),
      },
    });

    parts.push({
      id: `mi_pupil_${tag}`,
      name: `Intense Pupil (${tag.toUpperCase()})`,
      role: 'pupil',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.042, ry: 0.046, cornerRadius: 0.02, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.15, cupidBow: 0.8, gradient: false, segments: 20, rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.56, gazeY: 0.38, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.018, cy + 0.026], normalOffset: 0.00106 }),
          tint: [0.025, 0.025, 0.035],
          layer: 3,
          lighting: litUnlit(1, 0),
        }),
        angry: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.022], scale: [0.72, 0.96] } }),
        surprise: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.028], scale: [0.64, 0.64] } }),
      },
    });

    parts.push({
      id: `mi_glint_${tag}`,
      name: `Focused Catchlight (${tag.toUpperCase()})`,
      role: 'highlight',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.016, ry: 0.014, cornerRadius: 0.01, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.1, cupidBow: 0.8, gradient: false, segments: 12, rings: 1,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.24, gazeY: 0.20, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.018 - 0.026, cy + 0.042], normalOffset: 0.00112 }),
          opacity: 0.72,
          tint: [0.96, 0.97, 1],
          layer: 4,
          lighting: litEmissive([0.96, 0.97, 1], 0.20),
        }),
      },
    });

    // Clean restrained lower-lid accent
    parts.push({
      id: `mi_lower_lid_${tag}`,
      name: `Lower Lid Accent (${tag.toUpperCase()})`,
      role: 'lower_lid',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        ...eyeParams,
        thickness: 0.020,
        segments: 20,
        lidControllerPartId: scleraId,
        lidEdge: 'lower',
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 2.0, normalOffset: 0.00120 }),
          opacity: 0.42,
          tint: [0.16, 0.12, 0.14],
          layer: 4,
          lighting: litUnlit(0.9, 0.1),
        }),
      },
    });

    // Restrained crisp upper lash line
    parts.push({
      id: `mi_lash_${tag}`,
      name: `Upper Lash (${tag.toUpperCase()})`,
      role: 'eyelash',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        ...eyeParams,
        thickness: 0.042,
        segments: 28,
        lidControllerPartId: scleraId,
        lidEdge: 'upper',
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 2.0, normalOffset: 0.00126 }),
          tint: [0.094, 0.082, 0.094],
          layer: 5,
          lighting: litUnlit(0.95, 0.05),
        }),
      },
    });

    // Sharper angular masculine brow with slight inner dip (lowered closer to eye)
    parts.push({
      id: `mi_brow_${tag}`,
      name: `Angular Intense Brow (${tag.toUpperCase()})`,
      role: 'brow',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        rx: 0.276, ry: 0.052, cornerRadius: 0.01, innerRatio: 0.6, points: 5,
        upperArch: 0.48, lowerArch: 0.35, upperPeak: 0.72, innerDrop: 0, outerLift: 0,
        thickness: 0.062, cupidBow: 0.6, gradient: false, segments: 24, rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.04, gazeY: 0.08, speech: 0, bob: 0.06, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx - side * 0.018, cy + 0.110], mirrorX: isLeft, rotation: 4.5, normalOffset: 0.00114 }),
          tint: [0.094, 0.082, 0.094], // #181518
          layer: 6,
          lighting: litUnlit(0.92, 0.08),
        }),
        happy: poseOv({ transform: { position: [cx - side * 0.016, cy + 0.138], rotation: 2.0 } }),
        sad: poseOv({ transform: { position: [cx - side * 0.020, cy + 0.126], rotation: -9.5 } }),
        angry: poseOv({ transform: { position: [cx - side * 0.012, cy + 0.096], rotation: 13.5 } }),
        surprise: poseOv({ transform: { position: [cx - side * 0.016, cy + 0.176], rotation: 1.0 } }),
        fear: poseOv({ transform: { position: [cx - side * 0.020, cy + 0.160], rotation: -7.5 } }),
        disgust: poseOv({ transform: { position: [cx - side * 0.014, cy + 0.102], rotation: isLeft ? -2.0 : 10.5 } }),
      },
    });
  }

  parts.push(
    makeStandardNose({ idPrefix: 'mi', opacity: 0.24, scale: [0.86, 0.74], tint: [0.30, 0.20, 0.20] }),
    ...makeStandardMouthGroup({
      idPrefix: 'mi',
      mouthY: -0.558,
      rx: 0.374,
      ry: 0.074,
      upperArch: 0.32,
      lowerArch: 0.50,
      cupidBow: 0.32,
      upperTint: [0.620, 0.427, 0.400],     // #9e6d66 matte natural lip
      upperSecondary: [0.42, 0.26, 0.25],
      lowerTint: [0.620, 0.427, 0.400],     // #9e6d66
      lowerSecondary: [0.44, 0.28, 0.27],
      seamTint: [0.16, 0.08, 0.08],
      upperOpacity: 0.34,
      lowerOpacity: 0.38,
      seamOpacity: 0.82,
      includeGloss: false,
      fullness: 0.82,
      curveArch: -0.02,
    }),
  );

  return FaceDocumentSchema.parse({
    version: 1,
    id: 'masc_intense',
    name: 'Masc Intense',
    description: 'Sharp masculine framing with angular dipped brows, narrower focused eyes, restrained lower-lid accent, and matte natural lip line.',
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.076, 0.082],
    anchorOffset: [0, -0.024, 0.086],
    style: { steppedFps: 0, dampingTau: 0.08, autoBlink: true, profileFadeStart: 0.36, profileFadeEnd: 0.10, seed: 502 },
    masks,
    parts,
  });
}

// ---------------------------------------------------------------------------
// 14. COMIC INK — Western comic book panel style (Black Widow / Catwoman):
//     bold winged upper lash, subtle outer lower-lash accent, sculpted arched
//     ink brows, high-contrast emerald iris, crisp nose mark, two-tone crimson
//     lips with bright horizontal lower-lip specular pill.
// ---------------------------------------------------------------------------
export function createComicInkFaceDoc(): FaceDocument {
  const parts: FacePart[] = [];
  const masks: Record<string, FaceDocument['masks'][string]> = {};

  const eyeParams = {
    rx: 0.274,
    ry: 0.105,
    cornerRadius: 0.01,
    innerRatio: 0.6,
    points: 5,
    upperArch: 0.92,
    lowerArch: 0.68,
    upperPeak: 0.46,
    innerDrop: -0.18,
    outerLift: 0.26,
    thickness: 0.18,
    cupidBow: 0.8,
    gradient: true,
    segments: 32,
    rings: 3,
  };

  for (const side of [-1, 1] as const) {
    const tag = side < 0 ? 'l' : 'r';
    const isLeft = side < 0;
    const cx = side * 0.478;
    const cy = 0.246;
    const maskId = `ci_ap_${tag}`;
    const scleraId = `ci_sclera_${tag}`;
    masks[maskId] = {
      type: 'aperture',
      center: [0, 0],
      radius: [eyeParams.rx, eyeParams.ry],
      controllerPartId: scleraId,
      softness: 0.006,
      mirrorX: false,
    };

    // Soft cool slate-plum eyeshadow / upper-lid crease depth midway to brow
    parts.push(makeEyeshadowCrease('ci', tag, isLeft, cx, cy, eyeParams.rx, [0.227, 0.196, 0.251], 0.20, 0.062, 3.0));

    parts.push({
      id: scleraId,
      name: `Comic Sclera (${tag.toUpperCase()})`,
      role: 'eye_sclera',
      visible: true,
      primitive: 'almond',
      primitiveParams: eyeParams,
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 1.0, winkSide: isLeft ? 'left' : 'right', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 3.0, normalOffset: 0.00082 }),
          tint: [0.95, 0.94, 0.95],
          secondaryTint: [0.76, 0.72, 0.76],
          aperture: createDefaultAperture({ openness: 0.92, lidSlope: 0, lidCurvature: 0.22 }),
          layer: 1,
          lighting: litUnlit(0.90, 0.10),
        }),
        happy: poseOv({ transform: { position: [cx, cy + 0.010], scale: [1.04, 0.86], rotation: 5.5 }, aperture: { openness: 0.58 } }),
        sad: poseOv({ transform: { position: [cx, cy - 0.012], rotation: -7.0 }, aperture: { openness: 0.68 } }),
        angry: poseOv({ transform: { position: [cx, cy - 0.010], rotation: 11.0, scale: [1.05, 0.76] }, aperture: { openness: 0.56 } }),
        fear: poseOv({ transform: { position: [cx, cy + 0.012], scale: [1.06, 1.18] }, aperture: { openness: 1.0 } }),
        surprise: poseOv({ transform: { position: [cx, cy + 0.016], scale: [1.08, 1.24] }, aperture: { openness: 1.0 } }),
        disgust: poseOv({ transform: { position: [cx, cy - 0.008], rotation: 7.0, scale: [1.02, 0.78] }, aperture: { openness: 0.50 } }),
      },
    });

    parts.push({
      id: `ci_iris_${tag}`,
      name: `Comic Emerald Iris (${tag.toUpperCase()})`,
      role: 'iris',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.154, ry: 0.154, cornerRadius: 0.02, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.15, cupidBow: 0.8, gradient: true, segments: 32, rings: 3,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.52, gazeY: 0.34, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.018, cy + 0.028], normalOffset: 0.00098 }),
          // Deep emerald/teal iris with crisp limbal ring (emissionStrength <= 0.12 keeps shadow & limbal ring strong!)
          tint: [0.05, 0.22, 0.18],
          secondaryTint: [0.16, 0.66, 0.54],
          layer: 2,
          lighting: litUnlit(0.95, 0.05, [0.12, 0.48, 0.40], 0.06),
        }),
        happy: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.036], scale: [1.03, 1.03] } }),
        angry: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.024], scale: [0.92, 0.92] } }),
        surprise: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.030], scale: [0.82, 0.82] } }),
      },
    });

    parts.push({
      id: `ci_pupil_${tag}`,
      name: `Comic Pupil (${tag.toUpperCase()})`,
      role: 'pupil',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.052, ry: 0.060, cornerRadius: 0.02, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.15, cupidBow: 0.8, gradient: false, segments: 20, rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.58, gazeY: 0.38, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.018, cy + 0.028], normalOffset: 0.00106 }),
          tint: [0.02, 0.02, 0.03],
          layer: 3,
          lighting: litUnlit(1, 0),
        }),
        angry: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.024], scale: [0.70, 1.0] } }),
        surprise: poseOv({ transform: { position: [cx + side * 0.018, cy + 0.030], scale: [0.64, 0.64] } }),
      },
    });

    // Sharp white comic catchlight
    parts.push({
      id: `ci_glint_${tag}`,
      name: `Comic Catchlight (${tag.toUpperCase()})`,
      role: 'highlight',
      visible: true,
      primitive: 'ellipse',
      primitiveParams: {
        rx: 0.030, ry: 0.022, cornerRadius: 0.01, innerRatio: 0.6, points: 5,
        upperArch: 0.8, lowerArch: 0.6, upperPeak: 0.5, innerDrop: 0, outerLift: 0,
        thickness: 0.1, cupidBow: 0.8, gradient: false, segments: 14, rings: 1,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [{ maskId, operation: 'intersect' }],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.25, gazeY: 0.20, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx + side * 0.018 - 0.038, cy + 0.052], rotation: -16, normalOffset: 0.00112 }),
          opacity: 0.98,
          tint: [1, 1, 1],
          layer: 4,
          lighting: litEmissive([1, 1, 1], 0.35),
        }),
        happy: poseOv({ transform: { position: [cx + side * 0.018 - 0.038, cy + 0.060], scale: [1.08, 1.08] } }),
      },
    });

    // Subtle dark lower-lash outer-corner accent
    parts.push({
      id: `ci_lower_lid_${tag}`,
      name: `Comic Lower Lash (${tag.toUpperCase()})`,
      role: 'lower_lid',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        ...eyeParams,
        thickness: 0.028,
        segments: 24,
        lidControllerPartId: scleraId,
        lidEdge: 'lower',
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 3.0, normalOffset: 0.00120 }),
          opacity: 0.62,
          tint: [0.137, 0.102, 0.114], // #231a1d
          layer: 4,
          lighting: litUnlit(1, 0),
        }),
      },
    });

    // Bold inked upper lash mass with crisp winged outer sweep
    parts.push({
      id: `ci_lash_${tag}`,
      name: `Inked Wing Lash (${tag.toUpperCase()})`,
      role: 'eyelash',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        ...eyeParams,
        thickness: 0.078,
        segments: 32,
        lidControllerPartId: scleraId,
        lidEdge: 'upper',
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx, cy], mirrorX: isLeft, rotation: 3.0, normalOffset: 0.00126 }),
          tint: [0.05, 0.04, 0.055],
          layer: 5,
          lighting: litUnlit(1, 0),
        }),
      },
    });

    // Sculpted arched comic ink brow (lowered closer to eye, fuller soft charcoal)
    parts.push({
      id: `ci_brow_${tag}`,
      name: `Comic Ink Brow (${tag.toUpperCase()})`,
      role: 'brow',
      visible: true,
      primitive: 'browArc',
      primitiveParams: {
        rx: 0.272, ry: 0.070, cornerRadius: 0.01, innerRatio: 0.6, points: 5,
        upperArch: 0.84, lowerArch: 0.5, upperPeak: 0.62, innerDrop: 0, outerLift: 0,
        thickness: 0.052, cupidBow: 0.8, gradient: false, segments: 28, rings: 2,
      },
      repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
      attachment: 'surface',
      masks: [],
      bindings: { blink: 0, winkSide: 'none', gazeX: 0.04, gazeY: 0.12, speech: 0, bob: 0.08, waveSpeed: 0 },
      swapPolicy: 'immediate',
      poses: {
        neutral: createDefaultPose({
          transform: createDefaultTransform({ position: [cx - side * 0.012, cy + 0.160], mirrorX: isLeft, rotation: 1.0, normalOffset: 0.00114 }),
          tint: [0.094, 0.082, 0.094], // #181518 soft charcoal ink
          layer: 6,
          lighting: litUnlit(1, 0),
        }),
        happy: poseOv({ transform: { position: [cx - side * 0.010, cy + 0.188], rotation: 2.5 } }),
        sad: poseOv({ transform: { position: [cx - side * 0.016, cy + 0.170], rotation: -12.5 } }),
        angry: poseOv({ transform: { position: [cx - side * 0.008, cy + 0.134], rotation: 13.5 } }),
        surprise: poseOv({ transform: { position: [cx - side * 0.010, cy + 0.232], rotation: 1.0 } }),
        fear: poseOv({ transform: { position: [cx - side * 0.016, cy + 0.210], rotation: -9.5 } }),
        disgust: poseOv({ transform: { position: [cx - side * 0.008, cy + 0.144], rotation: isLeft ? -4.0 : 10.5 } }),
      },
    });
  }

  parts.push(
    // Crisp minimal inked nose tip mark + delicate nostril curves
    makeStandardNose({ idPrefix: 'ci', opacity: 0.52, scale: [0.58, 0.42], tint: [0.08, 0.04, 0.055], posY: -0.248 }),
    ...makeNostrilPair('ci', 0.62),
    // Iconic two-tone comic lips: deep inked upper (#7a1c2e/#5a1220), brighter crimson lower (#b82942) + bright pill highlight
    ...makeStandardMouthGroup({
      idPrefix: 'ci',
      mouthY: -0.554,
      rx: 0.340,
      ry: 0.108,
      upperArch: 0.62,
      lowerArch: 0.86,
      cupidBow: 0.84,
      upperTint: [0.478, 0.110, 0.180],     // #7a1c2e
      upperSecondary: [0.353, 0.071, 0.125], // #5a1220
      lowerTint: [0.722, 0.161, 0.259],      // #b82942
      lowerSecondary: [0.45, 0.09, 0.15],
      seamTint: [0.04, 0.015, 0.025],
      upperOpacity: 0.94,
      lowerOpacity: 0.96,
      seamOpacity: 0.92,
      includeGloss: true,
      glossOpacity: 0.94,
      glossTint: [1.0, 0.96, 0.97],
      fullness: 1.04,
      curveArch: 0.05,
    }),
  );

  // Give the lower-lip gloss highlight the crisp classic comic horizontal specular pill look
  const lipGloss = parts.find((p) => p.id === 'ci_lip_highlight');
  if (lipGloss) {
    lipGloss.poses.neutral.transform.scale = [0.78, 0.46];
    lipGloss.poses.neutral.lighting = litEmissive([1.0, 0.95, 0.96], 0.26);
  }

  return FaceDocumentSchema.parse({
    version: 1,
    id: 'comic_ink',
    name: 'Comic Ink',
    description: 'Western comic book ink style with bold winged upper lashes, arched ink brows, emerald iris, crisp nose mark, and two-tone crimson lips with specular pill highlight.',
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.076, 0.082],
    anchorOffset: [0, -0.024, 0.086],
    style: { steppedFps: 0, dampingTau: 0.075, autoBlink: true, profileFadeStart: 0.36, profileFadeEnd: 0.08, seed: 601 },
    masks,
    parts,
  });
}

export interface FacePresetEntry {
  id: string;
  label: string;
  create: () => FaceDocument;
}

export const DYNAMIC_FACE_PRESETS: readonly FacePresetEntry[] = [
  { id: 'vesper_comic', label: 'Vesper Comic', create: createVesperComicFaceDoc },
  { id: 'vesper_study_a', label: 'Vesper Study A', create: createVesperStudyAFaceDoc },
  { id: 'violet_harlequin', label: 'Violet Harlequin', create: createVioletHarlequinFaceDoc },
  { id: 'cyber_visor', label: 'Cyber Visor', create: createCyberVisorFaceDoc },
  { id: 'eldritch_ten', label: '10-Eye Eldritch', create: createEldritchTenFaceDoc },
  { id: 'glass_circles', label: 'Glass Circles', create: createGlassCirclesFaceDoc },
  { id: 'mono_wave', label: 'Mono Wave', create: createMonoWaveFaceDoc },
  { id: 'porcelain_doll', label: 'Porcelain Doll', create: createPorcelainDollFaceDoc },
  { id: 'anime_sharp', label: 'Anime Sharp', create: createAnimeSharpFaceDoc },
  { id: 'comic_ink', label: 'Comic Ink', create: createComicInkFaceDoc },
  { id: 'noir_glow_eyes', label: 'Noir Glow Eyes', create: createNoirGlowEyesFaceDoc },
  { id: 'noir_grin', label: 'Noir Grin', create: createNoirGrinFaceDoc },
  { id: 'masc_clean', label: 'Masc Clean', create: createMascCleanFaceDoc },
  { id: 'masc_intense', label: 'Masc Intense', create: createMascIntenseFaceDoc },
] as const;
