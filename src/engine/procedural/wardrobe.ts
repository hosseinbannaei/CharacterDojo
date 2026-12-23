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
import { makePolygonPreset, type BodyGuideRecipe, type BodyRegionRecipe, type BodySection } from '../body/recipe';
import {
  CANONICAL_BONES,
  type CanonicalBoneName,
  type ProceduralBody,
  type ProportionsConfig,
  type WardrobeLayer,
} from '../schema/characterSchema';
import type { BodyCompileOptions, CompiledBodyMotif } from '../body/compiler';
import {
  ELBOW_BLEND_SPAN,
  canBuildContinuousElbowArm,
  isElbowSideEnabled,
} from '../body/elbowContinuity';
import { compileRingGarmentPart } from './wardrobeRings';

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
      motifScale: 12,
    },
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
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

function rotateArray<T>(arr: T[], shift: number): T[] {
  const n = arr.length;
  if (n === 0 || shift % n === 0) return arr;
  const s = ((shift % n) + n) % n;
  return [...arr.slice(s), ...arr.slice(0, s)];
}

function keyFor(p: Vec3): string {
  return `${Math.round(p[0] * 1e4)}|${Math.round(p[1] * 1e4)}|${Math.round(p[2] * 1e4)}`;
}

function findBestCyclicShift(refPts: Vec3[], candidatePts: Vec3[]): number {
  const n = refPts.length;
  if (candidatePts.length !== n || n === 0) return 0;
  let bestShift = 0;
  let bestDist = Infinity;
  for (let shift = 0; shift < n; shift++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const a = refPts[i];
      const b = candidatePts[(i + shift) % n];
      const dx = a[0] - b[0];
      const dy = a[1] - b[1];
      const dz = a[2] - b[2];
      sum += dx * dx + dy * dy + dz * dz;
    }
    if (sum < bestDist) {
      bestDist = sum;
      bestShift = shift;
    }
  }
  return bestShift;
}

