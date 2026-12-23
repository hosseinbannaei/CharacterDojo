import type { BodyRegionId } from '../body/frames';
import {
  GarmentRingSpecSchema,
  type GarmentRing,
  type GarmentRingPoint,
  type GarmentRingSpec,
  type WardrobeLayer,
} from '../schema/characterSchema';
import {
  createCustomSkirtRingSpec,
  createFittedBandRingSpec,
  createPuffySleeveRingSpec,
  inspectGarmentRingSpec,
  setGarmentRingPoint,
  validateGarmentRingSpec,
  type GarmentRingCrossingDiagnostic,
} from './wardrobeRings';

export type GarmentTemplateId =
  | 'puffy_sleeve_L'
  | 'puffy_sleeve_R'
  | 'editable_skirt'
  | 'collar_band'
  | 'arm_band_L'
  | 'arm_band_R'
  | 'leg_band_L'
  | 'leg_band_R'
  | 'boot_band_L'
  | 'boot_band_R';

export interface GarmentTemplateMeta {
  id: GarmentTemplateId;
  label: string;
  shortLabel: string;
  side: 'L' | 'R' | 'center';
  defaultAnchor: BodyRegionId;
  category: 'sleeve' | 'skirt' | 'band';
}

export const GARMENT_TEMPLATES: readonly GarmentTemplateMeta[] = [
  { id: 'puffy_sleeve_L', label: 'Puffy Sleeve (L)', shortLabel: 'Sleeve L', side: 'L', defaultAnchor: 'lowerArm.L', category: 'sleeve' },
  { id: 'puffy_sleeve_R', label: 'Puffy Sleeve (R)', shortLabel: 'Sleeve R', side: 'R', defaultAnchor: 'lowerArm.R', category: 'sleeve' },
  { id: 'editable_skirt', label: 'Editable Skirt', shortLabel: 'Skirt', side: 'center', defaultAnchor: 'pelvis', category: 'skirt' },
  { id: 'collar_band', label: 'Collar Band', shortLabel: 'Collar', side: 'center', defaultAnchor: 'neck', category: 'band' },
  { id: 'arm_band_L', label: 'Arm Band (L)', shortLabel: 'Arm L', side: 'L', defaultAnchor: 'lowerArm.L', category: 'band' },
  { id: 'arm_band_R', label: 'Arm Band (R)', shortLabel: 'Arm R', side: 'R', defaultAnchor: 'lowerArm.R', category: 'band' },
  { id: 'leg_band_L', label: 'Leg Band (L)', shortLabel: 'Leg L', side: 'L', defaultAnchor: 'upperLeg.L', category: 'band' },
  { id: 'leg_band_R', label: 'Leg Band (R)', shortLabel: 'Leg R', side: 'R', defaultAnchor: 'upperLeg.R', category: 'band' },
  { id: 'boot_band_L', label: 'Boot Band (L)', shortLabel: 'Boot L', side: 'L', defaultAnchor: 'lowerLeg.L', category: 'band' },
  { id: 'boot_band_R', label: 'Boot Band (R)', shortLabel: 'Boot R', side: 'R', defaultAnchor: 'lowerLeg.R', category: 'band' },
] as const;

export const GARMENT_ANCHOR_OPTIONS: readonly BodyRegionId[] = [
  'pelvis',
  'waist',
  'chest',
  'neck',
  'head',
  'shoulder.L',
  'shoulder.R',
  'upperArm.L',
  'upperArm.R',
  'lowerArm.L',
  'lowerArm.R',
  'hand.L',
  'hand.R',
  'upperLeg.L',
  'upperLeg.R',
  'lowerLeg.L',
  'lowerLeg.R',
  'foot.L',
  'foot.R',
] as const;

