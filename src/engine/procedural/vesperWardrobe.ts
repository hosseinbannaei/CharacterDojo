import type {
  GarmentRing,
  GarmentRingPoint,
  GarmentRingWeight,
  WardrobeLayer,
} from '../schema/characterSchema';

/**
 * Rich dark garnet / deep oxblood palette for Vesper.
 */
const VESPER_OXBLOOD = '#3d0c16';
const VESPER_WINE = '#4e101e';
const VESPER_CRIMSON = '#c91f37';

const TORSO_SIDES = 28;
const LIMB_SIDES = 24;

function makeRingPoints(
  prefix: string,
  sides: number,
  radiusX = 1,
  radiusY = 1,
  deform?: (angle: number, index: number) => { sx?: number; sy?: number; dy?: number; crease?: boolean },
): GarmentRingPoint[] {
  const pts: GarmentRingPoint[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2;
    const mod = deform?.(angle, i);
    const sx = mod?.sx ?? 1;
    const sy = mod?.sy ?? 1;
    const dy = mod?.dy ?? 0;
    const x = Math.cos(angle) * radiusX * sx;
    const y = Math.sin(angle) * radiusY * sy + dy;
    pts.push({
      id: `${prefix}_p${i}`,
      x: Number(x.toFixed(4)),
      y: Number(y.toFixed(4)),
      crease: mod?.crease ?? false,
    });
  }
  return pts;
}

function makeRing(
  id: string,
  anchor: string,
  distance: number,
  scaleU: number,
  scaleV: number,
  points: GarmentRingPoint[],
  options?: {
    offsetU?: number;
    offsetV?: number;
    rotation?: [number, number, number];
    seamOrigin?: number;
    uCoord?: number;
    weights?: GarmentRingWeight[];
  },
): GarmentRing {
  return {
    id,
    anchor,
    distance,
    offsetU: options?.offsetU ?? 0,
    offsetV: options?.offsetV ?? 0,
    rotation: options?.rotation ?? [0, 0, 0],
    scaleU,
    scaleV,
    seamOrigin: options?.seamOrigin ?? 0,
    ...(options?.uCoord !== undefined ? { uCoord: options.uCoord } : {}),
    ...(options?.weights ? { weights: options.weights } : {}),
    points,
  };
}

