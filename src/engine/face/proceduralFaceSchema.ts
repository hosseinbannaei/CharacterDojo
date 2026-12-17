import { z } from 'zod';

export const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const ProceduralEyeUnitSchema = z.object({
  id: z.string().min(1).max(32),
  label: z.string().min(1).max(32).optional(),
  enabled: z.boolean().default(true),
  /** Center X in head-local meters (-X is character's right / viewer's left, 0 is center). */
  x: z.number().finite().min(-0.075).max(0.075).default(-0.0342),
  /** Center Y in head-local meters. */
  y: z.number().finite().min(0.045).max(0.145).default(0.0846),
  /** Full horizontal aperture width in meters. */
  width: z.number().finite().min(0.008).max(0.065).default(0.0357),
  /** Vertical aperture opening height in meters. */
  opening: z.number().finite().min(0.002).max(0.032).default(0.0125),
  /** Tilt in degrees; positive lifts the outer corner (or rotates CCW for centered eyes). */
  tilt: z.number().finite().min(-90).max(90).default(0),

  // Editable eye contours
  upperArch: z.number().finite().min(-0.4).max(1.5).default(0.72),
  upperPeak: z.number().finite().min(0.15).max(0.85).default(0.48),
  lowerArch: z.number().finite().min(-0.4).max(1.4).default(0.58),
  innerDrop: z.number().finite().min(-0.012).max(0.012).default(-0.0044),
  outerLift: z.number().finite().min(-0.014).max(0.014).default(0.0),

  // Sclera
  scleraEnabled: z.boolean().default(true),
  scleraColor: HexColorSchema.default('#f4eee9'),
  scleraEmissive: z.boolean().default(false),

  // Iris
  irisEnabled: z.boolean().default(true),
  irisColor: HexColorSchema.default('#472c23'),
  irisLowerColor: HexColorSchema.default('#7d523c'),
  irisSize: z.number().finite().min(0.25).max(1.6).default(1.0),
  irisAspect: z.number().finite().min(0.5).max(1.5).default(1.02),
  irisOffsetX: z.number().finite().min(-0.012).max(0.012).default(0),
  irisOffsetY: z.number().finite().min(-0.010).max(0.010).default(0),
  /** When true, Step 2 Symbol Color tints the iris (preserves original illustrated face behavior). */
  useSymbolColor: z.boolean().default(true),

  // Pupil
  pupilEnabled: z.boolean().default(true),
  pupilColor: HexColorSchema.default('#120e14'),
  pupilSize: z.number().finite().min(0.15).max(1.3).default(0.49),
  /** Horizontal width ratio: 1.0 = round, <0.45 = vertical gothic/feline slit. */
  pupilSlit: z.number().finite().min(0.2).max(1.2).default(0.95),

  // Highlights (catchlights)
  highlightEnabled: z.boolean().default(true),
  highlightColor: HexColorSchema.default('#fffaf5'),
  highlightSize: z.number().finite().min(0.3).max(2.0).default(1.0),
  highlightOffsetX: z.number().finite().min(-0.010).max(0.010).default(-0.0031),
  highlightOffsetY: z.number().finite().min(-0.008).max(0.008).default(0.0018),

  // Eyelashes & orbital crease
  upperLashEnabled: z.boolean().default(true),
  upperLashThickness: z.number().finite().min(0.3).max(2.5).default(1.0),
  upperLashWing: z.number().finite().min(0).max(2.5).default(1.0),
  lowerLashEnabled: z.boolean().default(true),
  lowerLashThickness: z.number().finite().min(0.3).max(2.5).default(1.0),
  creaseEnabled: z.boolean().default(true),
  lashColor: HexColorSchema.default('#151118'),
  creaseColor: HexColorSchema.default('#7a584d'),
});

export type ProceduralEyeUnit = z.infer<typeof ProceduralEyeUnitSchema>;

