import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { compileBodyGuideRecipe } from '../compiler';
import { inspectCompiledGeometry } from '../kernel';
import {
  createBrokenShadowRecipe,
  createElegantHumanPreset,
  createJointedDollRecipe,
  createRegularHumanPreset,
} from '../starters';
import { createMidnightDuchessProject } from '../../procedural/midnightDuchessProject';
import { compileProceduralBody } from '../../procedural/body';
import { applyProportions, createCanonicalRig } from '../../rig/canonicalRig';
import { CANONICAL_BONES } from '../../schema/characterSchema';

function evaluateLbsPositions(
  geometry: THREE.BufferGeometry,
  rig: ReturnType<typeof createCanonicalRig>,
): Float32Array {
  rig.rootGroup.updateMatrixWorld(true);
  rig.skeleton.update();
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const idx = geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
  const wt = geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const acc = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const mat = new THREE.Matrix4();

  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    acc.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = wt.getComponent(i, k);
      if (w <= 0) continue;
      const bIdx = idx.getComponent(i, k);
      mat.fromArray(rig.skeleton.boneMatrices, bIdx * 16);
      tmp.copy(v).applyMatrix4(mat);
      acc.addScaledVector(tmp, w);
    }
    out[i * 3] = acc.x;
    out[i * 3 + 1] = acc.y;
    out[i * 3 + 2] = acc.z;
  }
  return out;
}

function triangleAreas(positions: ArrayLike<number>): number[] {
  const areas: number[] = [];
  for (let i = 0; i < positions.length; i += 9) {
    const ax = positions[i], ay = positions[i + 1], az = positions[i + 2];
    const bx = positions[i + 3], by = positions[i + 4], bz = positions[i + 5];
    const cx = positions[i + 6], cy = positions[i + 7], cz = positions[i + 8];
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    areas.push(0.5 * Math.hypot(nx, ny, nz));
  }
  return areas;
}

