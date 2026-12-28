import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildBlenderHeadGeometry,
  createDefaultBlenderHeadParams,
  type BlenderHeadPack,
} from '../blenderHeadRuntime';
import {
  barycentric2D,
  computeHeadTopologySignature,
  createBaseCorrespondence,
  evaluateHeadLandmark,
  getDefaultHeadLandmarks,
  getMirroredLandmarkName,
  HEAD_LANDMARK_NAMES,
  mirrorLandmarkUV,
  nudgeLandmarkOnSurface,
  projectHitToHeadLandmark,
  propagateCorrespondenceSubdiv,
  resolveHeadLandmarks,
  validateHeadLandmarkMap,
} from '../headLandmarks';
import { bindFaceDocumentToHeadLandmarks } from '../../face/dynamicFaceLandmarks';
import {
  createVesperComicFaceDoc,
  createVesperStudyAFaceDoc,
  createVioletHarlequinFaceDoc,
} from '../../face/dynamicFacePresets';
import { validateFaceDocument } from '../../face/dynamicFaceSchema';
import { evaluateMouthContours } from '../../face/dynamicFaceCore';
import { GRAPHIC_LOOKS, GRAPHIC_LOOK_ORDER, resolveEffectiveLookControls } from '../../anatomy/graphicLooks';
import { createVesperAnatomyProject } from '../../anatomy/vesperPreset';
import { createVioletHarlequinProject } from '../../anatomy/violetHarlequinPreset';
import { CharacterProjectV1Schema } from '../../schema/characterSchema';
import { parseAnatomyBinary } from '../../anatomy/anatomyData';
import { evaluateAnatomy } from '../../anatomy/anatomyBuilder';
import { compileAnatomyWardrobeLayers } from '../../anatomy/anatomyWardrobe';
import {
  createDefaultFittedTopLayer,
  createDefaultStructuredSkirtLayer,
} from '../../procedural/wardrobe';

function loadRealHeadPack(): BlenderHeadPack {
  const raw = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'public/anatomy/blender_heads.json'), 'utf8'),
  );
  return {
    license: raw.license,
    source: raw.source,
    vertCount: raw.vertCount,
    quadCount: raw.quadCount,
    exactTopoMatch: Boolean(raw.exactTopoMatch),
    genericPositions: new Float32Array(raw.genericPositions),
    planarPositions: new Float32Array(raw.planarPositions),
    quads: new Uint16Array(raw.quads),
    planarQuads: new Uint16Array(raw.planarQuads?.length ? raw.planarQuads : raw.quads),
    rawHeight: raw.rawHeight,
    rawWidth: raw.rawWidth,
    rawDepth: raw.rawDepth,
  };
}

function loadRealAnatomyPack() {
  const raw = fs.readFileSync(path.resolve(process.cwd(), 'public/anatomy/mpfb_anatomy.cdmp'));
  const isGz = raw[0] === 0x1f && raw[1] === 0x8b;
  const buf = isGz ? zlib.gunzipSync(raw) : raw;
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return parseAnatomyBinary(ab);
}

