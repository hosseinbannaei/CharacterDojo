import type { GraphicLookControls, GraphicLookId } from './anatomySchema';

export interface GraphicLookDefinition {
  id: GraphicLookId;
  label: string;
  reference: string;
  description: string;
  controls: GraphicLookControls;
  /** Override palette applied during rendering (never destroys saved character base colors). */
  palette: {
    litSkin: string;
    shadowSkin: string;
    skinDeep: string;
    hairBase: string;
    hairHighlight: string;
    hairRim: string;
    outfitBase: string;
    outfitRidge: string;
    outfitGlint: string;
    rimColor: string;
    backgroundTop: string;
    backgroundBottom: string;
    keyDir: [number, number, number];
    keyColor: string;
    /** 0 = normal diffuse face, 1 = Eclipse silhouette eyes mode (white almond openings on dark head). */
    eclipseFace: boolean;
    /** 0 = smooth solid ink, 1 = halftone/ink hatch on fabric & hair (never on the face!). */
    fabricHalftone: number;
    /** Override hair specular sharpness (0..1). */
    hairGlintSharp: number;
    /** Override lacquer highlight sharpness. */
    lacquerMode: 'normal' | 'ink_bw' | 'eclipse' | 'neon_rain';
    /** Monochrome value conversion amount (0 = full color, 1 = strict grayscale). */
    monochrome: number;
    /** Override sclera tint toward white/warm/black. */
    preserveCharSkin?: boolean;
  };
}

export const GRAPHIC_LOOK_ORDER: readonly GraphicLookId[] = [
  'crimson_ink',
  'ink_portrait',
  'eclipse',
  'cut_ink',
  'neon_rain',
  'painterly_skin',
  'standard',
] as const;