describe('knee continuity experiment (9A)', () => {
  it('keeps default compilation (continuousKnees omitted or none) identical to baseline', () => {
    const regular = createRegularHumanPreset();
    const baseParts = compileProceduralBody(regular.proceduralBody, regular.proportions);
    const explicitNone = compileProceduralBody(regular.proceduralBody, regular.proportions, {
      continuousKnees: 'none',
    });

    expect(explicitNone.length).toBe(baseParts.length);
    for (let i = 0; i < baseParts.length; i++) {
      expect(explicitNone[i].regionId).toBe(baseParts[i].regionId);
      expect(explicitNone[i].geometry.getAttribute('position').count).toBe(
        baseParts[i].geometry.getAttribute('position').count,
      );
      baseParts[i].geometry.dispose();
      explicitNone[i].geometry.dispose();
    }
  });

  it('welds left thigh+shin cleanly while preserving right leg as control on Regular Human and Midnight Duchess', () => {
    const presets = [
      { name: 'Regular Human', project: createRegularHumanPreset() },
      { name: 'Midnight Duchess', project: createMidnightDuchessProject() },
    ];

    for (const { name, project } of presets) {
      const baseParts = compileProceduralBody(project.proceduralBody, project.proportions);
      const expParts = compileProceduralBody(project.proceduralBody, project.proportions, {
        continuousKnees: 'left',
      });

      const baseUpperL = baseParts.find((p) => p.regionId === 'upperLeg.L' && p.layerId === 'base')!;
      const baseLowerL = baseParts.find((p) => p.regionId === 'lowerLeg.L' && p.layerId === 'base')!;
      const baseUpperR = baseParts.find((p) => p.regionId === 'upperLeg.R' && p.layerId === 'base')!;
      const baseLowerR = baseParts.find((p) => p.regionId === 'lowerLeg.R' && p.layerId === 'base')!;

      const expLegL = expParts.find((p) => p.regionId === 'upperLeg.L' && p.layerId === 'base')!;
      const expLowerL = expParts.find((p) => p.regionId === 'lowerLeg.L' && p.layerId === 'base');
      const expUpperR = expParts.find((p) => p.regionId === 'upperLeg.R' && p.layerId === 'base')!;
      const expLowerR = expParts.find((p) => p.regionId === 'lowerLeg.R' && p.layerId === 'base')!;

      expect(expLowerL, `${name}: lowerLeg.L base should be merged`).toBeUndefined();
      expect(expUpperR.geometry.getAttribute('position').count).toBe(
        baseUpperR.geometry.getAttribute('position').count,
      );
      expect(expLowerR.geometry.getAttribute('position').count).toBe(
        baseLowerR.geometry.getAttribute('position').count,
      );

      const posAttr = expLegL.geometry.getAttribute('position') as THREE.BufferAttribute;
      const metrics = inspectCompiledGeometry(posAttr.array as Float32Array);
      expect(metrics.unpairedEdges, `${name}: zero open seams`).toBe(0);
      expect(metrics.signedVolume, `${name}: positive closed volume`).toBeGreaterThan(0);
      expect(metrics.minTriangleArea, `${name}: no degenerate rest triangles`).toBeGreaterThan(1e-7);

      const baseTris =
        baseUpperL.geometry.getAttribute('position').count / 3 +
        baseLowerL.geometry.getAttribute('position').count / 3;
      const expTris = posAttr.count / 3;
      // Removing 2 internal caps reduces triangle count
      expect(expTris, `${name}: triangle delta`).toBeLessThan(baseTris);

      // Verify procedural/body.ts preserved the 3-ring normalized weights
      const skinIdx = expLegL.geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
      const skinWt = expLegL.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
      const upperIdx = CANONICAL_BONES.indexOf('upperLeg.L');
      const lowerIdx = CANONICAL_BONES.indexOf('lowerLeg.L');

      const seenWeights = new Set<string>();
      for (let i = 0; i < posAttr.count; i++) {
        let sum = 0;
        for (let k = 0; k < 4; k++) {
          const b = skinIdx.getComponent(i, k);
          const w = skinWt.getComponent(i, k);
          expect(b).toBeGreaterThanOrEqual(0);
          expect(b).toBeLessThan(CANONICAL_BONES.length);
          expect(Number.isFinite(w)).toBe(true);
          expect(w).toBeGreaterThanOrEqual(0);
          sum += w;
        }
        expect(sum).toBeCloseTo(1, 5);
        if (skinIdx.getX(i) === upperIdx && skinIdx.getY(i) === lowerIdx) {
          seenWeights.add(`${skinWt.getX(i).toFixed(2)}/${skinWt.getY(i).toFixed(2)}`);
        }
      }
      expect(seenWeights.has('0.85/0.15')).toBe(true);
      expect(seenWeights.has('0.50/0.50')).toBe(true);
      expect(seenWeights.has('0.15/0.85')).toBe(true);

      // Rest-pose drift check: hip maxY and ankle minY match baseline
      const baseBox = new THREE.Box3()
        .setFromBufferAttribute(baseUpperL.geometry.getAttribute('position') as THREE.BufferAttribute)
        .union(
          new THREE.Box3().setFromBufferAttribute(
            baseLowerL.geometry.getAttribute('position') as THREE.BufferAttribute,
          ),
        );
      const expBox = new THREE.Box3().setFromBufferAttribute(posAttr);
      expect(expBox.max.y).toBeCloseTo(baseBox.max.y, 4);
      expect(expBox.min.y).toBeCloseTo(baseBox.min.y, 4);

      baseParts.forEach((p) => p.geometry.dispose());
      expParts.forEach((p) => p.geometry.dispose());
    }
  });

  it('deforms through 0, 45, 90, and 120 deg knee flexion without collapsed triangles', () => {
    const elegant = createElegantHumanPreset();
    const rig = createCanonicalRig();
    applyProportions(rig, elegant.proportions);
    rig.rootGroup.updateMatrixWorld(true);
    rig.skeleton.calculateInverses();

    const parts = compileProceduralBody(elegant.proceduralBody, elegant.proportions, {
      continuousKnees: 'both',
    });
    const legL = parts.find((p) => p.regionId === 'upperLeg.L' && p.layerId === 'base')!;
    const restPos = (legL.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
    const restAreas = triangleAreas(restPos);

    for (const deg of [0, 45, 90, 120]) {
      rig.bones['lowerLeg.L'].rotation.set((deg * Math.PI) / 180, 0, 0);
      const bentPos = evaluateLbsPositions(legL.geometry, rig);
      for (let i = 0; i < bentPos.length; i++) {
        expect(Number.isFinite(bentPos[i])).toBe(true);
      }
      const bentAreas = triangleAreas(bentPos);
      let minRatio = Infinity;
      for (let t = 0; t < restAreas.length; t++) {
        const ratio = bentAreas[t] / Math.max(1e-9, restAreas[t]);
        if (ratio < minRatio) minRatio = ratio;
      }
      expect(minRatio, `min triangle area ratio at ${deg} deg`).toBeGreaterThan(0.15);
    }

    parts.forEach((p) => p.geometry.dispose());
  });

  it('leaves Doll (ballCup) and Broken Shadow (fracture) variants untouched', () => {
    const regular = createRegularHumanPreset();
    const doll = createJointedDollRecipe();
    const fractured = createBrokenShadowRecipe();

    const dollBase = compileBodyGuideRecipe(doll, regular.proportions, 'neutral');
    const dollExp = compileBodyGuideRecipe(doll, regular.proportions, 'neutral', {
      continuousKnees: 'both',
    });
    expect(dollExp.length).toBe(dollBase.length);

    const fracBase = compileBodyGuideRecipe(fractured, regular.proportions, 'neutral');
    const fracExp = compileBodyGuideRecipe(fractured, regular.proportions, 'neutral', {
      continuousKnees: 'both',
    });
    expect(fracExp.length).toBe(fracBase.length);

    dollBase.forEach((p) => p.geometry.dispose());
    dollExp.forEach((p) => p.geometry.dispose());
    fracBase.forEach((p) => p.geometry.dispose());
    fracExp.forEach((p) => p.geometry.dispose());
  });
});
