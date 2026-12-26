import * as THREE from 'three';
import type { MaterialStyleConfig } from '../schema/characterSchema';
import {
  DEFAULT_MATERIAL_ENHANCEMENTS,
  RECOMMENDED_MATERIAL_ENHANCEMENTS,
  SURFACE_CLASS_ID,
  normalizeEnhancements,
  setShaderEnhancements,
  setShaderSurfaceClass,
  syncCustomShaderFromBundle,
  type StylizedMaterialEnhancements,
  type SurfaceClass,
} from './materialSurface';

export {
  DEFAULT_MATERIAL_ENHANCEMENTS,
  RECOMMENDED_MATERIAL_ENHANCEMENTS,
  setShaderEnhancements,
  setShaderSurfaceClass,
  syncCustomShaderFromBundle,
  type StylizedMaterialEnhancements,
  type SurfaceClass,
};

export const MATERIAL_PRESETS: Record<MaterialStyleConfig['preset'], Partial<MaterialStyleConfig>> = {
  noir_ps1: {
    primaryColor: '#262b36',
    secondaryColor: '#434c5e',
    accentColor: '#38bdf8',
    rimColor: '#93c5fd',
    rimIntensity: 0.85,
    outlineColor: '#050507',
    outlineWidth: 0.015,
    toonBands: 3,
    flatShading: true,
    ps1Snap: 0.18,
  },
  painterly_anime: {
    primaryColor: '#ebd4c5',
    secondaryColor: '#f0e7db',
    accentColor: '#c94c5a',
    rimColor: '#fde8d7',
    rimIntensity: 0.14,
    outlineColor: '#2a1d1f',
    outlineWidth: 0.0,
    toonBands: 3,
    flatShading: false,
    ps1Snap: 0.0,
  },
  dota_grim: {
    primaryColor: '#342b29',
    secondaryColor: '#6b5344',
    accentColor: '#f59e0b',
    rimColor: '#fcd34d',
    rimIntensity: 0.7,
    outlineColor: '#090707',
    outlineWidth: 0.012,
    toonBands: 3,
    flatShading: false,
    ps1Snap: 0.0,
  },
  arcane_rim: {
    primaryColor: '#1e1b2e',
    secondaryColor: '#3b3355',
    accentColor: '#c084fc',
    rimColor: '#e879f9',
    rimIntensity: 1.35,
    outlineColor: '#07040d',
    outlineWidth: 0.014,
    toonBands: 3,
    flatShading: true,
    ps1Snap: 0.08,
  },
  cel_sharp: {
    primaryColor: '#3f4756',
    secondaryColor: '#94a3b8',
    accentColor: '#fb7185',
    rimColor: '#ffffff',
    rimIntensity: 0.55,
    outlineColor: '#000000',
    outlineWidth: 0.018,
    toonBands: 2,
    flatShading: true,
    ps1Snap: 0.0,
  },
  bronze_knight: {
    primaryColor: '#292524',
    secondaryColor: '#926c44',
    accentColor: '#34d399',
    rimColor: '#fdba74',
    rimIntensity: 0.9,
    outlineColor: '#0c0a09',
    outlineWidth: 0.014,
    toonBands: 4,
    flatShading: false,
    ps1Snap: 0.05,
  },
};

export type ViewportLightingMode = 'dusk_arena' | 'sunlit_field' | 'dungeon_torch' | 'arcane_mist' | 'neutral_clay' | 'silhouette';

export interface LightingPresetConfig {
  label: string;
  skyTop: string;
  skyHorizon: string;
  groundColor: string;
  keyDir: [number, number, number];
  keyColor: string;
  keyIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimBoost: number;
}

export const VIEWPORT_LIGHTING_PRESETS: Record<ViewportLightingMode, LightingPresetConfig> = {
  dusk_arena: {
    label: 'Dusk Arena',
    skyTop: '#1e293b',
    skyHorizon: '#475569',
    groundColor: '#27272a',
    keyDir: [0.55, 0.78, 0.65],
    keyColor: '#ffe4c4',
    keyIntensity: 1.25,
    hemiSky: '#93c5fd',
    hemiGround: '#3f3f46',
    hemiIntensity: 0.55,
    rimBoost: 1.15,
  },
  sunlit_field: {
    label: 'Daylight',
    skyTop: '#38bdf8',
    skyHorizon: '#bae6fd',
    groundColor: '#3f4a3c',
    keyDir: [0.45, 0.9, 0.45],
    keyColor: '#fffbeb',
    keyIntensity: 1.45,
    hemiSky: '#e0f2fe',
    hemiGround: '#57534e',
    hemiIntensity: 0.72,
    rimBoost: 0.85,
  },
  dungeon_torch: {
    label: 'Torchlight',
    skyTop: '#1c1917',
    skyHorizon: '#44332a',
    groundColor: '#1c1917',
    keyDir: [-0.75, 0.55, 0.5],
    keyColor: '#fdba74',
    keyIntensity: 1.35,
    hemiSky: '#64748b',
    hemiGround: '#431407',
    hemiIntensity: 0.45,
    rimBoost: 1.25,
  },
  arcane_mist: {
    label: 'Moonlit',
    skyTop: '#1e1b4b',
    skyHorizon: '#4c1d95',
    groundColor: '#1e293b',
    keyDir: [-0.4, 0.85, 0.55],
    keyColor: '#c7d2fe',
    keyIntensity: 1.25,
    hemiSky: '#a5b4fc',
    hemiGround: '#312e81',
    hemiIntensity: 0.58,
    rimBoost: 1.4,
  },
  neutral_clay: {
    label: 'Clay',
    skyTop: '#4c4f57',
    skyHorizon: '#565961',
    groundColor: '#45484f',
    keyDir: [0.5, 0.82, 0.65],
    keyColor: '#f4f4f6',
    keyIntensity: 1.05,
    hemiSky: '#d4d6dc',
    hemiGround: '#3d3f45',
    hemiIntensity: 0.65,
    rimBoost: 0.08,
  },
  silhouette: {
    label: 'Silhouette',
    skyTop: '#e4e4e7',
    skyHorizon: '#f4f4f5',
    groundColor: '#d4d4d8',
    keyDir: [0.55, 0.85, 0.45],
    keyColor: '#ffffff',
    keyIntensity: 1.0,
    hemiSky: '#ffffff',
    hemiGround: '#ffffff',
    hemiIntensity: 0.5,
    rimBoost: 0.0,
  },
};

/**
 * Generates an equirectangular-style gradient sky & horizon backdrop texture
 * so characters are evaluated against realistic game lighting & horizon contrast.
 */
