import React from 'react';
import { MATERIAL_PRESETS } from '../../engine/shaders/noirToonMaterial';
import type { MaterialStyleConfig } from '../../engine/schema/characterSchema';
import { useCharacterStore } from '../../store/useCharacterStore';

const PRESET_LIST: Array<{ id: MaterialStyleConfig['preset']; label: string }> = [
  { id: 'noir_ps1', label: 'Noir PS1' },
  { id: 'painterly_anime', label: 'Painterly Anime' },
  { id: 'dota_grim', label: 'Dota Grim' },
  { id: 'arcane_rim', label: 'Arcane Rim' },
  { id: 'cel_sharp', label: 'Cel Sharp' },
  { id: 'bronze_knight', label: 'Bronze Knight' },
];

export const Step3ShaderStyle: React.FC = () => {
  const mat = useCharacterStore((s) => s.project.material);
  const updateMaterial = useCharacterStore((s) => s.updateMaterial);

  return (
    <div className="space-y-5">
      <div>
        <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Shader Presets
        </span>
        <div className="grid grid-cols-2 gap-2">
          {PRESET_LIST.map((p) => (
            <button
              key={p.id}
              onClick={() => updateMaterial({ preset: p.id, ...MATERIAL_PRESETS[p.id] })}
              className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                mat.preset === p.id
                  ? 'border-amber-500 bg-amber-500/10 text-amber-300'
                  : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Palette */}
      <div className="space-y-2.5 border-t border-zinc-800/80 pt-3">
        <span className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Color Palette
        </span>
        <div className="grid grid-cols-2 gap-2.5">
          {(
            [
              ['primaryColor', 'Base / Limbs'],
              ['secondaryColor', 'Armor / Torso'],
              ['accentColor', 'Weapon / Trim'],
              ['rimColor', 'Fresnel Rim'],
              ['outlineColor', 'Outline'],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/50 px-2.5 py-1.5 text-xs text-zinc-300"
            >
              <span>{label}</span>
              <input
                type="color"
                value={mat[key]}
                onChange={(e) => updateMaterial({ [key]: e.target.value })}
                className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Shader Sliders */}
      <div className="space-y-2.5 border-t border-zinc-800/80 pt-3">
        <span className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Surface & Readability
        </span>
        {(
          [
            ['rimIntensity', 'Rim Light', 0, 2, 0.05],
            ['outlineWidth', 'Outline Width', 0, 0.04, 0.002],
            ['toonBands', 'Toon Bands', 2, 5, 1],
            ['ps1Snap', 'PS1 Vertex Snap', 0, 1, 0.02],
          ] as const
        ).map(([key, label, min, max, step]) => (
          <div key={key} className="flex items-center gap-3">
            <span className="w-28 text-xs text-zinc-400">{label}</span>
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              value={mat[key]}
              onChange={(e) => updateMaterial({ [key]: parseFloat(e.target.value) })}
              className="flex-1"
            />
            <span className="w-10 text-right font-mono text-[11px] text-zinc-400">
              {key === 'toonBands' ? mat[key] : mat[key].toFixed(2)}
            </span>
          </div>
        ))}
        <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/50 px-2.5 py-2 text-xs text-zinc-300">
          <span>Reference Lighting</span>
          <input
            type="checkbox"
            checked={Boolean(mat.referenceLighting)}
            onChange={(e) => updateMaterial({ referenceLighting: e.target.checked })}
            className="h-4 w-4 accent-amber-500"
          />
        </label>
      </div>
    </div>
  );
};
