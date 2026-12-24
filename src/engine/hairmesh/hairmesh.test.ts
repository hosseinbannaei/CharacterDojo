import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  buildFittedScalpCapGeometry,
  cloneProject,
  compileHairMeshProject,
  createVesperBobHairMeshProject,
  extrudeWallToVolumeLock,
  HairMeshProjectSchema,
  resampleEven,
} from './index';

describe('Clean-room HairMesh engine', () => {
  it('resamples polylines to evenly spaced arc-length stations', () => {
    const pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.1, 0),
      new THREE.Vector3(0, 1.0, 0),
    ];
    const even = resampleEven(pts, 4);
    expect(even.length).toBe(5);
    for (let i = 1; i < even.length; i++) {
      expect(even[i].distanceTo(even[i - 1])).toBeCloseTo(0.25, 4);
    }
  });

  it('compiles the Vesper Bob preset cleanly with zero diagnostics and finite normals', () => {
    const raw = createVesperBobHairMeshProject();
    const parsed = HairMeshProjectSchema.parse(JSON.parse(JSON.stringify(raw)));
    const result = compileHairMeshProject(parsed);

    expect(result.diagnostics).toEqual([]);
    expect(result.groups.length).toBeGreaterThanOrEqual(2);
    expect(result.totalQuads).toBeGreaterThan(200);
    expect(result.totalTris).toBeGreaterThan(400);

    for (const g of result.groups) {
      for (let i = 0; i < g.positions.length; i++) expect(Number.isFinite(g.positions[i])).toBe(true);
      for (let i = 0; i < g.normals.length; i++) expect(Number.isFinite(g.normals[i])).toBe(true);
      for (let i = 0; i < g.indices.length; i++) expect(g.indices[i]).toBeLessThan(g.vertCount);
    }
  });

  it('resolves curve-to-curve attachments cleanly', () => {
    const p = HairMeshProjectSchema.parse({
      version: 1,
      id: 'attach_test',
      name: 'Attach Test',
      groups: [{ id: 'g', name: 'G' }],
      anchors: [
        { id: 'h0', pos: [0, 0.1, 0] },
        { id: 'h1', pos: [0.1, 0.1, 0] },
        { id: 'a0', pos: [9, 9, 9], attachedTo: { curveId: 'host', t: 0.5 } },
        { id: 'a1', pos: [0.05, 0.0, 0] },
      ],
      curves: [
        { id: 'host', groupId: 'g', anchorIds: ['h0', 'h1'] },
        { id: 'branch', groupId: 'g', anchorIds: ['a0', 'a1'] },
      ],
      walls: [],
      profiles: [{ id: 'prof', groupId: 'g', curveId: 'branch', shape: 'triangle' }],
    });
    const res = compileHairMeshProject(p);
    const resolvedRoot = res.resolvedAnchors.get('a0')!;
    expect(resolvedRoot.x).toBeCloseTo(0.05, 4);
    expect(resolvedRoot.y).toBeCloseTo(0.1, 4);
    expect(res.totalTris).toBeGreaterThan(10);
  });

  it('extrudes a flat wall into a 3D Volume Lock while keeping shared tip anchors merged', () => {
    const p = HairMeshProjectSchema.parse({
      version: 1,
      id: 'ext_test',
      name: 'Extrude',
      groups: [{ id: 'g', name: 'G' }],
      anchors: [
        { id: 'r', pos: [0, 0.1, 0.05] },
        { id: 'a1', pos: [-0.02, 0.05, 0.08] },
        { id: 'b1', pos: [0.02, 0.05, 0.08] },
        { id: 'tip', pos: [0, 0.0, 0.09] },
      ],
      curves: [
        { id: 'cA', groupId: 'g', anchorIds: ['r', 'a1', 'tip'] },
        { id: 'cB', groupId: 'g', anchorIds: ['r', 'b1', 'tip'] },
      ],
      walls: [{ id: 'w0', groupId: 'g', curveAId: 'cA', curveBId: 'cB' }],
      profiles: [],
    });

    const extruded = extrudeWallToVolumeLock(cloneProject(p), 'w0', 0.012);
    expect(extruded.walls.length).toBe(4);
    const res = compileHairMeshProject(extruded);
    expect(res.diagnostics).toEqual([]);
    expect(res.totalQuads).toBeGreaterThan(0);
  });

  it('compiles all 5 profile sweep shapes cleanly', () => {
    for (const shape of ['quad', 'trapezoid', 'triangle', 'circle', 'half_circle'] as const) {
      const p = HairMeshProjectSchema.parse({
        version: 1,
        id: `prof_${shape}`,
        name: shape,
        groups: [{ id: 'g', name: 'G' }],
        anchors: [
          { id: 'a0', pos: [0, 0.1, 0.02] },
          { id: 'a1', pos: [0.03, 0.04, 0.07] },
          { id: 'a2', pos: [0.04, -0.06, 0.05] },
        ],
        curves: [{ id: 'c0', groupId: 'g', anchorIds: ['a0', 'a1', 'a2'] }],
        walls: [],
        profiles: [{ id: 'm0', groupId: 'g', curveId: 'c0', shape }],
      });
      const res = compileHairMeshProject(p);
      expect(res.diagnostics).toEqual([]);
      expect(res.totalTris).toBeGreaterThan(12);
    }
  });

  it('builds a fitted scalp cap from a head BufferGeometry with smooth bounds-relative clipping', () => {
    const sphere = new THREE.SphereGeometry(0.1, 16, 12);
    const offset = 0.002;
    const frontCutY = 0.04;
    const backCutY = -0.04;
    const cap = buildFittedScalpCapGeometry(sphere, offset, frontCutY, backCutY);
    const pos = cap.getAttribute('position');
    const norm = cap.getAttribute('normal');
    expect(pos.count).toBeGreaterThan(0);
    expect(pos.count).toBeLessThan(sphere.getIndex()!.count);

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = norm.getY(i);
      // Clipped boundary vertices should never dip far below backCutY (accounting for outward offset)
      expect(y - ny * offset).toBeGreaterThanOrEqual(backCutY - 1e-4);
      // Front forehead below frontCutY stays clear of dark scalp cap
      if (z > 0.05) {
        expect(y - ny * offset).toBeGreaterThanOrEqual(frontCutY - 1e-4);
      }
      expect(Number.isFinite(norm.getX(i))).toBe(true);
      expect(Number.isFinite(norm.getY(i))).toBe(true);
      expect(Number.isFinite(norm.getZ(i))).toBe(true);
    }

    // Bounds-relative scaling: widening/scaling the head mesh produces a proportionally fitted cap
    // instead of clipping against hardcoded world-unit ear/Z literals.
    const wideHead = new THREE.SphereGeometry(0.1, 16, 12);
    wideHead.scale(1.5, 1.5, 1.5);
    const wideCap = buildFittedScalpCapGeometry(wideHead, offset, 0.06, -0.06);
    const widePos = wideCap.getAttribute('position');
    expect(widePos.count).toBeGreaterThan(0);
    expect(wideCap.boundingBox!.max.x).toBeGreaterThan(cap.boundingBox!.max.x * 1.35);
    expect(wideCap.boundingBox!.max.y).toBeGreaterThan(cap.boundingBox!.max.y * 1.35);

    sphere.dispose();
    cap.dispose();
    wideHead.dispose();
    wideCap.dispose();
  });
});