export function createBackdropTexture(mode: ViewportLightingMode): THREE.CanvasTexture {
  const p = VIEWPORT_LIGHTING_PRESETS[mode];
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, p.skyTop);
  grad.addColorStop(0.52, p.skyHorizon);
  grad.addColorStop(0.58, p.groundColor);
  grad.addColorStop(1.0, p.groundColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface StylizedMaterialBundle {
  primary: THREE.ShaderMaterial;
  secondary: THREE.ShaderMaterial;
  accent: THREE.ShaderMaterial;
  outline: THREE.ShaderMaterial;
  outlineSkin: THREE.ShaderMaterial;
  silhouette: THREE.MeshBasicMaterial;
  update: (cfg: MaterialStyleConfig, lightingMode?: ViewportLightingMode) => void;
  setEnhancements: (enhancements?: StylizedMaterialEnhancements) => void;
  dispose: () => void;
}

const VERT_SHADER = /* glsl */ `
  #include <skinning_pars_vertex>
  uniform float uPs1Snap;
  #ifdef WRENCH_HAIR_STUDY
    attribute vec3 hairTint;
    attribute vec3 hairTangent;
    varying vec3 vHairTint;
    varying vec2 vHairUV;
    varying vec3 vHairTangentWorld;
  #endif
  #ifdef WRENCH_BODY_MOTIF
    varying vec2 vBodyUV;
  #endif
  #ifdef WRENCH_TENTACLE_WAVE
    uniform float uWaveTime;
  #endif
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec3 vObjectPos;

  void main() {
    vObjectPos = position;
    #ifdef WRENCH_HAIR_STUDY
      vHairTint = hairTint;
      vHairUV = uv;
      vHairTangentWorld = normalize(mat3(modelMatrix) * hairTangent);
    #endif
    #ifdef WRENCH_BODY_MOTIF
      vBodyUV = uv;
    #endif
    #include <skinbase_vertex>
    vec3 transformed = vec3(position);
    vec3 objectNormal = vec3(normal);
    #ifdef WRENCH_TENTACLE_WAVE
      float wavePhase = uv.y * 5.0 - uWaveTime * 3.2;
      float waveAmp = uv.y * uv.y * 0.032;
      transformed.x += sin(wavePhase) * waveAmp;
      transformed.z += cos(wavePhase * 0.85) * waveAmp * 0.65;
    #endif
    #include <skinnormal_vertex>
    #include <skinning_vertex>

    vec4 mvPos = modelViewMatrix * vec4(transformed, 1.0);
    vec4 clipPos = projectionMatrix * mvPos;

    if (uPs1Snap > 0.001) {
      float grid = mix(240.0, 58.0, clamp(uPs1Snap, 0.0, 1.0));
      clipPos.xyz = clipPos.xyz / clipPos.w;
      clipPos.xy = floor(clipPos.xy * grid) / grid;
      clipPos.xyz *= clipPos.w;
    }

    vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * objectNormal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);

    gl_Position = clipPos;
  }
`;

const OUTLINE_VERT_SHADER = /* glsl */ `
  #include <skinning_pars_vertex>
  attribute vec3 _outlineNormal;
  uniform float uOutlineWidth;
  uniform float uPs1Snap;
  uniform float uSelectiveOutlines;
  uniform float uOutlineRoleScale;

  void main() {
    #include <skinbase_vertex>
    vec3 transformed = vec3(position);
    // Welded, all-angle outline normals prevent cracked inverted hulls on
    // flat-shaded low-poly parts. Fall back to geometric normals when absent.
    vec3 objectNormal = vec3(normal);
    if (dot(_outlineNormal, _outlineNormal) > 0.0001) {
      objectNormal = _outlineNormal;
    }
    #include <skinnormal_vertex>
    float distFactor = 1.0;
    if (uSelectiveOutlines > 0.001) {
      vec4 baseMv = modelViewMatrix * vec4(transformed, 1.0);
      float viewDist = max(0.35, -baseMv.z);
      float stabilized = clamp(viewDist * 0.36, 0.52, 1.15);
      distFactor = mix(1.0, stabilized, clamp(uSelectiveOutlines, 0.0, 1.0));
    }
    float roleScale = mix(1.0, uOutlineRoleScale, clamp(uSelectiveOutlines, 0.0, 1.0));
    transformed += normalize(objectNormal) * (uOutlineWidth * roleScale * distFactor);
    #include <skinning_vertex>

    vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
    if (uPs1Snap > 0.001) {
      float grid = mix(240.0, 58.0, clamp(uPs1Snap, 0.0, 1.0));
      clipPos.xyz = clipPos.xyz / clipPos.w;
      clipPos.xy = floor(clipPos.xy * grid) / grid;
      clipPos.xyz *= clipPos.w;
    }
    gl_Position = clipPos;
  }
`;

const OUTLINE_FRAG_SHADER = /* glsl */ `
  uniform vec3 uOutlineColor;
  uniform vec3 uOutlineTintColor;
  uniform float uOutlineTintMix;
  uniform float uOpacity;
  void main() {
    vec3 finalOutline = mix(uOutlineColor, uOutlineTintColor, clamp(uOutlineTintMix, 0.0, 1.0));
    gl_FragColor = vec4(finalOutline, uOpacity);
  }
`;

const FRAG_SHADER = /* glsl */ `
  #ifdef WRENCH_HAIR_STUDY
    varying vec3 vHairTint;
    varying vec2 vHairUV;
    varying vec3 vHairTangentWorld;
  #endif
  #ifdef WRENCH_BODY_MOTIF
    varying vec2 vBodyUV;
    uniform float uMotifMode;
    uniform vec3 uMotifColorA;
    uniform vec3 uMotifColorB;
    uniform float uMotifScale;
  #endif
  uniform vec3 uBaseColor;
  uniform vec3 uRimColor;
  uniform float uRimIntensity;
  #ifdef WRENCH_HAIR_STUDY
    uniform float uRimStrength;
    uniform float uHairRootDarkening;
    uniform float uHairAnisoHighlight;
  #endif
  uniform float uToonBands;
  uniform float uEmissive;
  uniform float uOpacity;
  uniform float uClayMode;
  uniform float uPainterlyMode;
  uniform vec3 uLightDir;
  uniform vec3 uKeyColor;
  uniform float uKeyIntensity;
  uniform vec3 uHemiSky;
  uniform vec3 uHemiGround;
  uniform float uHemiIntensity;
  uniform float uRimBoost;
  uniform float uSurfaceClass;
  uniform float uWarmSkinShadow;
  uniform float uDarkClothReadability;
  uniform float uReferenceLighting;

  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec3 vObjectPos;

  void main() {
    vec3 N = normalize(vNormalWorld) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 V = normalize(vViewDir);
    vec3 L = normalize(uLightDir);

    // Stepped toon directional key light
    float ndotl = dot(N, L) * 0.5 + 0.5;
    float bands = uClayMode > 0.5 ? 5.0 : max(2.0, uToonBands);
    float stepped = floor(ndotl * bands) / (bands - 0.5);
    stepped = clamp(stepped, 0.12, 1.0);

    // Hemisphere sky-to-ground bounce (separates dark models from background)
    float hemiFactor = N.y * 0.5 + 0.5;
    vec3 hemiLight = mix(uHemiGround, uHemiSky, hemiFactor) * uHemiIntensity;

    vec3 keyLight = uKeyColor * (stepped * uKeyIntensity);
    vec3 baseAlbedo = uBaseColor;
    if (uClayMode > 0.5) {
      baseAlbedo = vec3(0.7216, 0.7373, 0.7686);
    } else {
      #ifdef WRENCH_BODY_MOTIF
        if (uMotifMode < 0.5) {
          baseAlbedo = uMotifColorA;
        } else if (uMotifMode < 1.5) {
          vec2 p = vBodyUV * uMotifScale;
          vec2 f = abs(fract(p) - 0.5);
          float d = f.x + f.y;
          float aa = max(fwidth(d), 0.01);
          float mask = smoothstep(0.5 - aa, 0.5 + aa, d);
          baseAlbedo = mix(uMotifColorA, uMotifColorB, mask);
        } else if (uMotifMode < 2.5) {
          float s = abs(fract(vBodyUV.y * uMotifScale) - 0.5);
          float aa = max(fwidth(vBodyUV.y * uMotifScale), 0.01);
          float mask = smoothstep(0.25 - aa, 0.25 + aa, s);
          baseAlbedo = mix(uMotifColorA, uMotifColorB, mask);
        } else if (uMotifMode < 3.5) {
          // hem_stripe: one crisp horizontal accent stripe near the garment hem (v=0).
          float hemDist = abs(vBodyUV.y - 0.14);
          float aa = max(fwidth(vBodyUV.y), 0.005);
          float mask = 1.0 - smoothstep(0.035 - aa, 0.035 + aa, hemDist);
          baseAlbedo = mix(uMotifColorA, uMotifColorB, mask);
        } else if (uMotifMode < 4.5) {
          // cross_lacing: two columns of pale X laces on front center (+Z forward, U=0.25).
          float dLeft = abs(fract(vBodyUV.x - 0.17 + 0.5) - 0.5);
          float dRight = abs(fract(vBodyUV.x - 0.33 + 0.5) - 0.5);
          float colDist = min(dLeft, dRight);
          float halfW = 0.022;
          float inBand = 1.0 - smoothstep(halfW - 0.004, halfW + 0.004, colDist);
          float localU = (dLeft < dRight ? (fract(vBodyUV.x - 0.17 + 0.5) - 0.5) : (fract(vBodyUV.x - 0.33 + 0.5) - 0.5)) / (halfW * 2.0) + 0.5;
          float rows = clamp(uMotifScale, 4.0, 5.0);
          vec2 cell = vec2(localU, vBodyUV.y * rows);
          vec2 cf = vec2(cell.x - 0.5, fract(cell.y) - 0.5);
          float diagA = abs(cf.x - cf.y);
          float diagB = abs(cf.x + cf.y);
          float aa = max(fwidth(cf.x) + fwidth(cf.y), 0.018);
          float xMask = 1.0 - smoothstep(0.11 - aa, 0.11 + aa, min(diagA, diagB));
          float eyelet = 1.0 - smoothstep(0.08 - aa, 0.08 + aa, length(vec2(abs(cf.x) - 0.36, cf.y)));
          float mask = max(xMask, eyelet) * inBand;
          baseAlbedo = mix(uMotifColorA, uMotifColorB, mask);
        } else if (uMotifMode < 5.5) {
          // rose: larger curled roses with cutout spiral petal lines and vine/leaf silhouettes.
          vec2 rp = vBodyUV * clamp(uMotifScale, 1.5, 4.0);
          vec2 rowShift = vec2(floor(rp.y) * 0.5, 0.0);
          vec2 cell = fract(rp + rowShift) - 0.5;
          float r = length(cell);
          float ang = atan(cell.y, cell.x);
          float aa = max(fwidth(r), 0.012);
          // Outer rose bloom silhouette with layered scalloped petals
          float outerR = 0.30 + 0.045 * cos(ang * 3.0 + 0.6) + 0.025 * sin(ang * 5.0);
          float bloom = 1.0 - smoothstep(outerR - aa, outerR + aa, r);
          // Curled spiral cutout lines inside the rose
          float spiral = abs(fract(r * 7.5 - ang * 0.48) - 0.5);
          float petalCut = smoothstep(0.08, 0.18, spiral) * (1.0 - smoothstep(0.28, 0.32, r));
          float centerHole = 1.0 - smoothstep(0.035 - aa, 0.055 + aa, r);
          float roseMask = bloom * clamp(petalCut + centerHole * 0.35, 0.0, 1.0);
          // Curved vine stem
          float vineDist = abs(cell.x - 0.12 * sin(cell.y * 6.2831853));
          float vine = (1.0 - smoothstep(0.018 - aa, 0.032 + aa, vineDist)) * (1.0 - bloom);
          // Larger leaf silhouettes flanking the rose
          vec2 l1 = cell - vec2(-0.27, -0.20);
          l1 = vec2(l1.x * 0.78 - l1.y * 0.62, l1.x * 0.62 + l1.y * 0.78);
          float leafA = 1.0 - smoothstep(0.16 - aa, 0.16 + aa, length(l1 * vec2(1.0, 1.85)));
          vec2 l2 = cell - vec2(0.27, 0.18);
          l2 = vec2(l2.x * 0.80 + l2.y * 0.60, -l2.x * 0.60 + l2.y * 0.80);
          float leafB = 1.0 - smoothstep(0.15 - aa, 0.15 + aa, length(l2 * vec2(1.0, 1.85)));
          vec3 leafCol = mix(uMotifColorA, uMotifColorB * 0.85, 0.58);
          vec3 col = mix(uMotifColorA, leafCol, max(max(leafA, leafB), vine * 0.75));
          col = mix(col, uMotifColorB, roseMask);
          baseAlbedo = col;
        } else {
          // buttons: dark center front seam and restrained vertical graphic accent buttons at U=0.25.
          float cx = abs(fract(vBodyUV.x - 0.25 + 0.5) - 0.5);
          float seamAA = max(fwidth(cx), 0.004);
          float seam = 1.0 - smoothstep(0.010 - seamAA, 0.010 + seamAA, cx);
          float row = fract(vBodyUV.y * max(uMotifScale, 2.0)) - 0.5;
          float d = length(vec2(cx * 3.8, row));
          float aa = max(fwidth(d), 0.01);
          float btn = 1.0 - smoothstep(0.13 - aa, 0.13 + aa, d);
          vec3 col = mix(uMotifColorA, uMotifColorA * 0.35, seam);
          col = mix(col, uMotifColorB, btn);
          baseAlbedo = col;
        }
      #endif
    }
    vec3 litColor = baseAlbedo * (keyLight + hemiLight);

    // Fresnel rim light (Wrench Noir Layer Weight equivalent)
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);
    float rimStep = smoothstep(0.30, 0.55, fresnel);
    float effectiveRimIntensity = uClayMode > 0.5 ? 0.06 : uRimIntensity;
    vec3 rim = uRimColor * rimStep * effectiveRimIntensity * uRimBoost;

    if (uClayMode < 0.5 && uPainterlyMode < 0.5) {
      if (uSurfaceClass > 0.5 && uSurfaceClass < 1.5 && uWarmSkinShadow > 0.001) {
        float skinAmt = clamp(uWarmSkinShadow, 0.0, 1.0);
        float softNdotl = smoothstep(0.08, 0.92, ndotl) * 0.84 + 0.16;
        float skinStep = mix(stepped, softNdotl, 0.24 * skinAmt);
        float shadowMask = smoothstep(0.66, 0.14, ndotl);
        float termBand = smoothstep(0.18, 0.48, ndotl) * (1.0 - smoothstep(0.48, 0.80, ndotl));
        float skinLum = dot(baseAlbedo, vec3(0.2126, 0.7152, 0.0722));
        float darkSkinBoost = 1.0 - smoothstep(0.06, 0.35, skinLum);
        vec3 warmShadowBase = baseAlbedo * vec3(1.16, 0.84, 0.72) + vec3(0.030, 0.013, 0.008) * darkSkinBoost;
        vec3 warmLit = baseAlbedo * (uKeyColor * (skinStep * uKeyIntensity) + hemiLight * mix(vec3(1.0), vec3(1.06, 0.94, 0.88), 0.45 * shadowMask));
        vec3 shadowBounce = warmShadowBase * (0.40 + 0.32 * uHemiIntensity) * (0.68 + 0.32 * hemiFactor);
        vec3 termScatter = (baseAlbedo * vec3(0.28, 0.09, 0.045) + vec3(0.022, 0.008, 0.004) * darkSkinBoost) * termBand * (0.80 + 0.30 * uKeyIntensity);
        litColor = mix(litColor, mix(warmLit, shadowBounce, shadowMask * 0.56) + termScatter * 0.65, skinAmt);
        rim *= mix(vec3(1.0), vec3(1.0, 0.90, 0.84) * 0.68, skinAmt);
      } else if (uSurfaceClass > 1.5 && uSurfaceClass < 2.5 && uDarkClothReadability > 0.001) {
        float albedoLum = dot(baseAlbedo, vec3(0.2126, 0.7152, 0.0722));
        float darkness = 1.0 - smoothstep(0.025, 0.18, albedoLum);
        float clothAmt = clamp(uDarkClothReadability, 0.0, 1.0) * darkness;
        float foldDir = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
        float foldFill = clamp(dot(N, normalize(vec3(-L.x, 0.45, L.z))) * 0.5 + 0.5, 0.0, 1.0);
        float valleyKeep = smoothstep(0.14, 0.46, foldDir);
        vec3 clothHue = max(baseAlbedo, vec3(0.014, 0.014, 0.024));
        vec3 foldHighlight = (clothHue * vec3(1.90, 1.75, 2.20) + vec3(0.018, 0.017, 0.030)) * pow(foldDir, 1.45) * valleyKeep;
        vec3 backFold = (clothHue * vec3(1.20, 1.12, 1.45) + vec3(0.009, 0.008, 0.016)) * pow(foldFill, 1.9) * 0.48;
        float velvet = pow(1.0 - max(dot(N, V), 0.0), 2.1) * (0.30 + 0.70 * foldDir);
        vec3 velvetSheen = mix(clothHue * 3.1 + vec3(0.042, 0.038, 0.064), uRimColor * 0.38, 0.36) * velvet * (0.58 + 0.42 * uRimBoost);
        litColor += (foldHighlight * 0.88 + backFold * 0.58 + velvetSheen * 0.58) * clothAmt;
      }
    }

    vec3 finalColor = litColor + rim + (uClayMode > 0.5 ? vec3(0.0) : (uBaseColor * uEmissive));
    if (uReferenceLighting > 0.5 && uClayMode < 0.5) {
      // Opt-in reference lighting: scaled exposure with soft tinted floor so Daylight never blows out skin/platinum.
      float refNdotl = clamp(dot(N, L), 0.0, 1.0);
      float refWrap = clamp((dot(N, L) + 0.35) / 1.35, 0.0, 1.0);
      vec3 skyFill = mix(uHemiGround, uHemiSky, hemiFactor) * max(uHemiIntensity, 0.38);
      vec3 lightFloor = max(mix(uHemiGround, uHemiSky, 0.55) * 0.34, vec3(0.14));
      vec3 keyTerm = uKeyColor * (uKeyIntensity * mix(refWrap, refNdotl, 0.35) * 0.58);
      vec3 incomingLight = max(keyTerm + skyFill * 0.52, lightFloor);
      vec3 H = normalize(L + V);
      float ndoth = max(dot(N, H), 0.0);
      float specGain = 0.03;
      float specPow = 12.0;
      vec3 refBase = baseAlbedo;
      if (uSurfaceClass > 0.5 && uSurfaceClass < 1.5) {
        // Skin: smooth warm peach gradient, minimal gloss.
        float skinGrad = smoothstep(0.0, 1.0, refWrap);
        incomingLight = max(uKeyColor * (uKeyIntensity * skinGrad * 0.54) + skyFill * 0.54, lightFloor * vec3(1.06, 0.94, 0.88));
        specGain = 0.022;
        specPow = 10.0;
      } else if (uSurfaceClass > 1.5 && uSurfaceClass < 2.5) {
        // Dark cloth: keep black cloth dark with broad matte plane transitions (no additive base lift).
        specGain = 0.03;
        specPow = 8.0;
      } else if (uSurfaceClass > 2.5 && uSurfaceClass < 3.5) {
        // Hair: broad muted highlight.
        specGain = 0.10;
        specPow = 18.0;
      } else if (uSurfaceClass > 3.5 && uSurfaceClass < 4.5) {
        // Leather/accent (boots/gloves): moderate highlight, no glow.
        specGain = 0.16;
        specPow = 36.0;
      }
      vec3 spec = mix(uKeyColor, vec3(0.95, 0.96, 1.0), 0.35) * pow(ndoth, specPow) * specGain * (0.35 + 0.65 * refNdotl);
      float refRim = smoothstep(0.55, 0.85, fresnel) * uRimIntensity * 0.24 * uRimBoost;
      finalColor = refBase * incomingLight + spec + uRimColor * refRim;
    }
    if (uPainterlyMode > 0.5 && uClayMode < 0.5 && uReferenceLighting < 0.5) {
      // Painterly Anime: broad matte 2-3 value groups, warm palette-dependent shadows,
      // subtle low-frequency surface-anchored variation, negligible gloss, selective accents.
      float rawDot = dot(N, L) * 0.5 + 0.5;
      float bandA = smoothstep(0.38, 0.44, rawDot);
      float bandB = smoothstep(0.72, 0.78, rawDot);
      float matteBand = mix(0.0, mix(0.62, 1.0, bandB), bandA);
      float surfaceBreakup = (
        sin(vObjectPos.x * 13.0 + vObjectPos.y * 7.0) * 0.5 +
        cos(vObjectPos.z * 11.0 - vObjectPos.y * 5.0) * 0.5
      ) * 0.032;
      vec3 warmShadowTint = baseAlbedo * vec3(0.74, 0.62, 0.58) + vec3(0.055, 0.025, 0.022);
      vec3 litTint = baseAlbedo * (uKeyColor * 0.88 + uHemiSky * 0.16);
      vec3 painterlyBase = mix(warmShadowTint, litTint, clamp(matteBand + surfaceBreakup, 0.0, 1.0));
      float selectiveRim = smoothstep(0.62, 0.82, fresnel) * uRimIntensity * 0.35;
      finalColor = painterlyBase + uRimColor * selectiveRim + (uBaseColor * uEmissive * 0.45);
    }
    #ifdef WRENCH_HAIR_STUDY
      float u = fract(vHairUV.x);
      float t = vHairUV.y;
      float aa = max(fwidth(vHairUV.x), .005);
      float line = 1.0 - smoothstep(.012, .025 + aa, abs(u - .34 - .06*sin(t*5.0)));
      line *= 1.0 - smoothstep(.025, .10, aa);
      float band = 1.0 - smoothstep(.055, .135 + fwidth(t), abs(t - .36 - .10*cos(u*5.0)));
      float edge = smoothstep(.0,.13,u) * (1.0-smoothstep(.87,1.0,u));
      #ifdef WRENCH_BOB_STUDY
        float sideFlow = smoothstep(.34,.68,t);
        line *= sideFlow;
        edge = mix(1.0,edge,sideFlow);
        band = mix(1.0-smoothstep(.08,.23,abs(t-.39)),band,sideFlow);
      #endif
      float rootGrad = smoothstep(0.0, 0.46, t);
      vec3 rootShade = mix(vec3(0.34, 0.31, 0.40), vec3(1.0), rootGrad);
      float tipLift = mix(0.96, 1.05, smoothstep(0.28, 0.88, t));
      vec3 rootFactor = mix(vec3(1.0), rootShade * tipLift, uHairRootDarkening);
      float legacyBand = band * (1.0 - uHairAnisoHighlight);
      float legacyLine = line * (1.0 - uHairAnisoHighlight * 0.75);
      vec3 T = length(vHairTangentWorld) > 1e-4 ? normalize(vHairTangentWorld) : vec3(0.0, -1.0, 0.0);
      vec3 H = normalize(L + V);
      vec3 T1 = normalize(T + N * (-0.12));
      vec3 T2 = normalize(T + N * 0.06);
      float dotT1H = dot(T1, H);
      float dotT2H = dot(T2, H);
      float sinTH1 = sqrt(max(0.0, 1.0 - dotT1H * dotT1H));
      float sinTH2 = sqrt(max(0.0, 1.0 - dotT2H * dotT2H));
      float specBroad = pow(sinTH1, 24.0);
      float specTight = pow(sinTH2, 96.0);
      float specMask = smoothstep(-0.12, 0.28, dot(N, L)) * smoothstep(0.0, 0.16, t) * (1.0 - smoothstep(0.84, 1.0, t));
      float strandMod = 0.88 + 0.12 * sin(u * 6.2831853);
      float hairLuma = dot(vHairTint, vec3(0.299, 0.587, 0.114));
      float anisoGain = mix(0.24, 0.19, smoothstep(0.20, 0.85, hairLuma));
      vec3 specTint = mix(uKeyColor, vec3(0.92, 0.94, 1.0), 0.55);
      vec3 broadTint = mix(vHairTint * 1.45 + vec3(0.05), specTint, 0.28);
      vec3 anisoColor = (broadTint * specBroad * 0.65 + specTint * specTight * 0.92) * specMask * strandMod * anisoGain * uHairAnisoHighlight;
      vec3 rimAdjusted = rim * mix(1.0, mix(0.36, 1.0, smoothstep(0.12, 0.65, hairLuma)), uHairAnisoHighlight);
      vec3 paint = (vHairTint * rootFactor) * (0.88 + .20*edge + .35*legacyLine*edge + 1.25*legacyBand*edge);
      float narrowRim = smoothstep(0.50, 0.65, fresnel);
      vec3 dollShade = litColor * paint * 0.52 + uRimColor * narrowRim * uRimStrength * 0.76 + anisoColor;
      finalColor = mix(litColor * paint + rimAdjusted + anisoColor, dollShade, step(0.001, uRimStrength));
      if (uReferenceLighting > 0.5 && uClayMode < 0.5) {
        // Opt-in reference lighting for hair: scaled exposure preserving warm cream platinum tint.
        float hNdotl = clamp(dot(N, L), 0.0, 1.0);
        float hWrap = clamp((dot(N, L) + 0.35) / 1.35, 0.0, 1.0);
        vec3 hSkyFill = mix(uHemiGround, uHemiSky, hemiFactor) * max(uHemiIntensity, 0.38);
        vec3 hLightFloor = max(mix(uHemiGround, uHemiSky, 0.55) * 0.34, vec3(0.14));
        vec3 hIncoming = max(uKeyColor * (uKeyIntensity * mix(hWrap, hNdotl, 0.35) * 0.58) + hSkyFill * 0.52, hLightFloor);
        vec3 hBase = (vHairTint * rootFactor) * (0.94 + 0.08 * edge);
        float hSpec = pow(max(dot(N, H), 0.0), 18.0) * 0.10 * (0.35 + 0.65 * hNdotl);
        finalColor = hBase * hIncoming + mix(uKeyColor, vec3(0.95, 0.96, 1.0), 0.35) * hSpec;
      } else if (uPainterlyMode > 0.5 && uClayMode < 0.5) {
        float hDot = dot(N, L) * 0.5 + 0.5;
        float hBand = smoothstep(0.40, 0.48, hDot);
        float hBreak = sin(vObjectPos.x * 15.0 + vObjectPos.y * 9.0) * 0.028;
        vec3 hBase = (vHairTint * rootFactor) * (0.94 + 0.10 * edge + 0.28 * legacyBand * edge);
        vec3 hShadow = hBase * vec3(0.75, 0.63, 0.59) + vec3(0.05, 0.025, 0.02);
        vec3 hLit = hBase * (uKeyColor * 0.88 + uHemiSky * 0.14);
        finalColor = mix(hShadow, hLit, clamp(hBand + hBreak, 0.0, 1.0)) + anisoColor * 0.65;
      }
      if (uClayMode > 0.5) {
        finalColor = vec3(0.42, 0.44, 0.48) * (keyLight + hemiLight);
      }
    #endif
    #ifdef WRENCH_VESPER_LACQUER
      if (uClayMode < 0.5) {
        vec3 lacH = normalize(L + V);
        vec3 lacFillL = normalize(vec3(-L.x, 0.55, max(L.z, 0.35)));
        vec3 lacH2 = normalize(lacFillL + V);
        float lacNdotL = dot(N, L);
        float lacWrap = smoothstep(-0.35, 0.85, lacNdotL);
        float lacNdotH = max(dot(N, lacH), 0.0);
        float lacNdotH2 = max(dot(N, lacH2), 0.0);
        float lacNdotV = max(dot(N, V), 0.0);

        // Deep wine shadows -> richly lit dark garnet / wet red leather
        vec3 deepWineShadow = baseAlbedo * vec3(0.42, 0.14, 0.22) + vec3(0.032, 0.004, 0.012);
        vec3 litGarnet = baseAlbedo * (uKeyColor * (0.35 + 0.95 * lacWrap) * uKeyIntensity + hemiLight * 0.72);
        vec3 lacBase = mix(deepWineShadow, litGarnet, lacWrap);

        // Smooth shaped cool specular highlights (broad garnet coat + tight cool sheen)
        float specBroad = smoothstep(0.18, 0.88, pow(lacNdotH, 16.0));
        float specTight = smoothstep(0.28, 0.95, pow(lacNdotH, 64.0));
        float specFill = smoothstep(0.22, 0.90, pow(lacNdotH2, 28.0));
        vec3 coolSpecTint = vec3(0.84, 0.90, 1.0);
        vec3 coatColor = mix(baseAlbedo * 2.1 + vec3(0.16, 0.02, 0.05), coolSpecTint, 0.38);
        float keyVis = 0.28 + 0.72 * smoothstep(-0.2, 0.5, lacNdotL);
        vec3 lacSpec = (coatColor * specBroad * 0.28 + coolSpecTint * specTight * 0.62 + coolSpecTint * specFill * 0.18) * keyVis;

        // Thin crimson fresnel glints along grazing silhouettes
        float lacFresnel = pow(1.0 - lacNdotV, 4.0);
        float glintBand = smoothstep(0.42, 0.88, lacFresnel);
        float glintCore = smoothstep(0.76, 0.97, lacFresnel);
        vec3 crimsonGlint = (vec3(0.92, 0.12, 0.24) * glintBand * 0.52 + vec3(1.0, 0.48, 0.58) * glintCore * 0.22) * (0.55 + 0.45 * uRimBoost);

        finalColor = lacBase + lacSpec + crimsonGlint + (uBaseColor * uEmissive * 0.25);
      }
    #endif
    gl_FragColor = vec4(finalColor, uOpacity);
    #ifdef WRENCH_STUDY_OUTPUT
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    #else
      if (uReferenceLighting > 0.5) {
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    #endif
  }
`;

function makeToonShader(
  baseHex: string,
  cfg: MaterialStyleConfig,
  emissive = 0.0,
  surfaceClass: SurfaceClass = 'default',
  enhancements?: StylizedMaterialEnhancements,
): THREE.ShaderMaterial {
  const p = VIEWPORT_LIGHTING_PRESETS.dusk_arena;
  const norm = normalizeEnhancements(enhancements);
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: VERT_SHADER,
    fragmentShader: FRAG_SHADER,
    uniforms: {
      uBaseColor: { value: new THREE.Color(baseHex) },
      uRimColor: { value: new THREE.Color(cfg.rimColor) },
      uRimIntensity: { value: cfg.rimIntensity },
      uToonBands: { value: cfg.toonBands },
      uEmissive: { value: emissive },
      uOpacity: { value: 1.0 },
      uClayMode: { value: 0.0 },
      uPainterlyMode: { value: cfg.preset === 'painterly_anime' ? 1.0 : 0.0 },
      uPs1Snap: { value: cfg.ps1Snap },
      uLightDir: { value: new THREE.Vector3(...p.keyDir).normalize() },
      uKeyColor: { value: new THREE.Color(p.keyColor) },
      uKeyIntensity: { value: p.keyIntensity },
      uHemiSky: { value: new THREE.Color(p.hemiSky) },
      uHemiGround: { value: new THREE.Color(p.hemiGround) },
      uHemiIntensity: { value: p.hemiIntensity },
      uRimBoost: { value: p.rimBoost },
      uSurfaceClass: { value: SURFACE_CLASS_ID[surfaceClass] },
      uWarmSkinShadow: { value: norm.warmSkinShadow },
      uDarkClothReadability: { value: norm.darkClothReadability },
      uReferenceLighting: { value: cfg.referenceLighting ? 1.0 : 0.0 },
    },
  });
}

