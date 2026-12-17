import * as THREE from 'three';
import {
  resolveBodyRegionFrames,
  resolveRegionPoint,
  type BodyRegionId,
  type RegionFrame,
} from '../body/frames';
import {
  compileBodyTriangles,
  emitLoftRingStrip,
  inspectCompiledGeometry,
  resampleClosedPolygon,
  type RawBodyTri,
  type TriMeta,
  type UV,
  type Vec3,
} from '../body/kernel';
import { makePolygonPreset, type BodyRegionRecipe, type BodySection } from '../body/recipe';
import {
  CANONICAL_BONES,
  type CanonicalBoneName,
  type ProceduralBody,
  type ProportionsConfig,
  type WardrobeLayer,
} from '../schema/characterSchema';
import type { CompiledBodyMotif } from '../body/compiler';

export interface CompiledWardrobePart {
  layerId: string;
  pieceId: string;
  kind: WardrobeLayer['kind'];
  anchors: string[];
  bone: CanonicalBoneName;
  geometry: THREE.BufferGeometry;
  motif: CompiledBodyMotif;
  diagnostics: {
    triangleCount: number;
    signedVolume: number;
    unpairedEdges: number;
    minTriangleArea: number;
  };
}

export function createDefaultFittedTopLayer(id = 'fitted_top_1'): WardrobeLayer {
  return {
    id,
    name: 'Fitted Top',
    kind: 'fitted_top',
    anchors: ['chest', 'waist', 'shoulder.L', 'shoulder.R', 'upperArm.L', 'upperArm.R', 'lowerArm.L', 'lowerArm.R'],
    visible: true,
    fit: {
      clearance: 0.008,
      thickness: 0.008,
      length: 0.85,
      flare: 0.12,
      hipEase: 0.015,
      waistOffset: 0.0,
      sleeveLength: 0.72,
      neckline: 0.12,
    },
    style: {
      primaryColor: '#efe9df',
      secondaryColor: '#cfc1b2',
      motif: 'solid',
      motifScale: 6,
    },
  };
}

