import * as THREE from 'three';
import type {
  PartShaderOverride,
  ProceduralPatternId,
  ShaderPresetId,
  StudioLightingId,
} from './anatomySchema';

export interface ShaderPresetMeta {
  id: ShaderPresetId;
  label: string;
  description: string;
}

export interface PatternPresetMeta {
  id: ProceduralPatternId;
  label: string;
  description: string;
}

export interface StudioLightingConfig {
  label: string;
  keyDir: [number, number, number];
  keyColor: string;
  keyIntensity: number;
  fillDir: [number, number, number];
  fillColor: string;
  fillIntensity: number;
  rimDir: [number, number, number];
  rimColor: string;
  rimIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  accentGlowA: string;
  accentGlowB: string;
  floorColor: string;
  floorRoughness: number;
  floorMetalness: number;
  showRain: boolean;
  showGrid: boolean;
  exposure: number;
}

export const SHADER_PRESET_META: readonly ShaderPresetMeta[] = [
  {
    id: 'noir_porcelain',
    label: 'Noir Porcelain',
    description: 'Satin-gloss skin, crushed indigo shadows, and cool cyan Fresnel rim.',
  },
  {
    id: 'ink_crosshatch',
    label: 'Ink Crosshatch',
    description: 'Graphic ink cel shading with procedural crosshatch shadow lines and contour.',
  },
  {
    id: 'anime_cel',
    label: 'Anime Cel',
    description: 'Smooth 2-band ivory anime cel shading with warm soft shadow tint and thin rim.',
  },
  {
    id: 'retro_ps1',
    label: 'Retro PS1',
    description: 'Crisp low-poly aesthetic with Bayer 4x4 dithering and subtle color quantization.',
  },
  {
    id: 'graphic_shadow',
    label: 'Graphic Shadow',
    description: 'High-contrast stark comic silhouette with a single pop accent rim.',
  },
  {
    id: 'clay_sculpt',
    label: 'Clay Sculpt',
    description: 'Neutral matte studio clay for clean sculptural inspection.',
  },
];

export const PATTERN_PRESET_META: readonly PatternPresetMeta[] = [
  {
    id: 'none',
    label: 'None',
    description: 'No procedural surface pattern.',
  },
  {
    id: 'zebra_stripes',
    label: 'Zebra Stripes',
    description: 'Flowing organic wave stripes aligned to surface coordinates.',
  },
  {
    id: 'halftone_dots',
    label: 'Halftone Dots',
    description: 'Comic-book dot screen modulated by surface UV scale.',
  },
  {
    id: 'crosshatch',
    label: 'Crosshatch',
    description: 'Layered diagonal pen-and-ink hatching lines.',
  },
  {
    id: 'cyber_hex',
    label: 'Cyber Hex',
    description: 'Crisp hexagonal tech grid lines.',
  },
  {
    id: 'marble_veins',
    label: 'Marble Veins',
    description: 'Turbulent veined stone pattern.',
  },
  {
    id: 'gradient_band',
    label: 'Gradient Band',
    description: 'Smooth stepped vertical gradient bands.',
  },
];

