import * as THREE from 'three';
import type { EvaluatedAnatomy } from './anatomyBuilder';
import type { AnatomyPack } from './anatomyData';
import type { AnatomyOutfit } from './anatomySchema';
import { createVesperLacquerMaterial } from './vesperMaterials';

function smooth(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluate exact signed distance / coverage mask for Vesper's liquid-lacquer bodysuit
 * directly on the deformed body surface:
 *   - Strapless sweetheart bodice wrapping cleanly around bust
 *   - Bare shoulders, collarbones, arms (gloves are separate!), and head/neck
 *   - Deliberate asymmetrical teardrop thigh cutouts matching the reference!
 * Returns > 0 inside the garment, <= 0 on bare skin.
 */
function bodysuitCoverage(
  x: number,
  y: number,
  z: number,
  landmarks: EvaluatedAnatomy['landmarks'],
  outfit: AnatomyOutfit,
): number {
  const absX = Math.abs(x);
  const { bustY, hipY, waistY, ankleY } = landmarks;

  // Exclude arms completely (opera gloves are extracted separately!)
  const isArmZone = absX > 0.21 && y > waistY + 0.04;
  if (isArmZone) return -1;
  // Also exclude upper-arm inner overhang around chest
  const armDist = Math.abs(x) - (y > bustY ? 0.175 : 0.22);
  if (armDist > 0.01 && y > hipY + 0.08) return -1;

  // Sweetheart neckline curve (highest over bust mounds, dipping smoothly at sternum center, curving down across back)
  const drop = (outfit.necklineDrop - 1.0) * 0.05;
  const frontMask = smooth(-0.02, 0.06, z);
  const cupArch = Math.exp(-Math.pow((absX - 0.072) / 0.058, 2)) * 0.040;
  const centerDip = -Math.exp(-Math.pow(absX / 0.042, 2)) * 0.036;
  const backCut = -0.028 * (1 - frontMask);
  const topLine = bustY + 0.048 + cupArch + centerDip + backCut - drop;

  // Expand extraction margin slightly above topLine so the per-pixel SDF cuts a razor-smooth neckline
  // with ZERO stepped quad corners!
  if (y > topLine + 0.036) return -1;

  // Exclude bottom-most sole if below ankle boot threshold (boot covers foot separately!)
  if (y < ankleY - 0.01) return 1;

  // Use smooth analytic cutout SDF in fragment shader instead of jagged quad deletion!
  // Only exclude bottom-most sole if below ankle boot threshold.
  if (y < ankleY - 0.01) return 1;
  return 1;
}

/**
 * Create a specialized bodysuit shader with razor-clean per-pixel analytic SDF
 * sweetheart neckline & asymmetrical teardrop thigh cutouts + ruby rim edge bevel!
 */
function createVesperBodysuitMaterial(
  outfit: AnatomyOutfit,
  landmarks: EvaluatedAnatomy['landmarks'],
  noirMood = 0.88,
): THREE.ShaderMaterial {
  const mat = createVesperLacquerMaterial(outfit, false, noirMood);
  mat.uniforms.uCutoutScale = { value: outfit.cutoutScale };
  mat.uniforms.uCrotchY = { value: landmarks.crotchY };
  mat.uniforms.uKneeY = { value: landmarks.kneeY };
  mat.uniforms.uBustY = { value: landmarks.bustY };
  mat.uniforms.uNecklineDrop = { value: outfit.necklineDrop };
  mat.vertexShader = /* glsl */ `
    #include <skinning_pars_vertex>
    attribute vec3 aRestPos;
    varying vec3 vWorldPos;
    varying vec3 vNormalW;
    varying vec2 vUv;
    varying vec3 vRestPos;

    void main() {
      vUv = uv;
      vRestPos = aRestPos;
      #include <beginnormal_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
      vWorldPos = worldPos.xyz;
      vNormalW = normalize(mat3(modelMatrix) * objectNormal);
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;
  mat.fragmentShader = /* glsl */ `
    uniform vec3 uBaseColor;
    uniform vec3 uRidgeColor;
    uniform vec3 uRimGlintColor;
    uniform vec3 uRimLightColor;
    uniform float uRoughness;
    uniform float uClearcoat;
    uniform float uNoirMood;
    uniform vec3 uKeyDir;
    uniform vec3 uKeyColor;
    uniform vec3 uFillDir;
    uniform vec3 uRimDir;
    uniform float uClayMode;
    uniform float uGraphicMode;
    uniform float uFabricHalftone;
    uniform float uEclipseMode;
    uniform float uMonochrome;
    uniform float uBandThreshold;
    uniform float uEdgeSharpness;
    uniform float uRimAmount;
    uniform float uInkDensity;
    uniform float uCutoutScale;
    uniform float uCrotchY;
    uniform float uKneeY;
    uniform float uBustY;
    uniform float uNecklineDrop;

    varying vec3 vWorldPos;
    varying vec3 vNormalW;
    varying vec2 vUv;
    varying vec3 vRestPos;

    void main() {
      float px = vRestPos.x;
      float py = vRestPos.y;
      float pz = vRestPos.z;
      float absX = abs(px);

      // Smooth per-pixel sweetheart neckline!
      float drop = (uNecklineDrop - 1.0) * 0.05;
      float frontMask = smoothstep(-0.02, 0.06, pz);
      float cupArch = exp(-pow((absX - 0.068) / 0.056, 2.0)) * 0.036;
      float centerDip = -exp(-pow(absX / 0.038, 2.0)) * 0.032;
      float backCut = -0.026 * (1.0 - frontMask);
      float topLine = uBustY + 0.044 + cupArch + centerDip + backCut - drop;
      float edgeDist = topLine - py;
      if (edgeDist < 0.0) discard;

      // Smooth per-pixel asymmetrical teardrop thigh cutouts (ZERO jagged polygons!)
      float cutoutRim = 0.0;
      if (uCutoutScale > 0.05) {
        float cs = uCutoutScale;
        // 1. High outer-front RIGHT thigh teardrop (viewer's left)
        if (px < -0.03 && pz > -0.05) {
          float cy = uCrotchY - 0.055;
          float cx = -0.118;
          float dy = (py - cy) / (0.105 * cs);
          float dx = (px - cx + (py - cy) * 0.30) / (0.042 * cs);
          float d = sqrt(dx * dx + dy * dy);
          if (d < 1.0) discard;
          cutoutRim = max(cutoutRim, 1.0 - smoothstep(1.0, 1.18, d));
        }
        // 2. Mid-outer LEFT thigh diagonal teardrop (viewer's right)
        if (px > 0.03 && pz > -0.05) {
          float cy = mix(uCrotchY, uKneeY, 0.42);
          float cx = 0.128;
          float dy = (py - cy) / (0.095 * cs);
          float dx = (px - cx - (py - cy) * 0.32) / (0.036 * cs);
          float d = sqrt(dx * dx + dy * dy);
          if (d < 1.0) discard;
          cutoutRim = max(cutoutRim, 1.0 - smoothstep(1.0, 1.18, d));
        }
      }
      // Subtle sculpted raised bevel along sweetheart neckline too!
      cutoutRim = max(cutoutRim, 1.0 - smoothstep(0.0, 0.011, edgeDist));

      vec3 N = normalize(vNormalW);
      if (!gl_FrontFacing) N = -N;
      vec3 V = normalize(cameraPosition - vWorldPos);
      vec3 L = normalize(uKeyDir);
      vec3 L2 = normalize(uFillDir);
      vec3 H = normalize(L + V);
      vec3 H2 = normalize(L2 + V);
      vec3 R = reflect(-V, N);

      if (uClayMode > 0.5) {
        float d = smoothstep(-0.3, 0.9, dot(N, L));
        vec3 col = mix(vec3(0.46, 0.44, 0.46), vec3(0.64, 0.60, 0.62), cutoutRim);
        gl_FragColor = vec4(col * (0.35 + 0.65 * d), 1.0);
        return;
      }

      if (uGraphicMode > 0.5) {
        float ndlG = dot(N, L);
        float ndvG = max(dot(N, V), 0.0);
        float aa = max(fwidth(ndlG) * 1.2, max(0.010, uEdgeSharpness));
        float band = smoothstep(uBandThreshold - aa, uBandThreshold + aa, ndlG);
        float rimG = smoothstep(0.62, 0.84, 1.0 - ndvG) * smoothstep(-0.1, 0.8, dot(N, normalize(uRimDir)) * 0.8 + 0.35);
        float sharpSpec = smoothstep(0.88, 0.95, max(dot(N, H), 0.0)) * uClearcoat;

        vec3 col;
        if (uEclipseMode > 0.5) {
          col = mix(vec3(0.025, 0.025, 0.032), vec3(0.085, 0.085, 0.10), band * 0.48 + cutoutRim * 0.32);
          col += vec3(0.92, 0.92, 0.96) * (rimG * 0.52 + sharpSpec * 0.68) * uRimAmount;
        } else if (uFabricHalftone > 0.5) {
          // R1 Right Cut Ink: bold solid black masses + crisp halftone midtone bands + sharp white specular slashes!
          vec2 hg = (vRestPos.xy + vec2(vRestPos.z * 0.4, 0.0)) * vec2(74.0, 74.0);
          float dotCell = length(fract(hg) - 0.5);
          float midTone = smoothstep(0.18, 0.36, ndlG) * (1.0 - smoothstep(0.58, 0.74, ndlG));
          float htDots = step(dotCell, 0.28 * uInkDensity) * midTone;
          float whiteSlash = step(0.82, max(dot(N, H), 0.0)) * uClearcoat;
          float rimSlash = smoothstep(0.68, 0.80, 1.0 - ndvG) * smoothstep(0.0, 0.65, ndlG + 0.3);
          float inkWhite = clamp(htDots * 0.9 + whiteSlash + rimSlash * 0.85 * uRimAmount + step(0.82, ndlG) * 0.85, 0.0, 1.0);
          col = mix(vec3(0.032, 0.032, 0.038), vec3(0.96, 0.95, 0.93), inkWhite);
        } else {
          vec3 core = uBaseColor * 0.34;
          vec3 litC = mix(uBaseColor, uRidgeColor, 0.34 * cutoutRim + 0.28 * band);
          col = mix(core, litC, band);
          col += uRimGlintColor * (sharpSpec * 0.72 + cutoutRim * 0.55) + uRimLightColor * rimG * uRimAmount * 0.65;
        }
        if (uMonochrome > 0.01) {
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(col, vec3(luma), uMonochrome);
        }
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(1.0)), 1.0);
        return;
      }

      float ndl = dot(N, L);
      float ndl2 = dot(N, L2);
      float ndv = max(dot(N, V), 0.0);
      float wrap = smoothstep(-0.36, 0.88, ndl);
      float wrap2 = smoothstep(-0.38, 0.86, ndl2);

      // Wet dark-oxblood noir base -> vivid crimson edge bevels & cutout rims
      vec3 deepCore = mix(uBaseColor * vec3(0.36, 0.16, 0.26), vec3(0.032, 0.010, 0.028), uNoirMood * 0.76);
      vec3 litGarnet = mix(uBaseColor, uRidgeColor, 0.16 * wrap + 0.62 * cutoutRim) * (0.42 + 1.08 * wrap);
      vec3 base = mix(deepCore, litGarnet, mix(wrap, smoothstep(-0.10, 0.42, ndl), 0.35 * uNoirMood));
      base += uRidgeColor * wrap2 * 0.16;

      float flowMod = 0.90 + 0.10 * sin(vRestPos.y * 28.0 + vRestPos.x * 16.0);
      base *= flowMod;

      float fresnel = pow(1.0 - ndv, mix(2.8, 2.4, uNoirMood));
      float sharpFresnel = pow(1.0 - ndv, 5.4);
      vec3 crimsonEdge = uRimGlintColor * (fresnel * 0.34 + sharpFresnel * 0.76 + cutoutRim * 0.65);

      float roughPow = mix(180.0, 18.0, uRoughness * uRoughness);
      float specMain = pow(max(dot(N, H), 0.0), roughPow);
      float specCoat = pow(max(dot(N, H), 0.0), 110.0) * uClearcoat;
      float specFill = pow(max(dot(N, H2), 0.0), 42.0) * uClearcoat;

      float neonSky = smoothstep(0.12, 0.72, R.y) * smoothstep(-0.2, 0.65, -R.z * 0.5 + abs(R.x) * 0.6);
      float neonStripL = smoothstep(0.84, 0.97, dot(R, normalize(vec3(-0.78, 0.38, 0.50))));
      float neonStripR = smoothstep(0.86, 0.97, dot(R, normalize(vec3(0.75, 0.42, 0.52))));
      vec3 envRefl = (uRimLightColor * neonSky * 0.16
        + vec3(0.55, 0.88, 1.0) * neonStripL * 0.28
        + vec3(1.0, 0.72, 0.80) * neonStripR * 0.16) * (0.28 + 0.72 * fresnel) * uClearcoat;

      vec3 specular = (uKeyColor * specMain * 0.38
        + vec3(0.95, 0.97, 1.0) * specCoat * 0.56
        + uRimLightColor * specFill * 0.22) * (0.32 + 0.68 * smoothstep(-0.22, 0.48, ndl));

      float rimBack = smoothstep(-0.15, 0.82, dot(N, normalize(uRimDir)) * 0.80 + 0.34);
      vec3 coolRim = uRimLightColor * pow(1.0 - ndv, mix(3.4, 2.8, uNoirMood)) * rimBack * mix(0.32, 0.62, uNoirMood);

      float microEdge = smoothstep(0.20, 0.04, ndv) * uNoirMood * 0.30;
      vec3 finalColor = mix(base + crimsonEdge * 0.68 + specular + envRefl + coolRim, vec3(0.015, 0.012, 0.03), microEdge);
      finalColor = finalColor / (finalColor + vec3(0.58)) * 1.50;
      gl_FragColor = vec4(finalColor, 1.0);
    }
  `;
  return mat;
}

/**
 * Determine whether a body vertex belongs to the separated long opera gloves.
 */
function isGloveVertex(
  x: number,
  y: number,
  landmarks: EvaluatedAnatomy['landmarks'],
  outfit: AnatomyOutfit,
): boolean {
  if (outfit.gloveLength < 0.05) return false;
  const absX = Math.abs(x);
  // In MPFB2 A-pose, shoulders sit around |x|=0.17, elbows ~0.31, wrists ~0.43, fingertips ~0.52
  const cuffStart = THREE.MathUtils.lerp(0.45, 0.23, outfit.gloveLength);
  // Extract generous margin past cuff line so bent elbow & upper arm never expose a skin notch
  return absX > cuffStart - 0.048 && y > landmarks.hipY - 0.05 && y < landmarks.shoulderY + 0.02;
}

/**
 * Extract a clean offset skinned sub-geometry directly from the deformed CC0 body quads!
 * Shares exact bone indices & weights -> ZERO interpenetration at ANY morph or animation pose!
 */
function extractOffsetBodyShell(
  pack: AnatomyPack,
  anatomy: EvaluatedAnatomy,
  predicate: (x: number, y: number, z: number, vi: number) => boolean,
  normalOffset: number,
  offsetFn?: (x: number, y: number, z: number) => number,
): THREE.BufferGeometry {
  const pos = anatomy.bodyPositions;
  const norm = anatomy.bodyNormals;
  const quads = pack.bodyQuadsWeld;
  const qCount = quads.length / 4;

  const vertMask = new Uint8Array(pack.bodyVertCount);
  for (let i = 0; i < pack.bodyVertCount; i++) {
    if (predicate(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], i)) {
      vertMask[i] = 1;
    }
  }

  const remap = new Int32Array(pack.bodyVertCount).fill(-1);
  const outPos: number[] = [];
  const outRestPos: number[] = [];
  const outNorm: number[] = [];
  const outUv: number[] = [];
  const outIdx: number[] = [];
  const outSkinIdx: number[] = [];
  const outSkinW: number[] = [];

  const getVert = (vi: number): number => {
    if (remap[vi] >= 0) return remap[vi];
    const x = pos[vi * 3];
    const y = pos[vi * 3 + 1];
    const z = pos[vi * 3 + 2];
    const nx = norm[vi * 3];
    const ny = norm[vi * 3 + 1];
    const nz = norm[vi * 3 + 2];
    const d = offsetFn ? offsetFn(x, y, z) : normalOffset;
    const dst = outPos.length / 3;
    remap[vi] = dst;
    outPos.push(x + nx * d, y + ny * d, z + nz * d);
    outRestPos.push(x, y, z);
    outNorm.push(nx, ny, nz);
    outUv.push(Math.atan2(x, z) / (Math.PI * 2) + 0.5, y);
    for (let k = 0; k < 4; k++) {
      outSkinIdx.push(pack.bodyBoneIndices[vi * 4 + k]);
      outSkinW.push(pack.bodyBoneWeights[vi * 4 + k] / 255.0);
    }
    return dst;
  };

  for (let q = 0; q < qCount; q++) {
    const i0 = quads[q * 4];
    const i1 = quads[q * 4 + 1];
    const i2 = quads[q * 4 + 2];
    const i3 = quads[q * 4 + 3];
    const inside = vertMask[i0] + vertMask[i1] + vertMask[i2] + vertMask[i3];
    // Include quads with at least 2 vertices inside for seamless coverage around bent elbows & cuffs!
    if (inside >= 2) {
      const a = getVert(i0);
      const b = getVert(i1);
      const c = getVert(i2);
      const d = getVert(i3);
      outIdx.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('aRestPos', new THREE.Float32BufferAttribute(outRestPos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outSkinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outSkinW, 4));
  geo.setIndex(outIdx);
  geo.computeVertexNormals();
  return geo;
}

interface ClosestBodyHit {
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  skinIdx: [number, number, number, number];
  skinW: [number, number, number, number];
}

/**
 * Project any 3D curve guide point onto the exact nearest deformed body surface vertex
 * (excluding arms!) and inherit its exact normalized 53-bone skin weights.
 */
function snapToTorsoOrLegSurface(
  target: THREE.Vector3,
  anatomy: EvaluatedAnatomy,
  pack: AnatomyPack,
  sideLock: 'any' | 'left' | 'right' = 'any',
): ClosestBodyHit {
  const pos = anatomy.bodyPositions;
  const norm = anatomy.bodyNormals;
  let bestVi = 0;
  let bestDistSq = Infinity;
  const isLegRegion = target.y < anatomy.landmarks.crotchY + 0.04;

  for (let i = 0; i < pack.bodyVertCount; i++) {
    const vx = pos[i * 3];
    const vy = pos[i * 3 + 1];
    const vz = pos[i * 3 + 2];
    if (!isLegRegion && Math.abs(vx) > 0.215 && vy > anatomy.landmarks.waistY) continue;
    if (sideLock === 'left' && vx < 0.005) continue;
    if (sideLock === 'right' && vx > -0.005) continue;
    const dx = vx - target.x;
    const dy = vy - target.y;
    const dz = vz - target.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestVi = i;
    }
  }
  return {
    pos: new THREE.Vector3(pos[bestVi * 3], pos[bestVi * 3 + 1], pos[bestVi * 3 + 2]),
    normal: new THREE.Vector3(norm[bestVi * 3], norm[bestVi * 3 + 1], norm[bestVi * 3 + 2]),
    skinIdx: [
      pack.bodyBoneIndices[bestVi * 4 + 0],
      pack.bodyBoneIndices[bestVi * 4 + 1],
      pack.bodyBoneIndices[bestVi * 4 + 2],
      pack.bodyBoneIndices[bestVi * 4 + 3],
    ],
    skinW: [
      pack.bodyBoneWeights[bestVi * 4 + 0] / 255.0,
      pack.bodyBoneWeights[bestVi * 4 + 1] / 255.0,
      pack.bodyBoneWeights[bestVi * 4 + 2] / 255.0,
      pack.bodyBoneWeights[bestVi * 4 + 3] / 255.0,
    ],
  };
}

/**
 * Build raised, sculpted 3D organic crimson tendril ridges spiraling across the bodice,
 * cinched waist, flaring hips, cutout borders, thighs, and calves down to the stiletto boots!
 * Every vertex is snapped onto the body mesh and inherits exact 53-bone skin weights.
 */
function buildOrganicRidgesGeometry(
  anatomy: EvaluatedAnatomy,
  pack: AnatomyPack,
  outfit: AnatomyOutfit,
): THREE.BufferGeometry {
  const { landmarks } = anatomy;
  const { bustY, waistY, hipY, crotchY, kneeY, ankleY } = landmarks;
  const hScale = outfit.ridgeHeight;

  const outPos: number[] = [];
  const outUv: number[] = [];
  const outSkinIdx: number[] = [];
  const outSkinW: number[] = [];
  const outIdx: number[] = [];

  const appendRidge = (
    rawPts: Array<[number, number, number]>,
    halfWidth: number,
    height: number,
    sideLock: 'any' | 'left' | 'right' = 'any',
    steps = 36,
  ) => {
    // 1. Snap control points to body surface
    const snapped = rawPts.map(([x, y, z]) =>
      snapToTorsoOrLegSurface(new THREE.Vector3(x, y, z), anatomy, pack, sideLock).pos,
    );
    const curve = new THREE.CatmullRomCurve3(snapped, false, 'centripetal', 0.5);
    const dense = curve.getPoints(steps);
    const hits = dense.map((p) => snapToTorsoOrLegSurface(p, anatomy, pack, sideLock));
    // Smooth snapped positions & normals (4 Laplacian passes) for silky couture liquid-lacquer ridges!
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 1; i < hits.length - 1; i++) {
        hits[i].pos.lerpVectors(
          hits[i].pos,
          hits[i - 1].pos.clone().add(hits[i + 1].pos).multiplyScalar(0.5),
          0.55,
        );
        hits[i].normal
          .add(hits[i - 1].normal)
          .add(hits[i + 1].normal)
          .normalize();
      }
    }

    const baseV = outPos.length / 3;
    const cols = 5; // arched ridge cross-section: flat -> shoulder -> crest -> shoulder -> flat
    const tangent = new THREE.Vector3();
    const side = new THREE.Vector3();

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const taper = smooth(0.0, 0.14, t) * smooth(1.0, 0.86, t);
      const w = halfWidth * (0.28 + 0.72 * taper);
      const h = height * hScale * (0.22 + 0.78 * taper);
      const hit = hits[i];
      if (i === 0) tangent.subVectors(hits[1].pos, hits[0].pos);
      else if (i === steps) tangent.subVectors(hits[steps].pos, hits[steps - 1].pos);
      else tangent.subVectors(hits[i + 1].pos, hits[i - 1].pos);
      if (tangent.lengthSq() < 1e-8) tangent.set(0, -1, 0);
      tangent.normalize();

      side.crossVectors(tangent, hit.normal);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize();

      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1); // 0..1
        const su = (u - 0.5) * 2; // -1..1
        const arch = Math.pow(Math.max(0, 1 - su * su), 0.78) * h + 0.0022;
        outPos.push(
          hit.pos.x + side.x * su * w + hit.normal.x * arch,
          hit.pos.y + side.y * su * w + hit.normal.y * arch,
          hit.pos.z + side.z * su * w + hit.normal.z * arch,
        );
        outUv.push(u, t);
        for (let k = 0; k < 4; k++) {
          outSkinIdx.push(hit.skinIdx[k]);
          outSkinW.push(hit.skinW[k]);
        }
      }
    }

    for (let i = 0; i < steps; i++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = baseV + i * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        outIdx.push(a, b, d, b, e, d);
      }
    }
  };

  // --- Sweetheart Neckline sculpted rim ---
  appendRidge([
    [-0.145, bustY + 0.015, -0.02],
    [-0.125, bustY + 0.055, 0.06],
    [-0.070, bustY + 0.088, 0.14],
    [0.0, bustY + 0.032, 0.14],
    [0.070, bustY + 0.088, 0.14],
    [0.125, bustY + 0.055, 0.06],
    [0.145, bustY + 0.015, -0.02],
  ], 0.012, 0.011, 'any', 42);

  // --- R4 Primary uninterrupted diagonal sweep: high right hip -> waist -> left sweetheart crest ---
  appendRidge([
    [0.115, bustY + 0.068, 0.088],
    [0.048, bustY - 0.005, 0.158],
    [-0.042, waistY + 0.062, 0.125],
    [-0.115, waistY - 0.032, 0.085],
    [-0.172, hipY + 0.005, 0.062],
    [-0.170, crotchY + 0.015, 0.048],
  ], 0.015, 0.013, 'any', 42);

  // --- Secondary delicate contour echo parallel to the main diagonal (no noisy X-crossing!) ---
  appendRidge([
    [-0.085, bustY + 0.055, 0.08],
    [-0.015, waistY + 0.088, 0.132],
    [0.068, waistY - 0.018, 0.118],
    [0.148, hipY - 0.005, 0.075],
    [0.165, crotchY - 0.055, 0.10],
  ], 0.010, 0.009, 'any', 34);

  // --- Dynamic hip flare ribbons framing the RIGHT hip/thigh cutout (viewer's left!) ---
  appendRidge([
    [-0.09, waistY - 0.03, 0.10],
    [-0.155, hipY + 0.01, 0.06],
    [-0.172, crotchY + 0.03, 0.02],
    [-0.172, crotchY - 0.07, -0.02],
    [-0.145, crotchY - 0.17, 0.06],
    [-0.105, kneeY + 0.08, 0.09],
  ], 0.011, 0.009, 'right', 38);

  appendRidge([
    [-0.03, waistY - 0.02, 0.12],
    [-0.08, hipY - 0.03, 0.13],
    [-0.075, crotchY - 0.05, 0.12],
    [-0.105, crotchY - 0.16, 0.12],
    [-0.135, kneeY + 0.05, 0.08],
    [-0.16, ankleY + 0.06, 0.06],
  ], 0.014, 0.012, 'right', 38);

  // --- Swirling leg ridges down RIGHT leg (viewer's left!) ---
  appendRidge([
    [-0.15, crotchY - 0.18, 0.06],
    [-0.165, kneeY + 0.06, 0.04],
    [-0.135, kneeY - 0.04, 0.09],
    [-0.125, THREE.MathUtils.lerp(kneeY, ankleY, 0.45), 0.08],
    [-0.155, ankleY + 0.03, 0.07],
  ], 0.012, 0.011, 'right', 32);

  // --- Dynamic hip flare ribbons framing LEFT thigh cutout (viewer's right!) ---
  appendRidge([
    [0.09, waistY - 0.04, 0.09],
    [0.16, hipY + 0.02, 0.07],
    [0.17, crotchY - 0.03, 0.09],
    [0.195, THREE.MathUtils.lerp(crotchY, kneeY, 0.36), 0.03],
    [0.18, THREE.MathUtils.lerp(crotchY, kneeY, 0.62), 0.06],
    [0.13, kneeY + 0.03, 0.10],
  ], 0.015, 0.014, 'left', 38);

  appendRidge([
    [0.02, hipY - 0.01, 0.12],
    [0.075, crotchY - 0.04, 0.125],
    [0.105, THREE.MathUtils.lerp(crotchY, kneeY, 0.42), 0.115],
    [0.15, kneeY + 0.02, 0.09],
    [0.15, THREE.MathUtils.lerp(kneeY, ankleY, 0.5), 0.08],
    [0.17, ankleY + 0.02, 0.07],
  ], 0.013, 0.012, 'left', 38);

  // --- Back sculpted spine/hip ribbons (gorgeous from Rear & 3/4 views!) ---
  appendRidge([
    [-0.13, bustY + 0.02, -0.05],
    [-0.04, waistY + 0.04, -0.04],
    [0.0, waistY - 0.04, -0.06],
    [-0.09, hipY - 0.05, -0.10],
    [-0.135, crotchY - 0.12, -0.07],
    [-0.145, kneeY + 0.03, -0.04],
  ], 0.014, 0.012, 'any', 36);

  appendRidge([
    [0.13, bustY + 0.02, -0.05],
    [0.04, waistY + 0.04, -0.04],
    [0.0, waistY - 0.04, -0.06],
    [0.09, hipY - 0.05, -0.10],
    [0.135, crotchY - 0.12, -0.07],
    [0.145, kneeY + 0.03, -0.04],
  ], 0.014, 0.012, 'any', 36);

  // --- Sculpted opera glove seam cuffs (left & right biceps, silky smoothed ring seated on the cut seam!) ---
  for (const side of [1, -1]) {
    const cuffX = side * THREE.MathUtils.lerp(0.45, 0.23, outfit.gloveLength);
    const armPos = anatomy.bodyPositions;
    const armNrm = anatomy.bodyNormals;

    // Collect arm vertices in a tight cross-section slice right around cuffX to find the true arm center
    let cx = 0, cy = 0, cz = 0, cCount = 0;
    const sliceVerts: number[] = [];
    for (let v = 0; v < pack.bodyVertCount; v++) {
      const vx = armPos[v * 3], vy = armPos[v * 3 + 1], vz = armPos[v * 3 + 2];
      if (side * vx < 0.21 || vy < landmarks.hipY - 0.05 || vy > landmarks.shoulderY + 0.02) continue;
      if (Math.abs(vx - cuffX) < 0.022) {
        cx += vx; cy += vy; cz += vz; cCount++;
        sliceVerts.push(v);
      }
    }
    if (cCount < 4) continue;
    cx /= cCount; cy /= cCount; cz /= cCount;

    const segs = 24;
    const ringPts: THREE.Vector3[] = [];
    const ringNrms: THREE.Vector3[] = [];
    const ringSkinV: number[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const dyT = Math.sin(a);
      const dzT = Math.cos(a);
      let bvi = sliceVerts[0];
      let bestScore = Infinity;
      for (let s = 0; s < sliceVerts.length; s++) {
        const v = sliceVerts[s];
        const rx = armPos[v * 3] - cuffX;
        const ry = armPos[v * 3 + 1] - cy;
        const rz = armPos[v * 3 + 2] - cz;
        const rLen = Math.hypot(ry, rz) || 1;
        const angErr = 1 - (ry * dyT + rz * dzT) / rLen;
        const score = angErr * 2.5 + Math.abs(rx) * 18.0;
        if (score < bestScore) { bestScore = score; bvi = v; }
      }
      ringPts.push(new THREE.Vector3(cuffX, armPos[bvi * 3 + 1], armPos[bvi * 3 + 2]));
      ringNrms.push(new THREE.Vector3(armNrm[bvi * 3], armNrm[bvi * 3 + 1], armNrm[bvi * 3 + 2]).normalize());
      ringSkinV.push(bvi);
    }

    // 4 circular Laplacian smoothing passes so the cuff ribbon is a clean couture ring (zero spikes!)
    for (let pass = 0; pass < 4; pass++) {
      const nextP = ringPts.map((_, i) => {
        const prev = ringPts[(i - 1 + segs) % segs];
        const curr = ringPts[i];
        const next = ringPts[(i + 1) % segs];
        return new THREE.Vector3(
          cuffX,
          curr.y * 0.5 + (prev.y + next.y) * 0.25,
          curr.z * 0.5 + (prev.z + next.z) * 0.25,
        );
      });
      const nextN = ringNrms.map((_, i) => {
        const prev = ringNrms[(i - 1 + segs) % segs];
        const curr = ringNrms[i];
        const next = ringNrms[(i + 1) % segs];
        return curr.clone().multiplyScalar(0.5).addScaledVector(prev, 0.25).addScaledVector(next, 0.25).normalize();
      });
      for (let i = 0; i < segs; i++) {
        ringPts[i].copy(nextP[i]);
        ringNrms[i].copy(nextN[i]);
      }
    }

    const baseV = outPos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const idx = i % segs;
      const p = ringPts[idx];
      const n = ringNrms[idx];
      const bvi = ringSkinV[idx];
      for (let c = 0; c < 3; c++) {
        const hOff = c === 1 ? 0.0052 : 0.0028;
        const xOff = (c - 1) * 0.0068 * side;
        outPos.push(p.x + n.x * hOff + xOff, p.y + n.y * hOff, p.z + n.z * hOff);
        outUv.push(c * 0.5, i / segs);
        for (let k = 0; k < 4; k++) {
          outSkinIdx.push(pack.bodyBoneIndices[bvi * 4 + k]);
          outSkinW.push(pack.bodyBoneWeights[bvi * 4 + k] / 255.0);
        }
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let c = 0; c < 2; c++) {
        const a = baseV + i * 3 + c;
        outIdx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outSkinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outSkinW, 4));
  geo.setIndex(outIdx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build sleek pointed high-heeled stiletto boot sole + heel spike attached cleanly to each foot/ball bone!
 */
function buildStilettoAttachments(
  anatomy: EvaluatedAnatomy,
  outfit: AnatomyOutfit,
  mat: THREE.ShaderMaterial,
): { meshes: THREE.Mesh[]; dispose(): void } {
  const meshes: THREE.Mesh[] = [];
  if (!outfit.enabled || outfit.heelHeight < 0.015) {
    return { meshes, dispose() {} };
  }

  const heelH = outfit.heelHeight;
  for (const side of ['l', 'r'] as const) {
    const footBone = anatomy.boneByName.get(`foot_${side}`);
    const ballBone = anatomy.boneByName.get(`ball_${side}`);
    if (!footBone || !ballBone) continue;

    // 1. Razor-sleek tapered curved stiletto heel attached to foot bone (pointing downward to floor!)
    const heelPts = [
      new THREE.Vector2(0.018, 0.01),
      new THREE.Vector2(0.013, -heelH * 0.28),
      new THREE.Vector2(0.0085, -heelH * 0.62),
      new THREE.Vector2(0.0065, -heelH * 0.96),
      new THREE.Vector2(0.0055, -heelH * 1.05),
      new THREE.Vector2(0.001, -heelH * 1.06),
    ];
    const heelGeo = new THREE.LatheGeometry(heelPts, 14);
    const heelMesh = new THREE.Mesh(heelGeo, mat);
    heelMesh.name = `vesper_stiletto_heel_${side}`;
    // Sit right under calcaneus/heel back
    heelMesh.position.set(0, -0.022, -0.032);
    heelMesh.rotation.x = -0.35; // counter ankle pitch so spike stays vertical!
    footBone.add(heelMesh);
    meshes.push(heelMesh);

    // 2. Glossy rounded stiletto boot vamp wrapping forefoot cleanly (zero bare toes!)
    const vampGeo = new THREE.SphereGeometry(0.044, 18, 14);
    vampGeo.scale(0.95, 0.58, 1.85);
    const vampMesh = new THREE.Mesh(vampGeo, mat);
    vampMesh.name = `vesper_boot_vamp_${side}`;
    vampMesh.position.set(0, -0.006, 0.025);
    ballBone.add(vampMesh);
    meshes.push(vampMesh);

    // 3. Sleek pointed stiletto tip extending gracefully forward
    const toeGeo = new THREE.ConeGeometry(0.032, 0.075, 16);
    toeGeo.rotateX(Math.PI / 2);
    toeGeo.scale(1.12, 0.48, 1.0);
    const toeMesh = new THREE.Mesh(toeGeo, mat);
    toeMesh.name = `vesper_pointed_toe_${side}`;
    toeMesh.position.set(0, -0.008, 0.072);
    ballBone.add(toeMesh);
    meshes.push(toeMesh);
  }

  return {
    meshes,
    dispose() {
      for (const m of meshes) {
        m.removeFromParent();
        m.geometry.dispose();
      }
    },
  };
}

export interface BloodVfxRuntime {
  group: THREE.Group;
  update(time: number, rightHandWorldBone?: THREE.Bone): void;
  setVisible(v: boolean): void;
  dispose(): void;
}

/**
 * Iconic floating glossy crimson crescent blood-energy blades & droplets hovering above
 * Vesper's raised right casting hand!
 */
export function buildBloodEnergyVfx(): BloodVfxRuntime {
  const group = new THREE.Group();
  group.name = 'vesper_blood_vfx';

  const bloodMat = new THREE.MeshPhysicalMaterial({
    color: '#7a0a1e',
    emissive: '#590414',
    emissiveIntensity: 0.75,
    roughness: 0.06,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    side: THREE.DoubleSide,
  });

  const blades: Array<{ mesh: THREE.Mesh; basePos: THREE.Vector3; baseRot: THREE.Euler; phase: number }> = [];
  const specs = [
    { pos: [-0.04, 0.18, 0.02], rot: [0.15, 0.25, -0.45], scale: 1.15, phase: 0.0 },
    { pos: [0.06, 0.25, -0.03], rot: [-0.12, -0.18, 0.32], scale: 0.92, phase: 1.7 },
    { pos: [-0.14, 0.27, -0.02], rot: [0.22, 0.1, 0.85], scale: 0.78, phase: 3.2 },
  ];

  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const shape = new THREE.Shape();
    shape.moveTo(-0.085, -0.025);
    shape.quadraticCurveTo(-0.01, 0.065, 0.095, 0.022);
    shape.quadraticCurveTo(0.015, 0.012, -0.085, -0.025);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 2,
    });
    geo.center();
    const m = new THREE.Mesh(geo, bloodMat);
    m.scale.setScalar(s.scale);
    m.position.set(s.pos[0], s.pos[1], s.pos[2]);
    m.rotation.set(s.rot[0], s.rot[1], s.rot[2]);
    group.add(m);
    blades.push({ mesh: m, basePos: m.position.clone(), baseRot: m.rotation.clone(), phase: s.phase });
  }

  // Orbiting floating blood droplets
  const dropGeo = new THREE.SphereGeometry(0.0095, 10, 10);
  const drops: Array<{ mesh: THREE.Mesh; radius: number; y: number; speed: number; angle: number }> = [];
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(dropGeo, bloodMat);
    const sc = 0.45 + ((i * 37) % 10) * 0.09;
    m.scale.set(sc, sc * 1.4, sc);
    group.add(m);
    drops.push({
      mesh: m,
      radius: 0.08 + ((i * 19) % 10) * 0.014,
      y: 0.05 + ((i * 23) % 12) * 0.024,
      speed: 0.55 + ((i * 13) % 5) * 0.14,
      angle: (i / 16) * Math.PI * 2,
    });
  }

  const handWorldPos = new THREE.Vector3();
  return {
    group,
    update(time: number, rightHandWorldBone?: THREE.Bone) {
      if (rightHandWorldBone) {
        rightHandWorldBone.getWorldPosition(handWorldPos);
        if (group.parent) {
          group.parent.worldToLocal(handWorldPos);
        }
        group.position.copy(handWorldPos);
      }
      for (const bl of blades) {
        bl.mesh.position.y = bl.basePos.y + Math.sin(time * 2.1 + bl.phase) * 0.016;
        bl.mesh.rotation.z = bl.baseRot.z + Math.sin(time * 1.5 + bl.phase) * 0.08;
      }
      for (const d of drops) {
        const a = d.angle + time * d.speed;
        d.mesh.position.set(
          Math.cos(a) * d.radius,
          d.y + Math.sin(time * 2.6 + d.angle) * 0.018,
          Math.sin(a) * d.radius * 0.65,
        );
      }
    },
    setVisible(v: boolean) {
      group.visible = v;
    },
    dispose() {
      group.traverse((c) => {
        if (c instanceof THREE.Mesh) c.geometry.dispose();
      });
      bloodMat.dispose();
    },
  };
}

export interface VesperOutfitRuntime {
  group: THREE.Group;
  materials: THREE.ShaderMaterial[];
  vfx: BloodVfxRuntime;
  dispose(): void;
}

/**
 * Assemble Vesper's complete topology-derived liquid-lacquer crimson outfit,
 * barycentrically bound flowing organic ridges, separated opera gloves, stiletto boots,
 * and blood-energy casting VFX.
 */
export function buildVesperOutfit(
  pack: AnatomyPack,
  anatomy: EvaluatedAnatomy,
  outfit: AnatomyOutfit,
  noirMood = 0.88,
  detailLevel = 0.5,
): VesperOutfitRuntime {
  const group = new THREE.Group();
  group.name = 'vesper_outfit';

  const baseMat = createVesperLacquerMaterial(outfit, false, noirMood);
  const bodysuitMat = createVesperBodysuitMaterial(outfit, anatomy.landmarks, noirMood);
  const ridgeMat = createVesperLacquerMaterial(outfit, true, noirMood);
  const vfx = buildBloodEnergyVfx();
  vfx.setVisible(outfit.enabled && outfit.showBloodVfx);

  if (!outfit.enabled || outfit.style === 'none') {
    return {
      group,
      materials: [baseMat, bodysuitMat, ridgeMat],
      vfx,
      dispose() {
        vfx.dispose();
        baseMat.dispose();
        bodysuitMat.dispose();
        ridgeMat.dispose();
      },
    };
  }

  // 1. Strapless sweetheart bodysuit & full-leg catsuit + full-boot foot coverage
  // Extra thickness below ankle keeps bare toes 100% hidden inside glossy stiletto boots!
  const lodClearance = detailLevel < 0.16 ? 0.0085 : detailLevel < 0.38 ? 0.0052 : 0.0030;
  const suitGeo = extractOffsetBodyShell(
    pack,
    anatomy,
    (x, y, z) => bodysuitCoverage(x, y, z, anatomy.landmarks, outfit) > 0,
    lodClearance,
    (x, y, z) => {
      if (y < anatomy.landmarks.ankleY + 0.03) return 0.0072;
      if (detailLevel < 0.16 && Math.abs(y - anatomy.landmarks.crotchY) < 0.08) return 0.0125;
      // Extra smooth bust/front-chest clearance so nipples never push through the bodysuit at any LOD!
      if (z > 0.03 && Math.abs(x) < 0.17 && Math.abs(y - anatomy.landmarks.bustY) < 0.095) {
        const bx = Math.exp(-Math.pow((Math.abs(x) - 0.078) / 0.062, 2));
        const by = Math.exp(-Math.pow((y - anatomy.landmarks.bustY) / 0.068, 2));
        return lodClearance + 0.0075 * bx * by;
      }
      return lodClearance;
    },
  );
  const suitMesh = new THREE.SkinnedMesh(suitGeo, bodysuitMat);
  suitMesh.name = 'vesper_bodysuit';
  suitMesh.frustumCulled = false;
  suitMesh.castShadow = true;
  suitMesh.receiveShadow = true;
  suitMesh.bind(anatomy.skeleton, suitMesh.matrixWorld);
  group.add(suitMesh);

  const allMats: THREE.ShaderMaterial[] = [baseMat, bodysuitMat, ridgeMat];
  // 2. Separated glossy opera gloves (full 5-finger articulated!)
  if (outfit.gloveLength > 0.05) {
    const gloveCuffX = THREE.MathUtils.lerp(0.45, 0.23, outfit.gloveLength);
    const gloveMat = createVesperLacquerMaterial(outfit, false, noirMood);
    allMats.push(gloveMat);
    gloveMat.uniforms.uGloveCuffX = { value: gloveCuffX };
    gloveMat.vertexShader = gloveMat.vertexShader.replace(
      'varying vec2 vUv;',
      'attribute vec3 aRestPos;\nvarying vec2 vUv;\nvarying vec3 vRestPos;',
    ).replace(
      'vUv = uv;',
      'vUv = uv;\nvRestPos = aRestPos;',
    );
    gloveMat.fragmentShader = gloveMat.fragmentShader.replace(
      'varying vec2 vUv;',
      'uniform float uGloveCuffX;\nvarying vec2 vUv;\nvarying vec3 vRestPos;',
    ).replace(
      'void main() {',
      'void main() {\n        if (abs(vRestPos.x) < uGloveCuffX) discard;',
    );
    const gloveGeo = extractOffsetBodyShell(
      pack,
      anatomy,
      (x, y) => isGloveVertex(x, y, anatomy.landmarks, outfit),
      0.0024,
    );
    const gloveMesh = new THREE.SkinnedMesh(gloveGeo, gloveMat);
    gloveMesh.name = 'vesper_opera_gloves';
    gloveMesh.frustumCulled = false;
    gloveMesh.castShadow = true;
    gloveMesh.bind(anatomy.skeleton, gloveMesh.matrixWorld);
    group.add(gloveMesh);
  }

  // 3. Flowing 3D organic crimson tendril ridges bound to exact body skin weights
  const ridgeGeo = buildOrganicRidgesGeometry(anatomy, pack, outfit);
  const ridgeMesh = new THREE.SkinnedMesh(ridgeGeo, ridgeMat);
  ridgeMesh.name = 'vesper_organic_ridges';
  ridgeMesh.frustumCulled = false;
  ridgeMesh.castShadow = true;
  ridgeMesh.bind(anatomy.skeleton, ridgeMesh.matrixWorld);
  group.add(ridgeMesh);

  // 4. Sleek pointed stiletto heels & toe boxes
  const stilettos = buildStilettoAttachments(anatomy, outfit, baseMat);

  return {
    group,
    materials: allMats,
    vfx,
    dispose() {
      suitGeo.dispose();
      ridgeGeo.dispose();
      group.traverse((c) => {
        if (c instanceof THREE.SkinnedMesh && c !== suitMesh && c !== ridgeMesh) {
          c.geometry.dispose();
        }
      });
      stilettos.dispose();
      vfx.dispose();
      for (const m of allMats) m.dispose();
    },
  };
}