export function createTemplateRingSpec(templateId: GarmentTemplateId): GarmentRingSpec {
  switch (templateId) {
    case 'puffy_sleeve_L':
      return createPuffySleeveRingSpec('L');
    case 'puffy_sleeve_R':
      return createPuffySleeveRingSpec('R');
    case 'editable_skirt':
      return createCustomSkirtRingSpec();
    case 'collar_band':
      return createFittedBandRingSpec('neck', { startT: 0.12, endT: 0.68, radialScale: 1.06, sides: 8, idPrefix: 'collar' });
    case 'arm_band_L':
      return createFittedBandRingSpec('lowerArm.L', { startT: 0.15, endT: 0.85, radialScale: 1.04, sides: 8, idPrefix: 'arm_L' });
    case 'arm_band_R':
      return createFittedBandRingSpec('lowerArm.R', { startT: 0.15, endT: 0.85, radialScale: 1.04, sides: 8, idPrefix: 'arm_R' });
    case 'leg_band_L':
      return createFittedBandRingSpec('upperLeg.L', { startT: 0.15, endT: 0.85, radialScale: 1.04, sides: 8, idPrefix: 'leg_L' });
    case 'leg_band_R':
      return createFittedBandRingSpec('upperLeg.R', { startT: 0.15, endT: 0.85, radialScale: 1.04, sides: 8, idPrefix: 'leg_R' });
    case 'boot_band_L':
      return createFittedBandRingSpec('lowerLeg.L', { startT: 0.25, endT: 0.95, radialScale: 1.06, sides: 8, idPrefix: 'boot_L' });
    case 'boot_band_R':
      return createFittedBandRingSpec('lowerLeg.R', { startT: 0.25, endT: 0.95, radialScale: 1.06, sides: 8, idPrefix: 'boot_R' });
  }
}

export function createRingGarmentLayer(
  templateId: GarmentTemplateId,
  id?: string,
): WardrobeLayer {
  const meta = GARMENT_TEMPLATES.find((t) => t.id === templateId)!;
  const rings = createTemplateRingSpec(templateId);
  const layerId = id ?? `${templateId}_${Date.now().toString(36).slice(-4)}`;
  const anchors = [...new Set(rings.rings.map((r) => r.anchor))];

  return {
    id: layerId,
    name: meta.label,
    kind: 'ring_garment',
    anchors,
    visible: true,
    fit: {
      clearance: 0.008,
      thickness: 0.008,
      length: 0.5,
      flare: 0.2,
      hipEase: 0.02,
      waistOffset: 0,
      sleeveLength: 0.5,
      neckline: 0.1,
    },
    style: {
      primaryColor: meta.category === 'skirt' ? '#1c1f2b' : meta.category === 'sleeve' ? '#2c2638' : '#222633',
      secondaryColor: meta.category === 'skirt' ? '#8f2433' : '#4a4e69',
      motif: meta.category === 'skirt' ? 'stripe' : 'solid',
      motifScale: meta.category === 'skirt' ? 12 : 4,
    },
    rings,
  };
}

export function inferTemplateIdFromLayer(layer: WardrobeLayer): GarmentTemplateId | null {
  const idLower = layer.id.toLowerCase();
  if (idLower.includes('puffy_sleeve_l') || idLower.includes('sleeve_l')) return 'puffy_sleeve_L';
  if (idLower.includes('puffy_sleeve_r') || idLower.includes('sleeve_r')) return 'puffy_sleeve_R';
  if (idLower.includes('skirt')) return 'editable_skirt';
  if (idLower.includes('collar')) return 'collar_band';
  if (idLower.includes('arm_band_l')) return 'arm_band_L';
  if (idLower.includes('arm_band_r')) return 'arm_band_R';
  if (idLower.includes('leg_band_l')) return 'leg_band_L';
  if (idLower.includes('leg_band_r')) return 'leg_band_R';
  if (idLower.includes('boot_band_l')) return 'boot_band_L';
  if (idLower.includes('boot_band_r')) return 'boot_band_R';

  const firstRingId = layer.rings?.rings[0]?.id.toLowerCase() ?? '';
  if (firstRingId.startsWith('sleeve_l')) return 'puffy_sleeve_L';
  if (firstRingId.startsWith('sleeve_r')) return 'puffy_sleeve_R';
  if (firstRingId.startsWith('skirt')) return 'editable_skirt';
  if (firstRingId.startsWith('collar')) return 'collar_band';
  if (firstRingId.startsWith('arm_l')) return 'arm_band_L';
  if (firstRingId.startsWith('arm_r')) return 'arm_band_R';
  if (firstRingId.startsWith('leg_l')) return 'leg_band_L';
  if (firstRingId.startsWith('leg_r')) return 'leg_band_R';
  if (firstRingId.startsWith('boot_l')) return 'boot_band_L';
  if (firstRingId.startsWith('boot_r')) return 'boot_band_R';
  return null;
}

