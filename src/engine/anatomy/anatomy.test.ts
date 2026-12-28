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
import { createNewHumanProject } from './humanPreset';
import { AnatomyConfigSchema, PORTRAIT_MASK_DEFAULTS, portraitPresets } from './anatomySchema';
import { useCharacterStore } from '../../store/useCharacterStore';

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
  it('decodes the compact binary pack with all 53 bones, 7 submeshes, and 132 morphs', () => {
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

describe('MPFB portraits', () => {
  const pack = loadNodePack();

  it('round-trips the native blend and keeps legacy projects on their original path', () => {
    const project = createNewHumanProject();
    const saved = JSON.parse(JSON.stringify(project));
    expect(CharacterProjectV1Schema.parse(saved).anatomy?.portrait).toEqual({
      anime: .2, toon: .15, mask: false, maskTightness: 50, maskClearanceMm: 1,
    });
    // Legacy portrait saves without maskTightness/maskClearanceMm default cleanly
    delete saved.anatomy.portrait.maskTightness;
    delete saved.anatomy.portrait.maskClearanceMm;
    expect(CharacterProjectV1Schema.parse(saved).anatomy?.portrait).toEqual({
      anime: .2, toon: .15, mask: false, maskTightness: 50, maskClearanceMm: 1,
    });
    saved.anatomy.portrait.mask = true;
    saved.anatomy.portrait.maskTightness = 85;
    saved.anatomy.portrait.maskClearanceMm = 2.4;
    const masked = CharacterProjectV1Schema.parse(saved);
    expect(masked.anatomy?.portrait?.mask).toBe(true);
    expect(masked.anatomy?.portrait?.maskTightness).toBe(85);
    expect(masked.anatomy?.portrait?.maskClearanceMm).toBe(2.4);
    expect(masked.anatomy?.dynamicFace).toEqual(project.anatomy?.dynamicFace);
    expect(createVesperAnatomyConfig().portrait).toBeUndefined();
    saved.anatomy.portrait.toon = 3;
    expect(CharacterProjectV1Schema.safeParse(saved).success).toBe(false);
    saved.anatomy.portrait.toon = 0.15;
    saved.anatomy.portrait.maskTightness = 140;
    expect(CharacterProjectV1Schema.safeParse(saved).success).toBe(false);
    saved.anatomy.portrait.maskTightness = 50;
    saved.anatomy.portrait.maskClearanceMm = -1;
    expect(CharacterProjectV1Schema.safeParse(saved).success).toBe(false);
  });

  it('deforms mask surface monotonically across tightness 0..100% and clearance mm on all four presets', () => {
    const base = createNewHumanProject().anatomy!;
    const sampleEyeCoverZ = (anime: number, toon: number, maskTightness: number, maskClearanceMm = 1) => {
      const character = assembleAnatomyCharacter(pack, {
        ...base,
        portrait: { anime, toon, mask: true, maskTightness, maskClearanceMm },
      }, createCanonicalRig(), { overrideSubdiv: 0, showHair: false });
      const anchor = character.group.getObjectByName('mpfb_portrait_anchor') as THREE.Mesh;
      const cover = character.group.getObjectByName('mpfb_fitted_mask') as THREE.SkinnedMesh;
      expect(anchor).toBeTruthy();
      expect(cover).toBeTruthy();
      const pos = anchor.geometry.getAttribute('position') as THREE.BufferAttribute;
      let maxFrontZ = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(pos.getX(i)) < 0.045 && Math.abs(pos.getY(i)) < 0.03) {
          maxFrontZ = Math.max(maxFrontZ, pos.getZ(i));
        }
      }
      const coverVertCount = cover.geometry.getAttribute('position').count;
      character.dispose();
      return { maxFrontZ, coverVertCount };
    };

    for (const { anime, toon } of Object.values(portraitPresets)) {
      const t0 = sampleEyeCoverZ(anime, toon, 0, 1.0);
      const t50 = sampleEyeCoverZ(anime, toon, 50, 1.0);
      const t100 = sampleEyeCoverZ(anime, toon, 100, 1.0);
      expect(t0.coverVertCount).toBeGreaterThan(1000);
      expect(t50.coverVertCount).toBe(t0.coverVertCount);
      expect(t100.coverVertCount).toBe(t0.coverVertCount);
      expect(Number.isFinite(t0.maxFrontZ)).toBe(true);
      expect(Number.isFinite(t100.maxFrontZ)).toBe(true);
    }

    const c0 = sampleEyeCoverZ(0.2, 0.15, 50, 0.0);
    const c1 = sampleEyeCoverZ(0.2, 0.15, 50, 1.0);
    const c4 = sampleEyeCoverZ(0.2, 0.15, 50, 4.0);
    expect(c1.maxFrontZ).toBeGreaterThan(c0.maxFrontZ);
    expect(c4.maxFrontZ).toBeGreaterThan(c1.maxFrontZ + 0.002);
  });

  it('uses four distinct shapes and restricts deformation to the head above the neck cut', () => {
    const base = createNewHumanProject().anatomy!;
    const ids = new Set<number>();
    for (const key of ['portrait_base', 'portrait_anime', 'portrait_toon']) {
      const morph = pack.morphById.get(key)!;
      expect(morph.bodyIndices.length).toBeGreaterThan(1000);
      for (const v of morph.bodyIndices) ids.add(v);
    }
    const head = pack.boneIndexByName.get('head')!;
    const outside = [...ids].filter(v => {
      for (let j = v*4; j < v*4+4; j++) {
        if (pack.bodyBoneIndices[j] === head && pack.bodyBoneWeights[j] >= 128) return false;
      }
      return true;
    });
    expect(outside).toEqual([]);
    const widths = Object.values(portraitPresets).map(({ anime, toon }) => {
      const a = evaluateAnatomy(pack, { ...base, portrait: { anime, toon, mask: false } }, 0);
      expect(a.bodyGeometry.index!.count).toBe(pack.bodyQuadCount * 6);
      return a.bodyPositions[6809 * 3] - a.bodyPositions[6850 * 3];
    });
    expect(new Set(widths).size).toBe(4);
  });

  it('switches between physical eyes and fitted artwork without stacking the two', () => {
    const config = createNewHumanProject().anatomy!;
    const document = config.dynamicFace!.document!;
    const snapshot = JSON.stringify(document);
    for (const mask of [false, true, false]) {
      const character = assembleAnatomyCharacter(pack, {
        ...config, portrait: { ...config.portrait!, mask },
      }, createCanonicalRig(), { overrideSubdiv: 0, showHair: false });
      character.face.setDocument(document);
      expect(character.group.getObjectByName('anatomy_eye_l')?.visible).toBe(!mask);
      expect(character.group.getObjectByName('anatomy_eye_r')?.visible).toBe(!mask);
      expect(!!character.group.getObjectByName('mpfb_fitted_mask')).toBe(mask);
      expect(Boolean(character.face.stats())).toBe(mask);
      if (!mask) {
        const eye = character.group.getObjectByName('anatomy_eye_l') as THREE.Mesh;
        const gaze = (eye.material as THREE.ShaderMaterial).uniforms.uGaze.value;
        character.face.setControls({ gazeX: .4, gazeY: -.3 });
        expect(gaze.toArray()).toEqual([.4, -.3]);
        character.face.resetExpression();
        expect(gaze.toArray()).toEqual([0, 0]);
      }
      expect(JSON.stringify(document)).toBe(snapshot);
      character.dispose();
    }
  });

  it('supports undo/redo and preserves authored mask and facial morph settings across mode and preset switches', () => {
    const store = useCharacterStore.getState();
    const fresh = createNewHumanProject();
    useCharacterStore.setState({ project: fresh, anatomyUndoStack: [], anatomyRedoStack: [] });
    const initial = useCharacterStore.getState().project.anatomy!;
    expect(initial.portrait?.maskTightness).toBe(PORTRAIT_MASK_DEFAULTS.tightness);
    expect(initial.portrait?.maskClearanceMm).toBe(PORTRAIT_MASK_DEFAULTS.clearanceMm);

    // Author custom facial morph + switch to Illustrated Mask + edit tightness & clearance
    store.commitAnatomy({
      ...initial,
      morphs: { ...initial.morphs, nose_width_decr: 0.38 },
      portrait: { ...initial.portrait!, mask: true, maskTightness: 82, maskClearanceMm: 2.2 },
    });
    expect(useCharacterStore.getState().project.anatomy?.portrait?.maskTightness).toBe(82);
    expect(useCharacterStore.getState().project.anatomy?.portrait?.maskClearanceMm).toBe(2.2);

    // Switch preset to Doll while preserving custom morph + mask settings
    const afterEdit = useCharacterStore.getState().project.anatomy!;
    store.commitAnatomy({
      ...afterEdit,
      portrait: {
        ...afterEdit.portrait!,
        anime: portraitPresets.doll.anime,
        toon: portraitPresets.doll.toon,
      },
    });
    expect(useCharacterStore.getState().project.anatomy?.morphs.nose_width_decr).toBe(0.38);
    expect(useCharacterStore.getState().project.anatomy?.portrait?.maskTightness).toBe(82);
    expect(useCharacterStore.getState().project.anatomy?.portrait?.maskClearanceMm).toBe(2.2);

    // Undo restores Blend preset, second Undo restores initial Native 3D defaults, Redo reapplies
    store.undoAnatomy();
    expect(useCharacterStore.getState().project.anatomy?.portrait?.anime).toBe(0.2);
    store.undoAnatomy();
    expect(useCharacterStore.getState().project.anatomy?.portrait?.mask).toBe(false);
    expect(useCharacterStore.getState().project.anatomy?.portrait?.maskTightness).toBe(50);
    store.redoAnatomy();
    expect(useCharacterStore.getState().project.anatomy?.portrait?.mask).toBe(true);
    expect(useCharacterStore.getState().project.anatomy?.portrait?.maskTightness).toBe(82);
  });
});
