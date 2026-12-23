import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { compileBodyGuideRecipe } from '../compiler';
import { createDollBodyRecipe } from '../doll';
import { inspectCompiledGeometry } from '../kernel';
import {
  createBrokenShadowRecipe,
  createJointedDollRecipe,
  createRegularHumanPreset,
} from '../starters';
import { compileProceduralBody, proceduralBaseId } from '../../procedural/body';
import { createMidnightDuchessProject } from '../../procedural/midnightDuchessProject';
import { evaluateProceduralMotion } from '../../motion/proceduralMotion';
import { applyProportions, CANONICAL_BONE_DEFS, createCanonicalRig } from '../../rig/canonicalRig';
import { CANONICAL_BONES, ProceduralMotionSchema, type ProceduralBody } from '../../schema/characterSchema';

function getBounds(geometry: THREE.BufferGeometry): THREE.Box3 {
  geometry.computeBoundingBox();
  return geometry.boundingBox!.clone();
}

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

function cloneWithFootMode(body: ProceduralBody, footMode: 'bare' | 'boot'): ProceduralBody {
  const cloned: ProceduralBody = structuredClone(body);
  cloned.guideRecipe!.footMode = footMode;
  return cloned;
}

function totalTris(parts: ReturnType<typeof compileProceduralBody>): number {
  return parts.reduce((acc, p) => acc + p.geometry.getAttribute('position').count / 3, 0);
}

