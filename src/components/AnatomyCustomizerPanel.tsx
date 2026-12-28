import { PORTRAIT_MASK_DEFAULTS, portraitPresets } from '../engine/anatomy/anatomySchema';
import { useState } from 'react';
import type {
  AnatomyConfig,
  AnatomyHeadParams,
  PartShaderOverride,
  ProceduralPatternId,
  StudioLightingId,
} from '../engine/anatomy/anatomySchema';
import { resolveDetailTier } from '../engine/anatomy/anatomyLod';
import {
  PATTERN_PRESET_META,
  SHADER_PRESET_META,
  STUDIO_LIGHTING_PRESETS,
} from '../engine/anatomy/shaderLibrary';
import {
  GRAPHIC_LOOK_ORDER,
  GRAPHIC_LOOKS,
  resolveEffectiveLookControls,
} from '../engine/anatomy/graphicLooks';
import { useCharacterStore } from '../store/useCharacterStore';
import { FaceProportionsPanel, PortraitToolbar } from './FaceProportionsPanel';

type PanelTab = 'body' | 'head' | 'hair' | 'shaders' | 'studio' | 'outfit';
type ShaderPart = 'body' | 'head' | 'hair';

const TABS: ReadonlyArray<{ id: PanelTab; label: string }> = [
  { id: 'body', label: 'Body' },
  { id: 'head', label: 'Head' },
  { id: 'hair', label: 'Hair' },
  { id: 'shaders', label: 'Shaders' },
  { id: 'studio', label: 'Studio' },
  { id: 'outfit', label: 'Outfit' },
];

const POSES: ReadonlyArray<{ id: AnatomyConfig['pose']; label: string }> = [
  { id: 'vesper_cast', label: 'Vesper Cast' },
  { id: 'contrapposto', label: 'Contrapposto' },
  { id: 'rest', label: 'Rest' },
];

const HAIR_SOURCES: ReadonlyArray<{ id: AnatomyConfig['hair']['source']; label: string }> = [
  { id: 'hairmesh', label: 'HairMesh Bob' },
  { id: 'hairmesh_side', label: 'Side Bob' },
  { id: 'hairmesh_twins', label: 'Twin Tails' },
  { id: 'hairmesh_violet', label: 'Violet Twin Tails' },
  { id: 'shibu_cc0', label: 'Shibu CC0' },
  { id: 'procedural', label: 'Procedural' },
  { id: 'off', label: 'Off' },
];

const HEAD_SUBDIVS: ReadonlyArray<{ value: number; label: string }> = [
  { value: -1, label: 'Auto' },
  { value: 0, label: 'L0' },
  { value: 1, label: 'L1' },
  { value: 2, label: 'L2' },
];

const SHADER_PARTS: ReadonlyArray<{ id: ShaderPart; label: string }> = [
  { id: 'body', label: 'Body' },
  { id: 'head', label: 'Head' },
  { id: 'hair', label: 'Hair' },
];

const portraitFeatures = [
  ['Eye size', 'eye_scale_decr', 'eye_scale_incr'],
  ['Eye opening', 'eye_height_decr', 'eye_height_incr'],
  ['Eye spacing', 'eye_spacing_decr', 'eye_spacing_incr'],
  ['Nose width', 'nose_width_decr', 'nose_width_incr'],
  ['Nose depth', 'nose_depth_decr', 'nose_depth_incr'],
  ['Mouth width', 'mouth_width_decr', 'mouth_width_incr'],
  ['Cheekbones', 'cheek_bones_decr', 'cheek_bones_incr'],
  ['Jaw angle', 'jaw_angle_in', 'jaw_angle_out'],
  ['Chin width', 'chin_width_decr', 'chin_width_incr'],
] as const;

const DEFAULT_HEAD: AnatomyHeadParams = {
  mode: 'generic',
  subdivLevel: -1,
  feminine: 0.80,
  jawWidth: 0.96,
  chinWidth: 0.86,
  chinLength: 0.95,
  cheekbone: 0.99,
  noseScale: 0.86,
  browRidge: -0.34,
  lipFullness: 1.04,
  craniumWidth: 1.03,
  craniumDepth: 0.99,
  vLine: 0.72,
  faceSmooth: 0.85,
};

const DEFAULT_PART_SHADER: PartShaderOverride = {
  preset: 'noir_porcelain',
  pattern: 'none',
  patternColor: '#182032',
  patternScale: 10,
  patternStrength: 0.45,
  outlineStrength: 0.28,
  ditherStrength: 0.0,
  rimColor: '#67e8f9',
  rimIntensity: 1.2,
  roughness: 0.48,
  toonBands: 3,
};

interface SilhouettePreset {
  id: string;
  label: string;
  detailLevel: number;
  lowPolyFaceting: number;
  elongation: Partial<AnatomyConfig['elongation']>;
}

