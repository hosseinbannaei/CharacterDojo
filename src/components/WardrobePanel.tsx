import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Shirt, Trash2 } from 'lucide-react';
import {
  createDefaultFittedTopLayer,
  createDefaultStructuredSkirtLayer,
} from '../engine/procedural/wardrobe';
import type { WardrobeLayer } from '../engine/schema/characterSchema';
import { useCharacterStore } from '../store/useCharacterStore';

const EMPTY_WARDROBE: WardrobeLayer[] = [];

export const WardrobePanel: React.FC = () => {
  const wardrobe = useCharacterStore((s) => s.project.proceduralBody.wardrobe) ?? EMPTY_WARDROBE;
  const updateBody = useCharacterStore((s) => s.updateProceduralBody);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const setLayers = (next: WardrobeLayer[]) => {
    updateBody({ wardrobe: next.length ? next : undefined });
  };

  const addLayer = (kind: WardrobeLayer['kind']) => {
    const existingCount = wardrobe.filter((l) => l.kind === kind).length;
    const base = kind === 'fitted_top'
      ? createDefaultFittedTopLayer(`fitted_top_${Date.now().toString(36).slice(-4)}`)
      : createDefaultStructuredSkirtLayer(`structured_skirt_${Date.now().toString(36).slice(-4)}`);
    if (existingCount > 0) {
      base.name = `${base.name} ${existingCount + 1}`;
    }
    const next = [...wardrobe, base].slice(0, 10);
    setLayers(next);
    setSelectedId(base.id);
  };

  const updateLayer = (id: string, patch: Partial<WardrobeLayer>) => {
    setLayers(wardrobe.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const moveLayer = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= wardrobe.length) return;
    const next = [...wardrobe];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setLayers(next);
  };

  const removeLayer = (id: string) => {
    setLayers(wardrobe.filter((l) => l.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const activeLayer = wardrobe.find((l) => l.id === selectedId) ?? wardrobe[0] ?? null;

  return (
    <fieldset className="space-y-3 rounded-lg border border-zinc-800 p-3 text-xs text-zinc-300" aria-label="Wardrobe layers">
      <legend className="flex items-center gap-1.5 px-1 font-semibold text-amber-300">
        <Shirt className="h-3.5 w-3.5" />
        Wardrobe Layers (V1)
      </legend>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => addLayer('fitted_top')}
          disabled={wardrobe.length >= 10}
          className="flex items-center gap-1 rounded border border-amber-500/60 bg-amber-500/10 px-2.5 py-1.5 font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-40"
        >
          <Plus className="h-3 w-3" />
          Add Fitted Top
        </button>
        <button
          type="button"
          onClick={() => addLayer('structured_skirt')}
          disabled={wardrobe.length >= 10}
          className="flex items-center gap-1 rounded border border-sky-500/60 bg-sky-500/10 px-2.5 py-1.5 font-medium text-sky-200 hover:bg-sky-500/20 disabled:opacity-40"
        >
          <Plus className="h-3 w-3" />
          Add Structured Skirt
        </button>
      </div>

      {wardrobe.length === 0 ? (
        <p className="text-[11px] text-zinc-500">
          No garment layers active. Underlying human anatomy renders bare. Add a Fitted Top and Structured Skirt to test layered fit &amp; refit.
        </p>
      ) : (
        <div className="space-y-1.5" role="list" aria-label="Ordered wardrobe stack">
          {wardrobe.map((layer, index) => {
            const isSelected = activeLayer?.id === layer.id;
            return (
              <div
                key={layer.id}
                role="listitem"
                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 transition ${
                  isSelected
                    ? 'border-amber-500/60 bg-zinc-900'
                    : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedId(layer.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] text-zinc-500">#{index + 1}</span>
                    <span className={`truncate font-medium ${layer.visible ? 'text-zinc-100' : 'text-zinc-500 line-through'}`}>
                      {layer.name}
                    </span>
                  </div>
                  <div className="truncate font-mono text-[10px] text-zinc-500">
                    {layer.id} · {layer.kind === 'fitted_top' ? 'Top' : 'Skirt'}
                  </div>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Move ${layer.name} inner`}
                    title="Move inner (lower layer order)"
                    disabled={index === 0}
                    onClick={() => moveLayer(index, -1)}
                    className="rounded p-1 text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${layer.name} outer`}
                    title="Move outer (higher layer order)"
                    disabled={index === wardrobe.length - 1}
                    onClick={() => moveLayer(index, 1)}
                    className="rounded p-1 text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                    title={layer.visible ? 'Hide layer' : 'Show layer'}
                    onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                    className="rounded p-1 text-zinc-300 hover:bg-zinc-800"
                  >
                    {layer.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-zinc-500" />}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${layer.name}`}
                    title="Remove layer"
                    onClick={() => removeLayer(layer.id)}
                    className="rounded p-1 text-red-300/80 hover:bg-red-950/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeLayer && (
        <div className="space-y-2.5 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-zinc-200">{activeLayer.name} Fit &amp; Style</span>
            <span className="font-mono text-[10px] text-zinc-500">Anchors: {activeLayer.anchors.slice(0, 3).join(', ')}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['clearance', 'Clearance', 0.002, 0.04, 0.001],
                ['thickness', 'Thickness', 0.002, 0.03, 0.001],
                ['length', 'Length', 0.2, 0.95, 0.02],
                ...(activeLayer.kind === 'fitted_top'
                  ? ([
                      ['sleeveLength', 'Sleeves', 0.0, 1.0, 0.02],
                      ['neckline', 'Neckline', 0.0, 0.35, 0.01],
                      ['flare', 'Hem Flare', 0.05, 0.4, 0.01],
                    ] as const)
                  : ([
                      ['flare', 'Skirt Flare', 0.05, 0.55, 0.01],
                      ['hipEase', 'Hip Ease', 0.0, 0.12, 0.005],
                      ['waistOffset', 'Waist Pos', -0.08, 0.08, 0.005],
                    ] as const)),
              ] as const
            ).map(([key, label, min, max, step]) => (
              <label key={key} className="space-y-0.5 text-[11px] text-zinc-400">
                <div className="flex justify-between">
                  <span>{label}</span>
                  <span className="font-mono text-zinc-300">{activeLayer.fit[key].toFixed(3)}</span>
                </div>
                <input
                  aria-label={`${activeLayer.name} ${label}`}
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={activeLayer.fit[key]}
                  onChange={(e) =>
                    updateLayer(activeLayer.id, {
                      fit: { ...activeLayer.fit, [key]: e.currentTarget.valueAsNumber },
                    })
                  }
                  className="block w-full"
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 border-t border-zinc-800/70 pt-2">
            <label className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-900/50 px-2 py-1 text-[11px] text-zinc-300">
              <span>Primary</span>
              <input
                type="color"
                value={activeLayer.style.primaryColor}
                onChange={(e) =>
                  updateLayer(activeLayer.id, {
                    style: { ...activeLayer.style, primaryColor: e.currentTarget.value },
                  })
                }
                className="h-5 w-7 cursor-pointer bg-transparent"
              />
            </label>
            <label className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-900/50 px-2 py-1 text-[11px] text-zinc-300">
              <span>Trim</span>
              <input
                type="color"
                value={activeLayer.style.secondaryColor}
                onChange={(e) =>
                  updateLayer(activeLayer.id, {
                    style: { ...activeLayer.style, secondaryColor: e.currentTarget.value },
                  })
                }
                className="h-5 w-7 cursor-pointer bg-transparent"
              />
            </label>
            <label className="space-y-0.5 text-[11px] text-zinc-400">
              <span>Motif</span>
              <select
                value={activeLayer.style.motif}
                onChange={(e) =>
                  updateLayer(activeLayer.id, {
                    style: {
                      ...activeLayer.style,
                      motif: e.currentTarget.value as WardrobeLayer['style']['motif'],
                    },
                  })
                }
                className="block w-full rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-zinc-200"
              >
                <option value="solid">Solid</option>
                <option value="stripe">Stripe / Pleats</option>
                <option value="diamond">Diamond</option>
              </select>
            </label>
            <label className="space-y-0.5 text-[11px] text-zinc-400">
              <div className="flex justify-between">
                <span>Motif Scale</span>
                <span className="font-mono text-zinc-300">{activeLayer.style.motifScale}</span>
              </div>
              <input
                type="range"
                min={1}
                max={16}
                step={1}
                value={activeLayer.style.motifScale}
                onChange={(e) =>
                  updateLayer(activeLayer.id, {
                    style: { ...activeLayer.style, motifScale: e.currentTarget.valueAsNumber },
                  })
                }
                className="block w-full"
              />
            </label>
          </div>
        </div>
      )}
    </fieldset>
  );
};
