import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { compileBodyGuideRecipe } from '../compiler';
import { resolveBodyRegionFrames } from '../frames';
import { emitProceduralHandPiece } from '../handGeometry';
import type { BodyGuideRecipe } from '../recipe';
import { createElegantHumanPreset, createRegularHumanPreset } from '../starters';
import { createProceduralActor, makeCharacterDocument } from '../../procedural/runtime';
import { proceduralBaseId } from '../../procedural/body';
import { CANONICAL_BONE_DEFS } from '../../rig/canonicalRig';
import { CharacterProjectV1Schema } from '../../schema/characterSchema';

function getBoundingBox(geometry: THREE.BufferGeometry): THREE.Box3 {
  geometry.computeBoundingBox();
  return geometry.boundingBox!.clone();
}

describe('procedural human hand geometry', () => {
  it('compiles watertight, economical PS2-era hands with exact bilateral L/R symmetry', () => {
    const preset = createRegularHumanPreset();
    const recipe = preset.proceduralBody.guideRecipe!;
    const first = compileBodyGuideRecipe(recipe, preset.proportions, preset.proceduralBody.profile);
    const second = compileBodyGuideRecipe(JSON.parse(JSON.stringify(recipe)), preset.proportions, preset.proceduralBody.profile);

    try {
      const handL = first.find((p) => p.regionId === 'hand.L' && p.layerId === 'base')!;
      const handR = first.find((p) => p.regionId === 'hand.R' && p.layerId === 'base')!;
      const handL2 = second.find((p) => p.regionId === 'hand.L' && p.layerId === 'base')!;

      expect(handL).toBeDefined();
      expect(handR).toBeDefined();

      // Economical PS2-era triangle count per hand and watertight manifold invariants
      for (const h of [handL, handR]) {
        expect(h.diagnostics.triangleCount).toBeGreaterThanOrEqual(120);
        expect(h.diagnostics.triangleCount).toBeLessThanOrEqual(190);
        expect(h.diagnostics.unpairedEdges).toBe(0);
        expect(h.diagnostics.signedVolume).toBeGreaterThan(0);
        expect(h.diagnostics.minTriangleArea).toBeGreaterThan(1e-7);

        const pos = h.geometry.getAttribute('position');
        const nrm = h.geometry.getAttribute('normal');
        const outNrm = h.geometry.getAttribute('_outlineNormal');
        expect(pos.count).toBe(nrm.count);
        expect(outNrm.count).toBe(pos.count);
        for (let i = 0; i < pos.array.length; i++) {
          expect(Number.isFinite(pos.array[i])).toBe(true);
          expect(Number.isFinite(nrm.array[i])).toBe(true);
          expect(Number.isFinite(outNrm.array[i])).toBe(true);
        }
      }

      // Deterministic geometry fingerprint
      expect(proceduralBaseId(handL.geometry)).toBe(proceduralBaseId(handL2.geometry));

      // Exact bilateral L/R mirror symmetry across X = 0
      expect(handL.diagnostics.triangleCount).toBe(handR.diagnostics.triangleCount);
      expect(handL.diagnostics.signedVolume).toBeCloseTo(handR.diagnostics.signedVolume, 6);

      const boxL = getBoundingBox(handL.geometry);
      const boxR = getBoundingBox(handR.geometry);
      expect(boxL.min.x).toBeCloseTo(-boxR.max.x, 4);
      expect(boxL.max.x).toBeCloseTo(-boxR.min.x, 4);
      expect(boxL.min.y).toBeCloseTo(boxR.min.y, 4);
      expect(boxL.max.y).toBeCloseTo(boxR.max.y, 4);
      expect(boxL.min.z).toBeCloseTo(boxR.min.z, 4);
      expect(boxL.max.z).toBeCloseTo(boxR.max.z, 4);
    } finally {
      for (const p of first) p.geometry.dispose();
      for (const p of second) p.geometry.dispose();
    }
  });

  it('produces anatomical palm breadth, adult length, anterior thumb placement, and subtle finger separation', () => {
    const preset = createRegularHumanPreset();
    const recipe = preset.proceduralBody.guideRecipe!;
    const frames = resolveBodyRegionFrames(preset.proportions, preset.proceduralBody.profile);
    const frameL = frames['hand.L'];
    const regionL = recipe.regions['hand.L']!;

    const rawTris = emitProceduralHandPiece({
      frame: frameL,
      region: regionL,
      handMode: recipe.handMode,
      proxJoint: recipe.joints['hand.L'],
      meta: { pieceId: 'hand.L', layerId: 'base', materialRole: 'base' },
    });

    const palmTris = rawTris.filter((t) => t.pieceId === 'hand.L');
    const indexTris = rawTris.filter((t) => t.pieceId === 'hand.L.index');
    const thumbTris = rawTris.filter((t) => t.pieceId === 'hand.L.thumb');

    expect(palmTris.length).toBeGreaterThan(60);
    expect(indexTris.length).toBeGreaterThan(20);
    expect(thumbTris.length).toBeGreaterThan(20);

    const centroid = (tris: typeof rawTris): [number, number, number] => {
      let sx = 0;
      let sy = 0;
      let sz = 0;
      let count = 0;
      for (const t of tris) {
        for (const p of [t.a, t.b, t.c]) {
          sx += p[0];
          sy += p[1];
          sz += p[2];
          count++;
        }
      }
      return [sx / count, sy / count, sz / count];
    };

    const palmC = centroid(palmTris);
    const indexC = centroid(indexTris);
    const thumbC = centroid(thumbTris);

    // Thumb emerges on the anterior (+Z) and slightly medial (-X for hand.L) side of the palm
    expect(thumbC[2]).toBeGreaterThan(palmC[2] + 0.025);
    expect(thumbC[0]).toBeLessThan(palmC[0]);

    // Index finger sits anterior to the middle/ring/pinky blade center
    expect(indexC[2]).toBeGreaterThan(palmC[2] + 0.015);

    // Overall hand bounding box: adult length (~13-17cm), anterior-posterior breadth > dorsal-palmar thickness
    const compiled = compileBodyGuideRecipe(recipe, preset.proportions, preset.proceduralBody.profile);
    try {
      const handL = compiled.find((p) => p.regionId === 'hand.L' && p.layerId === 'base')!;
      const size = getBoundingBox(handL.geometry).getSize(new THREE.Vector3());
      expect(size.y).toBeGreaterThan(0.13);
      expect(size.y).toBeLessThan(0.175);
      expect(size.z).toBeGreaterThan(size.x);
    } finally {
      for (const p of compiled) p.geometry.dispose();
    }
  });

  it('maintains flush wrist continuity with lowerArm on Regular and Elegant Human presets', () => {
    for (const preset of [createRegularHumanPreset(), createElegantHumanPreset()]) {
      const recipe = preset.proceduralBody.guideRecipe!;
      const frames = resolveBodyRegionFrames(preset.proportions, preset.proceduralBody.profile);
      const compiled = compileBodyGuideRecipe(recipe, preset.proportions, preset.proceduralBody.profile);
      try {
        const lowerArmL = compiled.find((p) => p.regionId === 'lowerArm.L' && p.layerId === 'base')!;
        const handL = compiled.find((p) => p.regionId === 'hand.L' && p.layerId === 'base')!;
        const armBox = getBoundingBox(lowerArmL.geometry);
        const handBox = getBoundingBox(handL.geometry);

        // Hand proximal wrist overlaps slightly with lowerArm distal wrist (no visible gap)
        const wristY = frames['hand.L'].start[1];
        expect(handBox.max.y).toBeGreaterThanOrEqual(wristY - 0.002);
        expect(armBox.min.y).toBeLessThanOrEqual(handBox.max.y + 0.005);
      } finally {
        for (const p of compiled) p.geometry.dispose();
      }
    }
  });

  it('supports recipe.handMode open vs grip and proportions.handScale while preserving manifold invariants', () => {
    const preset = createRegularHumanPreset();
    const openRecipe: BodyGuideRecipe = JSON.parse(JSON.stringify(preset.proceduralBody.guideRecipe!));
    const gripRecipe: BodyGuideRecipe = JSON.parse(JSON.stringify(preset.proceduralBody.guideRecipe!));
    openRecipe.handMode = 'open';
    gripRecipe.handMode = 'grip';

    const openParts = compileBodyGuideRecipe(openRecipe, preset.proportions, preset.proceduralBody.profile);
    const gripParts = compileBodyGuideRecipe(gripRecipe, preset.proportions, preset.proceduralBody.profile);
    const largeParts = compileBodyGuideRecipe(
      openRecipe,
      { ...preset.proportions, handScale: 1.25 },
      preset.proceduralBody.profile,
    );

    try {
      const openHand = openParts.find((p) => p.regionId === 'hand.L' && p.layerId === 'base')!;
      const gripHand = gripParts.find((p) => p.regionId === 'hand.L' && p.layerId === 'base')!;
      const largeHand = largeParts.find((p) => p.regionId === 'hand.L' && p.layerId === 'base')!;

      expect(gripHand.diagnostics.unpairedEdges).toBe(0);
      expect(gripHand.diagnostics.signedVolume).toBeGreaterThan(0);
      expect(largeHand.diagnostics.unpairedEdges).toBe(0);

      // Grip curls fingers tighter (shorter vertical drop, wider medial curl in X)
      const openBox = getBoundingBox(openHand.geometry);
      const gripBox = getBoundingBox(gripHand.geometry);
      const largeBox = getBoundingBox(largeHand.geometry);
      expect(gripBox.min.y).toBeGreaterThan(openBox.min.y);
      expect(gripBox.min.x).toBeLessThan(openBox.min.x);

      // handScale = 1.25 scales the hand larger
      expect(largeBox.getSize(new THREE.Vector3()).y).toBeGreaterThan(
        openBox.getSize(new THREE.Vector3()).y * 1.15,
      );
    } finally {
      for (const p of [...openParts, ...gripParts, ...largeParts]) p.geometry.dispose();
    }
  });

  it('preserves canonical 19-bone skeleton and runs walking animation without topology rebuilds', () => {
    const preset = createRegularHumanPreset();
    const project = CharacterProjectV1Schema.parse({
      ...preset,
      buildMode: 'procedural',
    });
    const doc = makeCharacterDocument(project);
    const actor = createProceduralActor(doc, 'dusk_arena');
    try {
      expect(Object.keys(actor.rig.bones).length).toBe(CANONICAL_BONE_DEFS.length);
      const handMesh = actor.rig.skinnedRoot.children.find(
        (c) => c.userData.regionId === 'hand.L' && c.userData.layerId === 'base',
      ) as THREE.SkinnedMesh;
      expect(handMesh).toBeDefined();

      const geoUuid = handMesh.geometry.uuid;
      const posRef = handMesh.geometry.getAttribute('position').array;
      actor.update(0.35, 'walk');
      actor.update(0.37, 'walk');
      expect(handMesh.geometry.uuid).toBe(geoUuid);
      expect(handMesh.geometry.getAttribute('position').array).toBe(posRef);
    } finally {
      actor.dispose();
    }
  });
});
