import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createRegularHumanPreset } from '../body/starters';
import { CANONICAL_BONES } from '../schema/characterSchema';
import { applyProportions, createCanonicalRig } from '../rig/canonicalRig';
import { createMidnightDuchessProject } from './midnightDuchessProject';
import { makeCharacterDocument, readCharacterDocument } from './document';
import { compileProceduralBody, proceduralBaseId } from './body';
import { createProceduralActor } from './runtime';
import {
  compileWardrobeLayers,
  createDefaultFittedTopLayer,
  createDefaultStructuredSkirtLayer,
} from './wardrobe';
import { createPuffySleeveRingSpec } from './wardrobeRings';
import { CharacterProjectV1Schema, ProportionsSchema } from '../schema/characterSchema';

describe('editable layered wardrobe (fitted top & structured skirt)', () => {
  it('compiles closed finite positive-volume fitted top and structured skirt without altering the underlying body', () => {
    const human = createRegularHumanPreset();
    const baseOnly = compileProceduralBody(human.proceduralBody, human.proportions);
    const baseFingerprints = baseOnly.map((p) => {
      const id = proceduralBaseId(p.geometry);
      p.geometry.dispose();
      return id;
    });

    const top = createDefaultFittedTopLayer('top_a');
    const skirt = createDefaultStructuredSkirtLayer('skirt_a');
    const layeredBody = { ...human.proceduralBody, wardrobe: [top, skirt] };

    const bodyAfter = compileProceduralBody(layeredBody, human.proportions);
    const afterFingerprints = bodyAfter.map((p) => {
      const id = proceduralBaseId(p.geometry);
      p.geometry.dispose();
      return id;
    });
    expect(afterFingerprints).toEqual(baseFingerprints);

    const wardrobeParts = compileWardrobeLayers(layeredBody.wardrobe, layeredBody, human.proportions);
    expect(wardrobeParts.length).toBeGreaterThanOrEqual(4); // bodice + sleeves + skirt
    for (const part of wardrobeParts) {
      expect(part.diagnostics.triangleCount).toBeGreaterThan(0);
      expect(part.diagnostics.unpairedEdges, part.pieceId).toBe(0);
      expect(part.diagnostics.signedVolume, part.pieceId).toBeGreaterThan(0);
      expect(part.diagnostics.minTriangleArea, part.pieceId).toBeGreaterThan(1e-7);
      part.geometry.dispose();
    }
  });

  it('resolves layer overlap geometrically on reorder, toggles visibility, and refits when proportions change', () => {
    const human = createRegularHumanPreset();
    const top = createDefaultFittedTopLayer('top_1');
    const skirt = createDefaultStructuredSkirtLayer('skirt_1');

    // Order 1: top inner, skirt outer
    const orderA = compileWardrobeLayers([top, skirt], human.proceduralBody, human.proportions);
    const skirtInner = orderA.find((p) => p.layerId === 'skirt_1')!;
    skirtInner.geometry.computeBoundingBox();
    const sizeSkirtOuter = skirtInner.geometry.boundingBox!.getSize(new THREE.Vector3());
    orderA.forEach((p) => p.geometry.dispose());

    // Order 2: skirt inner, top outer (skirt sits closer to waist/pelvis, top bodice clears outside)
    const orderB = compileWardrobeLayers([skirt, top], human.proceduralBody, human.proportions);
    const skirtFirst = orderB.find((p) => p.layerId === 'skirt_1')!;
    skirtFirst.geometry.computeBoundingBox();
    const sizeSkirtInner = skirtFirst.geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(sizeSkirtOuter.x).toBeGreaterThan(sizeSkirtInner.x);
    orderB.forEach((p) => p.geometry.dispose());

    // Hiding a garment suppresses only that layer
    const hiddenTop = compileWardrobeLayers([{ ...top, visible: false }, skirt], human.proceduralBody, human.proportions);
    expect(hiddenTop.some((p) => p.layerId === 'top_1')).toBe(false);
    expect(hiddenTop.some((p) => p.layerId === 'skirt_1')).toBe(true);
    hiddenTop.forEach((p) => p.geometry.dispose());

    // Proportion-driven refit expands bodice and skirt
    const broadProps = ProportionsSchema.parse({ ...human.proportions, torsoBulk: 1.35, hipWidth: 1.35 });
    const refitParts = compileWardrobeLayers([top, skirt], human.proceduralBody, broadProps);
    const broadSkirt = refitParts.find((p) => p.layerId === 'skirt_1')!;
    broadSkirt.geometry.computeBoundingBox();
    const sizeBroad = broadSkirt.geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(sizeBroad.x).toBeGreaterThan(sizeSkirtOuter.x);
    refitParts.forEach((p) => p.geometry.dispose());
  });

  it('persists layer state, order, and style across save/reopen and mounts in runtime actor', () => {
    const human = createRegularHumanPreset();
    const project = CharacterProjectV1Schema.parse({
      buildMode: 'procedural',
      proportions: human.proportions,
      proceduralBody: {
        ...human.proceduralBody,
        wardrobe: [
          createDefaultStructuredSkirtLayer('skirt_persist'),
          createDefaultFittedTopLayer('top_persist'),
        ],
      },
      material: human.material,
      faceMask: human.faceMask,
      parts: human.parts,
    });

    const roundTripped = readCharacterDocument(JSON.parse(JSON.stringify(makeCharacterDocument(project))));
    expect(roundTripped.project.proceduralBody.wardrobe?.map((l) => l.id)).toEqual([
      'skirt_persist',
      'top_persist',
    ]);

    const actor = createProceduralActor(roundTripped, 'dusk_arena');
    try {
      const wardrobeNodes = actor.rig.skinnedRoot.children.filter((c) => c.userData.wardrobeLayerId);
      expect(wardrobeNodes.some((c) => c.userData.wardrobeLayerId === 'skirt_persist')).toBe(true);
      expect(wardrobeNodes.some((c) => c.userData.wardrobeLayerId === 'top_persist')).toBe(true);
      actor.update(1 / 60, 'walk');
    } finally {
      actor.dispose();
    }
  });

  it('orients skirt UVs vertically for pleat stripes, forms readable pleats with tailored A-line profile, preserves waist/hip clearance, and blends hem skinning to thighs', () => {
    const human = createRegularHumanPreset();
    const top = createDefaultFittedTopLayer('top_diag');
    const skirt = createDefaultStructuredSkirtLayer('skirt_diag');
    const parts = compileWardrobeLayers([top, skirt], human.proceduralBody, human.proportions);
    const skirtPart = parts.find((p) => p.layerId === 'skirt_diag')!;
    const geom = skirtPart.geometry;
    const pos = geom.getAttribute('position') as THREE.BufferAttribute;
    const uv = geom.getAttribute('uv') as THREE.BufferAttribute;
    const skinIdx = geom.getAttribute('skinIndex') as THREE.BufferAttribute;
    const skinW = geom.getAttribute('skinWeight') as THREE.BufferAttribute;

    try {
      expect(skirtPart.diagnostics.unpairedEdges).toBe(0);
      expect(skirtPart.diagnostics.signedVolume).toBeGreaterThan(0);

      geom.computeBoundingBox();
      const box = geom.boundingBox!;
      const yMin = box.min.y;
      const yMax = box.max.y;
      const ySpan = yMax - yMin;

      // Tailored A-line width (not an oversized hoop-skirt cone > 0.72m wide)
      const totalWidth = box.max.x - box.min.x;
      expect(totalWidth).toBeGreaterThan(0.36);
      expect(totalWidth).toBeLessThan(0.68);

      // Measure waist vs hem radial ranges & verify distinct pleats at hem while waistband stays smooth
      const waistRadii: number[] = [];
      const hemRadii: number[] = [];
      let outerVertsWithVerticalU = 0;
      let outerVertCount = 0;
      let waistOnlyHips = true;
      let hemHasLegBlend = false;

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const r = Math.hypot(x, z);
        const u = uv.getX(i);
        const v = uv.getY(i);

        if (y > yMax - ySpan * 0.03) {
          waistRadii.push(r);
          // Waistband vertices must stay rigidly weighted to hips (bone 0 or hips weight 1)
          const w0 = skinW.getX(i);
          const w1 = skinW.getY(i);
          const w2 = skinW.getZ(i);
          if (Math.abs(w0 - 1) > 1e-4 || w1 > 1e-4 || w2 > 1e-4) {
            waistOnlyHips = false;
          }
        }
        if (y < yMin + ySpan * 0.03) {
          hemRadii.push(r);
          const wSum = skinW.getX(i) + skinW.getY(i) + skinW.getZ(i) + skinW.getW(i);
          expect(wSum).toBeCloseTo(1, 4);
          if (skinW.getY(i) > 0.05 || skinW.getZ(i) > 0.05) {
            hemHasLegBlend = true;
          }
        }

        // Check outer-surface vertices (v !== 0.5 constant lining) correlate UV.x with height
        if (Math.abs(v - 0.5) > 1e-5) {
          outerVertCount++;
          const expectedU = (y - yMin) / Math.max(1e-5, ySpan);
          if (Math.abs(u - expectedU) < 0.08) {
            outerVertsWithVerticalU++;
          }
        }
      }

      // UV.x tracks vertical height (so shader stripe motif on UV.y runs vertically along pleats, never horizontally)
      expect(outerVertCount).toBeGreaterThan(0);
      expect(outerVertsWithVerticalU / outerVertCount).toBeGreaterThan(0.95);

      // Waistband stays snug and narrower than hem; hem shows crisp alternating pleat ridges & valleys
      const waistMax = Math.max(...waistRadii);
      const hemMin = Math.min(...hemRadii);
      const hemMax = Math.max(...hemRadii);
      expect(hemMax).toBeGreaterThan(waistMax * 1.35);
      expect((hemMax - hemMin) / hemMax).toBeGreaterThan(0.08);

      // Skinning: waist locked to hips, hem blends smoothly with thighs for walk motion
      expect(waistOnlyHips).toBe(true);
      expect(hemHasLegBlend).toBe(true);
      expect(skinIdx.count).toBe(pos.count);

      // Hip clearance: compare skirt bounding width at pelvis height against Regular Human pelvis body part
      const bodyParts = compileProceduralBody(human.proceduralBody, human.proportions);
      try {
        const pelvisPart = bodyParts.find((p) => p.regionId === 'pelvis')!;
        pelvisPart.geometry.computeBoundingBox();
        const pelvisBox = pelvisPart.geometry.boundingBox!;
        const pelvisMidY = (pelvisBox.min.y + pelvisBox.max.y) * 0.5;
        const pelvisHalfX = (pelvisBox.max.x - pelvisBox.min.x) * 0.5;
        let skirtMinXAtPelvis = Infinity;
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          if (Math.abs(y - pelvisMidY) < 0.04 && Math.abs(pos.getZ(i)) < 0.05) {
            skirtMinXAtPelvis = Math.min(skirtMinXAtPelvis, Math.abs(pos.getX(i)));
          }
        }
        expect(skirtMinXAtPelvis).toBeGreaterThan(pelvisHalfX);
      } finally {
        bodyParts.forEach((p) => p.geometry.dispose());
      }
    } finally {
      parts.forEach((p) => p.geometry.dispose());
    }
  });

  it('welds long sleeves across continuous elbows, blends 3/4 sleeve cuffs in the elbow span, and leaves default elbows=none unchanged', () => {
    const duchess34 = createMidnightDuchessProject();
    const longTop = createDefaultFittedTopLayer('top_long');
    longTop.fit.sleeveLength = 0.72;
    const duchessLongBody = {
      ...duchess34.proceduralBody,
      wardrobe: [longTop],
    };

    // 1. Default elbows='none' parity (same as omitting options)
    const default34A = compileWardrobeLayers(duchess34.proceduralBody.wardrobe, duchess34.proceduralBody, duchess34.proportions);
    const default34B = compileWardrobeLayers(duchess34.proceduralBody.wardrobe, duchess34.proceduralBody, duchess34.proportions, { continuousElbows: 'none' });
    expect(default34B.map((p) => proceduralBaseId(p.geometry))).toEqual(default34A.map((p) => proceduralBaseId(p.geometry)));
    default34A.forEach((p) => p.geometry.dispose());
    default34B.forEach((p) => p.geometry.dispose());

    const defaultLongA = compileWardrobeLayers(duchessLongBody.wardrobe, duchessLongBody, duchess34.proportions);
    const defaultLongB = compileWardrobeLayers(duchessLongBody.wardrobe, duchessLongBody, duchess34.proportions, { continuousElbows: 'none' });
    expect(defaultLongB.map((p) => proceduralBaseId(p.geometry))).toEqual(defaultLongA.map((p) => proceduralBaseId(p.geometry)));
    // Baseline emits separate sleeve_upper and sleeve_lower for long sleeves
    expect(defaultLongA.some((p) => p.pieceId === 'top_long.sleeve_upper_L')).toBe(true);
    expect(defaultLongA.some((p) => p.pieceId === 'top_long.sleeve_lower_L')).toBe(true);
    defaultLongA.forEach((p) => p.geometry.dispose());
    defaultLongB.forEach((p) => p.geometry.dispose());

    // 2. Long sleeve (0.72) with continuousElbows='both': welded watertight mesh + 3-ring normalized weights
    const weldedLong = compileWardrobeLayers(duchessLongBody.wardrobe, duchessLongBody, duchess34.proportions, { continuousElbows: 'both' });
    try {
      expect(weldedLong.some((p) => p.pieceId === 'top_long.sleeve_lower_L')).toBe(false);
      expect(weldedLong.some((p) => p.pieceId === 'top_long.sleeve_lower_R')).toBe(false);
      const sleeveL = weldedLong.find((p) => p.pieceId === 'top_long.sleeve_upper_L')!;
      expect(sleeveL.diagnostics.unpairedEdges).toBe(0);
      expect(sleeveL.diagnostics.signedVolume).toBeGreaterThan(0);

      const iUpperL = CANONICAL_BONES.indexOf('upperArm.L');
      const iLowerL = CANONICAL_BONES.indexOf('lowerArm.L');
      const skinIdx = sleeveL.geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
      const skinW = sleeveL.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
      const seenWeights = new Set<string>();
      for (let i = 0; i < skinIdx.count; i++) {
        const b0 = skinIdx.getX(i);
        const b1 = skinIdx.getY(i);
        const w0 = skinW.getX(i);
        const w1 = skinW.getY(i);
        expect(w0 + w1).toBeCloseTo(1, 4);
        if (b0 === iUpperL && b1 === iLowerL) {
          seenWeights.add(`${w0.toFixed(2)}/${w1.toFixed(2)}`);
        }
      }
      expect(seenWeights.has('0.85/0.15')).toBe(true);
      expect(seenWeights.has('0.50/0.50')).toBe(true);
      expect(seenWeights.has('0.15/0.85')).toBe(true);

      // Verify deformed long sleeve clears welded arm elbow at 90° and 120° flexion
      const rig = createCanonicalRig();
      applyProportions(rig, duchess34.proportions);
      rig.rootGroup.updateMatrixWorld(true);
      rig.skeleton.calculateInverses();

      const armParts = compileProceduralBody(duchessLongBody, duchess34.proportions, { continuousElbows: 'both' });
      const armPartL = armParts.find((p) => p.regionId === 'upperArm.L')!;
      const armMesh = new THREE.SkinnedMesh(armPartL.geometry);
      armMesh.bind(rig.skeleton, rig.skinnedRoot.matrixWorld);
      const sleeveMesh = new THREE.SkinnedMesh(sleeveL.geometry);
      sleeveMesh.bind(rig.skeleton, rig.skinnedRoot.matrixWorld);

      for (const deg of [90, 120]) {
        rig.bones['lowerArm.L'].rotation.x = -THREE.MathUtils.degToRad(deg);
        rig.rootGroup.updateMatrixWorld(true);
        const elbowWorld = new THREE.Vector3();
        rig.bones['lowerArm.L'].getWorldPosition(elbowWorld);

        // Compare deformed elbow hinge ring clearance around the deformed arm centroid (where 10A flagged posterior poke-through)
        const collectHingePts = (mesh: THREE.SkinnedMesh) => {
          const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
          const sw = mesh.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
          const pts: THREE.Vector3[] = [];
          for (let i = 0; i < pos.count; i++) {
            const w0 = sw.getX(i);
            const w1 = sw.getY(i);
            if (Math.abs(w0 - 0.5) < 0.05 && Math.abs(w1 - 0.5) < 0.05) {
              const v = new THREE.Vector3().fromBufferAttribute(pos, i);
              mesh.applyBoneTransform(i, v);
              pts.push(v);
            }
          }
          return pts;
        };

        const armPts = collectHingePts(armMesh);
        const sleevePts = collectHingePts(sleeveMesh);
        expect(armPts.length).toBeGreaterThan(0);
        expect(sleevePts.length).toBeGreaterThan(0);

        const centroid = armPts.reduce((acc, p) => acc.add(p), new THREE.Vector3()).divideScalar(armPts.length);
        const armAvgR = armPts.reduce((sum, p) => sum + p.distanceTo(centroid), 0) / armPts.length;
        const sleeveAvgR = sleevePts.reduce((sum, p) => sum + p.distanceTo(centroid), 0) / sleevePts.length;
        expect(sleeveAvgR).toBeGreaterThan(armAvgR + 0.008);

        // Posterior olecranon pole (minimum Z behind elbow): sleeve extends strictly behind bare arm
        const armMinZ = Math.min(...armPts.map((p) => p.z));
        const sleeveMinZ = Math.min(...sleevePts.map((p) => p.z));
        expect(sleeveMinZ).toBeLessThan(armMinZ - 0.002);
        void elbowWorld;
      }

      armParts.forEach((p) => p.geometry.dispose());
      rig.helper.dispose();
      rig.skeleton.dispose();
    } finally {
      weldedLong.forEach((p) => p.geometry.dispose());
    }

    // 3. Duchess 3/4 sleeve (0.50) with continuousElbows='both': distal cuff blends with elbow span
    const blended34 = compileWardrobeLayers(duchess34.proceduralBody.wardrobe, duchess34.proceduralBody, duchess34.proportions, { continuousElbows: 'both' });
    try {
      const sleeve34L = blended34.find((p) => p.pieceId.endsWith('sleeve_upper_L'))!;
      expect(sleeve34L.diagnostics.unpairedEdges).toBe(0);
      const skinIdx = sleeve34L.geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
      const skinW = sleeve34L.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
      const iUpperL = CANONICAL_BONES.indexOf('upperArm.L');
      const iLowerL = CANONICAL_BONES.indexOf('lowerArm.L');
      let hasBlendedCuff = false;
      for (let i = 0; i < skinIdx.count; i++) {
        if (skinIdx.getX(i) === iUpperL && skinIdx.getY(i) === iLowerL && skinW.getY(i) > 0.25) {
          hasBlendedCuff = true;
        }
      }
      expect(hasBlendedCuff).toBe(true);
    } finally {
      blended34.forEach((p) => p.geometry.dispose());
    }
  });

  it('compiles ring_garment layers through compileWardrobeLayers and restores bare skin when hidden or removed', () => {
    const human = createRegularHumanPreset();
    const baseFingerprints = compileProceduralBody(human.proceduralBody, human.proportions).map((p) => {
      const id = proceduralBaseId(p.geometry);
      p.geometry.dispose();
      return id;
    });

    const ringLayer = {
      id: 'puff_L',
      name: 'Puffy Sleeve L',
      kind: 'ring_garment' as const,
      anchors: ['upperArm.L', 'lowerArm.L'],
      visible: true,
      fit: { clearance: 0.006, thickness: 0.006, length: 0.85, flare: 0.28, hipEase: 0.025, waistOffset: 0, sleeveLength: 0.72, neckline: 0.12 },
      style: { primaryColor: '#efe9df', secondaryColor: '#cfc1b2', motif: 'solid' as const, motifScale: 6 },
      rings: createPuffySleeveRingSpec('L'),
    };

    const parts = compileWardrobeLayers([ringLayer], human.proceduralBody, human.proportions);
    expect(parts).toHaveLength(1);
    expect(parts[0].kind).toBe('ring_garment');
    expect(parts[0].diagnostics.unpairedEdges).toBe(0);
    expect(parts[0].diagnostics.signedVolume).toBeGreaterThan(0);
    parts.forEach((p) => p.geometry.dispose());

    const hidden = compileWardrobeLayers([{ ...ringLayer, visible: false }], human.proceduralBody, human.proportions);
    expect(hidden).toHaveLength(0);

    const bodyAfter = compileProceduralBody({ ...human.proceduralBody, wardrobe: [] }, human.proportions).map((p) => {
      const id = proceduralBaseId(p.geometry);
      p.geometry.dispose();
      return id;
    });
    expect(bodyAfter).toEqual(baseFingerprints);
  });
});