export const STUDIO_LIGHTING_PRESETS: Record<StudioLightingId, StudioLightingConfig> = {
  midnight_noir: {
    label: 'Midnight Noir',
    keyDir: [0.55, 0.72, 0.65],
    keyColor: '#dbeafe',
    keyIntensity: 1.55,
    fillDir: [-0.65, 0.25, 0.45],
    fillColor: '#312e81',
    fillIntensity: 0.68,
    rimDir: [-0.45, 0.55, -0.78],
    rimColor: '#67e8f9',
    rimIntensity: 1.5,
    hemiSky: '#1e293b',
    hemiGround: '#09090f',
    hemiIntensity: 0.55,
    bgTop: '#070a14',
    bgMid: '#0f172a',
    bgBottom: '#05060c',
    accentGlowA: '#0ea5e9',
    accentGlowB: '#7c3aed',
    floorColor: '#0b0e17',
    floorRoughness: 0.34,
    floorMetalness: 0.22,
    showRain: true,
    showGrid: true,
    exposure: 1.08,
  },
  portrait_studio: {
    label: 'Portrait Studio',
    keyDir: [0.68, 0.53, 0.62],
    keyColor: '#fff0e8',
    keyIntensity: 1.65,
    fillDir: [-0.62, 0.18, 0.72],
    fillColor: '#c4ccff',
    fillIntensity: 0.46,
    rimDir: [-0.55, 0.52, -0.72],
    rimColor: '#bac6ff',
    rimIntensity: 0.92,
    hemiSky: '#d8def2',
    hemiGround: '#423245',
    hemiIntensity: 0.42,
    bgTop: '#252738',
    bgMid: '#494961',
    bgBottom: '#1a1b27',
    accentGlowA: '#bdc8ed',
    accentGlowB: '#9e83b6',
    floorColor: '#2d2e40',
    floorRoughness: 0.76,
    floorMetalness: 0.02,
    showRain: false,
    showGrid: false,
    exposure: 1,
  },
  sculpt_studio: {
    label: 'Sculpt Studio',
    keyDir: [0.62, 0.78, 0.58],
    keyColor: '#fff7ed',
    keyIntensity: 1.45,
    fillDir: [-0.7, 0.35, 0.4],
    fillColor: '#bfdbfe',
    fillIntensity: 0.72,
    rimDir: [-0.35, 0.6, -0.82],
    rimColor: '#e2e8f0',
    rimIntensity: 0.95,
    hemiSky: '#e2e8f0',
    hemiGround: '#334155',
    hemiIntensity: 0.65,
    bgTop: '#1f2937',
    bgMid: '#334155',
    bgBottom: '#111827',
    accentGlowA: '#94a3b8',
    accentGlowB: '#60a5fa',
    floorColor: '#1e293b',
    floorRoughness: 0.68,
    floorMetalness: 0.05,
    showRain: false,
    showGrid: true,
    exposure: 1.0,
  },
  golden_editorial: {
    label: 'Golden Editorial',
    keyDir: [0.72, 0.56, 0.62],
    keyColor: '#fff4e0',
    keyIntensity: 1.38,
    fillDir: [-0.6, 0.28, 0.5],
    fillColor: '#e9d5ff',
    fillIntensity: 0.58,
    rimDir: [-0.55, 0.42, -0.76],
    rimColor: '#fdba74',
    rimIntensity: 1.15,
    hemiSky: '#fef3e2',
    hemiGround: '#3b1d2a',
    hemiIntensity: 0.52,
    bgTop: '#1c1218',
    bgMid: '#3b1d2a',
    bgBottom: '#120a0e',
    accentGlowA: '#f59e0b',
    accentGlowB: '#f43f5e',
    floorColor: '#1f1116',
    floorRoughness: 0.48,
    floorMetalness: 0.14,
    showRain: false,
    showGrid: false,
    exposure: 1.05,
  },
  graphic_shadow: {
    label: 'Graphic Shadow',
    keyDir: [0.82, 0.45, 0.35],
    keyColor: '#ffffff',
    keyIntensity: 1.85,
    fillDir: [-0.8, 0.1, 0.2],
    fillColor: '#111827',
    fillIntensity: 0.22,
    rimDir: [-0.35, 0.4, -0.85],
    rimColor: '#ff2e58',
    rimIntensity: 1.7,
    hemiSky: '#18181b',
    hemiGround: '#000000',
    hemiIntensity: 0.28,
    bgTop: '#050507',
    bgMid: '#111116',
    bgBottom: '#020203',
    accentGlowA: '#ff2e58',
    accentGlowB: '#27272a',
    floorColor: '#070709',
    floorRoughness: 0.4,
    floorMetalness: 0.18,
    showRain: false,
    showGrid: false,
    exposure: 1.02,
  },
  clay_studio: {
    label: 'Clay Studio',
    keyDir: [0.5, 0.85, 0.62],
    keyColor: '#f8fafc',
    keyIntensity: 1.25,
    fillDir: [-0.65, 0.4, 0.45],
    fillColor: '#cbd5e1',
    fillIntensity: 0.8,
    rimDir: [-0.25, 0.65, -0.85],
    rimColor: '#f1f5f9',
    rimIntensity: 0.65,
    hemiSky: '#f1f5f9',
    hemiGround: '#64748b',
    hemiIntensity: 0.78,
    bgTop: '#cbd5e1',
    bgMid: '#94a3b8',
    bgBottom: '#64748b',
    accentGlowA: '#f8fafc',
    accentGlowB: '#94a3b8',
    floorColor: '#64748b',
    floorRoughness: 0.88,
    floorMetalness: 0.0,
    showRain: false,
    showGrid: true,
    exposure: 0.96,
  },
};

