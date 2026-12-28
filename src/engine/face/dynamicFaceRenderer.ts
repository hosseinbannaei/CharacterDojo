import * as THREE from 'three';
import {
  buildAlmondLashGeometry2D,
  buildPrimitiveGeometry2D,
  buildSharedMouthLayer2D,
  buildWaveLineGeometry2D,
  evaluateAlmondLidCurves,
  expandRepeatInstances,
  type EvaluatedFaceFrame,
  type EvaluatedPartState,
  type FaceGeometry2D,
} from './dynamicFaceCore';
import type {
  AttachmentMode,
  FaceDocument,
  FaceMask,
  FacePart,
  PrimitiveKind,
  Vec2,
} from './dynamicFaceSchema';

/**
 * Three.js + custom GLSL renderer for DynamicFaceEngine.
 *
 * Implements:
 * - Local-space 32x32 raycast surface proxy baked directly from any head mesh
 *   (manual 4-tap bilinear lookup in vertex shader using NearestFilter FloatType
 *   so it works cleanly across GPUs and SwiftShader without float-linear extensions).
 * - 4x4 bicubic Bezier FFD evaluated on the GPU.
 * - 4 attachment modes: planar (0), curved (1), surface (2), floating (3).
 * - Up to 4 analytic SDF masks per part evaluated in the mask OWNER's coordinate space
 *   (ellipse, roundedRect, aperture, window) with fwidth AA.
 * - Independent directional crop, scanlines, Fresnel glass reflection sheen,
 *   blended lighting (unlit/toon/matched/glass), minimumLight readability floor,
 *   additive emission, and grazing profile fade for attached paint layers.
 */

const MAX_MASKS = 4;

const ATTACHMENT_INDEX: Record<AttachmentMode, number> = {
  planar: 0,
  curved: 1,
  surface: 2,
  floating: 3,
};

interface SurfaceProxyGPU {
  posTex: THREE.DataTexture;
  normTex: THREE.DataTexture;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  gridSize: number;
  dispose: () => void;
}

/**
 * Bake a high-resolution (96x96) head-local front-facing facial surface patch
 * directly by orthographic CPU triangle rasterization (<1.5ms per head update).
 * Stores exact barycentric surface position + smooth interpolated vertex normal
 * (never clamped at norm.z >= 0.15) so eye/lip/nose artwork hugs every sculpt contour
 * tightly at close range, in 3/4, and in profile.
 */
function buildLocalSurfaceProxy(headMesh: THREE.Mesh, gridSize = 96): SurfaceProxyGPU {
  const geo = headMesh.geometry;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  let normAttr = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (!normAttr) {
    geo.computeVertexNormals();
    normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  }
  const idxAttr = geo.getIndex();

  // Focus tightly on the front facial domain (crisp ~1.5mm texel spacing!)
  const minX = Math.max(bb.min.x * 0.92, -0.074);
  const maxX = Math.min(bb.max.x * 0.92, 0.074);
  const minY = Math.max(bb.min.y * 0.96, -0.112);
  const maxY = Math.min(bb.max.y * 0.62, 0.068);
  const spanX = Math.max(0.01, maxX - minX);
  const spanY = Math.max(0.01, maxY - minY);

  const size = Math.max(16, gridSize);
  const posData = new Float32Array(size * size * 4);
  const normData = new Float32Array(size * size * 4);
  const zBuf = new Float32Array(size * size);
  zBuf.fill(-Infinity);

  const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
  const invSpanX = (size - 1) / spanX;
  const invSpanY = (size - 1) / spanY;

  for (let t = 0; t < triCount; t++) {
    const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
    const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

    const x0 = posAttr.getX(i0), y0 = posAttr.getY(i0), z0 = posAttr.getZ(i0);
    const x1 = posAttr.getX(i1), y1 = posAttr.getY(i1), z1 = posAttr.getZ(i1);
    const x2 = posAttr.getX(i2), y2 = posAttr.getY(i2), z2 = posAttr.getZ(i2);

    // Reject back-half triangles quickly (keep anything facing even slightly forward for profile wrap)
    if (z0 < -0.01 && z1 < -0.01 && z2 < -0.01) continue;
    const e1x = x1 - x0, e1y = y1 - y0;
    const e2x = x2 - x0, e2y = y2 - y0;
    const area2 = e1x * e2y - e1y * e2x;
    // Skip back-facing or degenerate triangles in front orthographic projection
    if (area2 <= 1e-10) continue;

    const gx0 = (x0 - minX) * invSpanX;
    const gy0 = (y0 - minY) * invSpanY;
    const gx1 = (x1 - minX) * invSpanX;
    const gy1 = (y1 - minY) * invSpanY;
    const gx2 = (x2 - minX) * invSpanX;
    const gy2 = (y2 - minY) * invSpanY;

    const ixMin = Math.max(0, Math.floor(Math.min(gx0, gx1, gx2)));
    const ixMax = Math.min(size - 1, Math.ceil(Math.max(gx0, gx1, gx2)));
    const iyMin = Math.max(0, Math.floor(Math.min(gy0, gy1, gy2)));
    const iyMax = Math.min(size - 1, Math.ceil(Math.max(gy0, gy1, gy2)));
    if (ixMin > ixMax || iyMin > iyMax) continue;

    const nx0 = normAttr.getX(i0), ny0 = normAttr.getY(i0), nz0 = normAttr.getZ(i0);
    const nx1 = normAttr.getX(i1), ny1 = normAttr.getY(i1), nz1 = normAttr.getZ(i1);
    const nx2 = normAttr.getX(i2), ny2 = normAttr.getY(i2), nz2 = normAttr.getZ(i2);
    const invArea2 = 1 / area2;

    for (let iy = iyMin; iy <= iyMax; iy++) {
      const py = minY + (iy / (size - 1)) * spanY;
      for (let ix = ixMin; ix <= ixMax; ix++) {
        const px = minX + (ix / (size - 1)) * spanX;
        const w1 = ((px - x0) * e2y - (py - y0) * e2x) * invArea2;
        const w2 = (e1x * (py - y0) - e1y * (px - x0)) * invArea2;
        const w0 = 1 - w1 - w2;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;

        const z = w0 * z0 + w1 * z1 + w2 * z2;
        const pix = iy * size + ix;
        if (z <= zBuf[pix] || z <= -0.01) continue;
        zBuf[pix] = z;

        const off = pix * 4;
        posData[off] = px;
        posData[off + 1] = py;
        posData[off + 2] = z;
        posData[off + 3] = 1.0;

        const nx = w0 * nx0 + w1 * nx1 + w2 * nx2;
        const ny = w0 * ny0 + w1 * ny1 + w2 * ny2;
        const nz = w0 * nz0 + w1 * nz1 + w2 * nz2;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        normData[off] = nx / nLen;
        normData[off + 1] = ny / nLen;
        normData[off + 2] = nz / nLen;
        normData[off + 3] = 1.0;
      }
    }
  }

  // Smoothly fill tiny border misses from valid neighbors (never corrupt valid surface hits!)
  for (let pass = 0; pass < 3; pass++) {
    for (let iy = 0; iy < size; iy++) {
      for (let ix = 0; ix < size; ix++) {
        const off = (iy * size + ix) * 4;
        if (posData[off + 3] > 0.5) continue;
        let sx = 0, sy = 0, sz = 0, nx = 0, ny = 0, nz = 0, cnt = 0;
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const jx = ix + dx, jy = iy + dy;
          if (jx < 0 || jx >= size || jy < 0 || jy >= size) continue;
          const nOff = (jy * size + jx) * 4;
          if (posData[nOff + 3] > 0.5) {
            sx += posData[nOff]; sy += posData[nOff + 1]; sz += posData[nOff + 2];
            nx += normData[nOff]; ny += normData[nOff + 1]; nz += normData[nOff + 2];
            cnt++;
          }
        }
        if (cnt > 0) {
          posData[off] = sx / cnt;
          posData[off + 1] = sy / cnt;
          posData[off + 2] = sz / cnt;
          posData[off + 3] = 0.65;
          const l = Math.hypot(nx, ny, nz) || 1;
          normData[off] = nx / l;
          normData[off + 1] = ny / l;
          normData[off + 2] = nz / l;
          normData[off + 3] = 0.65;
        }
      }
    }
  }

  const makeTex = (data: Float32Array<ArrayBuffer>) => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.FloatType);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  };

  const posTex = makeTex(posData);
  const normTex = makeTex(normData);

  return {
    posTex,
    normTex,
    minX,
    maxX,
    minY,
    maxY,
    gridSize: size,
    dispose: () => {
      posTex.dispose();
      normTex.dispose();
    },
  };
}

