import React, { useRef } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Eye, EyeOff, Plus, Redo2, Shirt, Trash2, Undo2 } from 'lucide-react';
import {
  createDefaultFittedTopLayer,
  createDefaultStructuredSkirtLayer,
} from '../engine/procedural/wardrobe';
import {
  GARMENT_TEMPLATES,
  canSaveWardrobe,
  cloneWardrobe,
  createRingGarmentLayer,
  type GarmentTemplateId,
} from '../engine/procedural/wardrobeAuthoring';
import type { GarmentRingSpec, WardrobeLayer } from '../engine/schema/characterSchema';
import { useCharacterStore } from '../store/useCharacterStore';
import { GarmentRingEditor } from './GarmentRingEditor';

const EMPTY_WARDROBE: WardrobeLayer[] = [];

export const WardrobePanel: React.FC = () => {
  const wardrobe = useCharacterStore((s) => s.project.proceduralBody.wardrobe) ?? EMPTY_WARDROBE;
  const anatomy = useCharacterStore((s) => s.project.anatomy);
  const commitAnatomy = useCharacterStore((s) => s.commitAnatomy);
  const updateBody = useCharacterStore((s) => s.updateProceduralBody);
  const selectedId = useCharacterStore((s) => s.wardrobeSelectedLayerId);
  const selectedRingId = useCharacterStore((s) => s.wardrobeSelectedRingId);
  const selectedPointId = useCharacterStore((s) => s.wardrobeSelectedPointId);
  const dragPlane = useCharacterStore((s) => s.wardrobeDragPlane);
  const ringEditMode = useCharacterStore((s) => s.wardrobeRingEditMode);
  const history = useCharacterStore((s) => s.wardrobeHistory);
  const setWardrobeSelection = useCharacterStore((s) => s.setWardrobeSelection);
  const setWardrobeDragPlane = useCharacterStore((s) => s.setWardrobeDragPlane);
  const setWardrobeRingEditMode = useCharacterStore((s) => s.setWardrobeRingEditMode);
  const commitWardrobe = useCharacterStore((s) => s.commitWardrobe);
  const undoWardrobe = useCharacterStore((s) => s.undoWardrobe);
  const redoWardrobe = useCharacterStore((s) => s.redoWardrobe);
  const dragSnapshotRef = useRef<WardrobeLayer[] | null>(null);

  const setSelectedId = (id: string | null) => {
    const layer = wardrobe.find((l) => l.id === id);
    const ringId = layer?.rings?.rings[0]?.id ?? null;
    const pointId = layer?.rings?.rings[0]?.points[0]?.id ?? null;
    setWardrobeSelection({ layerId: id, ringId, pointId });
  };

  const commitLayers = (next: WardrobeLayer[]) => {
    commitWardrobe(next);
  };

  const setLayersRaw = (next: WardrobeLayer[]) => {
    updateBody({ wardrobe: next.length ? next : undefined });
  };

  const handleUndo = () => {
    undoWardrobe();
  };

  const handleRedo = () => {
    redoWardrobe();
  };

  const handleBeginDrag = () => {
    dragSnapshotRef.current = cloneWardrobe(wardrobe);
  };

  const handleCommitDrag = () => {
    if (dragSnapshotRef.current) {
      const prior = dragSnapshotRef.current;
      dragSnapshotRef.current = null;
      const current = useCharacterStore.getState().project.proceduralBody.wardrobe ?? [];
      updateBody({ wardrobe: prior.length ? prior : undefined });
      commitWardrobe(current);
    }
  };

  const handleCancelDrag = () => {
    if (dragSnapshotRef.current) {
      setLayersRaw(dragSnapshotRef.current);
      dragSnapshotRef.current = null;
    }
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
    commitLayers(next);
    setSelectedId(base.id);
  };

  const addRingTemplate = (templateId: GarmentTemplateId) => {
    const existingCount = wardrobe.filter((l) => l.kind === 'ring_garment').length;
    const layer = createRingGarmentLayer(templateId);
    if (existingCount > 0 && wardrobe.some((l) => l.name === layer.name)) {
      layer.name = `${layer.name} ${existingCount + 1}`;
    }
    const next = [...wardrobe, layer].slice(0, 10);
    commitLayers(next);
    setSelectedId(layer.id);
  };

  const updateLayer = (id: string, patch: Partial<WardrobeLayer>) => {
    commitLayers(wardrobe.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const updateLayerRings = (id: string, nextSpec: GarmentRingSpec) => {
    const anchors = [...new Set(nextSpec.rings.map((r) => r.anchor))];
    const next = wardrobe.map((l) => (l.id === id ? { ...l, rings: nextSpec, anchors } : l));
    if (dragSnapshotRef.current) {
      setLayersRaw(next);
    } else {
      commitLayers(next);
    }
  };

  const moveLayer = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= wardrobe.length) return;
    const next = [...wardrobe];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    commitLayers(next);
  };

  const removeLayer = (id: string) => {
    commitLayers(wardrobe.filter((l) => l.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const saveCheck = canSaveWardrobe(wardrobe);
  const activeLayer = wardrobe.find((l) => l.id === selectedId) ?? wardrobe[0] ?? null;

  return (
    <fieldset className="space-y-3 rounded-lg border border-zinc-800 p-3 text-xs text-zinc-300" aria-label="Wardrobe layers">
      <legend className="flex items-center gap-1.5 px-1 font-semibold text-amber-300">
        <Shirt className="h-3.5 w-3.5" />
        Wardrobe Layers (V1)
      </legend>

      {anatomy?.enabled && (
        <div className="flex items-center justify-between gap-2 rounded border border-zinc-700/80 bg-zinc-900/80 px-2.5 py-1.5 text-[11px]">
          <div className="min-w-0">
            <div className="font-semibold text-zinc-100">
              Base Outfit:{' '}
              <span className={anatomy.outfit.enabled && anatomy.outfit.style !== 'none' ? 'text-rose-300' : 'text-zinc-400'}>
                {anatomy.outfit.enabled && anatomy.outfit.style !== 'none'
                  ? (anatomy.outfit.style === 'violet_harlequin' ? 'Violet Harlequin' : 'Vesper Lacquer')
                  : 'Replaced (bare base)'}
              </span>
            </div>
            <div className="text-[10px] text-zinc-400">
              {anatomy.outfit.enabled && anatomy.outfit.style !== 'none'
                ? 'Layers below clear the base outfit envelope automatically.'
                : 'Layers fit tightly onto the bare anatomy host.'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const latest = useCharacterStore.getState().project.anatomy;
              if (!latest) return;
              const nextEnabled = !(latest.outfit.enabled && latest.outfit.style !== 'none');
              commitAnatomy({
                ...latest,
                outfit: {
                  ...latest.outfit,
                  enabled: nextEnabled,
                  style: nextEnabled && latest.outfit.style === 'none' ? 'vesper_lacquer' : latest.outfit.style,
                },
              });
            }}
            className="shrink-0 rounded border border-amber-500/50 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25"
          >
            {anatomy.outfit.enabled && anatomy.outfit.style !== 'none' ? 'Replace Base' : 'Restore Base'}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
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
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Undo wardrobe edit"
            title="Undo"
            disabled={history.past.length === 0}
            onClick={handleUndo}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-35"
          >
            <Undo2 className="h-3 w-3" />
            Undo
          </button>
          <button
            type="button"
            aria-label="Redo wardrobe edit"
            title="Redo"
            disabled={history.future.length === 0}
            onClick={handleRedo}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-35"
          >
            <Redo2 className="h-3 w-3" />
            Redo
          </button>
        </div>
      </div>

      <div className="space-y-1.5 rounded border border-zinc-800/80 bg-zinc-950/40 p-2">
        <div className="text-[10px] font-medium uppercase tracking-wider text-emerald-300/90">
          Add Ring Garment Template
        </div>
        <div className="flex flex-wrap gap-1.5">
          {GARMENT_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              disabled={wardrobe.length >= 10}
              onClick={() => addRingTemplate(tpl.id)}
              className="flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-40"
              title={`Add ${tpl.label} ring garment`}
            >
              <Plus className="h-2.5 w-2.5" />
              {tpl.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {!saveCheck.valid && (
        <div
          role="alert"
          className="rounded border border-red-500/50 bg-red-950/50 px-2.5 py-1.5 text-[11px] text-red-200"
        >
          <div className="flex items-center gap-1.5 font-semibold text-red-300">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Wardrobe has invalid ring geometry ({saveCheck.errors.length}) — save blocked
          </div>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[10px]">
            {saveCheck.errors.slice(0, 4).map((e, idx) => (
              <li key={idx}>
                <span className="font-mono">{e.layerName}</span>: {e.message}
              </li>
            ))}
          </ul>
        </div>
      )}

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
                    {layer.id} · {layer.kind === 'fitted_top' ? 'Top' : layer.kind === 'ring_garment' ? 'Ring' : 'Skirt'}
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
                <option value="hem_stripe">Hem Stripe</option>
                <option value="cross_lacing">Cross Lacing</option>
                <option value="rose">Rose</option>
                <option value="buttons">Buttons</option>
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

          {activeLayer.rings && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/70 pt-2 text-[10px] text-zinc-400">
                <button
                  type="button"
                  aria-pressed={ringEditMode}
                  disabled={!activeLayer.visible}
                  onClick={() => setWardrobeRingEditMode(!ringEditMode)}
                  className={`rounded border px-2 py-1 text-[10px] font-medium transition disabled:opacity-40 ${
                    ringEditMode
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {ringEditMode ? 'Exit 3D Ring Edit' : 'Edit rings in 3D'}
                </button>
                {ringEditMode && (
                  <div className="flex items-center gap-1" role="group" aria-label="3D ring drag plane">
                    {(['front', 'side', 'depth'] as const).map((plane) => (
                      <button
                        key={plane}
                        type="button"
                        onClick={() => setWardrobeDragPlane(plane)}
                        className={`rounded border px-2 py-0.5 capitalize transition ${
                          dragPlane === plane
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:bg-zinc-800'
                        }`}
                      >
                        {plane === 'side' ? 'Profile' : plane}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <GarmentRingEditor
                layer={activeLayer}
                wardrobe={wardrobe}
                selectedRingId={selectedRingId}
                selectedPointId={selectedPointId}
                onSelectLayer={setSelectedId}
                onChangeSpec={(nextSpec) => updateLayerRings(activeLayer.id, nextSpec)}
                onBeginDrag={handleBeginDrag}
                onCommitDrag={handleCommitDrag}
                onCancelDrag={handleCancelDrag}
                onSelectionChange={(sel) => setWardrobeSelection(sel)}
              />
            </>
          )}
        </div>
      )}
    </fieldset>
  );
};
