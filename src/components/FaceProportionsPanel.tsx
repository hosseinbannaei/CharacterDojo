import { useMemo, useState } from 'react';
import { Eye, EyeOff, RotateCcw, Undo2, Redo2, AlertTriangle, CheckCircle2, Box, Sliders, Users } from 'lucide-react';
import type { AnatomyHeadParams } from '../engine/anatomy/anatomySchema';
import { getCachedBlenderHeadPack, buildBlenderHeadGeometry, createDefaultBlenderHeadParams } from '../engine/head/blenderHeadRuntime';
import {
  FACE_REGION_META,
  FACE_REGION_ORDER,
  getFaceCageTopologyInfo,
  measureFaceProportions,
  setSingleVertexDelta,
  validateFaceVertexEdits,
  type FaceRegionId,
} from '../engine/head/faceCageTopology';
import {
  createDefaultFaceShapeConfig,
  FACE_ARCHETYPE_IDS,
  FACE_ARCHETYPE_META,
  FACE_PROFILE_CURVE_META,
  FACE_SHAPE_GROUP_META,
  FACE_SHAPE_VERSION,
  MAX_VERTEX_DELTA_METERS,
  type FaceArchetypeId,
  type FaceArchetypeWeights,
  type FaceProfileCurveKey,
  type FaceProfileCurves,
  type FaceShapeConfig,
  type FaceShapeGroupKey,
  type FaceVertexDelta,
} from '../engine/head/faceShapeSchema';
import {
  ALL_FACE_TEMPLATES,
  blendFaceShapeParams,
  createFaceTemplateConfig,
  FACE_ARCHETYPE_TEMPLATES,
  FACE_TEMPLATES,
  getFaceTemplate,
  type FaceTemplateId,
} from '../engine/head/faceTemplates';
import { DYNAMIC_FACE_PRESETS } from '../engine/face/dynamicFacePresets';
import { resolveHeadLandmarks } from '../engine/head/headLandmarks';
import type { FaceVertexDragAxis } from './FaceVertexHandles';
import { useCharacterStore } from '../store/useCharacterStore';

type SubTab = 'templates' | 'proportions' | 'vertices';

const QUICK_FACE_STYLES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'porcelain_doll', label: 'Porcelain' },
  { id: 'anime_sharp', label: 'Anime Sharp' },
  { id: 'comic_ink', label: 'Comic Ink' },
  { id: 'noir_glow_eyes', label: 'Noir Glow' },
  { id: 'noir_grin', label: 'Noir Grin' },
  { id: 'masc_clean', label: 'Masc Clean' },
  { id: 'masc_intense', label: 'Masc Intense' },
  { id: 'vesper_comic', label: 'Vesper' },
];

const REGION_LOOP_BUTTONS: ReadonlyArray<{ id: FaceRegionId; label: string }> = [
  { id: 'jaw', label: 'Jaw' },
  { id: 'chin', label: 'Chin' },
  { id: 'nose', label: 'Nose' },
  { id: 'mouth', label: 'Mouth' },
  { id: 'brow', label: 'Brow' },
  { id: 'cheek', label: 'Cheek' },
];

function blendArchetypeWeights(
  a: FaceArchetypeWeights | undefined,
  b: FaceArchetypeWeights | undefined,
  t: number,
): FaceArchetypeWeights {
  const k = Math.max(0, Math.min(1, t));
  const out: Record<string, number> = {};
  for (const id of FACE_ARCHETYPE_IDS) {
    const va = a?.[id] ?? 0;
    const vb = b?.[id] ?? 0;
    out[id] = Number((va + (vb - va) * k).toFixed(4));
  }
  return out as FaceArchetypeWeights;
}

function blendProfileCurves(
  a: FaceProfileCurves | undefined,
  b: FaceProfileCurves | undefined,
  t: number,
): FaceProfileCurves {
  const k = Math.max(0, Math.min(1, t));
  const out: Record<string, number> = {};
  for (const meta of FACE_PROFILE_CURVE_META) {
    const va = a?.[meta.key] ?? 0;
    const vb = b?.[meta.key] ?? 0;
    out[meta.key] = Number((va + (vb - va) * k).toFixed(4));
  }
  return out as FaceProfileCurves;
}

interface Props {
  head: AnatomyHeadParams;
  onUpdateHead: (patch: Partial<AnatomyHeadParams>) => void;
}

