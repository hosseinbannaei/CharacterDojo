import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { AlertTriangle, Check, FileUp, RefreshCw, X } from 'lucide-react';
import { compileProceduralBody, makeProceduralCorrection } from '../engine/procedural/body';
import { wrapCanonicalMesh, type ModelWrapResult, type TriangleMeshData } from '../engine/reference/modelWrap';
import { useCharacterStore } from '../store/useCharacterStore';

interface AnchorRow { canonicalIndex: string; referenceIndex: string; confidence: string; }
const emptyAnchor = (): AnchorRow => ({ canonicalIndex: '', referenceIndex: '', confidence: '1' });

/** Local-only authoring panel for reviewed OBJ-to-Parametric mesh fitting. */
export const ModelWrapPanel: React.FC<{ onClose?: () => void }> = ({ onClose }) => {
  const project = useCharacterStore(s => s.project);
  const updateProceduralBody = useCharacterStore(s => s.updateProceduralBody);
  const setBuildMode = useCharacterStore(s => s.setBuildMode);
  const [reference, setReference] = useState<TriangleMeshData | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [anchors, setAnchors] = useState<AnchorRow[]>([emptyAnchor(), emptyAnchor(), emptyAnchor()]);
  const [maxDistance, setMaxDistance] = useState('0.18');
  const [maxDisplacement, setMaxDisplacement] = useState('0.12');
  const [result, setResult] = useState<ModelWrapResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState(false);

  // Always regenerate the exact continuous recipe without its prior correction. The resulting baseId
  // is used by the engine as a guard against applying a correction to changed recipe/proportions.
  const baseBuild = useMemo(() => {
    const body = { ...project.proceduralBody, topology: 'continuous' as const, correction: undefined };
    const batch = compileProceduralBody(body, project.proportions);
    const base = batch.find(p => p.slot === 'body') ?? batch[0];
    return { body, base, data: base ? geometryToMeshData(base.geometry) : null };
  }, [project.proceduralBody, project.proportions]);
  useEffect(() => () => { baseBuild.base?.geometry.dispose(); }, [baseBuild]);

  async function loadObj(file?: File) {
    setError(''); setResult(null); setApplied(false);
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) { setError('Choose an OBJ smaller than 50 MB.'); return; }
    setBusy(true);
    try {
      const object = new OBJLoader().parse(await file.text());
      object.updateMatrixWorld(true);
      const positions: number[] = [], indices: number[] = [];
      object.traverse(child => {
        if (!(child instanceof THREE.Mesh)) return;
        const position = child.geometry.getAttribute('position');
        if (!position) return;
        const offset = positions.length / 3;
        const matrix = child.matrixWorld;
        const point = new THREE.Vector3();
        for (let i = 0; i < position.count; i++) {
          point.fromBufferAttribute(position, i).applyMatrix4(matrix);
          positions.push(point.x, point.y, point.z);
        }
        const index = child.geometry.index;
        if (index) {
          for (let i = 0; i + 2 < index.count; i += 3) indices.push(offset + index.getX(i), offset + index.getX(i + 1), offset + index.getX(i + 2));
        } else {
          for (let i = 0; i + 2 < position.count; i += 3) indices.push(offset + i, offset + i + 1, offset + i + 2);
        }
      });
      if (!positions.length || !indices.length) throw new Error('The OBJ contains no triangulated mesh.');
      if (positions.length / 3 > 250_000) throw new Error('This preview is limited to 250,000 OBJ vertices.');
      setReference({ positions, indices }); setSourceName(file.name);
      setAnchors([emptyAnchor(), emptyAnchor(), emptyAnchor()]);
    } catch (cause) {
      setReference(null); setSourceName('');
      setError(cause instanceof Error ? cause.message : 'Could not read that OBJ file.');
    } finally { setBusy(false); }
  }

  function updateAnchor(index: number, patch: Partial<AnchorRow>) {
    setAnchors(rows => rows.map((row, i) => i === index ? { ...row, ...patch } : row));
    setResult(null); setApplied(false); setError('');
  }

  function fit() {
    setError(''); setResult(null); setApplied(false);
    if (!baseBuild.data || !reference) { setError('Load a reference OBJ first.'); return; }
    const rows = anchors.map((row, i) => {
      const canonicalIndex = Number(row.canonicalIndex), referenceIndex = Number(row.referenceIndex), confidence = Number(row.confidence);
      if (!row.canonicalIndex || !row.referenceIndex || !Number.isInteger(canonicalIndex) || !Number.isInteger(referenceIndex)) {
        throw new Error(`Anchor ${i + 1} needs valid vertex indices for both meshes.`);
      }
      if (canonicalIndex < 0 || canonicalIndex >= baseBuild.data!.positions.length / 3) throw new Error(`Anchor ${i + 1}: canonical vertex is outside the generated base mesh.`);
      if (referenceIndex < 0 || referenceIndex >= reference.positions.length / 3) throw new Error(`Anchor ${i + 1}: reference vertex is outside the OBJ.`);
      const o = referenceIndex * 3;
      return { id: `reviewed-${i + 1}`, canonicalVertex: canonicalIndex, referencePoint: [reference.positions[o], reference.positions[o + 1], reference.positions[o + 2]] as [number, number, number], confidence };
    });
    if (new Set(rows.map(row => row.canonicalVertex)).size !== rows.length || new Set(anchors.map(row => row.referenceIndex)).size !== anchors.length) {
      setError('Each reviewed pair must use a different vertex on both meshes.'); return;
    }
    try {
      setResult(wrapCanonicalMesh(reference, baseBuild.data, rows, {
        maxDistance: Number(maxDistance), maxDisplacement: Number(maxDisplacement), smoothingIterations: 3,
        rejectBackfaces: true,
      }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The fit could not be computed.'); }
  }

  function applyFit() {
    if (!result || !baseBuild.base) return;
    try {
      const correction = makeProceduralCorrection(baseBuild.base.geometry, result.mesh.positions);
      updateProceduralBody({ topology: 'continuous', correction });
      setBuildMode('procedural');
      setApplied(true); setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not apply this correction.'); }
  }

  const canonicalCount = baseBuild.data ? baseBuild.data.positions.length / 3 : 0;
  const referenceCount = reference ? reference.positions.length / 3 : 0;
  const safeToApply = !!result && result.diagnostics.coverage >= 0.8 && result.diagnostics.invertedFaces === 0;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="wrap-title">
      <section className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-950 shadow-2xl">
        <header className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div><h2 id="wrap-title" className="text-base font-bold text-zinc-100">Offline model wrap</h2><p className="mt-1 text-xs text-zinc-400">Local OBJ · reviewed landmarks · numeric correction</p></div>
          <button type="button" onClick={onClose} aria-label="Close model wrap" className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-white"><X size={18}/></button>
        </header>
        <div className="overflow-y-auto p-5">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400" htmlFor="wrap-obj">Reference model (OBJ)</label>
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="wrap-obj" className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm font-semibold text-zinc-100 hover:bg-zinc-700"><FileUp size={16}/> Choose local OBJ</label>
              <input id="wrap-obj" type="file" accept=".obj,text/plain" className="sr-only" onChange={event => void loadObj(event.target.files?.[0])}/>
              {sourceName && <span className="max-w-[280px] truncate text-sm text-emerald-300">{sourceName}</span>}
              {busy && <span className="text-xs text-amber-300">Reading locally…</span>}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">The selected file stays in this browser session. It is parsed locally and is not uploaded.</p>
          </div>

          <div className="mt-5">
            <div className="mb-2 flex items-end justify-between gap-3"><div><h3 className="text-sm font-semibold">Reviewed landmark pairs</h3><p className="mt-1 text-xs text-zinc-400">Match at least three canonical vertex indices to nearby OBJ vertex indices.</p></div><button type="button" onClick={() => { setAnchors(rows => [...rows, emptyAnchor()]); setResult(null); }} className="rounded-md px-2 py-1 text-xs font-semibold text-amber-300 hover:bg-zinc-800">+ Add pair</button></div>
            <div className="mb-2 flex gap-2 px-1 text-[10px] uppercase tracking-wider text-zinc-500"><span className="flex-1">Landmark</span><span className="w-24">Base index</span><span className="w-24">OBJ index</span><span className="w-20">Confidence</span></div>
            <div className="space-y-2">
              {anchors.map((row, i) => <div key={i} className="flex items-center gap-2">
                <span className="flex-1 text-xs text-zinc-300">{['Ground / left','Right / width','Crown / height'][i] ?? `Reviewed ${i + 1}`}</span>
                <input aria-label={`Landmark ${i + 1} canonical vertex index`} inputMode="numeric" type="number" min="0" max={canonicalCount - 1} value={row.canonicalIndex} onChange={e => updateAnchor(i, { canonicalIndex: e.target.value })} placeholder={`0–${Math.max(0,canonicalCount-1)}`} className="w-24 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-2 text-xs text-white outline-none focus:border-amber-400"/>
                <input aria-label={`Landmark ${i + 1} OBJ vertex index`} inputMode="numeric" type="number" min="0" max={referenceCount - 1} value={row.referenceIndex} onChange={e => updateAnchor(i, { referenceIndex: e.target.value })} placeholder={`0–${Math.max(0,referenceCount-1)}`} className="w-24 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-2 text-xs text-white outline-none focus:border-amber-400"/>
                <input aria-label={`Landmark ${i + 1} confidence`} inputMode="decimal" type="number" min="0.01" max="1" step="0.05" value={row.confidence} onChange={e => updateAnchor(i, { confidence: e.target.value })} className="w-20 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-2 text-xs text-white outline-none focus:border-amber-400"/>
                {anchors.length > 3 && <button type="button" aria-label={`Remove landmark ${i + 1}`} onClick={() => { setAnchors(rows => rows.filter((_, j) => i !== j)); setResult(null); }} className="rounded p-1 text-zinc-500 hover:text-red-300"><X size={15}/></button>}
              </div>)}
            </div>
            <p className="mt-2 text-[11px] text-zinc-500">Generated base: {canonicalCount.toLocaleString()} vertices · Reference: {referenceCount.toLocaleString()} vertices. Base recipe is regenerated without corrections before fitting.</p>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <label className="text-xs text-zinc-400">Maximum projection distance (m)<input value={maxDistance} onChange={e => {setMaxDistance(e.target.value);setResult(null);}} type="number" min="0.001" step="0.01" className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"/></label>
            <label className="text-xs text-zinc-400">Maximum vertex correction (m)<input value={maxDisplacement} onChange={e => {setMaxDisplacement(e.target.value);setResult(null);}} type="number" min="0.001" step="0.01" className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"/></label>
          </div>
          <button type="button" onClick={fit} disabled={!reference || busy} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-amber-300/30 bg-amber-400 px-4 py-2.5 text-sm font-bold text-zinc-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"><RefreshCw size={15}/> Compute fit</button>

          {error && <div role="alert" className="mt-4 rounded-lg border border-red-400/25 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</div>}
          {result && <div className="mt-5 rounded-xl border border-zinc-700 bg-zinc-900/70 p-4" aria-live="polite">
            <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-bold">Fit diagnostics</h3><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${safeToApply?'bg-emerald-400/15 text-emerald-300':'bg-amber-400/15 text-amber-200'}`}>{safeToApply?'READY TO APPLY':'REVIEW REQUIRED'}</span></div>
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <Metric label="Coverage" value={`${(result.diagnostics.coverage*100).toFixed(1)}%`}/><Metric label="RMS correction" value={`${result.diagnostics.rmsDisplacement.toFixed(4)} m`}/><Metric label="Max correction" value={`${result.diagnostics.maxDisplacement.toFixed(4)} m`}/><Metric label="Inverted faces" value={String(result.diagnostics.invertedFaces)}/>
            </div>
            <p className="mt-3 text-[11px] text-zinc-400">Registration: scale {result.diagnostics.fitScale.toFixed(4)} · translation [{result.diagnostics.fitTranslation.map(v=>v.toFixed(3)).join(', ')}] m · mean numeric correction [{result.diagnostics.meanCorrection.map(v=>v.toFixed(4)).join(', ')}] m</p>
            {result.diagnostics.warnings.length>0 && <ul className="mt-3 space-y-1 text-xs text-amber-200">{result.diagnostics.warnings.map(w=><li key={w} className="flex gap-2"><AlertTriangle size={14} className="shrink-0"/>{w}</li>)}</ul>}
            {!safeToApply && <p className="mt-2 text-xs text-zinc-400">Adjust correspondence or bounds until coverage is at least 80% and no faces are inverted.</p>}
            {applied && <p className="mt-3 flex items-center gap-2 text-xs font-semibold text-emerald-300"><Check size={15}/> Correction applied to the continuous procedural recipe.</p>}
          </div>}
        </div>
        <footer className="flex justify-end gap-2 border-t border-zinc-800 px-5 py-4">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-800">Close</button>
          <button type="button" onClick={applyFit} disabled={!safeToApply} className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-bold text-zinc-950 hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40">Apply reviewed fit</button>
        </footer>
      </section>
    </div>
  );
};

const Metric: React.FC<{ label:string; value:string }> = ({label,value}) => <div className="rounded-lg bg-black/20 p-2"><p className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</p><p className="mt-1 font-mono font-semibold text-zinc-100">{value}</p></div>;

function geometryToMeshData(geometry: THREE.BufferGeometry): TriangleMeshData {
  const position=geometry.getAttribute('position');
  const positions=Array.from(position.array as ArrayLike<number>);
  const indices=geometry.index ? Array.from(geometry.index.array as ArrayLike<number>) : Array.from({length:position.count},(_,i)=>i);
  return {positions,indices};
}
