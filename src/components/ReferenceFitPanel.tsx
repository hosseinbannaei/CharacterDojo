import React, { useMemo, useState } from 'react';
import { fitReferenceViews, type ReferenceFitProposal, type ReferenceView, type ReferenceViewKind } from '../engine/reference';
import { detectPoseWithFallback, type PoseDetectionResult } from '../engine/reference/poseDetector';
import { learnProportionPrior, type AuthorizedProportionExample, type LearnedPriorResult } from '../engine/reference/learnPrior';
import { extractSilhouetteSlices } from '../engine/silhouette/silhouetteTo3D';
import { estimateVioletAccent } from '../engine/reference/violetAccent';
import { useCharacterStore } from '../store/useCharacterStore';

type ViewAsset = {
  view: ReferenceView;
  preview: string;
  fileName: string;
  file: File;
  accent?: string;
  poseResult: PoseDetectionResult;
  crop: { left: number; top: number; right: number; bottom: number };
};
type Props = { className?: string; sourceKind?: 'image' | 'generated-image' };

const MAX_PIXELS = 30_000_000;
const MAX_SIDE = 1400;
const STATIONS = [0.91, 0.78, 0.66, 0.49, 0.28];

type CropPct = { left: number; top: number; right: number; bottom: number };
const WHOLE: CropPct = { left: 0, top: 0, right: 100, bottom: 100 };
function analyzeImage(file: File, kind: ReferenceViewKind, crop: CropPct = WHOLE): Promise<ViewAsset> {
  if (!file.type.startsWith('image/')) return Promise.reject(new Error('Choose a supported image file.'));
  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      void (async () => {
        try {
          if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > MAX_PIXELS) {
            throw new Error('Image is empty or too large (maximum 30 megapixels).');
          }
          const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
          const fullWidth = Math.max(1, Math.round(img.naturalWidth * scale));
          const fullHeight = Math.max(1, Math.round(img.naturalHeight * scale));
          const cropLeft = Math.floor(fullWidth * crop.left / 100);
          const cropRight = Math.floor(fullWidth * crop.right / 100);
          const cropTop = Math.floor(fullHeight * crop.top / 100);
          const cropBottom = Math.floor(fullHeight * crop.bottom / 100);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, cropRight - cropLeft);
          canvas.height = Math.max(1, cropBottom - cropTop);
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) throw new Error('Could not create an image analysis canvas.');
          ctx.drawImage(img, cropLeft / scale, cropTop / scale, canvas.width / scale, canvas.height / scale, 0, 0, canvas.width, canvas.height);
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
          if (box.width < 12 || box.height < 24) {
            throw new Error('Detected foreground is too small or occluded to estimate proportions safely. Prior project preserved.');
          }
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
          if (slices.length < 6) throw new Error('Insufficient silhouette evidence (fewer than 6 horizontal slices). Prior project preserved.');
          const widths = STATIONS.flatMap((station) => {
            const slice = slices.reduce((best, row) => Math.abs(row.yNorm - station) < Math.abs(best.yNorm - station) ? row : best, slices[0]);
            const spans = slice.spans;
            if (!spans.length) return [];
            const xMin = Math.min(...spans.map((s) => s.xMin)); const xMax = Math.max(...spans.map((s) => s.xMax));
            // convert normalized silhouette width back to image units, then normalize by body height
            return [{ station, halfWidth: Math.max(0, (xMax - xMin) * box.width * 0.5 / box.height), confidence: spans.length > 2 ? 0.45 : 0.78 }];
          });
          const poseResult = await detectPoseWithFallback(canvas, box);
          const view: ReferenceView = {
            id: `${kind}-${file.name}`,
            kind,
            bodyBox: box,
            landmarks: poseResult.landmarks,
            widths,
          };
          resolve({ view, preview: isolated.toDataURL('image/png'), fileName: file.name, file,
            poseResult,
            accent: estimateVioletAccent(pixels, mask),
            crop: { left: cropLeft, top: cropTop, right: cropRight, bottom: cropBottom } });
        } catch (error) {
          reject(error instanceof Error ? error : new Error('Could not read this image.'));
        } finally {
          URL.revokeObjectURL(url);
        }
      })();
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image could not be decoded.')); };
    img.src = url;
  });
}