export function createDefaultStructuredSkirtLayer(id = 'structured_skirt_1'): WardrobeLayer {
  return {
    id,
    name: 'Structured Skirt',
    kind: 'structured_skirt',
    anchors: ['pelvis', 'waist'],
    visible: true,
    fit: {
      clearance: 0.011,
      thickness: 0.009,
      length: 0.42,
      flare: 0.28,
      hipEase: 0.025,
      waistOffset: 0.0,
      sleeveLength: 0.0,
      neckline: 0.0,
    },
    style: {
      primaryColor: '#1c1f2b',
      secondaryColor: '#2e3447',
      motif: 'stripe',
      motifScale: 10,
    },
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleRegionEnvelope(
  frame: RegionFrame,
  region: BodyRegionRecipe | undefined,
  t: number,
  targetSides: number,
  radialOutset: number,
): { ring: Vec3[]; center: Vec3; halfW: number; halfD: number } {
  const sections: BodySection[] = region?.sections ?? [
    { id: 's0', t: 0, widthRatio: 1, depthRatio: 1, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: makePolygonPreset('octagon'), creaseEdges: [] },
    { id: 's1', t: 1, widthRatio: 1, depthRatio: 1, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: makePolygonPreset('octagon'), creaseEdges: [] },
  ];

  let sA = sections[0];
  let sB = sections[sections.length - 1];
  let alpha = 0;
  if (t <= sA.t) {
    sB = sA;
  } else if (t >= sB.t) {
    sA = sB;
  } else {
    for (let i = 0; i < sections.length - 1; i++) {
      if (t >= sections[i].t && t <= sections[i + 1].t) {
        sA = sections[i];
        sB = sections[i + 1];
        alpha = (t - sA.t) / Math.max(1e-6, sB.t - sA.t);
        break;
      }
    }
  }

  const clampedT = Math.max(0, Math.min(1, t));
  const neutralW = lerp(frame.neutralHalfWidthStart, frame.neutralHalfWidthEnd, clampedT);
  const neutralD = lerp(frame.neutralHalfDepthStart, frame.neutralHalfDepthEnd, clampedT);
  const wRatio = lerp(sA.widthRatio, sB.widthRatio, alpha);
  const dRatio = lerp(sA.depthRatio, sB.depthRatio, alpha);
  const offU = neutralW * lerp(sA.offsetU, sB.offsetU, alpha);
  const offV = neutralD * lerp(sA.offsetV, sB.offsetV, alpha);
  const halfW = neutralW * wRatio + radialOutset;
  const halfD = neutralD * dRatio + radialOutset;

  const polyA = resampleClosedPolygon(sA.polygon, targetSides);
  const polyB = resampleClosedPolygon(sB.polygon, targetSides);
  const ring = polyA.map((pa, idx) => {
    const pb = polyB[idx];
    const px = lerp(pa.x, pb.x, alpha);
    const py = lerp(pa.y, pb.y, alpha);
    return resolveRegionPoint(frame, clampedT, px * halfW + offU, py * halfD + offV);
  });

  const center = resolveRegionPoint(frame, clampedT, offU, offV);
  return { ring, center, halfW, halfD };
}

function makeUvRow(n: number, v: number): UV[] {
  const row: UV[] = [];
  for (let i = 0; i < n; i++) row.push([i / n, v]);
  return row;
}

function emitThickShellFromRings(
  outerRings: Vec3[][],
  innerRings: Vec3[][],
  tris: RawBodyTri[],
  meta: TriMeta,
): void {
  const sides = outerRings[0].length;
  // Outer surface (facing outward)
  for (let i = 0; i < outerRings.length - 1; i++) {
    const v0 = i / (outerRings.length - 1);
    const v1 = (i + 1) / (outerRings.length - 1);
    emitLoftRingStrip(tris, outerRings[i], outerRings[i + 1], makeUvRow(sides, v0), makeUvRow(sides, v1), { meta });
  }
  // Inner surface (reversed order so normals face inward toward body)
  for (let i = innerRings.length - 1; i > 0; i--) {
    const v0 = i / (innerRings.length - 1);
    const v1 = (i - 1) / (innerRings.length - 1);
    emitLoftRingStrip(tris, innerRings[i], innerRings[i - 1], makeUvRow(sides, v0), makeUvRow(sides, v1), { meta });
  }
  // Start rim bridge (inner[0] -> outer[0], normal cross(OUTWARD, CCW) = -along)
  // End rim bridge (outer[last] -> inner[last], normal cross(INWARD, CCW) = +along)
  emitLoftRingStrip(tris, innerRings[0], outerRings[0], makeUvRow(sides, 0), makeUvRow(sides, 0.05), { hard: true, meta });
  const last = outerRings.length - 1;
  emitLoftRingStrip(tris, outerRings[last], innerRings[last], makeUvRow(sides, 0.95), makeUvRow(sides, 1), { hard: true, meta });
}

function finalizeGeometry(
  tris: RawBodyTri[],
  creaseAngleDeg: number,
  weightsFn: (x: number, y: number, z: number) => { bones: [number, number, number, number]; weights: [number, number, number, number] },
): {
  geometry: THREE.BufferGeometry;
  diagnostics: CompiledWardrobePart['diagnostics'];
} {
  const compiled = compileBodyTriangles(tris, creaseAngleDeg);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(compiled.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(compiled.normals, 3));
  geometry.setAttribute('_outlineNormal', new THREE.Float32BufferAttribute(compiled.outlineNormals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(compiled.uvs, 2));

  const count = compiled.positions.length / 3;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const { bones, weights } = weightsFn(
      compiled.positions[i * 3],
      compiled.positions[i * 3 + 1],
      compiled.positions[i * 3 + 2],
    );
    skinIndices[i * 4] = bones[0];
    skinIndices[i * 4 + 1] = bones[1];
    skinIndices[i * 4 + 2] = bones[2];
    skinIndices[i * 4 + 3] = bones[3];
    skinWeights[i * 4] = weights[0];
    skinWeights[i * 4 + 1] = weights[1];
    skinWeights[i * 4 + 2] = weights[2];
    skinWeights[i * 4 + 3] = weights[3];
  }
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeights, 4));

  const metrics = inspectCompiledGeometry(compiled.positions);
  return {
    geometry,
    diagnostics: {
      triangleCount: compiled.triangleCount,
      ...metrics,
    },
  };
}

function makeRigidSkinFn(bone: CanonicalBoneName) {
  const idx = CANONICAL_BONES.indexOf(bone);
  return () => ({
    bones: [idx, 0, 0, 0] as [number, number, number, number],
    weights: [1, 0, 0, 0] as [number, number, number, number],
  });
}

