import {
  FaceArchetypeWeightsSchema,
  FaceShapeConfigSchema,
  FaceShapeParamsSchema,
  type FaceArchetypeId,
  type FaceArchetypeWeights,
  type FaceProfileCurves,
  type FaceShapeConfig,
  type FaceShapeGroupKey,
  type FaceShapeParams,
} from './faceShapeSchema';
import { createVesperAnatomyProject } from '../anatomy/vesperPreset';
import type { CharacterProjectV1 } from '../schema/characterSchema';
import type { HeadFamilyMode } from './headLandmarks';

export type FaceTemplateId =
  | 'vesper_neutral'
  | 'long_angular'
  | 'compact_wide_eyed'
  | FaceArchetypeId;

export interface FaceTemplateDefinition {
  id: FaceTemplateId;
  label: string;
  subtitle: string;
  referenceCues: string;
  params: FaceShapeParams;
  archetypeWeights?: FaceArchetypeWeights;
  profileCurves?: FaceProfileCurves;
  suggestedFaceStyle?: string;
  suggestedNormalSmooth?: number;
  suggestedBlush?: number;
}

/**
 * Three original editable face-proportion templates on the SAME base topology
 * (generic or planar). Uses R03/R04 for Vesper identity and R13–R21 strictly
 * as proportion range samples — zero copied reference assets or meshes.
 */
export const FACE_TEMPLATES: ReadonlyArray<FaceTemplateDefinition> = [
  {
    id: 'vesper_neutral',
    label: 'Vesper',
    subtitle: 'Balanced sculpted portrait',
    referenceCues: 'R03 / R04 identity · neutral rest baseline',
    params: FaceShapeParamsSchema.parse({
      balance: {
        midfaceProjection: 0.08,
      },
      eyes: {
        spacing: 0.04,
        tilt: 0.14,
        apertureHeight: -0.06,
        upperLidFullness: 0.08,
      },
      nose: {
        bridgeWidth: -0.14,
        bridgeDepth: 0.10,
        tipWidth: -0.12,
        tipProjection: 0.08,
        tipRotation: 0.06,
        wingWidth: -0.10,
      },
      mouth: {
        width: -0.06,
        upperThickness: 0.16,
        upperProjection: 0.14,
        lowerThickness: 0.22,
        lowerProjection: 0.18,
        bowDepth: 0.22,
      },
      structure: {
        cheekboneHeight: 0.16,
        cheekboneProjection: 0.14,
        jawWidth: -0.08,
        chinWidth: -0.12,
        chinProjection: 0.10,
      },
      ears: {
        outwardAngle: -0.10,
      },
    }),
  },
  {
    id: 'long_angular',
    label: 'Long Angular',
    subtitle: 'Elongated, sharp, upturned eyes',
    referenceCues: 'Original recipe · range cues from R14 / R17',
    params: FaceShapeParamsSchema.parse({
      balance: {
        faceWidth: -0.24,
        faceLength: 0.30,
        faceDepth: 0.14,
        foreheadHeight: 0.18,
        foreheadAngle: 0.10,
        templeWidth: -0.12,
        midfaceHeight: 0.24,
        midfaceProjection: 0.12,
        lowerFaceHeight: 0.22,
      },
      eyes: {
        spacing: -0.08,
        height: 0.10,
        depth: -0.08,
        socketDepth: 0.20,
        width: 0.18,
        apertureHeight: -0.22,
        tilt: 0.36,
        outerCornerY: 0.22,
        innerCornerY: -0.12,
        upperLidFullness: -0.10,
        browRidgeHeight: 0.10,
      },
      nose: {
        bridgeWidth: -0.22,
        bridgeLength: 0.26,
        bridgeHeight: 0.10,
        bridgeDepth: 0.26,
        bridgeProfile: 0.14,
        tipWidth: -0.22,
        tipHeight: -0.08,
        tipProjection: 0.30,
        tipRotation: -0.12,
        wingWidth: -0.20,
        wingFlare: -0.10,
        columellaDepth: 0.14,
      },
      mouth: {
        width: -0.20,
        positionY: -0.08,
        philtrumLength: 0.14,
        upperThickness: -0.08,
        upperProjection: 0.08,
        lowerThickness: -0.02,
        lowerProjection: 0.12,
        bowDepth: 0.32,
        cornerTilt: -0.08,
        chinGap: 0.16,
      },
      structure: {
        cheekboneHeight: 0.36,
        cheekboneWidth: 0.16,
        cheekboneProjection: 0.28,
        cheekVolume: -0.22,
        jawWidth: -0.30,
        jawAngle: 0.34,
        jawDepth: 0.12,
        chinWidth: -0.38,
        chinHeight: 0.24,
        chinProjection: 0.22,
        chinRoundness: -0.30,
      },
      ears: {
        height: 0.14,
        outwardAngle: -0.18,
        lobeShape: -0.12,
      },
    }),
  },
  {
    id: 'compact_wide_eyed',
    label: 'Compact Wide-Eyed',
    subtitle: 'Short lower face, big open eyes',
    referenceCues: 'Original recipe · range cues from R18 / R21',
    params: FaceShapeParamsSchema.parse({
      balance: {
        faceWidth: 0.26,
        faceLength: -0.22,
        faceDepth: -0.10,
        foreheadHeight: 0.20,
        foreheadAngle: -0.20,
        templeWidth: 0.18,
        midfaceHeight: -0.22,
        midfaceProjection: -0.10,
        lowerFaceHeight: -0.20,
      },
      eyes: {
        spacing: 0.26,
        height: -0.14,
        depth: 0.10,
        socketDepth: -0.14,
        width: 0.18,
        apertureHeight: 0.44,
        tilt: -0.04,
        innerCornerY: 0.08,
        outerCornerY: 0.06,
        upperLidFullness: 0.12,
        lowerLidFullness: 0.10,
        browRidgeHeight: 0.16,
      },
      nose: {
        bridgeWidth: 0.08,
        bridgeLength: -0.24,
        bridgeHeight: -0.06,
        bridgeDepth: -0.24,
        bridgeProfile: -0.28,
        tipWidth: 0.18,
        tipHeight: 0.08,
        tipProjection: -0.22,
        tipRotation: 0.22,
        wingWidth: -0.10,
        wingFlare: 0.10,
        nostrilHeight: 0.08,
        baseHeight: 0.12,
        columellaDepth: -0.12,
      },
      mouth: {
        width: -0.26,
        positionY: 0.12,
        philtrumLength: -0.22,
        upperThickness: 0.14,
        upperProjection: 0.08,
        lowerThickness: 0.22,
        lowerProjection: 0.14,
        bowDepth: 0.16,
        seamCurve: 0.22,
        cornerTilt: 0.18,
        chinGap: -0.14,
      },
      structure: {
        cheekboneHeight: -0.12,
        cheekboneWidth: 0.24,
        cheekboneProjection: 0.18,
        cheekVolume: 0.34,
        jawWidth: 0.12,
        jawAngle: -0.34,
        jawDepth: -0.16,
        chinWidth: 0.10,
        chinHeight: -0.20,
        chinProjection: -0.14,
        chinRoundness: 0.40,
      },
      ears: {
        positionY: -0.14,
        width: 0.16,
        height: 0.10,
        outwardAngle: 0.20,
        lobeShape: 0.18,
      },
    }),
  },
];

