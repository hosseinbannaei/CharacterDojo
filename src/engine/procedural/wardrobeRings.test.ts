import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createRegularHumanPreset } from '../body/starters';
import { resolveBodyRegionFrames } from '../body/frames';
import {
  GarmentRingSpecSchema,
  WardrobeLayerSchema,
  type WardrobeLayer,
} from '../schema/characterSchema';
import {
  compileRingGarmentPart,
  createCustomSkirtRingSpec,
  createEllipseRingPoints,
  createFittedBandRingSpec,
  createPuffySleeveRingSpec,
  insertGarmentRing,
  insertGarmentRingPoint,
  inspectGarmentRingSpec,
  removeGarmentRing,
  removeGarmentRingPoint,
  resampleRingPoints,
  resolveRingControlPointWorldPosition,
  setGarmentRingPoint,
  worldPointToRingLocal,
} from './wardrobeRings';

function expectFiniteAttributes(geom: THREE.BufferGeometry): void {
  for (const name of ['position', 'normal', 'uv', 'skinWeight']) {
    const attr = geom.getAttribute(name) as THREE.BufferAttribute;
    expect(attr, `missing attribute ${name}`).toBeDefined();
    for (let i = 0; i < attr.array.length; i++) {
      expect(Number.isFinite(attr.array[i]), `${name}[${i}] not finite`).toBe(true);
    }
  }
  const sw = geom.getAttribute('skinWeight') as THREE.BufferAttribute;
  for (let i = 0; i < sw.count; i++) {
    const sum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
    expect(sum).toBeCloseTo(1, 4);
  }
}