const SILHOUETTE_PRESETS: readonly SilhouettePreset[] = [
  {
    id: 'vesper',
    label: 'Vesper',
    detailLevel: 0.5,
    lowPolyFaceting: 0.22,
    elongation: {
      legElongation: 1.12,
      torsoElongation: 1.03,
      waistCincher: 0.84,
      hipFlare: 1.12,
      bustSculpt: 1.08,
      shoulderSculpt: 0.96,
      neckElongation: 1.08,
      neckSlim: 0.92,
      thighSculpt: 1.04,
      calfSculpt: 0.96,
      headScale: 0.94,
    },
  },
  {
    id: 'editorial',
    label: 'Editorial',
    detailLevel: 0.75,
    lowPolyFaceting: 0.08,
    elongation: {
      legElongation: 1.18,
      torsoElongation: 1.08,
      waistCincher: 0.88,
      hipFlare: 1.04,
      bustSculpt: 0.96,
      shoulderSculpt: 1.06,
      neckElongation: 1.14,
      neckSlim: 0.9,
      thighSculpt: 0.96,
      calfSculpt: 0.94,
      headScale: 0.9,
    },
  },
  {
    id: 'soft_doll',
    label: 'Soft Doll',
    detailLevel: 0.75,
    lowPolyFaceting: 0.0,
    elongation: {
      legElongation: 0.96,
      torsoElongation: 0.95,
      waistCincher: 0.86,
      hipFlare: 1.1,
      bustSculpt: 1.06,
      shoulderSculpt: 0.9,
      neckElongation: 0.98,
      neckSlim: 0.94,
      thighSculpt: 1.08,
      calfSculpt: 1.02,
      headScale: 1.12,
    },
  },
  {
    id: 'athletic',
    label: 'Athletic',
    detailLevel: 0.75,
    lowPolyFaceting: 0.05,
    elongation: {
      legElongation: 1.04,
      torsoElongation: 1.02,
      waistCincher: 0.98,
      hipFlare: 1.0,
      bustSculpt: 0.98,
      shoulderSculpt: 1.12,
      neckElongation: 1.0,
      neckSlim: 1.04,
      thighSculpt: 1.1,
      calfSculpt: 1.08,
      headScale: 0.98,
    },
  },
  {
    id: 'retro_low',
    label: 'Retro Low',
    detailLevel: 0.15,
    lowPolyFaceting: 0.82,
    elongation: {
      legElongation: 1.06,
      torsoElongation: 1.0,
      waistCincher: 0.9,
      hipFlare: 1.06,
      bustSculpt: 1.02,
      shoulderSculpt: 1.0,
      neckElongation: 1.0,
      neckSlim: 0.96,
      thighSculpt: 1.0,
      calfSculpt: 0.98,
      headScale: 1.02,
    },
  },
];

const LIGHTING_IDS: readonly StudioLightingId[] = [
  'midnight_noir',
  'sculpt_studio',
  'portrait_studio',
  'golden_editorial',
  'graphic_shadow',
  'clay_studio',
];

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  digits?: number;
  onChange: (value: number) => void;
}

function SliderRow({ label, value, min, max, step = 0.01, unit = '', digits, onChange }: SliderRowProps) {
  const formatted = digits !== undefined
    ? value.toFixed(digits)
    : Number.isInteger(step)
      ? value.toFixed(0)
      : value.toFixed(2);
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-300">{label}</span>
        <span className="font-mono text-[10px] text-cyan-200/90">
          {formatted}{unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-1 w-full cursor-pointer appearance-none rounded-full bg-slate-700/80 accent-cyan-300"
      />
    </label>
  );
}

interface ColorRowProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

function ColorRow({ label, value, onChange }: ColorRowProps) {
  return (
    <label className="flex items-center justify-between gap-2 text-[11px]">
      <span className="text-slate-300">{label}</span>
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[10px] uppercase text-slate-400">{value}</span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-5 w-7 cursor-pointer rounded border border-slate-600/80 bg-transparent p-0"
        />
      </div>
    </label>
  );
}

interface ToggleRowProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleRow({ label, checked, onChange }: ToggleRowProps) {
  return (
    <label className="flex cursor-pointer items-center justify-between text-[11px]">
      <span className="text-slate-200">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-800 accent-cyan-300"
      />
    </label>
  );
}

