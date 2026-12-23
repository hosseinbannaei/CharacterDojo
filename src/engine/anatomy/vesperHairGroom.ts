// Hair curl math adapted cleanly from GroomLab (Copyright 2026 Nick Rutlinh, Apache 2.0)
// and Humanoit lock-curl.js (Apache 2.0). See docs/ANATOMY-PROVENANCE.md.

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
 * Transported-frame, length-preserving helical wave curl (adapted from GroomLab, Apache 2.0).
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
    const ramp = smooth(0, Math.min(opts.pitch * 0.4, (total - onset) * 0.65), s - onset);
    const r = opts.radius * ramp * (1 + (opts.tipFlare - 1) * smooth(0.45, 1.0, v));
    const angle = opts.phase + (2 * Math.PI * (s - total)) / Math.max(0.03, opts.pitch);

    offset
      .copy(plane)
      .multiplyScalar(opts.direction * r * Math.cos(angle))
      .addScaledVector(normal, opts.direction * r * (1 - opts.flatness) * Math.sin(angle));

    // Length-preserving step projection so tight waves don't stretch locks unnaturally
    step.copy(pts[i]).sub(pts[i - 1]).add(offset).sub(prevOffset);
    if (step.lengthSq() < 1e-10) step.copy(pts[i]).sub(pts[i - 1]);
    step.setLength(s - arc[i - 1]);
    out.push(out[i - 1].clone().add(step));
    prevOffset.copy(offset);
  }
  return out;
}

interface RibbonBuilder {
  positions: number[];
  normals: number[];
  tangents: number[];
  uvs: number[];
  seeds: number[];
  indices: number[];
}

function appendHairRibbon(
  b: RibbonBuilder,
  controlPoints: THREE.Vector3[],
  widthRoot: number,
  widthMid: number,
  widthTip: number,
  cupDepth: number,
  seed: number,
  segments = 16,
  crossCols = 3,
): void {
  const curve = new THREE.CatmullRomCurve3(controlPoints, false, 'centripetal', 0.5);
  const pts = curve.getPoints(segments);
  const baseVert = b.positions.length / 3;

  const headOrigin = new THREE.Vector3(0, controlPoints[0].y - 0.06, 0);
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

    // Smooth root -> mid -> tapered tip width curve
    const w = v < 0.55
      ? THREE.MathUtils.lerp(widthRoot, widthMid, smooth(0.0, 0.55, v))
      : THREE.MathUtils.lerp(widthMid, widthTip, smooth(0.55, 1.0, v));

    for (let c = 0; c < crossCols; c++) {
      const u = c / (crossCols - 1); // 0..1
      const su = (u - 0.5) * 2; // -1..1
      // Subtle arched cupping gives locks real 3D thickness from EVERY camera angle!
      const arch = (1 - su * su) * cupDepth * (1 - 0.4 * v);
      const px = p.x + side.x * su * w * 0.5 + surfNormal.x * arch;
      const py = p.y + side.y * su * w * 0.5 + surfNormal.y * arch;
      const pz = p.z + side.z * su * w * 0.5 + surfNormal.z * arch;

      // Blend normal outward along ribbon curvature for rich silky highlights
      const nx = surfNormal.x + side.x * su * 0.48;
      const ny = surfNormal.y + side.y * su * 0.48;
      const nz = surfNormal.z + side.z * su * 0.48;
      const nLen = Math.hypot(nx, ny, nz) || 1;

      b.positions.push(px, py, pz);
      b.normals.push(nx / nLen, ny / nLen, nz / nLen);
      b.tangents.push(tangent.x, tangent.y, tangent.z);
      b.uvs.push(u, v);
      b.seeds.push(seed);
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let c = 0; c < crossCols - 1; c++) {
      const a = baseVert + i * crossCols + c;
      const c1 = a + 1;
      const d = a + crossCols;
      const e = d + 1;
      b.indices.push(a, c1, d, c1, e, d);
    }
  }
}

export interface VesperHairRuntime {
  group: THREE.Group;
  material: THREE.ShaderMaterial;
  dispose(): void;
}

/**
 * Generates Vesper's signature short, voluminous, asymmetrical tousled black bob
 * directly in head-bone local coordinates, anchored strictly to the deformed skull.
 */