export const PROCEDURAL_PATTERN_GLSL = /* glsl */ `
float cdHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float cdNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = cdHash21(i);
  float b = cdHash21(i + vec2(1.0, 0.0));
  float c = cdHash21(i + vec2(0.0, 1.0));
  float d = cdHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float cdFbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amp * cdNoise(p);
    p *= 2.03;
    amp *= 0.5;
  }
  return value;
}

float bayer4x4(vec2 fragPos) {
  vec2 p = mod(floor(fragPos), 4.0);
  int x = int(p.x);
  int y = int(p.y);
  int idx = x + y * 4;
  float t = 0.0;
  if (idx == 0) t = 0.0;
  else if (idx == 1) t = 8.0;
  else if (idx == 2) t = 2.0;
  else if (idx == 3) t = 10.0;
  else if (idx == 4) t = 12.0;
  else if (idx == 5) t = 4.0;
  else if (idx == 6) t = 14.0;
  else if (idx == 7) t = 6.0;
  else if (idx == 8) t = 3.0;
  else if (idx == 9) t = 11.0;
  else if (idx == 10) t = 1.0;
  else if (idx == 11) t = 9.0;
  else if (idx == 12) t = 15.0;
  else if (idx == 13) t = 7.0;
  else if (idx == 14) t = 13.0;
  else t = 5.0;
  return (t + 0.5) / 16.0;
}

float patternZebra(vec3 pos, vec2 uv, float scale) {
  float warp = sin(pos.x * scale * 0.7 + uv.y * scale * 0.5) * 0.65;
  float s = sin((pos.y * scale + warp * 2.2) * 3.14159);
  return 1.0 - smoothstep(-0.18, 0.18, s);
}

float patternHalftone(vec2 uv, float scale) {
  vec2 g = fract(uv * scale) - 0.5;
  float d = length(g);
  return 1.0 - smoothstep(0.22, 0.30, d);
}

float patternCrosshatch(vec2 uv, float scale) {
  vec2 q = uv * scale * 2.4;
  float a = abs(fract(q.x + q.y) - 0.5);
  float b = abs(fract(q.x - q.y) - 0.5);
  float la = 1.0 - smoothstep(0.05, 0.11, a);
  float lb = 1.0 - smoothstep(0.05, 0.11, b);
  return max(la, lb * 0.75);
}

float patternCyberHex(vec2 uv, float scale) {
  vec2 p = uv * scale * 0.9;
  const vec2 k = vec2(1.0, 1.7320508);
  vec2 h = k * 0.5;
  vec2 a = mod(p, k) - h;
  vec2 b = mod(p - h, k) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float d = max(abs(gv.x) * 0.866025 + abs(gv.y) * 0.5, abs(gv.y));
  return smoothstep(0.41, 0.48, d);
}

float patternMarble(vec3 pos, vec2 uv, float scale) {
  vec2 p = uv * scale * 0.35 + pos.xy * 0.8;
  float n = cdFbm(p);
  float v = abs(sin((p.x * 2.2 + p.y * 1.4 + n * 4.0) * 3.14159));
  return 1.0 - smoothstep(0.04, 0.24, v);
}

float patternGradientBand(vec3 pos, vec3 N, float scale) {
  float h = clamp(pos.y * 0.5 + 0.5 + N.y * 0.12, 0.0, 1.0);
  float bands = max(2.0, floor(scale * 0.45));
  return floor(h * bands) / bands;
}

vec3 applyProceduralPattern(
  vec3 albedo,
  vec3 pos,
  vec3 N,
  vec2 uv,
  int patternId,
  vec3 patternColor,
  float scale,
  float strength
) {
  if (patternId <= 0 || strength <= 0.001) {
    return albedo;
  }
  float mask = 0.0;
  if (patternId == 1) {
    mask = patternZebra(pos, uv, scale);
  } else if (patternId == 2) {
    mask = patternHalftone(uv, scale);
  } else if (patternId == 3) {
    mask = patternCrosshatch(uv, scale);
  } else if (patternId == 4) {
    mask = patternCyberHex(uv, scale);
  } else if (patternId == 5) {
    mask = patternMarble(pos, uv, scale);
  } else if (patternId == 6) {
    mask = patternGradientBand(pos, N, scale);
  }
  return mix(albedo, patternColor, clamp(mask * strength, 0.0, 1.0));
}
`;

