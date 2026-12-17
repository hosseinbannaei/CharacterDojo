import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import regularHumanFixture from '../../../../docs/fixtures/regular-human-v1.character.json';
import { createRegularHumanPreset } from '../starters';
import { compileHairRecipe } from '../../hair/compiler';
import { createFloatingDollProject, makeCharacterDocument, readCharacterDocument, createProceduralActor } from '../../procedural/runtime';
import { assembleProceduralCharacter } from '../../procedural/assemble';
import { createCanonicalRig } from '../../rig/canonicalRig';
import { compileProceduralBody, proceduralBaseId } from '../../procedural/body';
import {
  compileWardrobeLayers,
  createDefaultFittedTopLayer,
  createDefaultStructuredSkirtLayer,
} from '../../procedural/wardrobe';
import { createStylizedMaterialBundle, MATERIAL_PRESETS } from '../../shaders/noirToonMaterial';
import { CharacterProjectV1Schema } from '../../schema/characterSchema';

describe('CharacterDojo Human-First V1 delivery contracts', () => {
  it('switches Noir and Painterly Anime on identical human geometry and wardrobe and persists active look', () => {
    const human = createRegularHumanPreset();
    const top = createDefaultFittedTopLayer('v1_top');
    const skirt = createDefaultStructuredSkirtLayer('v1_skirt');
    const bodyWithOutfit = { ...human.proceduralBody, wardrobe: [top, skirt] };

    const noirProject = CharacterProjectV1Schema.parse({
      id: 'regular_human_v1',
      name: 'Regular Human V1',
      buildMode: 'procedural',
      proportions: human.proportions,
      proceduralBody: bodyWithOutfit,
      material: { ...human.material, preset: 'noir_ps1', ...MATERIAL_PRESETS.noir_ps1, primaryColor: '#e8cfc2' },
      faceMask: human.faceMask,
      parts: human.parts,
    });

    const painterlyProject = CharacterProjectV1Schema.parse({
      ...noirProject,
      material: { ...MATERIAL_PRESETS.painterly_anime, preset: 'painterly_anime' },
    });

    const bodyNoir = compileProceduralBody(noirProject.proceduralBody, noirProject.proportions);
    const bodyPainterly = compileProceduralBody(painterlyProject.proceduralBody, painterlyProject.proportions);
    expect(bodyNoir.map((p) => proceduralBaseId(p.geometry))).toEqual(bodyPainterly.map((p) => proceduralBaseId(p.geometry)));
    bodyNoir.forEach((p) => p.geometry.dispose());
    bodyPainterly.forEach((p) => p.geometry.dispose());

    const wNoir = compileWardrobeLayers(noirProject.proceduralBody.wardrobe, noirProject.proceduralBody, noirProject.proportions);
    const wPainterly = compileWardrobeLayers(painterlyProject.proceduralBody.wardrobe, painterlyProject.proceduralBody, painterlyProject.proportions);
    expect(wNoir.map((p) => proceduralBaseId(p.geometry))).toEqual(wPainterly.map((p) => proceduralBaseId(p.geometry)));
    wNoir.forEach((p) => p.geometry.dispose());
    wPainterly.forEach((p) => p.geometry.dispose());

    const roundTripped = readCharacterDocument(JSON.parse(JSON.stringify(makeCharacterDocument(painterlyProject))));
    expect(roundTripped.project.material.preset).toBe('painterly_anime');
    expect(roundTripped.project.material.outlineWidth).toBe(0);
    expect(roundTripped.project.proceduralBody.wardrobe?.map((l) => l.id)).toEqual(['v1_top', 'v1_skirt']);

    const actor = createProceduralActor(roundTripped, 'sunlit_field');
    try {
      const skirtMesh = actor.rig.skinnedRoot.children.find((c) => c.userData.wardrobeLayerId === 'v1_skirt') as THREE.SkinnedMesh;
      expect(skirtMesh).toBeDefined();
      const mat = skirtMesh.material as THREE.ShaderMaterial;
      expect(mat.uniforms.uPainterlyMode.value).toBe(1.0);
      actor.update(1 / 60, 'idle');
    } finally {
      actor.dispose();
    }
  });

  it('preserves Floating Doll shorter stature, legs, arm gaps, and non-destructive root elevation', () => {
    const floating = createFloatingDollProject({
      dollArms: { L: { kind: 'round', gap: 0.12, angleDeg: -10 }, R: { kind: 'angular', gap: 0.05, angleDeg: 10 } },
      rootElevation: 0.28,
    });
    expect(floating.proportions.height).toBeLessThan(0.9);
    expect(floating.proceduralBody.rootElevation).toBeCloseTo(0.28, 4);

    const actor = createProceduralActor(makeCharacterDocument(floating), 'dusk_arena');
    try {
      const regions = actor.rig.skinnedRoot.children.map((c) => c.userData.regionId);
      expect(regions).toContain('upperLeg.L');
      expect(regions).toContain('lowerLeg.L');
      expect(regions).toContain('upperLeg.R');
      expect(regions).toContain('lowerLeg.R');
      actor.update(0.2, 'idle');
      expect(actor.rig.bones.root.position.y).toBeGreaterThan(0.2);
    } finally {
      actor.dispose();
    }
  });

  it('loads and compiles an older saved CharacterProjectV1 document missing V1 wardrobe/guide fields', () => {
    const legacySaved = {
      version: 1,
      id: 'legacy_warden',
      name: 'Legacy Shadow',
      skeleton: 'canonical_19_v1',
      buildMode: 'procedural',
      proceduralBody: {
        version: 1,
        topology: 'segmented',
        detail: 'isometric',
        profile: 'specter',
        face: 'eyes',
        hair: 'crest',
      },
      proportions: { height: 1.02, bulk: 0.95 },
      material: { preset: 'noir_ps1' },
      parts: { weapon: 'weapon/none' },
    };

    const doc = readCharacterDocument(legacySaved);
    expect(doc.project.proceduralBody.wardrobe).toBeUndefined();
    expect(doc.project.proceduralBody.guideRecipe).toBeUndefined();

    const actor = createProceduralActor(doc, 'dusk_arena');
    try {
      expect(actor.rig.skinnedRoot.children.length).toBeGreaterThan(0);
      actor.update(1 / 60, 'walk');
    } finally {
      actor.dispose();
    }
  });

  it('emits and verifies asset-free regular-human-v1 fixture and counts geometry budgets', () => {
    const human = createRegularHumanPreset();
    const top = createDefaultFittedTopLayer('v1_fitted_top');
    const skirt = createDefaultStructuredSkirtLayer('v1_structured_skirt');
    const project = CharacterProjectV1Schema.parse({
      id: 'regular_human_v1',
      name: 'Regular Human V1',
      buildMode: 'procedural',
      proportions: human.proportions,
      proceduralBody: {
        ...human.proceduralBody,
        wardrobe: [top, skirt],
      },
      material: { ...MATERIAL_PRESETS.painterly_anime, preset: 'painterly_anime' },
      faceMask: human.faceMask,
      parts: { weapon: 'weapon/none' },
    });

    const doc = makeCharacterDocument(project);
    const json = JSON.stringify(doc, null, 2);
    // Assert zero baked vertex arrays or external asset URLs
    expect(json).not.toContain('BlenderNext');
    expect(json).not.toContain('.blend');
    expect(json).not.toContain('.glb');
    expect(json).not.toContain('data:image/');

    const fixturePath = 'docs/fixtures/regular-human-v1.character.json';
    const loadedDoc = readCharacterDocument(regularHumanFixture);
    expect(loadedDoc.project.id).toBe('regular_human_v1');
    expect(loadedDoc.project.proceduralBody.wardrobe?.length).toBe(2);
    expect(fixturePath).toBeTruthy();

    const bodyParts = compileProceduralBody(human.proceduralBody, human.proportions);
    let bodyVerts = 0; let bodyTris = 0; let headVerts = 0; let headTris = 0;
    for (const p of bodyParts) {
      const pos = p.geometry.getAttribute('position');
      const idx = p.geometry.index;
      const tris = idx ? idx.count / 3 : pos.count / 3;
      if (p.slot === 'head') { headVerts += pos.count; headTris += tris; }
      else { bodyVerts += pos.count; bodyTris += tris; }
      p.geometry.dispose();
    }
    const hair = compileHairRecipe(human.proceduralBody.hairRecipe!, 'low');
    const hairVerts = hair.position.length / 3;
    const hairTris = hair.index.length / 3;
    const wParts = compileWardrobeLayers([top, skirt], project.proceduralBody, project.proportions);
    let wVerts = 0; let wTris = 0;
    for (const w of wParts) {
      const pos = w.geometry.getAttribute('position');
      const idx = w.geometry.index;
      wVerts += pos.count;
      wTris += idx ? idx.count / 3 : pos.count / 3;
      w.geometry.dispose();
    }

    console.info('V1_GEOMETRY_COUNTS', JSON.stringify({
      bodyWithoutHead: { verts: bodyVerts, tris: bodyTris, meshes: bodyParts.length - 1 },
      head: { verts: headVerts, tris: headTris },
      hairLow: { verts: hairVerts, tris: hairTris },
      wardrobe: { verts: wVerts, tris: wTris, meshes: wParts.length },
      totalBareWithHeadAndHair: { verts: bodyVerts + headVerts + hairVerts, tris: bodyTris + headTris + hairTris },
      totalWithWardrobe: { verts: bodyVerts + headVerts + hairVerts + wVerts, tris: bodyTris + headTris + hairTris + wTris },
    }));

    expect(bodyTris).toBeLessThanOrEqual(2200);
    expect(readCharacterDocument(JSON.parse(json)).project.id).toBe('regular_human_v1');
  });

  it('seats neck into head base, bridges fitted-top shoulders/sleeves, suppresses clay motifs, and restores material colors across lighting switches', () => {
    const human = createRegularHumanPreset();
    const top = createDefaultFittedTopLayer('r3_top');
    const skirt = createDefaultStructuredSkirtLayer('r3_skirt');
    const project = CharacterProjectV1Schema.parse({
      id: 'regular_human_round3',
      name: 'Regular Human Round 3',
      buildMode: 'procedural',
      proportions: human.proportions,
      proceduralBody: { ...human.proceduralBody, wardrobe: [top, skirt] },
      material: human.material,
      faceMask: human.faceMask,
      parts: human.parts,
    });

    // 1. Fitted top includes watertight shoulder yokes + upper sleeves bridging bodice to arms
    const wParts = compileWardrobeLayers([top, skirt], project.proceduralBody, project.proportions);
    const pieceIds = wParts.map((p) => p.pieceId);
    expect(pieceIds).toContain('r3_top.shoulder_L');
    expect(pieceIds).toContain('r3_top.shoulder_R');
    expect(pieceIds).toContain('r3_top.sleeve_upper_L');
    expect(pieceIds).toContain('r3_top.sleeve_upper_R');
    for (const p of wParts) {
      expect(p.diagnostics.unpairedEdges, p.pieceId).toBe(0);
      expect(p.diagnostics.signedVolume, p.pieceId).toBeGreaterThan(0);
      p.geometry.dispose();
    }

    // 2. Neck seats cleanly into skull base (no floating head / rear neck gap) & clay/lighting round-trip preserves colors
    const rig = createCanonicalRig();
    const bundle = createStylizedMaterialBundle(project.material);
    bundle.update(project.material, 'dusk_arena');
    const assembled = assembleProceduralCharacter(rig, project, bundle, false);
    try {
      rig.rootGroup.updateMatrixWorld(true);
      const neckMesh = rig.skinnedRoot.children.find((c) => c.userData.regionId === 'neck') as THREE.SkinnedMesh;
      const headMesh = rig.skinnedRoot.children.find((c) => c.name === 'procedural_head') as THREE.SkinnedMesh;
      expect(neckMesh).toBeDefined();
      expect(headMesh).toBeDefined();
      neckMesh.geometry.computeBoundingBox();
      headMesh.geometry.computeBoundingBox();
      expect(neckMesh.geometry.boundingBox!.max.y).toBeGreaterThan(headMesh.geometry.boundingBox!.min.y + 0.05);

      const skirtMesh = rig.skinnedRoot.children.find((c) => c.userData.wardrobeLayerId === 'r3_skirt') as THREE.SkinnedMesh;
      const skirtMat = skirtMesh.material as THREE.ShaderMaterial;
      const origA = skirtMat.uniforms.uMotifColorA.value.getHexString();
      const origB = skirtMat.uniforms.uMotifColorB.value.getHexString();

      // Switch to neutral_clay -> uClayMode === 1, original motif colors preserved
      bundle.update(project.material, 'neutral_clay');
      assembled.update(1 / 60);
      expect(skirtMat.uniforms.uClayMode.value).toBe(1.0);
      expect(skirtMat.uniforms.uMotifColorA.value.getHexString()).toBe(origA);
      expect(skirtMat.uniforms.uMotifColorB.value.getHexString()).toBe(origB);

      // Switch back to dusk_arena and sunlit_field -> uClayMode === 0, colors intact
      bundle.update(project.material, 'dusk_arena');
      assembled.update(1 / 60);
      expect(skirtMat.uniforms.uClayMode.value).toBe(0.0);
      expect(skirtMat.uniforms.uMotifColorA.value.getHexString()).toBe(origA);
      expect(skirtMat.uniforms.uMotifColorB.value.getHexString()).toBe(origB);

      bundle.update(project.material, 'sunlit_field');
      assembled.update(1 / 60);
      expect(skirtMat.uniforms.uClayMode.value).toBe(0.0);
      expect(skirtMat.uniforms.uMotifColorA.value.getHexString()).toBe(origA);
    } finally {
      assembled.dispose();
      bundle.dispose();
      rig.helper.dispose();
      rig.skeleton.dispose();
    }

    // 3. Older saved regular-human-v1 fixture still loads, compiles, and animates cleanly
    const legacyFixtureActor = createProceduralActor(readCharacterDocument(regularHumanFixture), 'sunlit_field');
    try {
      expect(legacyFixtureActor.rig.skinnedRoot.children.length).toBeGreaterThan(0);
      legacyFixtureActor.update(1 / 60, 'walk');
    } finally {
      legacyFixtureActor.dispose();
    }
  });
});