export function buildVesperHairGroom(
  landmarks: AnatomyLandmarks,
  hair: AnatomyHair,
  headBoneRestWorldPos: THREE.Vector3,
): VesperHairRuntime {
  const group = new THREE.Group();
  group.name = 'vesper_hair_groom';

  const material = createVesperHairMaterial(hair);
  if (!hair.enabled || hair.style === 'none') {
    return {
      group,
      material,
      dispose() {
        material.dispose();
      },
    };
  }

  // Convert landmark coordinates into head-bone local space
  const hc = landmarks.headCenter.clone().sub(headBoneRestWorldPos);
  const rx = landmarks.headWidth * 0.54;
  const ry = landmarks.headHeight * 0.51;
  const rz = landmarks.headDepth * 0.54;
  const topY = landmarks.headTop.y - headBoneRestWorldPos.y;
  const eyeY = (landmarks.eyeL.y + landmarks.eyeR.y) * 0.5 - headBoneRestWorldPos.y;
  const chinY = landmarks.chin.y - headBoneRestWorldPos.y;

  const partX = -0.018 + hair.asymmetry * 0.022;
  const lenS = hair.length;
  const volS = hair.volume;
  const curlS = hair.curlStrength;

  const b: RibbonBuilder = {
    positions: [],
    normals: [],
    tangents: [],
    uvs: [],
    seeds: [],
    indices: [],
  };

  // Helper: map scalp spherical direction (theta from +Z, phi from top) -> skull surface point
  const scalpPt = (theta: number, phi: number, extraR = 0.004): THREE.Vector3 => {
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    return new THREE.Vector3(
      hc.x + Math.sin(theta) * sinP * (rx + extraR),
      hc.y + cosP * (ry + extraR),
      hc.z + Math.cos(theta) * sinP * (rz + extraR),
    );
  };

  let lockIdx = 0;

  // 1. Rounded crown shadow cap (hugs top/back scalp seamlessly — NO bald forehead part gap!)
  const capGeo = new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.50);
  const capPos = capGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < capPos.count; i++) {
    const vx = capPos.getX(i);
    const vy = capPos.getY(i);
    const vz = capPos.getZ(i);
    // Keep strictly ABOVE eyebrows & temples in front, full coverage at crown & back!
    const frontLift = vz > 0.15 ? vz * 0.028 : -0.008;
    const frontBack = vz > 0.15 ? -vz * rz * 0.14 : 0;
    const backDrop = vz < -0.1 ? vz * 0.032 : 0;
    capPos.setXYZ(
      i,
      hc.x + vx * (rx * 0.95),
      hc.y + vy * (ry * 0.89) + frontLift * 0.7 + backDrop - 0.008,
      hc.z + vz * (rz * 0.95) + frontBack - 0.008,
    );
  }
  capGeo.computeVertexNormals();
  const capMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hair.baseColor).multiplyScalar(0.62),
    roughness: 0.78,
    metalness: 0.06,
    side: THREE.FrontSide,
  });
  const capMesh = new THREE.Mesh(capGeo, capMat);
  capMesh.name = 'vesper_hair_scalp_shadow';
  group.add(capMesh);

  // 2. Main smooth rounded layered bob curtain (natural dome crown -> softly tousled jaw-length waves!)
  const layers = [
    { name: 'inner', count: 30, phiStart: 0.24, outAdd: 0.004, lenMult: 0.90, flare: 0.012, w: 0.036, curlR: 0.0040 },
    { name: 'main', count: 40, phiStart: 0.10, outAdd: 0.009, lenMult: 1.00, flare: 0.024, w: 0.040, curlR: 0.0068 },
    { name: 'outer', count: 28, phiStart: 0.04, outAdd: 0.014, lenMult: 0.94, flare: 0.032, w: 0.028, curlR: 0.0095 },
  ];

  for (const layer of layers) {
    for (let i = 0; i < layer.count; i++) {
      const seed = hashSeed(++lockIdx);
      const t = i / layer.count;
      // Wide open face arc (keep eyes & cheekbones clear while framing sides smoothly)
      const startAng = 0.88;
      const endAng = Math.PI * 2 - 0.88;
      const theta = THREE.MathUtils.lerp(startAng, endAng, t) + (seed - 0.5) * 0.055;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const isBack = cosT < -0.20;
      const isSide = Math.abs(sinT) > 0.60;

      // Start smoothly close to crown dome center so NO boxy square corners ever form!
      const root = scalpPt(theta, layer.phiStart + (seed - 0.5) * 0.04, 0.003);
      root.x += partX * (1 - Math.abs(sinT)) * 0.4;
      root.y += 0.004 * volS;

      const asymBoost = sinT < 0 ? 0.016 * hair.asymmetry : -0.006 * hair.asymmetry;
      const targetTipY = (isBack
        ? chinY - 0.006
        : chinY - 0.016 + asymBoost) - (lenS - 1.0) * 0.10;

      // True rounded dome trajectory: hug skull at p1, gently swell around temple/cheek at p2, curve in & subtly flick at tip!
      const r1 = 1.04 + (layer.outAdd * 0.55) * volS;
      const r2 = 1.12 + (layer.flare * 0.72 + (isSide ? 0.012 : 0.004)) * volS / Math.max(0.05, rx);
      const tipFlick = (seed > 0.45 ? 1 : -0.45) * (isSide ? 0.018 : 0.010) * volS;

      const p0 = root;
      const p1 = scalpPt(theta, Math.min(0.68, layer.phiStart + 0.34), (r1 - 1) * rx + 0.004);
      const p2 = new THREE.Vector3(
        hc.x + sinT * (rx * r2 * 0.96),
        THREE.MathUtils.lerp(eyeY + 0.018, chinY + 0.025, 0.44),
        hc.z + cosT * (rz * (1.06 + layer.flare * 0.65 * volS / Math.max(0.05, rz))) + (isSide ? 0.006 : 0),
      );
      const p3 = new THREE.Vector3(
        hc.x + sinT * (rx + (layer.flare * 0.92 + 0.008) * volS),
        THREE.MathUtils.lerp(p2.y, targetTipY, 0.64 * layer.lenMult),
        hc.z + cosT * (rz + layer.flare * 0.85 * volS) + (isSide ? 0.010 : -0.004),
      );
      const p4 = new THREE.Vector3(
        hc.x + sinT * (rx + (layer.flare * 0.85 + tipFlick) * volS),
        targetTipY + (1 - layer.lenMult) * 0.036 + (seed - 0.5) * 0.016,
        hc.z + cosT * (rz + (layer.flare * 0.80 + tipFlick * 0.35) * volS),
      );

      // Gentle long-pitch GroomLab wave curl with 24 smooth stations -> silky waves!
      const rawPts = [p0, p1, p2, p3, p4];
      const dense = new THREE.CatmullRomCurve3(rawPts).getPoints(24);
      const curled = applyTransportedWaveCurl(dense, {
        radius: layer.curlR * curlS * (0.72 + 0.52 * seed),
        pitch: (0.165 + 0.065 * seed) / Math.max(0.6, curlS * 0.7),
        start: 0.32,
        flatness: 0.45,
        tipFlare: 1.45,
        phase: seed * Math.PI * 2,
        direction: sinT >= 0 ? 1 : -1,
      });

      appendHairRibbon(
        b,
        curled,
        layer.w * 0.82,
        layer.w * (0.90 + 0.24 * seed),
        layer.w * 0.14,
        0.0055,
        seed,
        24,
        3,
      );
    }
  }

  // 3. Soft Voluminous Asymmetric Sweeping Curtain Bangs (covers high forehead naturally, keeps BOTH eyes bright!)
  const bangSpecs = [
    // Character's right side (viewer's left) -> sweeps delicately past outer temple & cheek
    { rX: -0.006, tX: -0.050, tY: eyeY + 0.032, tZ: rz * 1.04, w: 0.026, sweep: -1 },
    { rX: -0.014, tX: -0.068, tY: eyeY + 0.014, tZ: rz * 0.99, w: 0.028, sweep: -1 },
    { rX: -0.022, tX: -0.080, tY: chinY + 0.034, tZ: rz * 0.80, w: 0.032, sweep: -1 },
    { rX: -0.030, tX: -0.088, tY: chinY + 0.004, tZ: rz * 0.65, w: 0.032, sweep: -1 },
    // Character's left side (viewer's right) -> richer sweeping curtain bang crossing forehead toward brow!
    { rX: -0.012, tX: 0.026, tY: eyeY + 0.038, tZ: rz * 1.06, w: 0.026, sweep: 1 },
    { rX: -0.004, tX: 0.048, tY: eyeY + 0.028, tZ: rz * 1.05, w: 0.028, sweep: 1 },
    { rX: 0.006, tX: 0.066, tY: eyeY + 0.012, tZ: rz * 0.98, w: 0.030, sweep: 1 },
    { rX: 0.016, tX: 0.080, tY: chinY + 0.038, tZ: rz * 0.84, w: 0.032, sweep: 1 },
    { rX: 0.024, tX: 0.088, tY: chinY + 0.006, tZ: rz * 0.68, w: 0.032, sweep: 1 },
    // Full center crown cover sweeping gracefully across upper forehead
    { rX: -0.010, tX: -0.024, tY: eyeY + 0.040, tZ: rz * 1.07, w: 0.024, sweep: -1 },
    { rX: -0.002, tX: 0.010, tY: eyeY + 0.046, tZ: rz * 1.07, w: 0.022, sweep: 1 },
  ];

  for (const bg of bangSpecs) {
    const seed = hashSeed(++lockIdx);
    const sweepShift = hair.bangsSweep * 0.008;
    const p0 = new THREE.Vector3(hc.x + partX * 0.6 + bg.rX, topY - 0.002, hc.z + rz * 0.16);
    const p1 = new THREE.Vector3(
      hc.x + (partX * 0.4 + bg.rX * 0.45 + bg.tX * 0.35) + sweepShift * 0.3,
      topY - 0.016 + 0.004 * volS,
      hc.z + rz * 0.82,
    );
    const p2 = new THREE.Vector3(
      hc.x + bg.tX * 0.78 + sweepShift,
      THREE.MathUtils.lerp(p1.y, bg.tY, 0.56),
      hc.z + bg.tZ * 1.02,
    );
    const p3 = new THREE.Vector3(
      hc.x + bg.tX * 1.02 + bg.sweep * 0.008 * volS,
      bg.tY - (lenS - 1.0) * 0.05,
      hc.z + bg.tZ * 0.90,
    );
    const dense = new THREE.CatmullRomCurve3([p0, p1, p2, p3]).getPoints(18);
    const curled = applyTransportedWaveCurl(dense, {
      radius: 0.0036 * curlS,
      pitch: 0.16,
      start: 0.40,
      flatness: 0.55,
      tipFlare: 1.32,
      phase: seed * Math.PI * 2,
      direction: bg.sweep as 1 | -1,
    });
    appendHairRibbon(b, curled, bg.w * 0.92, bg.w, bg.w * 0.16, 0.004, seed, 18, 3);
  }

  // 3b. Top-center crown bridge locks raised cleanly above shadow cap (100% silky hair coverage!)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const xOff = THREE.MathUtils.lerp(-0.056, 0.056, t);
    const seed = hashSeed(++lockIdx);
    const p0 = new THREE.Vector3(hc.x + xOff * 0.55, topY + 0.004, hc.z - rz * 0.55);
    const p1 = new THREE.Vector3(hc.x + xOff * 0.78, topY + 0.016, hc.z + rz * 0.04);
    const p2 = new THREE.Vector3(hc.x + xOff * 0.96 + (xOff >= 0 ? 0.008 : -0.008), topY - 0.004, hc.z + rz * 0.58);
    const p3 = new THREE.Vector3(hc.x + xOff * 1.16 + (xOff >= 0 ? 0.022 : -0.022), eyeY + 0.036 + (seed - 0.5) * 0.014, hc.z + rz * 0.96);
    appendHairRibbon(b, [p0, p1, p2, p3], 0.036, 0.040, 0.012, 0.005, seed, 16, 3);
  }

  // 4. Subtle close-hugging lower wisps at jawline/ends (NO floating spider-leg crown flyaways!)
  const flyCount = Math.round(10 * hair.flyaways);
  for (let i = 0; i < flyCount; i++) {
    const seed = hashSeed(++lockIdx);
    const theta = THREE.MathUtils.lerp(1.05, Math.PI * 2 - 1.05, hashSeed(i + 80));
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const root = scalpPt(theta, 0.68 + seed * 0.16, 0.006);
    const flare = (0.014 + 0.012 * seed) * volS;
    const tipY = THREE.MathUtils.lerp(eyeY - 0.025, chinY - 0.024, hashSeed(i + 200)) - (lenS - 1) * 0.08;
    const pts = [
      root,
      new THREE.Vector3(hc.x + sinT * (rx + flare * 0.55), root.y - 0.024, hc.z + cosT * (rz + flare * 0.55)),
      new THREE.Vector3(hc.x + sinT * (rx + flare * 0.88), THREE.MathUtils.lerp(root.y, tipY, 0.62), hc.z + cosT * (rz + flare * 0.85)),
      new THREE.Vector3(hc.x + sinT * (rx + flare * 1.06), tipY, hc.z + cosT * (rz + flare * 0.95)),
    ];
    const dense = new THREE.CatmullRomCurve3(pts).getPoints(12);
    appendHairRibbon(b, dense, 0.005, 0.0065, 0.0014, 0.0012, seed, 12, 2);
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
  group.add(hairMesh);

  return {
    group,
    material,
    dispose() {
      capGeo.dispose();
      capMat.dispose();
      geo.dispose();
      material.dispose();
    },
  };
}

