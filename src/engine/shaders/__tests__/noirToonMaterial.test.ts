import { describe, expect, it } from 'vitest';
import { MaterialStyleSchema } from '../../schema/characterSchema';
import {
  BODY_MOTIF_MODE_ID,
  createBodyMotifShader,
  createHairStudyShader,
  createStylizedMaterialBundle,
  DEFAULT_MATERIAL_ENHANCEMENTS,
  MATERIAL_PRESETS,
  RECOMMENDED_MATERIAL_ENHANCEMENTS,
  setShaderEnhancements,
  setShaderSurfaceClass,
  syncCustomShaderFromBundle,
  type BodyMotifKind,
} from '../noirToonMaterial';

describe('noirToonMaterial 10B material and selective outline controls', () => {
  const baseCfg = MaterialStyleSchema.parse(MATERIAL_PRESETS.noir_ps1);

  it('keeps default shader output unchanged when enhancements are omitted', () => {
    const bundle = createStylizedMaterialBundle(baseCfg);
    for (const mat of [bundle.primary, bundle.secondary, bundle.accent]) {
      expect(mat.uniforms.uSurfaceClass.value).toBe(0);
      expect(mat.uniforms.uWarmSkinShadow.value).toBe(0);
      expect(mat.uniforms.uDarkClothReadability.value).toBe(0);
    }
    expect(bundle.outline.uniforms.uSelectiveOutlines.value).toBe(0);
    expect(bundle.outline.uniforms.uOutlineRoleScale.value).toBe(1);
    expect(bundle.outline.uniforms.uOutlineTintMix.value).toBe(0);
    expect(bundle.outlineSkin.uniforms.uSelectiveOutlines.value).toBe(0);
    expect(bundle.outlineSkin.uniforms.uOutlineRoleScale.value).toBeCloseTo(0.44);
    expect(bundle.outlineSkin.uniforms.uOutlineTintMix.value).toBe(0);
    expect(bundle.outlineSkin.uniforms.uOutlineWidth.value).toBe(
      bundle.outline.uniforms.uOutlineWidth.value,
    );
    bundle.dispose();
  });

  it('applies independent and combined enhancements via createStylizedMaterialBundle and setEnhancements', () => {
    const bundle = createStylizedMaterialBundle(baseCfg, { warmSkinShadow: 1 });
    expect(bundle.primary.uniforms.uWarmSkinShadow.value).toBe(1);
    expect(bundle.primary.uniforms.uDarkClothReadability.value).toBe(0);
    expect(bundle.outlineSkin.uniforms.uSelectiveOutlines.value).toBe(0);
    expect(bundle.outlineSkin.uniforms.uOutlineTintMix.value).toBe(0);

    bundle.setEnhancements({ darkClothReadability: 0.75, selectiveOutlines: 1 });
    expect(bundle.primary.uniforms.uWarmSkinShadow.value).toBe(0);
    expect(bundle.secondary.uniforms.uDarkClothReadability.value).toBeCloseTo(0.75);
    expect(bundle.outline.uniforms.uSelectiveOutlines.value).toBe(1);
    expect(bundle.outline.uniforms.uOutlineTintMix.value).toBe(0);
    expect(bundle.outlineSkin.uniforms.uSelectiveOutlines.value).toBe(1);
    expect(bundle.outlineSkin.uniforms.uOutlineTintMix.value).toBeCloseTo(0.55);

    bundle.setEnhancements(RECOMMENDED_MATERIAL_ENHANCEMENTS);
    expect(bundle.primary.uniforms.uWarmSkinShadow.value).toBe(1);
    expect(bundle.secondary.uniforms.uDarkClothReadability.value).toBe(1);
    expect(bundle.outlineSkin.uniforms.uSelectiveOutlines.value).toBe(1);

    bundle.setEnhancements(DEFAULT_MATERIAL_ENHANCEMENTS);
    expect(bundle.primary.uniforms.uWarmSkinShadow.value).toBe(0);
    expect(bundle.secondary.uniforms.uDarkClothReadability.value).toBe(0);
    expect(bundle.outlineSkin.uniforms.uSelectiveOutlines.value).toBe(0);
    expect(bundle.outlineSkin.uniforms.uOutlineTintMix.value).toBe(0);
    bundle.dispose();
  });

  it('maps surface classes cleanly via setShaderSurfaceClass', () => {
    const bundle = createStylizedMaterialBundle(baseCfg);
    setShaderSurfaceClass(bundle.primary, 'skin');
    expect(bundle.primary.uniforms.uSurfaceClass.value).toBe(1);
    setShaderSurfaceClass(bundle.secondary, 'dark_cloth');
    expect(bundle.secondary.uniforms.uSurfaceClass.value).toBe(2);
    setShaderSurfaceClass(bundle.accent, 'hair');
    expect(bundle.accent.uniforms.uSurfaceClass.value).toBe(3);
    setShaderSurfaceClass(bundle.accent, 'accent');
    expect(bundle.accent.uniforms.uSurfaceClass.value).toBe(4);
    setShaderSurfaceClass(bundle.primary, 'default');
    expect(bundle.primary.uniforms.uSurfaceClass.value).toBe(0);
    bundle.dispose();
  });

  it('configures createBodyMotifShader and syncs lighting and enhancements from bundle', () => {
    const bundle = createStylizedMaterialBundle(baseCfg, RECOMMENDED_MATERIAL_ENHANCEMENTS);
    bundle.update(baseCfg, 'sunlit_field');
    const custom = createBodyMotifShader(
      {
        kind: 'stripe',
        valueA: '#1b1d2a',
        valueB: '#5c182c',
        scale: 12,
        surfaceClass: 'dark_cloth',
      },
      baseCfg,
      'dusk_arena',
    );
    expect(custom.uniforms.uSurfaceClass.value).toBe(2);
    expect(custom.uniforms.uDarkClothReadability.value).toBe(0);

    syncCustomShaderFromBundle(custom, bundle.primary);
    expect(custom.uniforms.uDarkClothReadability.value).toBe(1);
    expect(custom.uniforms.uWarmSkinShadow.value).toBe(1);
    expect(custom.uniforms.uKeyIntensity.value).toBe(bundle.primary.uniforms.uKeyIntensity.value);
    expect(custom.uniforms.uLightDir.value.equals(bundle.primary.uniforms.uLightDir.value)).toBe(true);

    setShaderEnhancements(custom, { darkClothReadability: 2.5, warmSkinShadow: -1 });
    expect(custom.uniforms.uDarkClothReadability.value).toBe(1);
    expect(custom.uniforms.uWarmSkinShadow.value).toBe(0);

    custom.dispose();
    bundle.dispose();
  });

  it('resets cleanly in neutral_clay and restores cleanly on exit even with enhancements active', () => {
    const bundle = createStylizedMaterialBundle(baseCfg, RECOMMENDED_MATERIAL_ENHANCEMENTS);
    bundle.update(baseCfg, 'neutral_clay');

    expect(bundle.primary.uniforms.uClayMode.value).toBe(1);
    expect(bundle.secondary.uniforms.uClayMode.value).toBe(1);
    expect(bundle.primary.uniforms.uToonBands.value).toBe(5);
    expect(bundle.primary.uniforms.uRimIntensity.value).toBe(0.06);
    expect(bundle.outline.uniforms.uOutlineWidth.value).toBe(0);
    expect(bundle.outlineSkin.uniforms.uOutlineWidth.value).toBe(0);

    bundle.update(baseCfg, 'dusk_arena');
    expect(bundle.primary.uniforms.uClayMode.value).toBe(0);
    expect(bundle.primary.uniforms.uToonBands.value).toBe(baseCfg.toonBands);
    expect(bundle.primary.uniforms.uRimIntensity.value).toBe(baseCfg.rimIntensity);
    expect(bundle.outline.uniforms.uOutlineWidth.value).toBeCloseTo(baseCfg.outlineWidth * 0.45);
    expect(bundle.outlineSkin.uniforms.uOutlineWidth.value).toBeCloseTo(baseCfg.outlineWidth * 0.45);
    bundle.dispose();
  });

  it('keeps Painterly Anime mode guarded and outline-free with valid uniforms', () => {
    const painterlyCfg = MaterialStyleSchema.parse({
      ...MATERIAL_PRESETS.painterly_anime,
      preset: 'painterly_anime',
    });
    const bundle = createStylizedMaterialBundle(painterlyCfg, RECOMMENDED_MATERIAL_ENHANCEMENTS);
    bundle.update(painterlyCfg, 'sunlit_field');

    expect(bundle.primary.uniforms.uPainterlyMode.value).toBe(1);
    expect(bundle.outline.uniforms.uOutlineWidth.value).toBe(0);
    expect(bundle.outlineSkin.uniforms.uOutlineWidth.value).toBe(0);
    for (const [k, u] of Object.entries(bundle.primary.uniforms)) {
      if (typeof u.value === 'number') {
        expect(Number.isFinite(u.value), `uniform ${k}`).toBe(true);
      }
    }

    const frag = bundle.primary.fragmentShader;
    expect(frag).toContain('uniform float uSurfaceClass;');
    expect(frag).toContain('uniform float uWarmSkinShadow;');
    expect(frag).toContain('uniform float uDarkClothReadability;');
    expect(frag).toContain('if (uClayMode < 0.5 && uPainterlyMode < 0.5)');

    const outVert = bundle.outlineSkin.vertexShader;
    const outFrag = bundle.outlineSkin.fragmentShader;
    expect(outVert).toContain('uniform float uSelectiveOutlines;');
    expect(outVert).toContain('uniform float uOutlineRoleScale;');
    expect(outFrag).toContain('uniform vec3 uOutlineTintColor;');
    expect(outFrag).toContain('uniform float uOutlineTintMix;');

    bundle.dispose();
  });

  it('defaults createHairStudyShader 11B enhancements to zero and accepts opt-in values while preserving clay reset', () => {
    const base = createHairStudyShader();
    expect(base.uniforms.uHairRootDarkening.value).toBe(0);
    expect(base.uniforms.uHairAnisoHighlight.value).toBe(0);
    expect(base.vertexShader).toContain('attribute vec3 hairTangent;');
    expect(base.fragmentShader).toContain('uniform float uHairRootDarkening;');
    expect(base.fragmentShader).toContain('uniform float uHairAnisoHighlight;');
    expect(base.fragmentShader).toContain('if (uClayMode > 0.5)');
    base.dispose();

    const optIn = createHairStudyShader({ rootDarkening: 1.5, anisotropicHighlight: 0.75 });
    expect(optIn.uniforms.uHairRootDarkening.value).toBe(1);
    expect(optIn.uniforms.uHairAnisoHighlight.value).toBeCloseTo(0.75);
    optIn.uniforms.uClayMode.value = 1;
    expect(optIn.uniforms.uClayMode.value).toBe(1);
    optIn.dispose();
  });

  it('supports opt-in referenceLighting while leaving legacy defaults unchanged', () => {
    const legacy = MaterialStyleSchema.parse(MATERIAL_PRESETS.noir_ps1);
    expect(legacy.referenceLighting).toBeUndefined();

    const legacyBundle = createStylizedMaterialBundle(legacy);
    expect(legacyBundle.primary.uniforms.uReferenceLighting.value).toBe(0);
    expect(legacyBundle.secondary.uniforms.uReferenceLighting.value).toBe(0);
    expect(legacyBundle.accent.uniforms.uReferenceLighting.value).toBe(0);

    const optInCfg = MaterialStyleSchema.parse({
      ...MATERIAL_PRESETS.noir_ps1,
      referenceLighting: true,
    });
    expect(optInCfg.referenceLighting).toBe(true);
    legacyBundle.update(optInCfg, 'sunlit_field');
    expect(legacyBundle.primary.uniforms.uReferenceLighting.value).toBe(1);
    expect(legacyBundle.secondary.uniforms.uReferenceLighting.value).toBe(1);
    expect(legacyBundle.accent.uniforms.uReferenceLighting.value).toBe(1);

    const hair = createHairStudyShader();
    syncCustomShaderFromBundle(hair, legacyBundle.primary);
    expect(hair.uniforms.uReferenceLighting.value).toBe(1);
    expect(hair.uniforms.uKeyIntensity.value).toBe(legacyBundle.primary.uniforms.uKeyIntensity.value);

    const motif = createBodyMotifShader(
      { kind: 'rose', valueA: '#1b1d2a', valueB: '#8f2438', scale: 4, surfaceClass: 'dark_cloth' },
      legacy,
      'dusk_arena',
    );
    syncCustomShaderFromBundle(motif, legacyBundle.primary);
    expect(motif.uniforms.uReferenceLighting.value).toBe(1);

    for (const mat of [legacyBundle.primary, hair, motif]) {
      for (const [key, uniform] of Object.entries(mat.uniforms)) {
        expect(uniform, `uniform ${key}`).toBeDefined();
        expect(uniform.value, `uniform ${key}.value`).not.toBeUndefined();
      }
    }

    motif.dispose();
    hair.dispose();
    legacyBundle.dispose();
  });

  it('maps all body motif modes cleanly', () => {
    const kinds: BodyMotifKind[] = [
      'solid',
      'diamond',
      'stripe',
      'hem_stripe',
      'cross_lacing',
      'rose',
      'buttons',
    ];
    kinds.forEach((kind, index) => {
      const mat = createBodyMotifShader(
        { kind, valueA: '#202430', valueB: '#c84b5c', scale: 6 },
        baseCfg,
        'sunlit_field',
      );
      expect(mat.uniforms.uMotifMode.value).toBe(BODY_MOTIF_MODE_ID[kind]);
      expect(mat.uniforms.uMotifMode.value).toBe(index);
      mat.dispose();
    });
  });

  it('uses scaled reference exposure, no dark-cloth base lift, and front UV orientation for motifs', () => {
    const optInCfg = MaterialStyleSchema.parse({
      ...MATERIAL_PRESETS.noir_ps1,
      referenceLighting: true,
    });
    const bundle = createStylizedMaterialBundle(optInCfg);
    const frag = bundle.primary.fragmentShader;
    expect(frag).toContain('vBodyUV.x - 0.17');
    expect(frag).toContain('vBodyUV.x - 0.33');
    expect(frag).toContain('vBodyUV.x - 0.25');
    expect(frag).toContain('smoothstep(0.035 - aa, 0.035 + aa, hemDist)');
    expect(frag).toContain('uKeyIntensity * mix(refWrap, refNdotl, 0.35) * 0.58');
    expect(frag).not.toContain('float lift = (1.0 - smoothstep(0.02, 0.22, clothLuma))');
    bundle.dispose();
  });
});