function makeTrunkSkinFn(hipsY: number, spineY: number, chestY: number) {
  const iHips = CANONICAL_BONES.indexOf('hips');
  const iSpine = CANONICAL_BONES.indexOf('spine');
  const iChest = CANONICAL_BONES.indexOf('chest');
  return (_x: number, y: number) => {
    if (y <= hipsY) {
      return { bones: [iHips, 0, 0, 0] as [number, number, number, number], weights: [1, 0, 0, 0] as [number, number, number, number] };
    }
    if (y <= spineY) {
      const a = Math.max(0, Math.min(1, (y - hipsY) / Math.max(1e-5, spineY - hipsY)));
      return { bones: [iHips, iSpine, 0, 0] as [number, number, number, number], weights: [1 - a, a, 0, 0] as [number, number, number, number] };
    }
    if (y <= chestY) {
      const a = Math.max(0, Math.min(1, (y - spineY) / Math.max(1e-5, chestY - spineY)));
      return { bones: [iSpine, iChest, 0, 0] as [number, number, number, number], weights: [1 - a, a, 0, 0] as [number, number, number, number] };
    }
    return { bones: [iChest, 0, 0, 0] as [number, number, number, number], weights: [1, 0, 0, 0] as [number, number, number, number] };
  };
}

function buildFittedTopParts(
  layer: WardrobeLayer,
  frames: Record<BodyRegionId, RegionFrame>,
  regions: Partial<Record<BodyRegionId, BodyRegionRecipe>> | undefined,
  stackOffset: Record<string, number>,
  sides: number,
): CompiledWardrobePart[] {
  const parts: CompiledWardrobePart[] = [];
  const { clearance, thickness, length, sleeveLength, neckline, flare } = layer.fit;
  const waistStack = stackOffset.waist ?? 0;
  const chestStack = stackOffset.chest ?? 0;
  const motif: CompiledBodyMotif = {
    kind: layer.style.motif,
    valueA: layer.style.primaryColor,
    valueB: layer.style.secondaryColor,
    scale: layer.style.motifScale,
  };

  // 1. Torso bodice + waist hem (weighted across hips -> spine -> chest)
  const waistTStart = Math.max(0, Math.min(0.85, 1.0 - length * 0.95));
  const chestTEnd = Math.max(0.55, Math.min(0.98, 0.96 - neckline * 0.65));

  const torsoOuter: Vec3[][] = [];
  const torsoInner: Vec3[][] = [];
  const sampleSpecs: Array<{ id: BodyRegionId; t: number; extraOut: number }> = [
    { id: 'waist', t: waistTStart, extraOut: waistStack + clearance + flare * 0.04 },
    { id: 'waist', t: lerp(waistTStart, 1.0, 0.55), extraOut: waistStack + clearance },
    { id: 'chest', t: 0.08, extraOut: chestStack + clearance },
    { id: 'chest', t: 0.50, extraOut: chestStack + clearance },
    { id: 'chest', t: chestTEnd, extraOut: chestStack + clearance * 0.9 },
  ];

  for (const spec of sampleSpecs) {
    const f = frames[spec.id];
    const r = regions?.[spec.id];
    const inner = sampleRegionEnvelope(f, r, spec.t, sides, spec.extraOut);
    const outer = sampleRegionEnvelope(f, r, spec.t, sides, spec.extraOut + thickness);
    torsoInner.push(inner.ring);
    torsoOuter.push(outer.ring);
  }

  const torsoTris: RawBodyTri[] = [];
  const torsoMeta: TriMeta = { pieceId: `${layer.id}.bodice`, layerId: layer.id, materialRole: 'base' };
  emitThickShellFromRings(torsoOuter, torsoInner, torsoTris, torsoMeta);

  const hipsY = frames.pelvis.end[1];
  const spineY = frames.waist.start[1] + frames.waist.length * 0.45;
  const chestY = frames.chest.start[1] + frames.chest.length * 0.4;
  const bodiceFinal = finalizeGeometry(torsoTris, 32, makeTrunkSkinFn(hipsY, spineY, chestY));
  parts.push({
    layerId: layer.id,
    pieceId: torsoMeta.pieceId,
    kind: layer.kind,
    anchors: ['chest', 'waist'],
    bone: 'chest',
    geometry: bodiceFinal.geometry,
    motif,
    diagnostics: bodiceFinal.diagnostics,
  });

  // 2. Sleeves on L/R arms when sleeveLength > 0.08
  if (sleeveLength > 0.08) {
    for (const side of ['L', 'R'] as const) {
      const upperId = `upperArm.${side}` as BodyRegionId;
      const lowerId = `lowerArm.${side}` as BodyRegionId;
      const armStack = Math.max(stackOffset[upperId] ?? 0, stackOffset[lowerId] ?? 0);
      const sleeveCuffEase = 0.004 + flare * 0.025;

      // Upper sleeve covering shoulder-deltoid cap down to min(1, sleeveLength * 1.85)
      const upperEnd = Math.min(1.0, Math.max(0.25, sleeveLength * 1.85));
      const uSamples = [0.02, lerp(0.02, upperEnd, 0.45), upperEnd];
      const uInner: Vec3[][] = [];
      const uOuter: Vec3[][] = [];
      for (let i = 0; i < uSamples.length; i++) {
        const extra = armStack + clearance + (i === uSamples.length - 1 && sleeveLength <= 0.54 ? sleeveCuffEase : 0);
        uInner.push(sampleRegionEnvelope(frames[upperId], regions?.[upperId], uSamples[i], sides, extra).ring);
        uOuter.push(sampleRegionEnvelope(frames[upperId], regions?.[upperId], uSamples[i], sides, extra + thickness).ring);
      }
      const uTris: RawBodyTri[] = [];
      const uMeta: TriMeta = { pieceId: `${layer.id}.sleeve_upper_${side}`, layerId: layer.id, materialRole: 'base' };
      emitThickShellFromRings(uOuter, uInner, uTris, uMeta);
      const uFinal = finalizeGeometry(uTris, 34, makeRigidSkinFn(`upperArm.${side}`));
      parts.push({
        layerId: layer.id,
        pieceId: uMeta.pieceId,
        kind: layer.kind,
        anchors: [upperId],
        bone: `upperArm.${side}`,
        geometry: uFinal.geometry,
        motif,
        diagnostics: uFinal.diagnostics,
      });

      // Lower sleeve + folded cuff when sleeveLength > 0.54
      if (sleeveLength > 0.54) {
        const lowerEnd = Math.min(0.92, Math.max(0.18, (sleeveLength - 0.5) * 1.85));
        const lSamples = [0.02, lerp(0.02, lowerEnd, 0.55), lowerEnd];
        const lInner: Vec3[][] = [];
        const lOuter: Vec3[][] = [];
        for (let i = 0; i < lSamples.length; i++) {
          const isCuff = i === lSamples.length - 1;
          const extra = armStack + clearance + (isCuff ? sleeveCuffEase : 0.002);
          const thick = thickness + (isCuff ? 0.004 : 0);
          lInner.push(sampleRegionEnvelope(frames[lowerId], regions?.[lowerId], lSamples[i], sides, extra).ring);
          lOuter.push(sampleRegionEnvelope(frames[lowerId], regions?.[lowerId], lSamples[i], sides, extra + thick).ring);
        }
        const lTris: RawBodyTri[] = [];
        const lMeta: TriMeta = { pieceId: `${layer.id}.sleeve_lower_${side}`, layerId: layer.id, materialRole: 'base' };
        emitThickShellFromRings(lOuter, lInner, lTris, lMeta);
        const lFinal = finalizeGeometry(lTris, 32, makeRigidSkinFn(`lowerArm.${side}`));
        parts.push({
          layerId: layer.id,
          pieceId: lMeta.pieceId,
          kind: layer.kind,
          anchors: [lowerId],
          bone: `lowerArm.${side}`,
          geometry: lFinal.geometry,
          motif,
          diagnostics: lFinal.diagnostics,
        });
      }
    }
  }

  return parts;
}

