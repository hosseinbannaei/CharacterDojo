import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCanonicalRig } from '../rig/canonicalRig';
import { CharacterProjectV1Schema } from '../schema/characterSchema';
import { parseAnatomyBinary, setCachedAnatomyPack } from './anatomyData';
import { evaluateAnatomy } from './anatomyBuilder';
import { assembleAnatomyCharacter } from './anatomyRuntime';
import { createVesperAnatomyConfig, createVesperAnatomyProject } from './vesperPreset';
import { AnatomyConfigSchema } from './anatomySchema';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const PACK_PATH = path.resolve(TEST_DIR, '../../../public/anatomy/mpfb_anatomy.cdmp');

function loadNodePack() {
  const gz = fs.readFileSync(PACK_PATH);
  const raw = zlib.gunzipSync(gz);
  const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const pack = parseAnatomyBinary(ab);
  setCachedAnatomyPack(pack);
  return pack;
}

describe('CC0 MPFB2 hybrid anatomy runtime', () => {
  it('decodes the compact binary pack with all 53 bones, 7 submeshes, and 129 morphs', () => {
    const pack = loadNodePack();
    expect(pack.version).toBe(1);
    expect(pack.bodyVertCount).toBe(13380);
    expect(pack.bodyQuadCount).toBe(13378);
    expect(pack.bones.length).toBe(53);
    expect(pack.submeshes.length).toBe(7);
    expect(pack.morphs.length).toBeGreaterThanOrEqual(120);
    expect(pack.boneIndexByName.has('head')).toBe(true);
    expect(pack.boneIndexByName.has('index_01_r')).toBe(true);
    expect(pack.morphById.has('female_cau')).toBe(true);
    expect(pack.morphById.has('waist_decr')).toBe(true);
    expect(pack.morphById.has('hips_incr')).toBe(true);
  });

  it('evaluates Vesper morphs + elongation + Catmull-Clark level 1 with clean finite geometry', () => {
    const pack = loadNodePack();
    const cfg = createVesperAnatomyConfig();
    const ev0 = evaluateAnatomy(pack, cfg, 0);
    expect(ev0.landmarks.height).toBeGreaterThan(1.65);
    expect(ev0.landmarks.height).toBeLessThan(2.05);
    expect(Math.abs(ev0.landmarks.eyeL.x + ev0.landmarks.eyeR.x)).toBeLessThan(0.005);

    const pos0 = ev0.bodyGeometry.attributes.position.array as Float32Array;
    for (let i = 0; i < pos0.length; i++) {
      expect(Number.isFinite(pos0[i])).toBe(true);
    }

    const ev1 = evaluateAnatomy(pack, cfg, 1);
    const triCount0 = ev0.bodyGeometry.index!.count / 3;
    const triCount1 = ev1.bodyGeometry.index!.count / 3;
    // Body + neck only (MPFB2 head stripped along the 50-vertex neck loop); CC1 quadruples triangles
    expect(triCount0).toBeGreaterThan(15000);
    expect(triCount0).toBeLessThan(13378 * 2);
    expect(triCount1).toBeGreaterThan(triCount0 * 3.8);
    expect(triCount1).toBeLessThan(13378 * 4 * 2);
    const skinW = ev1.bodyGeometry.attributes.skinWeight.array as Float32Array;
    for (let i = 0; i < Math.min(2000, ev1.bodyGeometry.attributes.position.count); i++) {
      const sum = skinW[i * 4] + skinW[i * 4 + 1] + skinW[i * 4 + 2] + skinW[i * 4 + 3];
      expect(sum).toBeCloseTo(1.0, 2);
    }
    ev0.bodyGeometry.dispose();
    ev1.bodyGeometry.dispose();
    ev0.skeleton.dispose();
    ev1.skeleton.dispose();
  });

  it('round-trips Vesper project through CharacterProjectV1Schema and assembles complete character', () => {
    const pack = loadNodePack();
    const project = createVesperAnatomyProject();
    const parsed = CharacterProjectV1Schema.parse(JSON.parse(JSON.stringify(project)));
    expect(parsed.anatomy?.enabled).toBe(true);
    expect(parsed.anatomy?.detailLevel).toBeCloseTo(0.92, 4);
    expect(parsed.anatomy?.hair.source).toBe('hairmesh');
    expect(parsed.anatomy?.elongation.headScale).toBeCloseTo(0.90, 4);
    expect(parsed.anatomy?.elongation.legElongation).toBeCloseTo(1.11, 4);
    expect(parsed.anatomy?.studioLighting).toBe('portrait_studio');
    expect(parsed.anatomy?.pose).toBe('rest');
    expect(parsed.anatomy?.dynamicFace?.enabled).toBe(true);
    expect(parsed.anatomy?.dynamicFace?.presetId).toBe('vesper_comic');
    expect(parsed.anatomy?.hair.style).toBe('vesper_bob');
    expect(parsed.anatomy?.outfit.style).toBe('vesper_lacquer');

    const rig = createCanonicalRig();
    const handle = assembleAnatomyCharacter(pack, parsed.anatomy!, rig, { overrideSubdiv: 0 });
    expect(handle.group.getObjectByName('anatomy_body')).toBeTruthy();
    // Skips wasted legacy groom build when shibu_cc0 is active
    expect(handle.group.getObjectByName('vesper_hair_groom')).toBeFalsy();
    expect(handle.group.getObjectByName('vesper_bodysuit')).toBeTruthy();
    expect(handle.group.getObjectByName('vesper_opera_gloves')).toBeTruthy();
    expect(handle.group.getObjectByName('vesper_organic_ridges')).toBeTruthy();
    expect(handle.group.getObjectByName('vesper_blood_vfx')).toBeTruthy();
    handle.update(0.016, rig, 'walk');
    handle.update(0.016, rig, 'cast');
    handle.setPose('vesper_cast');
    handle.dispose();

    // Builds legacy procedural groom when explicitly requested
    const procCfg = structuredClone(parsed.anatomy!);
    procCfg.hair.source = 'procedural';
    const handleProc = assembleAnatomyCharacter(pack, procCfg, rig, { overrideSubdiv: 0 });
    expect(handleProc.group.getObjectByName('vesper_hair_groom')).toBeTruthy();
    handleProc.dispose();
  });

  it('clones Vesper preset deeply so edits never leak between two projects', () => {
    const a = createVesperAnatomyProject({ id: 'vesper_a' });
    const b = createVesperAnatomyProject({ id: 'vesper_b' });
    a.anatomy!.dynamicFace!.document!.parts[0].poses.neutral.transform.rotation = 12;
    a.anatomy!.head!.jawWidth = 1.2;
    expect(b.anatomy!.dynamicFace!.document!.parts[0].poses.neutral.transform.rotation).not.toBe(12);
    expect(b.anatomy!.head!.jawWidth).not.toBe(1.2);
  });

  it('preserves older saves without dynamicFace or head and rejects broken face documents', () => {
    const legacy = AnatomyConfigSchema.parse({
      enabled: true,
      faceStyle: 'sculpted_3d',
      hair: { source: 'hairmesh_side' },
    });
    expect(legacy.dynamicFace).toBeUndefined();
    expect(legacy.hair.source).toBe('hairmesh_side');

    const bad = createVesperAnatomyConfig();
    bad.dynamicFace!.document!.parts[0].masks.push({ maskId: 'missing_mask_id', operation: 'intersect' });
    expect(() => AnatomyConfigSchema.parse(bad)).toThrow(/MISSING_MASK_REF/);
  });

  it('restores custom shader preset after toggling clay mode on and off', () => {
    const pack = loadNodePack();
    const cfg = createVesperAnatomyConfig();
    cfg.partShaders = {
      body: {
        preset: 'ink_crosshatch',
        pattern: 'halftone_dots',
        patternColor: '#111622',
        patternScale: 8,
        patternStrength: 0.4,
        outlineStrength: 0.3,
        ditherStrength: 0,
        rimColor: '#67e8f9',
        rimIntensity: 1.0,
        roughness: 0.5,
        toonBands: 3,
      },
    };
    const rig = createCanonicalRig();
    const handle = assembleAnatomyCharacter(pack, cfg, rig, { overrideSubdiv: 0 });
    const bodyMesh = handle.group.getObjectByName('anatomy_body') as THREE.Mesh;
    const mat = bodyMesh.material as THREE.ShaderMaterial;
    expect(mat.uniforms.uPreset.value).toBe(1); // ink_crosshatch
    expect(mat.uniforms.uClayMode.value).toBe(0);

    handle.setClayMode(true);
    expect(mat.uniforms.uClayMode.value).toBe(1);
    expect(mat.uniforms.uPreset.value).toBe(1); // preserved!

    handle.setClayMode(false);
    expect(mat.uniforms.uClayMode.value).toBe(0);
    expect(mat.uniforms.uPreset.value).toBe(1); // restored!
    handle.dispose();
  });
});
