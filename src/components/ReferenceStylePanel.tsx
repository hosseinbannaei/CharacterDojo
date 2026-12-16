import { useState } from 'react';
import {
  applyReferenceStyle, makeShadowHarlequin, ReferenceStyleSchema, SHADOW_HARLEQUIN, type ReferenceStyle,
} from '../engine/reference/styleRecipe';
import { useCharacterStore } from '../store/useCharacterStore';

export function ReferenceStylePanel() {
  const project = useCharacterStore((state) => state.project);
  const loadProject = useCharacterStore((state) => state.loadProject);
  const [input, setInput] = useState('');
  const [review, setReview] = useState<ReferenceStyle | null>(null);
  const [error, setError] = useState('');
  return (
    <section className="space-y-3 rounded-lg border border-zinc-800 p-3 text-xs text-zinc-300" aria-label="Style translation">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Reference style</h3>
        <button type="button" onClick={() => loadProject(makeShadowHarlequin(project))}
          className="rounded border border-violet-400/60 bg-violet-950 px-3 py-2 font-semibold text-violet-100">
          Load Shadow Harlequin
        </button>
      </div>
      <details>
        <summary className="cursor-pointer">Review a recipe from an image model</summary>
        <p className="my-2 text-zinc-400">Give your image model a reference and the sample JSON format. Ask it to keep observed and inferred features separate, and list details the recipe cannot represent.</p>
        <button type="button" className="mb-2 rounded border border-zinc-700 px-2 py-1" onClick={() => {
          setInput(JSON.stringify(SHADOW_HARLEQUIN, null, 2));
          setReview(null);
          setError('');
        }}>Show sample JSON</button>
        <label className="block">
          Recipe JSON
          <textarea value={input} rows={6} onChange={(event) => { setInput(event.currentTarget.value); setReview(null); setError(''); }}
            className="mt-1 block w-full rounded border border-zinc-700 bg-zinc-950 p-2 font-mono" />
        </label>
        <button type="button" disabled={!input.trim()} className="my-2 rounded bg-zinc-800 px-3 py-2 disabled:opacity-50"
          onClick={() => {
            try {
              if (input.length > 20_000) throw new Error('Use a recipe under 20,000 characters.');
              setReview(ReferenceStyleSchema.parse(JSON.parse(input)));
              setError('');
            } catch (cause) { setError(cause instanceof Error ? cause.message : 'Invalid recipe.'); }
          }}>Review recipe</button>
        {error && <p role="alert" className="break-words text-red-300">{error}</p>}
        {review && <div className="space-y-2">
          <p className="font-semibold">{review.name}</p>
          <ul className="space-y-1">
            {review.evidence.map(({ feature, status }, index) => <li key={index}>{feature} <span className="text-zinc-400">· {status}</span></li>)}
          </ul>
          <button type="button" className="rounded bg-violet-300 px-3 py-2 font-semibold text-violet-950"
            onClick={() => loadProject(applyReferenceStyle(project, review))}>Apply reviewed style</button>
        </div>}
      </details>
    </section>
  );
}
