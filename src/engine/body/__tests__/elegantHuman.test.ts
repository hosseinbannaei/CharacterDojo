import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { compileBodyGuideRecipe } from '../compiler';
import { resolveBodyRegionFrames } from '../frames';
import {
  createElegantHumanBodyRecipe,
  createElegantHumanPreset,
  createPlainFigureRecipe,
  createRegularHumanBodyRecipe,
  createRegularHumanPreset,
  type FullCharacterPreset,
} from '../starters';
import { assembleProceduralCharacter } from '../../procedural/assemble';
import { createCanonicalRig } from '../../rig/canonicalRig';
import { CharacterProjectV1Schema } from '../../schema/characterSchema';
import { createStylizedMaterialBundle } from '../../shaders/noirToonMaterial';
import {
  compileWardrobeLayers,
  createDefaultFittedTopLayer,
  createDefaultStructuredSkirtLayer,
} from '../../procedural/wardrobe';
import { createMidnightDuchessProject } from '../../procedural/midnightDuchessProject';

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

function measureAssembledPreset(preset: FullCharacterPreset) {
  const project = CharacterProjectV1Schema.parse({
    id: `${preset.id}_measure`,
    name: preset.label,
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
    rig.rootGroup.updateMatrixWorld(true);
    const findSkinned = (regionId: string) =>
      rig.skinnedRoot.children.find((c) => c.userData.regionId === regionId) as THREE.SkinnedMesh;

    const headMesh = findSkinned('head');
    const neckMesh = findSkinned('neck');
    const chestMesh = findSkinned('chest');
    const waistMesh = findSkinned('waist');
    const pelvisMesh = findSkinned('pelvis');
    const shoulderL = findSkinned('shoulder.L');
    const shoulderR = findSkinned('shoulder.R');
    const upperArmL = findSkinned('upperArm.L');
    const lowerArmL = findSkinned('lowerArm.L');
    const upperLegL = findSkinned('upperLeg.L');
    const lowerLegL = findSkinned('lowerLeg.L');
    const footL = findSkinned('foot.L');

    const headBox = skinnedWorldBoundingBox(headMesh);
    const neckBox = skinnedWorldBoundingBox(neckMesh);
    const chestBox = skinnedWorldBoundingBox(chestMesh);
    const waistBox = skinnedWorldBoundingBox(waistMesh);
    const pelvisBox = skinnedWorldBoundingBox(pelvisMesh);
    const shoulderLBox = skinnedWorldBoundingBox(shoulderL);
    const shoulderRBox = skinnedWorldBoundingBox(shoulderR);
    const upperArmLBox = skinnedWorldBoundingBox(upperArmL);
    const lowerArmLBox = skinnedWorldBoundingBox(lowerArmL);
    const upperLegLBox = skinnedWorldBoundingBox(upperLegL);
    const lowerLegLBox = skinnedWorldBoundingBox(lowerLegL);
    const footLBox = skinnedWorldBoundingBox(footL);

    const headHeight = headBox.max.y - headBox.min.y;
    const totalHeight = headBox.max.y - footLBox.min.y;
    const headsTall = totalHeight / headHeight;
    const shoulderTopY = Math.max(shoulderLBox.max.y, shoulderRBox.max.y);
    const exposedNeckHeight = headBox.min.y - shoulderTopY;
    const shoulderSpan = shoulderLBox.max.x - shoulderRBox.min.x;
    const pelvisWidth = pelvisBox.max.x - pelvisBox.min.x;
    const legRatio = (pelvisBox.min.y - footLBox.min.y) / totalHeight;

    let bodyTris = 0;
    let bodyMeshes = 0;
    for (const child of rig.skinnedRoot.children) {
      if (child instanceof THREE.SkinnedMesh && child.userData.regionId && child.userData.regionId !== 'head') {
        const idx = child.geometry.index;
        const pos = child.geometry.getAttribute('position');
        bodyTris += idx ? idx.count / 3 : pos.count / 3;
        bodyMeshes += 1;
      }
    }

    return {
      headHeight,
      totalHeight,
      headsTall,
      exposedNeckHeight,
      shoulderSpan,
      pelvisWidth,
      legRatio,
      bodyTris,
      bodyMeshes,
      headBox,
      neckBox,
      chestBox,
      waistBox,
      pelvisBox,
      shoulderLBox,
      upperArmLBox,
      lowerArmLBox,
      upperLegLBox,
      lowerLegLBox,
      footLBox,
    };
  } finally {
    assembled.dispose();
    bundle.dispose();
  }
}

describe('Elegant Human body preset', () => {
  it('preserves Plain Figure and Regular Human recipes and presets completely unchanged', () => {
    const plain = createPlainFigureRecipe();
    const regular = createRegularHumanBodyRecipe();
    const regularPreset = createRegularHumanPreset();
    const elegant = createElegantHumanBodyRecipe();
    const elegantPreset = createElegantHumanPreset();

    expect(regularPreset.id).toBe('regular_human_v1');
    expect(regularPreset.proceduralBody.guideRecipe).toEqual(regular);
    expect(regular.id).toBe('plain_figure_v1');
    expect(plain.regions.pelvis!.sections).toHaveLength(3);
    expect(regular.regions.pelvis).toEqual(plain.regions.pelvis);

    expect(elegantPreset.id).toBe('elegant_human_v1');
    expect(elegantPreset.label).toBe('Elegant Human');
    expect(elegantPreset.proceduralBody.guideRecipe).toEqual(elegant);
    expect(elegant.id).toBe('elegant_human_v1');
    expect(elegant.starter).toBe('custom');
    // Shares identical head, hair, face, and material defaults with Regular Human for matched comparison
    expect(elegantPreset.proceduralBody.headRecipe).toEqual(regularPreset.proceduralBody.headRecipe);
    expect(elegantPreset.proceduralBody.hairRecipe).toEqual(regularPreset.proceduralBody.hairRecipe);
    expect(elegantPreset.proceduralBody.face).toBe(regularPreset.proceduralBody.face);
    expect(elegantPreset.material).toEqual(regularPreset.material);
  });

  it('achieves mature ~7.5–8 heads tall proportions with shorter neck, graceful shoulders, and longer balanced legs than Regular Human', () => {
    const regular = measureAssembledPreset(createRegularHumanPreset());
    const elegant = measureAssembledPreset(createElegantHumanPreset());

    // Log metrics for review alongside visual captures
    console.log(
      'ELEGANT_VS_REGULAR_METRICS',
      JSON.stringify({
        regular: {
          totalHeight: Number(regular.totalHeight.toFixed(4)),
          headHeight: Number(regular.headHeight.toFixed(4)),
          headsTall: Number(regular.headsTall.toFixed(2)),
          exposedNeckHeight: Number(regular.exposedNeckHeight.toFixed(4)),
          shoulderSpan: Number(regular.shoulderSpan.toFixed(4)),
          pelvisWidth: Number(regular.pelvisWidth.toFixed(4)),
          legRatio: Number(regular.legRatio.toFixed(3)),
          bodyTris: regular.bodyTris,
        },
        elegant: {
          totalHeight: Number(elegant.totalHeight.toFixed(4)),
          headHeight: Number(elegant.headHeight.toFixed(4)),
          headsTall: Number(elegant.headsTall.toFixed(2)),
          exposedNeckHeight: Number(elegant.exposedNeckHeight.toFixed(4)),
          shoulderSpan: Number(elegant.shoulderSpan.toFixed(4)),
          pelvisWidth: Number(elegant.pelvisWidth.toFixed(4)),
          legRatio: Number(elegant.legRatio.toFixed(3)),
          bodyTris: elegant.bodyTris,
        },
      }),
    );

    // Mature 7.5–8.2 heads tall band
    expect(elegant.headsTall).toBeGreaterThanOrEqual(7.4);
    expect(elegant.headsTall).toBeLessThanOrEqual(8.3);
    // Shorter exposed anatomical neck than Regular Human
    expect(elegant.exposedNeckHeight).toBeLessThan(regular.exposedNeckHeight - 0.015);
    // More graceful (narrower) shoulder line than Regular Human
    expect(elegant.shoulderSpan).toBeLessThan(regular.shoulderSpan - 0.015);
    // Longer balanced leg proportion than Regular Human
    expect(elegant.legRatio).toBeGreaterThan(regular.legRatio + 0.015);
    // Affordable triangle budget
    expect(elegant.bodyTris).toBeLessThanOrEqual(3600);
  });

  it('defines waist taper, coherent pelvis, and elegant limb taper with closed symmetric manifold geometry', () => {
    const preset = createElegantHumanPreset();
    const recipe = preset.proceduralBody.guideRecipe!;
    const frames = resolveBodyRegionFrames(preset.proportions, preset.proceduralBody.profile);
    const compiled = compileBodyGuideRecipe(recipe, preset.proportions, preset.proceduralBody.profile);

    try {
      const byRegion = new Map(compiled.map((p) => [p.regionId, p]));
      for (const part of compiled) {
        expect(part.diagnostics.unpairedEdges).toBe(0);
        expect(part.diagnostics.signedVolume).toBeGreaterThan(0);
      }

      // L/R symmetry across all paired regions
      for (const baseId of ['shoulder', 'upperArm', 'lowerArm', 'hand', 'upperLeg', 'lowerLeg', 'foot'] as const) {
        const left = byRegion.get(`${baseId}.L`)!;
        const right = byRegion.get(`${baseId}.R`)!;
        expect(left.diagnostics.triangleCount).toBe(right.diagnostics.triangleCount);
        expect(left.diagnostics.signedVolume).toBeCloseTo(right.diagnostics.signedVolume, 5);
      }

      // Defined waist: natural waist is distinctly narrower than both hip fullness and upper chest
      const waistSec = recipe.regions.waist!.sections;
      const pelvisSec = recipe.regions.pelvis!.sections;
      const chestSec = recipe.regions.chest!.sections;
      const waistMinW = Math.min(
        ...waistSec.map((s) => {
          const nw = frames.waist.neutralHalfWidthStart + (frames.waist.neutralHalfWidthEnd - frames.waist.neutralHalfWidthStart) * s.t;
          return nw * s.widthRatio;
        }),
      );
      const pelvisMaxW = Math.max(
        ...pelvisSec.map((s) => {
          const nw = frames.pelvis.neutralHalfWidthStart + (frames.pelvis.neutralHalfWidthEnd - frames.pelvis.neutralHalfWidthStart) * s.t;
          return nw * s.widthRatio;
        }),
      );
      const chestMaxW = Math.max(
        ...chestSec.map((s) => {
          const nw = frames.chest.neutralHalfWidthStart + (frames.chest.neutralHalfWidthEnd - frames.chest.neutralHalfWidthStart) * s.t;
          return nw * s.widthRatio;
        }),
      );
      expect(waistMinW / pelvisMaxW).toBeLessThan(0.76);
      expect(waistMinW / chestMaxW).toBeLessThan(0.76);

      // Coherent pelvis: smooth 10-gon without sharp wedge creases or extreme rearward spike
      expect(pelvisSec.length).toBeGreaterThanOrEqual(5);
      expect(pelvisSec[0].polygon.length).toBeGreaterThanOrEqual(10);
      expect(Math.min(...pelvisSec.map((s) => s.offsetV))).toBeGreaterThan(-0.12);

      // Elegant limb taper: thigh narrows to knee, calf blooms then narrows cleanly to ankle, forearm narrows to wrist
      const upperLegSec = recipe.regions['upperLeg.L']!.sections;
      const lowerLegSec = recipe.regions['lowerLeg.L']!.sections;
      const lowerArmSec = recipe.regions['lowerArm.L']!.sections;
      expect(upperLegSec[upperLegSec.length - 1].widthRatio).toBeLessThan(upperLegSec[1].widthRatio * 0.82);
      expect(lowerLegSec[lowerLegSec.length - 1].widthRatio).toBeLessThan(lowerLegSec[2].widthRatio * 0.68);
      expect(lowerArmSec[lowerArmSec.length - 1].widthRatio).toBeLessThan(lowerArmSec[1].widthRatio * 0.72);
    } finally {
      compiled.forEach((p) => p.geometry.dispose());
    }
  });

  it('maintains shoulder-arm continuity in raised-arm pose, clean wardrobe compilation, and schema round-trip', () => {
    const preset = createElegantHumanPreset();
    const top = createDefaultFittedTopLayer('elegant_top');
    const skirt = createDefaultStructuredSkirtLayer('elegant_skirt');

    // Schema round-trip without modifying schema
    const project = CharacterProjectV1Schema.parse({
      id: 'elegant_human_roundtrip',
      name: preset.label,
      buildMode: 'procedural',
      proportions: preset.proportions,
      proceduralBody: { ...preset.proceduralBody, wardrobe: [top, skirt] },
      material: preset.material,
      faceMask: preset.faceMask,
      parts: preset.parts,
    });
    const reparsed = CharacterProjectV1Schema.parse(JSON.parse(JSON.stringify(project)));
    expect(reparsed.proceduralBody.guideRecipe).toEqual(
      JSON.parse(JSON.stringify(preset.proceduralBody.guideRecipe)),
    );

    // Wardrobe compiles cleanly on Elegant Human with closed positive-volume meshes
    const wardrobeParts = compileWardrobeLayers([top, skirt], preset.proceduralBody, preset.proportions);
    expect(wardrobeParts.length).toBeGreaterThanOrEqual(6);
    for (const part of wardrobeParts) {
      expect(part.diagnostics.unpairedEdges).toBe(0);
      expect(part.diagnostics.signedVolume).toBeGreaterThan(0);
      part.geometry.dispose();
    }

    // Verify Fitted Top bodice chord (sampled at chest t=0.08, 0.50, chestTEnd) clears chest front & back
    const frames = resolveBodyRegionFrames(preset.proportions, preset.proceduralBody.profile);
    const chestFrame = frames.chest;
    const chestSecs = preset.proceduralBody.guideRecipe!.regions.chest!.sections;
    const sampleChestFB = (t: number) => {
      let a = chestSecs[0];
      let b = chestSecs[chestSecs.length - 1];
      let alpha = 0;
      for (let i = 0; i < chestSecs.length - 1; i++) {
        if (t >= chestSecs[i].t && t <= chestSecs[i + 1].t) {
          a = chestSecs[i];
          b = chestSecs[i + 1];
          alpha = (t - a.t) / Math.max(1e-6, b.t - a.t);
          break;
        }
      }
      const nd = chestFrame.neutralHalfDepthStart + (chestFrame.neutralHalfDepthEnd - chestFrame.neutralHalfDepthStart) * t;
      const dRatio = a.depthRatio + (b.depthRatio - a.depthRatio) * alpha;
      const offV = (a.offsetV + (b.offsetV - a.offsetV) * alpha) * nd;
      const maxY = Math.max(...a.polygon.map((p) => p.y));
      const minY = Math.min(...a.polygon.map((p) => p.y));
      return { front: nd * dRatio * maxY + offV, back: nd * dRatio * minY + offV };
    };
    const clearance = top.fit.clearance;
    const chestTEnd = Math.max(0.55, Math.min(0.98, 0.96 - top.fit.neckline * 0.65));
    const r08 = sampleChestFB(0.08);
    const r50 = sampleChestFB(0.5);
    const rEnd = sampleChestFB(chestTEnd);
    for (const tCheck of [0.24, 0.36, 0.48]) {
      const a = (tCheck - 0.08) / (0.5 - 0.08);
      const bodiceFront = r08.front + clearance + (r50.front - r08.front) * a;
      const bodiceBack = r08.back - clearance + (r50.back - r08.back) * a;
      const bare = sampleChestFB(tCheck);
      expect(bodiceFront).toBeGreaterThan(bare.front + 0.002);
      expect(bodiceBack).toBeLessThan(bare.back - 0.002);
    }
    for (const tCheck of [0.62, 0.72]) {
      const a = (tCheck - 0.5) / (chestTEnd - 0.5);
      const bodiceFront = r50.front + clearance + (rEnd.front - r50.front) * a;
      const bodiceBack = r50.back - clearance + (rEnd.back - r50.back) * a;
      const bare = sampleChestFB(tCheck);
      expect(bodiceFront).toBeGreaterThan(bare.front + 0.002);
      expect(bodiceBack).toBeLessThan(bare.back - 0.002);
    }

    // Raised-arm continuity on assembled character
    const rig = createCanonicalRig();
    const bundle = createStylizedMaterialBundle(project.material);
    bundle.update(project.material, 'neutral_clay');
    const assembled = assembleProceduralCharacter(rig, project, bundle, false);
    try {
      const shoulderL = rig.skinnedRoot.children.find((c) => c.userData.regionId === 'shoulder.L') as THREE.SkinnedMesh;
      const upperArmL = rig.skinnedRoot.children.find((c) => c.userData.regionId === 'upperArm.L') as THREE.SkinnedMesh;
      rig.bones['shoulder.L'].rotation.set(0, 0, 0.22);
      rig.bones['upperArm.L'].rotation.set(0, 0, 1.38);
      rig.rootGroup.updateMatrixWorld(true);
      const shoulderRaised = skinnedWorldBoundingBox(shoulderL);
      const armRaised = skinnedWorldBoundingBox(upperArmL);
      expect(shoulderRaised.intersectsBox(armRaised)).toBe(true);
    } finally {
      assembled.dispose();
      bundle.dispose();
    }
  });

  it('sculpts a natural anatomical side S-curve and preserves Midnight Duchess wardrobe clearance', () => {
    const preset = createElegantHumanPreset();
    const duchess = createMidnightDuchessProject();
    const recipe = preset.proceduralBody.guideRecipe!;
    const frames = resolveBodyRegionFrames(preset.proportions, preset.proceduralBody.profile);

    const sampleRegionFB = (regionId: 'pelvis' | 'waist' | 'chest' | 'neck' | 'upperLeg.L' | 'lowerLeg.L', t: number) => {
      const frame = frames[regionId];
      const secs = recipe.regions[regionId]!.sections;
      let a = secs[0];
      let b = secs[secs.length - 1];
      let alpha = 0;
      if (t <= a.t) {
        b = a;
      } else if (t >= b.t) {
        a = b;
      } else {
        for (let i = 0; i < secs.length - 1; i++) {
          if (t >= secs[i].t && t <= secs[i + 1].t) {
            a = secs[i];
            b = secs[i + 1];
            alpha = (t - a.t) / Math.max(1e-6, b.t - a.t);
            break;
          }
        }
      }
      const nd = frame.neutralHalfDepthStart + (frame.neutralHalfDepthEnd - frame.neutralHalfDepthStart) * t;
      const dRatio = a.depthRatio + (b.depthRatio - a.depthRatio) * alpha;
      const offV = (a.offsetV + (b.offsetV - a.offsetV) * alpha) * nd;
      const maxY = Math.max(...a.polygon.map((p) => p.y));
      const minY = Math.min(...a.polygon.map((p) => p.y));
      const baseZ = frame.start[2] + (frame.end[2] - frame.start[2]) * t;
      return {
        center: baseZ + offV,
        front: baseZ + nd * dRatio * maxY + offV,
        back: baseZ + nd * dRatio * minY + offV,
        halfDepth: nd * dRatio,
      };
    };

    // 1. Natural spinal S-curve: thoracic back -> inward lumbar hollow -> rounded gluteal sweep
    const thoracicBack = sampleRegionFB('chest', 0.48).back;
    const lumbarBack = sampleRegionFB('waist', 0.48).back;
    const gluteBack = sampleRegionFB('pelvis', 0.38).back;
    expect(lumbarBack - thoracicBack).toBeGreaterThan(0.025);
    expect(lumbarBack - gluteBack).toBeGreaterThan(0.045);

    // 2. Sculpted chest profile: bust projects smoothly past lower ribs and upper clavicle
    const ribFront = sampleRegionFB('chest', 0.08).front;
    const bustFront = sampleRegionFB('chest', 0.48).front;
    const clavicleFront = sampleRegionFB('chest', 0.86).front;
    expect(bustFront - ribFront).toBeGreaterThan(0.01);
    expect(bustFront - clavicleFront).toBeGreaterThan(0.03);

    // 3. Relaxed standing leg counter-curve and smooth subgluteal-to-thigh continuity
    const thighRoot = sampleRegionFB('upperLeg.L', 0.0);
    const quadMid = sampleRegionFB('upperLeg.L', 0.36);
    const calfPeak = sampleRegionFB('lowerLeg.L', 0.34);
    expect(quadMid.center - thighRoot.center).toBeGreaterThan(0.01);
    expect(quadMid.center - calfPeak.center).toBeGreaterThan(0.018);

    // 4. Relaxed arm carry returns to offsetV === 0 at wrist for seamless hand attachment
    const lowerArmSecs = recipe.regions['lowerArm.L']!.sections;
    expect(lowerArmSecs[0].offsetV).toBeLessThan(-0.05);
    expect(lowerArmSecs[lowerArmSecs.length - 1].offsetV).toBe(0);

    // 5. Midnight Duchess fitted top clears chest & waist front/back across full bodice chords
    const wardrobe = duchess.proceduralBody.wardrobe;
    if (!wardrobe) throw new Error('Midnight Duchess requires a wardrobe');
    const duchessTop = wardrobe.find((w) => w.kind === 'fitted_top')!;
    const duchessSkirt = wardrobe.find((w) => w.kind === 'structured_skirt')!;
    const topClear = duchessTop.fit.clearance;
    const chestTEnd = Math.max(0.55, Math.min(0.98, 0.96 - duchessTop.fit.neckline * 0.65));
    const c08 = sampleRegionFB('chest', 0.08);
    const c50 = sampleRegionFB('chest', 0.50);
    const cEnd = sampleRegionFB('chest', chestTEnd);
    for (const tCheck of [0.22, 0.34, 0.46]) {
      const a = (tCheck - 0.08) / (0.50 - 0.08);
      const bare = sampleRegionFB('chest', tCheck);
      expect(c08.front + topClear + (c50.front - c08.front) * a).toBeGreaterThan(bare.front + 0.002);
      expect(c08.back - topClear + (c50.back - c08.back) * a).toBeLessThan(bare.back - 0.002);
    }
    for (const tCheck of [0.58, 0.68, 0.76]) {
      const a = (tCheck - 0.50) / (chestTEnd - 0.50);
      const bare = sampleRegionFB('chest', tCheck);
      expect(c50.front + topClear + (cEnd.front - c50.front) * a).toBeGreaterThan(bare.front + 0.002);
      expect(c50.back - topClear + (cEnd.back - c50.back) * a).toBeLessThan(bare.back - 0.002);
    }

    // 6. Neck trapezius root stays tucked inside Midnight Duchess front & back neckline (no poke-through)
    const neckRoot = sampleRegionFB('neck', 0.0);
    expect(neckRoot.back).toBeGreaterThan(cEnd.back - topClear + 0.004);
    expect(neckRoot.front).toBeLessThan(cEnd.front + topClear - 0.004);

    // 7. Midnight Duchess structured skirt clears pelvis gluteal peak and anterior hip cleanly
    const pelvisMid = sampleRegionFB('pelvis', 0.45);
    const pelvisPeak = sampleRegionFB('pelvis', 0.38);
    const skirtHipHalfD = pelvisMid.halfDepth + duchessSkirt.fit.clearance + duchessSkirt.fit.hipEase;
    const skirtHipBack = pelvisMid.center - skirtHipHalfD;
    const skirtHipFront = pelvisMid.center + skirtHipHalfD;
    expect(skirtHipBack).toBeLessThan(pelvisPeak.back - 0.015);
    expect(skirtHipFront).toBeGreaterThan(pelvisPeak.front + 0.015);

    // Midnight Duchess full wardrobe compiles watertight with positive volume
    const duchessWardrobe = compileWardrobeLayers(
      duchess.proceduralBody.wardrobe,
      duchess.proceduralBody,
      duchess.proportions,
    );
    try {
      expect(duchessWardrobe.length).toBeGreaterThanOrEqual(6);
      for (const part of duchessWardrobe) {
        expect(part.diagnostics.unpairedEdges).toBe(0);
        expect(part.diagnostics.signedVolume).toBeGreaterThan(0);
      }
    } finally {
      duchessWardrobe.forEach((p) => p.geometry.dispose());
    }
  });
});