function buildStraplessSweetheartCorset(): WardrobeLayer {
  const sweetheartDeform = (angle: number) => {
    const front = Math.max(0, Math.sin(angle));
    const centerDip = Math.pow(front, 4);
    const sideBust = Math.pow(Math.sin(angle * 2), 2) * front;
    return {
      sx: 1 + 0.03 * sideBust,
      sy: 1 + 0.1 * sideBust - 0.14 * centerDip,
      crease: false,
    };
  };

  const rings: GarmentRing[] = [
    // Full hip coverage curving smoothly over the pelvis
    makeRing(
      'corset_hip_low',
      'pelvis',
      0.06,
      1.07,
      1.05,
      makeRingPoints('c_hl', TORSO_SIDES, 1, 1, (angle) => {
        const front = Math.max(0, Math.sin(angle));
        const hipOut = Math.abs(Math.cos(angle));
        return { sx: 1 + 0.03 * hipOut, sy: 1 - 0.03 * front };
      }),
      { uCoord: 0.0, weights: [{ bone: 'hips', weight: 1 }] },
    ),
    makeRing(
      'corset_hip_mid',
      'pelvis',
      0.34,
      1.09,
      1.07,
      makeRingPoints('c_hm', TORSO_SIDES, 1, 1),
      { uCoord: 0.14, weights: [{ bone: 'hips', weight: 1 }] },
    ),
    makeRing(
      'corset_hip_upper',
      'pelvis',
      0.66,
      1.08,
      1.06,
      makeRingPoints('c_hu', TORSO_SIDES, 1, 1),
      { uCoord: 0.28, weights: [{ bone: 'hips', weight: 0.85 }, { bone: 'spine', weight: 0.15 }] },
    ),
    makeRing(
      'corset_hip_high',
      'pelvis',
      0.92,
      1.04,
      1.03,
      makeRingPoints('c_hh', TORSO_SIDES, 1, 1),
      { uCoord: 0.38, weights: [{ bone: 'hips', weight: 0.6 }, { bone: 'spine', weight: 0.4 }] },
    ),
    // Continuous curved hourglass waist cinch
    makeRing(
      'corset_waist_low',
      'waist',
      0.18,
      1.01,
      1.01,
      makeRingPoints('c_wl', TORSO_SIDES, 1, 1),
      { uCoord: 0.46, weights: [{ bone: 'spine', weight: 0.8 }, { bone: 'hips', weight: 0.2 }] },
    ),
    makeRing(
      'corset_waist_cinch',
      'waist',
      0.5,
      0.99,
      0.99,
      makeRingPoints('c_wc', TORSO_SIDES, 1, 1),
      { uCoord: 0.56, weights: [{ bone: 'spine', weight: 0.9 }, { bone: 'hips', weight: 0.1 }] },
    ),
    makeRing(
      'corset_waist_high',
      'waist',
      0.84,
      1.02,
      1.02,
      makeRingPoints('c_wh', TORSO_SIDES, 1, 1),
      { uCoord: 0.66, weights: [{ bone: 'spine', weight: 0.6 }, { bone: 'chest', weight: 0.4 }] },
    ),
    // Smooth ribcage to bust transition with extra clearance over chest
    makeRing(
      'corset_ribs',
      'chest',
      0.14,
      1.05,
      1.05,
      makeRingPoints('c_rb', TORSO_SIDES, 1, 1),
      { uCoord: 0.75, weights: [{ bone: 'chest', weight: 0.75 }, { bone: 'spine', weight: 0.25 }] },
    ),
    makeRing(
      'corset_bust',
      'chest',
      0.48,
      1.11,
      1.15,
      makeRingPoints('c_bs', TORSO_SIDES, 1, 1, (angle) => {
        const front = Math.max(0, Math.sin(angle));
        return { sx: 1 + 0.02 * front, sy: 1 + 0.08 * front };
      }),
      { uCoord: 0.88, weights: [{ bone: 'chest', weight: 1 }] },
    ),
    // Strapless sweetheart top edge
    makeRing(
      'corset_sweetheart_edge',
      'chest',
      0.74,
      1.07,
      1.1,
      makeRingPoints('c_sw', TORSO_SIDES, 1, 1, sweetheartDeform),
      { uCoord: 1.0, weights: [{ bone: 'chest', weight: 1 }] },
    ),
  ];

  return {
    id: 'vesper_corset',
    name: 'Vesper Sweetheart Corset',
    kind: 'ring_garment',
    anchors: ['pelvis', 'waist', 'chest'],
    visible: true,
    fit: {
      clearance: 0.01,
      thickness: 0.006,
      length: 0.74,
      flare: 0.05,
      hipEase: 0.012,
      waistOffset: 0.0,
      sleeveLength: 0.0,
      neckline: 0.26,
    },
    style: {
      primaryColor: VESPER_OXBLOOD,
      secondaryColor: VESPER_CRIMSON,
      motif: 'solid',
      motifScale: 6,
    },
    rings: {
      version: 1,
      creaseAngleDeg: 48,
      closeStart: false,
      closeEnd: false,
      rings,
    },
  };
}