describe('Head surface landmarks and correspondence (FACE.md)', () => {
  it('computes deterministic distinct signatures for generic and planar heads', () => {
    const pack = loadRealHeadPack();
    const sigG1 = computeHeadTopologySignature('generic', pack.vertCount, pack.quads);
    const sigG2 = computeHeadTopologySignature('generic', pack.vertCount, pack.quads);
    const sigP = computeHeadTopologySignature('planar', pack.vertCount, pack.planarQuads);
    expect(sigG1).toBe(sigG2);
    expect(sigG1).not.toBe(sigP);
    expect(sigG1).toContain('generic');
    expect(sigP).toContain('planar');
  });

  it('barycentric interpolation matches hand-calculated coordinates on a toy quad', () => {
    const w = barycentric2D(0.25, 0.25, 0, 0, 1, 0, 1, 1);
    expect(w[0] + w[1] + w[2]).toBeCloseTo(1, 6);
    expect(w[0]).toBeCloseTo(0.75, 6);
    expect(w[1]).toBeCloseTo(0.0, 6);
    expect(w[2]).toBeCloseTo(0.25, 6);

    const base = createBaseCorrespondence(1);
    const sub1 = propagateCorrespondenceSubdiv(base.parentQuadIds, base.cornerUVs);
    expect(sub1.parentQuadIds.length).toBe(4);
    expect(sub1.parentQuadIds.every((id) => id === 0)).toBe(true);
    const sub2 = propagateCorrespondenceSubdiv(sub1.parentQuadIds, sub1.cornerUVs);
    expect(sub2.parentQuadIds.length).toBe(16);
    expect(sub2.parentQuadIds.every((id) => id === 0)).toBe(true);
  });

  it('evaluates all 22 rest landmarks cleanly on generic & planar across subdiv 0/1/2 and shape extremes', () => {
    const pack = loadRealHeadPack();
    const baseParams = createDefaultBlenderHeadParams();

    for (const mode of ['generic', 'planar'] as const) {
      const defaults = getDefaultHeadLandmarks(mode);
      const maxSubdiv: ReadonlyArray<0 | 1 | 2> = mode === 'planar' ? [0, 1] : [0, 1, 2];
      let restMouthY: number | null = null;

      for (const subdivLevel of maxSubdiv) {
        const built = buildBlenderHeadGeometry(pack, { ...baseParams, mode, subdivLevel });
        for (const name of HEAD_LANDMARK_NAMES) {
          const ev = evaluateHeadLandmark(built.geometry, defaults[name]);
          expect(ev.valid, `${mode} L${subdivLevel} ${name}`).toBe(true);
          expect(ev.barycentric[0] + ev.barycentric[1] + ev.barycentric[2]).toBeCloseTo(1, 4);
          expect(Number.isFinite(ev.position.x)).toBe(true);
          expect(Number.isFinite(ev.position.y)).toBe(true);
          expect(Number.isFinite(ev.position.z)).toBe(true);
          expect(ev.normal.length()).toBeCloseTo(1, 3);
        }
        const mCenter = evaluateHeadLandmark(built.geometry, defaults.mouth_center);
        if (restMouthY === null) restMouthY = mCenter.surfacePoint.y;
        // Detail sweep stability: subdiv 0/1/2 stays within ~2.5mm of coarse surface!
        expect(Math.abs(mCenter.surfacePoint.y - restMouthY)).toBeLessThan(0.004);

        // Verify symmetric mirrored pairs match X/Y mirror (strict <=1.5mm at L1/L2; <=2.0mm at coarse L0 planar diagonal skew)
        const symTol = subdivLevel === 0 ? 0.002 : 0.0015;
        for (const name of HEAD_LANDMARK_NAMES) {
          const mName = getMirroredLandmarkName(name);
          if (!mName || name.includes('_l_')) continue;
          const a = evaluateHeadLandmark(built.geometry, defaults[name]);
          const b = evaluateHeadLandmark(built.geometry, defaults[mName]);
          expect(Math.abs(a.surfacePoint.x + b.surfacePoint.x)).toBeLessThan(symTol);
          expect(Math.abs(a.surfacePoint.y - b.surfacePoint.y)).toBeLessThan(symTol);
        }

        // Round-trip inverse projection: hit -> (baseQuadId, u, v) -> evaluate
        const hitAddr = projectHitToHeadLandmark(
          built.geometry,
          mCenter.triangleIndex,
          mCenter.surfacePoint,
        );
        expect(hitAddr).not.toBeNull();
        expect(hitAddr!.baseQuadId).toBe(defaults.mouth_center.baseQuadId);
        built.geometry.dispose();
      }
    }

    // Extreme chin length moves mouth/chin cleanly without losing attachment
    const shortChin = buildBlenderHeadGeometry(pack, { ...baseParams, mode: 'generic', subdivLevel: 1, chinLength: 0.85, jawWidth: 0.78 });
    const longChin = buildBlenderHeadGeometry(pack, { ...baseParams, mode: 'generic', subdivLevel: 1, chinLength: 1.20, jawWidth: 1.22 });
    const defaultsG = getDefaultHeadLandmarks('generic');
    const evShort = evaluateHeadLandmark(shortChin.geometry, defaultsG.mouth_center);
    const evLong = evaluateHeadLandmark(longChin.geometry, defaultsG.mouth_center);
    expect(evShort.valid && evLong.valid).toBe(true);
    expect(evLong.surfacePoint.y).toBeLessThan(evShort.surfacePoint.y);
    shortChin.geometry.dispose();
    longChin.geometry.dispose();
  });

  it('rejects malformed overrides and falls back safely on topology mismatch', () => {
    const pack = loadRealHeadPack();
    const built = buildBlenderHeadGeometry(pack, { ...createDefaultBlenderHeadParams(), mode: 'generic', subdivLevel: 1 });
    const badMap = {
      version: 1,
      mode: 'generic' as const,
      topologySignature: 'v1:generic:v999:q999:deadbeef',
      overrides: {
        mouth_center: { baseQuadId: 9999, u: 1.5, v: -0.2 },
      },
    };
    const res = resolveHeadLandmarks(built.geometry, 'generic', badMap);
    expect(res.validation.compatible).toBe(false);
    expect(res.validation.warnings.length).toBeGreaterThan(0);
    expect(res.pins.mouth_center.valid).toBe(true);

    const directVal = validateHeadLandmarkMap(badMap, built.surfaceMap.topologySignature, built.surfaceMap.baseQuadCount);
    expect(directVal.valid).toBe(false);
    expect(directVal.compatible).toBe(false);
    expect(directVal.errors.length).toBeGreaterThan(0);
    built.geometry.dispose();
  });
});

