import { useMemo, useState, type ChangeEvent } from 'react';
import { useCharacterStore } from '../store/useCharacterStore';
import {
  duplicateGuide,
  findMirrorGuideId,
  mirrorGuideToCounterpart,
  reorderGuide,
  resetSingleGuide,
  updateGuidePoint,
  updateGuideProps,
  updateGuideRoot,
} from '../engine/hair/authoring';
import { compileHairRecipe } from '../engine/hair/compiler';
import { detectHairCollisions } from '../engine/hair/fitting';
import {
  createLongPonytailHairRecipe,
  HAIR_LAB_RECIPE_STORAGE_KEY,
  isUntouchedMidnightDuchessBaseRecipe,
  parseHairRecipe,
  resolveEditableHairRecipe,
  serializeHairRecipe,
  type HairGuide,
  type HairRecipe,
} from '../engine/hair/recipe';
import type { ProceduralBody } from '../engine/schema/characterSchema';

const SLIDERS = [
  ['hairLength', 'Length', .4, 1.6],
  ['hairSpread', 'Spread', .65, 1.4],
  ['hairFlow', 'Flow and loose locks', 0, 1],
  ['hairSheen', 'Directional sheen', 0, 1],
] as const;

const TIP_AXES: ReadonlyArray<[0 | 1 | 2, string]> = [
  [0, 'X'],
  [1, 'Y'],
  [2, 'Z'],
];

const HAIR_POINT_MIN = -8;
const HAIR_POINT_MAX = 8;
const NEUTRAL_CRANIUM_WIDTH = 0.73;

function pickDefaultGuide(guides: HairGuide[]): HairGuide | undefined {
  return guides.find((g) => /fringe|bang|brow/i.test(g.id)) ?? guides[0];
}

