import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { AnatomyConfig } from '../engine/anatomy/anatomySchema';
import { resolveDetailTier } from '../engine/anatomy/anatomyLod';
import { useCharacterStore } from '../store/useCharacterStore';

interface SectionProps {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

function Section({ title, defaultOpen = false, children }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="border-b border-zinc-800/80 last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-zinc-300 transition-colors hover:bg-zinc-800/50 hover:text-zinc-100"
      >
        <span>{title}</span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
        )}
      </button>
      {open && <div className="space-y-2.5 px-3 pb-3 pt-1">{children}</div>}
    </div>
  );
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}

function SliderRow({ label, value, min, max, step = 0.01, onChange }: SliderRowProps) {
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-zinc-400">{label}</span>
        <span className="font-mono text-[10px] text-zinc-300">{value.toFixed(2)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-1 w-full cursor-pointer appearance-none rounded bg-zinc-700 accent-rose-500"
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
      <span className="text-zinc-400">{label}</span>
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[10px] uppercase text-zinc-500">{value}</span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-5 w-7 cursor-pointer rounded border border-zinc-700 bg-transparent p-0"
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
      <span className="text-zinc-300">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 rounded border-zinc-600 bg-zinc-800 accent-rose-500"
      />
    </label>
  );
}

const POSES: Array<{ id: AnatomyConfig['pose']; label: string }> = [
  { id: 'vesper_cast', label: 'Vesper Cast' },
  { id: 'contrapposto', label: 'Contrapposto' },
  { id: 'rest', label: 'Rest' },
];

