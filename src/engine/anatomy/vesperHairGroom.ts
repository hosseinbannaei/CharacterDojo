// Sculpted volumetric lock hair system for CharacterDojo's stylized noir look.
// Uses closed 6-point rounded teardrop lock volumes tapering cleanly to sharp curved tips,
// with GroomLab-inspired (Apache 2.0) transported-frame wave curvature.

import * as THREE from 'three';
import type { AnatomyLandmarks } from './anatomyBuilder';
import type { AnatomyHair, AnatomySkin } from './anatomySchema';
import { createVesperHairMaterial, createVesperLashMaterial } from './vesperMaterials';

function smooth(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

function hashSeed(i: number): number {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

interface CurlOptions {
  radius: number;
  pitch: number;
  start: number;
  flatness: number;
  tipFlare: number;
  phase: number;
  direction: 1 | -1;
}

/**
 * Transported-frame, length-preserving wave curl (adapted from GroomLab, Apache 2.0).
 */
function applyTransportedWaveCurl(
  pts: THREE.Vector3[],
  opts: CurlOptions,
): THREE.Vector3[] {
  const last = pts.length - 1;
  if (last < 3 || opts.radius < 1e-5) return pts;

  const arc: number[] = [0];
  for (let i = 1; i <= last; i++) {
    arc.push(arc[i - 1] + pts[i].distanceTo(pts[i - 1]));
  }
  const total = arc[last];
  const onset = total * opts.start;
  if (total - onset < 0.008) return pts;

  const out: THREE.Vector3[] = [pts[0].clone()];
  const plane = new THREE.Vector3(1, 0, 0);
  const axis = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const prevOffset = new THREE.Vector3();
  const step = new THREE.Vector3();

  for (let i = 1; i <= last; i++) {
    const s = arc[i];
    if (s <= onset) {
      out.push(pts[i].clone());
      continue;
    }
    axis.copy(pts[Math.min(last, i + 2)]).sub(pts[Math.max(0, i - 2)]);
    if (axis.lengthSq() < 1e-8) axis.set(0, -1, 0);
    axis.normalize();

    plane.addScaledVector(axis, -plane.dot(axis));
    if (plane.lengthSq() < 1e-6) plane.set(0, 0, 1).cross(axis);
    if (plane.lengthSq() < 1e-6) plane.set(0, 1, 0).cross(axis);
    plane.normalize();

    normal.crossVectors(axis, plane);

    const v = (s - onset) / (total - onset);
    const ramp = smooth(0, Math.min(opts.pitch * 0.42, (total - onset) * 0.65), s - onset);
    const r = opts.radius * ramp * (1 + (opts.tipFlare - 1) * smooth(0.42, 1.0, v));
    const angle = opts.phase + (2 * Math.PI * (s - total)) / Math.max(0.035, opts.pitch);

    offset
      .copy(plane)
      .multiplyScalar(opts.direction * r * Math.cos(angle))
      .addScaledVector(normal, opts.direction * r * (1 - opts.flatness) * Math.sin(angle));

    step.copy(pts[i]).sub(pts[i - 1]).add(offset).sub(prevOffset);
    if (step.lengthSq() < 1e-10) step.copy(pts[i]).sub(pts[i - 1]);
    step.setLength(s - arc[i - 1]);
    out.push(out[i - 1].clone().add(step));
    prevOffset.copy(offset);
  }
  return out;
}

interface LockBuilder {
  positions: number[];
  normals: number[];
  tangents: number[];
  uvs: number[];
  seeds: number[];
  indices: number[];
}

/**
 * Append a chunky, closed, sculpted 3D hair lock volume with a rounded teardrop/diamond
 * cross-section (plump arched outer ridge, softly tapered inner spine, sharp curved tip).
 * Reads cleanly like stylized Astral Chain / NieR / Bayonetta sculpted hair masses!
 */
function appendSculptedLock(
  b: LockBuilder,
  controlPoints: THREE.Vector3[],
  headOrigin: THREE.Vector3,
  halfWidthRoot: number,
  halfWidthMid: number,
  thicknessRoot: number,
  thicknessMid: number,
  seed: number,
  segments = 16,
): void {
  const curve = new THREE.CatmullRomCurve3(controlPoints, false, 'centripetal', 0.5);
  const pts = curve.getPoints(segments);
  const baseVert = b.positions.length / 3;

  // Closed 6-point sculpted cross-section (side + outer ridge + bevels + inner flat back)
  // Angles around cross-section in (side, surfNormal) coordinates:
  const ringProfile: Array<[number, number, number]> = [
    [ 0.00,  1.00, 0.50], // 0: plump outer center ridge (catches crisp halo highlight!)
    [ 0.72,  0.58, 0.72], // 1: outer-right bevel
    [ 1.00, -0.05, 0.92], // 2: right edge
    [ 0.48, -0.58, 0.75], // 3: inner-right back
    [ 0.00, -0.72, 0.50], // 4: inner back spine
    [-0.48, -0.58, 0.25], // 5: inner-left back
    [-1.00, -0.05, 0.08], // 6: left edge
    [-0.72,  0.58, 0.28], // 7: outer-left bevel
  ];
  const ringN = ringProfile.length;

  const tangent = new THREE.Vector3();
  const outDir = new THREE.Vector3();
  const side = new THREE.Vector3();
  const surfNormal = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const v = i / segments;
    const p = pts[i];
    if (i === 0) tangent.subVectors(pts[1], pts[0]);
    else if (i === segments) tangent.subVectors(pts[segments], pts[segments - 1]);
    else tangent.subVectors(pts[i + 1], pts[i - 1]);
    if (tangent.lengthSq() < 1e-8) tangent.set(0, -1, 0);
    tangent.normalize();

    outDir.copy(p).sub(headOrigin);
    if (outDir.lengthSq() < 1e-6) outDir.set(0, 0, 1);
    outDir.normalize();

    side.crossVectors(tangent, outDir);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();

    surfNormal.crossVectors(side, tangent).normalize();
    if (surfNormal.dot(outDir) < 0) surfNormal.negate();

    // Bold plump mid-volume swelling smoothly to a razor-sharp sculpted point at tip!
    const swell = v < 0.46
      ? smooth(0.0, 0.46, v)
      : 1.0 - Math.pow(smooth(0.46, 1.0, v), 1.35);
    const tipPinch = i === segments ? 0.0 : (1.0 - smooth(0.84, 1.0, v) * 0.92);
    const w = (v < 0.46
      ? THREE.MathUtils.lerp(halfWidthRoot, halfWidthMid, swell)
      : halfWidthMid * swell) * tipPinch;
    const d = (v < 0.46
      ? THREE.MathUtils.lerp(thicknessRoot, thicknessMid, swell)
      : thicknessMid * swell) * tipPinch;

    for (let r = 0; r < ringN; r++) {
      const [sx, ny, u] = ringProfile[r];
      const px = p.x + side.x * sx * w + surfNormal.x * ny * d;
      const py = p.y + side.y * sx * w + surfNormal.y * ny * d;
      const pz = p.z + side.z * sx * w + surfNormal.z * ny * d;

      // Smoothly sculpted lock normal — gives broad silky gradient bands instead of sharp facets!
      const nSide = sx * 0.58;
      const nOut = ny * 0.92;
      const nx = side.x * nSide + surfNormal.x * nOut;
      const nny = side.y * nSide + surfNormal.y * nOut;
      const nz = side.z * nSide + surfNormal.z * nOut;
      const nLen = Math.hypot(nx, nny, nz) || 1;

      b.positions.push(px, py, pz);
      b.normals.push(nx / nLen, nny / nLen, nz / nLen);
      b.tangents.push(tangent.x, tangent.y, tangent.z);
      b.uvs.push(u, v);
      b.seeds.push(seed);
    }
  }

  for (let i = 0; i < segments; i++) {
    const r0 = baseVert + i * ringN;
    const r1 = r0 + ringN;
    for (let r = 0; r < ringN; r++) {
      const rn = (r + 1) % ringN;
      const a = r0 + r;
      const c = r0 + rn;
      const d = r1 + r;
      const e = r1 + rn;
      // Outward-facing CCW triangle winding (so FrontSide renders plump sculpted outer locks!)
      b.indices.push(a, c, d, c, e, d);
    }
  }
}

export interface VesperHairRuntime {
  group: THREE.Group;
  material: THREE.ShaderMaterial;
  dispose(): void;
}

/**
 * Generates Vesper's bold, thick, volumetric asymmetrical bob from closed sculpted
 * 3D hair lock masses with smooth gradient-wave shading (no stripey strands!).
 */
export function buildVesperHairGroom(
  landmarks: AnatomyLandmarks,
  hair: AnatomyHair,
  headBoneRestWorldPos: THREE.Vector3,
  noirMood = 0.88,
  detailLevel = 0.5,
): VesperHairRuntime {
  const group = new THREE.Group();
  group.name = 'vesper_hair_groom';

  const material = createVesperHairMaterial(hair, noirMood);
  if (!hair.enabled || hair.style === 'none') {
    return {
      group,
      material,
      dispose() {
        material.dispose();
      },
    };
  }

  const hc = landmarks.headCenter.clone().sub(headBoneRestWorldPos);
  const rx = landmarks.headWidth * 0.54;
  const ry = landmarks.headHeight * 0.51;
  const rz = landmarks.headDepth * 0.54;
  const topY = landmarks.headTop.y - headBoneRestWorldPos.y;
  const eyeY = (landmarks.eyeL.y + landmarks.eyeR.y) * 0.5 - headBoneRestWorldPos.y;
  const chinY = landmarks.chin.y - headBoneRestWorldPos.y;

  const partX = -0.022 + hair.asymmetry * 0.026;
  const lenS = hair.length;
  const volS = hair.volume; // default 1.32 -> bold volumetric silhouette!
  const curlS = hair.curlStrength;
  const headOrigin = new THREE.Vector3(hc.x, hc.y - 0.02, hc.z);

  const b: LockBuilder = {
    positions: [],
    normals: [],
    tangents: [],
    uvs: [],
    seeds: [],
    indices: [],
  };

  const scalpPt = (theta: number, phi: number, extraR = 0.008): THREE.Vector3 => {
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    return new THREE.Vector3(
      hc.x + Math.sin(theta) * sinP * (rx + extraR),
      hc.y + cosP * (ry + extraR),
      hc.z + Math.cos(theta) * sinP * (rz + extraR),
    );
  };

  let lockIdx = 0;

  const lockSegs = detailLevel < 0.2 ? 9 : detailLevel < 0.45 ? 12 : 16;

  // 1. High crown & rear inner volume dome (STRICTLY ABOVE eyebrows/temples so ZERO blindfold ever covers the face!)
  const capGeo = new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.44);
  const capPos = capGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < capPos.count; i++) {
    const vx = capPos.getX(i);
    const vy = capPos.getY(i);
    const vz = capPos.getZ(i);
    // Keep front edge cleanly tucked UP & BACK behind the bangs, full rounded dome behind!
    const frontLift = vz > 0.05 ? vz * 0.036 : 0.0;
    const frontPullBack = vz > 0.0 ? -vz * rz * 0.28 : 0.0;
    const backSwell = vz < -0.1 ? Math.abs(vz) * 0.014 * volS : 0;
    const sideSwell = Math.abs(vx) * 0.014 * volS;
    capPos.setXYZ(
      i,
      hc.x + vx * (rx * 0.99 + sideSwell),
      hc.y + vy * (ry * 0.96) + frontLift + 0.016,
      hc.z + vz * (rz * 0.96 + backSwell) + frontPullBack - 0.012,
    );
  }
  capGeo.computeVertexNormals();
  const capMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hair.baseColor).multiplyScalar(0.75),
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.FrontSide,
  });
  const capMesh = new THREE.Mesh(capGeo, capMat);
  capMesh.name = 'vesper_hair_crown_mass';
  capMesh.castShadow = true;
  group.add(capMesh);

  // 2. Chunky Sculpted Bob Volume Layers (bold iconic silhouette with soft inward/outward curved ends!)
  const layers = [
    { count: 22, phiStart: 0.22, outAdd: 0.010, lenMult: 0.94, flare: 0.028, hw: 0.030, th: 0.020, curlR: 0.0045 },
    { count: 26, phiStart: 0.10, outAdd: 0.018, lenMult: 1.02, flare: 0.048, hw: 0.028, th: 0.022, curlR: 0.0072 },
    { count: 16, phiStart: 0.08, outAdd: 0.024, lenMult: 0.92, flare: 0.060, hw: 0.022, th: 0.016, curlR: 0.0095 },
  ];

  for (const layer of layers) {
    for (let i = 0; i < layer.count; i++) {
      const seed = hashSeed(++lockIdx);
      const t = i / layer.count;
      // Frame the doll face cleanly while flaring voluptuously past cheeks & jaw!
      const startAng = 0.80;
      const endAng = Math.PI * 2 - 0.80;
      const theta = THREE.MathUtils.lerp(startAng, endAng, t) + (seed - 0.5) * 0.06;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const isBack = cosT < -0.18;
      const isSide = Math.abs(sinT) > 0.52;

      const root = scalpPt(theta, layer.phiStart + (seed - 0.5) * 0.03, 0.008);
      root.x += partX * (1 - Math.abs(sinT)) * 0.45;
      root.y += 0.014 * volS;

      const asymBoost = sinT < 0 ? 0.020 * hair.asymmetry : -0.008 * hair.asymmetry;
      const targetTipY = (isBack ? chinY - 0.004 : chinY - 0.020 + asymBoost) - (lenS - 1.0) * 0.11;

      const swellSide = (layer.flare + (isSide ? 0.026 : 0.012)) * volS;
      const tipFlick = (seed > 0.35 ? 1 : -0.35) * (isSide ? 0.028 : 0.014) * volS;

      const p0 = root;
      const p1 = scalpPt(theta, Math.min(0.64, layer.phiStart + 0.32), (layer.outAdd + 0.014) * volS);
      const p2 = new THREE.Vector3(
        hc.x + sinT * (rx + swellSide * 0.86),
        THREE.MathUtils.lerp(eyeY + 0.028, chinY + 0.036, 0.44),
        hc.z + cosT * (rz + swellSide * 0.72) + (isSide ? 0.010 : 0.0),
      );
      const p3 = new THREE.Vector3(
        hc.x + sinT * (rx + swellSide * 1.08),
        THREE.MathUtils.lerp(p2.y, targetTipY, 0.62 * layer.lenMult),
        hc.z + cosT * (rz + swellSide * 0.86) + (isSide ? 0.016 : -0.006),
      );
      const p4 = new THREE.Vector3(
        hc.x + sinT * (rx + swellSide * 0.96 + tipFlick),
        targetTipY + (1 - layer.lenMult) * 0.032 + (seed - 0.5) * 0.014,
        hc.z + cosT * (rz + swellSide * 0.78 + tipFlick * 0.35),
      );

      const dense = new THREE.CatmullRomCurve3([p0, p1, p2, p3, p4]).getPoints(18);
      const curled = applyTransportedWaveCurl(dense, {
        radius: layer.curlR * curlS * (0.72 + 0.48 * seed),
        pitch: (0.175 + 0.055 * seed) / Math.max(0.65, curlS * 0.72),
        start: 0.30,
        flatness: 0.52,
        tipFlare: 1.48,
        phase: seed * Math.PI * 2,
        direction: sinT >= 0 ? 1 : -1,
      });

      appendSculptedLock(
        b,
        curled,
        headOrigin,
        layer.hw * (0.72 + 0.16 * volS),
        layer.hw * (0.95 + 0.24 * seed) * (0.85 + 0.15 * volS),
        layer.th * 0.75,
        layer.th * (0.95 + 0.22 * seed),
        seed,
        lockSegs,
      );
    }
  }

  // 3. Thick Sculpted Asymmetrical Sweeping Curtain Bangs (opened slightly to reveal BOTH glowing amber eyes!)
  const bangSpecs = [
    // Character right side (viewer left) — sweeping cleanly past outer brow & temple
    { rX: -0.012, tX: -0.068, tY: eyeY + 0.026, tZ: rz * 1.12, hw: 0.020, th: 0.016, sweep: -1 },
    { rX: -0.022, tX: -0.090, tY: eyeY - 0.008, tZ: rz * 1.04, hw: 0.024, th: 0.019, sweep: -1 },
    { rX: -0.032, tX: -0.106, tY: chinY + 0.028, tZ: rz * 0.84, hw: 0.028, th: 0.021, sweep: -1 },
    { rX: -0.040, tX: -0.118, tY: chinY - 0.004, tZ: rz * 0.62, hw: 0.028, th: 0.021, sweep: -1 },

    // Character left side (viewer right) — fuller iconic sweep framing outer cheek clearly
    { rX: -0.006, tX: 0.042, tY: eyeY + 0.038, tZ: rz * 1.14, hw: 0.020, th: 0.016, sweep: 1 },
    { rX: 0.006,  tX: 0.068, tY: eyeY + 0.016, tZ: rz * 1.10, hw: 0.024, th: 0.019, sweep: 1 },
    { rX: 0.018,  tX: 0.088, tY: eyeY - 0.012, tZ: rz * 1.00, hw: 0.026, th: 0.021, sweep: 1 },
    { rX: 0.028,  tX: 0.106, tY: chinY + 0.026, tZ: rz * 0.82, hw: 0.030, th: 0.022, sweep: 1 },
    { rX: 0.038,  tX: 0.118, tY: chinY - 0.002, tZ: rz * 0.64, hw: 0.028, th: 0.021, sweep: 1 },

    // Soft forehead crown drape raised high enough so BOTH brows & eyes shine unobstructed!
    { rX: -0.016, tX: -0.030, tY: eyeY + 0.056, tZ: rz * 1.14, hw: 0.019, th: 0.015, sweep: -1 },
    { rX: 0.004,  tX: 0.016,  tY: eyeY + 0.060, tZ: rz * 1.14, hw: 0.019, th: 0.015, sweep: 1 },
  ];

  for (const bg of bangSpecs) {
    const seed = hashSeed(++lockIdx);
    const sweepShift = hair.bangsSweep * 0.010;
    const p0 = new THREE.Vector3(hc.x + partX * 0.55 + bg.rX, topY + 0.016 * volS, hc.z + rz * 0.06);
    const p1 = new THREE.Vector3(
      hc.x + (partX * 0.35 + bg.rX * 0.45 + bg.tX * 0.36) + sweepShift * 0.3,
      topY - 0.002 + 0.018 * volS,
      hc.z + rz * 0.84,
    );
    const p2 = new THREE.Vector3(
      hc.x + bg.tX * 0.82 + sweepShift,
      THREE.MathUtils.lerp(p1.y, bg.tY, 0.54),
      hc.z + bg.tZ * 1.04,
    );
    const p3 = new THREE.Vector3(
      hc.x + bg.tX * 1.04 + bg.sweep * 0.014 * volS,
      bg.tY - (lenS - 1.0) * 0.05,
      hc.z + bg.tZ * 0.90,
    );
    const dense = new THREE.CatmullRomCurve3([p0, p1, p2, p3]).getPoints(16);
    const curled = applyTransportedWaveCurl(dense, {
      radius: 0.0042 * curlS,
      pitch: 0.17,
      start: 0.38,
      flatness: 0.58,
      tipFlare: 1.38,
      phase: seed * Math.PI * 2,
      direction: bg.sweep as 1 | -1,
    });
    appendSculptedLock(
      b,
      curled,
      headOrigin,
      bg.hw * 0.82,
      bg.hw * (0.95 + 0.15 * volS),
      bg.th * 0.78,
      bg.th * (0.95 + 0.12 * volS),
      seed,
      14,
    );
  }

  // 4. Sculpted crown bridge volumes sealing the top silhouette with zero crown gap!
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const xOff = THREE.MathUtils.lerp(-0.072, 0.072, t);
    const seed = hashSeed(++lockIdx);
    const p0 = new THREE.Vector3(hc.x + xOff * 0.50, topY + 0.010, hc.z - rz * 0.72);
    const p1 = new THREE.Vector3(hc.x + xOff * 0.80, topY + 0.034 * volS, hc.z + rz * 0.06);
    const p2 = new THREE.Vector3(hc.x + xOff * 1.04 + (xOff >= 0 ? 0.010 : -0.010), topY + 0.006 * volS, hc.z + rz * 0.64);
    const p3 = new THREE.Vector3(hc.x + xOff * 1.24 + (xOff >= 0 ? 0.028 : -0.028), eyeY + 0.048 + (seed - 0.5) * 0.012, hc.z + rz * 1.00);
    appendSculptedLock(b, [p0, p1, p2, p3], headOrigin, 0.026, 0.032, 0.018, 0.022, seed, lockSegs);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.normals, 3));
  geo.setAttribute('aTangent', new THREE.Float32BufferAttribute(b.tangents, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
  geo.setAttribute('aStrandSeed', new THREE.Float32BufferAttribute(b.seeds, 1));
  geo.setIndex(b.indices);
  geo.computeBoundingSphere();

  const hairMesh = new THREE.Mesh(geo, material);
  hairMesh.name = 'vesper_hair_locks';
  hairMesh.castShadow = true;
  hairMesh.receiveShadow = true;
  group.add(hairMesh);

  return {
    group,
    material,
    dispose() {
      geo.dispose();
      capGeo.dispose();
      capMat.dispose();
      material.dispose();
    },
  };
}

export interface VesperBrowsRuntime {
  group: THREE.Group;
  materials: THREE.ShaderMaterial[];
  dispose(): void;
}

/**
 * Legacy 3D brow & winged upper eyelash strips (used only when faceStyle === 'sculpted_3d').
 */
export function buildVesperBrowsAndLashes(
  landmarks: AnatomyLandmarks,
  skin: AnatomySkin,
  headBoneRestWorldPos: THREE.Vector3,
): VesperBrowsRuntime {
  const group = new THREE.Group();
  group.name = 'vesper_brows_lashes';

  const lashMat = createVesperLashMaterial(skin.eyelinerColor);
  const browMat = createVesperLashMaterial(skin.eyebrowColor);
  const geos: THREE.BufferGeometry[] = [];

  for (const side of [-1, 1] as const) {
    const ec = (side > 0 ? landmarks.eyeL : landmarks.eyeR).clone().sub(headBoneRestWorldPos);
    const r = landmarks.eyeRadius;
    const archLift = skin.expressionBrowArch * 0.004;

    const lashPts = [
      new THREE.Vector3(ec.x - side * r * 0.88, ec.y - r * 0.04, ec.z + r * 0.82),
      new THREE.Vector3(ec.x - side * r * 0.25, ec.y + r * 0.34, ec.z + r * 1.00),
      new THREE.Vector3(ec.x + side * r * 0.55, ec.y + r * 0.32, ec.z + r * 0.90),
      new THREE.Vector3(ec.x + side * r * 1.38, ec.y + r * 0.52, ec.z + r * 0.52),
    ];
    const lashGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lashPts), 14, r * 0.095, 6, false);
    const lashMesh = new THREE.Mesh(lashGeo, lashMat);
    lashMesh.name = side > 0 ? 'vesper_lash_l' : 'vesper_lash_r';
    group.add(lashMesh);
    geos.push(lashGeo);

    const browPts = [
      new THREE.Vector3(ec.x - side * r * 0.85, ec.y + r * 0.88, ec.z + r * 1.12),
      new THREE.Vector3(ec.x + side * r * 0.10, ec.y + r * 1.10 + archLift, ec.z + r * 1.14),
      new THREE.Vector3(ec.x + side * r * 1.05, ec.y + r * 1.18 + archLift * 1.1, ec.z + r * 0.90),
      new THREE.Vector3(ec.x + side * r * 1.62, ec.y + r * 0.90, ec.z + r * 0.44),
    ];
    const browGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(browPts), 12, r * 0.088, 6, false);
    const browMesh = new THREE.Mesh(browGeo, browMat);
    browMesh.name = side > 0 ? 'vesper_brow_l' : 'vesper_brow_r';
    group.add(browMesh);
    geos.push(browGeo);
  }

  return {
    group,
    materials: [lashMat, browMat],
    dispose() {
      for (const g of geos) g.dispose();
      lashMat.dispose();
      browMat.dispose();
    },
  };
}
