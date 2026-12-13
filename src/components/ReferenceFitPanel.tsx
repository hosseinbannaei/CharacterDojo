import React, { useMemo, useState } from 'react';
import { fitReferenceViews, type ReferenceFitProposal, type ReferenceView, type ReferenceViewKind } from '../engine/reference';
import { learnProportionPrior, type AuthorizedProportionExample, type LearnedPriorResult } from '../engine/reference/learnPrior';
import { extractSilhouetteSlices } from '../engine/silhouette/silhouetteTo3D';
import { useCharacterStore } from '../store/useCharacterStore';

type ViewAsset = { view: ReferenceView; preview: string; fileName: string };
type Props = { className?: string; sourceKind?: 'image' | 'generated-image' };

const MAX_PIXELS = 30_000_000;
const MAX_SIDE = 1400;
const STATIONS = [0.91, 0.78, 0.66, 0.49, 0.28];

function analyzeImage(file: File, kind: ReferenceViewKind): Promise<ViewAsset> {
  if (!file.type.startsWith('image/')) return Promise.reject(new Error('Choose a supported image file.'));
  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > MAX_PIXELS) {
          throw new Error('Image is empty or too large (maximum 30 megapixels).');
        }
        const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Could not create an image analysis canvas.');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const rgba = pixels.data;
        const luma = (i: number) => (rgba[i] + rgba[i + 1] + rgba[i + 2]) / 3;
        let bgTotal = 0; let bgN = 0;
        const step = Math.max(1, Math.floor(Math.min(canvas.width, canvas.height) / 48));
        for (let x = 0; x < canvas.width; x += step) {
          for (const y of [0, canvas.height - 1]) { const i = (y * canvas.width + x) * 4; if (rgba[i + 3] > 16) { bgTotal += luma(i); bgN++; } }
        }
        for (let y = step; y < canvas.height; y += step) {
          for (const x of [0, canvas.width - 1]) { const i = (y * canvas.width + x) * 4; if (rgba[i + 3] > 16) { bgTotal += luma(i); bgN++; } }
        }
        const bgLuma = bgN ? bgTotal / bgN : 255;
        const transparentBg = bgN < 2;
        const darkOnLight = bgLuma > 128;
        const foreground = (x: number, y: number) => {
          const i = (y * canvas.width + x) * 4;
          if (rgba[i + 3] < 48) return false;
          if (transparentBg) return true;
          return darkOnLight ? luma(i) < bgLuma - 35 : luma(i) > bgLuma + 35;
        };
        const mask = ctx.createImageData(canvas.width, canvas.height);
        let left = canvas.width; let right = -1; let top = canvas.height; let bottom = -1;
        for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
          if (!foreground(x, y)) continue;
          left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
          const i = (y * canvas.width + x) * 4;
          mask.data[i] = 255; mask.data[i + 1] = 255; mask.data[i + 2] = 255; mask.data[i + 3] = 255;
        }
        if (right <= left || bottom <= top) throw new Error('No clear foreground silhouette was found. Use a plain background or a transparent PNG.');
        const box = { left, top, width: right - left + 1, height: bottom - top + 1 };
        // Build an isolated silhouette preview and transparent everything outside the foreground mask.
        const isolated = document.createElement('canvas'); isolated.width = canvas.width; isolated.height = canvas.height;
        const ictx = isolated.getContext('2d'); if (!ictx) throw new Error('Could not create a preview canvas.');
        const out = ictx.createImageData(canvas.width, canvas.height);
        for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) if (foreground(x, y)) {
          const i = (y * canvas.width + x) * 4;
          // Monochrome keeps the extracted boundary legible without implying material/color analysis.
          out.data[i] = 228; out.data[i + 1] = 232; out.data[i + 2] = 239; out.data[i + 3] = 255;
        }
        ictx.putImageData(out, 0, 0);
        const slices = extractSilhouetteSlices(mask, 48);
        if (!slices.length) throw new Error('The silhouette extractor could not find a usable body shape.');
        const widths = STATIONS.flatMap((station) => {
          const slice = slices.reduce((best, row) => Math.abs(row.yNorm - station) < Math.abs(best.yNorm - station) ? row : best, slices[0]);
          const spans = slice.spans;
          if (!spans.length) return [];
          const xMin = Math.min(...spans.map((s) => s.xMin)); const xMax = Math.max(...spans.map((s) => s.xMax));
          // convert normalized silhouette width back to image units, then normalize by body height
          return [{ station, halfWidth: Math.max(0, (xMax - xMin) * box.width * 0.5 / box.height), confidence: spans.length > 2 ? 0.5 : 0.78 }];
        });
        const view: ReferenceView = {
          id: `${kind}-${file.name}`,
          kind,
          bodyBox: box,
          widths,
        };
        resolve({ view, preview: isolated.toDataURL('image/png'), fileName: file.name });
      } catch (error) {
        reject(error instanceof Error ? error : new Error('Could not read this image.'));
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image could not be decoded.')); };
    img.src = url;
  });
}