export function FaceProportionsPanel({ head, onUpdateHead }: Props) {
  const [subTab, setSubTab] = useState<SubTab>('templates');
  const [openGroup, setOpenGroup] = useState<FaceShapeGroupKey>('nose');
  const [curvesOpen, setCurvesOpen] = useState<boolean>(true);
  const [archetypesOpen, setArchetypesOpen] = useState<boolean>(true);
  const [autoMatchStyle, setAutoMatchStyle] = useState<boolean>(true);
  const [blendA, setBlendA] = useState<FaceTemplateId>('fem_porcelain');
  const [blendB, setBlendB] = useState<FaceTemplateId>('masc_chiseled');
  const [blendT, setBlendT] = useState<number>(0);

  const activeFacePresetId = useCharacterStore(
    (s) => s.project.anatomy?.dynamicFace?.presetId ?? head.faceStylePreset ?? 'vesper_comic',
  );

  const vertexEditEnabled = useCharacterStore((s) => s.faceVertexEditEnabled);
  const setVertexEditEnabled = useCharacterStore((s) => s.setFaceVertexEditEnabled);
  const showWireframe = useCharacterStore((s) => s.faceVertexShowWireframe);
  const setShowWireframe = useCharacterStore((s) => s.setFaceVertexShowWireframe);
  const regionFilter = useCharacterStore((s) => s.faceVertexRegionFilter);
  const setRegionFilter = useCharacterStore((s) => s.setFaceVertexRegionFilter);
  const selectedIds = useCharacterStore((s) => s.faceVertexSelectedIds);
  const setSelectedIds = useCharacterStore((s) => s.setFaceVertexSelectedIds);
  const dragAxis = useCharacterStore((s) => s.faceVertexDragAxis);
  const setDragAxis = useCharacterStore((s) => s.setFaceVertexDragAxis);
  const softRadiusMm = useCharacterStore((s) => s.faceVertexSoftRadiusMm);
  const setSoftRadiusMm = useCharacterStore((s) => s.setFaceVertexSoftRadiusMm);

  const mode = head.mode ?? 'generic';
  const pack = getCachedBlenderHeadPack();
  const faceShape: FaceShapeConfig = useMemo(
    () => head.faceShape ?? createDefaultFaceShapeConfig(),
    [head.faceShape],
  );

  const topologyInfo = useMemo(
    () => (pack ? getFaceCageTopologyInfo(pack, mode) : null),
    [pack, mode],
  );

  const savedEdits = faceShape.vertexEdits?.[mode];
  const editValidation = useMemo(() => {
    if (!topologyInfo) return null;
    return validateFaceVertexEdits(savedEdits, topologyInfo);
  }, [savedEdits, topologyInfo]);

  const liveMetrics = useMemo(() => {
    if (!pack) return null;
    const built = buildBlenderHeadGeometry(pack, {
      ...createDefaultBlenderHeadParams(),
      ...head,
      mode,
      subdivLevel: 1,
      faceting: 0,
    });
    try {
      const pins = resolveHeadLandmarks(built.geometry, mode, head.landmarkMaps?.[mode] as any).pins;
      return {
        metrics: measureFaceProportions(built.cagePositions, pins),
        safety: built.safety,
        appliedDeltaCount: built.appliedDeltaCount,
      };
    } finally {
      built.geometry.dispose();
    }
  }, [pack, head, mode]);

  const updateFaceShape = (nextShape: FaceShapeConfig) => {
    onUpdateHead({ faceShape: nextShape });
  };

  const setParamValue = (group: FaceShapeGroupKey, key: string, value: number) => {
    const clamped = Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0));
    const next = structuredClone(faceShape);
    (next.params[group] as Record<string, number>)[key] = Number(clamped.toFixed(4));
    updateFaceShape(next);
  };

  const resetGroup = (group: FaceShapeGroupKey) => {
    const next = structuredClone(faceShape);
    const g = next.params[group] as Record<string, number>;
    for (const key of Object.keys(g)) g[key] = 0;
    updateFaceShape(next);
  };

  const setProfileCurveValue = (key: FaceProfileCurveKey, value: number) => {
    const clamped = Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0));
    const next = structuredClone(faceShape);
    const curves = {
      ...(next.profileCurves ?? {
        craniumFullness: 0,
        foreheadCurve: 0,
        nasionDepth: 0,
        noseProfile: 0,
        lipPout: 0,
        chinDip: 0,
        jawSweep: 0,
        neckWidth: 0,
      }),
    };
    curves[key] = Number(clamped.toFixed(4));
    next.profileCurves = curves;
    updateFaceShape(next);
  };

  const resetProfileCurves = () => {
    const next = structuredClone(faceShape);
    next.profileCurves = {
      craniumFullness: 0,
      foreheadCurve: 0,
      nasionDepth: 0,
      noseProfile: 0,
      lipPout: 0,
      chinDip: 0,
      jawSweep: 0,
      neckWidth: 0,
    };
    updateFaceShape(next);
  };

  const setArchetypeWeight = (id: FaceArchetypeId, value: number) => {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
    const next = structuredClone(faceShape);
    const weights = {
      ...(next.archetypeWeights ?? {
        fem_porcelain: 0,
        fem_anime_sharp: 0,
        fem_semireal: 0,
        masc_bishounen: 0,
        masc_chiseled: 0,
      }),
    };
    weights[id] = Number(clamped.toFixed(4));
    next.archetypeWeights = weights;
    updateFaceShape(next);
  };

  const resetArchetypeWeights = () => {
    const next = structuredClone(faceShape);
    next.archetypeWeights = {
      fem_porcelain: 0,
      fem_anime_sharp: 0,
      fem_semireal: 0,
      masc_bishounen: 0,
      masc_chiseled: 0,
    };
    updateFaceShape(next);
  };

  const applyFaceStylePreset = (presetId: string) => {
    const entry = DYNAMIC_FACE_PRESETS.find((p) => p.id === presetId);
    if (!entry) return;
    const state = useCharacterStore.getState();
    const latestAnatomy = state.project.anatomy;
    if (!latestAnatomy) return;
    const latestHead = latestAnatomy.head ?? head;
    const latestDf = latestAnatomy.dynamicFace;
    state.commitAnatomy(
      {
        ...latestAnatomy,
        head: { ...latestHead, faceStylePreset: entry.id },
        dynamicFace: {
          enabled: true,
          presetId: entry.id,
          defaultExpression: latestDf?.defaultExpression ?? 'neutral',
          document: structuredClone(entry.create()),
        },
      },
      true,
    );
  };

  const applyTemplate = (id: FaceTemplateId) => {
    const tpl = getFaceTemplate(id);
    const nextShape = createFaceTemplateConfig(id, faceShape);
    if (id === blendA) setBlendT(0);
    else if (id === blendB) setBlendT(1);

    const isArchetype = Boolean(tpl.archetypeWeights);
    if (autoMatchStyle && isArchetype) {
      const state = useCharacterStore.getState();
      const latestAnatomy = state.project.anatomy;
      if (latestAnatomy) {
        const latestHead = latestAnatomy.head ?? head;
        const latestDf = latestAnatomy.dynamicFace;
        const styleEntry = tpl.suggestedFaceStyle
          ? DYNAMIC_FACE_PRESETS.find((p) => p.id === tpl.suggestedFaceStyle)
          : undefined;
        state.commitAnatomy(
          {
            ...latestAnatomy,
            head: {
              ...latestHead,
              mode: 'stylized',
              faceShape: nextShape,
              ...(tpl.suggestedFaceStyle ? { faceStylePreset: tpl.suggestedFaceStyle } : {}),
              ...(tpl.suggestedNormalSmooth !== undefined
                ? { faceNormalSmooth: tpl.suggestedNormalSmooth }
                : {}),
              ...(tpl.suggestedBlush !== undefined ? { cheekBlush: tpl.suggestedBlush } : {}),
            },
            ...(styleEntry
              ? {
                  dynamicFace: {
                    enabled: true,
                    presetId: styleEntry.id,
                    defaultExpression: latestDf?.defaultExpression ?? 'neutral',
                    document: structuredClone(styleEntry.create()),
                  },
                }
              : {}),
          },
          true,
        );
        return;
      }
    }

    updateFaceShape(nextShape);
  };

  const applyBlend = (t: number) => {
    setBlendT(t);
    const ta = getFaceTemplate(blendA);
    const tb = getFaceTemplate(blendB);
    const next = structuredClone(faceShape);
    next.templateId = t === 0 ? blendA : t === 1 ? blendB : `${blendA}_${blendB}_mix`;
    next.params = blendFaceShapeParams(ta.params, tb.params, t);
    next.archetypeWeights = blendArchetypeWeights(ta.archetypeWeights, tb.archetypeWeights, t);
    next.profileCurves = blendProfileCurves(ta.profileCurves, tb.profileCurves, t);
    updateFaceShape(next);
  };

  const selectRegionLoop = (regionId: FaceRegionId) => {
    if (!topologyInfo) return;
    const verts = topologyInfo.verticesByRegion[regionId] ?? [];
    const nextSet = new Set<number>();
    for (const vid of verts) {
      if (topologyInfo.lockedBoundary[vid] === 1) continue;
      nextSet.add(vid);
      if (faceShape.symmetry) {
        const partner = topologyInfo.mirrorPartner[vid];
        if (partner !== undefined && partner >= 0 && topologyInfo.lockedBoundary[partner] !== 1) {
          nextSet.add(partner);
        }
      }
    }
    if (nextSet.size > 0) {
      setRegionFilter(regionId);
      setSelectedIds(Array.from(nextSet));
    }
  };

  const resetAllParams = () => {
    const next = createDefaultFaceShapeConfig();
    next.symmetry = faceShape.symmetry;
    if (faceShape.vertexEdits) next.vertexEdits = structuredClone(faceShape.vertexEdits);
    updateFaceShape(next);
  };

  const setSymmetry = (symmetry: boolean) => {
    updateFaceShape({ ...structuredClone(faceShape), symmetry });
  };

  const writeDeltasForMode = (deltas: FaceVertexDelta[]) => {
    if (!topologyInfo) return;
    const next = structuredClone(faceShape);
    next.vertexEdits = {
      ...(next.vertexEdits ?? {}),
      [mode]: {
        version: FACE_SHAPE_VERSION,
        mode,
        topologySignature: topologyInfo.topologySignature,
        units: 'meters',
        space: 'head_local',
        deltas,
      },
    };
    updateFaceShape(next);
  };

  const primaryId = selectedIds[0];
  const primaryRegion =
    topologyInfo && primaryId !== undefined && primaryId < topologyInfo.vertCount
      ? topologyInfo.regionByVertex[primaryId]
      : null;
  const primaryLocked =
    topologyInfo && primaryId !== undefined && primaryId < topologyInfo.vertCount
      ? topologyInfo.lockedBoundary[primaryId] === 1
      : false;
  const primaryPartner =
    topologyInfo && primaryId !== undefined && primaryId < topologyInfo.vertCount
      ? topologyInfo.mirrorPartner[primaryId]
      : null;

  const currentDeltas = editValidation?.compatible ? editValidation.acceptedDeltas : [];
  const primaryDelta =
    currentDeltas.find((d) => d.vertexId === primaryId) ?? { vertexId: primaryId ?? 0, dx: 0, dy: 0, dz: 0 };

  const setPrimaryAxisMm = (axis: 'dx' | 'dy' | 'dz', mm: number) => {
    if (!topologyInfo || primaryId === undefined || primaryLocked) return;
    const meters = Math.max(-MAX_VERTEX_DELTA_METERS, Math.min(MAX_VERTEX_DELTA_METERS, (Number.isFinite(mm) ? mm : 0) * 0.001));
    const nextTarget = { dx: primaryDelta.dx, dy: primaryDelta.dy, dz: primaryDelta.dz, [axis]: meters };
    writeDeltasForMode(setSingleVertexDelta(currentDeltas, primaryId, nextTarget, topologyInfo, faceShape.symmetry));
  };

  const resetSelectedVerts = () => {
    if (!topologyInfo) return;
    const remove = new Set(selectedIds);
    if (faceShape.symmetry) {
      for (const id of selectedIds) remove.add(topologyInfo.mirrorPartner[id]);
    }
    writeDeltasForMode(currentDeltas.filter((d) => !remove.has(d.vertexId)));
  };

  const resetRegionVerts = () => {
    if (!topologyInfo || regionFilter === 'all') return;
    const remove = new Set(topologyInfo.verticesByRegion[regionFilter]);
    writeDeltasForMode(currentDeltas.filter((d) => !remove.has(d.vertexId)));
  };

  const resetAllVerts = () => {
    if (!topologyInfo) return;
    const next = structuredClone(faceShape);
    if (next.vertexEdits) {
      delete next.vertexEdits[mode];
    }
    updateFaceShape(next);
  };

  const filteredVerts = useMemo(() => {
    if (!topologyInfo) return [];
    const list =
      regionFilter === 'all' ? topologyInfo.editableVertices : topologyInfo.verticesByRegion[regionFilter];
    return list.slice(0, 60);
  }, [topologyInfo, regionFilter]);

  return (
    <div className="space-y-3 border-b border-slate-800/80 pb-3">
      {/* Progressive Disclosure Sub-tabs */}
      <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-700/60 bg-slate-950/60 p-1">
        {(
          [
            ['templates', 'Templates', Users],
            ['proportions', 'Proportions', Sliders],
            ['vertices', 'Vertices', Box],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setSubTab(id);
              if (id === 'vertices') setVertexEditEnabled(true);
            }}
            className={`flex items-center justify-center gap-1 rounded-md py-1 text-[10px] font-medium transition ${
              subTab === id
                ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/50'
                : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
            }`}
          >
            <Icon className="h-3 w-3" />
            {label}
          </button>
        ))}
      </div>

      {/* Safety / Topology Badge */}
      {liveMetrics && (
        <div
          className={`flex items-center justify-between rounded-md border px-2 py-1 text-[10px] ${
            liveMetrics.safety.safe
              ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
              : 'border-rose-500/50 bg-rose-950/40 text-rose-200'
          }`}
        >
          <span className="flex items-center gap-1">
            {liveMetrics.safety.safe ? (
              <CheckCircle2 className="h-3 w-3 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-3 w-3 text-rose-400" />
            )}
            {liveMetrics.safety.safe
              ? `Cage OK · ${liveMetrics.appliedDeltaCount} vertex edits`
              : `Warning: ${liveMetrics.safety.invertedQuadIds.length} inverted, ${liveMetrics.safety.degenerateQuadIds.length} collapsed`}
          </span>
          <span className="font-mono text-slate-400">
            {topologyInfo?.mode ?? mode}
          </span>
        </div>
      )}

      {/* Recoverable Incompatible Topology Banner */}
      {editValidation && !editValidation.compatible && (
        <div className="space-y-1.5 rounded-md border border-amber-500/50 bg-amber-950/40 p-2 text-[10px] text-amber-100">
          <div className="font-semibold text-amber-300">Incompatible saved vertex edits</div>
          <p className="text-amber-200/80">{editValidation.warnings[0]}</p>
          <button
            type="button"
            onClick={resetAllVerts}
            className="rounded bg-amber-500 px-2 py-0.5 font-medium text-zinc-950 hover:bg-amber-400"
          >
            Reset {mode} vertex edits
          </button>
        </div>
      )}

      {/* TAB 1: TEMPLATES */}
      {subTab === 'templates' && (
        <div className="space-y-2.5">
          {/* Auto-match toggle */}
          <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-800 bg-slate-950/60 px-2 py-1.5 text-[10px] text-slate-200">
            <span>Auto-match Style &amp; Shading</span>
            <input
              type="checkbox"
              checked={autoMatchStyle}
              onChange={(e) => setAutoMatchStyle(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-800 accent-amber-400"
            />
          </label>

          {/* Feminine Archetype Templates */}
          <div className="space-y-1.5">
            <div className="text-[9.5px] font-semibold uppercase tracking-wider text-rose-300/90">
              Feminine Archetypes
            </div>
            {FACE_ARCHETYPE_TEMPLATES.filter((t) => t.id.startsWith('fem_')).map((tpl) => {
              const active = faceShape.templateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl.id)}
                  className={`w-full rounded-lg border p-2 text-left transition ${
                    active
                      ? 'border-amber-400/70 bg-amber-500/10 text-slate-100'
                      : 'border-slate-700/70 bg-slate-900/60 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold">{tpl.label}</span>
                    <span className="text-[9px] text-slate-400">{tpl.subtitle}</span>
                  </div>
                  <div className="mt-0.5 text-[9px] text-slate-500">{tpl.referenceCues}</div>
                </button>
              );
            })}
          </div>

          {/* Masculine Archetype Templates */}
          <div className="space-y-1.5">
            <div className="text-[9.5px] font-semibold uppercase tracking-wider text-sky-300/90">
              Masculine Archetypes
            </div>
            {FACE_ARCHETYPE_TEMPLATES.filter((t) => t.id.startsWith('masc_')).map((tpl) => {
              const active = faceShape.templateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl.id)}
                  className={`w-full rounded-lg border p-2 text-left transition ${
                    active
                      ? 'border-amber-400/70 bg-amber-500/10 text-slate-100'
                      : 'border-slate-700/70 bg-slate-900/60 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold">{tpl.label}</span>
                    <span className="text-[9px] text-slate-400">{tpl.subtitle}</span>
                  </div>
                  <div className="mt-0.5 text-[9px] text-slate-500">{tpl.referenceCues}</div>
                </button>
              );
            })}
          </div>

          {/* Quick Face Style Pill Strip */}
          <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/50 p-2">
            <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-300">
              Quick Face Style
            </div>
            <div className="flex flex-wrap gap-1">
              {QUICK_FACE_STYLES.map((style) => {
                const active = activeFacePresetId === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => applyFaceStylePreset(style.id)}
                    className={`aaa-pill px-2 py-0.5 text-[9.5px] ${active ? 'aaa-pill-active' : ''}`}
                  >
                    {style.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Legacy Study Templates */}
          <div className="space-y-1.5">
            <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-400">
              Legacy Study Templates
            </div>
            {FACE_TEMPLATES.map((tpl) => {
              const active = faceShape.templateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl.id)}
                  className={`w-full rounded-lg border p-2 text-left transition ${
                    active
                      ? 'border-amber-400/70 bg-amber-500/10 text-slate-100'
                      : 'border-slate-700/70 bg-slate-900/60 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold">{tpl.label}</span>
                    <span className="text-[9px] text-slate-400">{tpl.subtitle}</span>
                  </div>
                  <div className="mt-0.5 text-[9px] text-slate-500">{tpl.referenceCues}</div>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/50 p-2">
            <div className="flex items-center justify-between text-[10px] font-semibold text-slate-300">
              <span>Archetype / Template Mixer</span>
              <span className="font-mono text-cyan-300">{Math.round(blendT * 100)}%</span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              <select
                value={blendA}
                onChange={(e) => setBlendA(e.target.value as FaceTemplateId)}
                className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200"
              >
                {ALL_FACE_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
              <select
                value={blendB}
                onChange={(e) => setBlendB(e.target.value as FaceTemplateId)}
                className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200"
              >
                {ALL_FACE_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>
            <input
              type="range"
              aria-label="Template Blend"
              min={0}
              max={1}
              step={0.02}
              value={blendT}
              onChange={(e) => applyBlend(parseFloat(e.target.value))}
              className="h-1 w-full cursor-pointer accent-amber-400"
            />
          </div>

          {liveMetrics && (
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg border border-slate-800 bg-slate-950/50 p-2 font-mono text-[9.5px] text-slate-300">
              <div>Eye gap/W: <span className="text-cyan-300">{liveMetrics.metrics.innerEyeGapToFaceWidth.toFixed(2)}</span></div>
              <div>Eye H/W: <span className="text-cyan-300">{liveMetrics.metrics.eyeHeightToEyeWidth.toFixed(2)}</span></div>
              <div>Nose P/D: <span className="text-cyan-300">{liveMetrics.metrics.noseProjectionToHeadDepth.toFixed(2)}</span></div>
              <div>Lip/Jaw: <span className="text-cyan-300">{liveMetrics.metrics.lipWidthToJawWidth.toFixed(2)}</span></div>
              <div>Mouth-Chin/H: <span className="text-cyan-300">{liveMetrics.metrics.mouthToChinToFaceHeight.toFixed(2)}</span></div>
              <div>Jaw/Cheek: <span className="text-cyan-300">{liveMetrics.metrics.jawWidthToCheekWidth.toFixed(2)}</span></div>
            </div>
          )}

          <button
            type="button"
            onClick={resetAllParams}
            className="flex w-full items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 py-1 text-[10px] text-slate-300 hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" /> Reset All Proportion Sliders
          </button>
        </div>
      )}

      {/* TAB 2: PROPORTIONS */}
      {subTab === 'proportions' && (
        <div className="space-y-2">
          <p className="text-[10px] text-slate-400">
            Sculpts actual 3D facial geometry. Bound 2D face artwork follows automatically.
          </p>

          {/* Profile & Silhouette Curves */}
          <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950/40">
            <button
              type="button"
              onClick={() => setCurvesOpen(!curvesOpen)}
              className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-[11px] font-semibold text-slate-200 hover:bg-slate-900/70"
            >
              <span>Profile &amp; Silhouette Curves</span>
              <span className="text-[9px] font-normal text-slate-400">
                {curvesOpen ? '▾' : '▸'} {FACE_PROFILE_CURVE_META.length} curves
              </span>
            </button>
            {curvesOpen && (
              <div className="space-y-2 border-t border-slate-800/80 p-2">
                <div className="flex items-center justify-between gap-2 text-[9px] text-slate-400">
                  <span>Macro side-profile &amp; jaw silhouette shaping.</span>
                  <button
                    type="button"
                    onClick={resetProfileCurves}
                    className="shrink-0 rounded border border-slate-700 px-1.5 py-0.5 text-[9px] text-slate-300 hover:bg-slate-800"
                  >
                    Reset
                  </button>
                </div>
                {FACE_PROFILE_CURVE_META.map((ctrl) => {
                  const val = faceShape.profileCurves?.[ctrl.key] ?? 0;
                  return (
                    <div key={ctrl.key} className="space-y-0.5">
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="text-slate-300">{ctrl.label}</span>
                        <input
                          type="number"
                          aria-label={`${ctrl.label} numeric`}
                          min={-1}
                          max={1}
                          step={0.05}
                          value={Number(val.toFixed(2))}
                          onChange={(e) => setProfileCurveValue(ctrl.key, parseFloat(e.target.value))}
                          className="w-12 rounded border border-slate-700 bg-slate-900 px-1 py-0 text-right font-mono text-[10px] text-cyan-200"
                        />
                      </div>
                      <input
                        type="range"
                        aria-label={ctrl.label}
                        min={-1}
                        max={1}
                        step={0.02}
                        value={val}
                        onChange={(e) => setProfileCurveValue(ctrl.key, parseFloat(e.target.value))}
                        className="h-1 w-full cursor-pointer accent-amber-400"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Archetype Weights */}
          <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950/40">
            <button
              type="button"
              onClick={() => setArchetypesOpen(!archetypesOpen)}
              className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-[11px] font-semibold text-slate-200 hover:bg-slate-900/70"
            >
              <span>Archetype Weights</span>
              <span className="text-[9px] font-normal text-slate-400">
                {archetypesOpen ? '▾' : '▸'} {FACE_ARCHETYPE_META.length} morphs
              </span>
            </button>
            {archetypesOpen && (
              <div className="space-y-2 border-t border-slate-800/80 p-2">
                <div className="flex items-center justify-between gap-2 text-[9px] text-slate-400">
                  <span>Mix feminine &amp; masculine archetypes freely.</span>
                  <button
                    type="button"
                    onClick={resetArchetypeWeights}
                    className="shrink-0 rounded border border-slate-700 px-1.5 py-0.5 text-[9px] text-slate-300 hover:bg-slate-800"
                  >
                    Reset
                  </button>
                </div>
                {FACE_ARCHETYPE_META.map((arch) => {
                  const val = faceShape.archetypeWeights?.[arch.id] ?? 0;
                  return (
                    <div key={arch.id} className="space-y-0.5">
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="text-slate-300">
                          <span className={arch.gender === 'feminine' ? 'text-rose-300' : 'text-sky-300'}>
                            {arch.gender === 'feminine' ? 'Fem' : 'Masc'}
                          </span>{' '}
                          · {arch.label}
                        </span>
                        <input
                          type="number"
                          aria-label={`${arch.label} weight numeric`}
                          min={0}
                          max={1}
                          step={0.05}
                          value={Number(val.toFixed(2))}
                          onChange={(e) => setArchetypeWeight(arch.id, parseFloat(e.target.value))}
                          className="w-12 rounded border border-slate-700 bg-slate-900 px-1 py-0 text-right font-mono text-[10px] text-cyan-200"
                        />
                      </div>
                      <input
                        type="range"
                        aria-label={`${arch.label} weight`}
                        min={0}
                        max={1}
                        step={0.02}
                        value={val}
                        onChange={(e) => setArchetypeWeight(arch.id, parseFloat(e.target.value))}
                        className="h-1 w-full cursor-pointer accent-cyan-300"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {FACE_SHAPE_GROUP_META.map((grp) => {
            const isOpen = openGroup === grp.key;
            const values = faceShape.params[grp.key] as Record<string, number>;
            return (
              <div key={grp.key} className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950/40">
                <button
                  type="button"
                  onClick={() => {
                    setOpenGroup(isOpen ? 'nose' : grp.key);
                  }}
                  className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-[11px] font-semibold text-slate-200 hover:bg-slate-900/70"
                >
                  <span>{grp.label}</span>
                  <span className="text-[9px] font-normal text-slate-400">
                    {isOpen ? '▾' : '▸'} {grp.controls.length} axes
                  </span>
                </button>
                {isOpen && (
                  <div className="space-y-2 border-t border-slate-800/80 p-2">
                    <div className="flex items-center justify-between gap-2 text-[9px] text-slate-400">
                      <span>{grp.description}</span>
                      <button
                        type="button"
                        onClick={() => resetGroup(grp.key)}
                        className="shrink-0 rounded border border-slate-700 px-1.5 py-0.5 text-[9px] text-slate-300 hover:bg-slate-800"
                      >
                        Reset
                      </button>
                    </div>
                    {grp.controls.map((ctrl) => {
                      const val = values[ctrl.key] ?? 0;
                      return (
                        <div key={ctrl.key} className="space-y-0.5">
                          <div className="flex items-center justify-between gap-1 text-[10px]">
                            <span className="text-slate-300">{ctrl.label}</span>
                            <input
                              type="number"
                              aria-label={`${ctrl.label} numeric`}
                              min={-1}
                              max={1}
                              step={0.05}
                              value={Number(val.toFixed(2))}
                              onChange={(e) => setParamValue(grp.key, ctrl.key, parseFloat(e.target.value))}
                              className="w-12 rounded border border-slate-700 bg-slate-900 px-1 py-0 text-right font-mono text-[10px] text-cyan-200"
                            />
                          </div>
                          <input
                            type="range"
                            aria-label={ctrl.label}
                            min={-1}
                            max={1}
                            step={0.02}
                            value={val}
                            onChange={(e) => setParamValue(grp.key, ctrl.key, parseFloat(e.target.value))}
                            className="h-1 w-full cursor-pointer accent-cyan-300"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: DIRECT VERTEX AUTHORING */}
      {subTab === 'vertices' && (
        <div className="space-y-2.5 text-[10px]">
          <p className="text-slate-400">
            Directly edits the actual {topologyInfo?.vertCount ?? 318}-vertex base cage in head-local millimeters (distinct from 2D artwork pins).
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex cursor-pointer items-center justify-between rounded border border-slate-700 bg-slate-900 px-2 py-1">
              <span>Vertex Overlay</span>
              <input
                type="checkbox"
                checked={vertexEditEnabled}
                onChange={(e) => setVertexEditEnabled(e.target.checked)}
                className="accent-amber-400"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded border border-slate-700 bg-slate-900 px-2 py-1">
              <span>Cage Wire</span>
              <input
                type="checkbox"
                checked={showWireframe}
                onChange={(e) => setShowWireframe(e.target.checked)}
                className="accent-cyan-400"
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-1.5 text-slate-200">
              <input
                type="checkbox"
                checked={faceShape.symmetry}
                onChange={(e) => setSymmetry(e.target.checked)}
                className="accent-cyan-400"
              />
              Mirror Symmetry ({faceShape.symmetry ? 'Linked' : 'Asymmetric'})
            </label>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-slate-400">
              <span>Drag Axis</span>
              <span className="font-mono text-cyan-300">{dragAxis.toUpperCase()}</span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(['view', 'x', 'y', 'z'] as FaceVertexDragAxis[]).map((ax) => (
                <button
                  key={ax}
                  type="button"
                  onClick={() => setDragAxis(ax)}
                  className={`rounded border py-0.5 font-mono uppercase ${
                    dragAxis === ax
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  {ax}
                </button>
              ))}
            </div>
          </div>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-slate-400">
              <span>Soft Selection Radius</span>
              <span className="font-mono text-cyan-300">{softRadiusMm.toFixed(0)} mm</span>
            </div>
            <input
              type="range"
              min={0}
              max={35}
              step={1}
              value={softRadiusMm}
              onChange={(e) => setSoftRadiusMm(parseFloat(e.target.value))}
              className="h-1 w-full accent-cyan-300"
            />
          </label>

          <div className="space-y-1">
            <div className="text-slate-400">Select Region Loop</div>
            <div className="grid grid-cols-3 gap-1">
              {REGION_LOOP_BUTTONS.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => selectRegionLoop(btn.id)}
                  className={`rounded border py-0.5 text-[9.5px] font-medium transition ${
                    regionFilter === btn.id
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-slate-400">Region Filter</div>
            <select
              aria-label="Vertex region filter"
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value as FaceRegionId | 'all')}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-200"
            >
              <option value="all">All Editable Regions</option>
              {FACE_REGION_ORDER.map((rid) => (
                <option key={rid} value={rid}>
                  {FACE_REGION_META[rid].label} ({topologyInfo?.verticesByRegion[rid].length ?? 0})
                </option>
              ))}
            </select>
          </div>

          {/* Vertex picker list */}
          <div className="max-h-24 overflow-y-auto rounded border border-slate-800 bg-slate-950/70 p-1">
            <div className="flex flex-wrap gap-1">
              {filteredVerts.map((vid) => {
                const isSel = selectedIds.includes(vid);
                const reg = topologyInfo?.regionByVertex[vid];
                const isLocked = reg === 'neck_locked';
                return (
                  <button
                    key={vid}
                    type="button"
                    onClick={(e) => {
                      if (e.shiftKey) {
                        const set = new Set(selectedIds);
                        if (set.has(vid)) set.delete(vid);
                        else set.add(vid);
                        setSelectedIds(set.size ? Array.from(set) : [vid]);
                      } else {
                        setSelectedIds([vid]);
                      }
                    }}
                    className={`rounded px-1.5 py-0.5 font-mono text-[9px] ${
                      isSel
                        ? 'bg-amber-500 text-zinc-950 font-semibold'
                        : isLocked
                          ? 'bg-rose-950/70 text-rose-300'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    v{vid}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected vertex details + numeric XYZ delta input (mm) */}
          {primaryId !== undefined && (
            <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2">
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold text-amber-300">
                  Selected: v{primaryId} ({primaryRegion ? FACE_REGION_META[primaryRegion].label : '?'})
                </span>
                {primaryPartner !== null && primaryPartner !== primaryId && faceShape.symmetry && (
                  <span className="font-mono text-[9px] text-cyan-300">↔ v{primaryPartner}</span>
                )}
              </div>
              {primaryLocked ? (
                <div className="rounded bg-rose-950/50 px-2 py-1 text-[9.5px] text-rose-200">
                  {topologyInfo?.lockReasons[primaryId] || 'Locked safety boundary'}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {(['dx', 'dy', 'dz'] as const).map((ax) => (
                    <label key={ax} className="space-y-0.5">
                      <span className="block font-mono text-[9px] uppercase text-slate-400">
                        {ax[1]} (mm)
                      </span>
                      <input
                        type="number"
                        aria-label={`Vertex delta ${ax[1]} mm`}
                        min={-40}
                        max={40}
                        step={0.5}
                        value={Number((primaryDelta[ax] * 1000).toFixed(1))}
                        onChange={(e) => setPrimaryAxisMm(ax, parseFloat(e.target.value))}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-1 py-0.5 font-mono text-[10px] text-cyan-200"
                      />
                    </label>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-3 gap-1 pt-1">
                <button
                  type="button"
                  onClick={resetSelectedVerts}
                  className="rounded border border-slate-700 bg-slate-900 py-0.5 text-[9px] text-slate-300 hover:bg-slate-800"
                >
                  Reset Vert
                </button>
                <button
                  type="button"
                  disabled={regionFilter === 'all'}
                  onClick={resetRegionVerts}
                  className="rounded border border-slate-700 bg-slate-900 py-0.5 text-[9px] text-slate-300 hover:bg-slate-800 disabled:opacity-35"
                >
                  Reset Region
                </button>
                <button
                  type="button"
                  onClick={resetAllVerts}
                  className="rounded border border-rose-800/70 bg-rose-950/40 py-0.5 text-[9px] text-rose-200 hover:bg-rose-900/50"
                >
                  Reset All
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function PortraitToolbar() {
  const yaw = useCharacterStore((s) => s.portraitYaw);
  const cameraPreset = useCharacterStore((s) => s.cameraPreset);
  const setCameraPreset = useCharacterStore((s) => s.setCameraPreset);
  const hairVisible = useCharacterStore((s) => s.anatomyHairVisible);
  const setHairVisible = useCharacterStore((s) => s.setAnatomyHairVisible);
  const undoAnatomy = useCharacterStore((s) => s.undoAnatomy);
  const redoAnatomy = useCharacterStore((s) => s.redoAnatomy);
  const canUndo = useCharacterStore((s) => s.anatomyUndoStack.length > 0);
  const canRedo = useCharacterStore((s) => s.anatomyRedoStack.length > 0);

  return (
      <div className="flex flex-wrap items-center gap-1">
        {(['front', 'three_quarter', 'profile', 'face'] as const).map((cam) => (
          <button
            key={cam}
            type="button"
            onClick={() => setCameraPreset(cam)}
            className={`aaa-pill px-2 py-0.5 text-[10px] ${cameraPreset === cam && !yaw ? 'aaa-pill-active' : ''}`}
          >
            {cam === 'three_quarter' ? '3/4' : cam === 'face' ? 'Close' : cam[0].toUpperCase() + cam.slice(1)}
          </button>
        ))}
        {[35, 90].map(angle => (
          <button key={angle} type="button" title="Turn the close-up camera"
            onClick={() => setCameraPreset('face', angle)}
            className={`aaa-pill px-2 py-0.5 text-[10px] ${cameraPreset === 'face' && yaw === angle ? 'aaa-pill-active' : ''}`}>
            {angle}°
          </button>
        ))}
        <button
          type="button"
          onClick={() => setHairVisible(!hairVisible)}
          className="aaa-pill ml-auto gap-1 px-2 py-0.5 text-[10px]"
          title="Temporarily toggle hair for geometry review"
        >
          {hairVisible ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
          {hairVisible ? 'Hide Hair' : 'Show Hair'}
        </button>
        <button
          type="button"
          disabled={!canUndo}
          onClick={() => undoAnatomy()}
          className="aaa-pill p-1 text-[10px] disabled:opacity-35"
          title="Undo"
          aria-label="Undo"
        >
          <Undo2 className="h-3 w-3" />
        </button>
        <button
          type="button"
          disabled={!canRedo}
          onClick={() => redoAnatomy()}
          className="aaa-pill p-1 text-[10px] disabled:opacity-35"
          title="Redo"
          aria-label="Redo"
        >
          <Redo2 className="h-3 w-3" />
        </button>
      </div>
  );
}