const FIELD_LABELS: Record<string, string> = {
  shoulderWidth: 'Shoulder width', hipWidth: 'Hip width', torsoBulk: 'Torso depth / bulk',
  headScale: 'Head scale', armThickness: 'Arm thickness', legThickness: 'Leg thickness',
  torsoLength: 'Torso length', armLength: 'Arm length', legLength: 'Leg length',
};

export const ReferenceFitPanel: React.FC<Props> = ({ className = '', sourceKind = 'image' }) => {
  const currentProportions = useCharacterStore((s) => s.project.proportions);
  const updateProportions = useCharacterStore((s) => s.updateProportions);
  const setBuildMode = useCharacterStore((s) => s.setBuildMode);
  const updateMaterial = useCharacterStore((s) => s.updateMaterial);
  const updateFaceMask = useCharacterStore((s) => s.updateFaceMask);
  const [front, setFront] = useState<ViewAsset | null>(null);
  const [side, setSide] = useState<ViewAsset | null>(null);
  const [proposal, setProposal] = useState<ReferenceFitProposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [learned, setLearned] = useState<LearnedPriorResult | null>(null);
  const [includeInferred, setIncludeInferred] = useState(false);
  const [acceptedFields, setAcceptedFields] = useState<string[]>([]);
  const [columns, setColumns] = useState<Record<'front' | 'side', number | null>>({ front: null, side: null });
  const [cropPct, setCropPct] = useState<Record<'front' | 'side', CropPct>>({ front: WHOLE, side: WHOLE });
  const views = useMemo(() => [front?.view, side?.view].filter((v): v is ReferenceView => !!v), [front, side]);

  const load = async (file: File | undefined, kind: 'front' | 'side', selectedCrop = cropPct[kind]) => {
    if (!file) return;
    setBusy(true); setError(null); setProposal(null);
    try {
      if (!(selectedCrop.left >= 0 && selectedCrop.left < selectedCrop.right && selectedCrop.right <= 100
        && selectedCrop.top >= 0 && selectedCrop.top < selectedCrop.bottom && selectedCrop.bottom <= 100)) {
        throw new Error('Crop bounds must be ordered percentages between 0 and 100.');
      }
      const asset = await analyzeImage(file, kind, selectedCrop);
      if (kind === 'front') setFront(asset); else setSide(asset);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not analyze the selected image.');
    } finally { setBusy(false); }
  };

  const review = () => {
    try {
      setError(null);
      const next = fitReferenceViews(views, { sourceKind, prior: learned?.prior, currentProportions });
      setAcceptedFields(Object.entries(next.fields)
        .filter(([, field]) => field && !field.inferred && field.confidence >= 0.65)
        .map(([key]) => key));
      setProposal(next);
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not prepare a fit proposal.'); }
  };

  const apply = () => {
    if (!proposal) return;
    const accepted = Object.fromEntries(Object.entries(proposal.fields)
      .filter(([key, field]) => field && acceptedFields.includes(key) && (!field.inferred || (includeInferred
        && (learned?.holdoutEvaluation[key as keyof LearnedPriorResult['holdoutEvaluation']]?.improvement ?? 0) > 0)))
      .map(([key, field]) => [key, field!.value]));
    if (!Object.keys(accepted).length) { setError('Select the fields you want to apply.'); return; }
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
      {asset && <div className="mt-3 border-t border-white/10 pt-2">
        <label className="block text-[11px] text-slate-400">Crop preset
          <select value={columns[kind] === null ? 'custom' : columns[kind]} disabled={busy} onChange={(event) => {
            const preset = event.currentTarget.value;
            const value = preset === 'custom' || preset === 'all' ? null : Number(preset);
            const crop = preset === 'all' ? WHOLE : preset === 'custom' ? cropPct[kind] : { ...WHOLE, left: value! * 25, right: (value! + 1) * 25 };
            setColumns((current) => ({ ...current, [kind]: value }));
            setCropPct((current) => ({ ...current, [kind]: crop }));
          }} className="ml-2 rounded bg-slate-800 px-2 py-1 text-slate-200">
            <option value="custom">Custom bounds</option><option value="all">Whole image</option>{[0, 1, 2, 3].map((column) => <option key={column} value={column}>Equal column {column + 1}</option>)}
          </select>
        </label>
        <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-slate-400">
          {(['left', 'right', 'top', 'bottom'] as const).map((edge) => <label key={edge}>{edge} (%)
            <input type="number" min="0" max="100" step="0.1" value={cropPct[kind][edge]} disabled={busy}
              onChange={(event) => { const value = Number(event.currentTarget.value); setColumns((current) => ({ ...current, [kind]: null })); setCropPct((current) => ({ ...current, [kind]: { ...current[kind], [edge]: value } })); }}
              className="ml-2 w-20 rounded bg-slate-800 px-2 py-1 text-slate-100" />
          </label>)}
        </div>
        <button type="button" disabled={busy} onClick={() => void load(asset.file, kind)} className="mt-2 rounded bg-slate-700 px-2 py-1 text-[11px] text-white disabled:opacity-40">Apply crop</button>
        <p className="mt-1 text-[10px] text-slate-500">Applied source crop: x {asset.crop.left}–{asset.crop.right}, y {asset.crop.top}–{asset.crop.bottom} px (analysis resolution).</p>
      </div>}
    </div>
  );

  return <section className={`rounded-xl border border-white/10 bg-slate-900/60 p-4 ${className}`} aria-label="Reference fit authoring">
    <div className="mb-3">
      <h3 className="text-sm font-bold text-white">Reference fit</h3>
      <p className="mt-1 text-xs text-slate-400">Local image analysis proposes numeric proportions. Review each estimate before applying; no image or detector is stored in saved characters.</p>
      {front && (
        <p className="mt-1.5 rounded border border-sky-400/20 bg-sky-950/30 px-2 py-1 text-[11px] text-sky-200">
          Detector: {front.poseResult.statusMessage}
        </p>
      )}
    </div>
    <div className="grid gap-3 md:grid-cols-2">{viewCard('Front', front, 'front', setFront)}{viewCard('Side', side, 'side', setSide)}</div>
    {front?.accent && <button type="button" className="mt-2 flex items-center gap-2 rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-200"
      onClick={() => {
        if (!front.accent) return;
        updateMaterial({ accentColor: front.accent });
        updateFaceMask({ color: front.accent });
      }}>
      <span aria-hidden="true" className="h-3 w-3 rounded-full border border-white/50" style={{ background: front.accent }} />
      Apply suggested violet accent
    </button>}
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
      <div className="rounded-lg border border-amber-300/20 bg-amber-300/5 p-3">
        <p className="text-xs font-semibold text-amber-100">Proposal review</p>
        <p className="mt-1 text-[11px] text-slate-400">Select individual estimates. Hair, skirts, and tilted poses can inflate silhouette widths. Low-confidence estimates start unchecked.</p>
        <div className="mt-3 grid gap-1.5">
          {Object.entries(proposal.fields).map(([key, field]) => field && <div key={key} className="rounded bg-black/20 px-2 py-1.5 text-xs">
            <label className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-slate-300">
                <input type="checkbox" checked={acceptedFields.includes(key)}
                  disabled={field.inferred && !(includeInferred
                    && (learned?.holdoutEvaluation[key as keyof LearnedPriorResult['holdoutEvaluation']]?.improvement ?? 0) > 0)}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setAcceptedFields((current) => checked ? [...current, key] : current.filter((fieldKey) => fieldKey !== key));
                  }} />
                {FIELD_LABELS[key] ?? key}
              </span>
              <span className={field.inferred ? 'text-slate-500' : 'font-mono text-emerald-200'}>
                {field.value.toFixed(2)}× · {field.inferred ? 'default (excluded)' : `${Math.round(field.confidence * 100)}% confidence`}
              </span>
            </label>
            {field.excludedReason && <p className="mt-0.5 pl-5 text-[10px] text-amber-200/75">{field.excludedReason}</p>}
          </div>)}
        </div>
      </div>
      {proposal.warnings.length > 0 && <ul className="list-disc space-y-1 pl-5 text-[11px] text-amber-200/80">{proposal.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
    </div>}
  </section>;
};

export default ReferenceFitPanel;
