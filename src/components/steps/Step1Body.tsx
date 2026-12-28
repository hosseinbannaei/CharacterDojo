import React, { useRef, useState } from 'react';
import { Dices, Image as ImageIcon, Layers, Sparkles, Swords, ChevronRight } from 'lucide-react';
import { WEAPON_PRESETS } from '../../engine/parts/proceduralWeapons';
import {
  buildPartsFromSilhouetteSlices,
  extractSilhouetteSlices,
} from '../../engine/silhouette/silhouetteTo3D';
import { ARCHETYPE_PRESETS, getCoveredSlotOwners, useCharacterStore } from '../../store/useCharacterStore';
import { PartPickerModal } from '../PartPickerModal';
import { ReferenceFitPanel } from '../ReferenceFitPanel';
import { ReferenceStylePanel } from '../ReferenceStylePanel';
import { HairGroomPanel } from '../HairGroomPanel';
import { BodyAuthoringPanel } from '../BodyAuthoringPanel';
import { ModelWrapPanel } from '../ModelWrapPanel';
import { WardrobePanel } from '../WardrobePanel';

const BODY_SLOT_BOXES = [
  { id: 'head', label: 'Head' },
  { id: 'hair', label: 'Hair / Hat' },
  { id: 'torso', label: 'Torso' },
  { id: 'neck', label: 'Neck' },
  { id: 'pelvis', label: 'Pelvis' },
  { id: 'upperArm', label: 'Upper Arms' },
  { id: 'lowerArm', label: 'Forearms' },
  { id: 'hand', label: 'Hands' },
  { id: 'upperLeg', label: 'Upper Legs' },
  { id: 'lowerLeg', label: 'Lower Legs' },
  { id: 'foot', label: 'Feet' },
  { id: 'weapon', label: 'Weapon' },
];