/**
 * Builds sculpted 3D curved eyebrows and winged upper/lower eyelashes anchored directly
 * to the deformed eye landmarks so the face looks razor-sharp from front, 3/4, and profile!
 */
export function buildVesperBrowsAndLashes(
  landmarks: AnatomyLandmarks,
  skin: AnatomySkin,
  headBoneRestWorldPos: THREE.Vector3,
): { group: THREE.Group; materials: THREE.ShaderMaterial[]; dispose(): void } {
  const group = new THREE.Group();
  group.name = 'vesper_brows_lashes';
  const browMat = createVesperLashMaterial(skin.eyebrowColor);
  const lashMat = createVesperLashMaterial(skin.eyelinerColor);

  const mkRibbon = (pts: THREE.Vector3[], widths: number[], mat: THREE.ShaderMaterial, name: string) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const t = i / (pts.length - 1);
      const p = pts[i];
      const w = widths[i] ?? widths[widths.length - 1];
      pos.push(p.x, p.y - w * 0.5, p.z - 0.0005);
      pos.push(p.x, p.y + w * 0.5, p.z + 0.0008);
      uv.push(t, 0, t, 1);
      if (i < pts.length - 1) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    group.add(m);
  };

  for (const side of [1, -1]) {
    const eye = (side > 0 ? landmarks.eyeL : landmarks.eyeR).clone().sub(headBoneRestWorldPos);
    const r = landmarks.eyeRadius;
    const archLift = skin.expressionBrowArch * 0.004;

    // 1. Expressive arched eyebrow ribbon (hugging brow ridge just outside skin)
    const browPts: THREE.Vector3[] = [];
    const browW: number[] = [];
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // inner -> outer
      const bx = eye.x + side * THREE.MathUtils.lerp(-r * 0.85, r * 1.48, t);
      const arch = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.0065 + (t > 0.65 ? (t - 0.65) * 0.003 : 0);
      const by = eye.y + r * 1.38 + arch + archLift * smooth(0.3, 0.8, t);
      // Curve gently backward along temple
      const bz = eye.z + r * 0.92 - t * t * 0.0155;
      browPts.push(new THREE.Vector3(bx, by, bz));
      browW.push(THREE.MathUtils.lerp(0.0052, 0.0014, Math.pow(t, 1.35)));
    }
    mkRibbon(browPts, browW, browMat, side > 0 ? 'brow_l' : 'brow_r');

    // 2. Winged dramatic upper lash line hugging upper eyelid
    const lashPts: THREE.Vector3[] = [];
    const lashW: number[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const lx = eye.x + side * THREE.MathUtils.lerp(-r * 0.82, r * 1.32, t);
      const lidCurve = Math.sin(Math.pow(Math.min(1, t * 1.05), 0.85) * Math.PI) * r * 0.34;
      const wingFlick = t > 0.75 ? Math.pow((t - 0.75) / 0.25, 1.4) * 0.0052 : 0;
      const ly = eye.y + r * 0.14 + lidCurve + wingFlick;
      const lz = eye.z + r * 0.96 - Math.pow(t - 0.38, 2) * 0.022;
      lashPts.push(new THREE.Vector3(lx, ly, lz));
      lashW.push(t > 0.72 ? 0.0046 : THREE.MathUtils.lerp(0.0018, 0.0042, t));
    }
    mkRibbon(lashPts, lashW, lashMat, side > 0 ? 'upper_lash_l' : 'upper_lash_r');
  }

  return {
    group,
    materials: [browMat, lashMat],
    dispose() {
      group.traverse((c) => {
        if (c instanceof THREE.Mesh) c.geometry.dispose();
      });
      browMat.dispose();
      lashMat.dispose();
    },
  };
}