function buildStructuredSkirtPart(
  layer: WardrobeLayer,
  frames: Record<BodyRegionId, RegionFrame>,
  regions: Partial<Record<BodyRegionId, BodyRegionRecipe>> | undefined,
  stackOffset: Record<string, number>,
  sides: number,
  proportions: ProportionsConfig,
): CompiledWardrobePart {
  const { clearance, thickness, length, flare, hipEase, waistOffset } = layer.fit;
  const pelvisStack = stackOffset.pelvis ?? 0;
  const waistStack = stackOffset.waist ?? 0;
  const sharedStack = Math.max(pelvisStack, waistStack);
  const skirtSides = Math.max(sides, 12);

  // Waist attachment anchored relative to top of pelvis / bottom of waist
  const waistBaseEnv = sampleRegionEnvelope(frames.waist, regions?.waist, 0.12, skirtSides, waistStack + clearance);
  const pelvisMidEnv = sampleRegionEnvelope(frames.pelvis, regions?.pelvis, 0.55, skirtSides, sharedStack + clearance + hipEase);

  const topCenter = waistBaseEnv.center;
  const topY = topCenter[1] + waistOffset;
  const skirtLen = length * proportions.legLength;
  const numRings = 4;

  const outerRings: Vec3[][] = [];
  const innerRings: Vec3[][] = [];

  for (let r = 0; r < numRings; r++) {
    // r = 0 at hem (bottom), r = numRings - 1 at waistband (top) so outer ring winding matches upward Y axis!
    const fracFromBottom = r / (numRings - 1);
    const fracFromTop = 1 - fracFromBottom;
    const y = topY - skirtLen * fracFromTop;

    // Interpolate waist->hip->flare profile
    const rxBase = lerp(waistBaseEnv.halfW, Math.max(waistBaseEnv.halfW, pelvisMidEnv.halfW), Math.min(1, fracFromTop * 1.8));
    const rzBase = lerp(waistBaseEnv.halfD, Math.max(waistBaseEnv.halfD, pelvisMidEnv.halfD), Math.min(1, fracFromTop * 1.8));
    const flareAdd = flare * Math.pow(fracFromTop, 1.15);
    const rxIn = rxBase + flareAdd;
    const rzIn = rzBase + flareAdd * 0.92;
    const rxOut = rxIn + thickness;
    const rzOut = rzIn + thickness;

    const ringIn: Vec3[] = [];
    const ringOut: Vec3[] = [];
    for (let i = 0; i < skirtSides; i++) {
      const angle = (i / skirtSides) * Math.PI * 2;
      // Subtle geometric pleat ridges intensifying toward hem
      const pleat = 1 + (i % 2 === 0 ? 0.035 : -0.025) * fracFromTop;
      const cx = Math.cos(angle) * pleat;
      const cz = Math.sin(angle) * pleat;
      // Offset Z slightly rearward at hip level for gluteal clearance
      const centerZ = lerp(topCenter[2], pelvisMidEnv.center[2], Math.min(1, fracFromTop * 1.4));
      ringIn.push([topCenter[0] + cx * rxIn, y, centerZ + cz * rzIn]);
      ringOut.push([topCenter[0] + cx * rxOut, y, centerZ + cz * rzOut]);
    }
    innerRings.push(ringIn);
    outerRings.push(ringOut);
  }

  const tris: RawBodyTri[] = [];
  const meta: TriMeta = { pieceId: `${layer.id}.skirt`, layerId: layer.id, materialRole: 'base' };
  emitThickShellFromRings(outerRings, innerRings, tris, meta);
  // Also close a subtle waistband cap if needed? Thick closed shell already has bottom hem bridge + top waist bridge,
  // so it is watertight with unpairedEdges === 0 and positive signed volume!

  const final = finalizeGeometry(tris, 28, makeRigidSkinFn('hips'));
  return {
    layerId: layer.id,
    pieceId: meta.pieceId,
    kind: layer.kind,
    anchors: ['pelvis', 'waist'],
    bone: 'hips',
    geometry: final.geometry,
    motif: {
      kind: layer.style.motif,
      valueA: layer.style.primaryColor,
      valueB: layer.style.secondaryColor,
      scale: layer.style.motifScale,
    },
    diagnostics: final.diagnostics,
  };
}

