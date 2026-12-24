import { buildFFDMacro } from './dynamicFaceCore';
import {
  createDefaultAperture,
  createDefaultCrop,
  createDefaultLighting,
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
// 1. VESPER COMIC-NOIR (tuned to blender_head_generic exact landmarks)
// ---------------------------------------------------------------------------
function makeVesperEyeGroup(side: -1 | 1): FacePart[] {
  const s = side; // -1 = viewer left, +1 = viewer right
  const tag = side < 0 ? 'l' : 'r';
  const cx = s * 0.44;
  const cy = 0.27;
  const maskId = `vesper_ap_${tag}`;
  const isRight = side > 0;
  const winkSide = side < 0 ? 'left' : 'right';

  const sclera: FacePart = {
    id: `vesper_sclera_${tag}`,
    name: `Eye Sclera (${tag.toUpperCase()})`,
    role: 'eye_sclera',
    visible: true,
    primitive: 'almond',
    primitiveParams: {
      rx: 0.235,
      ry: 0.088,
      cornerRadius: 0.02,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.88,
      lowerArch: 0.56,
      upperPeak: isRight ? 0.56 : 0.44,
      innerDrop: -0.26,
      outerLift: 0.28,
      thickness: 0.18,
      cupidBow: 0.8,
      gradient: true,
      segments: 32,
      rings: 3,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 1.0, winkSide, gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [cx, cy], mirrorX: isRight, rotation: s * 5, normalOffset: 0.0014 }),
        tint: [0.95, 0.92, 0.90],
        secondaryTint: [0.80, 0.74, 0.78],
        aperture: createDefaultAperture({ openness: 0.96, lidSlope: s * 0.22, lidCurvature: 0.22 }),
        layer: 1,
        lighting: litUnlit(0.72, 0.28),
      }),
      happy: poseOv({
        transform: { position: [cx, cy + 0.015], scale: [1.06, 0.64], rotation: s * 8 },
        aperture: { openness: 0.58, lidSlope: s * 0.05 },
        cageOffsets: buildFFDMacro('smile', 0.35),
      }),
      sad: poseOv({
        transform: { position: [cx, cy - 0.02], rotation: -s * 12, scale: [0.98, 0.85] },
        aperture: { openness: 0.74, lidSlope: -s * 0.35 },
      }),
      angry: poseOv({
        transform: { position: [cx, cy - 0.012], rotation: s * 15, scale: [1.06, 0.68] },
        aperture: { openness: 0.65, lidSlope: s * 0.55 },
      }),
      fear: poseOv({
        transform: { position: [cx, cy + 0.015], scale: [1.08, 1.32], rotation: -s * 4 },
        aperture: { openness: 1.0, lidSlope: -s * 0.12 },
      }),
      surprise: poseOv({
        transform: { position: [cx, cy + 0.02], scale: [1.10, 1.42], rotation: s * 2 },
        aperture: { openness: 1.0, lidSlope: 0 },
      }),
      disgust: poseOv({
        transform: { position: [cx, cy - 0.008], scale: [1.02, 0.65], rotation: s * 10 },
        aperture: { openness: 0.55, lidSlope: s * 0.28 },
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
      rx: 0.092,
      ry: 0.094,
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
    masks: [{ maskId: maskId, operation: 'intersect' }],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0.55, gazeY: 0.42, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [cx, cy + 0.004], normalOffset: 0.0019 }),
        tint: [0.34, 0.03, 0.10],
        secondaryTint: [0.82, 0.10, 0.22],
        layer: 2,
        lighting: litUnlit(0.95, 0.05, [0.82, 0.08, 0.18], 0.25),
      }),
      happy: poseOv({ transform: { position: [cx, cy + 0.015], scale: [1.05, 1.05] }, lighting: litUnlit(0.95, 0.05, [0.95, 0.14, 0.24], 0.35) }),
      sad: poseOv({ transform: { position: [cx, cy - 0.01], scale: [0.98, 0.98] } }),
      angry: poseOv({ transform: { position: [cx, cy + 0.002], scale: [0.95, 0.95] }, lighting: litUnlit(0.95, 0.05, [1.0, 0.06, 0.10], 0.55) }),
      fear: poseOv({ transform: { position: [cx, cy + 0.008], scale: [0.80, 0.80] } }),
      surprise: poseOv({ transform: { position: [cx, cy + 0.012], scale: [0.84, 0.84] } }),
      disgust: poseOv({ transform: { position: [cx, cy - 0.005], scale: [0.92, 0.92] } }),
    },
  };

  const pupil: FacePart = {
    id: `vesper_pupil_${tag}`,
    name: `Pupil (${tag.toUpperCase()})`,
    role: 'pupil',
    visible: true,
    primitive: 'ellipse',
    primitiveParams: {
      rx: 0.034,
      ry: 0.058,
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
    masks: [{ maskId: maskId, operation: 'intersect' }],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0.62, gazeY: 0.45, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [cx, cy + 0.004], normalOffset: 0.0022 }),
        tint: [0.04, 0.015, 0.05],
        layer: 3,
        lighting: litUnlit(1, 0),
      }),
      happy: poseOv({ transform: { position: [cx, cy + 0.015], scale: [1.18, 1.05] } }),
      angry: poseOv({ transform: { position: [cx, cy + 0.002], scale: [0.58, 1.15] } }),
      fear: poseOv({ transform: { position: [cx, cy + 0.008], scale: [0.52, 0.58] } }),
      surprise: poseOv({ transform: { position: [cx, cy + 0.012], scale: [0.65, 0.65] } }),
    },
  };

  const highlight: FacePart = {
    id: `vesper_glint_${tag}`,
    name: `Eye Catchlight (${tag.toUpperCase()})`,
    role: 'highlight',
    visible: true,
    primitive: 'ellipse',
    primitiveParams: {
      rx: 0.028,
      ry: 0.022,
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
    masks: [{ maskId: maskId, operation: 'intersect' }],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0.25, gazeY: 0.22, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [cx - 0.032, cy + 0.028], rotation: -18, normalOffset: 0.0025 }),
        tint: [1, 0.98, 0.96],
        layer: 4,
        lighting: litEmissive([1, 0.95, 0.96], 0.45),
      }),
      happy: poseOv({ transform: { position: [cx - 0.032, cy + 0.038], scale: [1.2, 1.2] } }),
      angry: poseOv({ transform: { position: [cx - 0.028, cy + 0.020], scale: [0.8, 0.8] } }),
    },
  };

  const upperLash: FacePart = {
    id: `vesper_lash_${tag}`,
    name: `Upper Eyeliner (${tag.toUpperCase()})`,
    role: 'eyelash',
    visible: true,
    primitive: 'browArc',
    primitiveParams: {
      rx: 0.28,
      ry: 0.105,
      cornerRadius: 0.01,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.86,
      lowerArch: 0.5,
      upperPeak: isRight ? 0.54 : 0.46,
      innerDrop: -0.1,
      outerLift: 0.22,
      thickness: 0.068,
      cupidBow: 0.8,
      gradient: false,
      segments: 26,
      rings: 2,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0.85, winkSide, gazeX: 0, gazeY: 0, speech: 0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [cx + s * 0.016, cy + 0.012], mirrorX: isRight, rotation: s * 8, normalOffset: 0.0026 }),
        tint: [0.03, 0.018, 0.045],
        layer: 5,
        lighting: litUnlit(0.95, 0.05),
      }),
      happy: poseOv({ transform: { position: [cx + s * 0.016, cy + 0.022], rotation: s * 10, scale: [1.05, 1.0] } }),
      sad: poseOv({ transform: { position: [cx + s * 0.012, cy - 0.004], rotation: -s * 14 } }),
      angry: poseOv({ transform: { position: [cx + s * 0.016, cy - 0.004], rotation: s * 18 } }),
      surprise: poseOv({ transform: { position: [cx + s * 0.016, cy + 0.042], rotation: s * 4, scale: [1.06, 1.05] } }),
      fear: poseOv({ transform: { position: [cx + s * 0.014, cy + 0.032], rotation: -s * 6 } }),
      disgust: poseOv({ transform: { position: [cx + s * 0.016, cy - 0.008], rotation: s * 14 } }),
    },
  };

  const brow: FacePart = {
    id: `vesper_brow_${tag}`,
    name: `Eyebrow (${tag.toUpperCase()})`,
    role: 'brow',
    visible: true,
    primitive: 'browArc',
    primitiveParams: {
      rx: 0.285,
      ry: 0.088,
      cornerRadius: 0.01,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.72,
      lowerArch: 0.5,
      upperPeak: 0.64,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.058,
      cupidBow: 0.8,
      gradient: false,
      segments: 20,
      rings: 2,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0.06, gazeY: 0.14, speech: 0, bob: 0.15, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [cx, cy + 0.175], mirrorX: isRight, rotation: s * 9, normalOffset: 0.0018 }),
        tint: [0.05, 0.035, 0.075],
        layer: 6,
        lighting: litUnlit(0.9, 0.1),
      }),
      happy: poseOv({ transform: { position: [cx, cy + 0.205], rotation: s * 10 } }),
      sad: poseOv({ transform: { position: [cx - s * 0.02, cy + 0.17], rotation: -s * 18 }, cageOffsets: buildFFDMacro('frown', 0.3) }),
      angry: poseOv({ transform: { position: [cx, cy + 0.135], rotation: s * 24 } }),
      fear: poseOv({ transform: { position: [cx - s * 0.02, cy + 0.25], rotation: -s * 14 } }),
      surprise: poseOv({ transform: { position: [cx, cy + 0.29], rotation: s * 2 }, cageOffsets: buildFFDMacro('arch', 0.45) }),
      disgust: poseOv({ transform: { position: [cx, cy + 0.145], rotation: isRight ? 18 : -8 } }),
    },
  };

  return [sclera, iris, pupil, highlight, upperLash, brow];
}