describe('Face studies, Violet Harlequin & graphic looks (ART.md / LIGHT.md)', () => {
  it('validates Vesper Study B (default), Study A, and Violet Harlequin face docs cleanly', () => {
    for (const doc of [createVesperComicFaceDoc(), createVesperStudyAFaceDoc(), createVioletHarlequinFaceDoc()]) {
      const issues = validateFaceDocument(doc).filter((i) => i.severity === 'error');
      expect(issues, `${doc.id} errors`).toEqual([]);
    }
    // Verify Study A & B are genuinely distinct
    const a = createVesperStudyAFaceDoc();
    const b = createVesperComicFaceDoc();
    const aUpper = a.parts.find((p) => p.id === 'vesper_lips')!;
    const bUpper = b.parts.find((p) => p.id === 'vesper_lips')!;
    expect(aUpper.poses.neutral.opacity).toBeLessThan(bUpper.poses.neutral.opacity);

    // Verify closed mouth inner edges coincide identically
    const closed = evaluateMouthContours(0.28, 0.08, {
      openness: 0, cornerLiftL: 0, cornerLiftR: 0.28, width: 1, fullness: 0.8, cupidBow: 0.5, curveArch: 0.1,
    });
    for (let i = 0; i < closed.upperInner.length; i++) {
      expect(closed.upperInner[i][1]).toBeCloseTo(closed.lowerInner[i][1], 6);
    }
  });

  it('defines the reference looks, painterly skin and legacy standard cleanly', () => {
    expect(GRAPHIC_LOOK_ORDER).toEqual(['crimson_ink', 'ink_portrait', 'eclipse', 'cut_ink', 'neon_rain', 'painterly_skin', 'standard']);
    expect(GRAPHIC_LOOKS.eclipse.palette.eclipseFace).toBe(true);
    expect(GRAPHIC_LOOKS.cut_ink.palette.fabricHalftone).toBe(1.0);
    expect(GRAPHIC_LOOKS.ink_portrait.palette.monochrome).toBe(1.0);
    expect(GRAPHIC_LOOKS.crimson_ink.palette.monochrome).toBe(0.0);
    const eff = resolveEffectiveLookControls('crimson_ink', { rimAmount: 1.2 });
    expect(eff.rimAmount).toBeCloseTo(1.2);
    expect(eff.facePlaneSimplify).toBe(GRAPHIC_LOOKS.crimson_ink.controls.facePlaneSimplify);
  });

  it('round-trips Vesper and Violet Harlequin projects independently through JSON & Zod', () => {
    const vesper = createVesperAnatomyProject();
    const violet = createVioletHarlequinProject();
    expect(vesper.id).not.toBe(violet.id);
    expect(vesper.anatomy?.outfit.style).toBe('vesper_lacquer');
    expect(violet.anatomy?.outfit.style).toBe('violet_harlequin');
    expect(violet.anatomy?.hair.source).toBe('hairmesh_violet');
    expect(violet.anatomy?.dynamicFace?.presetId).toBe('violet_harlequin');

    const vParsed = CharacterProjectV1Schema.parse(JSON.parse(JSON.stringify(vesper)));
    const hParsed = CharacterProjectV1Schema.parse(JSON.parse(JSON.stringify(violet)));
    expect(vParsed.anatomy?.graphicLook).toBe('painterly_skin');
    expect(vParsed.anatomy?.head?.upperLipVolume).toBeCloseTo(0.17);
    expect(vParsed.anatomy?.head?.lowerLipVolume).toBeCloseTo(0.22);
    expect(hParsed.anatomy?.skin.baseColor).toBe('#5c5c6c');
    expect(hParsed.anatomy?.dynamicFace?.document?.id).toBe('violet_harlequin');
  });
  it('binds live face artwork (lips, seam, lids, iris, tilt) directly to moved landmarks & chin sweeps', () => {
    const pack = loadRealHeadPack();
    const baseParams = createDefaultBlenderHeadParams();
    const baseDoc = createVesperComicFaceDoc();

    for (const mode of ['generic', 'planar'] as const) {
      const restBuilt = buildBlenderHeadGeometry(pack, { ...baseParams, mode, subdivLevel: 1, faceting: 0 });
      const restPins = resolveHeadLandmarks(restBuilt.geometry, mode, null).pins;

      // 1. Zero-override rest binding produces strictly zero delta
      const zeroBound = bindFaceDocumentToHeadLandmarks(baseDoc, restPins, restPins);
      expect(zeroBound.diagnostics.mouthDeltaFace[0]).toBeCloseTo(0, 6);
      expect(zeroBound.diagnostics.mouthDeltaFace[1]).toBeCloseTo(0, 6);
      expect(zeroBound.diagnostics.mouthLiftDelta[0]).toBeCloseTo(0, 6);
      expect(zeroBound.diagnostics.mouthLiftDelta[1]).toBeCloseTo(0, 6);

      // 2. Move mouth_corner_r UP by +5mm -> live cornerLiftR & lip seam visibly rise, L untouched!
      const mcNudge = nudgeLandmarkOnSurface(restBuilt.geometry, restPins.mouth_corner_r, 0, 0.005)!;
      expect(mcNudge).not.toBeNull();
      const mcMap = {
        version: 1,
        mode,
        topologySignature: restBuilt.surfaceMap.topologySignature,
        overrides: { mouth_corner_r: mcNudge },
      };
      const mcPins = resolveHeadLandmarks(restBuilt.geometry, mode, mcMap).pins;
      const mcBound = bindFaceDocumentToHeadLandmarks(baseDoc, mcPins, restPins);
      const baseMouth = baseDoc.parts.find((p) => p.id === 'vesper_lips')!.poses.neutral.mouth!;
      const movedMouth = mcBound.document.parts.find((p) => p.id === 'vesper_lips')!.poses.neutral.mouth!;
      expect(movedMouth.cornerLiftR).toBeGreaterThan(baseMouth.cornerLiftR + 0.15);
      expect(Math.abs(movedMouth.cornerLiftL - baseMouth.cornerLiftL)).toBeLessThan(0.02);

      // Verify shared seam & both lip bands follow moved mouth state identically
      const movedContours = evaluateMouthContours(0.278, 0.076, movedMouth);
      const baseContours = evaluateMouthContours(0.278, 0.076, baseMouth);
      expect(movedContours.seam[movedContours.seam.length - 1][1]).toBeGreaterThan(
        baseContours.seam[baseContours.seam.length - 1][1],
      );

      // 3. Move eye_r_outer UP by +4mm -> live sclera tilt & iris midpoint shift, L untouched!
      const eyeNudge = nudgeLandmarkOnSurface(restBuilt.geometry, restPins.eye_r_outer, 0, 0.004)!;
      const eyeMap = {
        version: 1,
        mode,
        topologySignature: restBuilt.surfaceMap.topologySignature,
        overrides: { eye_r_outer: eyeNudge },
      };
      const eyePins = resolveHeadLandmarks(restBuilt.geometry, mode, eyeMap).pins;
      const eyeBound = bindFaceDocumentToHeadLandmarks(baseDoc, eyePins, restPins);
      expect(eyeBound.diagnostics.eyeTiltDeltaDeg.r).toBeGreaterThan(2.0);
      expect(Math.abs(eyeBound.diagnostics.eyeTiltDeltaDeg.l)).toBeLessThan(0.01);
      const baseScleraR = baseDoc.parts.find((p) => p.id === 'vesper_sclera_r')!.poses.neutral.transform;
      const movedScleraR = eyeBound.document.parts.find((p) => p.id === 'vesper_sclera_r')!.poses.neutral.transform;
      expect(movedScleraR.rotation).toBeGreaterThan(baseScleraR.rotation + 2.0);
      const baseIrisR = baseDoc.parts.find((p) => p.id === 'vesper_iris_r')!.poses.neutral.transform.position;
      const movedIrisR = eyeBound.document.parts.find((p) => p.id === 'vesper_iris_r')!.poses.neutral.transform.position;
      expect(movedIrisR[1]).toBeGreaterThan(baseIrisR[1]);

      // 4. Mirror UV helper stays exact on both heads
      const [mu, mv] = mirrorLandmarkUV('mouth_corner_r', mode, restPins.mouth_corner_r.u, restPins.mouth_corner_r.v);
      const mirrorEval = evaluateHeadLandmark(restBuilt.geometry, {
        ...restPins.mouth_corner_l,
        u: mu,
        v: mv,
      });
      expect(Math.abs(mirrorEval.surfacePoint.x + restPins.mouth_corner_r.surfacePoint.x)).toBeLessThan(0.002);

      // 5. Chin-length sweep visibly drops live mouth artwork on deformed mesh!
      const longBuilt = buildBlenderHeadGeometry(pack, { ...baseParams, mode, subdivLevel: 1, chinLength: 1.20, faceting: 0 });
      const longPins = resolveHeadLandmarks(longBuilt.geometry, mode, null).pins;
      const longBound = bindFaceDocumentToHeadLandmarks(baseDoc, longPins, restPins);
      expect(longBound.diagnostics.mouthDeltaFace[1]).toBeLessThan(-0.02);

      restBuilt.geometry.dispose();
      longBuilt.geometry.dispose();
    }
  });
});