export function AnatomyCustomizerPanel() {
  const [activeTab, setActiveTab] = useState<PanelTab>('head');
  const [activePart, setActivePart] = useState<ShaderPart>('body');
  const project = useCharacterStore((s) => s.project);
  const commitAnatomy = useCharacterStore((s) => s.commitAnatomy);

  const anatomy = project.anatomy;
  if (!anatomy || !anatomy.enabled) return null;

  const head: AnatomyHeadParams = { ...DEFAULT_HEAD, ...(anatomy.head ?? {}) };
  const partShader: PartShaderOverride = {
    ...DEFAULT_PART_SHADER,
    ...(anatomy.partShaders?.[activePart] ?? {}),
  };

  const updateAnatomy = (nextAnatomy: AnatomyConfig) => {
    commitAnatomy(nextAnatomy, true);
  };

  const updateElongation = (patch: Partial<AnatomyConfig['elongation']>) => {
    updateAnatomy({
      ...anatomy,
      elongation: { ...anatomy.elongation, ...patch },
    });
  };

  const updateHead = (patch: Partial<AnatomyHeadParams>) => {
    updateAnatomy({
      ...anatomy,
      head: { ...head, ...patch },
    });
  };

  const updateSkin = (patch: Partial<AnatomyConfig['skin']>) => {
    updateAnatomy({
      ...anatomy,
      skin: { ...anatomy.skin, ...patch },
    });
  };

  const updateHair = (patch: Partial<AnatomyConfig['hair']>) => {
    updateAnatomy({
      ...anatomy,
      hair: { ...anatomy.hair, ...patch },
    });
  };

  const updatePartShader = (patch: Partial<PartShaderOverride>) => {
    updateAnatomy({
      ...anatomy,
      partShaders: {
        ...anatomy.partShaders,
        [activePart]: { ...partShader, ...patch },
      },
    });
  };

  const updateOutfit = (patch: Partial<AnatomyConfig['outfit']>) => {
    updateAnatomy({
      ...anatomy,
      outfit: { ...anatomy.outfit, ...patch },
    });
  };

  const applySilhouette = (preset: SilhouettePreset) => {
    updateAnatomy({
      ...anatomy,
      detailLevel: preset.detailLevel,
      lowPolyFaceting: preset.lowPolyFaceting,
      elongation: { ...anatomy.elongation, ...preset.elongation },
    });
  };

  return (
    <div className="aaa-glass w-full overflow-hidden rounded-xl text-slate-100">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-700/60 px-3 py-2.5">
        <div>
          <h3 className="text-xs font-semibold tracking-wide text-slate-100">Character Creator</h3>
          <p className="text-[10px] text-slate-400">Anatomy, head sculpt, groom &amp; shader studio</p>
        </div>
        <span className="aaa-kbd text-[9px] font-mono uppercase text-slate-300">AAA</span>
      </div>

      {/* Category Tab Bar */}
      <div className="grid grid-cols-6 gap-1 border-b border-slate-700/60 bg-slate-950/40 p-1.5">
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`aaa-pill justify-center px-1.5 py-1 text-[10px] ${
                active ? 'aaa-pill-active' : ''
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="space-y-4 p-3">
        {activeTab === 'body' && (
          <>
            <div className="space-y-2">
              <div className="aaa-section-title">Silhouette Presets</div>
              <div className="flex flex-wrap gap-1.5">
                {SILHOUETTE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applySilhouette(preset)}
                    className="aaa-pill px-2.5 py-1 text-[10px]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-800/80 pt-3">
              <div className="aaa-section-title">Pose</div>
              <div className="grid grid-cols-3 gap-1.5">
                {POSES.map((p) => {
                  const active = anatomy.pose === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => updateAnatomy({ ...anatomy, pose: p.id })}
                      className={`aaa-pill justify-center px-2 py-1 text-[10px] ${
                        active ? 'aaa-pill-active' : ''
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5 border-t border-slate-800/80 pt-3">
              <div className="flex items-center justify-between">
                <span className="aaa-section-title">Mesh Detail</span>
                <span className="font-mono text-[10px] text-cyan-300/90">
                  {resolveDetailTier(anatomy.detailLevel).label}
                </span>
              </div>
              <SliderRow
                label="Detail / LOD Level"
                value={anatomy.detailLevel}
                min={0}
                max={1}
                step={0.01}
                onChange={(detailLevel) => updateAnatomy({ ...anatomy, detailLevel })}
              />
              <SliderRow
                label="Low-Poly Faceting"
                value={anatomy.lowPolyFaceting}
                min={0}
                max={1}
                step={0.02}
                onChange={(lowPolyFaceting) => updateAnatomy({ ...anatomy, lowPolyFaceting })}
              />
            </div>

            <div className="space-y-2.5 border-t border-slate-800/80 pt-3">
              <div className="aaa-section-title">Elongation &amp; Proportions</div>
              <SliderRow
                label="Leg Elongation"
                value={anatomy.elongation.legElongation}
                min={0.8}
                max={1.35}
                onChange={(legElongation) => updateElongation({ legElongation })}
              />
              <SliderRow
                label="Torso Elongation"
                value={anatomy.elongation.torsoElongation}
                min={0.85}
                max={1.25}
                onChange={(torsoElongation) => updateElongation({ torsoElongation })}
              />
              <SliderRow
                label="Waist Cincher"
                value={anatomy.elongation.waistCincher}
                min={0.65}
                max={1.25}
                onChange={(waistCincher) => updateElongation({ waistCincher })}
              />
              <SliderRow
                label="Hip Flare"
                value={anatomy.elongation.hipFlare}
                min={0.8}
                max={1.35}
                onChange={(hipFlare) => updateElongation({ hipFlare })}
              />
              <SliderRow
                label="Bust Sculpt"
                value={anatomy.elongation.bustSculpt}
                min={0.75}
                max={1.4}
                onChange={(bustSculpt) => updateElongation({ bustSculpt })}
              />
              <SliderRow
                label="Shoulder Sculpt"
                value={anatomy.elongation.shoulderSculpt}
                min={0.8}
                max={1.25}
                onChange={(shoulderSculpt) => updateElongation({ shoulderSculpt })}
              />
              <SliderRow
                label="Neck Elongation"
                value={anatomy.elongation.neckElongation}
                min={0.8}
                max={1.35}
                onChange={(neckElongation) => updateElongation({ neckElongation })}
              />
              <SliderRow
                label="Neck Slim"
                value={anatomy.elongation.neckSlim}
                min={0.75}
                max={1.25}
                onChange={(neckSlim) => updateElongation({ neckSlim })}
              />
              <SliderRow
                label="Thigh Sculpt"
                value={anatomy.elongation.thighSculpt}
                min={0.75}
                max={1.3}
                onChange={(thighSculpt) => updateElongation({ thighSculpt })}
              />
              <SliderRow
                label="Calf Sculpt"
                value={anatomy.elongation.calfSculpt}
                min={0.75}
                max={1.3}
                onChange={(calfSculpt) => updateElongation({ calfSculpt })}
              />
              <SliderRow
                label="Head Scale"
                value={anatomy.elongation.headScale}
                min={0.75}
                max={1.3}
                onChange={(headScale) => updateElongation({ headScale })}
              />
            </div>
          </>
        )}

        {activeTab === 'head' && (
          <>
            <PortraitToolbar />
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="aaa-section-title">3D portrait · MPFB</div>
                {anatomy.portrait && (
                  <span className="rounded border border-cyan-500/40 bg-cyan-500/10 px-1.5 py-0.5 text-[9px] font-medium text-cyan-200">
                    {anatomy.portrait.mask ? 'Illustrated Mask' : 'Native 3D'}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {Object.values(portraitPresets).map(({ label, anime, toon }) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={anatomy.portrait?.anime === anime && anatomy.portrait?.toon === toon}
                    className={`aaa-pill justify-center ${anatomy.portrait?.anime === anime && anatomy.portrait.toon === toon ? 'aaa-pill-active' : ''}`}
                    onClick={() => updateAnatomy({
                      ...anatomy,
                      portrait: {
                        mask: anatomy.portrait?.mask ?? false,
                        maskTightness: anatomy.portrait?.maskTightness ?? PORTRAIT_MASK_DEFAULTS.tightness,
                        maskClearanceMm: anatomy.portrait?.maskClearanceMm ?? PORTRAIT_MASK_DEFAULTS.clearanceMm,
                        anime,
                        toon,
                      },
                    })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {anatomy.portrait && (
                <>
                  <SliderRow
                    label="Anime"
                    value={anatomy.portrait.anime}
                    min={0}
                    max={0.45}
                    onChange={(anime) => updateAnatomy({ ...anatomy, portrait: { ...anatomy.portrait!, anime } })}
                  />
                  <SliderRow
                    label="Toon eyes"
                    value={anatomy.portrait.toon}
                    min={0}
                    max={0.35}
                    onChange={(toon) => updateAnatomy({ ...anatomy, portrait: { ...anatomy.portrait!, toon } })}
                  />
                  <div className="space-y-1.5 border-t border-slate-800/80 pt-2.5">
                    <div className="aaa-section-title">Face Surface Mode</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        [false, 'Native 3D'],
                        [true, 'Illustrated Mask'],
                      ] as const).map(([mask, label]) => (
                        <button
                          key={label}
                          type="button"
                          aria-pressed={anatomy.portrait!.mask === mask}
                          className={`aaa-pill justify-center ${anatomy.portrait!.mask === mask ? 'aaa-pill-active' : ''}`}
                          onClick={() => updateAnatomy({
                            ...anatomy,
                            portrait: { ...anatomy.portrait!, mask },
                            dynamicFace: mask
                              ? {
                                  ...anatomy.dynamicFace,
                                  enabled: true,
                                  presetId: anatomy.dynamicFace?.presetId ?? 'vesper_comic',
                                  defaultExpression: anatomy.dynamicFace?.defaultExpression ?? 'neutral',
                                }
                              : anatomy.dynamicFace,
                          })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      {anatomy.portrait.mask
                        ? 'Illustrated Mask covers the 3D openings for DynamicFace artwork. Switch back to Native 3D anytime without losing settings.'
                        : 'Native 3D renders sculpted MPFB eyelids and 3D eyes. Switch to Illustrated Mask for 2D face styles and expressions.'}
                    </p>
                  </div>

                  {anatomy.portrait.mask && (
                    <div className="space-y-2 rounded-lg border border-cyan-500/25 bg-slate-950/50 p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="aaa-section-title">Mask Surface</span>
                        <button
                          type="button"
                          onClick={() => updateAnatomy({
                            ...anatomy,
                            portrait: {
                              ...anatomy.portrait!,
                              maskTightness: PORTRAIT_MASK_DEFAULTS.tightness,
                              maskClearanceMm: PORTRAIT_MASK_DEFAULTS.clearanceMm,
                            },
                          })}
                          className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800"
                        >
                          Reset Defaults
                        </button>
                      </div>
                      <div className="space-y-1">
                        <SliderRow
                          label="Mask Tightness"
                          value={anatomy.portrait.maskTightness ?? PORTRAIT_MASK_DEFAULTS.tightness}
                          min={0}
                          max={100}
                          step={1}
                          digits={0}
                          unit="%"
                          onChange={(maskTightness) => updateAnatomy({
                            ...anatomy,
                            portrait: { ...anatomy.portrait!, maskTightness },
                          })}
                        />
                        <div className="flex items-center justify-between text-[9px] text-slate-500">
                          <span>0% Smooth</span>
                          <span>50% Balanced</span>
                          <span>100% Skin-Tight</span>
                        </div>
                      </div>
                      <SliderRow
                        label="Surface Clearance"
                        value={anatomy.portrait.maskClearanceMm ?? PORTRAIT_MASK_DEFAULTS.clearanceMm}
                        min={0}
                        max={5}
                        step={0.1}
                        digits={1}
                        unit=" mm"
                        onChange={(maskClearanceMm) => updateAnatomy({
                          ...anatomy,
                          portrait: { ...anatomy.portrait!, maskClearanceMm },
                        })}
                      />
                    </div>
                  )}

                  <details className="space-y-2">
                    <summary className="cursor-pointer text-xs text-zinc-200">Fine-tune facial features</summary>
                    {portraitFeatures.map(([label, decrease, increase]) => (
                      <SliderRow
                        key={increase}
                        label={label}
                        value={(anatomy.morphs[increase] ?? 0) - (anatomy.morphs[decrease] ?? 0)}
                        min={-0.6}
                        max={0.6}
                        onChange={(value) => updateAnatomy({
                          ...anatomy,
                          morphs: {
                            ...anatomy.morphs,
                            [increase]: Math.max(0, value),
                            [decrease]: Math.max(0, -value),
                          },
                        })}
                      />
                    ))}
                    <p className="text-xs text-zinc-400">These adjustments carry across all four presets and mode switches.</p>
                  </details>
                  <button
                    type="button"
                    className="aaa-pill w-full justify-center"
                    onClick={() => updateAnatomy({ ...anatomy, portrait: undefined })}
                  >
                    Use legacy Blender head
                  </button>
                </>
              )}
            </div>
            {!anatomy.portrait && <>
            <FaceProportionsPanel
              head={head}
              onUpdateHead={updateHead}
            />

            <div className="space-y-2">
              <div className="aaa-section-title">Blender CC0 Head Mode</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['stylized', 'generic', 'planar'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => updateHead({ mode })}
                    className={`aaa-pill justify-center px-2 py-1 text-[10px] capitalize ${
                      head.mode === mode ? 'aaa-pill-active' : ''
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-800/80 pt-3">
              <div className="aaa-section-title">Head Subdiv</div>
              <div className="grid grid-cols-4 gap-1.5">
                {HEAD_SUBDIVS.map((sub) => (
                  <button
                    key={sub.value}
                    type="button"
                    onClick={() => updateHead({ subdivLevel: sub.value })}
                    className={`aaa-pill justify-center px-2 py-1 text-[10px] ${
                      head.subdivLevel === sub.value ? 'aaa-pill-active' : ''
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 border-t border-slate-800/80 pt-3">
              <div className="aaa-section-title">Head Shading</div>
              <div className="space-y-1">
                <SliderRow
                  label="Face Normal Style"
                  value={head.faceNormalSmooth ?? 0.42}
                  min={0}
                  max={1}
                  onChange={(faceNormalSmooth) => updateHead({ faceNormalSmooth })}
                />
                <div className="flex items-center justify-between text-[9px] text-slate-500">
                  <span>Sculpted 3D</span>
                  <span>Semi-Flat</span>
                  <span>Flat Graphic</span>
                </div>
              </div>
              <SliderRow
                label="Cheek Blush"
                value={head.cheekBlush ?? 0.28}
                min={0}
                max={1}
                onChange={(cheekBlush) => updateHead({ cheekBlush })}
              />
              <div className="space-y-1">
                <SliderRow
                  label="Comic Ink Shading"
                  value={head.comicShading ?? 0.38}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(comicShading) => updateHead({ comicShading })}
                />
                <div className="flex items-center justify-between text-[9px] text-slate-500">
                  <span>Soft 3D</span>
                  <span>Graphic</span>
                  <span>Comic Ink</span>
                </div>
              </div>
            </div>

            <details className="rounded-lg border border-slate-800/80 bg-slate-950/30 p-2">
              <summary className="cursor-pointer text-[10px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200">
                Legacy Broad Sliders (Compatibility)
              </summary>
              <div className="mt-2.5 space-y-2.5">
              <SliderRow
                label="Feminine"
                value={head.feminine}
                min={0}
                max={1}
                onChange={(feminine) => updateHead({ feminine })}
              />
              <SliderRow
                label="Jaw Width"
                value={head.jawWidth}
                min={0.75}
                max={1.25}
                onChange={(jawWidth) => updateHead({ jawWidth })}
              />
              <SliderRow
                label="Chin Width"
                value={head.chinWidth}
                min={0.65}
                max={1.3}
                onChange={(chinWidth) => updateHead({ chinWidth })}
              />
              <SliderRow
                label="Chin Length"
                value={head.chinLength}
                min={0.85}
                max={1.2}
                onChange={(chinLength) => updateHead({ chinLength })}
              />
              <SliderRow
                label="Cheekbone"
                value={head.cheekbone}
                min={0.75}
                max={1.3}
                onChange={(cheekbone) => updateHead({ cheekbone })}
              />
              <SliderRow
                label="Nose Scale"
                value={head.noseScale}
                min={0.7}
                max={1.35}
                onChange={(noseScale) => updateHead({ noseScale })}
              />
              <SliderRow
                label="Brow Ridge"
                value={head.browRidge}
                min={-0.5}
                max={1.0}
                onChange={(browRidge) => updateHead({ browRidge })}
              />
              <SliderRow
                label="Lip Fullness"
                value={head.lipFullness}
                min={0.6}
                max={1.5}
                onChange={(lipFullness) => updateHead({ lipFullness })}
              />
              <SliderRow
                label="Upper Lip Projection"
                value={head.upperLipVolume ?? 0}
                min={-1}
                max={1}
                onChange={(upperLipVolume) => updateHead({ upperLipVolume })}
              />
              <SliderRow
                label="Lower Lip Projection"
                value={head.lowerLipVolume ?? 0}
                min={-1}
                max={1}
                onChange={(lowerLipVolume) => updateHead({ lowerLipVolume })}
              />
              <SliderRow
                label="V-Line Taper"
                value={head.vLine ?? 0.72}
                min={0}
                max={1}
                onChange={(vLine) => updateHead({ vLine })}
              />
              <SliderRow
                label="Face Smooth"
                value={head.faceSmooth ?? 0.85}
                min={0}
                max={1}
                onChange={(faceSmooth) => updateHead({ faceSmooth })}
              />
              <SliderRow
                label="Cranium Width"
                value={head.craniumWidth}
                min={0.85}
                max={1.2}
                onChange={(craniumWidth) => updateHead({ craniumWidth })}
              />
              <SliderRow
                label="Cranium Depth"
                value={head.craniumDepth}
                min={0.85}
                max={1.2}
                onChange={(craniumDepth) => updateHead({ craniumDepth })}
              />
              </div>
            </details>

            </>}
            <div className="space-y-2 border-t border-slate-800/80 pt-3">
              <div className="aaa-section-title">
                {anatomy.portrait?.mask ? 'Skin Tone' : 'Skin, Lip & Iris'}
              </div>
              <ColorRow
                label="Base Skin Color"
                value={anatomy.skin.baseColor}
                onChange={(baseColor) => updateSkin({ baseColor })}
              />
              {!anatomy.portrait?.mask && (
                <>
                  <ColorRow
                    label="Lip Color"
                    value={anatomy.skin.lipColor}
                    onChange={(lipColor) => updateSkin({ lipColor })}
                  />
                  <ColorRow
                    label="Eye Iris Color"
                    value={anatomy.skin.eyeIrisColor}
                    onChange={(eyeIrisColor) => updateSkin({ eyeIrisColor })}
                  />
                </>
              )}
            </div>

            {!anatomy.portrait?.mask && (
              <div className="space-y-2.5 border-t border-slate-800/80 pt-3">
                <div className="aaa-section-title">Native 3D Expression &amp; Makeup</div>
                <SliderRow
                  label="Smile"
                  value={anatomy.skin.expressionSmile}
                  min={0}
                  max={1}
                  onChange={(expressionSmile) => updateSkin({ expressionSmile })}
                />
                <SliderRow
                  label="Eye Slit"
                  value={anatomy.skin.expressionSlit}
                  min={0}
                  max={1}
                  onChange={(expressionSlit) => updateSkin({ expressionSlit })}
                />
                <SliderRow
                  label="Brow Arch"
                  value={anatomy.skin.expressionBrowArch}
                  min={-1}
                  max={1}
                  onChange={(expressionBrowArch) => updateSkin({ expressionBrowArch })}
                />
                <SliderRow
                  label="Eyeliner Intensity"
                  value={anatomy.skin.eyelinerIntensity}
                  min={0}
                  max={1.5}
                  onChange={(eyelinerIntensity) => updateSkin({ eyelinerIntensity })}
                />
                <SliderRow
                  label="Lip Gloss"
                  value={anatomy.skin.lipGloss}
                  min={0}
                  max={1.5}
                  onChange={(lipGloss) => updateSkin({ lipGloss })}
                />
                <SliderRow
                  label="Eye Glow Intensity"
                  value={anatomy.skin.eyeGlowIntensity}
                  min={0}
                  max={3}
                  onChange={(eyeGlowIntensity) => updateSkin({ eyeGlowIntensity })}
                />
              </div>
            )}
          </>
        )}

        {activeTab === 'hair' && (
          <>
            <div className="space-y-2">
              <div className="aaa-section-title">Hair Source</div>
              <div className="grid grid-cols-2 gap-1.5">
                {HAIR_SOURCES.map((src) => (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => updateHair({ source: src.id, enabled: src.id !== 'off' })}
                    className={`aaa-pill justify-center px-2 py-1 text-[10px] ${
                      anatomy.hair.source === src.id ? 'aaa-pill-active' : ''
                    }`}
                  >
                    {src.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 border-t border-slate-800/80 pt-3">
              <div className="aaa-section-title">Groom</div>
              <SliderRow
                label="Length"
                value={anatomy.hair.length}
                min={0.55}
                max={1.5}
                onChange={(length) => updateHair({ length })}
              />
              <SliderRow
                label="Volume"
                value={anatomy.hair.volume}
                min={0.6}
                max={1.8}
                onChange={(volume) => updateHair({ volume })}
              />
              <SliderRow
                label="Wave Bands"
                value={anatomy.hair.waveBands}
                min={0}
                max={1}
                step={0.02}
                onChange={(waveBands) => updateHair({ waveBands })}
              />
              <SliderRow
                label="Curl Strength"
                value={anatomy.hair.curlStrength}
                min={0}
                max={1.8}
                onChange={(curlStrength) => updateHair({ curlStrength })}
              />
              <SliderRow
                label="Asymmetry"
                value={anatomy.hair.asymmetry}
                min={-1}
                max={1}
                onChange={(asymmetry) => updateHair({ asymmetry })}
              />
              <SliderRow
                label="Bangs Sweep"
                value={anatomy.hair.bangsSweep}
                min={-1}
                max={1}
                onChange={(bangsSweep) => updateHair({ bangsSweep })}
              />
              <SliderRow
                label="Gloss"
                value={anatomy.hair.gloss}
                min={0}
                max={1.5}
                onChange={(gloss) => updateHair({ gloss })}
              />
            </div>

            <div className="space-y-2 border-t border-slate-800/80 pt-3">
              <div className="aaa-section-title">Colors</div>
              <ColorRow
                label="Base Color"
                value={anatomy.hair.baseColor}
                onChange={(baseColor) => updateHair({ baseColor })}
              />
              <ColorRow
                label="Highlight Color"
                value={anatomy.hair.highlightColor}
                onChange={(highlightColor) => updateHair({ highlightColor })}
              />
              <ColorRow
                label="Secondary Highlight"
                value={anatomy.hair.secondaryHighlightColor}
                onChange={(secondaryHighlightColor) => updateHair({ secondaryHighlightColor })}
              />
            </div>
          </>
        )}

        {activeTab === 'shaders' && (
          <>
            <div className="space-y-2">
              <div className="aaa-section-title">Target Part</div>
              <div className="grid grid-cols-3 gap-1.5">
                {SHADER_PARTS.map((part) => (
                  <button
                    key={part.id}
                    type="button"
                    onClick={() => setActivePart(part.id)}
                    className={`aaa-pill justify-center px-2 py-1 text-[10px] ${
                      activePart === part.id ? 'aaa-pill-active' : ''
                    }`}
                  >
                    {part.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-800/80 pt-3">
              <div className="aaa-section-title">Shader Preset</div>
              <div className="flex flex-wrap gap-1.5">
                {SHADER_PRESET_META.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.description}
                    onClick={() => updatePartShader({ preset: preset.id })}
                    className={`aaa-pill px-2.5 py-1 text-[10px] ${
                      partShader.preset === preset.id ? 'aaa-pill-active' : ''
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 border-t border-slate-800/80 pt-3">
              <div className="aaa-section-title">Procedural Pattern</div>
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-300">Pattern</span>
                <select
                  value={partShader.pattern}
                  onChange={(e) =>
                    updatePartShader({ pattern: e.target.value as ProceduralPatternId })
                  }
                  className="w-full rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-[11px] text-slate-100 outline-none focus:border-cyan-300/60"
                >
                  {PATTERN_PRESET_META.map((pat) => (
                    <option key={pat.id} value={pat.id}>
                      {pat.label}
                    </option>
                  ))}
                </select>
              </label>
              <ColorRow
                label="Pattern Color"
                value={partShader.patternColor}
                onChange={(patternColor) => updatePartShader({ patternColor })}
              />
              <SliderRow
                label="Pattern Scale"
                value={partShader.patternScale}
                min={1}
                max={32}
                step={0.5}
                onChange={(patternScale) => updatePartShader({ patternScale })}
              />
              <SliderRow
                label="Pattern Strength"
                value={partShader.patternStrength}
                min={0}
                max={1}
                onChange={(patternStrength) => updatePartShader({ patternStrength })}
              />
            </div>

            <div className="space-y-2.5 border-t border-slate-800/80 pt-3">
              <div className="aaa-section-title">Shading &amp; Rim</div>
              <SliderRow
                label="Outline Strength"
                value={partShader.outlineStrength}
                min={0}
                max={1}
                onChange={(outlineStrength) => updatePartShader({ outlineStrength })}
              />
              <SliderRow
                label="Dither Strength"
                value={partShader.ditherStrength}
                min={0}
                max={1}
                onChange={(ditherStrength) => updatePartShader({ ditherStrength })}
              />
              <ColorRow
                label="Rim Color"
                value={partShader.rimColor}
                onChange={(rimColor) => updatePartShader({ rimColor })}
              />
              <SliderRow
                label="Rim Intensity"
                value={partShader.rimIntensity}
                min={0}
                max={2.5}
                onChange={(rimIntensity) => updatePartShader({ rimIntensity })}
              />
              <SliderRow
                label="Roughness"
                value={partShader.roughness}
                min={0.1}
                max={0.95}
                onChange={(roughness) => updatePartShader({ roughness })}
              />
              <SliderRow
                label="Toon Bands"
                value={partShader.toonBands}
                min={2}
                max={6}
                step={1}
                onChange={(toonBands) => updatePartShader({ toonBands })}
              />
            </div>
          </>
        )}

        {activeTab === 'studio' && (
          <>
            <div className="space-y-2 pb-3 border-b border-slate-800/80">
              <div className="flex items-center justify-between">
                <div className="aaa-section-title">Graphic Look (R1 / R3 / R4)</div>
                <button
                  type="button"
                  onClick={() => {
                    const look = anatomy.graphicLook ?? 'crimson_ink';
                    updateAnatomy({
                      ...anatomy,
                      lookControls: { ...GRAPHIC_LOOKS[look].controls },
                    });
                  }}
                  className="text-[10px] text-cyan-300 hover:underline"
                >
                  Reset Look
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {GRAPHIC_LOOK_ORDER.map((lookId) => {
                  const cfg = GRAPHIC_LOOKS[lookId];
                  const active = (anatomy.graphicLook ?? 'standard') === lookId;
                  return (
                    <button
                      key={lookId}
                      type="button"
                      aria-pressed={active}
                      title={cfg.description}
                      onClick={() =>
                        updateAnatomy({
                          ...anatomy,
                          graphicLook: lookId,
                          lookControls: { ...cfg.controls },
                        })
                      }
                      className={`aaa-pill justify-between px-2.5 py-1.5 text-[10px] ${
                        active ? 'aaa-pill-active' : ''
                      }`}
                    >
                      <span>{cfg.label}</span>
                      <span className="font-mono text-[9px] opacity-65">{cfg.reference}</span>
                    </button>
                  );
                })}
              </div>
              {(() => {
                const eff = resolveEffectiveLookControls(
                  anatomy.graphicLook ?? 'crimson_ink',
                  anatomy.lookControls,
                );
                const setCtrl = (patch: Partial<typeof eff>) =>
                  updateAnatomy({
                    ...anatomy,
                    lookControls: { ...eff, ...patch },
                  });
                return (
                  <div className="space-y-2 pt-1.5">
                    <SliderRow label="Face Simplify" value={eff.facePlaneSimplify} min={0} max={1} onChange={(v) => setCtrl({ facePlaneSimplify: v })} />
                    <SliderRow label="Band Threshold" value={eff.bandThreshold} min={-0.6} max={0.8} onChange={(v) => setCtrl({ bandThreshold: v })} />
                    <SliderRow label="Edge Sharpness" value={eff.edgeSharpness} min={0.005} max={0.3} step={0.005} onChange={(v) => setCtrl({ edgeSharpness: v })} />
                    <SliderRow label="Rim Amount" value={eff.rimAmount} min={0} max={2} onChange={(v) => setCtrl({ rimAmount: v })} />
                    <SliderRow label="Ink Density" value={eff.inkDensity} min={0} max={1.5} onChange={(v) => setCtrl({ inkDensity: v })} />
                    <ColorRow label="Shadow Tint" value={eff.shadowTint} onChange={(v) => setCtrl({ shadowTint: v })} />
                  </div>
                );
              })()}
            </div>

            <div className="space-y-2">
              <div className="aaa-section-title">Lighting Presets</div>
              <div className="grid grid-cols-1 gap-1.5">
                {LIGHTING_IDS.map((id) => {
                  const cfg = STUDIO_LIGHTING_PRESETS[id];
                  const active = anatomy.studioLighting === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => updateAnatomy({ ...anatomy, studioLighting: id })}
                      className={`aaa-pill w-full justify-between px-3 py-2 text-[11px] ${
                        active ? 'aaa-pill-active' : ''
                      }`}
                    >
                      <span>{cfg.label}</span>
                      <span className="font-mono text-[9px] uppercase opacity-70">
                        {cfg.keyColor}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5 border-t border-slate-800/80 pt-3">
              <div className="aaa-section-title">Atmosphere</div>
              <SliderRow
                label="Noir Mood"
                value={anatomy.noirMood}
                min={0}
                max={1}
                step={0.02}
                onChange={(noirMood) => updateAnatomy({ ...anatomy, noirMood })}
              />
              <ToggleRow
                label="Blood VFX"
                checked={anatomy.outfit.showBloodVfx}
                onChange={(showBloodVfx) => updateOutfit({ showBloodVfx })}
              />
            </div>
          </>
        )}

        {activeTab === 'outfit' && (
          <div className="space-y-2.5">
            <div className="aaa-section-title">Outfit &amp; Materials</div>
            <ToggleRow
              label="Outfit Enabled"
              checked={anatomy.outfit.enabled}
              onChange={(enabled) => updateOutfit({ enabled })}
            />
            <SliderRow
              label="Roughness"
              value={anatomy.outfit.roughness}
              min={0.05}
              max={0.6}
              onChange={(roughness) => updateOutfit({ roughness })}
            />
            <SliderRow
              label="Clearcoat"
              value={anatomy.outfit.clearcoat}
              min={0}
              max={1}
              onChange={(clearcoat) => updateOutfit({ clearcoat })}
            />
            <SliderRow
              label="Ridge Height"
              value={anatomy.outfit.ridgeHeight}
              min={0.2}
              max={1.8}
              onChange={(ridgeHeight) => updateOutfit({ ridgeHeight })}
            />
            <SliderRow
              label="Cutout Scale"
              value={anatomy.outfit.cutoutScale}
              min={0}
              max={1.4}
              onChange={(cutoutScale) => updateOutfit({ cutoutScale })}
            />
            <SliderRow
              label="Glove Length"
              value={anatomy.outfit.gloveLength}
              min={0}
              max={1}
              onChange={(gloveLength) => updateOutfit({ gloveLength })}
            />
            <SliderRow
              label="Heel Height"
              value={anatomy.outfit.heelHeight}
              min={0}
              max={0.13}
              step={0.005}
              onChange={(heelHeight) => updateOutfit({ heelHeight })}
            />
            <div className="space-y-1.5 border-t border-slate-800/80 pt-2">
              <ColorRow
                label="Base Color"
                value={anatomy.outfit.baseColor}
                onChange={(baseColor) => updateOutfit({ baseColor })}
              />
              <ColorRow
                label="Ridge Color"
                value={anatomy.outfit.ridgeColor}
                onChange={(ridgeColor) => updateOutfit({ ridgeColor })}
              />
              <ColorRow
                label="Rim Glint Color"
                value={anatomy.outfit.rimGlintColor}
                onChange={(rimGlintColor) => updateOutfit({ rimGlintColor })}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