export const Step1Body: React.FC = () => {
  const project = useCharacterStore((s) => s.project);
  const manifest = useCharacterStore((s) => s.manifest);
  const setBuildMode = useCharacterStore((s) => s.setBuildMode);
  const setPart = useCharacterStore((s) => s.setPart);
  const updateProceduralBody = useCharacterStore((s) => s.updateProceduralBody);
  const transitionSource = useCharacterStore((s) => s.transitionSource);
  const transitionProgress = useCharacterStore((s) => s.transitionProgress);
  const setTransitionSource = useCharacterStore((s) => s.setTransitionSource);
  const setTransitionProgress = useCharacterStore((s) => s.setTransitionProgress);
  const setSilhouetteParts = useCharacterStore((s) => s.setSilhouetteParts);
  const updateProportions = useCharacterStore((s) => s.updateProportions);
  const applyArchetype = useCharacterStore((s) => s.applyArchetype);
  const randomizeModularParts = useCharacterStore((s) => s.randomizeModularParts);

  const [modalSlot, setModalSlot] = useState<{ id: string; label: string } | null>(null);
  const [imgSrc, setImgSrc] = useState<string | null>(null);
  const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [generatedReference, setGeneratedReference] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImgSrc(url);
    const img = new Image();
    img.onload = () => {
      loadedImgRef.current = img;
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = 320;
      canvas.height = Math.round((img.height / img.width) * 320);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      setCropRect({ x: 0, y: 0, w: canvas.width, h: canvas.height });
    };
    img.src = url;
  };

  const redrawCanvas = (rect: { x: number; y: number; w: number; h: number } | null) => {
    const canvas = canvasRef.current;
    const img = loadedImgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    if (rect && rect.w > 4 && rect.h > 4) {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    }
  };

  const handleGenerateFromSilhouette = () => {
    const img = loadedImgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !cropRect) return;

    const off = document.createElement('canvas');
    const scaleX = img.width / canvas.width;
    const scaleY = img.height / canvas.height;
    const sx = Math.max(0, Math.round(cropRect.x * scaleX));
    const sy = Math.max(0, Math.round(cropRect.y * scaleY));
    const sw = Math.max(16, Math.round(cropRect.w * scaleX));
    const sh = Math.max(16, Math.round(cropRect.h * scaleY));

    off.width = Math.min(256, sw);
    off.height = Math.min(256, sh);
    const ctx = off.getContext('2d')!;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, off.width, off.height);

    const data = ctx.getImageData(0, 0, off.width, off.height);
    const slices = extractSilhouetteSlices(data, 24);
    if (slices.length > 0) {
      const parts = buildPartsFromSilhouetteSlices(slices);
      setSilhouetteParts(parts);
    }
  };

  const resolveEquipped = (slot: string) => {
    const partId = project.parts[slot];
    if (!partId || partId === 'weapon/none') {
      return { name: 'Empty', thumbnail: undefined };
    }
    if (slot === 'weapon') {
      const w = WEAPON_PRESETS.find((x) => x.id === partId);
      return { name: w?.name ?? partId, thumbnail: undefined, isWeapon: true };
    }
    const entry = manifest?.slots[slot]?.find((e) => e.id === partId);
    return {
      name: entry?.displayName ?? entry?.name ?? partId,
      thumbnail: entry?.thumbnail,
    };
  };

  return (
    <div className="space-y-5">
      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-2 rounded-xl bg-zinc-900 p-1" aria-label="Body source">
        <button
          type="button"
          aria-pressed={project.buildMode === 'procedural'}
          onClick={() => setBuildMode('procedural')}
          className="flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold text-zinc-300 aria-pressed:bg-zinc-800 aria-pressed:text-amber-400"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Procedural
        </button>
        <button
          aria-pressed={project.buildMode === 'modular'}
          onClick={() => setBuildMode('modular')}
          className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
            project.buildMode === 'modular'
              ? 'bg-zinc-800 text-amber-400 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Gear Loadout
        </button>
        <button
          aria-pressed={project.buildMode === 'silhouette'}
          onClick={() => setBuildMode('silhouette')}
          className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
            project.buildMode === 'silhouette'
              ? 'bg-zinc-800 text-amber-400 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <ImageIcon className="h-3.5 w-3.5" />
          2D Silhouette
        </button>
      </div>

      {!project.anatomy?.enabled && <ReferenceStylePanel />}
      {project.buildMode === 'procedural' && <BodyAuthoringPanel />}
      {project.buildMode === 'procedural' && <WardrobePanel />}
      {project.buildMode === 'procedural' && !project.anatomy?.enabled && <HairGroomPanel />}

      {/* Quick Archetype Presets (Legacy modular / procedural only) */}
      {!project.anatomy?.enabled && (
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Class Archetypes
          </span>
          <button
            onClick={randomizeModularParts}
            className="flex items-center gap-1 rounded-md bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700"
          >
            <Dices className="h-3.5 w-3.5 text-amber-400" />
            Randomize
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {ARCHETYPE_PRESETS.map((a) => (
            <button
              key={a.id}
              onClick={() => applyArchetype(a.id)}
              className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-2.5 text-left transition hover:border-amber-500/60 hover:bg-zinc-800/90"
            >
              <div className="text-xs font-bold text-zinc-100">{a.label}</div>
              <div className="text-[10px] text-zinc-500">{a.subtitle}</div>
            </button>
          ))}
        </div>
      </div>
      )}

      {project.buildMode === 'procedural' ? (
        project.anatomy?.enabled ? null : (
        <fieldset className="grid grid-cols-2 gap-3 rounded-lg border border-zinc-800 p-3">
          <legend className="px-1 text-xs font-semibold text-amber-300">Generation</legend>
          <label className="space-y-1 text-xs text-zinc-300">
            <span>Body construction</span>
            <select value={project.proceduralBody.topology}
              onChange={(event) => updateProceduralBody({ topology: event.currentTarget.value === 'continuous' ? 'continuous' : 'segmented' })}
              className="block w-full rounded border border-zinc-700 bg-zinc-900 p-2">
              <option value="segmented">Segmented</option>
              <option value="continuous">Continuous</option>
            </select>
          </label>
          <label className="space-y-1 text-xs text-zinc-300">
            <span>Surface detail</span>
            <select value={project.proceduralBody.detail}
              onChange={(event) => updateProceduralBody({ detail: event.currentTarget.value as typeof project.proceduralBody.detail })}
              className="block w-full rounded border border-zinc-700 bg-zinc-900 p-2">
              <option value="isometric">Isometric</option>
              <option value="smooth">Smooth stylized</option>
              <option value="closeup">Close-up</option>
            </select>
          </label>
          <label className="space-y-1 text-xs text-zinc-300">
            <span>Silhouette</span>
            <select value={project.proceduralBody.profile}
              onChange={(event) => updateProceduralBody({ profile: event.currentTarget.value as typeof project.proceduralBody.profile })}
              className="block w-full rounded border border-zinc-700 bg-zinc-900 p-2">
              <option value="neutral">Balanced</option>
              <option value="vanguard">Vanguard</option>
              <option value="specter">Specter</option>
              <option value="hourglass">Hourglass</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-zinc-300">
            <input type="checkbox" checked={Boolean(project.proceduralBody.costume)}
              onChange={(e) => updateProceduralBody({ costume: e.currentTarget.checked
                ? { ruff: 1, skirt: 1, diamonds: 5, contrastGlove: true } : undefined })} />
            Ruffled costume
          </label>
          {project.proceduralBody.costume && (['ruff', 'skirt', 'diamonds'] as const).map((field) => (
            <label key={field} className="space-y-1 text-xs capitalize text-zinc-300">{field}
              <input className="block w-full" type="range" min={field === 'diamonds' ? 2 : 0}
                max={field === 'diamonds' ? 12 : 1.5} step={field === 'diamonds' ? 1 : 0.05}
                value={project.proceduralBody.costume?.[field]}
                onChange={(e) => {
                  const costume = project.proceduralBody.costume;
                  if (costume) updateProceduralBody({ costume: { ...costume, [field]: e.currentTarget.valueAsNumber } });
                }} />
            </label>
          ))}
          <label className="flex items-center gap-2 text-xs text-zinc-300">
            <input type="checkbox" checked={project.proceduralBody.cape}
              onChange={(event) => updateProceduralBody({ cape: event.currentTarget.checked })} />
            Flowing cape
          </label>
          <label className="flex items-center gap-2 text-xs text-zinc-300">
            <input type="checkbox" checked={project.proceduralBody.armor}
              onChange={(event) => updateProceduralBody({ armor: event.currentTarget.checked })} />
            Fitted armor
          </label>
          <label className="space-y-1 text-xs text-zinc-300">
            <span>Held prop</span>
            <select value={project.parts.weapon ?? 'weapon/none'}
              onChange={(event) => setPart('weapon', event.currentTarget.value)}
              className="block w-full rounded border border-zinc-700 bg-zinc-900 p-2">
              {WEAPON_PRESETS.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        </fieldset>
        )
      ) : project.buildMode === 'modular' ? (
        <div>
          <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Equipment & Body Slots
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(() => {
              const coveredBy = getCoveredSlotOwners(project.parts, manifest);
              return BODY_SLOT_BOXES.map((slot) => {
                const eq = resolveEquipped(slot.id);
                const coverOwner = coveredBy[slot.id];
                return (
                  <button
                    key={slot.id}
                    onClick={() => setModalSlot(slot)}
                    className={`group flex items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                      coverOwner
                        ? 'border-zinc-800/50 bg-zinc-900/30 opacity-65 hover:border-amber-500/40'
                        : 'border-zinc-800 bg-zinc-900/60 hover:border-amber-500/60 hover:bg-zinc-900'
                    }`}
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 p-1">
                      {eq.thumbnail && !coverOwner ? (
                        <img
                          src={eq.thumbnail}
                          alt={eq.name}
                          className="h-full w-full object-contain transition group-hover:scale-110"
                        />
                      ) : eq.isWeapon ? (
                        <Swords className="h-5 w-5 text-amber-400" />
                      ) : (
                        <span className="text-[10px] text-zinc-600">—</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400/90">
                        {slot.label}
                      </div>
                      <div className="truncate text-xs font-medium text-zinc-200">
                        {coverOwner ? (
                          <span className="text-[10px] text-sky-400">Covered by {coverOwner}</span>
                        ) : (
                          eq.name
                        )}
                      </div>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-600 group-hover:text-amber-400" />
                  </button>
                );
              });
            })()}
          </div>
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
          <div className="text-xs text-zinc-400">
            Upload a 2D silhouette image or sheet, drag a box around one character, and reconstruct a rigged 3D low-poly body.
          </div>
          <input
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            className="block w-full text-xs text-zinc-400 file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-zinc-200 hover:file:bg-zinc-700"
          />
          {imgSrc && (
            <>
              <canvas
                ref={canvasRef}
                className="w-full cursor-crosshair rounded-lg border border-zinc-700 bg-zinc-950"
                onMouseDown={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const sx = (e.clientX - r.left) * (e.currentTarget.width / r.width);
                  const sy = (e.clientY - r.top) * (e.currentTarget.height / r.height);
                  setDragStart({ x: sx, y: sy });
                }}
                onMouseMove={(e) => {
                  if (!dragStart) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  const cx = (e.clientX - r.left) * (e.currentTarget.width / r.width);
                  const cy = (e.clientY - r.top) * (e.currentTarget.height / r.height);
                  const next = {
                    x: Math.min(dragStart.x, cx),
                    y: Math.min(dragStart.y, cy),
                    w: Math.abs(cx - dragStart.x),
                    h: Math.abs(cy - dragStart.y),
                  };
                  setCropRect(next);
                  redrawCanvas(next);
                }}
                onMouseUp={() => setDragStart(null)}
              />
              <button
                onClick={handleGenerateFromSilhouette}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Generate 3D Rigged Body
              </button>
            </>
          )}
        </div>
      )}

      {project.buildMode === 'procedural' && !project.anatomy?.enabled && (
        <details className="rounded-lg border border-zinc-800 p-3 text-xs text-zinc-300">
          <summary className="cursor-pointer text-sm font-semibold">Preview a transformation</summary>
          <p className="my-2">Capture a starting form, then edit the generation, proportions, or appearance.</p>
          <div className="flex gap-2">
            <button type="button" className="rounded bg-zinc-800 px-3 py-2"
              onClick={() => setTransitionSource(project)}>
              Capture starting form
            </button>
            {transitionSource && <button type="button" className="rounded px-3 py-2"
              onClick={() => setTransitionSource(null)}>Clear</button>}
          </div>
          {transitionSource && <label className="mt-3 flex items-center gap-3">
            <span>Start → Current</span>
            <input type="range" min="0" max="1" step="0.02" value={transitionProgress}
              onChange={(event) => setTransitionProgress(event.currentTarget.valueAsNumber)} />
            <output>{Math.round(transitionProgress * 100)}%</output>
          </label>}
        </details>
      )}

      {!project.anatomy?.enabled && (
      <details className="rounded-lg border border-zinc-800 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-zinc-200">Fit from reference images</summary>
        <label className="mb-3 mt-2 flex items-center gap-2 text-xs text-zinc-300">
          <input type="checkbox" checked={generatedReference}
            onChange={(event) => setGeneratedReference(event.currentTarget.checked)} />
          AI-generated reference
        </label>
        <ReferenceFitPanel sourceKind={generatedReference ? 'generated-image' : 'image'} />
      </details>
      )}
      {!project.anatomy?.enabled && (
      <details className="rounded-lg border border-zinc-800 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-zinc-200">Wrap from a reference mesh</summary>
        <ModelWrapPanel />
      </details>
      )}

      {/* Rig Proportions vs Silhouette Thickness (Legacy V1 / Modular / Silhouette) */}
      {!project.anatomy?.enabled && (
      <div className="space-y-3 border-t border-zinc-800/80 pt-3">
        <div className="space-y-2">
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-amber-400/90">
            Rig Proportions (Bone Lengths)
          </span>
          {(
            [
              ['height', 'Height', 0.75, 1.4, 0.01],
              ['torsoLength', 'Torso Len', 0.7, 1.45, 0.01],
              ['armLength', 'Arm Len', 0.7, 1.5, 0.01],
              ['legLength', 'Leg Len', 0.7, 1.5, 0.01],
              ['shoulderWidth', 'Shoulders', 0.75, 1.5, 0.01],
              ['hipWidth', 'Hip Width', 0.75, 1.5, 0.01],
            ] as const
          ).map(([key, label, min, max, step]) => (
            <div key={key} className="flex items-center gap-3">
              <span className="w-24 text-xs text-zinc-400">{label}</span>
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={project.proportions[key]}
                onChange={(e) => updateProportions({ [key]: parseFloat(e.target.value) })}
                className="flex-1"
              />
              <span className="w-10 text-right font-mono text-[11px] text-zinc-400">
                {project.proportions[key].toFixed(2)}
              </span>
            </div>
          ))}
        </div>

        <div className="space-y-2 border-t border-zinc-800/60 pt-2.5">
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-sky-400/90">
            Silhouette Thickness (Cross-Section)
          </span>
          {(
            [
              ['bulk', 'Global Bulk', 0.65, 1.6, 0.01],
              ['torsoBulk', 'Torso Thick', 0.65, 1.7, 0.01],
              ['armThickness', 'Arm Thick', 0.55, 1.8, 0.01],
              ['legThickness', 'Leg Thick', 0.55, 1.8, 0.01],
              ['headScale', 'Head Scale', 0.7, 1.5, 0.01],
              ['handScale', 'Hand Scale', 0.7, 1.6, 0.01],
              ['footScale', 'Foot Scale', 0.7, 1.6, 0.01],
              ['weaponScale', 'Weapon', 0.6, 1.8, 0.05],
            ] as const
          ).map(([key, label, min, max, step]) => (
            <div key={key} className="flex items-center gap-3">
              <span className="w-24 text-xs text-zinc-400">{label}</span>
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={project.proportions[key]}
                onChange={(e) => updateProportions({ [key]: parseFloat(e.target.value) })}
                className="flex-1"
              />
              <span className="w-10 text-right font-mono text-[11px] text-zinc-400">
                {project.proportions[key].toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      </div>
      )}

      {/* Visual Thumbnail Picker Modal */}
      {modalSlot && (
        <PartPickerModal
          slot={modalSlot.id}
          slotLabel={modalSlot.label}
          onClose={() => setModalSlot(null)}
        />
      )}
    </div>
  );
};