const FIELD_LABELS: Record<string, string> = {
  shoulderWidth: 'Shoulder width', hipWidth: 'Hip width', torsoBulk: 'Torso bulk',
  headScale: 'Head scale', armThickness: 'Arm thickness', legThickness: 'Leg thickness',
};

export const ReferenceFitPanel: React.FC<Props> = ({ className = '', sourceKind = 'image' }) => {
  const updateProportions = useCharacterStore((s) => s.updateProportions);
  const setBuildMode = useCharacterStore((s) => s.setBuildMode);
  const [front, setFront] = useState<ViewAsset | null>(null);
  const [side, setSide] = useState<ViewAsset | null>(null);
  const [proposal, setProposal] = useState<ReferenceFitProposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [learned, setLearned] = useState<LearnedPriorResult | null>(null);
  const [includeInferred, setIncludeInferred] = useState(false);
  const views = useMemo(() => [front?.view, side?.view].filter((v): v is ReferenceView => !!v), [front, side]);

  const load = async (file: File | undefined, kind: 'front' | 'side') => {
    if (!file) return;
    setBusy(true); setError(null); setProposal(null);
    try {
      const asset = await analyzeImage(file, kind);
      if (kind === 'front') setFront(asset); else setSide(asset);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not analyze the selected image.');
    } finally { setBusy(false); }
  };

  const review = () => {
    try {
      setError(null);
      setProposal(fitReferenceViews(views, { sourceKind, prior: learned?.prior }));
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not prepare a fit proposal.'); }
  };

  const apply = () => {
    if (!proposal) return;
    const accepted = Object.fromEntries(Object.entries(proposal.fields)
      .filter(([key, field]) => field && (!field.inferred || (includeInferred
        && (learned?.holdoutEvaluation[key as keyof LearnedPriorResult['holdoutEvaluation']]?.improvement ?? 0) > 0)))
      .map(([key, field]) => [key, field!.value]));
    if (!Object.keys(accepted).length) { setError('No measured fields are available to apply.'); return; }
    updateProportions(accepted);
    setBuildMode('procedural');
    setError(null);
  };

  const viewCard = (label: string, asset: ViewAsset | null, kind: 'front' | 'side', setter: (value: ViewAsset | null) => void) => (
    <div className="rounded-lg border border-white/10 bg-black/20 p-3">
      <label className="mb-2 block text-xs font-semibold text-slate-300">{label} reference
        <input type="file" accept="image/*" disabled={busy} onChange={(e) => { void load(e.target.files?.[0], kind); e.currentTarget.value = ''; }} className="mt-1.5 block w-full text-xs text-slate-400 file:mr-2 file:rounded file:border-0 file:bg-slate-700 file:px-2 file:py-1.5 file:text-xs file:text-white" />
      </label>
      {asset ? <div className="flex items-center gap-3">
        <img src={asset.preview} alt={`${label} isolated silhouette preview`} className="h-32 w-20 rounded border border-white/10 bg-[linear-gradient(45deg,#20242b_25%,transparent_25%,transparent_75%,#20242b_75%),linear-gradient(45deg,#20242b_25%,transparent_25%,transparent_75%,#20242b_75%)] bg-[length:12px_12px] bg-[position:0_0,6px_6px] object-contain" />
        <div className="min-w-0 text-xs text-slate-400"><p className="truncate font-medium text-slate-200">{asset.fileName}</p><p className="mt-1">Isolated silhouette preview</p><button type="button" onClick={() => { setter(null); setProposal(null); }} className="mt-2 text-amber-300 hover:text-amber-200">Remove view</button></div>
      </div> : <p className="text-[11px] text-slate-500">Optional. Plain background and neutral pose improve the estimate.</p>}
    </div>
  );

  return <section className={`rounded-xl border border-white/10 bg-slate-900/60 p-4 ${className}`} aria-label="Reference fit authoring">
    <div className="mb-3"><h3 className="text-sm font-bold text-white">Reference fit</h3><p className="mt-1 text-xs text-slate-400">Local image analysis proposes numeric proportions. Review each estimate before applying; no image is uploaded.</p></div>
    <div className="grid gap-3 md:grid-cols-2">{viewCard('Front', front, 'front', setFront)}{viewCard('Side', side, 'side', setSide)}</div>
    <details className="mt-3 rounded border border-white/10 p-2 text-xs text-slate-300">
      <summary>Learn a prior from authorized examples</summary>
      <label className="mt-2 block">
        Numeric dataset JSON
        <input type="file" accept=".json,application/json" className="mt-1 block max-w-full"
          onChange={async (event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (!file) return;
            setLearned(null);
            setProposal(null);
            setIncludeInferred(false);
            try {
              if (file.size > 4_000_000) throw new Error('Choose a numeric dataset smaller than 4 MB.');
              const examples: unknown = JSON.parse(await file.text());
              if (!Array.isArray(examples)) throw new Error('The dataset must be an array of authorized examples.');
              setLearned(learnProportionPrior(examples as AuthorizedProportionExample[]));
              setError(null);
            } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not learn a prior.'); }
          }} />
      </label>
      <p className="my-2 text-slate-400">Include three or more examples with an ID, proportions, and authorization containing revision, SHA-256 content hash, and provenance. The dataset stays in this session.</p>
      {learned && <>
        <p>{learned.trainingCount} training examples · {learned.holdoutCount} holdout</p>
        <ul className="my-1 space-y-1">
          {Object.entries(learned.holdoutEvaluation).map(([field, result]) => <li key={field}>
            {FIELD_LABELS[field] ?? field}: learned {result.learnedMae.toFixed(3)} · neutral {result.neutralMae.toFixed(3)} error
          </li>)}
        </ul>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={includeInferred}
            onChange={(event) => setIncludeInferred(event.currentTarget.checked)} />
          Include inferred fields where the learned prior beats neutral on the holdout
        </label>
      </>}
    </details>
    <div className="mt-3 flex items-center gap-2"><button type="button" disabled={!front || busy} onClick={review} className="rounded-md bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40">{busy ? 'Analyzing…' : 'Review fit'}</button>{proposal && <button type="button" onClick={apply} className="rounded-md border border-emerald-400/50 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200">Apply reviewed fit</button>}</div>
    {error && <p role="alert" className="mt-3 rounded border border-red-400/30 bg-red-950/30 p-2 text-xs text-red-200">{error}</p>}
    {proposal && <div className="mt-4 space-y-3">
      <div className="rounded-lg border border-amber-300/20 bg-amber-300/5 p-3"><p className="text-xs font-semibold text-amber-100">Proposal review</p><p className="mt-1 text-[11px] text-slate-400">Review silhouette estimates and inferred fields separately. {learned ? 'The learned prior fills unobserved fields.' : 'Unobserved fields show neutral defaults.'}</p>
        <div className="mt-3 grid gap-1.5 sm:grid-cols-2">{Object.entries(proposal.fields).map(([key, field]) => field && <div key={key} className="flex items-center justify-between gap-2 rounded bg-black/20 px-2 py-1.5 text-xs"><span className="text-slate-300">{FIELD_LABELS[key] ?? key}</span><span className={field.inferred ? 'text-slate-500' : 'font-mono text-emerald-200'}>{field.value.toFixed(2)}× · {field.inferred ? 'inferred' : `${Math.round(field.confidence * 100)}% confidence`}</span></div>)}</div>
      </div>
      {proposal.warnings.length > 0 && <ul className="list-disc space-y-1 pl-5 text-[11px] text-amber-200/80">{proposal.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
    </div>}
  </section>;
};

export default ReferenceFitPanel;