export function HairGroomPanel() {
  const body = useCharacterStore((state) => state.project.proceduralBody);
  const update = useCharacterStore((state) => state.updateProceduralBody);
  const setCamera = useCharacterStore((state) => state.setCameraPreset);
  const selectedGuideId = useCharacterStore((state) => state.hairSelectedGuideId) ?? '';
  const setSelectedGuideId = useCharacterStore((state) => state.setHairSelectedGuideId);
  const dragPlane = useCharacterStore((state) => state.hairDragPlane);
  const setDragPlane = useCharacterStore((state) => state.setHairDragPlane);
  const history = useCharacterStore((state) => state.hairHistory);
  const baselineRecipe = useCharacterStore((state) => state.hairBaselineRecipe);
  const storeCommitHairRecipe = useCharacterStore((state) => state.commitHairRecipe);
  const storeUndoHairRecipe = useCharacterStore((state) => state.undoHairRecipe);
  const storeRedoHairRecipe = useCharacterStore((state) => state.redoHairRecipe);
  const storeResetHairHistory = useCharacterStore((state) => state.resetHairHistory);

  const [importMessage, setImportMessage] = useState('');
  const [editingActive, setEditingActive] = useState(false);
  const [mirrorLinked, setMirrorLinked] = useState(false);

  const canEquipRecipe = body.topology === 'segmented';
  const recipe = body.hairRecipe;
  const isUntouchedDuchessBase = Boolean(recipe && isUntouchedMidnightDuchessBaseRecipe(recipe));
  const showGuideControls = Boolean(canEquipRecipe && recipe && body.hair === 'authored' && (!isUntouchedDuchessBase || editingActive));
  const activeGuide = recipe
    ? recipe.guides.find((g) => g.id === selectedGuideId) ?? pickDefaultGuide(recipe.guides)
    : undefined;
  const mirrorCounterpart = recipe && activeGuide ? findMirrorGuideId(recipe, activeGuide.id) : null;
  const tipPoint = activeGuide?.points[activeGuide.points.length - 1];

  const collisions = useMemo(() => {
    if (!recipe || !showGuideControls) return [];
    try {
      const headWidth = body.headRecipe ? body.headRecipe.craniumWidth / NEUTRAL_CRANIUM_WIDTH : 1;
      const compiled = compileHairRecipe(recipe, 'low', { headWidth });
      return detectHairCollisions(compiled, recipe, { headWidth });
    } catch {
      return [];
    }
  }, [recipe, showGuideControls, body.headRecipe?.craniumWidth]);

  function commitRecipe(next: HairRecipe, message?: string) {
    storeCommitHairRecipe(next);
    if (message) setImportMessage(message);
  }

  function applyWithOptionalMirror(next: HairRecipe, sourceGuideId: string, message?: string) {
    const finalRecipe = mirrorLinked ? mirrorGuideToCounterpart(next, sourceGuideId) : next;
    commitRecipe(finalRecipe, message);
  }

  function equipRecipe(json: string) {
    const parsed = parseHairRecipe(json);
    update({ hair: 'authored', hairRecipe: parsed });
    storeResetHairHistory(parsed);
    setSelectedGuideId(pickDefaultGuide(parsed.guides)?.id ?? null);
    setEditingActive(false);
    setImportMessage(`Equipped ${parsed.id}.`);
  }

  function beginGuideEditing() {
    if (!recipe || !canEquipRecipe) return;
    const resolved = resolveEditableHairRecipe(recipe, { useLayeredDuchessBob: true });
    const defaultGuide = pickDefaultGuide(resolved.guides);
    storeResetHairHistory(resolved);
    update({ hair: 'authored', hairRecipe: resolved });
    setSelectedGuideId(defaultGuide?.id ?? null);
    setEditingActive(true);
    setImportMessage(
      resolved.id !== recipe.id
        ? `Resolved ${recipe.id} to editable ${resolved.id}.`
        : `Editing ${resolved.id} guides.`,
    );
  }

  function handleUndo() {
    if (storeUndoHairRecipe()) setImportMessage('Undid last hair edit.');
  }

  function handleRedo() {
    if (storeRedoHairRecipe()) setImportMessage('Redid hair edit.');
  }

  function updateTipAxis(axis: 0 | 1 | 2, rawValue: string) {
    if (!recipe || !activeGuide) return;
    const parsedValue = Number(rawValue);
    if (!Number.isFinite(parsedValue)) return;
    const clamped = Math.min(HAIR_POINT_MAX, Math.max(HAIR_POINT_MIN, Number(parsedValue.toFixed(4))));
    const tipIndex = activeGuide.points.length - 1;
    if (tipIndex < 0) return;
    const current = activeGuide.points[tipIndex];
    if (clamped === current[axis]) return;
    const nextPoint: [number, number, number] = [
      axis === 0 ? clamped : current[0],
      axis === 1 ? clamped : current[1],
      axis === 2 ? clamped : current[2],
    ];
    try {
      const next = updateGuidePoint(recipe, activeGuide.id, tipIndex, nextPoint);
      applyWithOptionalMirror(next, activeGuide.id, `Updated ${activeGuide.id} tip ${TIP_AXES[axis][1]} to ${clamped.toFixed(2)}.`);
    } catch {
      setImportMessage('Tip value is outside the valid hair recipe range.');
    }
  }

  function equipLabRecipe() {
    try {
      const saved = localStorage.getItem(HAIR_LAB_RECIPE_STORAGE_KEY);
      if (saved) equipRecipe(saved);
      else setImportMessage('Make an edit in the Hair Lab to save your design first.');
    } catch {
      setImportMessage('The saved Hair Lab recipe could not be read. You can import its JSON file instead.');
    }
  }

  async function importRecipe(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > 200_000) {
      setImportMessage('Recipe exceeds the size limit.');
      return;
    }
    try {
      equipRecipe(await file.text());
    } catch {
      setImportMessage('Choose a valid Hair Lab recipe JSON file.');
    }
  }

  return (
    <fieldset className="space-y-3 rounded-lg border border-zinc-800 p-3 text-xs text-zinc-300">
      <legend className="px-1 font-semibold text-violet-200">Hair groom</legend>
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-2">
          Style
          <select value={body.hair} onChange={(event) => update({ hair: event.currentTarget.value as ProceduralBody['hair'] })}
            className="rounded border border-zinc-700 bg-zinc-900 p-2">
            <option value="none">None</option>
            <option value="crest">Crest</option>
            <option value="swept">Swept</option>
            <option value="twin-tails">Twin tails</option>
            {recipe && <option value="authored" disabled={!canEquipRecipe}>Authored</option>}
          </select>
        </label>
        <button type="button" onClick={() => setCamera('hair')} className="rounded border border-violet-500/60 px-3 py-2 text-violet-100">
          Inspect hair
        </button>
      </div>
      {canEquipRecipe && recipe && (
        <div className="space-y-2 border-t border-zinc-800 pt-2">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-zinc-400">Source: {recipe.id}</span>
            {(!showGuideControls || isUntouchedDuchessBase) && (
              <button
                type="button"
                onClick={beginGuideEditing}
                className="rounded border border-violet-500/60 px-2.5 py-1 text-violet-100"
              >
                {isUntouchedDuchessBase ? 'Begin editing layered bob' : 'Begin editing'}
              </button>
            )}
          </div>
          {showGuideControls && recipe.guides.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1">
                <button type="button" onClick={handleUndo} disabled={history.past.length === 0}
                  className="rounded border border-zinc-700 px-2 py-1 disabled:opacity-40">Undo</button>
                <button type="button" onClick={handleRedo} disabled={history.future.length === 0}
                  className="rounded border border-zinc-700 px-2 py-1 disabled:opacity-40">Redo</button>
                <select
                  aria-label="Drag plane"
                  value={dragPlane}
                  onChange={(e) => setDragPlane(e.currentTarget.value as 'front' | 'side' | 'depth')}
                  className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1"
                >
                  <option value="front">Front (XY)</option>
                  <option value="side">Side (ZY)</option>
                  <option value="depth">Depth (XZ)</option>
                </select>
              </div>
              <label className="block">
                Guide lock
                <select
                  value={activeGuide?.id ?? ''}
                  onChange={(event) => setSelectedGuideId(event.currentTarget.value)}
                  className="mt-1 block w-full rounded border border-zinc-700 bg-zinc-900 p-1.5"
                >
                  {recipe.guides.map((guide) => (
                    <option key={guide.id} value={guide.id}>
                      {guide.id}{guide.visible ? '' : ' (hidden)'}
                    </option>
                  ))}
                </select>
              </label>
              {activeGuide && (
                <>
                  <div className="flex flex-wrap items-center gap-1">
                    <button type="button" onClick={() => {
                      const res = duplicateGuide(recipe, activeGuide.id);
                      commitRecipe(res.recipe, `Duplicated ${activeGuide.id} → ${res.newGuideId}.`);
                      setSelectedGuideId(res.newGuideId);
                    }} className="rounded border border-zinc-700 px-2 py-1">Duplicate</button>
                    <button type="button" onClick={() => commitRecipe(reorderGuide(recipe, activeGuide.id, 'up'), `Moved ${activeGuide.id} up.`)}
                      className="rounded border border-zinc-700 px-2 py-1">Up</button>
                    <button type="button" onClick={() => commitRecipe(reorderGuide(recipe, activeGuide.id, 'down'), `Moved ${activeGuide.id} down.`)}
                      className="rounded border border-zinc-700 px-2 py-1">Down</button>
                    <button type="button" onClick={() => commitRecipe(resetSingleGuide(recipe, activeGuide.id, baselineRecipe), `Reset ${activeGuide.id}.`)}
                      className="rounded border border-zinc-700 px-2 py-1">Reset</button>
                    <button type="button" onClick={() => commitRecipe(updateGuideProps(recipe, activeGuide.id, { visible: !activeGuide.visible }))}
                      className="rounded border border-zinc-700 px-2 py-1">{activeGuide.visible ? 'Hide' : 'Show'}</button>
                  </div>
                  {mirrorCounterpart && (
                    <label className="flex items-center gap-2 text-zinc-300">
                      <input type="checkbox" checked={mirrorLinked} onChange={(e) => setMirrorLinked(e.currentTarget.checked)} />
                      Mirror to {mirrorCounterpart}
                    </label>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      Root azimuth ({activeGuide.root.azimuth.toFixed(0)}°)
                      <input type="range" min={-180} max={180} step={1} value={activeGuide.root.azimuth}
                        onChange={(e) => applyWithOptionalMirror(updateGuideRoot(recipe, activeGuide.id, { azimuth: e.currentTarget.valueAsNumber }), activeGuide.id)}
                        className="block w-full" />
                    </label>
                    <label className="block">
                      Root elevation ({activeGuide.root.elevation.toFixed(0)}°)
                      <input type="range" min={-10} max={85} step={1} value={activeGuide.root.elevation}
                        onChange={(e) => applyWithOptionalMirror(updateGuideRoot(recipe, activeGuide.id, { elevation: e.currentTarget.valueAsNumber }), activeGuide.id)}
                        className="block w-full" />
                    </label>
                    <label className="block">
                      Width ({activeGuide.width.toFixed(2)})
                      <input type="range" min={0.025} max={0.8} step={0.01} value={activeGuide.width}
                        onChange={(e) => applyWithOptionalMirror(updateGuideProps(recipe, activeGuide.id, { width: e.currentTarget.valueAsNumber }), activeGuide.id)}
                        className="block w-full" />
                    </label>
                    <label className="block">
                      Taper ({activeGuide.taper.toFixed(2)})
                      <input type="range" min={0.2} max={2} step={0.02} value={activeGuide.taper}
                        onChange={(e) => applyWithOptionalMirror(updateGuideProps(recipe, activeGuide.id, { taper: e.currentTarget.valueAsNumber }), activeGuide.id)}
                        className="block w-full" />
                    </label>
                    <label className="block">
                      Thickness ({activeGuide.thickness.toFixed(2)})
                      <input type="range" min={0.05} max={1} step={0.02} value={activeGuide.thickness}
                        onChange={(e) => applyWithOptionalMirror(updateGuideProps(recipe, activeGuide.id, { thickness: e.currentTarget.valueAsNumber }), activeGuide.id)}
                        className="block w-full" />
                    </label>
                    <label className="block">
                      Twist ({activeGuide.twist.toFixed(0)}°)
                      <input type="range" min={-180} max={180} step={1} value={activeGuide.twist}
                        onChange={(e) => applyWithOptionalMirror(updateGuideProps(recipe, activeGuide.id, { twist: e.currentTarget.valueAsNumber }), activeGuide.id)}
                        className="block w-full" />
                    </label>
                  </div>
                  {tipPoint && (
                    <div className="grid grid-cols-3 gap-2">
                      {TIP_AXES.map(([axis, label]) => (
                        <label key={label} className="block">
                          Tip {label}
                          <input
                            type="number"
                            step={0.01}
                            min={HAIR_POINT_MIN}
                            max={HAIR_POINT_MAX}
                            value={tipPoint[axis]}
                            onChange={(event) => updateTipAxis(axis, event.currentTarget.value)}
                            className="mt-1 block w-full rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1"
                          />
                        </label>
                      ))}
                    </div>
                  )}
                  {collisions.length > 0 && (
                    <p role="status" className="rounded border border-amber-500/40 bg-amber-950/30 px-2 py-1 text-amber-200">
                      {collisions.length} collision warning{collisions.length === 1 ? '' : 's'}: {collisions[0].message}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
      <div className="space-y-2 border-t border-zinc-800 pt-2">
        <a className="text-violet-200 underline" href={`${import.meta.env.BASE_URL}hair-preview.html`} target="_blank" rel="noreferrer">
          Open Hair Lab
        </a>
        <button type="button" onClick={() => equipRecipe(serializeHairRecipe(createLongPonytailHairRecipe()))} disabled={!canEquipRecipe}
          className="block rounded border border-violet-500/60 px-3 py-2 text-violet-100 disabled:opacity-40">
          Equip long ponytail preset
        </button>
        <button type="button" onClick={equipLabRecipe} disabled={!canEquipRecipe}
          className="block rounded border border-violet-500/60 px-3 py-2 text-violet-100 disabled:opacity-40">
          Equip saved Hair Lab recipe
        </button>
        <label className="block">
          Import Hair Lab recipe
          <input className="mt-1 block w-full text-xs" type="file" accept=".json,application/json"
            onChange={importRecipe} disabled={!canEquipRecipe} />
        </label>
        <p className="text-zinc-400">Authored hair uses the Hair Lab head profile on segmented bodies.</p>
        {importMessage && <p role="status">{importMessage}</p>}
      </div>
      {body.hair === 'twin-tails' && (
        <div className="grid grid-cols-2 gap-3">
          {SLIDERS.map(([field, label, min, max]) => <label key={field}>
            {label}
            <input className="block w-full" type="range" min={min} max={max} step={0.01}
              value={body[field]} onChange={(event) => update({ [field]: event.currentTarget.valueAsNumber })} />
          </label>)}
          <label className="flex items-center gap-2">Fringe
            <input type="color" value={body.fringeColor} onChange={(event) => update({ fringeColor: event.currentTarget.value })} />
          </label>
        </div>
      )}
    </fieldset>
  );
}
