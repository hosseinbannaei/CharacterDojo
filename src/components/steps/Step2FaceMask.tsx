import React from 'react';
import { FACE_MASK_PRESETS } from '../../engine/face/svgFaceMask';
import { useCharacterStore } from '../../store/useCharacterStore';

export const Step2FaceMask: React.FC = () => {
  const faceMask = useCharacterStore((s) => s.project.faceMask);
  const buildMode = useCharacterStore((s) => s.project.buildMode);
  const face = useCharacterStore((s) => s.project.proceduralBody.face);
  const updateProceduralBody = useCharacterStore((s) => s.updateProceduralBody);
  const updateFaceMask = useCharacterStore((s) => s.updateFaceMask);
  const setCameraPreset = useCharacterStore((s) => s.setCameraPreset);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          {buildMode === 'procedural' ? 'Projected vector face' : '2D SVG Face Symbols'}
        </span>
        <button
          onClick={() => setCameraPreset('front')}
          className="rounded-md bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-amber-400 hover:bg-zinc-700"
        >
          Focus Face
        </button>
      </div>

      {buildMode === 'procedural' ? (
        <div className="grid grid-cols-3 gap-2">
          {(['eyes', 'visor', 'grin', 'blank'] as const).map((preset) => (
            <button key={preset} aria-pressed={face === preset}
              onClick={() => updateProceduralBody({ face: preset })}
              className="rounded-lg border border-zinc-700 p-2 text-xs capitalize text-zinc-300 aria-pressed:border-amber-400 aria-pressed:text-amber-300">
              {preset === 'blank' ? 'Faceless' : preset}
            </button>
          ))}
        </div>
      ) : <div className="grid grid-cols-2 gap-2">
        {FACE_MASK_PRESETS.map((preset) => {
          const active = faceMask.presetId === preset.id && !faceMask.customSvg.trim();
          return (
            <button
              key={preset.id}
              onClick={() => updateFaceMask({ presetId: preset.id, customSvg: '' })}
              className={`flex items-center gap-2.5 rounded-lg border p-2 text-left transition ${
                active
                  ? 'border-amber-500 bg-amber-500/10 text-amber-300'
                  : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-zinc-950 p-1"
                dangerouslySetInnerHTML={{ __html: preset.svg }}
              />
              <span className="text-xs font-medium">{preset.name}</span>
            </button>
          );
        })}
      </div>}

      <div className="space-y-3 border-t border-zinc-800/80 pt-3">
        <div className="flex items-center justify-between">
          <span className="text-xs text-zinc-400">Symbol Color</span>
          <input
            type="color"
            value={faceMask.color}
            onChange={(e) => updateFaceMask({ color: e.target.value })}
            className="h-7 w-14 cursor-pointer rounded border border-zinc-700 bg-zinc-900"
          />
        </div>

        {(
          [
            ['emissiveIntensity', 'Glow / Emissive', 0, 3, 0.05],
            ['scale', 'Mask Scale', 0.4, 1.8, 0.02],
            ['offsetY', 'Vertical Offset', -0.3, 0.3, 0.01],
            ['tilt', 'Eye Tilt (deg)', -25, 25, 1],
          ] as const
        ).map(([key, label, min, max, step]) => (
          <div key={key} className="flex items-center gap-3">
            <span className="w-28 text-xs text-zinc-400">{label}</span>
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              value={faceMask[key]}
              onChange={(e) => updateFaceMask({ [key]: parseFloat(e.target.value) })}
              className="flex-1"
            />
            <span className="w-10 text-right font-mono text-[11px] text-zinc-400">
              {faceMask[key].toFixed(key === 'tilt' ? 0 : 2)}
            </span>
          </div>
        ))}
      </div>

      {buildMode !== 'procedural' && <div className="border-t border-zinc-800/80 pt-3">
        <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Custom SVG Override (Optional)
        </label>
        <textarea
          rows={3}
          placeholder='<svg viewBox="0 0 256 256">...</svg>'
          value={faceMask.customSvg}
          onChange={(e) => updateFaceMask({ customSvg: e.target.value })}
          className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
        />
      </div>}
    </div>
  );
};
