import { useState, type ChangeEvent } from 'react';
import { useCharacterStore } from '../store/useCharacterStore';
import { HAIR_LAB_RECIPE_STORAGE_KEY, parseHairRecipe } from '../engine/hair/recipe';
import type { ProceduralBody } from '../engine/schema/characterSchema';

const SLIDERS = [
  ['hairLength', 'Length', .4, 1.6],
  ['hairSpread', 'Spread', .65, 1.4],
  ['hairFlow', 'Flow and loose locks', 0, 1],
  ['hairSheen', 'Directional sheen', 0, 1],
] as const;

export function HairGroomPanel() {
  const body = useCharacterStore((state) => state.project.proceduralBody);
  const update = useCharacterStore((state) => state.updateProceduralBody);
  const setCamera = useCharacterStore((state) => state.setCameraPreset);
  const [importMessage, setImportMessage] = useState('');
  const canEquipRecipe = body.topology === 'segmented';

  function equipRecipe(json: string) {
    const recipe = parseHairRecipe(json);
    update({ hair: 'authored', hairRecipe: recipe });
    setImportMessage(`Equipped ${recipe.id}.`);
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
            {body.hairRecipe && <option value="authored" disabled={!canEquipRecipe}>Authored</option>}
          </select>
        </label>
        <button type="button" onClick={() => setCamera('hair')} className="rounded border border-violet-500/60 px-3 py-2 text-violet-100">
          Inspect hair
        </button>
      </div>
      <div className="space-y-2 border-t border-zinc-800 pt-2">
        <a className="text-violet-200 underline" href={`${import.meta.env.BASE_URL}hair-preview.html`} target="_blank" rel="noreferrer">
          Open Hair Lab
        </a>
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