export function getLayerSide(layer: WardrobeLayer): 'L' | 'R' | 'center' {
  const tpl = inferTemplateIdFromLayer(layer);
  if (tpl) {
    const meta = GARMENT_TEMPLATES.find((t) => t.id === tpl);
    if (meta) return meta.side;
  }
  const anchors = layer.rings?.rings.map((r) => r.anchor) ?? layer.anchors;
  const hasL = anchors.some((a) => a.endsWith('.L'));
  const hasR = anchors.some((a) => a.endsWith('.R'));
  if (hasL && !hasR) return 'L';
  if (hasR && !hasL) return 'R';
  return 'center';
}

export function findMirroredRingLayer(
  wardrobe: readonly WardrobeLayer[],
  layer: WardrobeLayer,
): WardrobeLayer | null {
  const side = getLayerSide(layer);
  if (side === 'center') return null;
  const otherSide = side === 'L' ? 'R' : 'L';
  const tpl = inferTemplateIdFromLayer(layer);
  const otherTpl = tpl ? (tpl.replace(`_${side}`, `_${otherSide}`) as GarmentTemplateId) : null;
  if (otherTpl) {
    const byTpl = wardrobe.find((w) => w.id !== layer.id && Boolean(w.rings) && inferTemplateIdFromLayer(w) === otherTpl);
    if (byTpl) return byTpl;
  }
  return wardrobe.find((w) => w.id !== layer.id && Boolean(w.rings) && getLayerSide(w) === otherSide) ?? null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function updateRingInSpec(
  spec: GarmentRingSpec,
  ringId: string,
  patch: Partial<Omit<GarmentRing, 'id' | 'points'>>,
): GarmentRingSpec {
  const nextRings = spec.rings.map((r) => {
    if (r.id !== ringId) return r;
    const merged: GarmentRing = {
      ...r,
      ...patch,
      distance: patch.distance !== undefined ? clamp(patch.distance, -0.5, 1.5) : r.distance,
      offsetU: patch.offsetU !== undefined ? clamp(patch.offsetU, -1, 1) : r.offsetU,
      offsetV: patch.offsetV !== undefined ? clamp(patch.offsetV, -1, 1) : r.offsetV,
      scaleU: patch.scaleU !== undefined ? clamp(patch.scaleU, 0.1, 6) : r.scaleU,
      scaleV: patch.scaleV !== undefined ? clamp(patch.scaleV, 0.1, 6) : r.scaleV,
      seamOrigin: patch.seamOrigin !== undefined ? Math.max(0, Math.min(r.points.length - 1, Math.round(patch.seamOrigin))) : r.seamOrigin,
      rotation: patch.rotation
        ? [
            clamp(patch.rotation[0], -180, 180),
            clamp(patch.rotation[1], -180, 180),
            clamp(patch.rotation[2], -180, 180),
          ]
        : r.rotation,
    };
    return merged;
  });
  return validateGarmentRingSpec({ ...spec, rings: nextRings });
}

export function updateRingPointInSpec(
  spec: GarmentRingSpec,
  ringId: string,
  pointId: string,
  patch: Partial<Pick<GarmentRingPoint, 'x' | 'y' | 'crease'>>,
): GarmentRingSpec {
  const clampedPatch: Partial<Pick<GarmentRingPoint, 'x' | 'y' | 'crease'>> = {
    ...patch,
    ...(patch.x !== undefined ? { x: clamp(patch.x, -4, 4) } : {}),
    ...(patch.y !== undefined ? { y: clamp(patch.y, -4, 4) } : {}),
  };
  return setGarmentRingPoint(spec, ringId, pointId, clampedPatch);
}

export function resetSingleRingInSpec(
  spec: GarmentRingSpec,
  ringId: string,
  baselineSpec: GarmentRingSpec,
): GarmentRingSpec {
  const baseline = baselineSpec.rings.find((r) => r.id === ringId);
  if (!baseline) {
    throw new Error(`Baseline ring "${ringId}" not found in template.`);
  }
  const nextRings = spec.rings.map((r) =>
    r.id === ringId
      ? {
          ...baseline,
          rotation: [...baseline.rotation] as [number, number, number],
          weights: baseline.weights ? baseline.weights.map((w) => ({ ...w })) : undefined,
          points: baseline.points.map((p) => ({ ...p })),
        }
      : r,
  );
  return validateGarmentRingSpec({ ...spec, rings: nextRings });
}

export function resetWholeTemplateSpec(templateId: GarmentTemplateId): GarmentRingSpec {
  return createTemplateRingSpec(templateId);
}

export interface GarmentRingValidationReport {
  valid: boolean;
  errors: string[];
  crossingRings: GarmentRingCrossingDiagnostic[];
  zeroAreaRings: string[];
}

export function diagnoseGarmentRingSpec(spec: GarmentRingSpec): GarmentRingValidationReport {
  const schemaCheck = GarmentRingSpecSchema.safeParse(spec);
  if (!schemaCheck.success) {
    return {
      valid: false,
      errors: schemaCheck.error.issues.map((i) => `${i.path.join('.') || 'spec'}: ${i.message}`),
      crossingRings: [],
      zeroAreaRings: [],
    };
  }
  const diag = inspectGarmentRingSpec(schemaCheck.data);
  const errors: string[] = [];
  for (const c of diag.crossingRings) {
    errors.push(`Ring "${c.ringId}" has self-intersecting edges (${c.edges.map((e) => `${e[0]}×${e[1]}`).join(', ')}).`);
  }
  for (const z of diag.zeroAreaRings) {
    errors.push(`Ring "${z}" has zero or degenerate area.`);
  }
  return {
    valid: diag.valid,
    errors,
    crossingRings: diag.crossingRings,
    zeroAreaRings: diag.zeroAreaRings,
  };
}

export interface WardrobeSaveCheck {
  valid: boolean;
  errors: Array<{ layerId: string; layerName: string; message: string }>;
}

export function canSaveWardrobe(wardrobe: readonly WardrobeLayer[]): WardrobeSaveCheck {
  const errors: WardrobeSaveCheck['errors'] = [];
  for (const layer of wardrobe) {
    if (!layer.rings) continue;
    const report = diagnoseGarmentRingSpec(layer.rings);
    if (!report.valid) {
      for (const message of report.errors) {
        errors.push({ layerId: layer.id, layerName: layer.name, message });
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export function cloneWardrobe(wardrobe: readonly WardrobeLayer[]): WardrobeLayer[] {
  return wardrobe.map((layer) => ({
    ...layer,
    anchors: [...layer.anchors],
    fit: { ...layer.fit },
    style: { ...layer.style },
    rings: layer.rings
      ? {
          ...layer.rings,
          rings: layer.rings.rings.map((r) => ({
            ...r,
            rotation: [...r.rotation] as [number, number, number],
            weights: r.weights ? r.weights.map((w) => ({ ...w })) : undefined,
            points: r.points.map((p) => ({ ...p })),
          })),
        }
      : undefined,
  }));
}

export interface WardrobeHistoryState {
  past: WardrobeLayer[][];
  future: WardrobeLayer[][];
  maxDepth: number;
}

export function createWardrobeHistory(maxDepth = 50): WardrobeHistoryState {
  return { past: [], future: [], maxDepth };
}

export function pushWardrobeHistory(
  history: WardrobeHistoryState,
  snapshot: readonly WardrobeLayer[],
): WardrobeHistoryState {
  const nextPast = [...history.past, cloneWardrobe(snapshot)];
  const trimmed = nextPast.length > history.maxDepth
    ? nextPast.slice(nextPast.length - history.maxDepth)
    : nextPast;
  return {
    ...history,
    past: trimmed,
    future: [],
  };
}

export function undoWardrobeHistory(
  history: WardrobeHistoryState,
  current: readonly WardrobeLayer[],
): { history: WardrobeHistoryState; snapshot: WardrobeLayer[] | null } {
  if (history.past.length === 0) {
    return { history, snapshot: null };
  }
  const previous = history.past[history.past.length - 1];
  const nextPast = history.past.slice(0, -1);
  return {
    history: {
      ...history,
      past: nextPast,
      future: [cloneWardrobe(current), ...history.future].slice(0, history.maxDepth),
    },
    snapshot: cloneWardrobe(previous),
  };
}

export function redoWardrobeHistory(
  history: WardrobeHistoryState,
  current: readonly WardrobeLayer[],
): { history: WardrobeHistoryState; snapshot: WardrobeLayer[] | null } {
  if (history.future.length === 0) {
    return { history, snapshot: null };
  }
  const next = history.future[0];
  const nextFuture = history.future.slice(1);
  return {
    history: {
      ...history,
      past: [...history.past, cloneWardrobe(current)].slice(-history.maxDepth),
      future: nextFuture,
    },
    snapshot: cloneWardrobe(next),
  };
}