export const ProceduralBrowSideSchema = z.object({
  enabled: z.boolean().default(true),
  xOffset: z.number().finite().min(-0.015).max(0.015).default(0),
  yOffset: z.number().finite().min(-0.018).max(0.024).default(0),
  arch: z.number().finite().min(-0.010).max(0.018).default(0.0054),
  thickness: z.number().finite().min(0.3).max(2.4).default(1.0),
  tilt: z.number().finite().min(-25).max(25).default(0),
  length: z.number().finite().min(0.5).max(1.5).default(1.0),
});

export type ProceduralBrowSide = z.infer<typeof ProceduralBrowSideSchema>;

export const ProceduralEyebrowsSchema = z.object({
  enabled: z.boolean().default(true),
  color: HexColorSchema.default('#291f22'),
  left: ProceduralBrowSideSchema.default({}),
  right: ProceduralBrowSideSchema.default({}),
});

export type ProceduralEyebrows = z.infer<typeof ProceduralEyebrowsSchema>;

export const ProceduralNoseSchema = z.object({
  enabled: z.boolean().default(true),
  color: HexColorSchema.default('#735047'),
  width: z.number().finite().min(0.4).max(1.8).default(1.0),
  yOffset: z.number().finite().min(-0.015).max(0.015).default(0),
  thickness: z.number().finite().min(0.3).max(2.0).default(1.0),
});

export type ProceduralNose = z.infer<typeof ProceduralNoseSchema>;

export const ProceduralLipsSchema = z.object({
  enabled: z.boolean().default(true),
  width: z.number().finite().min(0.5).max(1.6).default(1.0),
  upperFullness: z.number().finite().min(0.3).max(2.0).default(1.0),
  lowerFullness: z.number().finite().min(0.3).max(2.0).default(1.0),
  cupidBow: z.number().finite().min(0).max(2.0).default(1.0),
  cornerLift: z.number().finite().min(-0.008).max(0.008).default(0),
  yOffset: z.number().finite().min(-0.015).max(0.015).default(0),
  upperColor: HexColorSchema.default('#76303c'),
  lowerColor: HexColorSchema.default('#91424e'),
  lineColor: HexColorSchema.default('#32141c'),
  highlightColor: HexColorSchema.default('#bf7982'),
  highlightEnabled: z.boolean().default(true),
});

export type ProceduralLips = z.infer<typeof ProceduralLipsSchema>;

export function makeDefaultLeftEye(overrides: Partial<ProceduralEyeUnit> = {}): ProceduralEyeUnit {
  return ProceduralEyeUnitSchema.parse({
    id: 'eye_L',
    label: 'Left Eye',
    x: -0.0342,
    y: 0.0846,
    ...overrides,
  });
}

export function makeDefaultRightEye(overrides: Partial<ProceduralEyeUnit> = {}): ProceduralEyeUnit {
  return ProceduralEyeUnitSchema.parse({
    id: 'eye_R',
    label: 'Right Eye',
    x: 0.0342,
    y: 0.0846,
    ...overrides,
  });
}

export function makeThirdEye(overrides: Partial<ProceduralEyeUnit> = {}): ProceduralEyeUnit {
  return ProceduralEyeUnitSchema.parse({
    id: 'eye_3',
    label: 'Third Eye',
    x: 0,
    y: 0.116,
    width: 0.024,
    opening: 0.0095,
    tilt: 0,
    upperArch: 0.85,
    lowerArch: 0.85,
    innerDrop: 0,
    outerLift: 0,
    irisSize: 0.78,
    pupilSize: 0.45,
    pupilSlit: 0.42,
    upperLashThickness: 0.85,
    upperLashWing: 0.35,
    lowerLashEnabled: true,
    lowerLashThickness: 0.75,
    creaseEnabled: false,
    ...overrides,
  });
}

export const ProceduralFaceConfigSchema = z.object({
  presetId: z.string().default('illustrated_classic'),
  symmetry: z.boolean().default(true),
  eyes: z.array(ProceduralEyeUnitSchema).max(8).default(() => [
    makeDefaultLeftEye(),
    makeDefaultRightEye(),
  ]),
  eyebrows: ProceduralEyebrowsSchema.default({}),
  nose: ProceduralNoseSchema.default({}),
  lips: ProceduralLipsSchema.default({}),
});

export type ProceduralFaceConfig = z.infer<typeof ProceduralFaceConfigSchema>;