function makeOutlineShader(
  cfg: MaterialStyleConfig,
  roleScale: number,
  tintColorHex: string,
  tintMixScale: number,
  selectiveOutlines: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: OUTLINE_VERT_SHADER,
    fragmentShader: OUTLINE_FRAG_SHADER,
    uniforms: {
      uOutlineColor: { value: new THREE.Color(cfg.outlineColor) },
      uOutlineWidth: { value: cfg.outlineWidth * 0.45 },
      uPs1Snap: { value: cfg.ps1Snap },
      uSelectiveOutlines: { value: selectiveOutlines },
      uOutlineRoleScale: { value: roleScale },
      uOutlineTintColor: { value: new THREE.Color(tintColorHex) },
      uOutlineTintMix: { value: tintMixScale * selectiveOutlines },
      uOpacity: { value: 1.0 },
    },
  });
}

export function createStylizedMaterialBundle(
  cfg: MaterialStyleConfig,
  enhancements?: StylizedMaterialEnhancements,
): StylizedMaterialBundle {
  let currentEnhancements = normalizeEnhancements(enhancements);
  const primary = makeToonShader(cfg.primaryColor, cfg, 0.0, 'default', currentEnhancements);
  const secondary = makeToonShader(cfg.secondaryColor, cfg, 0.0, 'default', currentEnhancements);
  const accent = makeToonShader(cfg.accentColor, cfg, 0.35, 'default', currentEnhancements);

  const outline = makeOutlineShader(cfg, 1.0, cfg.outlineColor, 0.0, currentEnhancements.selectiveOutlines);
  const outlineSkin = makeOutlineShader(cfg, 0.44, '#2c1f24', 0.55, currentEnhancements.selectiveOutlines);

  const silhouette = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#09090b'),
    side: THREE.DoubleSide,
  });

  const applyEnhancements = (nextEnhancements?: StylizedMaterialEnhancements) => {
    currentEnhancements = normalizeEnhancements(nextEnhancements);
    setShaderEnhancements(primary, currentEnhancements);
    setShaderEnhancements(secondary, currentEnhancements);
    setShaderEnhancements(accent, currentEnhancements);
    outline.uniforms.uSelectiveOutlines.value = currentEnhancements.selectiveOutlines;
    outline.uniforms.uOutlineTintMix.value = 0.0;
    outlineSkin.uniforms.uSelectiveOutlines.value = currentEnhancements.selectiveOutlines;
    outlineSkin.uniforms.uOutlineTintMix.value = 0.55 * currentEnhancements.selectiveOutlines;
  };

  const update = (next: MaterialStyleConfig, lightingMode: ViewportLightingMode = 'dusk_arena') => {
    const preset = VIEWPORT_LIGHTING_PRESETS[lightingMode];
    const apply = (mat: THREE.ShaderMaterial, hex: string) => {
      mat.uniforms.uBaseColor.value.set(hex);
      mat.uniforms.uRimColor.value.set(next.rimColor);
      mat.uniforms.uRimIntensity.value = next.rimIntensity;
      mat.uniforms.uToonBands.value = next.toonBands;
      mat.uniforms.uClayMode.value = lightingMode === 'neutral_clay' ? 1.0 : 0.0;
      mat.uniforms.uPainterlyMode.value = next.preset === 'painterly_anime' ? 1.0 : 0.0;
      mat.uniforms.uPs1Snap.value = next.ps1Snap;
      mat.uniforms.uLightDir.value.set(...preset.keyDir).normalize();
      mat.uniforms.uKeyColor.value.set(preset.keyColor);
      mat.uniforms.uKeyIntensity.value = preset.keyIntensity;
      mat.uniforms.uHemiSky.value.set(preset.hemiSky);
      mat.uniforms.uHemiGround.value.set(preset.hemiGround);
      mat.uniforms.uHemiIntensity.value = preset.hemiIntensity;
      mat.uniforms.uRimBoost.value = preset.rimBoost;
      mat.uniforms.uReferenceLighting.value = next.referenceLighting ? 1.0 : 0.0;
    };
    apply(primary, lightingMode === 'neutral_clay' ? '#b8bcc4' : next.primaryColor);
    apply(secondary, lightingMode === 'neutral_clay' ? '#b8bcc4' : next.secondaryColor);
    apply(accent, lightingMode === 'neutral_clay' ? '#9fa4ae' : next.accentColor);
    if (lightingMode === 'neutral_clay') {
      primary.uniforms.uToonBands.value = 5;
      secondary.uniforms.uToonBands.value = 5;
      accent.uniforms.uToonBands.value = 5;
      primary.uniforms.uRimIntensity.value = 0.06;
      secondary.uniforms.uRimIntensity.value = 0.06;
      accent.uniforms.uRimIntensity.value = 0.06;
      outline.uniforms.uOutlineWidth.value = 0;
      outlineSkin.uniforms.uOutlineWidth.value = 0;
    } else {
      outline.uniforms.uOutlineColor.value.set(next.outlineColor);
      outline.uniforms.uOutlineWidth.value = next.outlineWidth * 0.45;
      outlineSkin.uniforms.uOutlineColor.value.set(next.outlineColor);
      outlineSkin.uniforms.uOutlineWidth.value = next.outlineWidth * 0.45;
    }
    outline.uniforms.uPs1Snap.value = next.ps1Snap;
    outlineSkin.uniforms.uPs1Snap.value = next.ps1Snap;
  };

  const dispose = () => {
    primary.dispose();
    secondary.dispose();
    accent.dispose();
    outline.dispose();
    outlineSkin.dispose();
    silhouette.dispose();
  };

  return {
    primary,
    secondary,
    accent,
    outline,
    outlineSkin,
    silhouette,
    update,
    setEnhancements: applyEnhancements,
    dispose,
  };
}