export function AnatomyCustomizerPanel() {
  const project = useCharacterStore((s) => s.project);
  const loadProject = useCharacterStore((s) => s.loadProject);

  const anatomy = project.anatomy;
  if (!anatomy || !anatomy.enabled) return null;

  const updateAnatomy = (nextAnatomy: AnatomyConfig) => {
    loadProject({ ...project, anatomy: nextAnatomy });
  };

  const updateElongation = (patch: Partial<AnatomyConfig['elongation']>) => {
    updateAnatomy({
      ...anatomy,
      elongation: { ...anatomy.elongation, ...patch },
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

  const updateOutfit = (patch: Partial<AnatomyConfig['outfit']>) => {
    updateAnatomy({
      ...anatomy,
      outfit: { ...anatomy.outfit, ...patch },
    });
  };

  return (
    <div className="w-full overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950/90 text-zinc-100 shadow-lg">
      <div className="border-b border-zinc-800 px-3 py-2">
        <h3 className="text-xs font-semibold tracking-wide text-zinc-100">Anatomy Customizer</h3>
        <p className="text-[10px] text-zinc-500">Reference-driven anatomy, groom &amp; lacquer controls</p>
      </div>

      {/* 1. Pose & Detail */}
      <Section title="Pose & Detail" defaultOpen>
        <div className="space-y-1.5">
          <span className="block text-[10px] uppercase tracking-wider text-zinc-500">Pose</span>
          <div className="grid grid-cols-3 gap-1">
            {POSES.map((p) => {
              const active = anatomy.pose === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => updateAnatomy({ ...anatomy, pose: p.id })}
                  className={`rounded border px-2 py-1 text-[10px] font-medium transition-colors ${
                    active
                      ? 'border-rose-500/80 bg-rose-500/20 text-rose-200'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1">
          <SliderRow
            label="Detail / LOD Level"
            value={anatomy.detailLevel}
            min={0}
            max={1}
            step={0.01}
            onChange={(detailLevel) => updateAnatomy({ ...anatomy, detailLevel })}
          />
          <div className="text-[10px] font-mono text-zinc-500">
            {resolveDetailTier(anatomy.detailLevel).label}
          </div>
        </div>

        <SliderRow
          label="Low-Poly Faceting"
          value={anatomy.lowPolyFaceting}
          min={0}
          max={1}
          step={0.02}
          onChange={(lowPolyFaceting) => updateAnatomy({ ...anatomy, lowPolyFaceting })}
        />

        <SliderRow
          label="Noir Mood"
          value={anatomy.noirMood}
          min={0}
          max={1}
          step={0.02}
          onChange={(noirMood) => updateAnatomy({ ...anatomy, noirMood })}
        />

        <div className="space-y-1.5">
          <span className="block text-[10px] uppercase tracking-wider text-zinc-500">Face Style</span>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => updateAnatomy({ ...anatomy, faceStyle: 'doll_2d' })}
              className={`rounded border px-2 py-1 text-[10px] font-medium transition-colors ${
                anatomy.faceStyle === 'doll_2d'
                  ? 'border-rose-500/80 bg-rose-500/20 text-rose-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              2D Doll
            </button>
            <button
              type="button"
              onClick={() => updateAnatomy({ ...anatomy, faceStyle: 'sculpted_3d' })}
              className={`rounded border px-2 py-1 text-[10px] font-medium transition-colors ${
                anatomy.faceStyle === 'sculpted_3d'
                  ? 'border-rose-500/80 bg-rose-500/20 text-rose-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              3D Sculpted
            </button>
          </div>
        </div>

        {anatomy.faceStyle === 'doll_2d' && (
          <SliderRow
            label="Doll Smoothness"
            value={anatomy.dollSmoothness}
            min={0}
            max={1}
            step={0.02}
            onChange={(dollSmoothness) => updateAnatomy({ ...anatomy, dollSmoothness })}
          />
        )}

        <ToggleRow
          label="Blood VFX"
          checked={anatomy.outfit.showBloodVfx}
          onChange={(showBloodVfx) => updateOutfit({ showBloodVfx })}
        />
      </Section>

      {/* 2. Body & Proportions */}
      <Section title="Body & Proportions">
        <SliderRow
          label="Leg Elongation"
          value={anatomy.elongation.legElongation}
          min={0.85}
          max={1.25}
          onChange={(legElongation) => updateElongation({ legElongation })}
        />
        <SliderRow
          label="Waist Cincher"
          value={anatomy.elongation.waistCincher}
          min={0.72}
          max={1.2}
          onChange={(waistCincher) => updateElongation({ waistCincher })}
        />
        <SliderRow
          label="Hip Flare"
          value={anatomy.elongation.hipFlare}
          min={0.85}
          max={1.25}
          onChange={(hipFlare) => updateElongation({ hipFlare })}
        />
        <SliderRow
          label="Bust Sculpt"
          value={anatomy.elongation.bustSculpt}
          min={0.8}
          max={1.3}
          onChange={(bustSculpt) => updateElongation({ bustSculpt })}
        />
        <SliderRow
          label="Shoulder Sculpt"
          value={anatomy.elongation.shoulderSculpt}
          min={0.85}
          max={1.2}
          onChange={(shoulderSculpt) => updateElongation({ shoulderSculpt })}
        />
        <SliderRow
          label="Neck Elongation"
          value={anatomy.elongation.neckElongation}
          min={0.85}
          max={1.25}
          onChange={(neckElongation) => updateElongation({ neckElongation })}
        />
        <SliderRow
          label="Head Scale"
          value={anatomy.elongation.headScale}
          min={0.8}
          max={1.15}
          onChange={(headScale) => updateElongation({ headScale })}
        />
      </Section>

      {/* 3. Face & Expression */}
      <Section title="Face & Expression">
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
        <div className="space-y-1.5 border-t border-zinc-800/70 pt-2">
          <ColorRow
            label="Base Skin Color"
            value={anatomy.skin.baseColor}
            onChange={(baseColor) => updateSkin({ baseColor })}
          />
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
        </div>
      </Section>

      {/* 4. Hair Groom */}
      <Section title="Hair Groom">
        <ToggleRow
          label="Hair Enabled"
          checked={anatomy.hair.enabled}
          onChange={(enabled) => updateHair({ enabled })}
        />
        <SliderRow
          label="Length"
          value={anatomy.hair.length}
          min={0.6}
          max={1.4}
          onChange={(length) => updateHair({ length })}
        />
        <SliderRow
          label="Volume"
          value={anatomy.hair.volume}
          min={0.65}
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
          max={1.6}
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
          label="Flyaways"
          value={anatomy.hair.flyaways}
          min={0}
          max={1.4}
          onChange={(flyaways) => updateHair({ flyaways })}
        />
        <SliderRow
          label="Gloss"
          value={anatomy.hair.gloss}
          min={0}
          max={1.5}
          onChange={(gloss) => updateHair({ gloss })}
        />
        <div className="space-y-1.5 border-t border-zinc-800/70 pt-2">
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
        </div>
      </Section>

      {/* 5. Outfit & Materials */}
      <Section title="Outfit & Materials">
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
        <div className="space-y-1.5 border-t border-zinc-800/70 pt-2">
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
      </Section>
    </div>
  );
}
