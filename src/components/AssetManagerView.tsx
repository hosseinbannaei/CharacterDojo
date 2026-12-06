import React, { useMemo, useState } from 'react';
import {
  Copy,
  RotateCcw,
  Save,
  Search,
  Trash2,
  CheckCircle2,
  Sliders,
  Tag,
  Wand2,
  RotateCw,
  FlipVertical2,
} from 'lucide-react';
import { useCharacterStore, type PartEntry, type PartTransform } from '../store/useCharacterStore';
import { Viewport3D } from './Viewport3D';
import { autoAlignPartToSlot, nudgeTransformAroundBone } from '../engine/parts/autoAlign';
import { loadCachedGlb } from '../engine/parts/glbLoaderCache';
import { SLOT_BONE_TARGETS } from '../engine/rig/canonicalRig';

const DEFAULT_TRANSFORM: PartTransform = {
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
};

export const AssetManagerView: React.FC = () => {
  const manifest = useCharacterStore((s) => s.manifest);
  const selectedAssetId = useCharacterStore((s) => s.selectedAssetId);
  const assetPoseMode = useCharacterStore((s) => s.assetPoseMode);
  const manifestDirty = useCharacterStore((s) => s.manifestDirty);

  const setSelectedAsset = useCharacterStore((s) => s.setSelectedAsset);
  const setAssetPoseMode = useCharacterStore((s) => s.setAssetPoseMode);
  const updatePartMeta = useCharacterStore((s) => s.updatePartMeta);
  const createPartInstance = useCharacterStore((s) => s.createPartInstance);
  const deletePartInstance = useCharacterStore((s) => s.deletePartInstance);
  const saveManifest = useCharacterStore((s) => s.saveManifest);

  const [slotFilter, setSlotFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [saveToast, setSaveToast] = useState(false);
  const [aligning, setAligning] = useState(false);

  const allParts = useMemo(() => {
    if (!manifest) return [];
    const list: PartEntry[] = [];
    for (const items of Object.values(manifest.slots)) {
      list.push(...items);
    }
    return list;
  }, [manifest]);

  const slotKeys = useMemo(() => {
    if (!manifest) return [];
    return ['all', ...Object.keys(manifest.slots)];
  }, [manifest]);

  const filteredParts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allParts.filter((p) => {
      if (slotFilter !== 'all' && p.slot !== slotFilter) return false;
      if (!q) return true;
      const inName = (p.displayName ?? p.name).toLowerCase().includes(q);
      const inTags = (p.tags ?? []).some((t) => t.toLowerCase().includes(q));
      return inName || inTags || p.slot.toLowerCase().includes(q);
    });
  }, [allParts, slotFilter, search]);

  const selectedPart = useMemo(
    () => allParts.find((p) => p.id === selectedAssetId) ?? null,
    [allParts, selectedAssetId],
  );

  const tr: PartTransform = selectedPart?.defaultTransform ?? DEFAULT_TRANSFORM;

  const updateTransformAxis = (
    kind: keyof PartTransform,
    axis: 0 | 1 | 2,
    val: number,
  ) => {
    if (!selectedPart) return;
    const next: PartTransform = {
      position: [...tr.position] as [number, number, number],
      rotation: [...tr.rotation] as [number, number, number],
      scale: [...tr.scale] as [number, number, number],
    };
    next[kind][axis] = val;
    updatePartMeta(selectedPart.id, { defaultTransform: next });
  };

  const handleSave = async () => {
    const ok = await saveManifest();
    if (ok) {
      setSaveToast(true);
      setTimeout(() => setSaveToast(false), 2200);
    }
  };

  const handleAutoAlign = async () => {
    if (!selectedPart) return;
    setAligning(true);
    try {
      const obj = await loadCachedGlb(selectedPart.file);
      const aligned = autoAlignPartToSlot(obj, selectedPart.slot, selectedPart.coversSlots);
      updatePartMeta(selectedPart.id, { defaultTransform: aligned });
    } finally {
      setAligning(false);
    }
  };

  const updateLengthScale = (val: number) => {
    if (!selectedPart) return;
    const lenIdx = selectedPart.slot === 'foot' ? 2 : 1;
    updateTransformAxis('scale', lenIdx as 0 | 1 | 2, Math.round(val * 1000) / 1000);
  };

  const updateThicknessScale = (val: number) => {
    if (!selectedPart) return;
    const next: PartTransform = {
      position: [...tr.position] as [number, number, number],
      rotation: [...tr.rotation] as [number, number, number],
      scale: [...tr.scale] as [number, number, number],
    };
    const rounded = Math.round(val * 1000) / 1000;
    if (selectedPart.slot === 'foot') {
      next.scale[0] = rounded;
      next.scale[1] = rounded;
    } else {
      next.scale[0] = rounded;
      next.scale[2] = rounded;
    }
    updatePartMeta(selectedPart.id, { defaultTransform: next });
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-zinc-950">
      {/* Main Upper Area: Left Calibration Inspector + Center A-Pose Viewport */}
      <div className="flex min-h-0 flex-1">
        {/* Left Calibration Inspector */}
        <aside className="flex w-[340px] shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950">
          <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-3">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Asset Calibration
              </h2>
              <p className="text-[11px] text-zinc-500">Test & save default transforms on A-Pose</p>
            </div>
            <div className="flex rounded-lg bg-zinc-900 p-0.5">
              <button
                onClick={() => setAssetPoseMode('a_pose')}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  assetPoseMode === 'a_pose'
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                A-Pose
              </button>
              <button
                onClick={() => setAssetPoseMode('idle')}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  assetPoseMode === 'idle'
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Idle
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {!selectedPart ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-zinc-500">
                <Sliders className="mb-2 h-8 w-8 text-zinc-700" />
                <p className="text-xs font-medium text-zinc-400">No Asset Selected</p>
                <p className="mt-1 text-[11px]">
                  Click any part in the bottom drawer to mount it on the A-pose rig and calibrate its transform.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Selected Asset Header */}
                <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/70 p-2.5">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-950">
                    {selectedPart.thumbnail ? (
                      <img
                        src={selectedPart.thumbnail}
                        alt={selectedPart.name}
                        className="h-full w-full object-contain"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-zinc-100">
                      {selectedPart.displayName ?? selectedPart.name}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-400">
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-400">
                        {selectedPart.slot}
                      </span>
                      <span>{selectedPart.verts} verts</span>
                      {selectedPart.isInstance && (
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-300">
                          Instance
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Display Name & Tags */}
                <div className="space-y-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                      Display Name
                    </label>
                    <input
                      type="text"
                      value={selectedPart.displayName ?? selectedPart.name}
                      onChange={(e) =>
                        updatePartMeta(selectedPart.id, { displayName: e.target.value })
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                      <Tag className="h-3 w-3" />
                      Tags (comma separated)
                    </label>
                    <input
                      type="text"
                      value={(selectedPart.tags ?? []).join(', ')}
                      onChange={(e) =>
                        updatePartMeta(selectedPart.id, {
                          tags: e.target.value
                            .split(',')
                            .map((t) => t.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Transform Controls */}
                <div className="space-y-3 border-t border-zinc-800/80 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Default Transform
                    </span>
                    <button
                      onClick={() =>
                        updatePartMeta(selectedPart.id, {
                          defaultTransform: {
                            position: [0, 0, 0],
                            rotation: [0, 0, 0],
                            scale: [1, 1, 1],
                          },
                        })
                      }
                      className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-amber-400"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                  </div>

                  {/* Auto-Align & Quick Bone Nudges */}
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      onClick={handleAutoAlign}
                      disabled={aligning}
                      className="flex items-center justify-center gap-1 rounded-lg bg-amber-500/20 px-2 py-1.5 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-500/30 disabled:opacity-50"
                      title="Auto-align principal axis and scale to canonical bone segment"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      {aligning ? '...' : 'Auto-Align'}
                    </button>
                    <button
                      onClick={() =>
                        updatePartMeta(selectedPart.id, {
                          defaultTransform: nudgeTransformAroundBone(tr, selectedPart.slot, 'roll90'),
                        })
                      }
                      className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800"
                      title="Roll +90 deg around bone axis"
                    >
                      <RotateCw className="h-3 w-3" />
                      Roll 90°
                    </button>
                    <button
                      onClick={() =>
                        updatePartMeta(selectedPart.id, {
                          defaultTransform: nudgeTransformAroundBone(tr, selectedPart.slot, 'flip180'),
                        })
                      }
                      className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800"
                      title="Flip end-to-end 180 deg"
                    >
                      <FlipVertical2 className="h-3 w-3" />
                      Flip 180°
                    </button>
                  </div>

                  {/* Position */}
                  <div>
                    <span className="mb-1 block text-[11px] text-zinc-500">Position (m)</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                        <label key={axis} className="flex items-center gap-1 rounded bg-zinc-900 px-2 py-1">
                          <span className="text-[10px] font-bold text-zinc-500">{axis}</span>
                          <input
                            type="number"
                            step="0.01"
                            value={tr.position[idx]}
                            onChange={(e) =>
                              updateTransformAxis('position', idx as 0 | 1 | 2, parseFloat(e.target.value) || 0)
                            }
                            className="w-full bg-transparent font-mono text-xs text-zinc-100 focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Rotation */}
                  <div>
                    <span className="mb-1 block text-[11px] text-zinc-500">Rotation (deg)</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                        <label key={axis} className="flex items-center gap-1 rounded bg-zinc-900 px-2 py-1">
                          <span className="text-[10px] font-bold text-zinc-500">{axis}</span>
                          <input
                            type="number"
                            step="5"
                            value={tr.rotation[idx]}
                            onChange={(e) =>
                              updateTransformAxis('rotation', idx as 0 | 1 | 2, parseFloat(e.target.value) || 0)
                            }
                            className="w-full bg-transparent font-mono text-xs text-zinc-100 focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Scale: Length vs Thickness + Fine XYZ */}
                  {(() => {
                    const isFoot = selectedPart.slot === 'foot';
                    const lenVal = isFoot ? tr.scale[2] : tr.scale[1];
                    const thickVal = isFoot ? (tr.scale[0] + tr.scale[1]) * 0.5 : (tr.scale[0] + tr.scale[2]) * 0.5;
                    const activeSkinMode =
                      selectedPart.skinMode ??
                      SLOT_BONE_TARGETS[selectedPart.slot]?.defaultSkinMode ??
                      'rigid';
                    const canCoverLower =
                      selectedPart.slot === 'upperLeg' || selectedPart.slot === 'upperArm';
                    const lowerTarget = selectedPart.slot === 'upperLeg' ? 'lowerLeg' : 'lowerArm';
                    const coversLower = Boolean(selectedPart.coversSlots?.includes(lowerTarget));

                    return (
                      <>
                        <div className="space-y-2 rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-2.5">
                          <div className="flex items-center gap-2">
                            <span className="w-16 text-[11px] text-amber-300">Length</span>
                            <input
                              type="range"
                              min="0.1"
                              max="2.5"
                              step="0.01"
                              value={lenVal}
                              onChange={(e) => updateLengthScale(parseFloat(e.target.value))}
                              className="flex-1"
                            />
                            <span className="w-10 text-right font-mono text-[11px] text-zinc-300">
                              {lenVal.toFixed(2)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="w-16 text-[11px] text-sky-300">Thickness</span>
                            <input
                              type="range"
                              min="0.1"
                              max="2.5"
                              step="0.01"
                              value={thickVal}
                              onChange={(e) => updateThicknessScale(parseFloat(e.target.value))}
                              className="flex-1"
                            />
                            <span className="w-10 text-right font-mono text-[11px] text-zinc-300">
                              {thickVal.toFixed(2)}
                            </span>
                          </div>
                        </div>

                        <div>
                          <span className="mb-1 block text-[11px] text-zinc-500">Fine Scale (X / Y / Z)</span>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                              <label key={axis} className="flex items-center gap-1 rounded bg-zinc-900 px-2 py-1">
                                <span className="text-[10px] font-bold text-zinc-500">{axis}</span>
                                <input
                                  type="number"
                                  step="0.05"
                                  value={tr.scale[idx]}
                                  onChange={(e) =>
                                    updateTransformAxis('scale', idx as 0 | 1 | 2, parseFloat(e.target.value) || 1)
                                  }
                                  className="w-full bg-transparent font-mono text-xs text-zinc-100 focus:outline-none"
                                />
                              </label>
                            ))}
                          </div>
                        </div>

                        {/* Rig Skinning & Span */}
                        <div className="space-y-2 border-t border-zinc-800/80 pt-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                              Rig Skinning
                            </span>
                            <div className="flex rounded-md bg-zinc-900 p-0.5">
                              {(['auto', 'rigid'] as const).map((mode) => (
                                <button
                                  key={mode}
                                  onClick={() => updatePartMeta(selectedPart.id, { skinMode: mode })}
                                  className={`rounded px-2 py-0.5 text-[10px] font-semibold capitalize transition ${
                                    activeSkinMode === mode
                                      ? 'bg-sky-500 text-zinc-950'
                                      : 'text-zinc-400 hover:text-zinc-200'
                                  }`}
                                >
                                  {mode === 'auto' ? 'Auto Bend' : 'Rigid'}
                                </button>
                              ))}
                            </div>
                          </div>

                          {activeSkinMode === 'auto' && (
                            <div className="flex items-center gap-2">
                              <span className="w-20 text-[11px] text-zinc-400">Joint Blend</span>
                              <input
                                type="range"
                                min="0.03"
                                max="0.18"
                                step="0.005"
                                value={selectedPart.jointBlend ?? 0.085}
                                onChange={(e) =>
                                  updatePartMeta(selectedPart.id, { jointBlend: parseFloat(e.target.value) })
                                }
                                className="flex-1"
                              />
                              <span className="w-10 text-right font-mono text-[11px] text-zinc-400">
                                {(selectedPart.jointBlend ?? 0.085).toFixed(3)}
                              </span>
                            </div>
                          )}

                          {canCoverLower && (
                            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-2.5 py-1.5 text-[11px] text-zinc-300">
                              <input
                                type="checkbox"
                                checked={coversLower}
                                onChange={(e) =>
                                  updatePartMeta(selectedPart.id, {
                                    coversSlots: e.target.checked ? [lowerTarget] : [],
                                    skinMode: e.target.checked ? 'auto' : selectedPart.skinMode,
                                  })
                                }
                                className="accent-amber-500"
                              />
                              <span>
                                Full {selectedPart.slot === 'upperLeg' ? 'Leg' : 'Arm'} (covers {lowerTarget})
                              </span>
                            </label>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>

                {/* Instance & Delete Actions */}
                <div className="flex gap-2 border-t border-zinc-800/80 pt-3">
                  <button
                    onClick={() => createPartInstance(selectedPart.id)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                  >
                    <Copy className="h-3.5 w-3.5 text-sky-400" />
                    Make Instance
                  </button>
                  {selectedPart.isInstance && (
                    <button
                      onClick={() => deletePartInstance(selectedPart.id)}
                      className="flex items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-400 hover:bg-rose-500/20"
                      title="Delete Instance"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Save Default State Footer */}
          <div className="border-t border-zinc-800/80 p-3">
            <button
              onClick={handleSave}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
                manifestDirty
                  ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                  : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
              }`}
            >
              {saveToast ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  Saved Default State!
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  {manifestDirty ? 'Save Default State *' : 'Save Default State'}
                </>
              )}
            </button>
          </div>
        </aside>

        {/* Center 3D A-Pose Viewport */}
        <div className="min-w-0 flex-1">
          <Viewport3D />
        </div>
      </div>

      {/* Bottom Visual Asset Drawer */}
      <section className="flex h-[215px] shrink-0 flex-col border-t border-zinc-800 bg-zinc-950/95">
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800/80 px-4 py-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {slotKeys.map((slot) => (
              <button
                key={slot}
                onClick={() => setSlotFilter(slot)}
                className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                  slotFilter === slot
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                }`}
              >
                {slot}
              </button>
            ))}
          </div>

          <div className="relative w-56 shrink-0">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              placeholder="Search name or tag..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-900 py-1 pr-2.5 pl-8 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Horizontal/Grid Thumbnail Strip */}
        <div className="flex flex-1 items-center gap-2.5 overflow-x-auto px-4 py-2.5">
          {filteredParts.map((part) => {
            const selected = selectedAssetId === part.id;
            return (
              <button
                key={part.id}
                onClick={() => setSelectedAsset(part.id)}
                className={`group flex h-full w-28 shrink-0 flex-col overflow-hidden rounded-xl border p-1.5 text-left transition ${
                  selected
                    ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/40'
                    : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-600 hover:bg-zinc-900'
                }`}
              >
                <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-lg bg-zinc-950/90 p-1">
                  {part.thumbnail ? (
                    <img
                      src={part.thumbnail}
                      alt={part.name}
                      className="h-full w-full object-contain transition group-hover:scale-105"
                    />
                  ) : (
                    <span className="text-[10px] text-zinc-600">No Preview</span>
                  )}
                </div>
                <div className="mt-1.5 truncate text-[11px] font-semibold text-zinc-200">
                  {part.displayName ?? part.name}
                </div>
                <div className="flex items-center justify-between text-[10px] text-zinc-500">
                  <span>{part.slot}</span>
                  {part.isInstance && <span className="text-sky-400">inst</span>}
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
