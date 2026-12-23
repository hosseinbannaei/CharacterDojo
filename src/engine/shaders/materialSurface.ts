import type * as THREE from 'three';

export type SurfaceClass = 'default' | 'skin' | 'dark_cloth' | 'hair' | 'accent';

export const SURFACE_CLASS_ID: Record<SurfaceClass, number> = {
  default: 0,
  skin: 1,
  dark_cloth: 2,
  hair: 3,
  accent: 4,
};

export interface StylizedMaterialEnhancements {
  warmSkinShadow?: number;
  darkClothReadability?: number;
  selectiveOutlines?: number;
}

export const DEFAULT_MATERIAL_ENHANCEMENTS: Required<StylizedMaterialEnhancements> = {
  warmSkinShadow: 0,
  darkClothReadability: 0,
  selectiveOutlines: 0,
};

export const RECOMMENDED_MATERIAL_ENHANCEMENTS: Required<StylizedMaterialEnhancements> = {
  warmSkinShadow: 1,
  darkClothReadability: 1,
  selectiveOutlines: 1,
};

function clamp01(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function normalizeEnhancements(
  input?: StylizedMaterialEnhancements,
): Required<StylizedMaterialEnhancements> {
  if (!input) return { ...DEFAULT_MATERIAL_ENHANCEMENTS };
  return {
    warmSkinShadow: clamp01(input.warmSkinShadow),
    darkClothReadability: clamp01(input.darkClothReadability),
    selectiveOutlines: clamp01(input.selectiveOutlines),
  };
}

export function setShaderSurfaceClass(
  mat: THREE.ShaderMaterial,
  surfaceClass: SurfaceClass,
): void {
  if (mat.uniforms.uSurfaceClass) {
    mat.uniforms.uSurfaceClass.value = SURFACE_CLASS_ID[surfaceClass];
  }
}

export function setShaderEnhancements(
  mat: THREE.ShaderMaterial,
  enhancements?: StylizedMaterialEnhancements,
): void {
  const norm = normalizeEnhancements(enhancements);
  if (mat.uniforms.uWarmSkinShadow) {
    mat.uniforms.uWarmSkinShadow.value = norm.warmSkinShadow;
  }
  if (mat.uniforms.uDarkClothReadability) {
    mat.uniforms.uDarkClothReadability.value = norm.darkClothReadability;
  }
  if (mat.uniforms.uSelectiveOutlines) {
    mat.uniforms.uSelectiveOutlines.value = norm.selectiveOutlines;
  }
}

/**
 * Copies lighting, clay/painterly mode, toon bands, and material-enhancement
 * uniforms from a bundle's primary material onto a per-part custom shader.
 */
export function syncCustomShaderFromBundle(
  target: THREE.ShaderMaterial,
  primary: THREE.ShaderMaterial,
): void {
  const src = primary.uniforms;
  const dst = target.uniforms;
  if (dst.uLightDir && src.uLightDir) dst.uLightDir.value.copy(src.uLightDir.value);
  if (dst.uKeyColor && src.uKeyColor) dst.uKeyColor.value.copy(src.uKeyColor.value);
  if (dst.uKeyIntensity && src.uKeyIntensity) dst.uKeyIntensity.value = src.uKeyIntensity.value;
  if (dst.uHemiSky && src.uHemiSky) dst.uHemiSky.value.copy(src.uHemiSky.value);
  if (dst.uHemiGround && src.uHemiGround) dst.uHemiGround.value.copy(src.uHemiGround.value);
  if (dst.uHemiIntensity && src.uHemiIntensity) dst.uHemiIntensity.value = src.uHemiIntensity.value;
  if (dst.uRimBoost && src.uRimBoost) dst.uRimBoost.value = src.uRimBoost.value;
  if (dst.uClayMode && src.uClayMode) dst.uClayMode.value = src.uClayMode.value;
  if (dst.uPainterlyMode && src.uPainterlyMode) dst.uPainterlyMode.value = src.uPainterlyMode.value;
  if (dst.uToonBands && src.uToonBands) dst.uToonBands.value = src.uToonBands.value;
  if (dst.uWarmSkinShadow && src.uWarmSkinShadow) {
    dst.uWarmSkinShadow.value = src.uWarmSkinShadow.value;
  }
  if (dst.uDarkClothReadability && src.uDarkClothReadability) {
    dst.uDarkClothReadability.value = src.uDarkClothReadability.value;
  }
  if (dst.uReferenceLighting && src.uReferenceLighting) {
    dst.uReferenceLighting.value = src.uReferenceLighting.value;
  }
  if (dst.uPs1Snap && src.uPs1Snap) {
    dst.uPs1Snap.value = src.uPs1Snap.value;
  }
}