/**
 * Applies stylized material + optional inverted-hull outline child mesh to a loaded mesh.
 */
export function applyStylizedMaterialToObject(
  obj: THREE.Object3D,
  slot: string,
  bundle: StylizedMaterialBundle,
  cfg: MaterialStyleConfig,
  silhouetteMode: boolean,
): void {
  const isSecondary = slot === 'torso' || slot === 'pelvis' || slot === 'hair' || slot === 'accessory';
  const isAccent = slot === 'weapon';
  const targetMat = silhouetteMode
    ? bundle.silhouette
    : isAccent
      ? bundle.accent
      : isSecondary
        ? bundle.secondary
        : bundle.primary;

  obj.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (child.userData.isOutline) {
      child.visible = !silhouetteMode && cfg.outlineWidth > 0.0005;
      return;
    }

    if (cfg.flatShading && !child.geometry.getAttribute('_outlineNormal') && !child.userData.flatConverted && child.geometry) {
      // Ensure crisp PS1/low-poly facets for assets that ship only smooth
      // normals. Generated PartKit meshes already bake crease normals and the
      // welded `_outlineNormal` attribute, so they must not be recomputed.
      const nonIndexed = child.geometry.toNonIndexed();
      nonIndexed.computeVertexNormals();
      child.geometry.dispose();
      child.geometry = nonIndexed;
      child.userData.flatConverted = true;
    }

    child.material = targetMat;
    child.castShadow = true;
    child.receiveShadow = true;

    // Create inverted-hull outline sibling if not present
    if (!child.userData.hasOutline && child.geometry) {
      let outlineMesh: THREE.Mesh;
      if (child instanceof THREE.SkinnedMesh && child.skeleton) {
        const skOutline = new THREE.SkinnedMesh(child.geometry, bundle.outline);
        skOutline.bind(child.skeleton, child.bindMatrix);
        skOutline.frustumCulled = child.frustumCulled;
        outlineMesh = skOutline;
      } else {
        outlineMesh = new THREE.Mesh(child.geometry, bundle.outline);
      }
      outlineMesh.userData.isOutline = true;
      outlineMesh.visible = !silhouetteMode && cfg.outlineWidth > 0.0005;
      child.add(outlineMesh);
      child.userData.hasOutline = true;
    }
  });
}