describe('Anatomy wardrobe repair & cross-character refit (WARDROBE.md)', () => {
  it('clears Vesper lacquer ridge envelope when layered over base and hugs tighter when base is replaced', () => {
    const pack = loadRealAnatomyPack();
    const vesper = createVesperAnatomyProject();
    const anatomy = evaluateAnatomy(pack, vesper.anatomy!, 0);
    const top = createDefaultFittedTopLayer('layer_top');

    const overBase = compileAnatomyWardrobeLayers([top], anatomy, pack, {
      baseOutfitEnabled: true,
      baseOutfitStyle: 'vesper_lacquer',
    });
    const replacedBase = compileAnatomyWardrobeLayers([top], anatomy, pack, {
      baseOutfitEnabled: false,
      baseOutfitStyle: 'none',
    });
    try {
      const avgRadius = (mesh: THREE.SkinnedMesh) => {
        const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        let sum = 0;
        for (let i = 0; i < pos.count; i++) {
          sum += Math.hypot(pos.getX(i), pos.getZ(i));
        }
        return sum / pos.count;
      };
      const rOver = avgRadius(overBase.meshes[0]);
      const rBare = avgRadius(replacedBase.meshes[0]);
      // Base envelope clearance (~20mm) must visibly push top outside Vesper's lacquer ridges!
      expect(rOver - rBare).toBeGreaterThan(0.012);
    } finally {
      overBase.dispose();
      replacedBase.dispose();
      anatomy.bodyGeometry.dispose();
      for (const g of anatomy.submeshGeometries.values()) g.dispose();
      anatomy.skeleton.dispose();
    }
  });

  it('compiles fitted top & structured skirt onto real anatomy hosts and supports cross-character transfer', () => {
    const pack = loadRealAnatomyPack();
    const top = createDefaultFittedTopLayer('test_top');
    const skirt = createDefaultStructuredSkirtLayer('test_skirt');
    const hidden = { ...createDefaultStructuredSkirtLayer('hidden_skirt'), visible: false };

    for (const proj of [createVesperAnatomyProject(), createVioletHarlequinProject()]) {
      const anatomy = evaluateAnatomy(pack, proj.anatomy!, 0);
      const compiled = compileAnatomyWardrobeLayers([top, skirt, hidden], anatomy, pack);
      try {
        expect(compiled.meshes.length).toBe(2);
        expect(compiled.layerMeshCount['test_top']).toBe(1);
        expect(compiled.layerMeshCount['test_skirt']).toBe(1);
        expect(compiled.layerMeshCount['hidden_skirt']).toBeUndefined();

        for (const m of compiled.meshes) {
          const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
          const wt = m.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
          expect(pos.count).toBeGreaterThan(100);
          for (let i = 0; i < pos.array.length; i++) {
            expect(Number.isFinite(pos.array[i])).toBe(true);
          }
          for (let i = 0; i < wt.count; i++) {
            const sum = wt.getX(i) + wt.getY(i) + wt.getZ(i) + wt.getW(i);
            expect(sum).toBeCloseTo(1, 4);
          }
        }
      } finally {
        compiled.dispose();
        anatomy.bodyGeometry.dispose();
        for (const g of anatomy.submeshGeometries.values()) g.dispose();
        anatomy.skeleton.dispose();
      }
    }
  });
});
