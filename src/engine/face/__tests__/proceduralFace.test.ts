import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createRegularHumanPreset } from '../../body/starters';
import { compileProceduralBody } from '../../procedural/body';
import { makeCharacterDocument, readCharacterDocument } from '../../procedural/document';
import { createProceduralFace } from '../../procedural/face';
import { CharacterProjectV1Schema, type CharacterProjectV1 } from '../../schema/characterSchema';
import { buildProceduralFaceLayers } from '../illustratedFace';
import {
  cloneProceduralFaceConfig,
  DEFAULT_PROCEDURAL_FACE_CONFIG,
  getProceduralFacePreset,
  makeDefaultLeftEye,
  makeDefaultRightEye,
  makeThirdEye,
  PROCEDURAL_FACE_PRESETS,
  ProceduralFaceConfigSchema,
  type ProceduralFaceConfig,
} from '../proceduralFaceSchema';

function makeHumanProjectWithFace(faceConfig?: ProceduralFaceConfig): CharacterProjectV1 {
  const preset = createRegularHumanPreset();
  return CharacterProjectV1Schema.parse({
    buildMode: 'procedural',
    proportions: preset.proportions,
    proceduralBody: {
      ...preset.proceduralBody,
      face: 'illustrated',
      faceConfig,
    },
    faceMask: preset.faceMask,
    material: preset.material,
    parts: preset.parts,
  });
}

