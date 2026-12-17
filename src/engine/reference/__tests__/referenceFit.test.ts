import { describe, expect, it } from 'vitest';
import { ProportionsSchema } from '../../schema/characterSchema';
import { fitReferenceViews, type ReferenceView } from '../index';
import { mapMediaPipePoseToCanonical } from '../poseDetector';

describe('reference fit proposals, uncertainty exclusion, and MediaPipe mapping', () => {
  it('proposes visible widths from front view while excluding unobserved depth and occluded landmarks', () => {
    const current = ProportionsSchema.parse({ torsoBulk: 1.12, armLength: 0.94 });
    const frontView: ReferenceView = {
      id: 'front-test',
      kind: 'front',
      bodyBox: { left: 0, top: 0, width: 200, height: 400 },
      widths: [
        { station: 0.91, halfWidth: 0.058, confidence: 0.85 },
        { station: 0.78, halfWidth: 0.132, confidence: 0.85 },
        { station: 0.66, halfWidth: 0.095, confidence: 0.80 },
        { station: 0.49, halfWidth: 0.088, confidence: 0.82 },
      ],
    };

    const proposal = fitReferenceViews([frontView], { currentProportions: current });
    expect(proposal.fields.shoulderWidth?.inferred).toBe(false);
    expect(proposal.fields.shoulderWidth?.value).toBeGreaterThan(1.05);
    expect(proposal.fields.hipWidth?.inferred).toBe(false);

    // Front-only torsoBulk depth is ambiguous and keeps editable default with explicit reason
    expect(proposal.fields.torsoBulk?.inferred).toBe(true);
    expect(proposal.fields.torsoBulk?.value).toBeCloseTo(1.12, 4);
    expect(proposal.fields.torsoBulk?.excludedReason).toBeTruthy();

    // Missing landmarks keep current editable armLength default
    expect(proposal.fields.armLength?.inferred).toBe(true);
    expect(proposal.fields.armLength?.value).toBeCloseTo(0.94, 4);
    expect(proposal.fields.armLength?.excludedReason).toBeTruthy();
  });

  it('refines depth when an optional side view is supplied and maps visible MediaPipe landmarks', () => {
    const mp = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
    mp[11] = { x: 0.62, y: 0.25, visibility: 0.95 }; // shoulder.L
    mp[12] = { x: 0.38, y: 0.25, visibility: 0.95 }; // shoulder.R
    mp[13] = { x: 0.68, y: 0.40, visibility: 0.90 }; // elbow.L
    mp[15] = { x: 0.72, y: 0.54, visibility: 0.88 }; // wrist.L
    mp[23] = { x: 0.58, y: 0.52, visibility: 0.92 }; // hip.L
    mp[24] = { x: 0.42, y: 0.52, visibility: 0.92 }; // hip.R
    // Leave knee/ankle occluded (visibility 0.1)

    const mapped = mapMediaPipePoseToCanonical(mp, 200, 400);
    expect(mapped.landmarks.chestCenter).toBeDefined();
    expect(mapped.landmarks['wrist.L']).toBeDefined();
    expect(mapped.landmarks['knee.L']).toBeUndefined();

    const front: ReferenceView = {
      id: 'front',
      kind: 'front',
      bodyBox: { left: 0, top: 0, width: 200, height: 400 },
      widths: [{ station: 0.66, halfWidth: 0.095, confidence: 0.85 }],
      landmarks: mapped.landmarks,
    };
    const side: ReferenceView = {
      id: 'side',
      kind: 'side',
      bodyBox: { left: 0, top: 0, width: 200, height: 400 },
      widths: [{ station: 0.66, halfWidth: 0.088, confidence: 0.82 }],
    };

    const proposal = fitReferenceViews([front, side]);
    expect(proposal.fields.torsoBulk?.inferred).toBe(false);
    expect(proposal.fields.torsoBulk?.observedBy).toEqual(['front', 'side']);
    expect(proposal.fields.torsoLength?.inferred).toBe(false);
    expect(proposal.fields.armLength?.inferred).toBe(false);
    expect(proposal.fields.legLength?.inferred).toBe(true);
    expect(proposal.fields.legLength?.excludedReason).toBeTruthy();
  });
});
