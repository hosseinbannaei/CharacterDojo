import { ProportionsSchema, type ProportionsConfig } from '../schema/characterSchema';

/** Offline, deterministic authoring contracts. Image coordinates are normalized to the reviewed body box. */
export type ReferenceViewKind = 'front' | 'side' | 'rear';
export type CanonicalLandmark =
  | 'ground' | 'hips' | 'navel' | 'chestCenter' | 'shoulderTip.L' | 'shoulderTip.R'
  | 'elbow.L' | 'elbow.R' | 'wrist.L' | 'wrist.R' | 'hipJoint.L' | 'hipJoint.R'
  | 'knee.L' | 'knee.R' | 'ankle.L' | 'ankle.R' | 'crown' | 'chin' | 'facePlane.L' | 'facePlane.R';
export interface ReferencePoint { x: number; y: number; confidence: number; }
export interface ReferenceView {
  id: string;
  kind: ReferenceViewKind;
  /** Pixel coordinates and body-box bounds, allowing projection residuals in normalized units. */
  bodyBox: { left: number; top: number; width: number; height: number };
  landmarks?: Partial<Record<CanonicalLandmark, ReferencePoint>>;
  /** Reviewed silhouette half-width divided by body-box height at named normalized stations. */
  widths?: Array<{ station: number; halfWidth: number; confidence: number }>;
  calibratedHeightMeters?: number;
}
export interface FitField {
  value: number;
  confidence: number;
  observedBy: string[];
  residual: number;
  inferred: boolean;
  excludedReason?: string;
}
export interface ReferenceFitProposal {
  version: 1;
  proportions: ProportionsConfig;
  fields: Partial<Record<keyof ProportionsConfig, FitField>>;
  landmarks: Partial<Record<CanonicalLandmark, { position: [number, number, number]; confidence: number; observedBy: string[]; residual: number }>>;
  warnings: string[];
  sourceKind: 'image' | 'generated-image' | 'model' | 'manual';
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const median = (values: number[]) => { const a = [...values].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };

/** Transparent empirical prior. Values are ratios; no source assets or learned model are bundled. */
export interface ProportionPrior { version: string; mean: Partial<ProportionsConfig>; strength: number; source: string; }
export const NEUTRAL_PRIOR: ProportionPrior = Object.freeze({
  version: 'neutral-v1', mean: {}, strength: 0.08, source: 'Schema defaults; no external training data',
});

/**
 * Fits reviewed width ratios from front/rear silhouette stations. The station ranges below are
 * deliberately simple and inspectable; side views constrain depth only where reviewed widths exist.
 * Unsupported dimensions remain at the selected prior and are marked inferred.
 */
export function fitReferenceViews(
  views: ReferenceView[],
  options: {
    prior?: ProportionPrior;
    currentProportions?: ProportionsConfig;
    sourceKind?: ReferenceFitProposal['sourceKind'];
    allowAsymmetry?: boolean;
  } = {},
): ReferenceFitProposal {
  const prior = options.prior ?? NEUTRAL_PRIOR;
  const defaults = options.currentProportions ? { ...options.currentProportions } : ProportionsSchema.parse({});
  const warnings: string[] = [];
  const valid = views.filter(v => v.bodyBox.width > 0 && v.bodyBox.height > 0);
  if (valid.length !== views.length) warnings.push('Invalid or empty body boxes were ignored.');
  const front = valid.filter(v => v.kind === 'front' || v.kind === 'rear');
  const side = valid.filter(v => v.kind === 'side');
  if (!front.length) warnings.push('No front or rear view: lateral dimensions remain at their prior.');
  if (!side.length) warnings.push('Depth is unobserved and remains at the selected prior.');

  const fields: ReferenceFitProposal['fields'] = {};
  const proportions = { ...defaults };
  const specs: Array<{ key: keyof ProportionsConfig; min: number; max: number; station: number; factor: number }> = [
    { key: 'shoulderWidth', min: .75, max: 1.5, station: .78, factor: 1 },
    { key: 'hipWidth', min: .75, max: 1.5, station: .49, factor: 1 },
    { key: 'torsoBulk', min: .65, max: 1.7, station: .66, factor: 1 },
    { key: 'headScale', min: .7, max: 1.5, station: .91, factor: 1 },
    { key: 'armThickness', min: .55, max: 1.8, station: .65, factor: 1 },
    { key: 'legThickness', min: .55, max: 1.8, station: .28, factor: 1 },
  ];
  for (const spec of specs) {
    const observations: Array<{ value: number; weight: number; id: string }> = [];
    const viewsForField = spec.key === 'armThickness' || spec.key === 'legThickness'
      ? [...front, ...side]
      : spec.key === 'torsoBulk' && side.length
        ? [...front, ...side]
        : front;
    for (const view of viewsForField) for (const width of view.widths ?? []) {
      if (Math.abs(width.station - spec.station) < .035 && width.halfWidth > 0 && Number.isFinite(width.halfWidth)) {
        const baseline = spec.key === 'shoulderWidth' ? .115 : spec.key === 'hipWidth' ? .075 : spec.key === 'headScale' ? .055 : spec.key === 'armThickness' ? .032 : spec.key === 'legThickness' ? .043 : .085;
        observations.push({ value: width.halfWidth / baseline * spec.factor, weight: clamp01(width.confidence), id: view.id });
      }
    }
    if (observations.length) {
      const center = median(observations.map(o => o.value));
      const weighted = observations.reduce((a, o) => a + clamp(o.value, center * .65, center * 1.35) * o.weight, 0);
      const weight = observations.reduce((a, o) => a + o.weight, 0);
      const raw = weight ? weighted / weight : center;
      const bounded = clamp(raw, spec.min, spec.max);
      const residual = Math.sqrt(observations.reduce((a, o) => a + o.weight * (o.value - bounded) ** 2, 0) / Math.max(weight, 1e-6));
      const confidence = clamp01(weight / observations.length / (1 + residual));
      // If torsoBulk only saw a front silhouette (no side view), treat depth as ambiguous/uncertain
      const frontOnlyDepth = spec.key === 'torsoBulk' && !side.length;
      proportions[spec.key] = frontOnlyDepth ? (prior.mean[spec.key] ?? defaults[spec.key]) : bounded;
      fields[spec.key] = frontOnlyDepth
        ? {
            value: proportions[spec.key],
            confidence: Math.min(0.45, confidence),
            observedBy: [...new Set(observations.map(o => o.id))].sort(),
            residual,
            inferred: true,
            excludedReason: 'Torso depth is ambiguous without a side view; kept at editable default.',
          }
        : {
            value: bounded,
            confidence,
            observedBy: [...new Set(observations.map(o => o.id))].sort(),
            residual,
            inferred: false,
          };
      if (!frontOnlyDepth && Math.abs(raw - bounded) > .001) warnings.push(`${spec.key} exceeded schema limits and was clamped; unclamped estimate ${raw.toFixed(3)}.`);
    } else {
      const value = prior.mean[spec.key] ?? defaults[spec.key];
      proportions[spec.key] = value;
      fields[spec.key] = {
        value,
        confidence: 0,
        observedBy: [],
        residual: 0,
        inferred: true,
        excludedReason: 'No credible silhouette cue at this station; kept at editable default.',
      };
    }
  }
  // Convert reviewed image points to canonical Y-up coordinates. Front/rear constrain X, side constrains Z.
  const grouped = new Map<CanonicalLandmark, Array<{ x?: number; z?: number; y: number; conf: number; view: string }>>();
  for (const view of valid) for (const [name, point] of Object.entries(view.landmarks ?? {}) as Array<[CanonicalLandmark, ReferencePoint]>) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !view.bodyBox.height) continue;
    const scale = view.calibratedHeightMeters ? view.calibratedHeightMeters : 1.82;
    const row = { x: view.kind === 'side' ? undefined : ((point.x - view.bodyBox.left) / view.bodyBox.width - .5) * scale,
      z: view.kind === 'side' ? (.5 - (point.x - view.bodyBox.left) / view.bodyBox.width) * scale : undefined,
      y: (1 - (point.y - view.bodyBox.top) / view.bodyBox.height) * scale, conf: clamp01(point.confidence), view: view.id };
    grouped.set(name, [...(grouped.get(name) ?? []), row]);
  }
  const landmarks: ReferenceFitProposal['landmarks'] = {};
  for (const [name, rows] of grouped) {
    const avg = (axis: 'x' | 'y' | 'z') => { const a = rows.filter(r => r[axis] !== undefined); const w = a.reduce((s,r)=>s+r.conf,0); return w ? a.reduce((s,r)=>s+(r[axis] as number)*r.conf,0)/w : undefined; };
    const xs=rows.map(r=>r.x).filter((n):n is number=>n!==undefined), zs=rows.map(r=>r.z).filter((n):n is number=>n!==undefined);
    const residual=Math.sqrt((xs.length?xs.reduce((s,n)=>s+(n-(avg('x')??n))**2,0):0)+(zs.length?zs.reduce((s,n)=>s+(n-(avg('z')??n))**2,0):0))/Math.max(1,Math.sqrt(xs.length+zs.length));
    landmarks[name]={position:[avg('x')??0, avg('y')??0, avg('z')??0],confidence:rows.reduce((s,r)=>s+r.conf,0)/rows.length,observedBy:[...new Set(rows.map(r=>r.view))].sort(),residual};
  }

  // Landmark-driven length proposals (only when visible endpoints have sufficient confidence >= 0.55)
  const dist2D = (a: CanonicalLandmark, b: CanonicalLandmark) => {
    const la = landmarks[a];
    const lb = landmarks[b];
    if (!la || !lb || la.confidence < 0.55 || lb.confidence < 0.55) return null;
    const dy = la.position[1] - lb.position[1];
    const dx = la.position[0] - lb.position[0];
    return { dist: Math.hypot(dx, dy), conf: Math.min(la.confidence, lb.confidence), obs: [...new Set([...la.observedBy, ...lb.observedBy])] };
  };

  const torsoObs = dist2D('chestCenter', 'hips');
  if (torsoObs && torsoObs.dist > 0.15) {
    const val = clamp(torsoObs.dist / 0.42, 0.7, 1.45);
    proportions.torsoLength = val;
    fields.torsoLength = { value: val, confidence: torsoObs.conf, observedBy: torsoObs.obs, residual: 0, inferred: false };
  } else {
    fields.torsoLength = {
      value: defaults.torsoLength,
      confidence: 0,
      observedBy: [],
      residual: 0,
      inferred: true,
      excludedReason: 'Torso endpoints (chest/hips) not confidently detected; kept at editable default.',
    };
  }

  const armL = dist2D('shoulderTip.L', 'elbow.L');
  const foreL = dist2D('elbow.L', 'wrist.L');
  if (armL && foreL) {
    const val = clamp((armL.dist + foreL.dist) / 0.49, 0.7, 1.5);
    proportions.armLength = val;
    fields.armLength = { value: val, confidence: Math.min(armL.conf, foreL.conf), observedBy: armL.obs, residual: 0, inferred: false };
  } else {
    fields.armLength = {
      value: defaults.armLength,
      confidence: 0,
      observedBy: [],
      residual: 0,
      inferred: true,
      excludedReason: 'Arm landmarks occluded or foreshortened; kept at editable default.',
    };
  }

  const thighL = dist2D('hipJoint.L', 'knee.L');
  const shinL = dist2D('knee.L', 'ankle.L');
  if (thighL && shinL) {
    const val = clamp((thighL.dist + shinL.dist) / 0.87, 0.7, 1.5);
    proportions.legLength = val;
    fields.legLength = { value: val, confidence: Math.min(thighL.conf, shinL.conf), observedBy: thighL.obs, residual: 0, inferred: false };
  } else {
    fields.legLength = {
      value: defaults.legLength,
      confidence: 0,
      observedBy: [],
      residual: 0,
      inferred: true,
      excludedReason: 'Leg landmarks occluded or unavailable; kept at editable default.',
    };
  }

  if (valid.length === 1) warnings.push('A single view cannot establish unique 3D shape; unconstrained dimensions remain inferred.');
  return { version: 1, proportions, fields, landmarks, warnings: [...new Set(warnings)], sourceKind: options.sourceKind ?? 'image' };
}

/** Checked semantic landmark remapping for offline model wrapping; null explicitly records unavailable mapping. */
export function mapModelLandmarks<T extends string>(mapping: Partial<Record<CanonicalLandmark, T | null>>): Record<CanonicalLandmark, T | null> {
  const ids: CanonicalLandmark[] = ['ground','hips','navel','chestCenter','shoulderTip.L','shoulderTip.R','elbow.L','elbow.R','wrist.L','wrist.R','hipJoint.L','hipJoint.R','knee.L','knee.R','ankle.L','ankle.R','crown','chin','facePlane.L','facePlane.R'];
  return Object.fromEntries(ids.map(id => [id, mapping[id] ?? null])) as Record<CanonicalLandmark, T | null>;
}