/**
 * Five feminine/masculine stylized archetype templates built on the shared
 * macro morph target system (`faceMorphTargets.ts`). Works on `'stylized'`,
 * `'generic'`, and `'planar'` head cages.
 */
export const FACE_ARCHETYPE_TEMPLATES: ReadonlyArray<FaceTemplateDefinition> = [
  // 5 archetype templates: ONLY archetypeWeights[id] = 1.0 (profileCurves & params neutral 0)
  // so sculpting never triple-stacks into over-exaggerated proportions.
  {
    id: 'fem_porcelain',
    label: 'Fem · Porcelain',
    subtitle: 'Rounded cranium, upturned nose, full M-lips',
    referenceCues: 'Archetype morph · soft heart jaw & delicate chin',
    params: FaceShapeParamsSchema.parse({}),
    archetypeWeights: FaceArchetypeWeightsSchema.parse({ fem_porcelain: 1 }),
    suggestedFaceStyle: 'porcelain_doll',
    suggestedNormalSmooth: 0.26,
    suggestedBlush: 0.36,
  },
  {
    id: 'fem_anime_sharp',
    label: 'Fem · Anime Sharp',
    subtitle: 'Compact lower face, crisp V-taper chin',
    referenceCues: 'Archetype morph · sleek flat-lit cheek planes',
    params: FaceShapeParamsSchema.parse({}),
    archetypeWeights: FaceArchetypeWeightsSchema.parse({ fem_anime_sharp: 1 }),
    suggestedFaceStyle: 'anime_sharp',
    suggestedNormalSmooth: 0.85,
    suggestedBlush: 0.30,
  },
  {
    id: 'fem_semireal',
    label: 'Fem · Semi-Real',
    subtitle: 'Balanced oval, sculpted cheekbones, poised jaw',
    referenceCues: 'Archetype morph · refined natural bridge & lips',
    params: FaceShapeParamsSchema.parse({}),
    archetypeWeights: FaceArchetypeWeightsSchema.parse({ fem_semireal: 1 }),
    suggestedFaceStyle: 'vesper_comic',
    suggestedNormalSmooth: 0.55,
    suggestedBlush: 0.24,
  },
  {
    id: 'masc_bishounen',
    label: 'Masc · Bishounen',
    subtitle: 'Slender masculine, straight bridge, angular chin',
    referenceCues: 'Archetype morph · longer midface & lean cheekbones',
    params: FaceShapeParamsSchema.parse({}),
    archetypeWeights: FaceArchetypeWeightsSchema.parse({ masc_bishounen: 1 }),
    suggestedFaceStyle: 'masc_clean',
    suggestedNormalSmooth: 0.52,
    suggestedBlush: 0.08,
  },
  {
    id: 'masc_chiseled',
    label: 'Masc · Chiseled',
    subtitle: 'Strong brow overhang, broad square jaw',
    referenceCues: 'Archetype morph · projecting chin & broader neck',
    params: FaceShapeParamsSchema.parse({}),
    archetypeWeights: FaceArchetypeWeightsSchema.parse({ masc_chiseled: 1 }),
    suggestedFaceStyle: 'masc_intense',
    suggestedNormalSmooth: 0.30,
    suggestedBlush: 0.04,
  },
];