export interface ProceduralFacePreset {
  id: string;
  name: string;
  category: 'classic' | 'mature' | 'gothic' | 'symbolic';
  description: string;
  config: ProceduralFaceConfig;
}

export const DEFAULT_PROCEDURAL_FACE_CONFIG: ProceduralFaceConfig =
  ProceduralFaceConfigSchema.parse({});

export const PROCEDURAL_FACE_PRESETS: ReadonlyArray<ProceduralFacePreset> = [
  {
    id: 'illustrated_classic',
    name: 'Classic Illustrated',
    category: 'classic',
    description: 'Original composed almond eyes, tapered lashes, refined brows and rose lips.',
    config: DEFAULT_PROCEDURAL_FACE_CONFIG,
  },
  {
    id: 'mature_poised',
    name: 'Mature Poised',
    category: 'mature',
    description: 'Relaxed heavy-lidded gaze, sleek brows, warm hazel irises and muted terracotta lips.',
    config: ProceduralFaceConfigSchema.parse({
      presetId: 'mature_poised',
      symmetry: true,
      eyes: [
        makeDefaultLeftEye({
          x: -0.0348,
          y: 0.0842,
          width: 0.0344,
          opening: 0.0106,
          tilt: 2,
          upperArch: 0.62,
          upperPeak: 0.44,
          lowerArch: 0.50,
          innerDrop: -0.0038,
          outerLift: 0.0008,
          irisColor: '#5c3c28',
          irisLowerColor: '#996a47',
          irisSize: 0.94,
          pupilSize: 0.45,
          useSymbolColor: false,
          upperLashThickness: 1.05,
          upperLashWing: 0.85,
          lowerLashThickness: 0.75,
          creaseEnabled: true,
          creaseColor: '#876358',
        }),
        makeDefaultRightEye({
          x: 0.0348,
          y: 0.0842,
          width: 0.0344,
          opening: 0.0106,
          tilt: 2,
          upperArch: 0.62,
          upperPeak: 0.44,
          lowerArch: 0.50,
          innerDrop: -0.0038,
          outerLift: 0.0008,
          irisColor: '#5c3c28',
          irisLowerColor: '#996a47',
          irisSize: 0.94,
          pupilSize: 0.45,
          useSymbolColor: false,
          upperLashThickness: 1.05,
          upperLashWing: 0.85,
          lowerLashThickness: 0.75,
          creaseEnabled: true,
          creaseColor: '#876358',
        }),
      ],
      eyebrows: {
        enabled: true,
        color: '#322522',
        left: { enabled: true, xOffset: 0, yOffset: 0.0012, arch: 0.0068, thickness: 0.85, tilt: 1, length: 1.04 },
        right: { enabled: true, xOffset: 0, yOffset: 0.0012, arch: 0.0068, thickness: 0.85, tilt: 1, length: 1.04 },
      },
      nose: {
        enabled: true,
        color: '#7a584f',
        width: 0.92,
        yOffset: 0,
        thickness: 0.85,
      },
      lips: {
        enabled: true,
        width: 0.96,
        upperFullness: 0.95,
        lowerFullness: 1.08,
        cupidBow: 1.15,
        cornerLift: 0.0006,
        yOffset: 0,
        upperColor: '#7b3e42',
        lowerColor: '#985558',
        lineColor: '#3d1c20',
        highlightColor: '#c48989',
        highlightEnabled: true,
      },
    }),
  },
  {
    id: 'gothic_crimson',
    name: 'Gothic Crimson',
    category: 'gothic',
    description: 'Dramatic winged lashes, crimson slit-pupil irises, sharp brows and oxblood lips.',
    config: ProceduralFaceConfigSchema.parse({
      presetId: 'gothic_crimson',
      symmetry: true,
      eyes: [
        makeDefaultLeftEye({
          x: -0.0345,
          y: 0.0844,
          width: 0.0372,
          opening: 0.0118,
          tilt: 5,
          upperArch: 0.76,
          upperPeak: 0.54,
          lowerArch: 0.54,
          innerDrop: -0.0052,
          outerLift: 0.0018,
          scleraColor: '#efeaf0',
          irisColor: '#a6122c',
          irisLowerColor: '#f03e5e',
          irisSize: 1.06,
          pupilColor: '#0c0810',
          pupilSize: 0.52,
          pupilSlit: 0.48,
          useSymbolColor: false,
          highlightSize: 1.15,
          upperLashThickness: 1.48,
          upperLashWing: 1.65,
          lowerLashEnabled: true,
          lowerLashThickness: 1.45,
          lashColor: '#0e0a12',
          creaseEnabled: true,
          creaseColor: '#4e3545',
        }),
        makeDefaultRightEye({
          x: 0.0345,
          y: 0.0844,
          width: 0.0372,
          opening: 0.0118,
          tilt: 5,
          upperArch: 0.76,
          upperPeak: 0.54,
          lowerArch: 0.54,
          innerDrop: -0.0052,
          outerLift: 0.0018,
          scleraColor: '#efeaf0',
          irisColor: '#a6122c',
          irisLowerColor: '#f03e5e',
          irisSize: 1.06,
          pupilColor: '#0c0810',
          pupilSize: 0.52,
          pupilSlit: 0.48,
          useSymbolColor: false,
          highlightSize: 1.15,
          upperLashThickness: 1.48,
          upperLashWing: 1.65,
          lowerLashEnabled: true,
          lowerLashThickness: 1.45,
          lashColor: '#0e0a12',
          creaseEnabled: true,
          creaseColor: '#4e3545',
        }),
      ],
      eyebrows: {
        enabled: true,
        color: '#17111a',
        left: { enabled: true, xOffset: 0, yOffset: -0.0008, arch: 0.0078, thickness: 0.92, tilt: 4, length: 1.08 },
        right: { enabled: true, xOffset: 0, yOffset: -0.0008, arch: 0.0078, thickness: 0.92, tilt: 4, length: 1.08 },
      },
      nose: {
        enabled: true,
        color: '#5a434c',
        width: 0.85,
        yOffset: 0,
        thickness: 0.75,
      },
      lips: {
        enabled: true,
        width: 1.04,
        upperFullness: 1.06,
        lowerFullness: 1.16,
        cupidBow: 1.4,
        cornerLift: -0.0005,
        yOffset: 0,
        upperColor: '#4e0d1e',
        lowerColor: '#691529',
        lineColor: '#1b050b',
        highlightColor: '#b34d64',
        highlightEnabled: true,
      },
    }),
  },
  {
    id: 'symbolic_phantom',
    name: 'Symbolic Phantom',
    category: 'symbolic',
    description: 'Pupil-less luminous white symbolic eyes with brows, nose and lips disabled.',
    config: ProceduralFaceConfigSchema.parse({
      presetId: 'symbolic_phantom',
      symmetry: true,
      eyes: [
        makeDefaultLeftEye({
          x: -0.0365,
          y: 0.0865,
          width: 0.0390,
          opening: 0.0135,
          tilt: 12,
          upperArch: 0.45,
          upperPeak: 0.62,
          lowerArch: 0.35,
          innerDrop: -0.0065,
          outerLift: 0.0042,
          scleraEnabled: true,
          scleraColor: '#f5f8ff',
          scleraEmissive: true,
          irisEnabled: false,
          pupilEnabled: false,
          highlightEnabled: false,
          upperLashEnabled: false,
          lowerLashEnabled: false,
          creaseEnabled: false,
          useSymbolColor: false,
        }),
        makeDefaultRightEye({
          x: 0.0365,
          y: 0.0865,
          width: 0.0390,
          opening: 0.0135,
          tilt: 12,
          upperArch: 0.45,
          upperPeak: 0.62,
          lowerArch: 0.35,
          innerDrop: -0.0065,
          outerLift: 0.0042,
          scleraEnabled: true,
          scleraColor: '#f5f8ff',
          scleraEmissive: true,
          irisEnabled: false,
          pupilEnabled: false,
          highlightEnabled: false,
          upperLashEnabled: false,
          lowerLashEnabled: false,
          creaseEnabled: false,
          useSymbolColor: false,
        }),
      ],
      eyebrows: { enabled: false, color: '#151118', left: {}, right: {} },
      nose: { enabled: false, color: '#735047', width: 1, yOffset: 0, thickness: 1 },
      lips: {
        enabled: false,
        width: 1,
        upperFullness: 1,
        lowerFullness: 1,
        cupidBow: 1,
        cornerLift: 0,
        yOffset: 0,
        upperColor: '#251a28',
        lowerColor: '#36263a',
        lineColor: '#0e0a12',
        highlightColor: '#6d5575',
        highlightEnabled: false,
      },
    }),
  },
  {
    id: 'symbolic_triclops',
    name: 'Symbolic Third Eye',
    category: 'symbolic',
    description: 'Asymmetric three-eye oracle with a vertical forehead eye and muted dark lips.',
    config: ProceduralFaceConfigSchema.parse({
      presetId: 'symbolic_triclops',
      symmetry: false,
      eyes: [
        makeDefaultLeftEye({
          x: -0.0350,
          y: 0.0835,
          width: 0.0348,
          opening: 0.0110,
          tilt: 3,
          upperArch: 0.68,
          lowerArch: 0.52,
          scleraColor: '#ece9f2',
          irisColor: '#c9a23f',
          irisLowerColor: '#f0d47a',
          irisSize: 0.96,
          pupilSize: 0.42,
          pupilSlit: 0.55,
          useSymbolColor: false,
          upperLashThickness: 1.25,
          upperLashWing: 1.2,
          lowerLashEnabled: true,
          lowerLashThickness: 0.95,
          creaseEnabled: false,
        }),
        makeDefaultRightEye({
          x: 0.0350,
          y: 0.0835,
          width: 0.0348,
          opening: 0.0082,
          tilt: -2,
          upperArch: 0.45,
          lowerArch: 0.48,
          scleraColor: '#1b1624',
          irisColor: '#d9d2f0',
          irisLowerColor: '#ffffff',
          irisSize: 0.88,
          pupilEnabled: false,
          highlightEnabled: false,
          useSymbolColor: false,
          upperLashThickness: 1.25,
          upperLashWing: 1.0,
          lowerLashEnabled: true,
          lowerLashThickness: 0.95,
          creaseEnabled: false,
        }),
        makeThirdEye({
          id: 'eye_3',
          label: 'Third Eye',
          x: 0,
          y: 0.114,
          width: 0.025,
          opening: 0.0105,
          tilt: 90,
          scleraColor: '#f5f2ff',
          scleraEmissive: true,
          irisColor: '#9f2a5c',
          irisLowerColor: '#f05d94',
          irisSize: 0.85,
          pupilColor: '#100a14',
          pupilSize: 0.48,
          pupilSlit: 0.35,
          useSymbolColor: false,
          highlightEnabled: true,
          highlightSize: 0.85,
          upperLashEnabled: true,
          upperLashThickness: 0.95,
          upperLashWing: 0.2,
          lowerLashEnabled: true,
          lowerLashThickness: 0.95,
          creaseEnabled: false,
        }),
      ],
      eyebrows: {
        enabled: false,
        color: '#1b1522',
        left: {},
        right: {},
      },
      nose: {
        enabled: true,
        color: '#6b535e',
        width: 0.8,
        yOffset: 0,
        thickness: 0.7,
      },
      lips: {
        enabled: true,
        width: 0.90,
        upperFullness: 0.88,
        lowerFullness: 0.95,
        cupidBow: 1.2,
        cornerLift: -0.0008,
        yOffset: 0,
        upperColor: '#2f2033',
        lowerColor: '#45304a',
        lineColor: '#120b16',
        highlightColor: '#7a6082',
        highlightEnabled: false,
      },
    }),
  },
];

export function getProceduralFacePreset(id: string): ProceduralFacePreset | undefined {
  return PROCEDURAL_FACE_PRESETS.find((preset) => preset.id === id);
}

export function cloneProceduralFaceConfig(config: ProceduralFaceConfig): ProceduralFaceConfig {
  return ProceduralFaceConfigSchema.parse(JSON.parse(JSON.stringify(config)));
}