function buildThighHighBoot(side: 'L' | 'R'): WardrobeLayer {
  const upperLeg = `upperLeg.${side}` as const;
  const lowerLeg = `lowerLeg.${side}` as const;
  const foot = `foot.${side}` as const;

  const rings: GarmentRing[] = [
    // Close-fitting thigh-high cuff
    makeRing(
      `legwrap_${side}_top`,
      upperLeg,
      0.18,
      1.04,
      1.04,
      makeRingPoints(`lw_${side}_t`, LIMB_SIDES, 1, 1),
      { uCoord: 0.0, weights: [{ bone: upperLeg, weight: 1 }] },
    ),
    makeRing(
      `legwrap_${side}_mid_thigh`,
      upperLeg,
      0.54,
      1.03,
      1.03,
      makeRingPoints(`lw_${side}_mt`, LIMB_SIDES, 1, 1),
      { uCoord: 0.18, weights: [{ bone: upperLeg, weight: 1 }] },
    ),
    makeRing(
      `legwrap_${side}_lower_thigh`,
      upperLeg,
      0.86,
      1.03,
      1.03,
      makeRingPoints(`lw_${side}_lt`, LIMB_SIDES, 1, 1),
      { uCoord: 0.3, weights: [{ bone: upperLeg, weight: 0.85 }, { bone: lowerLeg, weight: 0.15 }] },
    ),
    // Precise knee taper
    makeRing(
      `legwrap_${side}_knee`,
      lowerLeg,
      0.06,
      1.01,
      1.02,
      makeRingPoints(`lw_${side}_k`, LIMB_SIDES, 1, 1),
      { uCoord: 0.4, weights: [{ bone: lowerLeg, weight: 0.6 }, { bone: upperLeg, weight: 0.4 }] },
    ),
    makeRing(
      `legwrap_${side}_calf`,
      lowerLeg,
      0.38,
      1.03,
      1.04,
      makeRingPoints(`lw_${side}_c`, LIMB_SIDES, 1, 1),
      { uCoord: 0.56, weights: [{ bone: lowerLeg, weight: 1 }] },
    ),
    // Precise ankle taper
    makeRing(
      `legwrap_${side}_ankle`,
      lowerLeg,
      0.86,
      1.01,
      1.01,
      makeRingPoints(`lw_${side}_a`, LIMB_SIDES, 1, 1),
      { uCoord: 0.72, weights: [{ bone: lowerLeg, weight: 0.8 }, { bone: foot, weight: 0.2 }] },
    ),
    makeRing(
      `legwrap_${side}_ankle_low`,
      lowerLeg,
      0.98,
      1.01,
      1.02,
      makeRingPoints(`lw_${side}_al`, LIMB_SIDES, 1, 1),
      { uCoord: 0.78, weights: [{ bone: lowerLeg, weight: 0.45 }, { bone: foot, weight: 0.55 }] },
    ),
    // Full foot coverage down to pointed stiletto toe
    makeRing(
      `legwrap_${side}_foot_heel`,
      foot,
      0.14,
      1.04,
      1.08,
      makeRingPoints(`lw_${side}_fh`, LIMB_SIDES, 1, 1),
      { uCoord: 0.84, weights: [{ bone: foot, weight: 1 }] },
    ),
    makeRing(
      `legwrap_${side}_foot_arch`,
      foot,
      0.5,
      1.03,
      1.05,
      makeRingPoints(`lw_${side}_fa`, LIMB_SIDES, 1, 1),
      { uCoord: 0.9, weights: [{ bone: foot, weight: 1 }] },
    ),
    makeRing(
      `legwrap_${side}_foot_ball`,
      foot,
      0.84,
      0.96,
      0.92,
      makeRingPoints(`lw_${side}_fb`, LIMB_SIDES, 1, 1, (angle) => {
        const front = Math.max(0, Math.sin(angle));
        return { sx: 1 - 0.1 * front, sy: 1 + 0.08 * front };
      }),
      { uCoord: 0.95, weights: [{ bone: foot, weight: 1 }] },
    ),
    makeRing(
      `legwrap_${side}_stiletto_toe`,
      foot,
      1.1,
      0.54,
      0.5,
      makeRingPoints(`lw_${side}_st`, LIMB_SIDES, 1, 1, (angle) => {
        const front = Math.max(0, Math.sin(angle));
        const back = Math.max(0, -Math.sin(angle));
        return {
          sx: 1 - 0.32 * front,
          sy: 1 + 0.28 * front - 0.15 * back,
          crease: false,
        };
      }),
      { uCoord: 1.0, weights: [{ bone: foot, weight: 1 }] },
    ),
  ];

  return {
    id: `vesper_legwrap_${side.toLowerCase()}`,
    name: `Vesper Thigh-High Boot ${side}`,
    kind: 'ring_garment',
    anchors: [upperLeg, lowerLeg, foot],
    visible: true,
    fit: {
      clearance: 0.005,
      thickness: 0.005,
      length: 1.0,
      flare: 0.05,
      hipEase: 0.0,
      waistOffset: 0.0,
      sleeveLength: 0.0,
      neckline: 0.0,
    },
    style: {
      primaryColor: VESPER_WINE,
      secondaryColor: VESPER_OXBLOOD,
      motif: 'solid',
      motifScale: 6,
    },
    rings: {
      version: 1,
      creaseAngleDeg: 48,
      closeStart: false,
      closeEnd: true,
      rings,
    },
  };
}