export interface HairShadingOptions {
  rootDarkening?: number;
  anisotropicHighlight?: number;
}

export interface HairStudyShaderUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uRimColor: THREE.IUniform<THREE.Color>;
  uRimIntensity: THREE.IUniform<number>;
  uRimStrength: THREE.IUniform<number>;
  uHairRootDarkening: THREE.IUniform<number>;
  uHairAnisoHighlight: THREE.IUniform<number>;
}

export type HairStudyShaderMaterial = THREE.ShaderMaterial & {
  uniforms: HairStudyShaderUniforms;
};

/** Noir lighting with guide-space painted strokes and opt-in root AO / Kajiya-Kay highlights for the hair study. */
export function createHairStudyShader(options?: HairShadingOptions): HairStudyShaderMaterial {
  const material = makeToonShader('#ffffff', {
    preset: 'arcane_rim', primaryColor: '#ffffff', secondaryColor: '#ffffff',
    accentColor: '#ffffff', rimColor: '#9c72c2', rimIntensity: .35,
    outlineColor: '#100e19', outlineWidth: .01, toonBands: 3,
    flatShading: false, ps1Snap: 0,
  });
  material.defines = { WRENCH_HAIR_STUDY: 1, WRENCH_STUDY_OUTPUT: 1 };
  material.uniforms.uRimStrength = { value: 0.0 };
  material.uniforms.uHairRootDarkening = { value: THREE.MathUtils.clamp(options?.rootDarkening ?? 0, 0, 1) };
  material.uniforms.uHairAnisoHighlight = { value: THREE.MathUtils.clamp(options?.anisotropicHighlight ?? 0, 0, 1) };
  return material as HairStudyShaderMaterial;
}

