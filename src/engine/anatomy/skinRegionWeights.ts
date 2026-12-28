import * as THREE from 'three';
import type { AnatomyLandmarks } from './anatomyBuilder';

export const SKIN_REGION_ATTR = 'aSkinRegions';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

function gaussian(d: number, sigma: number): number {
  const s = Math.max(1e-5, sigma);
  return Math.exp(-(d * d) / (s * s));
}

/**
 * Generates smooth rest-position anatomical vertex masks for the standalone head mesh:
 *   x = warmth (cheeks, nose tip/bridge, ears, eyelids, chin)
 *   y = cool   (jaw, temples, lower face / neck blend)
 *   z = sheen  (nose bridge/tip, cheekbone crest, forehead center)
 *   w = occ    (under-chin, eye socket hollow, neck base)
 *
 * Uses head-local bounding proportions so weights transfer cleanly with transforms.
 */
export function buildHeadSkinRegionWeights(
  geometry: THREE.BufferGeometry,
): THREE.Float32BufferAttribute {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const count = pos.count;
  const out = new Float32Array(count * 4);

  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const minX = box ? box.min.x : -0.1;
  const maxX = box ? box.max.x : 0.1;
  const minY = box ? box.min.y : -0.12;
  const maxY = box ? box.max.y : 0.12;
  const minZ = box ? box.min.z : -0.1;
  const maxZ = box ? box.max.z : 0.12;

  const halfW = Math.max(0.04, (maxX - minX) * 0.5);
  const h = Math.max(0.08, maxY - minY);
  const d = Math.max(0.08, maxZ - minZ);
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;
  const midZ = (minZ + maxZ) * 0.5;

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const nx = Math.abs(x - midX) / halfW; // 0 center -> 1 side
    const ny = (y - midY) / (h * 0.5); // -1 neck bottom -> +1 crown
    const nz = (z - midZ) / (d * 0.5); // -1 back -> +1 nose front

    const frontMask = smoothstep(-0.15, 0.45, nz);

    // Warmth: cheeks, nose tip, ears, upper lids, subtle chin tip
    const cheek = gaussian(nx - 0.46, 0.28) * gaussian(ny - 0.02, 0.24) * frontMask;
    const noseWarm = gaussian(nx, 0.14) * gaussian(ny + 0.08, 0.18) * smoothstep(0.35, 0.85, nz);
    const earWarm = smoothstep(0.76, 0.96, nx) * gaussian(ny + 0.02, 0.26) * (1 - smoothstep(0.2, 0.65, nz));
    const lidWarm = gaussian(nx - 0.34, 0.16) * gaussian(ny - 0.22, 0.10) * frontMask;
    const chinWarm = gaussian(nx, 0.22) * gaussian(ny + 0.54, 0.14) * frontMask;
    const warmth = clamp01(cheek * 0.72 + noseWarm * 0.55 + earWarm * 0.48 + lidWarm * 0.36 + chinWarm * 0.22);

    // Cool: jaw underside, lower side cheeks, temples, neck seat transition
    const jawCool = smoothstep(0.28, 0.78, nx) * gaussian(ny + 0.42, 0.26) * smoothstep(-0.35, 0.35, nz);
    const templeCool = smoothstep(0.42, 0.85, nx) * gaussian(ny - 0.38, 0.24) * frontMask;
    const neckBlendCool = smoothstep(-0.55, -0.92, ny) * 0.55;
    const cool = clamp01(jawCool * 0.68 + templeCool * 0.45 + neckBlendCool * 0.5);

    // Sheen: nose bridge/tip, cheekbone crest, center forehead, subtle chin highlight
    const noseBridge = gaussian(nx, 0.10) * smoothstep(-0.18, 0.30, ny) * (1 - smoothstep(0.30, 0.55, ny)) * smoothstep(0.45, 0.92, nz);
    const cheekCrest = gaussian(nx - 0.44, 0.20) * gaussian(ny - 0.06, 0.14) * smoothstep(0.25, 0.75, nz);
    const forehead = gaussian(nx, 0.36) * gaussian(ny - 0.52, 0.22) * smoothstep(0.20, 0.70, nz);
    const sheen = clamp01(noseBridge * 0.88 + cheekCrest * 0.62 + forehead * 0.48 + chinWarm * 0.30);

    // Soft occlusion: under-chin, neck base (eye crease shading now tracks live landmarks in shader!)
    const underChin = gaussian(ny + 0.66, 0.16) * gaussian(nx, 0.48) * smoothstep(-0.15, 0.55, nz);
    const neckBase = smoothstep(-0.72, -1.0, ny) * 0.45;
    const occ = clamp01(underChin * 0.56 + neckBase * 0.40);

    out[i * 4] = warmth;
    out[i * 4 + 1] = cool;
    out[i * 4 + 2] = sheen;
    out[i * 4 + 3] = occ;
  }

  return new THREE.Float32BufferAttribute(out, 4);
}

