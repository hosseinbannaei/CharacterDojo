import { describe, expect, it } from 'vitest';
import { learnProportionPrior, type AuthorizedProportionExample } from '../learnPrior';

const example = (id: string, shoulderWidth: number, torsoLength = 1.1): AuthorizedProportionExample => ({
  id,
  proportions: { shoulderWidth, torsoLength },
  authorization: {
    authorized: true,
    revision: 'consent-2026-01',
    contentHash: 'sha256:' + id.toLowerCase().padEnd(64, 'a').slice(0, 64),
    provenance: 'synthetic test fixture; authorized for numerical prior learning',
  },
});

describe('learnProportionPrior', () => {
  it('uses a deterministic robust median and evaluates held-out error against neutral defaults', () => {
    const data = [
      example('a', 1.1), example('b', 1.12), example('c', 1.08),
      example('d', 1.11), example('e', 1.5),
    ];
    const result = learnProportionPrior(data);
    expect(result.prior.mean.shoulderWidth).toBeCloseTo(1.1);
    expect(result.trainingCount).toBe(4);
    expect(result.holdoutCount).toBe(1);
    expect(result.holdoutEvaluation.shoulderWidth?.learnedMae).toBeCloseTo(0.395);
    expect(result.holdoutEvaluation.shoulderWidth?.neutralMae).toBeCloseTo(0.5);
    expect(result.holdoutEvaluation.shoulderWidth?.improvement).toBeCloseTo(0.105);
    expect(learnProportionPrior([...data].reverse())).toEqual(result);
    expect(result.attestations).toHaveLength(5);
  });

  it('leaves fields absent when examples do not provide them', () => {
    const result = learnProportionPrior([example('a', 1), example('b', 1.1), example('c', 1.2)]);
    expect(result.prior.mean.shoulderWidth).toBeDefined();
    expect(result.prior.mean.weaponScale).toBeUndefined();
    expect(result.holdoutEvaluation.weaponScale).toBeUndefined();
  });

  it('requires authorization, revision, provenance, a content hash, and enough examples', () => {
    const items = [example('a', 1), example('b', 1), example('c', 1)];
    expect(() => learnProportionPrior(items.slice(0, 2))).toThrow(/at least three authorized examples/);
    expect(() => learnProportionPrior([{ ...items[0], authorization: { ...items[0].authorization, authorized: false as true } }, ...items.slice(1)])).toThrow(/explicit learning authorization/);
    expect(() => learnProportionPrior([{ ...items[0], authorization: { ...items[0].authorization, revision: '' } }, ...items.slice(1)])).toThrow(/revision/);
    expect(() => learnProportionPrior([{ ...items[0], authorization: { ...items[0].authorization, contentHash: 'not-a-hash' } }, ...items.slice(1)])).toThrow(/SHA-256/);
    expect(() => learnProportionPrior([{ ...items[0], authorization: { ...items[0].authorization, provenance: '' } }, ...items.slice(1)])).toThrow(/provenance/);
  });

  it('rejects duplicate ids and invalid proportions', () => {
    const items = [example('a', 1), example('b', 1.1), example('c', 1.2)];
    expect(() => learnProportionPrior([items[0], items[0], items[2]])).toThrow(/Duplicate example id/);
    expect(() => learnProportionPrior([example('a', 1), example('b', 1.1), { ...example('c', 1.2), proportions: { shoulderWidth: 9 } }])).toThrow(/Invalid shoulderWidth/);
  });
});