export function createVesperComicFaceDoc(): FaceDocument {
  const nose: FacePart = {
    id: 'vesper_nose',
    name: 'Nose Shadow',
    role: 'nose',
    visible: true,
    primitive: 'noseShadow',
    primitiveParams: {
      rx: 0.085,
      ry: 0.048,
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
        transform: createDefaultTransform({ position: [0, -0.24], normalOffset: 0.0012 }),
        opacity: 0.62,
        tint: [0.32, 0.20, 0.24],
        layer: 1,
        lighting: litUnlit(0.5, 0.5),
      }),
      disgust: poseOv({ transform: { position: [0, -0.20], scale: [1.1, 0.9] } }),
      angry: poseOv({ transform: { position: [0, -0.22], scale: [1.15, 0.95] } }),
    },
  };

  const lips: FacePart = {
    id: 'vesper_lips',
    name: 'Comic Lips',
    role: 'mouth',
    visible: true,
    primitive: 'lipShape',
    primitiveParams: {
      rx: 0.28,
      ry: 0.115,
      cornerRadius: 0.02,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0.52,
      lowerArch: 0.66,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0.14,
      thickness: 0.15,
      cupidBow: 1.05,
      gradient: true,
      segments: 32,
      rings: 3,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 1.0, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, -0.62], normalOffset: 0.0016 }),
        tint: [0.58, 0.07, 0.20],
        secondaryTint: [0.34, 0.03, 0.11],
        layer: 4,
        lighting: createDefaultLighting({
          weights: [0.55, 0.25, 0.1, 0.1],
          emission: [0.35, 0.02, 0.08],
          emissionStrength: 0.15,
          shadowInfluence: 0.18,
          minimumLight: 0.72,
          glassReflect: 0.45,
        }),
      }),
      happy: poseOv({
        transform: { position: [0, -0.60], scale: [1.22, 1.06] },
        cageOffsets: buildFFDMacro('smile', 0.85),
      }),
      sad: poseOv({
        transform: { position: [0, -0.66], scale: [0.88, 0.85] },
        cageOffsets: buildFFDMacro('frown', 0.85),
      }),
      angry: poseOv({
        transform: { position: [0, -0.63], scale: [1.14, 0.76], rotation: -3 },
        cageOffsets: buildFFDMacro('frown', 0.55),
      }),
      fear: poseOv({
        transform: { position: [0, -0.65], scale: [0.84, 1.38] },
        cageOffsets: buildFFDMacro('frown', 0.35),
      }),
      surprise: poseOv({
        transform: { position: [0, -0.64], scale: [0.72, 1.56] },
        primitiveId: 'ellipse',
      }),
      disgust: poseOv({
        transform: { position: [0.04, -0.62], scale: [0.95, 0.78], rotation: 8 },
        cageOffsets: buildFFDMacro('frown', 0.45),
      }),
    },
  };

  const lipLine: FacePart = {
    id: 'vesper_lip_line',
    name: 'Lip Parting Line',
    role: 'mouth_line',
    visible: true,
    primitive: 'waveLine',
    primitiveParams: {
      rx: 0.27,
      ry: 0.05,
      cornerRadius: 0,
      innerRatio: 0.6,
      points: 5,
      upperArch: 0,
      lowerArch: 0,
      upperPeak: 0.5,
      innerDrop: 0,
      outerLift: 0,
      thickness: 0.025,
      cupidBow: 0,
      gradient: false,
      segments: 20,
      rings: 1,
    },
    repeat: { mode: 'none', count: 1, span: 0, radius: 0, startAngle: 0, endAngle: 0, seed: 1, scaleJitter: 0, rotationOffset: 0, followTangent: false },
    attachment: 'surface',
    masks: [],
    bindings: { blink: 0, winkSide: 'none', gazeX: 0, gazeY: 0, speech: 0.2, bob: 0, waveSpeed: 0 },
    swapPolicy: 'immediate',
    poses: {
      neutral: createDefaultPose({
        transform: createDefaultTransform({ position: [0, -0.62], normalOffset: 0.0020 }),
        tint: [0.10, 0.02, 0.045],
        waveform: createDefaultWaveform({ amplitude: 0.0, frequency: 0.0, thickness: 0.022, arch: -0.22, segments: 24 }),
        layer: 5,
        lighting: litUnlit(1, 0),
      }),
      happy: poseOv({
        transform: { position: [0, -0.60], scale: [1.22, 1.0] },
        waveform: { amplitude: 0.0, frequency: 0.0, thickness: 0.026, arch: -0.95 },
      }),
      sad: poseOv({
        transform: { position: [0, -0.66], scale: [0.9, 1.0] },
        waveform: { amplitude: 0.0, frequency: 0.0, thickness: 0.022, arch: 0.85 },
      }),
      angry: poseOv({
        transform: { position: [0, -0.63], scale: [1.14, 1.0] },
        waveform: { amplitude: 0.0, frequency: 0.0, thickness: 0.024, arch: 0.58 },
      }),
      surprise: poseOv({ opacity: 0.0 }),
      fear: poseOv({ opacity: 0.25, waveform: { amplitude: 0.02, frequency: 3.0, glitch: 0.2 } }),
      disgust: poseOv({ transform: { position: [0.04, -0.62], rotation: 9 }, waveform: { arch: 0.6, amplitude: 0.015 } }),
    },
  };

  return FaceDocumentSchema.parse({
    version: 1,
    id: 'vesper_comic',
    name: 'Vesper Comic-Noir',
    description: 'Sharp stylized comic-noir face with crimson irises, winged lashes, analytic eyelid apertures, and sculpted lips.',
    coordinateSystem: 'face-y-up',
    faceScale: [0.066, 0.072],
    surfaceRadius: [0.076, 0.082],
    anchorOffset: [0, -0.024, 0.086],
    style: { steppedFps: 0, dampingTau: 0.08, autoBlink: true, profileFadeStart: 0.26, profileFadeEnd: 0.02, seed: 42 },
    masks: {
      vesper_ap_l: { type: 'aperture', center: [0, 0], radius: [0.225, 0.092], controllerPartId: 'vesper_sclera_l', softness: 0.012, mirrorX: false },
      vesper_ap_r: { type: 'aperture', center: [0, 0], radius: [0.225, 0.092], controllerPartId: 'vesper_sclera_r', softness: 0.012, mirrorX: false },
    },
    parts: [...makeVesperEyeGroup(-1), ...makeVesperEyeGroup(1), nose, lips, lipLine],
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
  { id: 'cyber_visor', label: 'Cyber Visor', create: createCyberVisorFaceDoc },
  { id: 'eldritch_ten', label: '10-Eye Eldritch', create: createEldritchTenFaceDoc },
  { id: 'glass_circles', label: 'Glass Circles', create: createGlassCirclesFaceDoc },
  { id: 'mono_wave', label: 'Mono Wave', create: createMonoWaveFaceDoc },
] as const;