/**
 * Compile ordered editable wardrobe layers against the resolved host human frames/sections.
 * Layer array order determines physical radial stack clearance (inner -> outer) so reordering
 * resolves overlaps in geometry rather than relying on draw order alone.
 */
export function compileWardrobeLayers(
  layers: WardrobeLayer[] | undefined,
  body: ProceduralBody,
  proportions: ProportionsConfig,
): CompiledWardrobePart[] {
  if (!layers?.length) return [];
  const frames = resolveBodyRegionFrames(proportions, body.profile);
  const regions = body.guideRecipe?.regions;
  const sides = body.detail === 'isometric' ? 8 : body.detail === 'smooth' ? 12 : 16;

  const stackOffset: Record<string, number> = {};
  const compiled: CompiledWardrobePart[] = [];

  for (const layer of layers) {
    if (!layer.visible) continue;

    if (layer.kind === 'fitted_top') {
      compiled.push(...buildFittedTopParts(layer, frames, regions, stackOffset, sides));
    } else if (layer.kind === 'structured_skirt') {
      compiled.push(buildStructuredSkirtPart(layer, frames, regions, stackOffset, sides, proportions));
    }

    const added = layer.fit.clearance + layer.fit.thickness;
    for (const anchor of layer.anchors) {
      stackOffset[anchor] = (stackOffset[anchor] ?? 0) + added;
    }
  }

  return compiled;
}