/** Matte study material using the same noir lighting. */
export function createHeadStudyShader() {
  const material = makeToonShader('#c7a7a6', {
    preset: 'arcane_rim', primaryColor: '#c7a7a6', secondaryColor: '#c7a7a6',
    accentColor: '#c7a7a6', rimColor: '#b092a0', rimIntensity: .16,
    outlineColor: '#100e19', outlineWidth: .01, toonBands: 3,
    flatShading: true, ps1Snap: 0,
  });
  material.defines = { WRENCH_STUDY_OUTPUT: 1 };
  return material;
}

export type BodyMotifKind =
  | 'solid'
  | 'diamond'
  | 'stripe'
  | 'hem_stripe'
  | 'cross_lacing'
  | 'rose'
  | 'buttons';

export const BODY_MOTIF_MODE_ID: Record<BodyMotifKind, number> = {
  solid: 0,
  diamond: 1,
  stripe: 2,
  hem_stripe: 3,
  cross_lacing: 4,
  rose: 5,
  buttons: 6,
};

const VESPER_LACQUER_HEX = new Set([
  '#3d0c16', // VESPER_OXBLOOD
  '#4e101e', // VESPER_WINE
  '#c91f37', // VESPER_CRIMSON
  '#e02d44', // VESPER_LACQUER
]);

