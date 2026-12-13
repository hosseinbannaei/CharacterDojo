import { describe, expect, it } from 'vitest';
import { wrapCanonicalMesh, type TriangleMeshData } from './modelWrap';

const canonical: TriangleMeshData = {
  positions: [0,0,0, 1,0,0, 1,1,0, 0,1,0.04],
  indices: [0,1,2, 0,2,3],
};
const reference: TriangleMeshData = {
  positions: [3,1,-2, 5,1,-2, 5,3,-2, 3,3,-2],
  indices: [0,1,2, 0,2,3],
};
const landmarks = [
  { id:'ground', canonicalVertex:0, referencePoint:[3,1,-2] as [number,number,number], confidence:1 },
  { id:'left', canonicalVertex:1, referencePoint:[5,1,-2] as [number,number,number], confidence:1 },
  { id:'crown', canonicalVertex:2, referencePoint:[5,3,-2] as [number,number,number], confidence:1 },
];

describe('reviewed canonical mesh wrapping', () => {
  it('fits positive uniform scale and translation, projects, and reports anchor residuals', () => {
    const result = wrapCanonicalMesh(reference, canonical, landmarks, { smoothingIterations: 0 });
    expect(result.diagnostics.fitScale).toBeCloseTo(2, 6);
    result.diagnostics.fitTranslation.forEach((v, i) => expect(v).toBeCloseTo([3,1,-2][i], 6));
    expect(result.mesh.positions[11]).toBeCloseTo(0, 6);
    expect(result.diagnostics.coverage).toBe(1);
    expect(result.diagnostics.invertedFaces).toBe(0);
    expect(Object.values(result.diagnostics.anchorResiduals).every(v => v < 1e-6)).toBe(true);
    expect(result.mesh.indices).toEqual(canonical.indices);
  });

  it('pins reviewed anchors while smoothing nearby corrections', () => {
    const result = wrapCanonicalMesh(reference, canonical, landmarks, { smoothingIterations: 4, smoothingStrength: 0.4 });
    result.mesh.positions.slice(0,9).forEach((v, i) => expect(v).toBeCloseTo(canonical.positions[i], 6));
    expect(result.diagnostics.rmsDisplacement).toBeGreaterThan(0);
  });

  it('leaves vertices outside the distance gate unchanged and reports low coverage', () => {
    const far: TriangleMeshData = { positions: [30,0,0, 32,0,0, 32,2,0, 30,2,0], indices: [0,1,2,0,2,3] };
    const result = wrapCanonicalMesh(far, canonical, landmarks, { maxDistance: 0.05, maxDisplacement: 0.01 });
    expect(result.diagnostics.coverage).toBeLessThan(1);
    expect(result.diagnostics.warnings.some(w => w.includes('coverage'))).toBe(true);
    expect(result.mesh.positions.every(Number.isFinite)).toBe(true);
  });

  it('rejects malformed or insufficient reviewed correspondences', () => {
    expect(() => wrapCanonicalMesh(reference, canonical, landmarks.slice(0,2))).toThrow(/three reviewed/);
    expect(() => wrapCanonicalMesh(reference, { ...canonical, indices: [0,1,9] }, landmarks)).toThrow(/out of range/);
  });
});