/**
 * Generates smooth rest-position anatomical vertex masks for the skinned body mesh:
 *   x = warmth (shoulders, chest/sternum, hands, subtle knees/neck blush)
 *   y = cool   (side torso, neck base matching head seam, lower limbs)
 *   z = sheen  (shoulder caps, collarbone ridge, chest/limb crests)
 *   w = occ    (neck under-chin, under-bust, inner thighs, grounding)
 */
export function buildBodySkinRegionWeights(
  geometry: THREE.BufferGeometry,
  landmarks: AnatomyLandmarks,
): THREE.Float32BufferAttribute {
  const posAttr = (geometry.getAttribute('aRestPos') ?? geometry.getAttribute('position')) as THREE.BufferAttribute;
  const count = posAttr.count;
  const out = new Float32Array(count * 4);

  const neckBaseY = landmarks.neckBaseY;
  const neckTopY = landmarks.neckTopY;
  const shoulderY = landmarks.shoulderY;
  const bustY = landmarks.bustY;
  const crotchY = landmarks.crotchY;

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const absX = Math.abs(x);

    // Shoulder / collarbone / chest warmth
    const shoulderCap = gaussian(y - (shoulderY + 0.015), 0.068) * smoothstep(0.05, 0.20, absX);
    const chestWarm = gaussian(y - (bustY + 0.03), 0.09) * gaussian(absX, 0.085) * smoothstep(0.0, 0.09, z);
    const neckWarm = gaussian(y - (neckBaseY + 0.04), 0.055) * gaussian(absX, 0.07);
    const warmth = clamp01(shoulderCap * 0.50 + chestWarm * 0.58 + neckWarm * 0.24);

    // Cool variation: subtle neck seam match, lateral torso/arms, lower legs
    const neckSeamCool = smoothstep(neckBaseY - 0.02, neckTopY + 0.01, y) * 0.36;
    const lateralCool = smoothstep(0.09, 0.26, absX) * (1 - shoulderCap * 0.45) * 0.30;
    const lowerLimbCool = smoothstep(crotchY + 0.05, crotchY - 0.45, y) * 0.22;
    const cool = clamp01(neckSeamCool + lateralCool + lowerLimbCool);

    // Sheen: collarbone ridge, shoulder tops, upper chest
    const collarbone = gaussian(y - (shoulderY + 0.025), 0.042) * smoothstep(0.02, 0.14, absX) * smoothstep(-0.02, 0.07, z);
    const sheen = clamp01(shoulderCap * 0.65 + collarbone * 0.62 + chestWarm * 0.30);

    // Quiet occlusion: neck under-chin, under-bust, inner thighs
    const neckAO = gaussian(y - (neckBaseY + 0.02), 0.050) * smoothstep(0.09, 0.0, absX) * smoothstep(-0.02, 0.06, z);
    const thighAO = smoothstep(0.085, 0.0, absX) * gaussian(y - (crotchY - 0.12), 0.18);
    const occ = clamp01(neckAO * 0.42 + thighAO * 0.40);

    out[i * 4] = warmth;
    out[i * 4 + 1] = cool;
    out[i * 4 + 2] = sheen;
    out[i * 4 + 3] = occ;
  }

  return new THREE.Float32BufferAttribute(out, 4);
}

export function attachHeadSkinRegionWeights(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  geometry.setAttribute(SKIN_REGION_ATTR, buildHeadSkinRegionWeights(geometry));
  return geometry;
}

export function attachBodySkinRegionWeights(
  geometry: THREE.BufferGeometry,
  landmarks: AnatomyLandmarks,
): THREE.BufferGeometry {
  geometry.setAttribute(SKIN_REGION_ATTR, buildBodySkinRegionWeights(geometry, landmarks));
  return geometry;
}