function buildStilettoHeel(side: 'L' | 'R'): WardrobeLayer {
  const foot = `foot.${side}` as const;

  const rings: GarmentRing[] = [
    makeRing(
      `heel_${side}_base`,
      foot,
      0.06,
      0.38,
      0.42,
      makeRingPoints(`hl_${side}_b`, LIMB_SIDES, 1, 1),
      { offsetV: -0.42, uCoord: 0.0, weights: [{ bone: foot, weight: 1 }] },
    ),
    makeRing(
      `heel_${side}_mid`,
      foot,
      0.16,
      0.26,
      0.28,
      makeRingPoints(`hl_${side}_m`, LIMB_SIDES, 1, 1),
      { offsetV: -0.5, uCoord: 0.55, weights: [{ bone: foot, weight: 1 }] },
    ),
    makeRing(
      `heel_${side}_tip`,
      foot,
      0.24,
      0.16,
      0.18,
      makeRingPoints(`hl_${side}_t`, LIMB_SIDES, 1, 1),
      { offsetV: -0.55, uCoord: 1.0, weights: [{ bone: foot, weight: 1 }] },
    ),
  ];

  return {
    id: `vesper_heel_${side.toLowerCase()}`,
    name: `Vesper Stiletto Heel ${side}`,
    kind: 'ring_garment',
    anchors: [foot],
    visible: true,
    fit: {
      clearance: 0.002,
      thickness: 0.004,
      length: 0.24,
      flare: 0.05,
      hipEase: 0.0,
      waistOffset: 0.0,
      sleeveLength: 0.0,
      neckline: 0.0,
    },
    style: {
      primaryColor: VESPER_OXBLOOD,
      secondaryColor: VESPER_CRIMSON,
      motif: 'solid',
      motifScale: 4,
    },
    rings: {
      version: 1,
      creaseAngleDeg: 40,
      closeStart: true,
      closeEnd: true,
      rings,
    },
  };
}