export const GRAPHIC_LOOKS: Record<GraphicLookId, GraphicLookDefinition> = {
  standard: {
    id: 'standard',
    label: 'Standard',
    reference: 'Legacy',
    description: 'Uses existing custom part shaders and studio lighting without graphic look remapping.',
    controls: {
      facePlaneSimplify: 0.45,
      bandThreshold: 0.06,
      edgeSharpness: 0.14,
      shadowTint: '#9a6d72',
      rimAmount: 0.85,
      inkDensity: 0.0,
    },
    palette: {
      litSkin: '#f0c8b4',
      shadowSkin: '#b47472',
      skinDeep: '#4a2632',
      hairBase: '#0b0e18',
      hairHighlight: '#3b6a96',
      hairRim: '#7dd3fc',
      outfitBase: '#24040c',
      outfitRidge: '#8c1028',
      outfitGlint: '#ff2e58',
      rimColor: '#67e8f9',
      backgroundTop: '#1f2937',
      backgroundBottom: '#111827',
      keyDir: [0.52, 0.42, 0.74],
      keyColor: '#fff5eb',
      eclipseFace: false,
      fabricHalftone: 0.0,
      hairGlintSharp: 0.3,
      lacquerMode: 'normal',
      monochrome: 0.0,
      preserveCharSkin: true,
    },
  },
  crimson_ink: {
    id: 'crimson_ink',
    label: 'Crimson Ink',
    reference: 'R4',
    description: 'Quiet warm face plane, deep plum-black hair, crisp angular shadow, wine suit and cherry-ivory rim pops.',
    controls: {
      facePlaneSimplify: 0.88,
      bandThreshold: 0.10,
      edgeSharpness: 0.035,
      shadowTint: '#c47c72',
      rimAmount: 0.58,
      inkDensity: 0.38,
    },
    palette: {
      litSkin: '#f6c9b0',
      shadowSkin: '#c47c72',
      skinDeep: '#5c2632',
      hairBase: '#110d19',
      hairHighlight: '#3b2442',
      hairRim: '#d7c8d6',
      outfitBase: '#400c21',
      outfitRidge: '#a91538',
      outfitGlint: '#f74961',
      rimColor: '#ffe3de',
      backgroundTop: '#120d16',
      backgroundBottom: '#07050a',
      keyDir: [0.56, 0.40, 0.72],
      keyColor: '#fff2e6',
      eclipseFace: false,
      fabricHalftone: 0.0,
      hairGlintSharp: 0.78,
      lacquerMode: 'normal',
      monochrome: 0.0,
      preserveCharSkin: true,
    },
  },
  ink_portrait: {
    id: 'ink_portrait',
    label: 'Ink Portrait',
    reference: 'R1 Left',
    description: 'Paper-pale quiet face, near-black ink hair and clothes, single crisp mid-gray shadow plane, tight hair glints.',
    controls: {
      facePlaneSimplify: 0.92,
      bandThreshold: 0.06,
      edgeSharpness: 0.025,
      shadowTint: '#a5a7ad',
      rimAmount: 0.34,
      inkDensity: 0.55,
    },
    palette: {
      litSkin: '#f2f1ee',
      shadowSkin: '#a5a7ad',
      skinDeep: '#323338',
      hairBase: '#111114',
      hairHighlight: '#4a4b52',
      hairRim: '#d8d9de',
      outfitBase: '#1c1c20',
      outfitRidge: '#52535a',
      outfitGlint: '#e8e8ec',
      rimColor: '#dedfe4',
      backgroundTop: '#f5f4f2',
      backgroundBottom: '#e5e4e1',
      keyDir: [0.58, 0.36, 0.72],
      keyColor: '#ffffff',
      eclipseFace: false,
      fabricHalftone: 0.0,
      hairGlintSharp: 0.90,
      lacquerMode: 'ink_bw',
      monochrome: 1.0,
    },
  },
  eclipse: {
    id: 'eclipse',
    label: 'Eclipse',
    reference: 'R1 Center',
    description: 'Dark near-silhouette figure with luminous white almond eye openings tied to real lids, blink and gaze.',
    controls: {
      facePlaneSimplify: 0.95,
      bandThreshold: 0.38,
      edgeSharpness: 0.020,
      shadowTint: '#08080c',
      rimAmount: 0.62,
      inkDensity: 0.85,
    },
    palette: {
      litSkin: '#15151a',
      shadowSkin: '#09090d',
      skinDeep: '#040406',
      hairBase: '#08080b',
      hairHighlight: '#23232a',
      hairRim: '#d0d2d8',
      outfitBase: '#0a0a0e',
      outfitRidge: '#26262e',
      outfitGlint: '#f2f2f5',
      rimColor: '#cfd2da',
      backgroundTop: '#f5f4f2',
      backgroundBottom: '#e5e4e1',
      keyDir: [0.58, 0.36, 0.72],
      keyColor: '#e4e4e7',
      eclipseFace: true,
      fabricHalftone: 0.0,
      hairGlintSharp: 0.88,
      lacquerMode: 'eclipse',
      monochrome: 1.0,
    },
  },
  cut_ink: {
    id: 'cut_ink',
    label: 'Cut Ink',
    reference: 'R1 Right',
    description: 'Stark black and paper-white manga ink clusters with halftone screening restricted to fabric and hair (clean face!).',
    controls: {
      facePlaneSimplify: 0.95,
      bandThreshold: 0.34,
      edgeSharpness: 0.014,
      shadowTint: '#0e0e12',
      rimAmount: 0.92,
      inkDensity: 1.0,
    },
    palette: {
      litSkin: '#faf9f6',
      shadowSkin: '#101014',
      skinDeep: '#050507',
      hairBase: '#060608',
      hairHighlight: '#ffffff',
      hairRim: '#ffffff',
      outfitBase: '#08080b',
      outfitRidge: '#ffffff',
      outfitGlint: '#ffffff',
      rimColor: '#ffffff',
      backgroundTop: '#ffffff',
      backgroundBottom: '#f2f2f0',
      keyDir: [0.58, 0.36, 0.72],
      keyColor: '#ffffff',
      eclipseFace: false,
      fabricHalftone: 1.0,
      hairGlintSharp: 0.98,
      lacquerMode: 'ink_bw',
      monochrome: 1.0,
    },
  },
  neon_rain: {
    id: 'neon_rain',
    label: 'Neon Rain',
    reference: 'R3',
    description: 'Dark wet crimson planes with cool cyan edge lighting from behind while keeping the face warm and legible.',
    controls: {
      facePlaneSimplify: 0.84,
      bandThreshold: 0.06,
      edgeSharpness: 0.045,
      shadowTint: '#7a586c',
      rimAmount: 1.55,
      inkDensity: 0.42,
    },
    palette: {
      litSkin: '#f2c2ab',
      shadowSkin: '#7a586c',
      skinDeep: '#2e1a28',
      hairBase: '#081224',
      hairHighlight: '#2f6599',
      hairRim: '#5eead4',
      outfitBase: '#22030c',
      outfitRidge: '#8e102c',
      outfitGlint: '#67e8f9',
      rimColor: '#67e8f9',
      backgroundTop: '#08111f',
      backgroundBottom: '#060710',
      keyDir: [0.46, 0.48, 0.74],
      keyColor: '#ffeedf',
      eclipseFace: false,
      fabricHalftone: 0.0,
      hairGlintSharp: 0.72,
      lacquerMode: 'neon_rain',
      monochrome: 0.0,
      preserveCharSkin: true,
    },
  },
  painterly_skin: {
    id: 'painterly_skin',
    label: 'Painterly Skin',
    reference: 'Painterly',
    description: 'Broad readable studio volume with quiet shadows, subtle warm/cool pigmentation and soft limited sheen.',
    controls: {
      facePlaneSimplify: 0.42,
      bandThreshold: 0.04,
      edgeSharpness: 0.18,
      shadowTint: '#8e6d7e',
      rimAmount: 0.28,
      inkDensity: 0.0,
    },
    palette: {
      litSkin: '#f2ccb8',
      shadowSkin: '#8e6d7e',
      skinDeep: '#4a323c',
      hairBase: '#181529',
      hairHighlight: '#506094',
      hairRim: '#a9baf0',
      outfitBase: '#24040c',
      outfitRidge: '#8c1028',
      outfitGlint: '#ff2e58',
      rimColor: '#c9d8f5',
      backgroundTop: '#242738',
      backgroundBottom: '#151622',
      keyDir: [0.58, 0.46, 0.67],
      keyColor: '#fff3ea',
      eclipseFace: false,
      fabricHalftone: 0.0,
      hairGlintSharp: 0.48,
      lacquerMode: 'normal',
      monochrome: 0.0,
      preserveCharSkin: true,
    },
  },
};

export function resolveEffectiveLookControls(
  lookId: GraphicLookId,
  overrides?: Partial<GraphicLookControls> | null,
): GraphicLookControls {
  const base = GRAPHIC_LOOKS[lookId]?.controls ?? GRAPHIC_LOOKS.crimson_ink.controls;
  return {
    facePlaneSimplify: overrides?.facePlaneSimplify ?? base.facePlaneSimplify,
    bandThreshold: overrides?.bandThreshold ?? base.bandThreshold,
    edgeSharpness: overrides?.edgeSharpness ?? base.edgeSharpness,
    shadowTint: overrides?.shadowTint ?? base.shadowTint,
    rimAmount: overrides?.rimAmount ?? base.rimAmount,
    inkDensity: overrides?.inkDensity ?? base.inkDensity,
  };
}