export function isVesperLacquerMotif(motif: BodyMotifShaderOptions): boolean {
  if (motif.vesperLacquer) return true;
  if (motif.kind !== 'solid' && motif.kind !== 'stripe') return false;
  return (
    VESPER_LACQUER_HEX.has(motif.valueA.toLowerCase()) &&
    VESPER_LACQUER_HEX.has(motif.valueB.toLowerCase())
  );
}

export interface BodyMotifShaderOptions {
  kind: BodyMotifKind;
  valueA: string;
  valueB: string;
  scale: number;
  tentacleWave?: boolean;
  surfaceClass?: SurfaceClass;
  enhancements?: StylizedMaterialEnhancements;
  vesperLacquer?: boolean;
}

/** Procedural two-value UV motif material using Noir lighting with zero texture fetches. */
export function createBodyMotifShader(
  motif: BodyMotifShaderOptions,
  cfg: MaterialStyleConfig,
  lightingMode: ViewportLightingMode = 'dusk_arena',
): THREE.ShaderMaterial {
  const p = VIEWPORT_LIGHTING_PRESETS[lightingMode];
  const mat = makeToonShader(
    motif.valueA,
    cfg,
    0.0,
    motif.surfaceClass ?? 'default',
    motif.enhancements,
  );
  mat.defines = {
    WRENCH_BODY_MOTIF: 1,
    ...(motif.tentacleWave ? { WRENCH_TENTACLE_WAVE: 1 } : {}),
    ...(isVesperLacquerMotif(motif) ? { WRENCH_VESPER_LACQUER: 1 } : {}),
  };
  mat.uniforms.uLightDir.value.set(...p.keyDir).normalize();
  mat.uniforms.uKeyColor.value.set(p.keyColor);
  mat.uniforms.uKeyIntensity.value = p.keyIntensity;
  mat.uniforms.uHemiSky.value.set(p.hemiSky);
  mat.uniforms.uHemiGround.value.set(p.hemiGround);
  mat.uniforms.uHemiIntensity.value = p.hemiIntensity;
  mat.uniforms.uRimBoost.value = p.rimBoost;
  mat.uniforms.uClayMode.value = lightingMode === 'neutral_clay' ? 1.0 : 0.0;
  mat.uniforms.uMotifMode = { value: BODY_MOTIF_MODE_ID[motif.kind] };
  mat.uniforms.uMotifColorA = { value: new THREE.Color(motif.valueA) };
  mat.uniforms.uMotifColorB = { value: new THREE.Color(motif.valueB) };
  mat.uniforms.uMotifScale = { value: motif.scale };
  if (motif.tentacleWave) {
    mat.uniforms.uWaveTime = { value: 0 };
  }
  return mat;
}
