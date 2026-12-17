import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { compileBodyGuideRecipe } from '../compiler';
import { resolveBodyRegionFrames } from '../frames';
import { createPlainFigureRecipe, createRegularHumanBodyRecipe, createRegularHumanPreset } from '../starters';
import { assembleProceduralCharacter } from '../../procedural/assemble';
import { createCanonicalRig } from '../../rig/canonicalRig';
import { CharacterProjectV1Schema } from '../../schema/characterSchema';
import { createStylizedMaterialBundle } from '../../shaders/noirToonMaterial';
import { compileWardrobeLayers, createDefaultFittedTopLayer } from '../../procedural/wardrobe';

function worldBoundingBox(mesh: THREE.Mesh): THREE.Box3 {
  mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
}

function skinnedWorldBoundingBox(mesh: THREE.SkinnedMesh): THREE.Box3 {
  const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  mesh.skeleton.update();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    mesh.applyBoneTransform(i, v);
    v.applyMatrix4(mesh.matrixWorld);
    box.expandByPoint(v);
  }
  return box;
}

describe('Regular Human neck, shoulder, and upper-arm transitions', () => {
  it('keeps shared plain figure defaults unchanged while refining dedicated Regular Human body regions', () => {
    const plain = createPlainFigureRecipe();
    const regular = createRegularHumanBodyRecipe();
    const preset = createRegularHumanPreset();

    expect(preset.proceduralBody.guideRecipe).toEqual(regular);
    // Shared plain figure stays untouched
    expect(plain.regions.neck!.sections).toHaveLength(3);
    expect(plain.regions['shoulder.L']!.sections).toHaveLength(3);
    expect(plain.regions['upperArm.L']!.sections).toHaveLength(4);

    // Untouched regions on Regular Human stay identical to plain figure
    expect(regular.regions.pelvis).toEqual(plain.regions.pelvis);
    expect(regular.regions.waist).toEqual(plain.regions.waist);
    expect(regular.regions['lowerArm.L']).toEqual(plain.regions['lowerArm.L']);
    expect(regular.regions['hand.L']).toEqual(plain.regions['hand.L']);
    expect(regular.regions['upperLeg.L']).toEqual(plain.regions['upperLeg.L']);
    expect(regular.regions['lowerLeg.L']).toEqual(plain.regions['lowerLeg.L']);
    expect(regular.regions['foot.L']).toEqual(plain.regions['foot.L']);
  });

  it('shapes a non-cylindrical anatomical neck with trapezius flare, mid-column waist, and forward cervical tilt', () => {
    const regular = createRegularHumanBodyRecipe();
    const neck = regular.regions.neck!;

    expect(neck.sections.length).toBeGreaterThanOrEqual(5);
    expect(neck.creaseAngleDeg).toBeGreaterThanOrEqual(60);
    expect(neck.sections[0].polygon.length).toBeGreaterThanOrEqual(8);

    const base = neck.sections[0];
    const waist = neck.sections[Math.floor(neck.sections.length / 2)];
    const jaw = neck.sections[neck.sections.length - 1];

    // Broad trapezius base tapering to a slimmer mid-neck waist
    expect(base.widthRatio).toBeGreaterThan(waist.widthRatio * 1.4);
    expect(base.depthRatio).toBeGreaterThan(waist.depthRatio * 1.15);
    // Gentle forward cervical tilt from base toward jaw seat
    expect(jaw.offsetV).toBeGreaterThan(base.offsetV + 0.08);
  });

  it('compiles closed symmetric neck, chest, shoulder, and upper-arm regions with continuous rest and raised-arm transitions', () => {
    const preset = createRegularHumanPreset();
    const compiled = compileBodyGuideRecipe(
      preset.proceduralBody.guideRecipe!,
      preset.proportions,
      preset.proceduralBody.profile,
    );

    const byRegion = new Map(compiled.map((p) => [p.regionId, p]));
    for (const id of ['chest', 'neck', 'shoulder.L', 'shoulder.R', 'upperArm.L', 'upperArm.R'] as const) {
      const part = byRegion.get(id)!;
      expect(part).toBeDefined();
      expect(part.diagnostics.unpairedEdges).toBe(0);
      expect(part.diagnostics.signedVolume).toBeGreaterThan(0);
    }

    // L/R symmetry on triangle count and volume
    expect(byRegion.get('shoulder.L')!.diagnostics.triangleCount).toBe(byRegion.get('shoulder.R')!.diagnostics.triangleCount);
    expect(byRegion.get('upperArm.L')!.diagnostics.triangleCount).toBe(byRegion.get('upperArm.R')!.diagnostics.triangleCount);
    expect(byRegion.get('shoulder.L')!.diagnostics.signedVolume).toBeCloseTo(
      byRegion.get('shoulder.R')!.diagnostics.signedVolume,
      5,
    );
    expect(byRegion.get('upperArm.L')!.diagnostics.signedVolume).toBeCloseTo(
      byRegion.get('upperArm.R')!.diagnostics.signedVolume,
      5,
    );

    // Assemble actual character and verify rest + raised-arm continuity
    const project = CharacterProjectV1Schema.parse({
      id: 'regular_human_transition_check',
      name: 'Regular Human',
      buildMode: 'procedural',
      proportions: preset.proportions,
      proceduralBody: { ...preset.proceduralBody, wardrobe: [] },
      material: preset.material,
      faceMask: preset.faceMask,
      parts: preset.parts,
    });
    const rig = createCanonicalRig();
    const bundle = createStylizedMaterialBundle(project.material);
    bundle.update(project.material, 'neutral_clay');
    const assembled = assembleProceduralCharacter(rig, project, bundle, false);

    try {
      const findSkinned = (regionId: string) =>
        rig.skinnedRoot.children.find((c) => c.userData.regionId === regionId) as THREE.SkinnedMesh;

      const chestMesh = findSkinned('chest');
      const neckMesh = findSkinned('neck');
      const shoulderL = findSkinned('shoulder.L');
      const upperArmL = findSkinned('upperArm.L');

      rig.rootGroup.updateMatrixWorld(true);
      const chestBox = worldBoundingBox(chestMesh);
      const neckBox = worldBoundingBox(neckMesh);
      const shoulderRest = skinnedWorldBoundingBox(shoulderL);
      const armRest = skinnedWorldBoundingBox(upperArmL);

      // Neck seats cleanly inside chest top without hovering
      expect(neckBox.min.y).toBeLessThan(chestBox.max.y - 0.02);
      // Shoulder sits inline with chest top (no raised hump) and overlaps chest medially
      expect(shoulderRest.max.y).toBeLessThanOrEqual(chestBox.max.y + 0.012);
      expect(shoulderRest.min.x).toBeLessThan(chestBox.max.x - 0.05);
      // Shoulder and upper arm overlap smoothly at rest
      expect(shoulderRest.max.x).toBeGreaterThan(armRest.min.x + 0.04);
      expect(armRest.max.y).toBeGreaterThan(shoulderRest.min.y + 0.04);

      // Raised-arm pose: abduct left arm ~80 deg and elevate clavicle slightly
      rig.bones['shoulder.L'].rotation.set(0, 0, 0.22);
      rig.bones['upperArm.L'].rotation.set(0, 0, 1.38);
      rig.rootGroup.updateMatrixWorld(true);

      const shoulderRaised = skinnedWorldBoundingBox(shoulderL);
      const armRaised = skinnedWorldBoundingBox(upperArmL);
      // Shoulder and raised upper arm remain overlapping in world space without detaching
      expect(shoulderRaised.intersectsBox(armRaised)).toBe(true);
      expect(shoulderRaised.max.x).toBeGreaterThan(armRaised.min.x + 0.005);
    } finally {
      assembled.dispose();
      bundle.dispose();
      compiled.forEach((p) => p.geometry.dispose());
    }
  });

  it('maintains clean fitted-top sleeve fit and deltoid clearance over the refined upper arm', () => {
    const preset = createRegularHumanPreset();
    const top = createDefaultFittedTopLayer('regular_human_top');
    const frames = resolveBodyRegionFrames(preset.proportions, preset.proceduralBody.profile);
    const upperArmFrame = frames['upperArm.L'];
    const upperArmRegion = preset.proceduralBody.guideRecipe!.regions['upperArm.L']!;

    const wardrobeParts = compileWardrobeLayers([top], preset.proceduralBody, preset.proportions);
    const sleeveUpperL = wardrobeParts.find((p) => p.pieceId === 'regular_human_top.sleeve_upper_L');
    expect(sleeveUpperL).toBeDefined();
    expect(sleeveUpperL!.diagnostics.unpairedEdges).toBe(0);
    expect(sleeveUpperL!.diagnostics.signedVolume).toBeGreaterThan(0);

    // Check radial clearance of the upper sleeve over the deltoid peak (t=0.08..0.22)
    // Sleeve linearly interpolates between t=0.02 and t=0.46 with +clearance inner wall
    const clearance = top.fit.clearance;
    const sampleWidth = (t: number) => {
      const secs = upperArmRegion.sections;
      let a = secs[0];
      let b = secs[secs.length - 1];
      let alpha = 0;
      for (let i = 0; i < secs.length - 1; i++) {
        if (t >= secs[i].t && t <= secs[i + 1].t) {
          a = secs[i];
          b = secs[i + 1];
          alpha = (t - a.t) / Math.max(1e-6, b.t - a.t);
          break;
        }
      }
      const neutralW = upperArmFrame.neutralHalfWidthStart + (upperArmFrame.neutralHalfWidthEnd - upperArmFrame.neutralHalfWidthStart) * t;
      const wRatio = a.widthRatio + (b.widthRatio - a.widthRatio) * alpha;
      const offU = (a.offsetU + (b.offsetU - a.offsetU) * alpha) * neutralW;
      // Lateral reach along -across
      return neutralW * wRatio - offU;
    };

    const sleeveStartLat = sampleWidth(0.02) + clearance;
    const sleeveMidLat = sampleWidth(0.51) + clearance;
    for (const tCheck of [0.08, 0.14, 0.22]) {
      const a = (tCheck - 0.02) / (0.51 - 0.02);
      const sleeveInnerLat = sleeveStartLat + (sleeveMidLat - sleeveStartLat) * a;
      const bareLat = sampleWidth(tCheck);
      expect(sleeveInnerLat).toBeGreaterThan(bareLat);
    }

    wardrobeParts.forEach((p) => p.geometry.dispose());
  });
});