export const ALL_FACE_TEMPLATES: ReadonlyArray<FaceTemplateDefinition> = [
  ...FACE_TEMPLATES,
  ...FACE_ARCHETYPE_TEMPLATES,
];

export function getFaceTemplate(id: FaceTemplateId): FaceTemplateDefinition {
  return ALL_FACE_TEMPLATES.find((t) => t.id === id) ?? FACE_TEMPLATES[0];
}

/** Reversible linear blend between two compatible semantic face-proportion recipes. */
export function blendFaceShapeParams(
  a: FaceShapeParams,
  b: FaceShapeParams,
  t: number,
): FaceShapeParams {
  const k = Math.max(0, Math.min(1, t));
  const out = structuredClone(a);
  for (const g of Object.keys(out) as FaceShapeGroupKey[]) {
    const groupA = a[g] as Record<string, number>;
    const groupB = b[g] as Record<string, number>;
    const groupOut = out[g] as Record<string, number>;
    for (const key of Object.keys(groupA)) {
      const va = groupA[key] ?? 0;
      const vb = groupB[key] ?? 0;
      groupOut[key] = Number((va + (vb - va) * k).toFixed(4));
    }
  }
  return FaceShapeParamsSchema.parse(out);
}

export function createFaceTemplateConfig(
  templateId: FaceTemplateId,
  existing?: FaceShapeConfig,
): FaceShapeConfig {
  const tpl = getFaceTemplate(templateId);
  return FaceShapeConfigSchema.parse({
    version: 1,
    templateId: tpl.id,
    symmetry: existing?.symmetry ?? true,
    ...(tpl.archetypeWeights ? { archetypeWeights: structuredClone(tpl.archetypeWeights) } : {}),
    ...(tpl.profileCurves ? { profileCurves: structuredClone(tpl.profileCurves) } : {}),
    params: structuredClone(tpl.params),
    ...(existing?.vertexEdits ? { vertexEdits: structuredClone(existing.vertexEdits) } : {}),
  });
}

/**
 * Create a complete standalone editable CharacterProjectV1 for any face-proportion
 * or archetype template using identical base skin, lighting, pose and 2D art
 * so visual identity lives strictly in the sculpted 3D geometry & bound face.
 */
export function createFaceTemplateProject(
  templateId: FaceTemplateId,
  overrides?: { id?: string; name?: string; headMode?: HeadFamilyMode },
): CharacterProjectV1 {
  const tpl = getFaceTemplate(templateId);
  const proj = createVesperAnatomyProject({
    id: overrides?.id ?? `face_tpl_${templateId}`,
    name: overrides?.name ?? `Face Study · ${tpl.label}`,
  });
  if (proj.anatomy?.head) {
    if (overrides?.headMode) proj.anatomy.head.mode = overrides.headMode;
    proj.anatomy.head.faceShape = createFaceTemplateConfig(templateId);
    if (tpl.suggestedFaceStyle) proj.anatomy.head.faceStylePreset = tpl.suggestedFaceStyle;
    if (tpl.suggestedNormalSmooth !== undefined) proj.anatomy.head.faceNormalSmooth = tpl.suggestedNormalSmooth;
    if (tpl.suggestedBlush !== undefined) proj.anatomy.head.cheekBlush = tpl.suggestedBlush;
  }
  return proj;
}