describe('sculpted feet and ankle continuity (12B)', () => {
  it('keeps default compilation (sculptedFeet omitted or false) identical to baseline', () => {
    const regular = createRegularHumanPreset();
    const baseParts = compileProceduralBody(regular.proceduralBody, regular.proportions);
    const explicitFalse = compileProceduralBody(regular.proceduralBody, regular.proportions, {
      sculptedFeet: false,
    });

    try {
      expect(explicitFalse.length).toBe(baseParts.length);
      for (let i = 0; i < baseParts.length; i++) {
        expect(explicitFalse[i].regionId).toBe(baseParts[i].regionId);
        expect(proceduralBaseId(explicitFalse[i].geometry)).toBe(proceduralBaseId(baseParts[i].geometry));
      }
    } finally {
      baseParts.forEach((p) => p.geometry.dispose());
      explicitFalse.forEach((p) => p.geometry.dispose());
    }
  });

  it('produces watertight, symmetric, floor-flush bare feet and ankle boots on Regular Human and Midnight Duchess', () => {
    const presets = [
      { name: 'Regular Human', project: createRegularHumanPreset() },
      { name: 'Midnight Duchess', project: createMidnightDuchessProject() },
    ];

    for (const { name, project } of presets) {
      for (const footMode of ['bare', 'boot'] as const) {
        const body = cloneWithFootMode(project.proceduralBody, footMode);
        const baseParts = compileProceduralBody(body, project.proportions);
        const expParts = compileProceduralBody(body, project.proportions, {
          sculptedFeet: true,
        });

        try {
          const baseFootL = baseParts.find((p) => p.regionId === 'foot.L' && p.layerId === 'base')!;
          const baseMinY = getBounds(baseFootL.geometry).min.y;

          const partL = expParts.find(
            (p) => p.regionId === (footMode === 'bare' ? 'lowerLeg.L' : 'foot.L') && p.layerId === 'base',
          )!;
          const partR = expParts.find(
            (p) => p.regionId === (footMode === 'bare' ? 'lowerLeg.R' : 'foot.R') && p.layerId === 'base',
          )!;
          expect(partL, `${name} ${footMode}: L mesh`).toBeDefined();
          expect(partR, `${name} ${footMode}: R mesh`).toBeDefined();

          if (footMode === 'bare') {
            expect(expParts.find((p) => p.regionId === 'foot.L' && p.layerId === 'base')).toBeUndefined();
            expect(expParts.find((p) => p.regionId === 'foot.R' && p.layerId === 'base')).toBeUndefined();
            expect(expParts.length).toBe(baseParts.length - 2);
          } else {
            expect(expParts.length).toBe(baseParts.length);
          }

          for (const sidePart of [partL, partR]) {
            const posAttr = sidePart.geometry.getAttribute('position') as THREE.BufferAttribute;
            const nrmAttr = sidePart.geometry.getAttribute('normal') as THREE.BufferAttribute;
            const outNrmAttr = sidePart.geometry.getAttribute('_outlineNormal') as THREE.BufferAttribute;
            expect(posAttr.count).toBe(nrmAttr.count);
            expect(posAttr.count).toBe(outNrmAttr.count);
            for (let i = 0; i < posAttr.array.length; i++) {
              expect(Number.isFinite(posAttr.array[i])).toBe(true);
              expect(Number.isFinite(nrmAttr.array[i])).toBe(true);
              expect(Number.isFinite(outNrmAttr.array[i])).toBe(true);
            }

            const metrics = inspectCompiledGeometry(posAttr.array as Float32Array);
            expect(metrics.unpairedEdges, `${name} ${footMode}: watertight`).toBe(0);
            expect(metrics.signedVolume, `${name} ${footMode}: positive volume`).toBeGreaterThan(0);
            expect(metrics.minTriangleArea, `${name} ${footMode}: no degenerate tris`).toBeGreaterThan(1e-7);

            const bounds = getBounds(sidePart.geometry);
            expect(bounds.min.y, `${name} ${footMode}: flush at y=0 (baseline was ${baseMinY.toFixed(4)})`).toBeCloseTo(0, 4);
            expect(bounds.min.y).toBeGreaterThanOrEqual(-1e-6);

            // Normalized skin weights + smooth ankle transition
            const skinIdx = sidePart.geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
            const skinWt = sidePart.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
            const side = sidePart.regionId?.endsWith('.L') ? 'L' : 'R';
            const lowerIdx = CANONICAL_BONES.indexOf(`lowerLeg.${side}`);
            const footIdx = CANONICAL_BONES.indexOf(`foot.${side}`);
            const seenBlends = new Set<string>();
            for (let i = 0; i < posAttr.count; i++) {
              let sum = 0;
              for (let k = 0; k < 4; k++) {
                const b = skinIdx.getComponent(i, k);
                const w = skinWt.getComponent(i, k);
                expect(b).toBeGreaterThanOrEqual(0);
                expect(b).toBeLessThan(CANONICAL_BONES.length);
                expect(w).toBeGreaterThanOrEqual(0);
                sum += w;
              }
              expect(sum).toBeCloseTo(1, 5);
              if (skinIdx.getX(i) === lowerIdx && skinIdx.getY(i) === footIdx) {
                seenBlends.add(`${skinWt.getX(i).toFixed(2)}/${skinWt.getY(i).toFixed(2)}`);
              }
            }
            expect(seenBlends.has('0.85/0.15')).toBe(true);
            expect(seenBlends.has('0.50/0.50')).toBe(true);
            expect(seenBlends.has('0.15/0.85')).toBe(true);
          }

          // Exact bilateral L/R mirror symmetry
          const mL = inspectCompiledGeometry((partL.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array);
          const mR = inspectCompiledGeometry((partR.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array);
          expect(partL.geometry.getAttribute('position').count).toBe(partR.geometry.getAttribute('position').count);
          expect(mL.signedVolume).toBeCloseTo(mR.signedVolume, 6);

          const boxL = getBounds(partL.geometry);
          const boxR = getBounds(partR.geometry);
          expect(boxL.min.x).toBeCloseTo(-boxR.max.x, 4);
          expect(boxL.max.x).toBeCloseTo(-boxR.min.x, 4);
          expect(boxL.min.y).toBeCloseTo(boxR.min.y, 4);
          expect(boxL.max.y).toBeCloseTo(boxR.max.y, 4);
          expect(boxL.min.z).toBeCloseTo(boxR.min.z, 4);
          expect(boxL.max.z).toBeCloseTo(boxR.max.z, 4);

          const triDelta = totalTris(expParts) - totalTris(baseParts);
          const meshDelta = expParts.length - baseParts.length;
          // eslint-disable-next-line no-console
          console.log(
            `[12B] ${name} (${footMode}): baseMinY=${baseMinY.toFixed(4)}m -> 0.0000m | tris ${totalTris(baseParts)} -> ${totalTris(expParts)} (${triDelta >= 0 ? '+' : ''}${triDelta}) | meshes ${baseParts.length} -> ${expParts.length} (${meshDelta >= 0 ? '+' : ''}${meshDelta})`,
          );
        } finally {
          baseParts.forEach((p) => p.geometry.dispose());
          expParts.forEach((p) => p.geometry.dispose());
        }
      }
    }
  });

  it('composes cleanly with continuousKnees: both in bare and boot modes', () => {
    const duchess = createMidnightDuchessProject();
    for (const footMode of ['bare', 'boot'] as const) {
      const body = cloneWithFootMode(duchess.proceduralBody, footMode);
      const kneesOnly = compileProceduralBody(body, duchess.proportions, {
        continuousKnees: 'both',
      });
      const both = compileProceduralBody(body, duchess.proportions, {
        continuousKnees: 'both',
        sculptedFeet: true,
      });

      try {
        const legL = both.find((p) => p.regionId === 'upperLeg.L' && p.layerId === 'base')!;
        const legR = both.find((p) => p.regionId === 'upperLeg.R' && p.layerId === 'base')!;
        expect(legL).toBeDefined();
        expect(legR).toBeDefined();
        expect(both.find((p) => p.regionId === 'lowerLeg.L' && p.layerId === 'base')).toBeUndefined();

        if (footMode === 'bare') {
          expect(both.find((p) => p.regionId === 'foot.L' && p.layerId === 'base')).toBeUndefined();
          expect(both.length).toBe(kneesOnly.length - 2);
          for (const leg of [legL, legR]) {
            const metrics = inspectCompiledGeometry((leg.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array);
            expect(metrics.unpairedEdges).toBe(0);
            expect(metrics.signedVolume).toBeGreaterThan(0);
            expect(getBounds(leg.geometry).min.y).toBeCloseTo(0, 4);
          }
        } else {
          expect(both.length).toBe(kneesOnly.length);
          const bootL = both.find((p) => p.regionId === 'foot.L' && p.layerId === 'base')!;
          const metrics = inspectCompiledGeometry((bootL.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array);
          expect(metrics.unpairedEdges).toBe(0);
          expect(metrics.signedVolume).toBeGreaterThan(0);
          expect(getBounds(bootL.geometry).min.y).toBeCloseTo(0, 4);
        }

        // eslint-disable-next-line no-console
        console.log(
          `[12B+9A] Duchess continuousKnees=both (${footMode}): tris ${totalTris(kneesOnly)} -> ${totalTris(both)} (${totalTris(both) - totalTris(kneesOnly) >= 0 ? '+' : ''}${totalTris(both) - totalTris(kneesOnly)}) | meshes ${kneesOnly.length} -> ${both.length}`,
        );
      } finally {
        kneesOnly.forEach((p) => p.geometry.dispose());
        both.forEach((p) => p.geometry.dispose());
      }
    }
  });

  it('deforms cleanly across walk Heel Strike, Passing, and Toe-Off poses and reports animation ground contact metrics', () => {
    const duchess = createMidnightDuchessProject();
    const rig = createCanonicalRig();
    applyProportions(rig, duchess.proportions);
    rig.rootGroup.updateMatrixWorld(true);
    rig.skeleton.calculateInverses();
    expect(rig.skeleton.bones.map((b) => b.name)).toEqual(CANONICAL_BONE_DEFS.map((d) => d.name));

    const motionCfg = ProceduralMotionSchema.parse({ activeState: 'walk' });
    const speed = motionCfg.walk.speed;
    // Left leg Heel Strike (sin=-1), Passing (sin=0, cos=1), Toe-Off (sin=+1)
    const walkTimes = [
      { label: 'heel_strike_L', t: (3 * Math.PI * 0.5) / (speed * 4.2) },
      { label: 'passing_L', t: (2 * Math.PI) / (speed * 4.2) },
      { label: 'toe_off_L', t: (Math.PI * 0.5) / (speed * 4.2) },
    ];

    for (const footMode of ['bare', 'boot'] as const) {
      const body = cloneWithFootMode(duchess.proceduralBody, footMode);
      const parts = compileProceduralBody(body, duchess.proportions, {
        continuousKnees: 'both',
        sculptedFeet: true,
      });

      try {
        const targetRegion = footMode === 'bare' ? 'upperLeg.L' : 'foot.L';
        const targetPart = parts.find((p) => p.regionId === targetRegion && p.layerId === 'base')!;
        const restPos = (targetPart.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
        const restAreas = triangleAreas(restPos);

        for (const pose of walkTimes) {
          evaluateProceduralMotion(rig, motionCfg, pose.t);
          const posed = evaluateLbsPositions(targetPart.geometry, rig);
          let minY = Infinity;
          let minAreaRatio = Infinity;
          for (let i = 0; i < posed.length; i += 3) {
            expect(Number.isFinite(posed[i])).toBe(true);
            expect(Number.isFinite(posed[i + 1])).toBe(true);
            expect(Number.isFinite(posed[i + 2])).toBe(true);
            if (posed[i + 1] < minY) minY = posed[i + 1];
          }
          const areas = triangleAreas(posed);
          for (let ti = 0; ti < restAreas.length; ti++) {
            const ratio = areas[ti] / Math.max(1e-9, restAreas[ti]);
            if (ratio < minAreaRatio) minAreaRatio = ratio;
          }
          expect(minAreaRatio, `${footMode} ${pose.label} min area ratio`).toBeGreaterThan(0.10);
          // eslint-disable-next-line no-console
          console.log(
            `[12B-pose] Duchess ${footMode} ${pose.label}: minY=${minY.toFixed(4)}m minAreaRatio=${minAreaRatio.toFixed(2)} footRx=${(rig.bones['foot.L'].rotation.x * 180 / Math.PI).toFixed(1)}deg`,
          );
        }
      } finally {
        parts.forEach((p) => p.geometry.dispose());
      }
    }
  });

  it('respects proportions.footScale while keeping soles flush at y = 0', () => {
    const regular = createRegularHumanPreset();
    for (const footMode of ['bare', 'boot'] as const) {
      const body = cloneWithFootMode(regular.proceduralBody, footMode);
      const normal = compileProceduralBody(body, regular.proportions, { sculptedFeet: true });
      const scaled = compileProceduralBody(
        body,
        { ...regular.proportions, footScale: 1.2 },
        { sculptedFeet: true },
      );

      try {
        const rid = footMode === 'bare' ? 'lowerLeg.L' : 'foot.L';
        const pN = normal.find((p) => p.regionId === rid && p.layerId === 'base')!;
        const pS = scaled.find((p) => p.regionId === rid && p.layerId === 'base')!;
        const bN = getBounds(pN.geometry);
        const bS = getBounds(pS.geometry);
        expect(bN.min.y).toBeCloseTo(0, 4);
        expect(bS.min.y).toBeCloseTo(0, 4);
        expect(bS.max.z - bS.min.z).toBeGreaterThan((bN.max.z - bN.min.z) * 1.15);
      } finally {
        normal.forEach((p) => p.geometry.dispose());
        scaled.forEach((p) => p.geometry.dispose());
      }
    }
  });

  it('leaves Doll (ballCup / dollArms), Broken Shadow (fracture), and legacy continuous mode untouched', () => {
    const regular = createRegularHumanPreset();
    const doll = createJointedDollRecipe();
    const dollFull = createDollBodyRecipe();
    const shadow = createBrokenShadowRecipe();

    for (const [label, recipe] of [
      ['jointed_doll', doll],
      ['doll_full', dollFull],
      ['broken_shadow', shadow],
    ] as const) {
      const base = compileBodyGuideRecipe(recipe, regular.proportions, 'neutral');
      const exp = compileBodyGuideRecipe(recipe, regular.proportions, 'neutral', {
        sculptedFeet: true,
      });
      try {
        expect(exp.length, `${label} mesh count`).toBe(base.length);
        for (let i = 0; i < base.length; i++) {
          expect(proceduralBaseId(exp[i].geometry), `${label} part ${i}`).toBe(proceduralBaseId(base[i].geometry));
        }
      } finally {
        base.forEach((p) => p.geometry.dispose());
        exp.forEach((p) => p.geometry.dispose());
      }
    }

    // Legacy continuous implicit-surface mode
    const legacyBody: ProceduralBody = {
      ...regular.proceduralBody,
      topology: 'continuous',
      guideRecipe: undefined,
    };
    const contBase = compileProceduralBody(legacyBody, regular.proportions);
    const contExp = compileProceduralBody(legacyBody, regular.proportions, { sculptedFeet: true });
    try {
      expect(contExp.length).toBe(contBase.length);
      expect(proceduralBaseId(contExp[0].geometry)).toBe(proceduralBaseId(contBase[0].geometry));
    } finally {
      contBase.forEach((p) => p.geometry.dispose());
      contExp.forEach((p) => p.geometry.dispose());
    }
  });

  it('measures full-stride stance height and in-place sole travel for default/enhanced and bare/boot (12D)', () => {
    const duchess = createMidnightDuchessProject();
    const rig = createCanonicalRig();
    applyProportions(rig, duchess.proportions);
    rig.rootGroup.updateMatrixWorld(true);
    rig.skeleton.calculateInverses();

    const motionCfg = ProceduralMotionSchema.parse({ activeState: 'walk' });
    const speed = motionCfg.walk.speed;
    const cycleDuration = (2 * Math.PI) / (speed * 4.2);
    const sampleCount = 16;

    const configs = [
      {
        label: 'default',
        options: undefined,
        heightBounds: {
          bare: { min: 0.000, max: 0.070 },
          boot: { min: 0.000, max: 0.070 },
        },
      },
      {
        label: 'enhanced',
        options: { continuousKnees: 'both' as const, continuousElbows: 'both' as const, sculptedFeet: true },
        heightBounds: {
          bare: { min: -0.015, max: 0.040 },
          boot: { min: -0.015, max: 0.040 },
        },
      },
    ];

    for (const cfg of configs) {
      for (const footMode of ['bare', 'boot'] as const) {
        const body = cloneWithFootMode(duchess.proceduralBody, footMode);
        const parts = compileProceduralBody(body, duchess.proportions, cfg.options);
        try {
          const targetRegion =
            cfg.label === 'enhanced' && footMode === 'bare' ? 'upperLeg.L' : 'foot.L';
          const targetPart = parts.find((p) => p.regionId === targetRegion && p.layerId === 'base')!;
          expect(targetPart, `${cfg.label} ${footMode}: ${targetRegion}`).toBeDefined();

          let minStanceY = Infinity;
          let maxStanceY = -Infinity;
          let minSoleX = Infinity;
          let maxSoleX = -Infinity;
          let minSoleZ = Infinity;
          let maxSoleZ = -Infinity;

          for (let s = 0; s < sampleCount; s++) {
            const phase = (s / sampleCount) * 2 * Math.PI;
            const t = (s / sampleCount) * cycleDuration;
            evaluateProceduralMotion(rig, motionCfg, t);
            const posed = evaluateLbsPositions(targetPart.geometry, rig);

            let frameMinY = Infinity;
            let soleX = 0;
            let soleZ = 0;
            let soleCount = 0;

            for (let i = 0; i < posed.length; i += 3) {
              const x = posed[i];
              const y = posed[i + 1];
              const z = posed[i + 2];
              expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
              if (y < frameMinY) frameMinY = y;
            }
            for (let i = 0; i < posed.length; i += 3) {
              if (posed[i + 1] <= frameMinY + 0.005) {
                soleX += posed[i];
                soleZ += posed[i + 2];
                soleCount += 1;
              }
            }

            // Stance window: left leg swings forward when sin(phase) > 0, presses ground when sin(phase) <= 0
            if (Math.sin(phase) <= 0 && soleCount > 0) {
              const avgX = soleX / soleCount;
              const avgZ = soleZ / soleCount;
              if (frameMinY < minStanceY) minStanceY = frameMinY;
              if (frameMinY > maxStanceY) maxStanceY = frameMinY;
              if (avgX < minSoleX) minSoleX = avgX;
              if (avgX > maxSoleX) maxSoleX = avgX;
              if (avgZ < minSoleZ) minSoleZ = avgZ;
              if (avgZ > maxSoleZ) maxSoleZ = avgZ;
            }
          }

          expect(Number.isFinite(minStanceY)).toBe(true);
          expect(Number.isFinite(maxStanceY)).toBe(true);
          const bounds = cfg.heightBounds[footMode];
          expect(minStanceY, `${cfg.label} ${footMode}: minStanceY`).toBeGreaterThanOrEqual(bounds.min);
          expect(maxStanceY, `${cfg.label} ${footMode}: maxStanceY`).toBeLessThanOrEqual(bounds.max);
          const inPlaceTravelX = maxSoleX - minSoleX;
          const inPlaceTravelZ = maxSoleZ - minSoleZ;
          // Diagnostic only: measures in-place sole travel over the local stance window, not world-space foot slide.
          // eslint-disable-next-line no-console
          console.log(
            `[12D-gait] Duchess ${cfg.label} (${footMode}): stanceMinY=${minStanceY.toFixed(4)}m..${maxStanceY.toFixed(4)}m (span ${(maxStanceY - minStanceY).toFixed(4)}m) | inPlaceTravelX=${inPlaceTravelX.toFixed(4)}m inPlaceTravelZ=${inPlaceTravelZ.toFixed(4)}m`,
          );
        } finally {
          parts.forEach((p) => p.geometry.dispose());
        }
      }
    }
  });

  it('generates independent floor-flush boot shell when bare sculpted foot is merged into lowerLeg/upperLeg', () => {
    const duchess = createMidnightDuchessProject();
    const withoutBootShell = cloneWithFootMode(duchess.proceduralBody, 'bare');
    withoutBootShell.guideRecipe!.regions['foot.L']!.overlays = [];
    const withBootShell = cloneWithFootMode(duchess.proceduralBody, 'bare');
    withBootShell.guideRecipe!.regions['foot.L']!.overlays = [
      {
        id: 'fitted_boot_L',
        type: 'shell',
        visible: true,
        tStart: 0,
        tEnd: 1,
        clearance: 0.002,
        thickness: 0.004,
        taper: 0,
        angleDeg: 0,
        curl: 0,
        motif: 'solid',
        valueA: '#1d1d22',
        valueB: '#1d1d22',
        motifScale: 1,
      },
    ];

    const bareParts = compileProceduralBody(withoutBootShell, duchess.proportions, {
      continuousKnees: 'both',
      sculptedFeet: true,
    });
    const shellParts = compileProceduralBody(withBootShell, duchess.proportions, {
      continuousKnees: 'both',
      sculptedFeet: true,
    });

    try {
      const bareLeg = bareParts.find((p) => p.regionId === 'upperLeg.L' && p.layerId === 'base')!;
      const shellLeg = shellParts.find((p) => p.regionId === 'upperLeg.L' && p.layerId === 'base')!;
      const bootOverlay = shellParts.find((p) => p.regionId === 'foot.L' && p.layerId === 'fitted_boot_L')!;

      expect(bootOverlay).toBeDefined();
      expect(bootOverlay.materialRole).toBe('overlay');
      expect(bootOverlay.diagnostics.unpairedEdges).toBe(0);
      expect(getBounds(bootOverlay.geometry).min.y).toBeCloseTo(0, 4);
      expect(proceduralBaseId(shellLeg.geometry)).toBe(proceduralBaseId(bareLeg.geometry));

      expect(bootOverlay.skinIndices).toBeDefined();
      expect(bootOverlay.skinWeights).toBeDefined();
      const wt = bootOverlay.skinWeights!;
      for (let i = 0; i < wt.length; i += 4) {
        const sum = wt[i] + wt[i + 1] + wt[i + 2] + wt[i + 3];
        expect(Number.isFinite(sum)).toBe(true);
        expect(sum).toBeCloseTo(1, 5);
      }
    } finally {
      bareParts.forEach((p) => p.geometry.dispose());
      shellParts.forEach((p) => p.geometry.dispose());
    }
  });
});