function buildOperaGlove(side: 'L' | 'R'): WardrobeLayer {
  const upperArm = `upperArm.${side}` as const;
  const lowerArm = `lowerArm.${side}` as const;
  const hand = `hand.${side}` as const;

  const rings: GarmentRing[] = [
    // Smooth above-elbow top cuff
    makeRing(
      `glove_${side}_cuff`,
      upperArm,
      0.54,
      1.04,
      1.04,
      makeRingPoints(`gl_${side}_cf`, LIMB_SIDES, 1, 1),
      { uCoord: 0.0, weights: [{ bone: upperArm, weight: 1 }] },
    ),
    makeRing(
      `glove_${side}_upper_arm`,
      upperArm,
      0.84,
      1.03,
      1.03,
      makeRingPoints(`gl_${side}_ua`, LIMB_SIDES, 1, 1),
      { uCoord: 0.2, weights: [{ bone: upperArm, weight: 0.85 }, { bone: lowerArm, weight: 0.15 }] },
    ),
    makeRing(
      `glove_${side}_elbow`,
      lowerArm,
      0.08,
      1.02,
      1.02,
      makeRingPoints(`gl_${side}_el`, LIMB_SIDES, 1, 1),
      { uCoord: 0.34, weights: [{ bone: lowerArm, weight: 0.65 }, { bone: upperArm, weight: 0.35 }] },
    ),
    makeRing(
      `glove_${side}_forearm`,
      lowerArm,
      0.5,
      1.03,
      1.03,
      makeRingPoints(`gl_${side}_fa`, LIMB_SIDES, 1, 1),
      { uCoord: 0.56, weights: [{ bone: lowerArm, weight: 1 }] },
    ),
    // Precise wrist taper
    makeRing(
      `glove_${side}_wrist_arm`,
      lowerArm,
      0.94,
      1.01,
      1.01,
      makeRingPoints(`gl_${side}_wa`, LIMB_SIDES, 1, 1),
      { uCoord: 0.72, weights: [{ bone: lowerArm, weight: 0.7 }, { bone: hand, weight: 0.3 }] },
    ),
    makeRing(
      `glove_${side}_wrist`,
      hand,
      0.14,
      1.01,
      1.01,
      makeRingPoints(`gl_${side}_wr`, LIMB_SIDES, 1, 1),
      { uCoord: 0.8, weights: [{ bone: hand, weight: 0.8 }, { bone: lowerArm, weight: 0.2 }] },
    ),
    // Full hand coverage
    makeRing(
      `glove_${side}_palm`,
      hand,
      0.52,
      1.03,
      1.02,
      makeRingPoints(`gl_${side}_pm`, LIMB_SIDES, 1, 1),
      { uCoord: 0.9, weights: [{ bone: hand, weight: 1 }] },
    ),
    makeRing(
      `glove_${side}_fingers`,
      hand,
      0.86,
      0.92,
      0.88,
      makeRingPoints(`gl_${side}_fg`, LIMB_SIDES, 1, 1),
      { uCoord: 0.96, weights: [{ bone: hand, weight: 1 }] },
    ),
    makeRing(
      `glove_${side}_tips`,
      hand,
      1.04,
      0.66,
      0.62,
      makeRingPoints(`gl_${side}_tp`, LIMB_SIDES, 1, 1),
      { uCoord: 1.0, weights: [{ bone: hand, weight: 1 }] },
    ),
  ];

  return {
    id: `vesper_glove_${side.toLowerCase()}`,
    name: `Vesper Opera Glove ${side}`,
    kind: 'ring_garment',
    anchors: [upperArm, lowerArm, hand],
    visible: true,
    fit: {
      clearance: 0.004,
      thickness: 0.004,
      length: 1.0,
      flare: 0.05,
      hipEase: 0.0,
      waistOffset: 0.0,
      sleeveLength: 1.0,
      neckline: 0.0,
    },
    style: {
      primaryColor: VESPER_OXBLOOD,
      secondaryColor: VESPER_CRIMSON,
      motif: 'solid',
      motifScale: 6,
    },
    rings: {
      version: 1,
      creaseAngleDeg: 48,
      closeStart: false,
      closeEnd: true,
      rings,
    },
  };
}

/**
 * Create Vesper's editable wardrobe layers using the existing `ring_garment` schema.
 * Smooth 28-sided deep oxblood sweetheart corset with continuous hourglass hip-to-bust
 * coverage, solid wine 24-sided thigh-high boots extending to pointed toes with stiletto
 * heels, and smooth above-elbow opera gloves covering the hands.
 */
export function createVesperWardrobe(): WardrobeLayer[] {
  return [
    buildStraplessSweetheartCorset(),
    buildThighHighBoot('L'),
    buildThighHighBoot('R'),
    buildStilettoHeel('L'),
    buildStilettoHeel('R'),
    buildOperaGlove('L'),
    buildOperaGlove('R'),
  ];
}