describe('garment ring data model and runtime geometry', () => {
  it('roundtrips versioned ring specs and rejects unsupported future versions or unknown fields', () => {
    const spec = createPuffySleeveRingSpec('L');
    const parsed = GarmentRingSpecSchema.parse(JSON.parse(JSON.stringify(spec)));
    expect(parsed).toEqual(spec);

    // Unsupported future version must be rejected, not stripped
    expect(() =>
      GarmentRingSpecSchema.parse({ ...spec, version: 2 }),
    ).toThrow();

    // Unknown field must be rejected by .strict()
    expect(() =>
      GarmentRingSpecSchema.parse({ ...spec, futureField: true }),
    ).toThrow();

    // Legacy wardrobe layer without rings remains valid and strict
    const legacy = WardrobeLayerSchema.parse({
      id: 'legacy_top',
      name: 'Legacy Top',
      kind: 'fitted_top',
      anchors: ['chest', 'waist'],
    });
    expect(legacy.rings).toBeUndefined();
    expect(() =>
      WardrobeLayerSchema.parse({
        id: 'legacy_bad',
        name: 'Bad',
        kind: 'fitted_top',
        anchors: ['chest'],
        extra: 1,
      }),
    ).toThrow();
  });

  it('inserts and removes rings and points while interpolating surface, UV, and skin weights', () => {
    const base = createPuffySleeveRingSpec('L', { sides: 8 });
    const withRing = insertGarmentRing(base, 'sleeve_L_cap', { id: 'sleeve_L_upper_mid', t: 0.5 });
    expect(withRing.rings.map((r) => r.id)).toEqual([
      'sleeve_L_cap',
      'sleeve_L_upper_mid',
      'sleeve_L_puff_mid',
      'sleeve_L_cuff',
    ]);
    const ins = withRing.rings[1];
    expect(ins.uCoord).toBeCloseTo(0.26, 4);
    expect(ins.scaleU).toBeCloseTo((base.rings[0].scaleU + base.rings[1].scaleU) * 0.5, 4);
    const wSum = ins.weights!.reduce((acc, w) => acc + w.weight, 0);
    expect(wSum).toBeCloseTo(1, 5);
    expect(ins.weights!.some((w) => w.bone === 'upperArm.L')).toBe(true);
    expect(ins.weights!.some((w) => w.bone === 'lowerArm.L')).toBe(true);

    const removed = removeGarmentRing(withRing, 'sleeve_L_upper_mid');
    expect(removed.rings.map((r) => r.id)).toEqual(base.rings.map((r) => r.id));

    const firstPtId = base.rings[0].points[0].id;
    const withPt = insertGarmentRingPoint(base, 'sleeve_L_cap', firstPtId, { id: 'cap_extra', t: 0.5, crease: true });
    expect(withPt.rings[0].points.length).toBe(9);
    const withoutPt = removeGarmentRingPoint(withPt, 'sleeve_L_cap', 'cap_extra');
    expect(withoutPt.rings[0].points.length).toBe(8);

    const edited = setGarmentRingPoint(base, 'sleeve_L_puff_mid', base.rings[1].points[0].id, { x: 1.8, crease: true });
    expect(edited.rings[1].points[0].x).toBeCloseTo(1.8, 5);
    expect(edited.rings[1].points[0].crease).toBe(true);
  });

  it('resamples closed perimeters while preserving source contour when counts match', () => {
    const src = createEllipseRingPoints(6, 1.2, 0.8, 's');
    const same = resampleRingPoints(src, 6);
    expect(same).toEqual(src);

    const resampled = resampleRingPoints(src, 12, 'r');
    expect(resampled.length).toBe(12);
    for (const pt of resampled) {
      expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true);
    }
  });

  it('diagnoses self-intersecting (crossing) and zero-area rings', () => {
    const bowtie = {
      version: 1 as const,
      creaseAngleDeg: 36,
      closeStart: false,
      closeEnd: false,
      rings: [
        {
          id: 'cross_ring',
          anchor: 'waist',
          distance: 0.2,
          offsetU: 0,
          offsetV: 0,
          rotation: [0, 0, 0] as [number, number, number],
          scaleU: 1,
          scaleV: 1,
          seamOrigin: 0,
          points: [
            { id: 'p0', x: -1, y: -1, crease: false },
            { id: 'p1', x: 1, y: 1, crease: false },
            { id: 'p2', x: 1, y: -1, crease: false },
            { id: 'p3', x: -1, y: 1, crease: false },
          ],
        },
        {
          id: 'zero_ring',
          anchor: 'waist',
          distance: 0.5,
          offsetU: 0,
          offsetV: 0,
          rotation: [0, 0, 0] as [number, number, number],
          scaleU: 1,
          scaleV: 1,
          seamOrigin: 0,
          points: [
            { id: 'q0', x: 0, y: 0, crease: false },
            { id: 'q1', x: 0.5, y: 0, crease: false },
            { id: 'q2', x: 1, y: 0, crease: false },
          ],
        },
      ],
    };

    const diag = inspectGarmentRingSpec(bowtie);
    expect(diag.valid).toBe(false);
    expect(diag.crossingRings.some((c) => c.ringId === 'cross_ring')).toBe(true);
    expect(diag.zeroAreaRings).toContain('zero_ring');
  });

  it('compiles watertight asymmetric puffy sleeve, custom skirt volume, and fitted bands from host frames', () => {
    const human = createRegularHumanPreset();
    const frames = resolveBodyRegionFrames(human.proportions, human.proceduralBody.profile);

    const cases: Array<{ id: string; spec: ReturnType<typeof createPuffySleeveRingSpec> }> = [
      { id: 'puffy_sleeve_L', spec: createPuffySleeveRingSpec('L') },
      { id: 'custom_skirt', spec: createCustomSkirtRingSpec() },
      { id: 'collar_band', spec: createFittedBandRingSpec('neck', { startT: 0.1, endT: 0.65, radialScale: 1.08 }) },
      { id: 'leg_band', spec: createFittedBandRingSpec('upperLeg.L', { startT: 0.25, endT: 0.55, radialScale: 1.06 }) },
      { id: 'arm_band', spec: createFittedBandRingSpec('lowerArm.L', { startT: 0.3, endT: 0.65, radialScale: 1.05 }) },
      { id: 'arm_band_R', spec: createFittedBandRingSpec('lowerArm.R', { startT: 0.3, endT: 0.65, radialScale: 1.05 }) },
      { id: 'upper_arm_L', spec: createFittedBandRingSpec('upperArm.L', { startT: 0.25, endT: 0.65, radialScale: 1.05 }) },
      { id: 'upper_arm_R', spec: createFittedBandRingSpec('upperArm.R', { startT: 0.25, endT: 0.65, radialScale: 1.05 }) },
      { id: 'pelvis_band', spec: createFittedBandRingSpec('pelvis', { startT: 0.2, endT: 0.7, radialScale: 1.05 }) },
      { id: 'leg_band_R', spec: createFittedBandRingSpec('upperLeg.R', { startT: 0.25, endT: 0.55, radialScale: 1.06 }) },
      { id: 'boot_band', spec: createFittedBandRingSpec('lowerLeg.L', { startT: 0.45, endT: 0.95, radialScale: 1.12 }) },
    ];

    for (const entry of cases) {
      const layer: WardrobeLayer = WardrobeLayerSchema.parse({
        id: entry.id,
        name: entry.id,
        kind: 'ring_garment',
        anchors: [...new Set(entry.spec.rings.map((r) => r.anchor))],
        visible: true,
        fit: { clearance: 0.006, thickness: 0.006 },
        style: { primaryColor: '#e6dfd5', secondaryColor: '#b9ac99', motif: 'solid', motifScale: 6 },
        rings: entry.spec,
      });
      const part = compileRingGarmentPart(layer, frames, {});
      try {
        expect(part.diagnostics.triangleCount, entry.id).toBeGreaterThan(0);
        expect(part.diagnostics.unpairedEdges, entry.id).toBe(0);
        expect(part.diagnostics.signedVolume, entry.id).toBeGreaterThan(0);
        expect(part.diagnostics.crossingRings, entry.id).toHaveLength(0);
        expect(part.diagnostics.zeroAreaRings, entry.id).toHaveLength(0);
        expectFiniteAttributes(part.geometry);
      } finally {
        part.geometry.dispose();
      }
    }
  });

  it('caps ends when closeStart/closeEnd are enabled and honors crease flags', () => {
    const human = createRegularHumanPreset();
    const frames = resolveBodyRegionFrames(human.proportions, human.proceduralBody.profile);
    const openSpec = createFittedBandRingSpec('lowerArm.L', { startT: 0.2, endT: 0.8, sides: 8 });
    const closedSpec = {
      ...openSpec,
      closeStart: true,
      closeEnd: true,
      rings: openSpec.rings.map((r) => ({
        ...r,
        points: r.points.map((p, idx) => (idx === 0 ? { ...p, crease: true } : p)),
      })),
    };

    const openLayer = WardrobeLayerSchema.parse({
      id: 'band_open',
      name: 'band_open',
      kind: 'ring_garment',
      anchors: ['lowerArm.L'],
      visible: true,
      fit: { clearance: 0.006, thickness: 0.006 },
      style: { primaryColor: '#e6dfd5', secondaryColor: '#b9ac99', motif: 'solid', motifScale: 6 },
      rings: openSpec,
    });
    const closedLayer = WardrobeLayerSchema.parse({
      id: 'band_closed',
      name: 'band_closed',
      kind: 'ring_garment',
      anchors: ['lowerArm.L'],
      visible: true,
      fit: { clearance: 0.006, thickness: 0.006 },
      style: { primaryColor: '#e6dfd5', secondaryColor: '#b9ac99', motif: 'solid', motifScale: 6 },
      rings: closedSpec,
    });

    const openPart = compileRingGarmentPart(openLayer, frames, {});
    const closedPart = compileRingGarmentPart(closedLayer, frames, {});
    try {
      expect(openPart.diagnostics.unpairedEdges).toBe(0);
      expect(closedPart.diagnostics.unpairedEdges).toBe(0);
      expect(closedPart.diagnostics.signedVolume).toBeGreaterThan(0);
      // Capped shell fans replace rim strips with 2xN triangles per end (no rim quad strip)
      expect(closedPart.diagnostics.triangleCount).toBe(openPart.diagnostics.triangleCount);
      expectFiniteAttributes(closedPart.geometry);
    } finally {
      openPart.geometry.dispose();
      closedPart.geometry.dispose();
    }
  });

  it('roundtrips world-to-local ring point mapping with non-zero rotation, offset, scale, and outset', () => {
    const human = createRegularHumanPreset();
    const frames = resolveBodyRegionFrames(human.proportions, human.proceduralBody.profile);
    const frame = frames['lowerArm.L'];
    const baseSpec = createPuffySleeveRingSpec('L', { sides: 8 });
    const ring = {
      ...baseSpec.rings[1],
      offsetU: 0.15,
      offsetV: -0.1,
      scaleU: 1.75,
      scaleV: 1.25,
      rotation: [18, -27, 12] as [number, number, number],
    };
    const radialOutset = 0.014;
    for (const pt of ring.points) {
      const world = resolveRingControlPointWorldPosition(ring, pt, frame, radialOutset);
      const local = worldPointToRingLocal(world, ring, frame, radialOutset);
      expect(local.x).toBeCloseTo(pt.x, 4);
      expect(local.y).toBeCloseTo(pt.y, 4);
    }
  });

  it('extrapolates negative ring distances axially, welds shared ring skin weights, and wraps seam UVs to 1', () => {
    const human = createRegularHumanPreset();
    const frames = resolveBodyRegionFrames(human.proportions, human.proceduralBody.profile);
    const skirtSpec = createCustomSkirtRingSpec();
    const pelvisFrame = frames.pelvis;
    const hemRing = skirtSpec.rings.find((r) => r.id === 'skirt_hem')!;
    expect(hemRing.distance).toBeLessThan(0);

    const hemWorld = resolveRingControlPointWorldPosition(hemRing, { x: 0, y: 0 }, pelvisFrame, 0);
    // Pelvis goes upward (+Y), so negative distance must sit strictly below frame.start[1]
    expect(hemWorld[1]).toBeLessThan(pelvisFrame.start[1] - 0.01);
    const hemLocal = worldPointToRingLocal(hemWorld, hemRing, pelvisFrame, 0);
    expect(hemLocal.x).toBeCloseTo(0, 4);
    expect(hemLocal.y).toBeCloseTo(0, 4);

    // Compile puffy sleeve (multi-bone across elbow) and verify coincident vertices share identical weights
    const sleeveSpec = createPuffySleeveRingSpec('L', { sides: 8 });
    const layer = WardrobeLayerSchema.parse({
      id: 'puffy_weld_check',
      name: 'puffy_weld_check',
      kind: 'ring_garment',
      anchors: [...new Set(sleeveSpec.rings.map((r) => r.anchor))],
      visible: true,
      fit: { clearance: 0.006, thickness: 0.006 },
      style: { primaryColor: '#e6dfd5', secondaryColor: '#b9ac99', motif: 'solid', motifScale: 6 },
      rings: sleeveSpec,
    });
    const part = compileRingGarmentPart(layer, frames, {});
    try {
      const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute;
      const si = part.geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
      const sw = part.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
      const uv = part.geometry.getAttribute('uv') as THREE.BufferAttribute;

      const byPos = new Map<string, string>();
      let sawMaxUOne = false;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(uv.getX(i) - 1) < 1e-6) sawMaxUOne = true;
        const key = `${pos.getX(i).toFixed(5)},${pos.getY(i).toFixed(5)},${pos.getZ(i).toFixed(5)}`;
        const pairs: Array<[number, number]> = [];
        for (let j = 0; j < 4; j++) {
          const w = sw.getComponent(i, j);
          if (w > 1e-6) pairs.push([si.getComponent(i, j), w]);
        }
        pairs.sort((a, b) => a[0] - b[0]);
        const sig = pairs.map(([b, w]) => `${b}:${w.toFixed(4)}`).join('|');
        const prev = byPos.get(key);
        if (prev !== undefined) {
          expect(sig, `mismatched weights at coincident vertex ${key}`).toBe(prev);
        } else {
          byPos.set(key, sig);
        }
      }
      expect(sawMaxUOne).toBe(true);
    } finally {
      part.geometry.dispose();
    }
  });
});