const VERT_SHADER = /* glsl */ `
attribute vec2 aLocalUV;
attribute vec2 aCageUV;

uniform vec2 uBoundsMin;
uniform vec2 uBoundsMax;
uniform vec2 uCage[16];

uniform vec2 uPartPos;
uniform vec2 uPartPivot;
uniform float uPartRot;
uniform vec2 uPartScale;
uniform vec2 uPartShear;
uniform float uMirrorX;
uniform float uMirrorY;
uniform float uNormalOffset;
uniform float uWrap;

uniform vec2 uRepeatOffset;
uniform float uRepeatRot;
uniform float uRepeatScale;
uniform float uRepeatMirrorX;

uniform int uAttachment;
uniform vec2 uFaceScale;
uniform vec2 uSurfaceRadius;
uniform vec3 uAnchorOffset;

uniform sampler2D uSurfacePosTex;
uniform sampler2D uSurfaceNormTex;
uniform vec4 uSurfaceBounds; // minX, maxX, minY, maxY
uniform float uSurfaceGrid;

varying vec2 vLocalUV;
varying vec2 vFacePos;
varying vec3 vHeadNormal;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

vec4 bernstein3(float t) {
  float s = 1.0 - t;
  return vec4(s * s * s, 3.0 * t * s * s, 3.0 * t * t * s, t * t * t);
}

vec2 evalFFDOffset(vec2 uv) {
  vec4 bu = bernstein3(clamp(uv.x, 0.0, 1.0));
  vec4 bv = bernstein3(clamp(uv.y, 0.0, 1.0));
  vec2 delta = vec2(0.0);
  for (int j = 0; j < 4; j++) {
    float bvj = bv[j];
    for (int i = 0; i < 4; i++) {
      delta += uCage[j * 4 + i] * (bu[i] * bvj);
    }
  }
  return delta;
}

vec2 rot2(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

vec4 sampleSurfaceTex(sampler2D tex, vec2 uv) {
  float g = uSurfaceGrid - 1.0;
  vec2 f = clamp(uv, 0.0, 1.0) * g;
  vec2 i0 = floor(f);
  vec2 i1 = min(i0 + 1.0, vec2(g));
  vec2 frac = f - i0;
  vec2 u00 = (i0 + 0.5) / uSurfaceGrid;
  vec2 u10 = (vec2(i1.x, i0.y) + 0.5) / uSurfaceGrid;
  vec2 u01 = (vec2(i0.x, i1.y) + 0.5) / uSurfaceGrid;
  vec2 u11 = (i1 + 0.5) / uSurfaceGrid;
  vec4 c00 = texture2D(tex, u00);
  vec4 c10 = texture2D(tex, u10);
  vec4 c01 = texture2D(tex, u01);
  vec4 c11 = texture2D(tex, u11);
  return mix(mix(c00, c10, frac.x), mix(c01, c11, frac.x), frac.y);
}

void main() {
  vec2 boundsSize = max(uBoundsMax - uBoundsMin, vec2(0.0001));
  vec2 ffdDelta = evalFFDOffset(aCageUV) * boundsSize;
  vec2 p = position.xy + ffdDelta;

  // Pivot-centered Scale -> Shear -> Rotate -> Mirror
  p -= uPartPivot;
  p *= uPartScale;
  p = vec2(p.x + uPartShear.x * p.y, p.y + uPartShear.y * p.x);
  p = rot2(p, uPartRot);
  p += uPartPivot;
  p.x *= uMirrorX;
  p.y *= uMirrorY;

  // Per-part face position + repeat instance transform
  vec2 faceP = p + uPartPos;
  faceP = rot2(faceP * uRepeatScale, uRepeatRot) + uRepeatOffset;
  faceP.x *= uRepeatMirrorX;

  vLocalUV = aLocalUV;
  vFacePos = faceP;

  // Convert face-domain units -> head-local meters
  vec2 m = faceP * uFaceScale;
  vec3 headP;
  vec3 headN = vec3(0.0, 0.0, 1.0);

  if (uAttachment == 0) {
    // Planar (flat screens, masks)
    headP = vec3(uAnchorOffset.x + m.x, uAnchorOffset.y + m.y, uAnchorOffset.z + uNormalOffset);
    headN = vec3(0.0, 0.0, 1.0);
  } else if (uAttachment == 1 || uAttachment == 3) {
    // Curved analytic elliptical cylinder (floating uses gentle wrap + large offset)
    float wrapEff = uAttachment == 3 ? uWrap * 0.45 : uWrap;
    float rx = max(uSurfaceRadius.x, 0.01);
    float rz = max(uSurfaceRadius.y, 0.01);
    float a = (m.x / rx) * wrapEff;
    vec3 surf = vec3(
      uAnchorOffset.x + mix(m.x, rx * sin(a) / max(wrapEff, 0.001), step(0.001, wrapEff)),
      uAnchorOffset.y + m.y,
      uAnchorOffset.z + rz * (cos(a) - 1.0)
    );
    headN = normalize(vec3(sin(a) / rx, 0.0, cos(a) / rz));
    headP = surf + headN * uNormalOffset;
  } else {
    // Surface-bound via baked 32x32 local head proxy (smooth bilinear + cylinder fallback)
    float hx = uAnchorOffset.x + m.x;
    float hy = uAnchorOffset.y + m.y;
    vec2 suv = vec2(
      (hx - uSurfaceBounds.x) / max(uSurfaceBounds.y - uSurfaceBounds.x, 0.0001),
      (hy - uSurfaceBounds.z) / max(uSurfaceBounds.w - uSurfaceBounds.z, 0.0001)
    );
    vec4 sPos = sampleSurfaceTex(uSurfacePosTex, suv);
    vec4 sNorm = sampleSurfaceTex(uSurfaceNormTex, suv);

    float rx = max(uSurfaceRadius.x, 0.01);
    float rz = max(uSurfaceRadius.y, 0.01);
    float a = m.x / rx;
    vec3 cylPos = vec3(uAnchorOffset.x + rx * sin(a), hy, uAnchorOffset.z + rz * (cos(a) - 1.0));
    vec3 cylNorm = normalize(vec3(sin(a) / rx, 0.0, cos(a) / rz));

    float valid = smoothstep(0.15, 0.55, sPos.w) * uWrap;
    vec3 baseP = mix(cylPos, sPos.xyz, valid);
    vec3 baseN = normalize(mix(cylNorm, normalize(sNorm.xyz + vec3(0.0, 0.0, 0.0001)), valid));
    headN = baseN;
    headP = baseP + baseN * uNormalOffset;
  }

  vec4 wp = modelMatrix * vec4(headP, 1.0);
  vWorldPos = wp.xyz;
  vHeadNormal = headN;
  vWorldNormal = normalize(mat3(modelMatrix) * headN);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG_SHADER = /* glsl */ `
uniform vec3 uTint;
uniform vec3 uSecondaryTint;
uniform float uUseGradient;
uniform float uOpacity;
uniform float uPortraitDetail;
uniform float uEyeRole; // 0=none, 1=eye_sclera, 2=iris/eye_iris
uniform float uEyeOpenness;
uniform vec4 uCrop; // left, right, top, bottom
uniform float uCropSoft;
uniform float uCornerRadius; // > 0 clips quad to crisp roundedRect SDF in localUV

uniform vec4 uLightWeights; // unlit, toon, matched, glass
uniform vec3 uEmission;
uniform float uEmissionStrength;
uniform float uShadowInfluence;
uniform float uMinimumLight;
uniform float uRimStrength;
uniform float uRimPower;
uniform float uRoughness;
uniform float uScanlines;
uniform float uGlassReflect;
uniform float uTime;

uniform int uAttachment;
uniform float uProfileFadeStart;
uniform float uProfileFadeEnd;
uniform vec3 uKeyLightDir;
uniform vec3 uKeyLightColor;
uniform vec3 uRimLightColor;
uniform float uEclipseMode;
uniform float uMonochrome;
uniform float uEclipsePartRole; // 0=normal/hide, 1=white eye opening, 2=subtle mouth accent