const PRESET_TO_INT: Record<ShaderPresetId, number> = {
  noir_porcelain: 0,
  ink_crosshatch: 1,
  anime_cel: 2,
  retro_ps1: 3,
  graphic_shadow: 4,
  clay_sculpt: 5,
};

const PATTERN_TO_INT: Record<ProceduralPatternId, number> = {
  none: 0,
  zebra_stripes: 1,
  halftone_dots: 2,
  crosshatch: 3,
  cyber_hex: 4,
  marble_veins: 5,
  gradient_band: 6,
};

function buildVertexShader(skinned: boolean): string {
  const skinPars = skinned ? '#include <skinning_pars_vertex>' : '';
  const skinNormal = skinned
    ? `#include <skinbase_vertex>
       #include <skinnormal_vertex>`
    : '';
  const skinVertex = skinned ? '#include <skinning_vertex>' : '';

  return /* glsl */ `
#include <common>
${skinPars}

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec3 vLocalPos;

void main() {
  vUv = uv;
  vLocalPos = position;

  #include <beginnormal_vertex>
  ${skinNormal}

  #include <begin_vertex>
  ${skinVertex}

  vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);

  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;
}

const PART_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uBaseColor;
uniform vec3 uSecondaryColor;
uniform vec3 uPatternColor;
uniform vec3 uRimColor;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform float uKeyIntensity;
uniform vec3 uFillDir;
uniform vec3 uFillColor;
uniform float uFillIntensity;
uniform vec3 uRimDir;
uniform vec3 uRimLightColor;
uniform float uRimLightIntensity;
uniform vec3 uHemiSky;
uniform vec3 uHemiGround;
uniform float uHemiIntensity;

uniform int uPreset;
uniform int uPattern;
uniform float uClayMode;
uniform float uPatternScale;
uniform float uPatternStrength;
uniform float uOutlineStrength;
uniform float uDitherStrength;
uniform float uRimIntensity;
uniform float uRoughness;
uniform float uToonBands;
uniform float uIsHair;
uniform float uWaveBands;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec3 vLocalPos;

${PROCEDURAL_PATTERN_GLSL}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uKeyDir);
  vec3 LF = normalize(uFillDir);
  vec3 LR = normalize(uRimDir);
  vec3 H = normalize(L + V);

  float ndl = dot(N, L) * 0.5 + 0.5;
  float ndlRaw = max(dot(N, L), 0.0);
  float fillRaw = max(dot(N, LF), 0.0);
  float ndv = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - ndv, 3.0);
  float rimAlign = smoothstep(0.15, 0.9, max(dot(N, LR), 0.0) * 0.6 + fresnel * 0.85);

  float hemi = N.y * 0.5 + 0.5;
  vec3 ambient = mix(uHemiGround, uHemiSky, hemi) * uHemiIntensity;

  vec3 base = uBaseColor;
  if (uIsHair > 0.5) {
    base = mix(uBaseColor, uSecondaryColor, 0.16 * smoothstep(0.1, 0.9, vUv.y));
  }
  base = applyProceduralPattern(
    base,
    vLocalPos,
    N,
    vUv,
    uPattern,
    uPatternColor,
    uPatternScale,
    uPatternStrength
  );

  float bands = max(2.0, floor(uToonBands + 0.5));
  float specPower = mix(96.0, 10.0, clamp(uRoughness, 0.1, 0.95));
  float spec = pow(max(dot(N, H), 0.0), specPower);
  vec3 rimTint = mix(uRimLightColor, uRimColor, 0.72);
  float rimAmt = rimAlign * uRimIntensity * uRimLightIntensity;

  vec3 color = base;

  vec3 keyTint = mix(vec3(1.0), uKeyColor, 0.35);
  float keyBoost = clamp(0.68 + 0.26 * uKeyIntensity, 0.72, 1.18);

  int effectivePreset = uClayMode > 0.5 ? 5 : uPreset;
  if (effectivePreset == 0) {
    // noir_porcelain
    float shade = smoothstep(0.18, 0.82, ndl);
    vec3 shadowTint = mix(vec3(0.06, 0.06, 0.16), base * 0.32, 0.48);
    color = mix(shadowTint, base * keyTint * keyBoost, shade);
    color += base * uFillColor * fillRaw * uFillIntensity * 0.28;
    color += ambient * base * 0.30;
    color += vec3(0.86, 0.94, 1.0) * spec * (1.0 - uRoughness * 0.70) * 0.38;
    color += rimTint * fresnel * rimAmt * 0.58;
  } else if (effectivePreset == 1) {
    // ink_crosshatch (clean lit ivory + crisp diagonal ink hatching inside shadows!)
    float cel = smoothstep(0.36, 0.44, ndl);
    float hatch = patternCrosshatch(gl_FragCoord.xy / 8.5, 1.0);
    float shadowMask = 1.0 - smoothstep(0.18, 0.48, ndl);
    vec3 shadowCol = mix(base * vec3(0.56, 0.50, 0.60), base * 0.42, 0.35);
    color = mix(shadowCol, base * keyTint * 1.05, cel);
    color = mix(color, vec3(0.04, 0.04, 0.07), hatch * shadowMask * 0.68);
    color += rimTint * smoothstep(0.58, 0.84, fresnel) * rimAmt * 0.38;
  } else if (effectivePreset == 2) {
    // anime_cel (luminous pale ivory + soft rose-cool shadow band like portrait.png!)
    float cel = smoothstep(0.42, 0.49, ndl);
    vec3 coolShadow = base * vec3(0.80, 0.72, 0.78);
    vec3 litBase = mix(base, vec3(0.98, 0.95, 0.93), 0.18) * keyTint * 1.04;
    color = mix(coolShadow, litBase, cel);
    color += rimTint * smoothstep(0.66, 0.86, fresnel) * rimAmt * 0.28;
    color += vec3(1.0, 0.99, 0.97) * smoothstep(0.58, 0.66, spec) * 0.18;
  } else if (effectivePreset == 3) {
    // retro_ps1
    float q = floor(ndl * max(2.0, bands)) / max(2.0, bands);
    vec3 lit = base * (ambient * 0.55 + keyTint * keyBoost * (0.25 + 0.75 * q) + uFillColor * fillRaw * uFillIntensity * 0.22);
    lit += rimTint * fresnel * rimAmt * 0.24;
    float levels = 14.0;
    float bayer = (bayer4x4(gl_FragCoord.xy) - 0.5) * (0.06 + uDitherStrength * 0.20);
    color = floor((lit + bayer) * levels + 0.5) / levels;
  } else if (effectivePreset == 4) {
    // graphic_shadow
    float cut = step(0.46, ndlRaw + fillRaw * 0.18);
    color = mix(vec3(0.03, 0.03, 0.05), base * keyTint * 1.08, cut);
    color += rimTint * smoothstep(0.54, 0.72, fresnel) * rimAmt * 1.05;
  } else {
    // clay_sculpt (non-destructive uClayMode override preserves uPreset & pattern!)
    float lambert = ndlRaw * uKeyIntensity * 0.62 + fillRaw * uFillIntensity * 0.28;
    color = mix(vec3(0.60, 0.61, 0.64), base, uClayMode > 0.5 ? 0.0 : 0.22) * (ambient * 0.65 + lambert * keyTint);
    color += vec3(0.95) * fresnel * 0.12;
  }

  // Soft horizontal anime angel-ring highlight for hair (no vertical laser seam!)
  if (uIsHair > 0.5 && uClayMode < 0.5) {
    float bandY = vUv.y;
    float ringA = exp(-pow((bandY - 0.34) / 0.10, 2.0));
    float ringB = exp(-pow((bandY - 0.56) / 0.07, 2.0)) * 0.45;
    float viewSheen = pow(max(0.0, dot(normalize(N + vec3(0.0, 0.35, 0.0)), H)), 6.0);
    float waveMask = mix(1.0, 0.78 + 0.22 * sin(vUv.x * 24.0 + vUv.y * 6.0), uWaveBands);
    color += mix(uSecondaryColor, vec3(0.82, 0.92, 1.0), 0.35) * (ringA + ringB) * viewSheen * waveMask * 0.36;
  }

  // Optional Bayer 4x4 dithering across any preset
  if (uDitherStrength > 0.001 && effectivePreset != 3 && uClayMode < 0.5) {
    float b = bayer4x4(gl_FragCoord.xy) - 0.5;
    color += b * uDitherStrength * 0.09;
  }

  // Ink Fresnel contour outline
  if (uOutlineStrength > 0.001 && uClayMode < 0.5) {
    float edgeStart = mix(0.95, 0.62, clamp(uOutlineStrength, 0.0, 1.0));
    float contour = smoothstep(edgeStart, edgeStart + 0.16, 1.0 - ndv);
    color = mix(color, vec3(0.02, 0.02, 0.04), contour * clamp(uOutlineStrength * 1.25, 0.0, 1.0));
  }

  gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface CreatePartShaderOptions {
  baseColor: string;
  secondaryColor?: string;
  override: PartShaderOverride;
  lighting: StudioLightingConfig;
  skinned: boolean;
  isHair?: boolean;
  waveBands?: number;
}

export function createPartShaderMaterial(options: CreatePartShaderOptions): THREE.ShaderMaterial {
  const {
    baseColor,
    secondaryColor = '#7dd3fc',
    override,
    lighting,
    skinned,
    isHair = false,
    waveBands = 0.0,
  } = options;

  const uniforms: Record<string, THREE.IUniform> = {
    uBaseColor: { value: new THREE.Color(baseColor) },
    uSecondaryColor: { value: new THREE.Color(secondaryColor) },
    uPatternColor: { value: new THREE.Color(override.patternColor) },
    uRimColor: { value: new THREE.Color(override.rimColor) },
    uKeyDir: { value: new THREE.Vector3(...lighting.keyDir).normalize() },
    uKeyColor: { value: new THREE.Color(lighting.keyColor) },
    uKeyIntensity: { value: lighting.keyIntensity },
    uFillDir: { value: new THREE.Vector3(...lighting.fillDir).normalize() },
    uFillColor: { value: new THREE.Color(lighting.fillColor) },
    uFillIntensity: { value: lighting.fillIntensity },
    uRimDir: { value: new THREE.Vector3(...lighting.rimDir).normalize() },
    uRimLightColor: { value: new THREE.Color(lighting.rimColor) },
    uRimLightIntensity: { value: lighting.rimIntensity },
    uHemiSky: { value: new THREE.Color(lighting.hemiSky) },
    uHemiGround: { value: new THREE.Color(lighting.hemiGround) },
    uHemiIntensity: { value: lighting.hemiIntensity },
    uPreset: { value: PRESET_TO_INT[override.preset] },
    uPattern: { value: PATTERN_TO_INT[override.pattern] },
    uClayMode: { value: 0.0 },
    uPatternScale: { value: override.patternScale },
    uPatternStrength: { value: override.patternStrength },
    uOutlineStrength: { value: override.outlineStrength },
    uDitherStrength: { value: override.ditherStrength },
    uRimIntensity: { value: override.rimIntensity },
    uRoughness: { value: override.roughness },
    uToonBands: { value: override.toonBands },
    uIsHair: { value: isHair ? 1.0 : 0.0 },
    uWaveBands: { value: waveBands },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: buildVertexShader(skinned),
    fragmentShader: PART_FRAGMENT_SHADER,
    lights: false,
    toneMapped: true,
    transparent: false,
    depthWrite: true,
  });
}

export function syncPartShaderMaterial(
  mat: THREE.ShaderMaterial,
  override: PartShaderOverride,
  lighting: StudioLightingConfig,
  baseColor?: string,
): void {
  const u = mat.uniforms;
  if (baseColor !== undefined && u.uBaseColor) {
    (u.uBaseColor.value as THREE.Color).set(baseColor);
  }
  if (u.uPatternColor) (u.uPatternColor.value as THREE.Color).set(override.patternColor);
  if (u.uRimColor) (u.uRimColor.value as THREE.Color).set(override.rimColor);
  if (u.uKeyDir) (u.uKeyDir.value as THREE.Vector3).set(...lighting.keyDir).normalize();
  if (u.uKeyColor) (u.uKeyColor.value as THREE.Color).set(lighting.keyColor);
  if (u.uKeyIntensity) u.uKeyIntensity.value = lighting.keyIntensity;
  if (u.uFillDir) (u.uFillDir.value as THREE.Vector3).set(...lighting.fillDir).normalize();
  if (u.uFillColor) (u.uFillColor.value as THREE.Color).set(lighting.fillColor);
  if (u.uFillIntensity) u.uFillIntensity.value = lighting.fillIntensity;
  if (u.uRimDir) (u.uRimDir.value as THREE.Vector3).set(...lighting.rimDir).normalize();
  if (u.uRimLightColor) (u.uRimLightColor.value as THREE.Color).set(lighting.rimColor);
  if (u.uRimLightIntensity) u.uRimLightIntensity.value = lighting.rimIntensity;
  if (u.uHemiSky) (u.uHemiSky.value as THREE.Color).set(lighting.hemiSky);
  if (u.uHemiGround) (u.uHemiGround.value as THREE.Color).set(lighting.hemiGround);
  if (u.uHemiIntensity) u.uHemiIntensity.value = lighting.hemiIntensity;
  if (u.uPreset) u.uPreset.value = PRESET_TO_INT[override.preset];
  if (u.uPattern) u.uPattern.value = PATTERN_TO_INT[override.pattern];
  if (u.uPatternScale) u.uPatternScale.value = override.patternScale;
  if (u.uPatternStrength) u.uPatternStrength.value = override.patternStrength;
  if (u.uOutlineStrength) u.uOutlineStrength.value = override.outlineStrength;
  if (u.uDitherStrength) u.uDitherStrength.value = override.ditherStrength;
  if (u.uRimIntensity) u.uRimIntensity.value = override.rimIntensity;
  if (u.uRoughness) u.uRoughness.value = override.roughness;
  if (u.uToonBands) u.uToonBands.value = override.toonBands;
}

export function createStudioBackdropTexture(lighting: StudioLightingConfig): THREE.CanvasTexture {
  const width = 512;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0.0, lighting.bgTop);
    grad.addColorStop(0.55, lighting.bgMid);
    grad.addColorStop(1.0, lighting.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const glowA = ctx.createRadialGradient(
      width * 0.25,
      height * 0.36,
      10,
      width * 0.25,
      height * 0.36,
      width * 0.52,
    );
    glowA.addColorStop(0.0, lighting.accentGlowA);
    glowA.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = glowA;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    const glowB = ctx.createRadialGradient(
      width * 0.78,
      height * 0.58,
      10,
      width * 0.78,
      height * 0.58,
      width * 0.48,
    );
    glowB.addColorStop(0.0, lighting.accentGlowB);
    glowB.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = glowB;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    if (lighting.showRain) {
      ctx.save();
      ctx.strokeStyle = 'rgba(200, 232, 255, 0.11)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 64; i++) {
        const seed = (i * 9301 + 49297) % 233280;
        const x = (seed / 233280) * width;
        const ySeed = (seed * 7 + i * 131) % 233280;
        const y = (ySeed / 233280) * height;
        const len = 24 + (i % 5) * 14;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - len * 0.12, y + len);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