function makeElbowSleeveSkinFn(
  upperBone: CanonicalBoneName,
  lowerBone: CanonicalBoneName,
  weightLookup: Map<string, [number, number]>,
) {
  const iUpper = CANONICAL_BONES.indexOf(upperBone);
  const iLower = CANONICAL_BONES.indexOf(lowerBone);
  return (x: number, y: number, z: number) => {
    const found = weightLookup.get(keyFor([x, y, z]));
    const [uw, lw] = found ?? [1, 0];
    if (lw <= 1e-6) {
      return { bones: [iUpper, 0, 0, 0] as [number, number, number, number], weights: [1, 0, 0, 0] as [number, number, number, number] };
    }
    if (uw <= 1e-6) {
      return { bones: [iLower, 0, 0, 0] as [number, number, number, number], weights: [1, 0, 0, 0] as [number, number, number, number] };
    }
    const sum = uw + lw;
    return {
      bones: [iUpper, iLower, 0, 0] as [number, number, number, number],
      weights: [uw / sum, lw / sum, 0, 0] as [number, number, number, number],
    };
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
  guideRecipe: BodyGuideRecipe | undefined,
  stackOffset: Record<string, number>,
  sides: number,
  options?: BodyCompileOptions,
): CompiledWardrobePart[] {
  const regions = guideRecipe?.regions;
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

  // 2. Shoulder yokes + sleeves on L/R arms when sleeveLength > 0.08
  if (sleeveLength > 0.08) {
    const iChest = CANONICAL_BONES.indexOf('chest');
    for (const side of ['L', 'R'] as const) {
      const shoulderId = `shoulder.${side}` as BodyRegionId;
      const upperId = `upperArm.${side}` as BodyRegionId;
      const lowerId = `lowerArm.${side}` as BodyRegionId;
      const shoulderStack = Math.max(chestStack, stackOffset[shoulderId] ?? 0);
      const armStack = Math.max(stackOffset[upperId] ?? 0, stackOffset[lowerId] ?? 0);
      const sleeveCuffEase = 0.004 + flare * 0.025;

      // Shoulder yoke bridging bodice chest across clavicle/acromion into the sleeve head
      const sFrame = frames[shoulderId];
      const sRegion = regions?.[shoulderId];
      const sSamples = [0.06, 0.42, 0.78, 0.98];
      const sInner: Vec3[][] = [];
      const sOuter: Vec3[][] = [];
      for (let i = 0; i < sSamples.length; i++) {
        const extra = shoulderStack + clearance * (i === sSamples.length - 1 ? 1.05 : 0.95);
        sInner.push(sampleRegionEnvelope(sFrame, sRegion, sSamples[i], sides, extra).ring);
        sOuter.push(sampleRegionEnvelope(sFrame, sRegion, sSamples[i], sides, extra + thickness).ring);
      }
      const sTris: RawBodyTri[] = [];
      const sMeta: TriMeta = { pieceId: `${layer.id}.shoulder_${side}`, layerId: layer.id, materialRole: 'base' };
      emitThickShellFromRings(sOuter, sInner, sTris, sMeta);
      const iShoulder = CANONICAL_BONES.indexOf(`shoulder.${side}`);
      const sStartX = sFrame.start[0];
      const sEndX = sFrame.end[0];
      const sFinal = finalizeGeometry(sTris, 44, (x) => {
        const a = clamp01((x - sStartX) / ((sEndX - sStartX) || 1e-5));
        const wShoulder = smoothstep(0.15, 0.75, a);
        if (wShoulder <= 1e-4) return { bones: [iChest, 0, 0, 0], weights: [1, 0, 0, 0] };
        if (wShoulder >= 1 - 1e-4) return { bones: [iShoulder, 0, 0, 0], weights: [1, 0, 0, 0] };
        return { bones: [iChest, iShoulder, 0, 0], weights: [1 - wShoulder, wShoulder, 0, 0] };
      });
      parts.push({
        layerId: layer.id,
        pieceId: sMeta.pieceId,
        kind: layer.kind,
        anchors: [shoulderId],
        bone: `shoulder.${side}`,
        geometry: sFinal.geometry,
        motif,
        diagnostics: sFinal.diagnostics,
      });

      // Upper / continuous sleeve with rounded deltoid sleeve head
      const uFrame = frames[upperId];
      const uRegion = regions?.[upperId];
      const lFrame = frames[lowerId];
      const lRegion = regions?.[lowerId];
      const elbowContinuous = guideRecipe
        ? canBuildContinuousElbowArm(guideRecipe, side, options)
        : isElbowSideEnabled(side, options);

      const baseInner = sampleRegionEnvelope(uFrame, uRegion, 0.0, sides, armStack + clearance);
      const baseOuter = sampleRegionEnvelope(uFrame, uRegion, 0.0, sides, armStack + clearance + thickness);
      const domeR = Math.min(baseInner.halfW, baseInner.halfD);
      const negAlong: Vec3 = [-uFrame.along[0], -uFrame.along[1], -uFrame.along[2]];
      const scaleRing = (ring: Vec3[], center: Vec3, radialScale: number, axialOffset: number): Vec3[] =>
        ring.map((p) => [
          center[0] + (p[0] - center[0]) * radialScale + negAlong[0] * axialOffset,
          center[1] + (p[1] - center[1]) * radialScale + negAlong[1] * axialOffset,
          center[2] + (p[2] - center[2]) * radialScale + negAlong[2] * axialOffset,
        ]);

      if (elbowContinuous && sleeveLength > 0.54) {
        // Welded continuous long sleeve across the elbow matching elbowContinuity.ts 3-ring weights & olecranon bias
        const tProxGuard = 1 - ELBOW_BLEND_SPAN;
        const tDistGuard = ELBOW_BLEND_SPAN;
        const lowerEnd = Math.min(0.92, Math.max(tDistGuard + 0.04, (sleeveLength - 0.5) * 1.85));

        const sInner: Vec3[][] = [];
        const sOuter: Vec3[][] = [];
        const weightLookup = new Map<string, [number, number]>();
        const recordRingWeights = (ring: Vec3[], uw: number, lw: number) => {
          for (const p of ring) weightLookup.set(keyFor(p), [uw, lw]);
        };
        const pushRings = (inRing: Vec3[], outRing: Vec3[], uw: number, lw: number) => {
          sInner.push(inRing);
          sOuter.push(outRing);
          recordRingWeights(inRing, uw, lw);
          recordRingWeights(outRing, uw, lw);
        };

        pushRings(
          scaleRing(baseInner.ring, baseInner.center, 0.54, domeR * 0.56),
          scaleRing(baseOuter.ring, baseOuter.center, 0.56, domeR * 0.60),
          1,
          0,
        );
        pushRings(
          scaleRing(baseInner.ring, baseInner.center, 0.84, domeR * 0.28),
          scaleRing(baseOuter.ring, baseOuter.center, 0.86, domeR * 0.30),
          1,
          0,
        );

        const uShaftSamples = [0.02, lerp(0.02, tProxGuard, 0.5), tProxGuard];
        for (let i = 0; i < uShaftSamples.length; i++) {
          const isGuard = i === uShaftSamples.length - 1;
          const extra = armStack + clearance;
          const inEnv = sampleRegionEnvelope(uFrame, uRegion, uShaftSamples[i], sides, extra);
          const outEnv = sampleRegionEnvelope(uFrame, uRegion, uShaftSamples[i], sides, extra + thickness);
          pushRings(inEnv.ring, outEnv.ring, isGuard ? 0.85 : 1, isGuard ? 0.15 : 0);
        }

        const hingeExtra = armStack + clearance + 0.002;
        const uEndIn = sampleRegionEnvelope(uFrame, uRegion, 1.0, sides, hingeExtra);
        const uEndOut = sampleRegionEnvelope(uFrame, uRegion, 1.0, sides, hingeExtra + thickness);
        const lStartIn = sampleRegionEnvelope(lFrame, lRegion, 0.0, sides, hingeExtra);
        const lStartOut = sampleRegionEnvelope(lFrame, lRegion, 0.0, sides, hingeExtra + thickness);
        const lowerShift = findBestCyclicShift(uEndIn.ring, lStartIn.ring);
        const fwd = uFrame.forward;

        const buildSleeveHingeRing = (
          uEnv: { ring: Vec3[]; center: Vec3; halfD: number },
          lEnv: { ring: Vec3[]; center: Vec3; halfD: number },
        ): Vec3[] => {
          const lRing = rotateArray(lEnv.ring, lowerShift);
          const hingeCenter: Vec3 = [
            (uEnv.center[0] + lEnv.center[0]) * 0.5,
            (uEnv.center[1] + lEnv.center[1]) * 0.5,
            (uEnv.center[2] + lEnv.center[2]) * 0.5,
          ];
          const hingeHalfD = (uEnv.halfD + lEnv.halfD) * 0.5;
          return uEnv.ring.map((up, idx): Vec3 => {
            const lo = lRing[idx];
            const mx = (up[0] + lo[0]) * 0.5;
            const my = (up[1] + lo[1]) * 0.5;
            const mz = (up[2] + lo[2]) * 0.5;
            const rx = mx - hingeCenter[0];
            const ry = my - hingeCenter[1];
            const rz = mz - hingeCenter[2];
            const rLen = Math.hypot(rx, ry, rz) || 1;
            const backDot = -(rx * fwd[0] + ry * fwd[1] + rz * fwd[2]) / rLen;
            const olecranonBias = backDot > 0.15 ? backDot * 0.06 * hingeHalfD : 0;
            return [
              mx - fwd[0] * olecranonBias,
              my - fwd[1] * olecranonBias,
              mz - fwd[2] * olecranonBias,
            ];
          });
        };

        pushRings(
          buildSleeveHingeRing(uEndIn, lStartIn),
          buildSleeveHingeRing(uEndOut, lStartOut),
          0.5,
          0.5,
        );

        const lShaftSamples = [tDistGuard, lerp(tDistGuard, lowerEnd, 0.55), lowerEnd];
        for (let i = 0; i < lShaftSamples.length; i++) {
          const isGuard = i === 0;
          const isCuff = i === lShaftSamples.length - 1;
          const extra = armStack + clearance + (isCuff ? sleeveCuffEase : 0.002);
          const thick = thickness + (isCuff ? 0.004 : 0);
          const inEnv = sampleRegionEnvelope(lFrame, lRegion, lShaftSamples[i], sides, extra);
          const outEnv = sampleRegionEnvelope(lFrame, lRegion, lShaftSamples[i], sides, extra + thick);
          pushRings(
            rotateArray(inEnv.ring, lowerShift),
            rotateArray(outEnv.ring, lowerShift),
            isGuard ? 0.15 : 0,
            isGuard ? 0.85 : 1,
          );
        }

        const cTris: RawBodyTri[] = [];
        const cMeta: TriMeta = { pieceId: `${layer.id}.sleeve_upper_${side}`, layerId: layer.id, materialRole: 'base' };
        emitThickShellFromRings(sOuter, sInner, cTris, cMeta);
        const cFinal = finalizeGeometry(
          cTris,
          44,
          makeElbowSleeveSkinFn(`upperArm.${side}`, `lowerArm.${side}`, weightLookup),
        );
        parts.push({
          layerId: layer.id,
          pieceId: cMeta.pieceId,
          kind: layer.kind,
          anchors: [upperId, lowerId],
          bone: `upperArm.${side}`,
          geometry: cFinal.geometry,
          motif,
          diagnostics: cFinal.diagnostics,
        });
      } else {
        // Baseline segmented path (default elbows='none') OR continuous-elbow 3/4 sleeve (sleeveLength <= 0.54)
        const upperEnd = Math.min(1.0, Math.max(0.25, sleeveLength * 1.85));
        const tProxGuard = 1 - ELBOW_BLEND_SPAN;
        const blend34Cuff = elbowContinuous && sleeveLength <= 0.54 && upperEnd > tProxGuard;
        const uSamples = blend34Cuff
          ? upperEnd > tProxGuard + 0.03
            ? [0.02, lerp(0.02, tProxGuard, 0.5), tProxGuard, upperEnd]
            : [0.02, lerp(0.02, upperEnd, 0.45), upperEnd]
          : [0.02, lerp(0.02, upperEnd, 0.45), upperEnd];
        const uInner: Vec3[][] = [];
        const uOuter: Vec3[][] = [];
        const weightLookup = new Map<string, [number, number]>();
        const recordRingWeights = (ring: Vec3[], uw: number, lw: number) => {
          for (const p of ring) weightLookup.set(keyFor(p), [uw, lw]);
        };

        const d0In = scaleRing(baseInner.ring, baseInner.center, 0.54, domeR * 0.56);
        const d0Out = scaleRing(baseOuter.ring, baseOuter.center, 0.56, domeR * 0.60);
        const d1In = scaleRing(baseInner.ring, baseInner.center, 0.84, domeR * 0.28);
        const d1Out = scaleRing(baseOuter.ring, baseOuter.center, 0.86, domeR * 0.30);
        uInner.push(d0In, d1In);
        uOuter.push(d0Out, d1Out);
        if (blend34Cuff) {
          recordRingWeights(d0In, 1, 0);
          recordRingWeights(d0Out, 1, 0);
          recordRingWeights(d1In, 1, 0);
          recordRingWeights(d1Out, 1, 0);
        }

        const cuffLowerW = blend34Cuff
          ? lerp(0.15, 0.50, clamp01((upperEnd - tProxGuard) / ELBOW_BLEND_SPAN))
          : 0;
        for (let i = 0; i < uSamples.length; i++) {
          const isCuff = i === uSamples.length - 1;
          const extra = armStack + clearance + (isCuff && sleeveLength <= 0.54 ? sleeveCuffEase : 0);
          const inRing = sampleRegionEnvelope(uFrame, uRegion, uSamples[i], sides, extra).ring;
          const outRing = sampleRegionEnvelope(uFrame, uRegion, uSamples[i], sides, extra + thickness).ring;
          uInner.push(inRing);
          uOuter.push(outRing);
          if (blend34Cuff) {
            const lw = isCuff
              ? cuffLowerW
              : Math.abs(uSamples[i] - tProxGuard) < 1e-4
                ? 0.15
                : 0;
            recordRingWeights(inRing, 1 - lw, lw);
            recordRingWeights(outRing, 1 - lw, lw);
          }
        }
        const uTris: RawBodyTri[] = [];
        const uMeta: TriMeta = { pieceId: `${layer.id}.sleeve_upper_${side}`, layerId: layer.id, materialRole: 'base' };
        emitThickShellFromRings(uOuter, uInner, uTris, uMeta);
        const uFinal = finalizeGeometry(
          uTris,
          44,
          blend34Cuff
            ? makeElbowSleeveSkinFn(`upperArm.${side}`, `lowerArm.${side}`, weightLookup)
            : makeRigidSkinFn(`upperArm.${side}`),
        );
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
            lInner.push(sampleRegionEnvelope(lFrame, lRegion, lSamples[i], sides, extra).ring);
            lOuter.push(sampleRegionEnvelope(lFrame, lRegion, lSamples[i], sides, extra + thick).ring);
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
  }

  return parts;
}

function emitSkirtRingStrip(
  tris: RawBodyTri[],
  ringA: Vec3[],
  ringB: Vec3[],
  uA: number,
  uB: number,
  options: { hard?: boolean; constantV?: number; meta: TriMeta },
): void {
  const n = ringA.length;
  if (n < 3 || ringB.length !== n) return;
  const hard = options.hard ?? false;

  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    const a0 = ringA[i];
    const a1 = ringA[next];
    const b0 = ringB[i];
    const b1 = ringB[next];

    // Map circumferential wrap onto UV.y (v) so shader stripe motif (fract(v * scale))
    // runs vertically along the pleats instead of creating horizontal bands,
    // and use (i + 1) / n on the closing quad to avoid UV seam smearing.
    const v0 = options.constantV ?? i / n;
    const v1 = options.constantV ?? (i + 1) / n;
    const ua0: UV = [uA, v0];
    const ua1: UV = [uA, v1];
    const ub0: UV = [uB, v0];
    const ub1: UV = [uB, v1];

    const d02 = (a0[0] - b1[0]) ** 2 + (a0[1] - b1[1]) ** 2 + (a0[2] - b1[2]) ** 2;
    const d13 = (a1[0] - b0[0]) ** 2 + (a1[1] - b0[1]) ** 2 + (a1[2] - b0[2]) ** 2;
    const useAlternate = d13 + 1e-9 < d02;

    if (!useAlternate) {
      tris.push(
        { a: a0, b: b0, c: b1, uvA: ua0, uvB: ub0, uvC: ub1, hard, ...options.meta },
        { a: a0, b: b1, c: a1, uvA: ua0, uvB: ub1, uvC: ua1, hard, ...options.meta },
      );
    } else {
      tris.push(
        { a: a0, b: b0, c: a1, uvA: ua0, uvB: ub0, uvC: ua1, hard, ...options.meta },
        { a: a1, b: b0, c: b1, uvA: ua1, uvB: ub0, uvC: ub1, hard, ...options.meta },
      );
    }
  }
}

function emitSkirtThickShellFromRings(
  outerRings: Vec3[][],
  innerRings: Vec3[][],
  ringFracsFromBottom: number[],
  tris: RawBodyTri[],
  meta: TriMeta,
): void {
  // Outer surface (facing outward, vertical UV.x, circumferential UV.y for vertical pleat stripes)
  for (let i = 0; i < outerRings.length - 1; i++) {
    emitSkirtRingStrip(tris, outerRings[i], outerRings[i + 1], ringFracsFromBottom[i], ringFracsFromBottom[i + 1], { meta });
  }
  // Inner lining (facing inward, constant UV.y = 0.5 for solid dark interior shadow)
  for (let i = innerRings.length - 1; i > 0; i--) {
    emitSkirtRingStrip(tris, innerRings[i], innerRings[i - 1], ringFracsFromBottom[i], ringFracsFromBottom[i - 1], { constantV: 0.5, meta });
  }
  // Hem bridge (bottom) and waistband top rim bridge
  emitSkirtRingStrip(tris, innerRings[0], outerRings[0], 0, 0.04, { hard: true, meta });
  const last = outerRings.length - 1;
  emitSkirtRingStrip(tris, outerRings[last], innerRings[last], 0.96, 1, { hard: true, meta });
}

function makeSkirtSkinFn(topY: number, hemY: number, legLeftX: number, legRightX: number) {
  const iHips = CANONICAL_BONES.indexOf('hips');
  const iLegL = CANONICAL_BONES.indexOf('upperLeg.L');
  const iLegR = CANONICAL_BONES.indexOf('upperLeg.R');
  const heightSpan = Math.max(1e-5, topY - hemY);
  const legSpan = legLeftX - legRightX;

  return (x: number, y: number) => {
    const fracFromTop = clamp01((topY - y) / heightSpan);
    // Keep waistband and upper hip yoke locked to hips; blend gentle thigh follow toward hem
    const legInfluence = 0.24 * smoothstep(0.24, 1.0, fracFromTop);
    if (legInfluence <= 1e-4 || Math.abs(legSpan) < 1e-5) {
      return {
        bones: [iHips, 0, 0, 0] as [number, number, number, number],
        weights: [1, 0, 0, 0] as [number, number, number, number],
      };
    }

    const sideRaw = clamp01((x - legRightX) / legSpan);
    const leftShare = smoothstep(0.15, 0.85, sideRaw);
    const wL = legInfluence * leftShare;
    const wR = legInfluence * (1 - leftShare);
    const wHips = Math.max(0, 1 - wL - wR);
    return {
      bones: [iHips, iLegL, iLegR, 0] as [number, number, number, number],
      weights: [wHips, wL, wR, 0] as [number, number, number, number],
    };
  };
}

function buildStructuredSkirtPart(
  layer: WardrobeLayer,
  frames: Record<BodyRegionId, RegionFrame>,
  regions: Partial<Record<BodyRegionId, BodyRegionRecipe>> | undefined,
  stackOffset: Record<string, number>,
  _sides: number,
  proportions: ProportionsConfig,
): CompiledWardrobePart {
  const { clearance, thickness, length, flare, hipEase, waistOffset } = layer.fit;
  const pelvisStack = stackOffset.pelvis ?? 0;
  const waistStack = stackOffset.waist ?? 0;
  const sharedStack = Math.max(pelvisStack, waistStack);

  // 12 tailored knife pleats (24 circumferential vertices: alternating outer ridge & inner fold)
  const pleatCount = 12;
  const skirtSides = pleatCount * 2;
  const angleStep = (Math.PI * 2) / skirtSides;

  // Waistband anchored at natural waist (meeting default fitted top hem), plus upper/mid/low pelvis envelopes for full hip clearance
  const waistBaseEnv = sampleRegionEnvelope(frames.waist, regions?.waist, 0.16, skirtSides, waistStack + clearance);
  const pelvisHighEnv = sampleRegionEnvelope(frames.pelvis, regions?.pelvis, 0.78, skirtSides, sharedStack + clearance + hipEase * 0.75);
  const pelvisMidEnv = sampleRegionEnvelope(frames.pelvis, regions?.pelvis, 0.45, skirtSides, sharedStack + clearance + hipEase);
  const pelvisLowEnv = sampleRegionEnvelope(frames.pelvis, regions?.pelvis, 0.12, skirtSides, sharedStack + clearance + hipEase);

  const hipHalfW = Math.max(waistBaseEnv.halfW, pelvisHighEnv.halfW, pelvisMidEnv.halfW, pelvisLowEnv.halfW);
  const hipHalfD = Math.max(waistBaseEnv.halfD, pelvisHighEnv.halfD, pelvisMidEnv.halfD, pelvisLowEnv.halfD);

  const topCenter = waistBaseEnv.center;
  const topY = topCenter[1] + waistOffset;
  const skirtLen = length * proportions.legLength;
  const hemY = topY - skirtLen;

  // Non-uniform rings from hem (0) to waistband top (1): dense through waistband + hip yoke, clean drape to hem
  const ringFracsFromTop = [1.0, 0.80, 0.60, 0.42, 0.25, 0.11, 0.0];
  const ringFracsFromBottom = ringFracsFromTop.map((f) => 1 - f);

  const outerRings: Vec3[][] = [];
  const innerRings: Vec3[][] = [];

  for (let r = 0; r < ringFracsFromTop.length; r++) {
    const fracFromTop = ringFracsFromTop[r];
    const y = topY - skirtLen * fracFromTop;

    // 1. Snug waistband (0..0.11), smooth anatomical hip contour reaching full pelvis clearance by hip height
    const hipCurve = smoothstep(0.05, 0.34, fracFromTop);
    const rxHip = lerp(waistBaseEnv.halfW, hipHalfW, hipCurve);
    const rzHip = lerp(waistBaseEnv.halfD, hipHalfD, hipCurve);

    // 2. Continuous tailored A-line flare from below waistband to hem (gentle drape, avoids rigid hoop cone or hip shelf)
    const flareT = smoothstep(0.12, 1.0, fracFromTop);
    const drapeCurve = Math.pow(flareT, 1.02);
    const flareX = flare * 0.29 * drapeCurve;
    const flareZ = flare * 0.27 * drapeCurve;

    const rxBase = rxHip + flareX;
    const rzBase = rzHip + flareZ;

    // 3. Knife pleats pressed flat at the waistband, opening smoothly below the hip yoke
    const pleatOpen = smoothstep(0.10, 0.85, fracFromTop);
    const ridgeAmp = (0.042 + flare * 0.075) * pleatOpen;
    const valleyAmp = (0.032 + flare * 0.055) * pleatOpen;

    // Guarantee inner valley still clears hip envelope at pelvis height
    const minInnerX = rxHip + flareX * 0.55;
    const minInnerZ = rzHip + flareZ * 0.55;

    // Follow pelvis center Z rearward at hip level for gluteal clearance
    const centerZ = lerp(topCenter[2], pelvisMidEnv.center[2], smoothstep(0.05, 0.48, fracFromTop));

    const ringIn: Vec3[] = [];
    const ringOut: Vec3[] = [];
    for (let i = 0; i < skirtSides; i++) {
      const isValley = i % 2 === 1;
      // Asymmetric knife-pleat angular skew creates a broad lit panel and crisp shadow fold
      const angle = i * angleStep + (isValley ? 0.18 * angleStep * pleatOpen : 0);
      const radialScale = isValley ? 1 - valleyAmp : 1 + ridgeAmp;

      const rxIn = Math.max(minInnerX, rxBase * radialScale);
      const rzIn = Math.max(minInnerZ, rzBase * radialScale);
      const rxOut = rxIn + thickness;
      const rzOut = rzIn + thickness;

      const cx = Math.cos(angle);
      const cz = Math.sin(angle);
      ringIn.push([topCenter[0] + cx * rxIn, y, centerZ + cz * rzIn]);
      ringOut.push([topCenter[0] + cx * rxOut, y, centerZ + cz * rzOut]);
    }
    innerRings.push(ringIn);
    outerRings.push(ringOut);
  }

  const tris: RawBodyTri[] = [];
  const meta: TriMeta = { pieceId: `${layer.id}.skirt`, layerId: layer.id, materialRole: 'base' };
  emitSkirtThickShellFromRings(outerRings, innerRings, ringFracsFromBottom, tris, meta);

  // Crease angle 24 deg keeps vertical drape smooth along each pleat while crisply splitting vertical pleat folds
  const skinFn = makeSkirtSkinFn(
    topY,
    hemY,
    frames['upperLeg.L'].start[0],
    frames['upperLeg.R'].start[0],
  );
  const final = finalizeGeometry(tris, 24, skinFn);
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
  options?: BodyCompileOptions,
): CompiledWardrobePart[] {
  if (!layers?.length) return [];
  const frames = resolveBodyRegionFrames(proportions, body.profile);
  const guideRecipe = body.topology === 'continuous' ? undefined : body.guideRecipe;
  const regions = guideRecipe?.regions;
  const sides = body.detail === 'isometric' ? 8 : body.detail === 'smooth' ? 12 : 16;

  const stackOffset: Record<string, number> = {};
  const compiled: CompiledWardrobePart[] = [];

  for (const layer of layers) {
    if (!layer.visible) continue;

    if (layer.kind === 'fitted_top') {
      compiled.push(
        ...buildFittedTopParts(
          layer,
          frames,
          guideRecipe,
          stackOffset,
          sides,
          body.topology === 'continuous' ? undefined : options,
        ),
      );
    } else if (layer.kind === 'structured_skirt') {
      if (layer.rings) {
        compiled.push(compileRingGarmentPart(layer, frames, stackOffset));
      } else {
        compiled.push(buildStructuredSkirtPart(layer, frames, regions, stackOffset, sides, proportions));
      }
    } else if (layer.kind === 'ring_garment' && layer.rings) {
      compiled.push(compileRingGarmentPart(layer, frames, stackOffset));
    }

    const added = layer.fit.clearance + layer.fit.thickness;
    for (const anchor of layer.anchors) {
      stackOffset[anchor] = (stackOffset[anchor] ?? 0) + added;
    }
  }

  return compiled;
}
