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
  const neutralRot = variant === 'study_a' ? 3.0 : 4.8;
  const scleraId = `vesper_sclera_${tag}`;
  const eyeParams = {
    rx: variant === 'study_a' ? 0.236 : 0.244,
    ry: variant === 'study_a' ? 0.072 : 0.068,
    cornerRadius: 0.02,
    innerRatio: 0.6,
    points: 5,
    upperArch: variant === 'study_a' ? 0.78 : 0.84,
    lowerArch: variant === 'study_a' ? 0.48 : 0.44,
    upperPeak: 0.48,
    innerDrop: -0.16,
    outerLift: 0.22,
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
        tint: variant === 'study_a' ? [0.90, 0.85, 0.83] : [0.92, 0.87, 0.85],
        secondaryTint: [0.74, 0.64, 0.65],
        aperture: createDefaultAperture({
          openness: variant === 'study_a' ? 0.82 : 0.76,
          lidSlope: 0.0,
          lidCurvature: 0.24,
        }),
        layer: 1,
        lighting: litUnlit(0.70, 0.30),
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
      rx: 0.088,
      ry: 0.088,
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
        transform: createDefaultTransform({ position: [cx, cy + 0.008], normalOffset: 0.0018 }),
        tint: [0.24, 0.025, 0.068],
        secondaryTint: [0.68, 0.075, 0.16],
        layer: 2,
        lighting: litUnlit(0.95, 0.05, [0.62, 0.06, 0.14], 0.16),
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
        transform: createDefaultTransform({ position: [cx, cy + 0.008], normalOffset: 0.0021 }),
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
      rx: 0.017,
      ry: 0.013,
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
        transform: createDefaultTransform({ position: [cx - 0.028, cy + 0.022], rotation: -16, normalOffset: 0.0024 }),
        opacity: variant === 'study_a' ? 0.0 : 0.84,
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
      thickness: variant === 'study_a' ? 0.048 : 0.056,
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
        tint: [0.025, 0.014, 0.038],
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
      thickness: 0.018,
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
        opacity: variant === 'study_a' ? 0.38 : 0.56,
        tint: [0.16, 0.08, 0.11],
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
      upperArch: 0.62,
      lowerArch: 0.5,
      upperPeak: 0.68,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.036,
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
        transform: createDefaultTransform({ position: [cx - s * 0.014, cy + 0.156], mirrorX: isLeft, rotation: -3.2, normalOffset: 0.0018 }),
        tint: [0.06, 0.038, 0.075],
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
        // Tiny directional R4 nose accent on shadow side (zero dark bar!)
        transform: createDefaultTransform({ position: [-0.018, -0.242], rotation: -8, normalOffset: 0.0011 }),
        opacity: isA ? 0.18 : 0.24,
        tint: [0.36, 0.20, 0.22],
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
    rx: isA ? 0.262 : 0.278,
    ry: isA ? 0.068 : 0.076,
    cornerRadius: 0.02,
    innerRatio: 0.6,
    points: 5,
    upperArch: isA ? 0.36 : 0.44,
    lowerArch: isA ? 0.48 : 0.66,
    upperPeak: 0.5,
    innerDrop: 0,
    outerLift: 0,
    thickness: 0.12,
    cupidBow: isA ? 0.35 : 0.55,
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
        // Study A: nearly line-only lips; Study B: thin soft wine upper plane + tiny restrained half-smile hook
        opacity: isA ? 0.14 : 0.58,
        tint: [0.46, 0.075, 0.16],
        secondaryTint: [0.28, 0.032, 0.09],
        mouth: createDefaultMouthState({
          openness: 0.0,
          cornerLiftL: isA ? 0.0 : -0.02,
          cornerLiftR: isA ? 0.06 : 0.28,
          width: 1.0,
          fullness: isA ? 0.62 : 0.80,
          cupidBow: isA ? 0.35 : 0.55,
          curveArch: isA ? 0.04 : 0.12,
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
        opacity: isA ? 0.22 : 0.78,
        tint: [0.56, 0.095, 0.20],
        secondaryTint: [0.38, 0.045, 0.12],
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
        tint: [0.11, 0.018, 0.042],
        opacity: isA ? 0.88 : 0.96,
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
        transform: createDefaultTransform({ position: [-0.032, mouthY], scale: [0.68, 0.62], normalOffset: 0.0020 }),
        opacity: isA ? 0.0 : 0.22,
        tint: [0.95, 0.62, 0.64],
        layer: 4,
        lighting: litEmissive([0.96, 0.66, 0.66], 0.08),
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
    style: { steppedFps: 0, dampingTau: 0.08, autoBlink: true, profileFadeStart: 0.26, profileFadeEnd: 0.02, seed: 42 },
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
function eyeParamsRy(isA: boolean): number { return isA ? 0.072 : 0.068; }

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
] as const;
