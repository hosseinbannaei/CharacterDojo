import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { compileBodyGuideRecipe } from '../compiler';
import { createDollBodyRecipe } from '../doll';
import { inspectCompiledGeometry } from '../kernel';
import { createArmSliceStarterRecipe } from '../recipe';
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

describe('elbow continuity (10A)', () => {
  it('keeps default compilation (continuousElbows omitted or none) identical to baseline', () => {
    const regular = createRegularHumanPreset();
    const baseParts = compileProceduralBody(regular.proceduralBody, regular.proportions);
    const explicitNone = compileProceduralBody(regular.proceduralBody, regular.proportions, {
      continuousElbows: 'none',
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

  it('welds left upperArm+lowerArm cleanly while keeping shoulder, hand, and right control arm separate', () => {
    const presets = [
      { name: 'Regular Human', project: createRegularHumanPreset() },
      { name: 'Midnight Duchess', project: createMidnightDuchessProject() },
    ];

    for (const { name, project } of presets) {
      const baseParts = compileProceduralBody(project.proceduralBody, project.proportions);
      const expParts = compileProceduralBody(project.proceduralBody, project.proportions, {
        continuousElbows: 'left',
      });

      const baseShoulderL = baseParts.find((p) => p.regionId === 'shoulder.L' && p.layerId === 'base')!;
      const baseUpperL = baseParts.find((p) => p.regionId === 'upperArm.L' && p.layerId === 'base')!;
      const baseLowerL = baseParts.find((p) => p.regionId === 'lowerArm.L' && p.layerId === 'base')!;
      const baseHandL = baseParts.find((p) => p.regionId === 'hand.L' && p.layerId === 'base')!;
      const baseUpperR = baseParts.find((p) => p.regionId === 'upperArm.R' && p.layerId === 'base')!;
      const baseLowerR = baseParts.find((p) => p.regionId === 'lowerArm.R' && p.layerId === 'base')!;

      const expShoulderL = expParts.find((p) => p.regionId === 'shoulder.L' && p.layerId === 'base')!;
      const expArmL = expParts.find((p) => p.regionId === 'upperArm.L' && p.layerId === 'base')!;
      const expLowerL = expParts.find((p) => p.regionId === 'lowerArm.L' && p.layerId === 'base');
      const expHandL = expParts.find((p) => p.regionId === 'hand.L' && p.layerId === 'base')!;
      const expUpperR = expParts.find((p) => p.regionId === 'upperArm.R' && p.layerId === 'base')!;
      const expLowerR = expParts.find((p) => p.regionId === 'lowerArm.R' && p.layerId === 'base')!;

      expect(expLowerL, `${name}: lowerArm.L base should be merged`).toBeUndefined();
      expect(expShoulderL.geometry.getAttribute('position').count).toBe(
        baseShoulderL.geometry.getAttribute('position').count,
      );
      expect(expHandL.geometry.getAttribute('position').count).toBe(
        baseHandL.geometry.getAttribute('position').count,
      );
      expect(expUpperR.geometry.getAttribute('position').count).toBe(
        baseUpperR.geometry.getAttribute('position').count,
      );
      expect(expLowerR.geometry.getAttribute('position').count).toBe(
        baseLowerR.geometry.getAttribute('position').count,
      );

      const posAttr = expArmL.geometry.getAttribute('position') as THREE.BufferAttribute;
      const metrics = inspectCompiledGeometry(posAttr.array as Float32Array);
      expect(metrics.unpairedEdges, `${name}: zero open seams`).toBe(0);
      expect(metrics.signedVolume, `${name}: positive closed volume`).toBeGreaterThan(0);
      expect(metrics.minTriangleArea, `${name}: no degenerate rest triangles`).toBeGreaterThan(1e-7);

      const baseTris =
        baseUpperL.geometry.getAttribute('position').count / 3 +
        baseLowerL.geometry.getAttribute('position').count / 3;
      const expTris = posAttr.count / 3;
      expect(expTris, `${name}: triangle delta`).toBeLessThan(baseTris);

      // Verify procedural/body.ts preserved the 3-ring normalized elbow weights
      const skinIdx = expArmL.geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
      const skinWt = expArmL.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
      const upperIdx = CANONICAL_BONES.indexOf('upperArm.L');
      const lowerIdx = CANONICAL_BONES.indexOf('lowerArm.L');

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

      // Rest-pose bind bounds check: deltoid crown maxY and wrist minY match baseline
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

  it('produces symmetric L/R continuous arms and supports right-only and combined knee+elbow modes', () => {
    const duchess = createMidnightDuchessProject();
    const bothParts = compileBodyGuideRecipe(duchess.proceduralBody.guideRecipe!, duchess.proportions, 'neutral', {
      continuousKnees: 'both',
      continuousElbows: 'both',
    });

    const armL = bothParts.find((p) => p.regionId === 'upperArm.L' && p.layerId === 'base')!;
    const armR = bothParts.find((p) => p.regionId === 'upperArm.R' && p.layerId === 'base')!;
    const legL = bothParts.find((p) => p.regionId === 'upperLeg.L' && p.layerId === 'base')!;
    expect(armL.diagnostics.triangleCount).toBe(armR.diagnostics.triangleCount);
    expect(armL.diagnostics.signedVolume).toBeCloseTo(armR.diagnostics.signedVolume, 5);
    expect(legL.diagnostics.unpairedEdges).toBe(0);

    const rightOnly = compileBodyGuideRecipe(duchess.proceduralBody.guideRecipe!, duchess.proportions, 'neutral', {
      continuousElbows: 'right',
    });
    expect(rightOnly.find((p) => p.regionId === 'lowerArm.L' && p.layerId === 'base')).toBeDefined();
    expect(rightOnly.find((p) => p.regionId === 'lowerArm.R' && p.layerId === 'base')).toBeUndefined();

    bothParts.forEach((p) => p.geometry.dispose());
    rightOnly.forEach((p) => p.geometry.dispose());
  });

  it('deforms cleanly through 0, 45, 90, and 120 deg elbow flexion without collapsed triangles', () => {
    for (const preset of [createRegularHumanPreset(), createElegantHumanPreset()]) {
      const rig = createCanonicalRig();
      applyProportions(rig, preset.proportions);
      rig.rootGroup.updateMatrixWorld(true);
      rig.skeleton.calculateInverses();

      const parts = compileProceduralBody(preset.proceduralBody, preset.proportions, {
        continuousElbows: 'both',
      });
      const armL = parts.find((p) => p.regionId === 'upperArm.L' && p.layerId === 'base')!;
      const restPos = (armL.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
      const restAreas = triangleAreas(restPos);

      for (const deg of [0, 45, 90, 120]) {
        // Elbow flexion is negative rotation around X (forearm swings anteriorly)
        rig.bones['lowerArm.L'].rotation.set(-(deg * Math.PI) / 180, 0, 0);
        const bentPos = evaluateLbsPositions(armL.geometry, rig);
        for (let i = 0; i < bentPos.length; i++) {
          expect(Number.isFinite(bentPos[i])).toBe(true);
        }
        const bentAreas = triangleAreas(bentPos);
        let minRatio = Infinity;
        for (let t = 0; t < restAreas.length; t++) {
          const ratio = bentAreas[t] / Math.max(1e-9, restAreas[t]);
          if (ratio < minRatio) minRatio = ratio;
        }
        expect(minRatio, `${preset.label}: min triangle area ratio at ${deg} deg`).toBeGreaterThan(0.15);
      }

      parts.forEach((p) => p.geometry.dispose());
    }
  });

  it('preserves wrist rotation, open hand, grip handMode, and forearm overlays', () => {
    const regular = createRegularHumanPreset();
    const gripRecipe = JSON.parse(JSON.stringify(regular.proceduralBody.guideRecipe!));
    gripRecipe.handMode = 'grip';

    const openParts = compileProceduralBody(regular.proceduralBody, regular.proportions, {
      continuousElbows: 'both',
    });
    const gripParts = compileProceduralBody(
      { ...regular.proceduralBody, guideRecipe: gripRecipe },
      regular.proportions,
      { continuousElbows: 'both' },
    );

    const openHand = openParts.find((p) => p.regionId === 'hand.L' && p.layerId === 'base')!;
    const gripHand = gripParts.find((p) => p.regionId === 'hand.L' && p.layerId === 'base')!;
    const openBox = new THREE.Box3().setFromBufferAttribute(
      openHand.geometry.getAttribute('position') as THREE.BufferAttribute,
    );
    const gripBox = new THREE.Box3().setFromBufferAttribute(
      gripHand.geometry.getAttribute('position') as THREE.BufferAttribute,
    );
    expect(gripBox.min.y).toBeGreaterThan(openBox.min.y);
    expect(openHand.geometry.getAttribute('skinIndex').getX(0)).toBe(CANONICAL_BONES.indexOf('hand.L'));

    // Arm-slice overlays on lowerArm.L still compile when lowerArm.L base is welded
    const armSlice = createArmSliceStarterRecipe();
    const sliceParts = compileBodyGuideRecipe(armSlice, regular.proportions, 'neutral', {
      continuousElbows: 'left',
    });
    expect(sliceParts.some((p) => p.pieceId === 'lowerArm.L.sleeve_pattern')).toBe(true);
    expect(sliceParts.some((p) => p.pieceId === 'lowerArm.L.wrist_cuff')).toBe(true);

    openParts.forEach((p) => p.geometry.dispose());
    gripParts.forEach((p) => p.geometry.dispose());
    sliceParts.forEach((p) => p.geometry.dispose());
  });

  it('leaves Doll (ballCup/dollArms), Broken Shadow (fracture), and legacy continuous mode untouched', () => {
    const regular = createRegularHumanPreset();
    const jointedDoll = createJointedDollRecipe();
    const dollArms = createDollBodyRecipe();
    const fractured = createBrokenShadowRecipe();

    const jBase = compileBodyGuideRecipe(jointedDoll, regular.proportions, 'neutral');
    const jExp = compileBodyGuideRecipe(jointedDoll, regular.proportions, 'neutral', {
      continuousElbows: 'both',
    });
    expect(jExp.length).toBe(jBase.length);

    const dBase = compileBodyGuideRecipe(dollArms, regular.proportions, 'neutral');
    const dExp = compileBodyGuideRecipe(dollArms, regular.proportions, 'neutral', {
      continuousElbows: 'both',
    });
    expect(dExp.length).toBe(dBase.length);

    const fBase = compileBodyGuideRecipe(fractured, regular.proportions, 'neutral');
    const fExp = compileBodyGuideRecipe(fractured, regular.proportions, 'neutral', {
      continuousElbows: 'both',
    });
    expect(fExp.length).toBe(fBase.length);

    const legacyBody = { ...regular.proceduralBody, topology: 'continuous' as const };
    const legacyBase = compileProceduralBody(legacyBody, regular.proportions);
    const legacyExp = compileProceduralBody(legacyBody, regular.proportions, {
      continuousElbows: 'both',
    });
    expect(legacyExp.length).toBe(legacyBase.length);
    expect(legacyExp[0].geometry.getAttribute('position').count).toBe(
      legacyBase[0].geometry.getAttribute('position').count,
    );

    [...jBase, ...jExp, ...dBase, ...dExp, ...fBase, ...fExp, ...legacyBase, ...legacyExp].forEach((p) =>
      p.geometry.dispose(),
    );
  });
});