// Up to 4 analytic SDF masks evaluated in OWNER face coordinates
uniform int uMaskCount;
uniform int uMaskTypes[4];     // 0=none, 1=ellipse, 2=roundedRect, 3=aperture
uniform int uMaskOps[4];       // 0=intersect, 1=subtract, 2=union
uniform vec4 uMaskCenterRad[4];// cx, cy, rx, ry
uniform vec4 uMaskParams[4];   // softness, cornerOrOpenness, lidSlope, lidCurvature
uniform vec4 uMaskOwnerXform[4]; // px, py, rotRad, mirrorX
uniform vec4 uMaskOwnerScale[4]; // sx, sy, isAlmond, upperPeak
uniform vec4 uMaskEyeShape[4];   // upperArch, lowerArch, innerDrop, outerLift

varying vec2 vLocalUV;
varying vec2 vFacePos;
varying vec3 vHeadNormal;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

vec2 maskRot2(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

float sdEllipse(vec2 p, vec2 r) {
  vec2 rr = max(r, vec2(0.0005));
  return (length(p / rr) - 1.0) * min(rr.x, rr.y);
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float evalMask(int i, vec2 p) {
  int t = uMaskTypes[i];
  vec2 c = uMaskCenterRad[i].xy;
  vec2 r = max(uMaskCenterRad[i].zw, vec2(0.0005));
  vec2 q = p - c;
  if (t == 1) {
    return sdEllipse(q, r);
  } else if (t == 2) {
    return sdRoundBox(q, r, min(uMaskParams[i].y, min(r.x, r.y)));
  } else if (t == 3) {
    // Closed eye: clip 100% cleanly with zero white/pupil/glint leak!
    float openH = clamp(uMaskParams[i].y, 0.0, 1.0);
    if (openH <= 0.025) return 1.0;

    // Transform face-space point into the controller eye's EXACT canonical local space
    vec2 ox = uMaskOwnerXform[i].xy;
    float oRot = uMaskOwnerXform[i].z;
    float oMir = uMaskOwnerXform[i].w;
    vec2 oScale = max(uMaskOwnerScale[i].xy, vec2(0.001));
    float isAlmond = uMaskOwnerScale[i].z;
    float upperPeak = uMaskOwnerScale[i].w;

    vec2 ql = p - ox;
    ql.x *= oMir;
    ql = maskRot2(ql, -oRot);
    ql /= oScale;

    if (isAlmond > 0.5) {
      float rx = r.x;
      float ry = r.y;
      if (abs(ql.x) > rx) return abs(ql.x) - rx;
      float ca = clamp(ql.x / rx, -1.0, 1.0);
      float u = (ca + 1.0) * 0.5;
      vec4 sh = uMaskEyeShape[i];
      float upperArch = sh.x;
      float lowerArch = sh.y;
      float innerDrop = sh.z;
      float outerLift = sh.w;
      float env = pow(max(0.0, 1.0 - ca * ca), 0.72);
      float cornerBlend = innerDrop * (1.0 - u) + outerLift * u;
      float peakShift = exp(-pow((u - upperPeak) / 0.32, 2.0)) * 0.32;
      float openTop = cornerBlend * ry + upperArch * (0.85 + peakShift) * env * ry;
      float openBot = cornerBlend * ry - lowerArch * env * ry;
      float closedY = cornerBlend * ry - lowerArch * 0.42 * env * ry;
      float topY = mix(closedY, openTop, openH);
      float botY = mix(closedY, openBot, openH);
      return max(ql.y - topY, botY - ql.y);
    }

    // Fallback analytic elliptical aperture (e.g. floating glass circles)
    float slope = uMaskParams[i].z;
    float curve = uMaskParams[i].w;
    float nx = ql.x / r.x;
    float halfH = r.y * openH;
    float arch = (1.0 - nx * nx) * curve * r.y * 0.35 * openH;
    float topY = halfH + slope * ql.x * 0.35 * openH + arch;
    float botY = -halfH - arch * 0.45;
    float dLids = max(ql.y - topY, botY - ql.y);
    float dFrame = sdEllipse(ql, r * vec2(1.04, 1.04));
    return max(dFrame, dLids);
  }
  return -1.0;
}

void main() {
  // 0. Optional rounded-rectangle SDF clip (gives sleek rounded visor shells & digital eyes!)
  float rrAlpha = 1.0;
  if (uCornerRadius > 0.001) {
    vec2 boxP = (vLocalUV - 0.5) * 2.0;
    float dBox = sdRoundBox(boxP, vec2(1.0, 1.0), clamp(uCornerRadius, 0.01, 0.98));
    float aaBox = max(fwidth(dBox) * 1.15, 0.012);
    rrAlpha = 1.0 - smoothstep(-aaBox, aaBox, dBox);
  }

  // 1. Directional local UV crop
  float soft = max(uCropSoft, 0.002);
  float cAlpha = 1.0;
  cAlpha *= smoothstep(uCrop.x - soft, uCrop.x + soft, vLocalUV.x);
  cAlpha *= smoothstep(uCrop.y - soft, uCrop.y + soft, 1.0 - vLocalUV.x);
  cAlpha *= smoothstep(uCrop.z - soft, uCrop.z + soft, 1.0 - vLocalUV.y);
  cAlpha *= smoothstep(uCrop.w - soft, uCrop.w + soft, vLocalUV.y);

  // 2. Analytic SDF owner-space masks
  float mAlpha = 1.0;
  if (uMaskCount > 0) {
    float comb = -1.0;
    float firstSoft = 0.012;
    bool initialized = false;
    for (int i = 0; i < 4; i++) {
      if (i >= uMaskCount) break;
      float d = evalMask(i, vFacePos);
      int op = uMaskOps[i];
      if (!initialized) {
        comb = op == 1 ? -d : d;
        firstSoft = max(uMaskParams[i].x, 0.001);
        initialized = true;
      } else {
        if (op == 0) comb = max(comb, d);       // intersect
        else if (op == 1) comb = max(comb, -d); // subtract
        else comb = min(comb, d);               // union
      }
    }
    float aa = max(fwidth(comb) * 1.1, firstSoft * 0.45);
    mAlpha = 1.0 - smoothstep(-aa, aa, comb);
  }

  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = max(dot(N, V), 0.0);

  // 3. Soft profile fade for surface-bound paint layers (keep floating glass solid!)
  float profileVis = 1.0;
  if (uAttachment == 2 || uAttachment == 1) {
    profileVis = smoothstep(uProfileFadeEnd, uProfileFadeStart, ndv);
  }

  float pigment = 1.0;
  if (uPortraitDetail == 1.0 || uPortraitDetail == 2.0) {
    float towardSeam = uPortraitDetail == 1.0 ? 1.0 - vLocalUV.y : vLocalUV.y;
    float corner = smoothstep(0.0, 0.16, min(vLocalUV.x, 1.0 - vLocalUV.x));
    pigment = mix(0.04, 1.0, smoothstep(0.0, 0.46, towardSeam)) * mix(0.38, 1.0, corner);
  }
  float finalAlpha = uOpacity * rrAlpha * cAlpha * mAlpha * profileVis * pigment;
  if (finalAlpha < 0.008) discard;

  // 4. Base color: convert authored sRGB tint -> linear so tonemapping/colorspace_fragment stays true!
  vec3 tLin = pow(max(uTint, vec3(0.0)), vec3(2.2));
  vec3 sLin = pow(max(uSecondaryTint, vec3(0.0)), vec3(2.2));
  vec3 eLin = pow(max(uEmission, vec3(0.0)), vec3(2.2));
  vec3 baseColor = mix(tLin, sLin, uUseGradient * (1.0 - vLocalUV.y));
  // Automatically disable cast shadow & limbal ring when emissionStrength > 0.25 (crisp Noir glowing eyes)
  float nonEmissive = 1.0 - smoothstep(0.12, 0.25, uEmissionStrength);
  if (uPortraitDetail == 3.0) {
    vec2 iris = (vLocalUV - 0.5) * 2.0;
    float r = length(iris);
    float theta = atan(iris.y, iris.x + 0.00001);
    float fibers = 0.5 + 0.5 * sin(theta * 28.0 + r * 8.0 + 1.3 * sin(theta * 11.0));
    float detail = 1.0 - smoothstep(0.20, 0.75, fwidth(theta * 28.0));
    // Soft deep upper-lid shadow + rich lower caustic crescent + strong dark limbal border (R10/R11/R12)
    float upperShade = mix(1.0, 0.36, smoothstep(0.05, 0.78, iris.y));
    float lowerGlow = smoothstep(-0.08, -0.58, iris.y) * (1.0 - smoothstep(0.45, 0.88, r));
    float limbal = smoothstep(0.68, 0.96, r);
    vec3 portraitIris = mix(baseColor, baseColor * (0.80 + 0.24 * fibers * detail) + sLin * lowerGlow * 0.42, 0.92);
    portraitIris = mix(portraitIris * upperShade, baseColor * 0.14, limbal * 0.88);
    baseColor = mix(baseColor, portraitIris, nonEmissive);
  } else if (uPortraitDetail == 4.0) {
    // Sclera soft upper-lid occlusion so eyes sit recessed below the lashes instead of flat white stickers
    float topShadow = smoothstep(0.42, 0.92, vLocalUV.y);
    float edgeAO = smoothstep(0.28, 0.52, abs(vLocalUV.x - 0.5));
    float scleraShade = mix(1.0, 0.54, topShadow * 0.78) * mix(1.0, 0.76, edgeAO * 0.55);
    baseColor *= mix(1.0, scleraShade, nonEmissive);
  } else if (uEyeRole > 0.5 && uEyeRole < 1.5) {
    // Subtle upper-lid cast shadow across the top ~25-28% of eye_sclera (tracks blink/expression openness)
    float lidBias = (1.0 - clamp(uEyeOpenness, 0.0, 1.0)) * 0.14;
    float topShadow = smoothstep(0.64 - lidBias, 0.96 - lidBias * 0.5, vLocalUV.y);
    float edgeAO = smoothstep(0.32, 0.52, abs(vLocalUV.x - 0.5));
    float scleraShade = mix(1.0, 0.68, topShadow * 0.85) * mix(1.0, 0.86, edgeAO * 0.45);
    baseColor *= mix(1.0, scleraShade, nonEmissive);
  } else if (uEyeRole >= 1.5) {
    // Subtle upper-lid cast shadow + limbal-ring darkening around non-emissive iris outer rim
    vec2 irisCoord = (vLocalUV - 0.5) * 2.0;
    float irisR = length(irisCoord);
    float lidBias = (1.0 - clamp(uEyeOpenness, 0.0, 1.0)) * 0.12;
    float topShadow = smoothstep(0.62 - lidBias, 0.98 - lidBias * 0.4, vLocalUV.y);
    float limbalRing = smoothstep(0.66, 0.97, irisR);
    float lowerBounce = smoothstep(-0.10, -0.62, irisCoord.y) * (1.0 - smoothstep(0.48, 0.90, irisR));
    vec3 irisDepth = baseColor * mix(1.0, 0.60, topShadow * 0.88) + sLin * lowerBounce * 0.18 * uUseGradient;
    irisDepth = mix(irisDepth, baseColor * 0.24, limbalRing * 0.62);
    baseColor = mix(baseColor, irisDepth, nonEmissive);
  }

  // Optional cyber scanlines
  if (uScanlines > 0.005) {
    float s = 0.5 + 0.5 * sin(vFacePos.y * 190.0 - uTime * 3.2);
    float band = mix(1.0, 0.62 + 0.38 * smoothstep(0.2, 0.8, s), uScanlines);
    baseColor *= band;
  }

  // 5. Blended lighting policy
  vec3 L = normalize(uKeyLightDir);
  float ndl = max(dot(N, L), 0.0);
  float shadowTerm = mix(1.0, max(ndl, 0.0), uShadowInfluence);
  float readable = max(shadowTerm, uMinimumLight);

  vec3 unlitCol = baseColor;
  float toonBand = smoothstep(0.28, 0.42, ndl);
  vec3 toonCol = baseColor * mix(vec3(0.56, 0.52, 0.64), vec3(1.05, 1.02, 1.0), toonBand) * readable;
  vec3 matchedCol = baseColor * (0.42 + 0.72 * ndl) * uKeyLightColor * readable;

  // Stylized glass reflection: Fresnel rim + diagonal studio highlight streak
  float fresnel = pow(1.0 - ndv, 2.6);
  float diag = vLocalUV.x * 0.78 + vLocalUV.y * 0.62;
  float streakA = exp(-pow((diag - 0.64) / 0.065, 2.0)) * 0.65;
  float streakB = exp(-pow((diag - 0.80) / 0.025, 2.0)) * 0.42;
  float glint = (streakA + streakB) * (0.45 + 0.55 * uGlassReflect);
  vec3 glassCol = baseColor * (0.38 + 0.42 * ndl) + vec3(0.86, 0.94, 1.0) * (fresnel * 0.55 + glint * 0.55) * max(0.35, uGlassReflect);

  vec3 lit =
    uLightWeights.x * unlitCol +
    uLightWeights.y * toonCol +
    uLightWeights.z * matchedCol +
    uLightWeights.w * glassCol;

  // Extra glass glint for hybrid eyes/visors even when glass weight < 1
  if (uGlassReflect > 0.01 && uLightWeights.w < 0.95) {
    lit += vec3(0.88, 0.95, 1.0) * (fresnel * 0.25 + glint * 0.35) * uGlassReflect * (1.0 - uLightWeights.w);
  }

  // Rim highlight
  if (uRimStrength > 0.005) {
    float rim = pow(1.0 - ndv, uRimPower);
    lit += uRimLightColor * rim * uRimStrength;
  }

  // Independent additive emission (linear space, unaffected by shadow dimming!)
  lit += eLin * uEmissionStrength;

  // Glass opacity boost along Fresnel edges so translucent visors read sharply
  float outAlpha = clamp(finalAlpha + uLightWeights.w * fresnel * 0.35 * uOpacity, 0.0, 1.0);

  // R1 Center Eclipse mode: dark silhouette face with crisp luminous white almond eye openings
  // (driven by exact lid apertures so blinks, winks & head turns stay live — zero bloom needed!)
  if (uEclipseMode > 0.5) {
    if (uEclipsePartRole > 0.5 && uEclipsePartRole < 1.5) {
      lit = vec3(0.95, 0.95, 0.97);
    } else if (uEclipsePartRole >= 1.5) {
      lit = vec3(0.42, 0.42, 0.46);
      outAlpha = clamp(finalAlpha * 0.72, 0.0, 1.0);
    } else {
      discard;
    }
  } else if (uMonochrome > 0.01) {
    float luma = dot(lit, vec3(0.299, 0.587, 0.114));
    lit = mix(lit, vec3(luma), uMonochrome);
  }

  gl_FragColor = vec4(lit, outAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

interface RenderedPartInstance {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  geometry: THREE.BufferGeometry;
  partId: string;
  part: FacePart;
  currentPrimitive: PrimitiveKind;
  repeatIndex: number;
  offset: Vec2;
  rotationRad: number;
  scale: number;
  mirrorX: boolean;
  lastWaveSig: string;
  lastDynamicSig: string;
}

export interface DynamicFaceView {
  group: THREE.Group;
  sync: (frame: EvaluatedFaceFrame, doc: FaceDocument, keyLightDir?: THREE.Vector3) => void;
  setDocument: (doc: FaceDocument) => void;
  refreshSurfaceProxy?: (headMesh: THREE.Mesh) => void;
  setLookOverrides?: (opts: { eclipseFace?: boolean; monochrome?: number; softPortrait?: boolean }) => void;
  setDiagnosticOverlay?: (enabled: boolean) => void;
  dispose: () => void;
  stats: () => { meshes: number; tris: number };
}

function createBufferGeo(geo2d: FaceGeometry2D): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const vc = geo2d.positions.length / 2;
  const pos3 = new Float32Array(vc * 3);
  for (let i = 0; i < vc; i++) {
    pos3[i * 3] = geo2d.positions[i * 2];
    pos3[i * 3 + 1] = geo2d.positions[i * 2 + 1];
    pos3[i * 3 + 2] = 0;
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos3, 3));
  g.setAttribute('aLocalUV', new THREE.BufferAttribute(geo2d.localUV, 2));
  g.setAttribute('aCageUV', new THREE.BufferAttribute(geo2d.cageUV, 2));
  g.setIndex(new THREE.BufferAttribute(geo2d.indices, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2.5);
  return g;
}

function makeMaskUniforms(): {
  uMaskCount: THREE.IUniform<number>;
  uMaskTypes: THREE.IUniform<number[]>;
  uMaskOps: THREE.IUniform<number[]>;
  uMaskCenterRad: THREE.IUniform<THREE.Vector4[]>;
  uMaskParams: THREE.IUniform<THREE.Vector4[]>;
  uMaskOwnerXform: THREE.IUniform<THREE.Vector4[]>;
  uMaskOwnerScale: THREE.IUniform<THREE.Vector4[]>;
  uMaskEyeShape: THREE.IUniform<THREE.Vector4[]>;
} {
  return {
    uMaskCount: { value: 0 },
    uMaskTypes: { value: [0, 0, 0, 0] },
    uMaskOps: { value: [0, 0, 0, 0] },
    uMaskCenterRad: { value: Array.from({ length: MAX_MASKS }, () => new THREE.Vector4()) },
    uMaskParams: { value: Array.from({ length: MAX_MASKS }, () => new THREE.Vector4()) },
    uMaskOwnerXform: { value: Array.from({ length: MAX_MASKS }, () => new THREE.Vector4(0, 0, 0, 1)) },
    uMaskOwnerScale: { value: Array.from({ length: MAX_MASKS }, () => new THREE.Vector4(1, 1, 0, 0.5)) },
    uMaskEyeShape: { value: Array.from({ length: MAX_MASKS }, () => new THREE.Vector4(0.85, 0.55, -0.18, 0.22)) },
  };
}

function opToInt(op: 'intersect' | 'subtract' | 'union'): number {
  return op === 'subtract' ? 1 : op === 'union' ? 2 : 0;
}

function resolveMaskUniforms(
  part: FacePart,
  doc: FaceDocument,
  frame: EvaluatedFaceFrame,
  mat: THREE.ShaderMaterial,
  repeatMirrorX: number,
) {
  const refs = part.masks.slice(0, MAX_MASKS);
  let count = 0;
  const types = mat.uniforms.uMaskTypes.value as number[];
  const ops = mat.uniforms.uMaskOps.value as number[];
  const cr = mat.uniforms.uMaskCenterRad.value as THREE.Vector4[];
  const pr = mat.uniforms.uMaskParams.value as THREE.Vector4[];
  const ox = mat.uniforms.uMaskOwnerXform.value as THREE.Vector4[];
  const os = mat.uniforms.uMaskOwnerScale.value as THREE.Vector4[];
  const es = mat.uniforms.uMaskEyeShape.value as THREE.Vector4[];

  for (const ref of refs) {
    const mask: FaceMask | undefined = doc.masks[ref.maskId];
    if (!mask) continue;

    if (mask.type === 'ellipse') {
      const owner = mask.ownerPartId ? frame.parts.get(mask.ownerPartId) : undefined;
      const cx = owner ? owner.transform.position[0] + mask.center[0] : mask.center[0];
      const cy = owner ? owner.transform.position[1] + mask.center[1] : mask.center[1];
      const sx = owner ? owner.finalScale[0] : 1;
      const sy = owner ? owner.finalScale[1] : 1;
      types[count] = 1;
      ops[count] = opToInt(ref.operation);
      cr[count].set(cx * repeatMirrorX, cy, mask.radius[0] * sx, mask.radius[1] * sy);
      pr[count].set(mask.softness, 0, 0, 0);
      count++;
    } else if (mask.type === 'roundedRect') {
      const owner = mask.ownerPartId ? frame.parts.get(mask.ownerPartId) : undefined;
      const cx = owner ? owner.transform.position[0] + mask.center[0] : mask.center[0];
      const cy = owner ? owner.transform.position[1] + mask.center[1] : mask.center[1];
      const sx = owner ? owner.finalScale[0] : 1;
      const sy = owner ? owner.finalScale[1] : 1;
      types[count] = 2;
      ops[count] = opToInt(ref.operation);
      cr[count].set(cx * repeatMirrorX, cy, mask.halfSize[0] * sx, mask.halfSize[1] * sy);
      pr[count].set(mask.softness, mask.cornerRadius, 0, 0);
      count++;
    } else if (mask.type === 'aperture') {
      const ctrlPart = doc.parts.find((p) => p.id === mask.controllerPartId);
      const ctrl = frame.parts.get(mask.controllerPartId);
      const openH = ctrl ? ctrl.aperture.openness : 1;
      const slope = ctrl ? ctrl.aperture.lidSlope : 0;
      const curve = ctrl ? ctrl.aperture.lidCurvature : 0.2;
      const cx = (ctrl ? ctrl.transform.position[0] : 0) + mask.center[0];
      const cy = (ctrl ? ctrl.transform.position[1] : 0) + mask.center[1];
      const ctrlMirrorX = (ctrl?.transform.mirrorX ? -1 : 1) * (mask.mirrorX ? -1 : 1) * repeatMirrorX;
      const ctrlRotRad = ctrl ? (ctrl.transform.rotation * Math.PI) / 180 : 0;
      const ctrlSx = ctrl ? ctrl.finalScale[0] : 1;
      const ctrlSy = ctrl ? ctrl.finalScale[1] : 1;
      const isAlmond = ctrlPart && ctrl?.primitive === 'almond' ? 1 : 0;
      const rx = isAlmond && ctrlPart ? ctrlPart.primitiveParams.rx : mask.radius[0];
      const ry = isAlmond && ctrlPart ? ctrlPart.primitiveParams.ry : mask.radius[1];
      types[count] = 3;
      ops[count] = opToInt(ref.operation);
      cr[count].set(cx * (mask.mirrorX ? -1 : 1), cy, rx, ry);
      pr[count].set(mask.softness, openH, slope, curve);
      ox[count].set(cx * (mask.mirrorX ? -1 : 1), cy, ctrlRotRad, ctrlMirrorX);
      os[count].set(ctrlSx, ctrlSy, isAlmond, ctrlPart?.primitiveParams.upperPeak ?? 0.5);
      if (ctrlPart) {
        const pp = ctrlPart.primitiveParams;
        es[count].set(pp.upperArch, pp.lowerArch, pp.innerDrop, pp.outerLift);
      } else {
        es[count].set(0.85, 0.55, -0.18, 0.22);
      }
      count++;
    } else if (mask.type === 'window') {
      const ownerPart = doc.parts.find((p) => p.id === mask.ownerPartId);
      const ownerState = frame.parts.get(mask.ownerPartId);
      if (ownerPart && ownerState) {
        const hw = Math.max(0.01, ownerPart.primitiveParams.rx * ownerState.finalScale[0] + mask.padding);
        const hh = Math.max(0.01, ownerPart.primitiveParams.ry * ownerState.finalScale[1] + mask.padding);
        types[count] = 2;
        ops[count] = opToInt(ref.operation);
        cr[count].set(ownerState.transform.position[0], ownerState.transform.position[1], hw, hh);
        pr[count].set(mask.softness, mask.cornerRadius, 0, 0);
        count++;
      }
    }
  }
  mat.uniforms.uMaskCount.value = count;
}

/**
 * Mount a DynamicFaceView directly onto a Three.js head mesh in head-local space.
 */
export function attachDynamicFace(headMesh: THREE.Mesh, initialDoc: FaceDocument): DynamicFaceView {
  const group = new THREE.Group();
  group.name = 'dynamic_face_engine';
  headMesh.add(group);

  let proxy = buildLocalSurfaceProxy(headMesh, 96);
  let instances: RenderedPartInstance[] = [];
  let activeDoc: FaceDocument = initialDoc;
  const tempKeyDir = new THREE.Vector3(0.45, 0.55, 0.7).normalize();

  const clearInstances = () => {
    for (const inst of instances) {
      inst.mesh.removeFromParent();
      inst.geometry.dispose();
      inst.material.dispose();
    }
    instances = [];
  };

  const buildFromDoc = (doc: FaceDocument) => {
    clearInstances();
    activeDoc = doc;

    for (const part of doc.parts) {
      const prim = part.poses.neutral.primitiveId ?? part.primitive;
      const baseGeo = buildPrimitiveGeometry2D(
        prim,
        part.primitiveParams,
        part.poses.neutral.waveform,
        part.poses.neutral.mouth,
      );
      const repeats = expandRepeatInstances(part.repeat);

      repeats.forEach((rep, rIdx) => {
        const geo = createBufferGeo(baseGeo);
        const mat = new THREE.ShaderMaterial({
          vertexShader: VERT_SHADER,
          fragmentShader: FRAG_SHADER,
          transparent: true,
          depthTest: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
          side: THREE.DoubleSide,
          uniforms: {
            uBoundsMin: { value: new THREE.Vector2(baseGeo.bounds.minX, baseGeo.bounds.minY) },
            uBoundsMax: { value: new THREE.Vector2(baseGeo.bounds.maxX, baseGeo.bounds.maxY) },
            uCage: { value: Array.from({ length: 16 }, () => new THREE.Vector2(0, 0)) },
            uPartPos: { value: new THREE.Vector2(0, 0) },
            uPartPivot: { value: new THREE.Vector2(0, 0) },
            uPartRot: { value: 0 },
            uPartScale: { value: new THREE.Vector2(1, 1) },
            uPartShear: { value: new THREE.Vector2(0, 0) },
            uMirrorX: { value: 1 },
            uMirrorY: { value: 1 },
            uNormalOffset: { value: 0.0014 },
            uWrap: { value: 1 },
            uRepeatOffset: { value: new THREE.Vector2(rep.offset[0], rep.offset[1]) },
            uRepeatRot: { value: (rep.rotationDeg * Math.PI) / 180 },
            uRepeatScale: { value: rep.scale },
            uRepeatMirrorX: { value: rep.mirrorX ? -1 : 1 },
            uAttachment: { value: ATTACHMENT_INDEX[part.attachment] },
            uFaceScale: { value: new THREE.Vector2(doc.faceScale[0], doc.faceScale[1]) },
            uSurfaceRadius: { value: new THREE.Vector2(doc.surfaceRadius[0], doc.surfaceRadius[1]) },
            uAnchorOffset: { value: new THREE.Vector3(...doc.anchorOffset) },
            uSurfacePosTex: { value: proxy.posTex },
            uSurfaceNormTex: { value: proxy.normTex },
            uSurfaceBounds: { value: new THREE.Vector4(proxy.minX, proxy.maxX, proxy.minY, proxy.maxY) },
            uSurfaceGrid: { value: proxy.gridSize },
            uTint: { value: new THREE.Vector3(1, 1, 1) },
            uSecondaryTint: { value: new THREE.Vector3(1, 1, 1) },
            uUseGradient: { value: part.primitiveParams.gradient ? 1 : 0 },
            uOpacity: { value: 1 },
            uPortraitDetail: { value: 0 },
            uEyeRole: {
              value:
                part.role === 'eye_sclera'
                  ? 1.0
                  : part.role === 'iris' || part.role === 'eye_iris'
                    ? 2.0
                    : 0.0,
            },
            uEyeOpenness: { value: 1.0 },
            uCrop: { value: new THREE.Vector4(0, 0, 0, 0) },
            uCropSoft: { value: 0.02 },
            uCornerRadius: {
              value: prim === 'roundedRect'
                ? Math.min(0.95, part.primitiveParams.cornerRadius / Math.max(0.02, Math.min(part.primitiveParams.rx, part.primitiveParams.ry)))
                : 0,
            },
            uLightWeights: { value: new THREE.Vector4(0.55, 0.25, 0.2, 0) },
            uEmission: { value: new THREE.Vector3(0, 0, 0) },
            uEmissionStrength: { value: 0 },
            uShadowInfluence: { value: 0.25 },
            uMinimumLight: { value: 0.72 },
            uRimStrength: { value: 0 },
            uRimPower: { value: 3.0 },
            uRoughness: { value: 0.35 },
            uScanlines: { value: 0 },
            uGlassReflect: { value: 0 },
            uTime: { value: 0 },
            uProfileFadeStart: { value: doc.style.profileFadeStart },
            uProfileFadeEnd: { value: doc.style.profileFadeEnd },
            uKeyLightDir: { value: tempKeyDir.clone() },
            uKeyLightColor: { value: new THREE.Vector3(1.0, 0.96, 0.94) },
            uRimLightColor: { value: new THREE.Vector3(0.45, 0.9, 1.0) },
            uEclipseMode: { value: 0.0 },
            uMonochrome: { value: 0.0 },
            uEclipsePartRole: {
              value:
                part.role === 'eye_sclera'
                  ? 1.0
                  : part.role === 'mouth_line'
                    ? 2.0
                    : 0.0,
            },
            ...makeMaskUniforms(),
          },
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = `dfe_${part.id}_${rIdx}`;
        mesh.frustumCulled = false; // animated shader deformation can extend beyond rest bounds
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.renderOrder = 20 + part.poses.neutral.layer;
        group.add(mesh);

        instances.push({
          mesh,
          material: mat,
          geometry: geo,
          partId: part.id,
          part,
          currentPrimitive: prim,
          repeatIndex: rIdx,
          offset: rep.offset,
          rotationRad: (rep.rotationDeg * Math.PI) / 180,
          scale: rep.scale,
          mirrorX: rep.mirrorX,
          lastWaveSig: '',
          lastDynamicSig: '',
        });
      });
    }
  };

  let diagGroup: THREE.Group | null = null;
  let diagEnabled = false;
  let lastFrameRef: EvaluatedFaceFrame | null = null;
  let lookEclipse = 0.0;
  let softPortrait = false;
  let lookMono = 0.0;

  const rebuildDiag = (frame: EvaluatedFaceFrame, doc: FaceDocument) => {
    if (diagGroup) {
      diagGroup.traverse((o) => {
        if (o instanceof THREE.Line || o instanceof THREE.Points) {
          o.geometry.dispose();
          if (o.material instanceof THREE.Material) o.material.dispose();
        }
      });
      diagGroup.removeFromParent();
      diagGroup = null;
    }
    if (!diagEnabled) return;
    diagGroup = new THREE.Group();
    diagGroup.name = 'dynamic_face_diag_overlay';
    diagGroup.renderOrder = 200;

    const toHeadLocal = (fx: number, fy: number, zOff = 0.004) =>
      new THREE.Vector3(
        doc.anchorOffset[0] + fx * doc.faceScale[0],
        doc.anchorOffset[1] + fy * doc.faceScale[1],
        doc.anchorOffset[2] + 0.012 + zOff,
      );

    const addLine = (pts: THREE.Vector3[], color: number) => {
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const m = new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 });
      const l = new THREE.Line(g, m);
      l.renderOrder = 201;
      diagGroup!.add(l);
    };

    // Midline X = 0 (cyan)
    addLine([toHeadLocal(0, -1.0), toHeadLocal(0, 0.8)], 0x00ffff);

    for (const part of doc.parts) {
      const st = frame.parts.get(part.id);
      if (!st || !st.visible) continue;
      if (part.role === 'eye_sclera' && part.primitive === 'almond') {
        const mx = st.transform.mirrorX ? -1 : 1;
        const rot = (st.transform.rotation * Math.PI) / 180;
        const cosR = Math.cos(rot);
        const sinR = Math.sin(rot);
        const toFace = (lx: number, ly: number): [number, number] => {
          const sx = lx * st.finalScale[0];
          const sy = ly * st.finalScale[1];
          const rx = sx * cosR - sy * sinR;
          const ry = sx * sinR + sy * cosR;
          return [st.transform.position[0] + rx * mx, st.transform.position[1] + ry];
        };
        const upperPts: THREE.Vector3[] = [];
        const lowerPts: THREE.Vector3[] = [];
        for (let i = 0; i <= 20; i++) {
          const s = evaluateAlmondLidCurves(i / 20, part.primitiveParams, st.aperture.openness);
          const [ux, uy] = toFace(s.x, s.upperY);
          const [lx, ly] = toFace(s.x, s.lowerY);
          upperPts.push(toHeadLocal(ux, uy));
          lowerPts.push(toHeadLocal(lx, ly));
        }
        addLine(upperPts, 0x00ff66);
        addLine(lowerPts, 0xffaa00);
        // Corner ticks
        const inner = evaluateAlmondLidCurves(0, part.primitiveParams, st.aperture.openness);
        const outer = evaluateAlmondLidCurves(1, part.primitiveParams, st.aperture.openness);
        const [ix, iy] = toFace(inner.x, inner.upperY);
        const [ox, oy] = toFace(outer.x, outer.upperY);
        addLine([toHeadLocal(ix, iy - 0.04), toHeadLocal(ix, iy + 0.04)], 0xff00ff);
        addLine([toHeadLocal(ox, oy - 0.04), toHeadLocal(ox, oy + 0.04)], 0xff00ff);
      } else if (part.role === 'iris' || part.role === 'brow') {
        const [px, py] = st.transform.position;
        const col = part.role === 'iris' ? 0xff4444 : 0x66aaff;
        addLine([toHeadLocal(px - 0.03, py), toHeadLocal(px + 0.03, py)], col);
        addLine([toHeadLocal(px, py - 0.03), toHeadLocal(px, py + 0.03)], col);
      }
    }
    group.add(diagGroup);
  };

  buildFromDoc(initialDoc);

  const syncPartGeometry = (
    inst: RenderedPartInstance,
    state: EvaluatedPartState,
    frame: EvaluatedFaceFrame,
    doc: FaceDocument,
  ) => {
    const needSwap = state.primitive !== inst.currentPrimitive;
    const pp = inst.part.primitiveParams;

    // 1. Synchronized lid-tracking lash/liner geometry
    if (pp.lidControllerPartId && pp.lidEdge && state.primitive === 'browArc') {
      const ctrlPart = doc.parts.find((p) => p.id === pp.lidControllerPartId);
      const ctrlState = frame.parts.get(pp.lidControllerPartId);
      if (ctrlPart && ctrlState) {
        const sig = `lid|${pp.lidEdge}|${ctrlState.aperture.openness.toFixed(3)}`;
        if (needSwap || sig !== inst.lastDynamicSig) {
          const lashParams = {
            ...ctrlPart.primitiveParams,
            thickness: pp.thickness,
            segments: pp.segments,
          };
          const g2d = buildAlmondLashGeometry2D(lashParams, pp.lidEdge, ctrlState.aperture.openness);
          const newGeo = createBufferGeo(g2d);
          inst.mesh.geometry = newGeo;
          inst.geometry.dispose();
          inst.geometry = newGeo;
          inst.material.uniforms.uBoundsMin.value.set(g2d.bounds.minX, g2d.bounds.minY);
          inst.material.uniforms.uBoundsMax.value.set(g2d.bounds.maxX, g2d.bounds.maxY);
          inst.currentPrimitive = 'browArc';
          inst.lastDynamicSig = sig;
        }
        return;
      }
    }

    // 2. Shared-seam synchronized mouth layers
    if (pp.mouthLayer && state.primitive === 'lipShape') {
      const ctrlId = pp.mouthControllerPartId;
      const ctrlState = ctrlId ? frame.parts.get(ctrlId) : state;
      const ctrlPart = ctrlId ? doc.parts.find((p) => p.id === ctrlId) : inst.part;
      const m = ctrlState?.mouth ?? state.mouth;
      if (m && ctrlPart) {
        const sig = `mouth|${pp.mouthLayer}|${m.openness.toFixed(3)}|${m.cornerLiftL.toFixed(3)}|${m.cornerLiftR.toFixed(3)}|${m.width.toFixed(3)}|${m.fullness.toFixed(3)}|${m.cupidBow.toFixed(3)}|${m.curveArch.toFixed(3)}`;
        if (needSwap || sig !== inst.lastDynamicSig) {
          const g2d = buildSharedMouthLayer2D(
            ctrlPart.primitiveParams.rx,
            ctrlPart.primitiveParams.ry,
            m,
            pp.mouthLayer,
            ctrlPart.primitiveParams.segments,
          );
          const newGeo = createBufferGeo(g2d);
          inst.mesh.geometry = newGeo;
          inst.geometry.dispose();
          inst.geometry = newGeo;
          inst.material.uniforms.uBoundsMin.value.set(g2d.bounds.minX, g2d.bounds.minY);
          inst.material.uniforms.uBoundsMax.value.set(g2d.bounds.maxX, g2d.bounds.maxY);
          inst.currentPrimitive = 'lipShape';
          inst.lastDynamicSig = sig;
        }
        return;
      }
    }

    if (state.primitive === 'waveLine') {
      const wf = state.waveform;
      const sig = `${wf.amplitude.toFixed(3)}|${wf.frequency.toFixed(2)}|${wf.phase.toFixed(2)}|${wf.thickness.toFixed(3)}|${wf.glitch.toFixed(2)}|${wf.arch.toFixed(2)}`;
      if (needSwap || sig !== inst.lastWaveSig) {
        const g2d = buildWaveLineGeometry2D(inst.part.primitiveParams.rx, wf);
        const newGeo = createBufferGeo(g2d);
        inst.mesh.geometry = newGeo;
        inst.geometry.dispose();
        inst.geometry = newGeo;
        inst.material.uniforms.uBoundsMin.value.set(g2d.bounds.minX, g2d.bounds.minY);
        inst.material.uniforms.uBoundsMax.value.set(g2d.bounds.maxX, g2d.bounds.maxY);
        inst.currentPrimitive = 'waveLine';
        inst.lastWaveSig = sig;
      }
      return;
    }
    if (needSwap) {
      const g2d = buildPrimitiveGeometry2D(
        state.primitive,
        inst.part.primitiveParams,
        state.waveform,
        state.mouth,
      );
      const newGeo = createBufferGeo(g2d);
      inst.mesh.geometry = newGeo;
      inst.geometry.dispose();
      inst.geometry = newGeo;
      inst.material.uniforms.uBoundsMin.value.set(g2d.bounds.minX, g2d.bounds.minY);
      inst.material.uniforms.uBoundsMax.value.set(g2d.bounds.maxX, g2d.bounds.maxY);
      inst.currentPrimitive = state.primitive;
      inst.lastWaveSig = '';
      inst.lastDynamicSig = '';
    }
  };

  const sync = (frame: EvaluatedFaceFrame, doc: FaceDocument, keyLightDir?: THREE.Vector3) => {
    if (doc !== activeDoc) activeDoc = doc;
    lastFrameRef = frame;
    if (keyLightDir) tempKeyDir.copy(keyLightDir).normalize();

    for (const inst of instances) {
      const st = frame.parts.get(inst.partId);
      if (!st || !st.visible || st.opacity <= 0.004) {
        inst.mesh.visible = false;
        continue;
      }

      const pp = inst.part.primitiveParams;
      // Hide mouth interior when closed; fade seam cleanly when mouth opens so it never floats inside!
      const mc = pp.mouthControllerPartId ? frame.parts.get(pp.mouthControllerPartId)?.mouth : undefined;
      if (pp.mouthLayer === 'interior' && pp.mouthControllerPartId) {
        if (!mc || mc.openness <= 0.025) {
          inst.mesh.visible = false;
          continue;
        }
      }
      let mouthLayerAlpha = 1.0;
      if (pp.mouthLayer === 'seam' && mc && mc.openness > 0.04) {
        mouthLayerAlpha = Math.max(0, 1 - (mc.openness - 0.04) / 0.16);
        if (mouthLayerAlpha <= 0.01) {
          inst.mesh.visible = false;
          continue;
        }
      } else if (pp.mouthLayer === 'highlight' && mc && mc.openness > 0.45) {
        mouthLayerAlpha = Math.max(0.35, 1 - (mc.openness - 0.45) * 0.9);
      }

      // Sync transform directly from controller for linked mouth layers & lid-tracking lashes!
      const mouthCtrl = pp.mouthControllerPartId ? frame.parts.get(pp.mouthControllerPartId) : undefined;
      const lidCtrl = pp.lidControllerPartId ? frame.parts.get(pp.lidControllerPartId) : undefined;
      const xfState = mouthCtrl ?? lidCtrl ?? st;

      inst.mesh.visible = true;
      inst.mesh.renderOrder = 20 + st.layer;
      syncPartGeometry(inst, st, frame, doc);

      const u = inst.material.uniforms;
      u.uFaceScale.value.set(doc.faceScale[0], doc.faceScale[1]);
      u.uSurfaceRadius.value.set(doc.surfaceRadius[0], doc.surfaceRadius[1]);
      u.uAnchorOffset.value.set(...doc.anchorOffset);

      u.uPartPos.value.set(xfState.transform.position[0], xfState.transform.position[1]);
      u.uPartPivot.value.set(xfState.transform.pivot[0], xfState.transform.pivot[1]);
      u.uPartRot.value = (xfState.transform.rotation * Math.PI) / 180;
      // Lid-tracking lashes & aperture-masked eyes animate via openness contour (never squash!)
      const isControlledLid = Boolean(lidCtrl) || (inst.part.role === 'eye_sclera' && inst.part.masks.length > 0);
      const blinkSquash =
        !isControlledLid && inst.part.masks.length === 0 && inst.part.bindings.blink > 0
          ? Math.max(0.08, 1 - st.appliedBlink * 0.92)
          : 1.0;
      u.uPartScale.value.set(xfState.finalScale[0], xfState.finalScale[1] * blinkSquash);
      u.uPartShear.value.set(xfState.transform.shear[0], xfState.transform.shear[1]);
      u.uMirrorX.value = xfState.transform.mirrorX ? -1 : 1;
      u.uMirrorY.value = xfState.transform.mirrorY ? -1 : 1;
      // Keep ALL attached surface layers tightly skin-hugging with strictly correct layer order
      // (eyelash/lower_lid ALWAYS stay cleanly on top of iris/pupil/glint in 3/4 and profile;
      // mouth/lip roles sit at 0.00142..0.00182 so 3D Cupid's-bow vertices never poke through!).
      const SURFACE_LAYER_OFFSET_M: Record<string, number> = {
        nose: 0.00096,
        eye_sclera: 0.00082,
        iris: 0.00098,
        pupil: 0.00106,
        highlight: 0.00112,
        brow: 0.00114,
        lower_lid: 0.00120,
        eyelash: 0.00126,
        mouth_interior: 0.00142,
        mouth_lower: 0.00156,
        mouth: 0.00162,
        mouth_line: 0.00174,
        mouth_highlight: 0.00182,
      };
      const targetOffset =
        inst.part.attachment === 'surface' && SURFACE_LAYER_OFFSET_M[inst.part.role] !== undefined
          ? SURFACE_LAYER_OFFSET_M[inst.part.role]
          : st.transform.normalOffset;
      u.uNormalOffset.value = targetOffset;
      u.uWrap.value = xfState.transform.wrap;
      u.uAttachment.value = ATTACHMENT_INDEX[inst.part.attachment];

      const cage = u.uCage.value as THREE.Vector2[];
      for (let i = 0; i < 16; i++) {
        cage[i].set(st.cageOffsets[i][0], st.cageOffsets[i][1]);
      }

      u.uTint.value.set(st.tint[0], st.tint[1], st.tint[2]);
      u.uSecondaryTint.value.set(st.secondaryTint[0], st.secondaryTint[1], st.secondaryTint[2]);
      u.uOpacity.value = st.opacity * mouthLayerAlpha;
      const isEyeSclera = inst.part.role === 'eye_sclera';
      const isEyeIris = inst.part.role === 'iris' || inst.part.role === 'eye_iris';
      u.uEyeRole.value = isEyeSclera ? 1.0 : isEyeIris ? 2.0 : 0.0;
      if (isEyeSclera) {
        u.uEyeOpenness.value = st.aperture.openness;
      } else if (isEyeIris) {
        let openVal = st.aperture.openness;
        const firstMaskRef = inst.part.masks[0];
        if (firstMaskRef) {
          const maskDef = doc.masks[firstMaskRef.maskId];
          if (maskDef && maskDef.type === 'aperture') {
            openVal = frame.parts.get(maskDef.controllerPartId)?.aperture.openness ?? openVal;
          }
        }
        u.uEyeOpenness.value = openVal;
      } else {
        u.uEyeOpenness.value = 1.0;
      }
      u.uPortraitDetail.value = 0;
      if (doc.id === 'porcelain_doll' || (softPortrait && (doc.id === 'vesper_comic' || doc.id === 'human_neutral'))) {
        if (pp.mouthLayer === 'upperLip') u.uPortraitDetail.value = 1;
        if (pp.mouthLayer === 'lowerLip') u.uPortraitDetail.value = 2;
        if (inst.part.id.startsWith('vesper_iris_') || inst.part.id.startsWith('pd_iris_')) u.uPortraitDetail.value = 3;
        if (inst.part.id.startsWith('vesper_sclera_') || inst.part.id.startsWith('pd_sclera_')) u.uPortraitDetail.value = 4;
      }
      u.uCrop.value.set(st.crop.left, st.crop.right, st.crop.top, st.crop.bottom);
      u.uCropSoft.value = st.crop.softness;
      u.uCornerRadius.value = st.primitive === 'roundedRect'
        ? Math.min(0.95, inst.part.primitiveParams.cornerRadius / Math.max(0.02, Math.min(inst.part.primitiveParams.rx, inst.part.primitiveParams.ry)))
        : 0;

      u.uLightWeights.value.set(
        st.lighting.weights[0],
        st.lighting.weights[1],
        st.lighting.weights[2],
        st.lighting.weights[3],
      );
      u.uEmission.value.set(st.lighting.emission[0], st.lighting.emission[1], st.lighting.emission[2]);
      u.uEmissionStrength.value = st.lighting.emissionStrength;
      u.uShadowInfluence.value = st.lighting.shadowInfluence;
      u.uMinimumLight.value = st.lighting.minimumLight;
      u.uRimStrength.value = st.lighting.rimStrength;
      u.uRimPower.value = st.lighting.rimPower;
      u.uRoughness.value = st.lighting.roughness;
      u.uScanlines.value = st.lighting.scanlines;
      u.uGlassReflect.value = st.lighting.glassReflect;
      u.uTime.value = frame.time;
      // Ensure attached surface art fades cleanly at grazing profile angles even on older saved docs
      u.uProfileFadeStart.value = inst.part.attachment === 'surface'
        ? Math.max(0.34, doc.style.profileFadeStart)
        : doc.style.profileFadeStart;
      u.uProfileFadeEnd.value = inst.part.attachment === 'surface'
        ? Math.max(0.08, doc.style.profileFadeEnd)
        : doc.style.profileFadeEnd;
      u.uKeyLightDir.value.copy(tempKeyDir);
      u.uEclipseMode.value = lookEclipse;
      u.uMonochrome.value = lookMono;

      resolveMaskUniforms(inst.part, doc, frame, inst.material, inst.mirrorX ? -1 : 1);
    }

    if (diagEnabled) rebuildDiag(frame, doc);
  };

  return {
    group,
    sync,
    setDocument: (doc: FaceDocument) => buildFromDoc(doc),
    refreshSurfaceProxy: (targetHead: THREE.Mesh) => {
      const nextProxy = buildLocalSurfaceProxy(targetHead, 96);
      const oldProxy = proxy;
      proxy = nextProxy;
      for (const inst of instances) {
        const u = inst.material.uniforms;
        if (u.uSurfacePosTex) u.uSurfacePosTex.value = proxy.posTex;
        if (u.uSurfaceNormTex) u.uSurfaceNormTex.value = proxy.normTex;
        if (u.uSurfaceBounds) u.uSurfaceBounds.value.set(proxy.minX, proxy.maxX, proxy.minY, proxy.maxY);
        if (u.uSurfaceGrid) u.uSurfaceGrid.value = proxy.gridSize;
      }
      oldProxy.dispose();
    },
    setLookOverrides: (opts: { eclipseFace?: boolean; monochrome?: number; softPortrait?: boolean }) => {
      lookEclipse = opts.eclipseFace ? 1.0 : 0.0;
      softPortrait = opts.softPortrait === true;
      lookMono = Math.max(0, Math.min(1, opts.monochrome ?? 0));
      for (const inst of instances) {
        if (inst.material.uniforms.uEclipseMode) inst.material.uniforms.uEclipseMode.value = lookEclipse;
        if (inst.material.uniforms.uMonochrome) inst.material.uniforms.uMonochrome.value = lookMono;
      }
    },
    setDiagnosticOverlay: (enabled: boolean) => {
      diagEnabled = enabled;
      if (lastFrameRef) rebuildDiag(lastFrameRef, activeDoc);
    },
    dispose: () => {
      if (diagGroup) {
        diagGroup.traverse((o) => {
          if (o instanceof THREE.Line || o instanceof THREE.Points) {
            o.geometry.dispose();
            if (o.material instanceof THREE.Material) o.material.dispose();
          }
        });
        diagGroup.removeFromParent();
        diagGroup = null;
      }
      clearInstances();
      proxy.dispose();
      group.removeFromParent();
    },
    stats: () => {
      let tris = 0;
      for (const inst of instances) {
        if (inst.mesh.visible) {
          tris += (inst.geometry.index?.count ?? 0) / 3;
        }
      }
      return { meshes: instances.filter((i) => i.mesh.visible).length, tris: Math.round(tris) };
    },
  };
}
