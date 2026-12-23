import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createCanonicalRig } from '../rig/canonicalRig';
import { CharacterProjectV1Schema } from '../schema/characterSchema';
import { parseAnatomyBinary, setCachedAnatomyPack } from './anatomyData';
import { evaluateAnatomy } from './anatomyBuilder';
import { assembleAnatomyCharacter } from './anatomyRuntime';
import { createVesperAnatomyConfig, createVesperAnatomyProject } from './vesperPreset';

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
    expect(parsed.anatomy?.hair.style).toBe('vesper_bob');
    expect(parsed.anatomy?.outfit.style).toBe('vesper_lacquer');

    const rig = createCanonicalRig();
    const handle = assembleAnatomyCharacter(pack, parsed.anatomy!, rig, { overrideSubdiv: 0 });
    expect(handle.group.getObjectByName('anatomy_body')).toBeTruthy();
    expect(handle.group.getObjectByName('vesper_hair_groom')).toBeTruthy();
    expect(handle.group.getObjectByName('vesper_bodysuit')).toBeTruthy();
    expect(handle.group.getObjectByName('vesper_opera_gloves')).toBeTruthy();
    expect(handle.group.getObjectByName('vesper_organic_ridges')).toBeTruthy();
    expect(handle.group.getObjectByName('vesper_blood_vfx')).toBeTruthy();
    handle.update(0.016, rig, 'walk');
    handle.update(0.016, rig, 'cast');
    handle.setPose('vesper_cast');
    handle.dispose();
  });
});