describe('editable procedural face system', () => {
  it('provides classic, mature, gothic and symbolic presets that project cleanly onto Regular Human', () => {
    const presetIds = PROCEDURAL_FACE_PRESETS.map((p) => p.id);
    expect(presetIds).toContain('illustrated_classic');
    expect(presetIds).toContain('mature_poised');
    expect(presetIds).toContain('gothic_crimson');
    expect(presetIds).toContain('symbolic_phantom');
    expect(presetIds).toContain('symbolic_triclops');

    const baseProject = makeHumanProjectWithFace();
    const bodyMeshes = compileProceduralBody(baseProject.proceduralBody, baseProject.proportions);

    for (const preset of PROCEDURAL_FACE_PRESETS) {
      const project = makeHumanProjectWithFace(cloneProceduralFaceConfig(preset.config));
      const face = createProceduralFace(bodyMeshes, project);
      expect(face.group.children.length).toBeGreaterThan(0);

      let totalTris = 0;
      for (const child of face.group.children) {
        const mesh = child as THREE.Mesh;
        const pos = mesh.geometry.getAttribute('position');
        expect(pos.count).toBeGreaterThanOrEqual(3);
        totalTris += pos.count / 3;
      }
      expect(totalTris).toBeGreaterThan(30);
      expect(totalTris).toBeLessThan(4500);
      face.dispose();
    }

    for (const m of bodyMeshes) m.geometry.dispose();
  });

  it('supports arbitrary eye counts (0, 1, 2, 3, 4 eyes) cleanly', () => {
    // 0 eyes (eyeless)
    const zeroEyes = ProceduralFaceConfigSchema.parse({
      ...DEFAULT_PROCEDURAL_FACE_CONFIG,
      eyes: [],
    });
    const zeroLayers = buildProceduralFaceLayers(zeroEyes);
    expect(zeroLayers.some((l) => l.part === 'sclera' || l.part === 'iris')).toBe(false);
    expect(zeroLayers.some((l) => l.part === 'lipUpper')).toBe(true);

    // 1 eye (cyclops centered)
    const oneEye = ProceduralFaceConfigSchema.parse({
      ...DEFAULT_PROCEDURAL_FACE_CONFIG,
      eyes: [makeThirdEye({ id: 'cyclops', x: 0, y: 0.086, width: 0.042, opening: 0.016 })],
    });
    const oneLayers = buildProceduralFaceLayers(oneEye);
    expect(oneLayers.filter((l) => l.part === 'sclera')).toHaveLength(1);
    expect(oneLayers.filter((l) => l.part === 'iris')).toHaveLength(1);

    // 3 eyes (forehead vertical third eye)
    const triclops = getProceduralFacePreset('symbolic_triclops')!.config;
    const threeLayers = buildProceduralFaceLayers(triclops);
    expect(threeLayers.filter((l) => l.part === 'sclera')).toHaveLength(3);

    // 4 eyes (multi-eye supernatural)
    const fourEyes = ProceduralFaceConfigSchema.parse({
      ...DEFAULT_PROCEDURAL_FACE_CONFIG,
      eyes: [
        makeDefaultLeftEye({ id: 'e1', x: -0.034, y: 0.084 }),
        makeDefaultRightEye({ id: 'e2', x: 0.034, y: 0.084 }),
        makeDefaultLeftEye({ id: 'e3', x: -0.036, y: 0.104, width: 0.024, opening: 0.008 }),
        makeDefaultRightEye({ id: 'e4', x: 0.036, y: 0.104, width: 0.024, opening: 0.008 }),
      ],
    });
    const fourLayers = buildProceduralFaceLayers(fourEyes);
    expect(fourLayers.filter((l) => l.part === 'sclera')).toHaveLength(4);
    expect(fourLayers.filter((l) => l.part === 'pupil')).toHaveLength(4);
  });

  it('allows every individual feature to be disabled independently', () => {
    const stripped = ProceduralFaceConfigSchema.parse({
      presetId: 'custom_stripped',
      symmetry: true,
      eyes: [
        makeDefaultLeftEye({
          scleraEnabled: false,
          irisEnabled: false,
          pupilEnabled: false,
          highlightEnabled: false,
          upperLashEnabled: false,
          lowerLashEnabled: false,
          creaseEnabled: false,
        }),
      ],
      eyebrows: { enabled: false, color: '#291f22', left: {}, right: {} },
      nose: { enabled: false, color: '#735047', width: 1, yOffset: 0, thickness: 1 },
      lips: {
        enabled: false,
        width: 1,
        upperFullness: 1,
        lowerFullness: 1,
        cupidBow: 1,
        cornerLift: 0,
        yOffset: 0,
        upperColor: '#76303c',
        lowerColor: '#91424e',
        lineColor: '#32141c',
        highlightColor: '#bf7982',
        highlightEnabled: false,
      },
    });
    expect(buildProceduralFaceLayers(stripped)).toHaveLength(0);

    // Disable only one eye and only right eyebrow
    const partial = ProceduralFaceConfigSchema.parse({
      ...DEFAULT_PROCEDURAL_FACE_CONFIG,
      symmetry: false,
      eyes: [
        makeDefaultLeftEye({ enabled: true }),
        makeDefaultRightEye({ enabled: false }),
      ],
      eyebrows: {
        ...DEFAULT_PROCEDURAL_FACE_CONFIG.eyebrows,
        enabled: true,
        left: { ...DEFAULT_PROCEDURAL_FACE_CONFIG.eyebrows.left, enabled: true },
        right: { ...DEFAULT_PROCEDURAL_FACE_CONFIG.eyebrows.right, enabled: false },
      },
      lips: {
        ...DEFAULT_PROCEDURAL_FACE_CONFIG.lips,
        highlightEnabled: false,
      },
    });
    const layers = buildProceduralFaceLayers(partial);
    expect(layers.filter((l) => l.part === 'sclera')).toHaveLength(1);
    expect(layers.filter((l) => l.part === 'brow')).toHaveLength(1);
    expect(layers.some((l) => l.part === 'lipHighlight')).toBe(false);
  });

  it('supports asymmetry, heterochromia, contour edits, and custom lip colors', () => {
    const asymmetric = ProceduralFaceConfigSchema.parse({
      presetId: 'custom_asym',
      symmetry: false,
      eyes: [
        makeDefaultLeftEye({
          x: -0.038,
          width: 0.040,
          opening: 0.016,
          tilt: 10,
          upperArch: 1.1,
          useSymbolColor: false,
          irisColor: '#cc1133',
          pupilSlit: 0.35,
        }),
        makeDefaultRightEye({
          x: 0.030,
          width: 0.028,
          opening: 0.008,
          tilt: -6,
          upperArch: 0.3,
          useSymbolColor: false,
          irisColor: '#2288ee',
          pupilEnabled: false,
        }),
      ],
      eyebrows: DEFAULT_PROCEDURAL_FACE_CONFIG.eyebrows,
      nose: DEFAULT_PROCEDURAL_FACE_CONFIG.nose,
      lips: {
        ...DEFAULT_PROCEDURAL_FACE_CONFIG.lips,
        width: 1.25,
        upperFullness: 1.4,
        upperColor: '#22112a',
        lowerColor: '#3a1a44',
      },
    });

    const layers = buildProceduralFaceLayers(asymmetric);
    const irisLayers = layers.filter((l) => l.part === 'iris');
    expect(irisLayers).toHaveLength(2);
    expect(irisLayers[0].color).toBe('#cc1133');
    expect(irisLayers[1].color).toBe('#2288ee');

    // Only left eye has pupil enabled
    expect(layers.filter((l) => l.part === 'pupil')).toHaveLength(1);

    // Lip color override
    const lipUpper = layers.find((l) => l.part === 'lipUpper')!;
    expect(lipUpper.color).toBe('#22112a');

    // Verify 3D renderer creates distinct material buckets for heterochromia
    const project = makeHumanProjectWithFace(asymmetric);
    const bodyMeshes = compileProceduralBody(project.proceduralBody, project.proportions);
    const face = createProceduralFace(bodyMeshes, project);
    const irisMeshes = face.group.children.filter((c) => c.name === 'face_illustrated_iris');
    expect(irisMeshes).toHaveLength(2);

    face.dispose();
    for (const m of bodyMeshes) m.geometry.dispose();
  });

  it('persists full faceConfig across CharacterDojo document save/load and keeps old saves valid', () => {
    const customConfig = cloneProceduralFaceConfig(
      getProceduralFacePreset('symbolic_triclops')!.config,
    );
    customConfig.lips.upperColor = '#551133';
    customConfig.eyes[0].opening = 0.015;
    customConfig.eyebrows.enabled = true;
    customConfig.eyebrows.left.arch = 0.012;

    const project = makeHumanProjectWithFace(customConfig);
    const doc = makeCharacterDocument(project);
    const serialized = JSON.stringify(doc);
    const reloaded = readCharacterDocument(JSON.parse(serialized));

    expect(reloaded.project.proceduralBody.face).toBe('illustrated');
    expect(reloaded.project.proceduralBody.faceConfig).toBeDefined();
    expect(reloaded.project.proceduralBody.faceConfig!.presetId).toBe('symbolic_triclops');
    expect(reloaded.project.proceduralBody.faceConfig!.symmetry).toBe(false);
    expect(reloaded.project.proceduralBody.faceConfig!.eyes).toHaveLength(3);
    expect(reloaded.project.proceduralBody.faceConfig!.eyes[0].opening).toBeCloseTo(0.015, 5);
    expect(reloaded.project.proceduralBody.faceConfig!.lips.upperColor).toBe('#551133');
    expect(reloaded.project.proceduralBody.faceConfig!.eyebrows.left.arch).toBeCloseTo(0.012, 5);

    // Old save without faceConfig loads cleanly
    const legacyJson = JSON.parse(serialized);
    delete legacyJson.project.proceduralBody.faceConfig;
    const legacyReloaded = readCharacterDocument(legacyJson);
    expect(legacyReloaded.project.proceduralBody.face).toBe('illustrated');
    expect(legacyReloaded.project.proceduralBody.faceConfig).toBeUndefined();
  });
});
