import { ProportionsSchema, type ProportionsConfig } from '../schema/characterSchema';
import type { ProportionPrior } from './index';

/** A caller must attest authorization for this exact, revisioned model snapshot. */
export interface AuthorizedProportionExample {
  id: string;
  proportions: Partial<ProportionsConfig>;
  authorization: {
    authorized: true;
    revision: string;
    /** SHA-256 hex digest of the authorized input/model revision. */
    contentHash: string;
    provenance: string;
  };
}

export interface PriorFieldEvaluation {
  count: number;
  learnedMae: number;
  neutralMae: number;
  improvement: number;
}

export interface LearnedPriorResult {
  prior: ProportionPrior;
  trainingCount: number;
  holdoutCount: number;
  /** Identifiers and attestation metadata only; no model payloads are retained. */
  attestations: Array<{ id: string; revision: string; contentHash: string; provenance: string }>;
  holdoutEvaluation: Partial<Record<keyof ProportionsConfig, PriorFieldEvaluation>>;
}

const DEFAULTS = ProportionsSchema.parse({});
const FIELD_KEYS = Object.keys(ProportionsSchema.shape) as Array<keyof ProportionsConfig>;
const HASH_RE = /^(?:sha256:)?[a-f0-9]{64}$/i;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function validateExamples(examples: AuthorizedProportionExample[]): void {
  if (!Array.isArray(examples) || examples.length < 3) {
    throw new Error('Prior learning requires at least three authorized examples for a holdout evaluation.');
  }
  const ids = new Set<string>();
  for (const example of examples) {
    if (!example || typeof example.id !== 'string' || !example.id.trim()) throw new Error('Every example needs a stable, non-empty id.');
    if (ids.has(example.id)) throw new Error(`Duplicate example id: ${example.id}`);
    ids.add(example.id);
    const auth = example.authorization;
    if (auth?.authorized !== true) throw new Error(`Example ${example.id} lacks explicit learning authorization.`);
    if (!auth.revision?.trim()) throw new Error(`Example ${example.id} lacks an authorization revision.`);
    if (!HASH_RE.test(auth.contentHash ?? '')) throw new Error(`Example ${example.id} needs a SHA-256 content hash.`);
    if (!auth.provenance?.trim()) throw new Error(`Example ${example.id} lacks provenance.`);
    if (!example.proportions || typeof example.proportions !== 'object') throw new Error(`Example ${example.id} has no proportions.`);
    for (const [key, value] of Object.entries(example.proportions)) {
      if (!FIELD_KEYS.includes(key as keyof ProportionsConfig)) throw new Error(`Unknown proportion field "${key}" in ${example.id}.`);
      const fieldSchema = ProportionsSchema.shape[key as keyof ProportionsConfig];
      if (typeof value !== 'number' || !Number.isFinite(value) || !fieldSchema.safeParse(value).success) {
        throw new Error(`Invalid ${key} value in ${example.id}.`);
      }
    }
  }
}

/**
 * Learns a deterministic per-field median prior from expressly authorized examples.
 * Examples are sorted by stable id; every fifth item (or the last item for small sets)
 * is held out. Input payloads are used in memory only and are never loaded or uploaded.
 */
export function learnProportionPrior(examples: AuthorizedProportionExample[]): LearnedPriorResult {
  validateExamples(examples);
  const ordered = [...examples].sort((a, b) => a.id.localeCompare(b.id));
  const holdoutIndexes = new Set<number>();
  for (let i = 4; i < ordered.length; i += 5) holdoutIndexes.add(i);
  if (!holdoutIndexes.size) holdoutIndexes.add(ordered.length - 1);
  const training = ordered.filter((_, i) => !holdoutIndexes.has(i));
  const holdout = ordered.filter((_, i) => holdoutIndexes.has(i));

  const mean: Partial<ProportionsConfig> = {};
  const trainCountByField = new Map<keyof ProportionsConfig, number>();
  for (const key of FIELD_KEYS) {
    const values = training
      .map((example) => example.proportions[key])
      .filter((value): value is number => typeof value === 'number');
    if (!values.length) continue;
    mean[key] = median(values);
    trainCountByField.set(key, values.length);
  }

  const holdoutEvaluation: LearnedPriorResult['holdoutEvaluation'] = {};
  for (const key of FIELD_KEYS) {
    const estimate = mean[key];
    if (typeof estimate !== 'number') continue;
    const actuals = holdout
      .map((example) => example.proportions[key])
      .filter((value): value is number => typeof value === 'number');
    if (!actuals.length) continue;
    const learnedMae = actuals.reduce((sum, value) => sum + Math.abs(value - estimate), 0) / actuals.length;
    const neutralMae = actuals.reduce((sum, value) => sum + Math.abs(value - DEFAULTS[key]), 0) / actuals.length;
    holdoutEvaluation[key] = {
      count: actuals.length,
      learnedMae,
      neutralMae,
      improvement: neutralMae - learnedMae,
    };
  }

  const trainedFields = [...trainCountByField.values()];
  const averageCount = trainedFields.length
    ? trainedFields.reduce((sum, count) => sum + count, 0) / trainedFields.length
    : 0;
  const strength = averageCount / (averageCount + 3);
  const revisions = [...new Set(ordered.map((example) => example.authorization.revision))].sort();
  return {
    prior: {
      version: 'authorized-model-median-v1',
      mean,
      strength,
      source: `Authorized model proportions; revisions ${revisions.join(', ')}`,
    },
    trainingCount: training.length,
    holdoutCount: holdout.length,
    attestations: ordered.map((example) => ({
      id: example.id,
      revision: example.authorization.revision,
      contentHash: example.authorization.contentHash,
      provenance: example.authorization.provenance,
    })),
    holdoutEvaluation,
  };
}
