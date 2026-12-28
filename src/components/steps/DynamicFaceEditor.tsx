import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, Focus, RotateCcw, Undo2, Redo2, Sparkles, SlidersHorizontal } from 'lucide-react';
import { DYNAMIC_FACE_PRESETS } from '../../engine/face/dynamicFacePresets';
import {
  computeHeadTopologySignature,
  getDefaultHeadLandmarks,
  getMirroredLandmarkName,
  HEAD_LANDMARK_NAMES,
  mirrorLandmarkUV,
  nudgeLandmarkOnSurface,
  resolveHeadLandmarks,
  type HeadLandmarkName,
} from '../../engine/head/headLandmarks';
import {
  buildBlenderHeadGeometry,
  createDefaultBlenderHeadParams,
  getCachedBlenderHeadPack,
} from '../../engine/head/blenderHeadRuntime';
import {
  AnatomyHeadParamsSchema,
  PORTRAIT_MASK_DEFAULTS,
} from '../../engine/anatomy/anatomySchema';
import {
  FACE_EXPRESSION_PRESETS,
  type FaceDocument,
  type FaceExpressionPreset,
  type FacePart,
} from '../../engine/face/dynamicFaceSchema';
import { useCharacterStore } from '../../store/useCharacterStore';

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  digits?: number;
  onChange: (value: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  digits = 2,
  onChange,
}) => (
  <label className="flex items-center gap-2">
    <span className="w-24 shrink-0 text-[11px] text-zinc-400">{label}</span>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="flex-1 accent-amber-400"
    />
    <span className="w-11 text-right font-mono text-[10px] text-zinc-400">
      {value.toFixed(digits)}
    </span>
  </label>
);

function rgbTupleToHex(rgb: [number, number, number]): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, '0');
  return `#${c(rgb[0])}${c(rgb[1])}${c(rgb[2])}`;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [1, 1, 1];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

export const DynamicFaceEditor: React.FC = () => {
  const project = useCharacterStore((s) => s.project);
  const commitAnatomy = useCharacterStore((s) => s.commitAnatomy);
  const undoAnatomy = useCharacterStore((s) => s.undoAnatomy);
  const redoAnatomy = useCharacterStore((s) => s.redoAnatomy);
  const canUndo = useCharacterStore((s) => s.anatomyUndoStack.length > 0);
  const canRedo = useCharacterStore((s) => s.anatomyRedoStack.length > 0);
  const cameraPreset = useCharacterStore((s) => s.cameraPreset);
  const toggleFaceCloseupCamera = useCharacterStore((s) => s.toggleFaceCloseupCamera);
  const hairVisible = useCharacterStore((s) => s.anatomyHairVisible);
  const setHairVisible = useCharacterStore((s) => s.setAnatomyHairVisible);
  const previewExpr = useCharacterStore((s) => s.anatomyPreviewExpression);
  const setPreviewExpr = useCharacterStore((s) => s.setAnatomyPreviewExpression);
  const gaze = useCharacterStore((s) => s.anatomyGazePreview);
  const setGaze = useCharacterStore((s) => s.setAnatomyGazePreview);
  const blink = useCharacterStore((s) => s.anatomyBlinkPreview);
  const setBlink = useCharacterStore((s) => s.setAnatomyBlinkPreview);
  const diagOverlay = useCharacterStore((s) => s.anatomyDiagOverlay);
  const setDiagOverlay = useCharacterStore((s) => s.setAnatomyDiagOverlay);

  const [linkedSides, setLinkedSides] = useState(true);
  const [selectedSide, setSelectedSide] = useState<'r' | 'l'>('r');
  const [selectedPartId, setSelectedPartId] = useState<string>('');
  const [selectedPin, setSelectedPin] = useState<HeadLandmarkName>('mouth_center');

  const anatomy = project.anatomy;
  const df = anatomy?.dynamicFace;
  const activeDoc = useMemo<FaceDocument | null>(() => {
    if (!df) return null;
    if (df.document) return df.document;
    const entry = DYNAMIC_FACE_PRESETS.find((p) => p.id === df.presetId);
    return entry ? entry.create() : null;
  }, [df]);

  if (!anatomy) return null;
  const illustrationEnabled = df?.enabled && (!anatomy.portrait || anatomy.portrait.mask);

  const savedDefaultExpr: FaceExpressionPreset = df?.defaultExpression ?? 'neutral';
  const activeExpr: FaceExpressionPreset = previewExpr ?? savedDefaultExpr;

  const ensureDocFrom = (currentAnatomy: typeof anatomy): FaceDocument => {
    const curDf = currentAnatomy?.dynamicFace;
    if (curDf?.document) return structuredClone(curDf.document);
    const presetId = curDf?.presetId ?? 'vesper_comic';
    const entry = DYNAMIC_FACE_PRESETS.find((p) => p.id === presetId) ?? DYNAMIC_FACE_PRESETS[0];
    return structuredClone(entry.create());
  };

  const commitDoc = (mutator: (doc: FaceDocument) => void, recordUndo = true) => {
    // Read latest store state so rapid/batched slider updates never clobber each other via stale closures
    const latestAnatomy = useCharacterStore.getState().project.anatomy ?? anatomy;
    const latestDf = latestAnatomy.dynamicFace;
    const nextDoc = ensureDocFrom(latestAnatomy);
    mutator(nextDoc);
    commitAnatomy(
      {
        ...latestAnatomy,
        dynamicFace: {
          enabled: latestDf?.enabled ?? true,
          presetId: latestDf?.presetId ?? nextDoc.id,
          defaultExpression: latestDf?.defaultExpression ?? 'neutral',
          document: nextDoc,
        },
      },
      recordUndo,
    );
  };

  const setFaceEnabled = (enabled: boolean) => {
    const latestAnatomy = useCharacterStore.getState().project.anatomy ?? anatomy;
    const latestDf = latestAnatomy.dynamicFace;
    commitAnatomy({
      ...latestAnatomy,
      portrait: latestAnatomy.portrait && { ...latestAnatomy.portrait, mask: enabled },
      dynamicFace: {
        enabled,
        presetId: latestDf?.presetId ?? 'vesper_comic',
        defaultExpression: latestDf?.defaultExpression ?? 'neutral',
        document: ensureDocFrom(latestAnatomy),
      },
    });
  };

  const selectPreset = (presetId: string) => {
    const entry = DYNAMIC_FACE_PRESETS.find((p) => p.id === presetId);
    if (!entry) return;
    const latestAnatomy = useCharacterStore.getState().project.anatomy ?? anatomy;
    const latestDf = latestAnatomy.dynamicFace;
    setSelectedPartId('');
    commitAnatomy({
      ...latestAnatomy,
      portrait: latestAnatomy.portrait && { ...latestAnatomy.portrait, mask: true },
      dynamicFace: {
        enabled: true,
        presetId: entry.id,
        defaultExpression: latestDf?.defaultExpression ?? 'neutral',
        document: structuredClone(entry.create()),
      },
    });
  };

  const saveExpressionAsDefault = (expr: FaceExpressionPreset) => {
    const latestAnatomy = useCharacterStore.getState().project.anatomy ?? anatomy;
    const latestDf = latestAnatomy.dynamicFace;
    commitAnatomy({
      ...latestAnatomy,
      dynamicFace: {
        enabled: latestDf?.enabled ?? true,
        presetId: latestDf?.presetId ?? 'vesper_comic',
        defaultExpression: expr,
        document: ensureDocFrom(latestAnatomy),
      },
    });
    setPreviewExpr(null);
  };

  const findPart = (doc: FaceDocument | null, id: string): FacePart | undefined =>
    doc?.parts.find((p) => p.id === id);

  const scleraR = findPart(activeDoc, 'vesper_sclera_r');
  const scleraL = findPart(activeDoc, 'vesper_sclera_l');
  const activeSclera = selectedSide === 'r' ? scleraR : scleraL;
  const browR = findPart(activeDoc, 'vesper_brow_r');
  const browL = findPart(activeDoc, 'vesper_brow_l');
  const activeBrow = selectedSide === 'r' ? browR : browL;
  const lips = findPart(activeDoc, 'vesper_lips');
  const isVesperRig = Boolean(scleraR && scleraL && lips);

  const updateEyePair = (
    fn: (part: FacePart, side: 'r' | 'l') => void,
    alsoGroup?: (part: FacePart, side: 'r' | 'l') => void,
  ) => {
    commitDoc((doc) => {
      const sides: Array<'r' | 'l'> = linkedSides ? ['r', 'l'] : [selectedSide];
      for (const side of sides) {
        const sc = findPart(doc, `vesper_sclera_${side}`);
        if (sc) fn(sc, side);
        if (alsoGroup) {
          for (const prefix of ['vesper_iris_', 'vesper_pupil_', 'vesper_glint_']) {
            const p = findPart(doc, `${prefix}${side}`);
            if (p) alsoGroup(p, side);
          }
        }
      }
    });
  };

  const gazeControls = (<>
            <SliderRow
              label="Gaze X"
              value={gaze.x}
              min={-1}
              max={1}
              step={0.05}
              onChange={(x) => setGaze({ ...gaze, x })}
            />
            <SliderRow
              label="Gaze Y"
              value={gaze.y}
              min={-1}
              max={1}
              step={0.05}
              onChange={(y) => setGaze({ ...gaze, y })}
            />
  </>);

  const selectedAdvPart =
    activeDoc?.parts.find((p) => p.id === selectedPartId) ?? activeDoc?.parts[0];

  return (
    <div className="space-y-3">
      {/* Quick Camera / Preview Action Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={toggleFaceCloseupCamera}
          aria-pressed={cameraPreset === 'face'}
          className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-zinc-800 aria-pressed:border-amber-400 aria-pressed:bg-amber-500/15"
        >
          <Focus className="h-3.5 w-3.5" />
          {cameraPreset === 'face' ? 'Restore Camera' : 'Frame Face'}
        </button>
        <button
          type="button"
          onClick={() => setHairVisible(!hairVisible)}
          aria-pressed={!hairVisible}
          title="Temporary preview toggle (does not remove saved hair)"
          className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 aria-pressed:border-sky-400 aria-pressed:text-sky-200"
        >
          {hairVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {hairVisible ? 'Hide Hair' : 'Show Hair'}
        </button>
        <button
          type="button"
          onClick={() => {
            setPreviewExpr(null);
            setGaze({ x: 0, y: 0 });
            setBlink({ left: 0, right: 0 });
          }}
          className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => undoAnatomy()}
            aria-label="Undo character change"
            className="rounded border border-zinc-700 bg-zinc-900 p-1 text-zinc-300 hover:bg-zinc-800 disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={() => redoAnatomy()}
            aria-label="Redo character change"
            className="rounded border border-zinc-700 bg-zinc-900 p-1 text-zinc-300 hover:bg-zinc-800 disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Mode Switcher & Dynamic Face Preset Selector */}
      <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
            <Sparkles className="h-3 w-3 text-amber-400" />
            {anatomy.portrait ? 'Face Surface Mode' : 'Dynamic Face'}
          </span>
          {!anatomy.portrait && (
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-300">
              <input
                type="checkbox"
                checked={Boolean(illustrationEnabled)}
                onChange={(e) => setFaceEnabled(e.target.checked)}
                className="h-3.5 w-3.5 accent-amber-400"
              />
              Enabled
            </label>
          )}
        </div>

        {anatomy.portrait && (
          <div className="grid grid-cols-2 gap-1.5">
            {([
              [false, 'Native 3D'],
              [true, 'Illustrated Mask'],
            ] as const).map(([mask, label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={Boolean(illustrationEnabled) === mask}
                onClick={() => setFaceEnabled(mask)}
                className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-center text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 aria-pressed:border-amber-400 aria-pressed:bg-amber-500/15 aria-pressed:text-amber-200"
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {(!anatomy.portrait || illustrationEnabled) && (
          <div className="grid grid-cols-2 gap-1.5">
            {DYNAMIC_FACE_PRESETS.map((preset) => {
              const active = illustrationEnabled && df?.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={Boolean(active)}
                  onClick={() => selectPreset(preset.id)}
                  className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-left text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 aria-pressed:border-amber-400 aria-pressed:bg-amber-500/15 aria-pressed:text-amber-200"
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {anatomy.portrait && illustrationEnabled && (
        <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Mask Surface
            </span>
            <button
              type="button"
              onClick={() => {
                const latest = useCharacterStore.getState().project.anatomy ?? anatomy;
                if (!latest.portrait) return;
                commitAnatomy({
                  ...latest,
                  portrait: {
                    ...latest.portrait,
                    maskTightness: PORTRAIT_MASK_DEFAULTS.tightness,
                    maskClearanceMm: PORTRAIT_MASK_DEFAULTS.clearanceMm,
                  },
                });
              }}
              className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800"
            >
              Reset Defaults
            </button>
          </div>
          <SliderRow
            label="Tightness %"
            value={anatomy.portrait.maskTightness ?? PORTRAIT_MASK_DEFAULTS.tightness}
            min={0}
            max={100}
            step={1}
            digits={0}
            onChange={(maskTightness) => {
              const latest = useCharacterStore.getState().project.anatomy ?? anatomy;
              if (!latest.portrait) return;
              commitAnatomy({ ...latest, portrait: { ...latest.portrait, maskTightness } });
            }}
          />
          <SliderRow
            label="Clearance mm"
            value={anatomy.portrait.maskClearanceMm ?? PORTRAIT_MASK_DEFAULTS.clearanceMm}
            min={0}
            max={5}
            step={0.1}
            digits={1}
            onChange={(maskClearanceMm) => {
              const latest = useCharacterStore.getState().project.anatomy ?? anatomy;
              if (!latest.portrait) return;
              commitAnatomy({ ...latest, portrait: { ...latest.portrait, maskClearanceMm } });
            }}
          />
        </div>
      )}

      {anatomy.portrait && !illustrationEnabled && (
        <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
          <p className="text-xs font-medium text-zinc-200">Native 3D Eyes · Temporary Gaze Preview</p>
          {gazeControls}
          <p className="text-[11px] text-zinc-400">
            Switch to Illustrated Mask above to apply 2D face styles and expressions. Your saved mask artwork and tightness settings are preserved.
          </p>
        </div>
      )}
      {illustrationEnabled && activeDoc && (
        <>
          {/* Expression Preview vs Saved Default */}
          <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Expression ({previewExpr ? 'Preview' : 'Saved Default'})
              </span>
              {previewExpr && previewExpr !== savedDefaultExpr && (
                <button
                  type="button"
                  onClick={() => saveExpressionAsDefault(previewExpr)}
                  className="rounded bg-amber-500 px-2 py-0.5 text-[10px] font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  Save as Default
                </button>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1">
              {FACE_EXPRESSION_PRESETS.map((expr) => (
                <button
                  key={expr}
                  type="button"
                  aria-pressed={activeExpr === expr}
                  onClick={() => setPreviewExpr(expr)}
                  className={`rounded border px-1.5 py-1 text-[10px] font-medium capitalize transition ${
                    activeExpr === expr
                      ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  } ${savedDefaultExpr === expr ? 'ring-1 ring-emerald-500/50' : ''}`}
                >
                  {expr}
                </button>
              ))}
            </div>
            <div className="text-[10px] text-zinc-500">
              Saved default: <span className="font-semibold capitalize text-emerald-300">{savedDefaultExpr}</span> · Playtest opens with this expression.
            </div>
          </div>

          {/* Gaze & Blink Preview (never persisted) */}
          <div className="space-y-1.5 rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Gaze &amp; Blink Preview (temporary)
            </div>
            {gazeControls}
            <SliderRow
              label="Blink Preview"
              value={Math.max(blink.left, blink.right)}
              min={0}
              max={1}
              step={0.05}
              onChange={(v) => setBlink({ left: v, right: v })}
            />
          </div>

          {/* Everyday Linked Controls for Vesper Comic */}
          {isVesperRig && activeSclera && activeBrow && lips && (
            <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                  Eyes, Brows &amp; Lips
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-pressed={linkedSides}
                    onClick={() => setLinkedSides(!linkedSides)}
                    className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] font-medium text-zinc-300 aria-pressed:border-amber-400 aria-pressed:text-amber-200"
                  >
                    {linkedSides ? 'Linked' : 'Asymmetric'}
                  </button>
                  {!linkedSides && (
                    <div className="flex rounded border border-zinc-700">
                      {(['l', 'r'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          aria-pressed={selectedSide === s}
                          onClick={() => setSelectedSide(s)}
                          className="px-1.5 py-0.5 text-[10px] uppercase text-zinc-400 aria-pressed:bg-zinc-700 aria-pressed:text-white"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Eyes
                </div>
                <SliderRow
                  label="Eye Spacing"
                  value={Math.abs(activeSclera.poses.neutral.transform.position[0])}
                  min={0.30}
                  max={0.62}
                  step={0.005}
                  digits={3}
                  onChange={(spacing) =>
                    updateEyePair(
                      (sc, side) => {
                        const s = side === 'r' ? 1 : -1;
                        sc.poses.neutral.transform.position[0] = s * spacing;
                      },
                      (part, side) => {
                        const s = side === 'r' ? 1 : -1;
                        const dx = part.id.startsWith('vesper_glint_') ? -0.032 : 0;
                        part.poses.neutral.transform.position[0] = s * spacing + dx;
                      },
                    )
                  }
                />
                <SliderRow
                  label="Eye Size"
                  value={activeSclera.poses.neutral.transform.scale[0]}
                  min={0.70}
                  max={1.35}
                  step={0.02}
                  onChange={(scale) =>
                    updateEyePair(
                      (sc) => {
                        sc.poses.neutral.transform.scale = [scale, scale];
                      },
                      (part) => {
                        part.poses.neutral.transform.scale = [scale, scale];
                      },
                    )
                  }
                />
                <SliderRow
                  label="Outer Tilt (°)"
                  value={activeSclera.poses.neutral.transform.rotation}
                  min={-15}
                  max={20}
                  step={0.5}
                  digits={1}
                  onChange={(rot) =>
                    updateEyePair((sc) => {
                      sc.poses.neutral.transform.rotation = rot;
                    })
                  }
                />
                <SliderRow
                  label="Lid Opening"
                  value={activeSclera.poses.neutral.aperture.openness}
                  min={0.0}
                  max={1.0}
                  step={0.02}
                  onChange={(openness) =>
                    updateEyePair((sc) => {
                      sc.poses.neutral.aperture.openness = openness;
                    })
                  }
                />
              </div>

              <div className="space-y-1.5 border-t border-zinc-800/70 pt-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Brows
                </div>
                <SliderRow
                  label="Brow Height"
                  value={activeBrow.poses.neutral.transform.position[1]}
                  min={0.35}
                  max={0.56}
                  step={0.004}
                  digits={3}
                  onChange={(y) =>
                    commitDoc((doc) => {
                      for (const side of linkedSides ? (['r', 'l'] as const) : [selectedSide]) {
                        const b = findPart(doc, `vesper_brow_${side}`);
                        if (b) b.poses.neutral.transform.position[1] = y;
                      }
                    })
                  }
                />
                <SliderRow
                  label="Brow Angle (°)"
                  value={activeBrow.poses.neutral.transform.rotation}
                  min={-20}
                  max={20}
                  step={0.5}
                  digits={1}
                  onChange={(rot) =>
                    commitDoc((doc) => {
                      for (const side of linkedSides ? (['r', 'l'] as const) : [selectedSide]) {
                        const b = findPart(doc, `vesper_brow_${side}`);
                        if (b) b.poses.neutral.transform.rotation = rot;
                      }
                    })
                  }
                />
              </div>

              <div className="space-y-1.5 border-t border-zinc-800/70 pt-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Mouth &amp; Lips
                </div>
                <SliderRow
                  label="Mouth Width"
                  value={lips.poses.neutral.mouth?.width ?? 1.0}
                  min={0.65}
                  max={1.45}
                  step={0.02}
                  onChange={(width) =>
                    commitDoc((doc) => {
                      const m = findPart(doc, 'vesper_lips');
                      if (m?.poses.neutral.mouth) m.poses.neutral.mouth.width = width;
                    })
                  }
                />
                <SliderRow
                  label="Lip Fullness"
                  value={lips.poses.neutral.mouth?.fullness ?? 1.0}
                  min={0.55}
                  max={1.65}
                  step={0.02}
                  onChange={(fullness) =>
                    commitDoc((doc) => {
                      const m = findPart(doc, 'vesper_lips');
                      if (m?.poses.neutral.mouth) m.poses.neutral.mouth.fullness = fullness;
                    })
                  }
                />
                <SliderRow
                  label="Cupid’s Bow"
                  value={lips.poses.neutral.mouth?.cupidBow ?? 1}
                  min={0}
                  max={2}
                  step={0.02}
                  onChange={(value) =>
                    commitDoc((doc) => {
                      const mouth = findPart(doc, 'vesper_lips')?.poses.neutral.mouth;
                      if (mouth) mouth.cupidBow = value;
                    })
                  }
                />
                <SliderRow
                  label="Mouth Seam Curve"
                  value={lips.poses.neutral.mouth?.curveArch ?? 0}
                  min={-1}
                  max={1}
                  step={0.02}
                  onChange={(value) =>
                    commitDoc((doc) => {
                      const mouth = findPart(doc, 'vesper_lips')?.poses.neutral.mouth;
                      if (mouth) mouth.curveArch = value;
                    })
                  }
                />
                {linkedSides ? (
                  <SliderRow
                    label="Corner Lift"
                    value={lips.poses.neutral.mouth?.cornerLiftR ?? 0}
                    min={-1.0}
                    max={1.0}
                    step={0.02}
                    onChange={(lift) =>
                      commitDoc((doc) => {
                        const m = findPart(doc, 'vesper_lips');
                        if (m?.poses.neutral.mouth) {
                          m.poses.neutral.mouth.cornerLiftL = lift;
                          m.poses.neutral.mouth.cornerLiftR = lift;
                        }
                      })
                    }
                  />
                ) : (
                  <>
                    <SliderRow
                      label="Corner Lift L"
                      value={lips.poses.neutral.mouth?.cornerLiftL ?? 0}
                      min={-1.0}
                      max={1.0}
                      step={0.02}
                      onChange={(lift) =>
                        commitDoc((doc) => {
                          const m = findPart(doc, 'vesper_lips');
                          if (m?.poses.neutral.mouth) m.poses.neutral.mouth.cornerLiftL = lift;
                        })
                      }
                    />
                    <SliderRow
                      label="Corner Lift R"
                      value={lips.poses.neutral.mouth?.cornerLiftR ?? 0}
                      min={-1.0}
                      max={1.0}
                      step={0.02}
                      onChange={(lift) =>
                        commitDoc((doc) => {
                          const m = findPart(doc, 'vesper_lips');
                          if (m?.poses.neutral.mouth) m.poses.neutral.mouth.cornerLiftR = lift;
                        })
                      }
                    />
                  </>
                )}
                <SliderRow
                  label="Mouth Opening"
                  value={lips.poses.neutral.mouth?.openness ?? 0}
                  min={0.0}
                  max={1.0}
                  step={0.02}
                  onChange={(openness) =>
                    commitDoc((doc) => {
                      const m = findPart(doc, 'vesper_lips');
                      if (m?.poses.neutral.mouth) m.poses.neutral.mouth.openness = openness;
                    })
                  }
                />
              </div>
            </div>
          )}

          {/* Advanced Part Inspector (behind disclosure) */}
          <details className="rounded-lg border border-zinc-800 bg-zinc-950/60">
            <summary className="flex cursor-pointer items-center gap-1.5 px-2.5 py-2 text-[11px] font-semibold text-zinc-300 hover:text-zinc-100">
              <SlidersHorizontal className="h-3 w-3 text-sky-400" />
              Advanced Part &amp; Diagnostic Controls
            </summary>
            <div className="space-y-2 border-t border-zinc-800/80 p-2.5">
              <label className="flex cursor-pointer items-center justify-between text-[11px] text-zinc-300">
                <span>Alignment Diagnostic Overlay</span>
                <input
                  type="checkbox"
                  checked={diagOverlay}
                  onChange={(e) => setDiagOverlay(e.target.checked)}
                  className="h-3.5 w-3.5 accent-sky-400"
                />
              </label>
              <select
                value={selectedAdvPart?.id ?? ''}
                onChange={(e) => setSelectedPartId(e.target.value)}
                className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200"
              >
                {activeDoc.parts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.role})
                  </option>
                ))}
              </select>
              {selectedAdvPart && (
                <div className="space-y-1.5 pt-1">
                  <label className="flex cursor-pointer items-center justify-between text-[11px] text-zinc-300">
                    <span>Part Visible</span>
                    <input
                      type="checkbox"
                      checked={selectedAdvPart.visible}
                      onChange={(e) =>
                        commitDoc((doc) => {
                          const p = doc.parts.find((x) => x.id === selectedAdvPart.id);
                          if (p) p.visible = e.target.checked;
                        })
                      }
                      className="h-3.5 w-3.5 accent-amber-400"
                    />
                  </label>
                  <SliderRow
                    label="Opacity"
                    value={selectedAdvPart.poses.neutral.opacity}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(opacity) =>
                      commitDoc((doc) => {
                        const p = doc.parts.find((x) => x.id === selectedAdvPart.id);
                        if (p) p.poses.neutral.opacity = opacity;
                      })
                    }
                  />
                  <SliderRow
                    label="Normal Offset"
                    value={selectedAdvPart.poses.neutral.transform.normalOffset}
                    min={0.0}
                    max={0.02}
                    step={0.0002}
                    digits={4}
                    onChange={(normalOffset) =>
                      commitDoc((doc) => {
                        const p = doc.parts.find((x) => x.id === selectedAdvPart.id);
                        if (p) p.poses.neutral.transform.normalOffset = normalOffset;
                      })
                    }
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-zinc-400">Tint</span>
                    <input
                      type="color"
                      value={rgbTupleToHex(selectedAdvPart.poses.neutral.tint)}
                      onChange={(e) =>
                        commitDoc((doc) => {
                          const p = doc.parts.find((x) => x.id === selectedAdvPart.id);
                          if (p) p.poses.neutral.tint = hexToRgbTuple(e.target.value);
                        })
                      }
                      className="h-5 w-10 cursor-pointer rounded border border-zinc-700 bg-zinc-900"
                    />
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => selectPreset(df.presetId)}
                className="w-full rounded border border-zinc-700 bg-zinc-900 py-1 text-[10px] font-medium text-zinc-300 hover:bg-zinc-800"
              >
                Reset Face to Preset Defaults
              </button>
            </div>
          </details>

          {/* Surface-Bound Head Landmarks Panel (FACE.md Section 5) */}
          {!anatomy.portrait && <details className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
            <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
              Surface Landmarks ({anatomy.head?.mode ?? 'generic'})
            </summary>
            {(() => {
              const mode = anatomy.head?.mode ?? 'generic';
              const defaults = getDefaultHeadLandmarks(mode);
              const savedMap = anatomy.head?.landmarkMaps?.[mode];
              const activeOv = savedMap?.overrides?.[selectedPin];
              const basePin = defaults[selectedPin];
              const curQuad = activeOv?.baseQuadId ?? basePin.baseQuadId;
              const curU = activeOv?.u ?? basePin.u;
              const curV = activeOv?.v ?? basePin.v;
              const curLocked = Boolean(activeOv?.locked);

              const getRealSignature = (): string => {
                const pack = getCachedBlenderHeadPack();
                if (!pack) return savedMap?.topologySignature ?? `v1:${mode}:override`;
                const quads = mode === 'planar' ? pack.planarQuads : pack.quads;
                return computeHeadTopologySignature(mode, pack.vertCount, quads);
              };

              const commitPinOverride = (
                name: HeadLandmarkName,
                override: { baseQuadId: number; u: number; v: number; locked?: boolean; normalOffset?: number },
                skipMirror = false,
              ) => {
                const latest = useCharacterStore.getState().project.anatomy ?? anatomy;
                const head = latest.head ?? AnatomyHeadParamsSchema.parse({ mode });
                const sig = getRealSignature();
                const existing = head.landmarkMaps?.[mode] ?? {
                  version: 1,
                  mode,
                  topologySignature: sig,
                  overrides: {},
                };
                const nextOv = { ...existing.overrides };
                nextOv[name] = {
                  baseQuadId: override.baseQuadId,
                  u: Math.max(0, Math.min(1, override.u)),
                  v: Math.max(0, Math.min(1, override.v)),
                  normalOffset: override.normalOffset,
                  locked: override.locked,
                };
                if (linkedSides && !skipMirror) {
                  const mirrorName = getMirroredLandmarkName(name);
                  if (mirrorName) {
                    const [mu, mv] = mirrorLandmarkUV(name, mode, nextOv[name]!.u, nextOv[name]!.v);
                    // Mirror baseQuadId for paired symmetric quads (±158 offset on blender_heads.json)
                    const mQuad =
                      override.baseQuadId === defaults[name].baseQuadId
                        ? defaults[mirrorName].baseQuadId
                        : (override.baseQuadId < 158 ? override.baseQuadId + 158 : override.baseQuadId - 158);
                    nextOv[mirrorName] = {
                      baseQuadId: mQuad >= 0 && mQuad < 316 ? mQuad : defaults[mirrorName].baseQuadId,
                      u: Math.max(0, Math.min(1, mu)),
                      v: Math.max(0, Math.min(1, mv)),
                      normalOffset: override.normalOffset,
                    };
                  }
                }
                commitAnatomy({
                  ...latest,
                  head: {
                    ...head,
                    landmarkMaps: {
                      ...head.landmarkMaps,
                      [mode]: {
                        version: 1,
                        mode,
                        topologySignature: sig,
                        overrides: nextOv,
                      },
                    },
                  },
                });
              };

              const updatePinUV = (name: HeadLandmarkName, patch: { u?: number; v?: number; locked?: boolean }) => {
                const prev = savedMap?.overrides?.[name] ?? {
                  baseQuadId: defaults[name].baseQuadId,
                  u: defaults[name].u,
                  v: defaults[name].v,
                  locked: false,
                };
                commitPinOverride(
                  name,
                  {
                    baseQuadId: prev.baseQuadId,
                    u: patch.u ?? prev.u,
                    v: patch.v ?? prev.v,
                    locked: patch.locked ?? prev.locked,
                  },
                  patch.locked !== undefined,
                );
              };

              const nudgePinMM = (name: HeadLandmarkName, dxMm: number, dyMm: number) => {
                const pack = getCachedBlenderHeadPack();
                if (!pack) {
                  updatePinUV(name, { u: curU + dxMm * 0.02, v: curV + dyMm * 0.02 });
                  return;
                }
                const latest = useCharacterStore.getState().project.anatomy ?? anatomy;
                const h = latest.head;
                const built = buildBlenderHeadGeometry(pack, {
                  ...createDefaultBlenderHeadParams(),
                  ...(h ?? {}),
                  mode,
                  subdivLevel: h && h.subdivLevel >= 0 ? (h.subdivLevel as 0 | 1 | 2) : 1,
                  faceting: 0,
                });
                try {
                  const res = resolveHeadLandmarks(built.geometry, mode, h?.landmarkMaps?.[mode] as any);
                  const cur = res.pins[name];
                  const nextAddr = nudgeLandmarkOnSurface(
                    built.geometry,
                    cur,
                    dxMm * 0.001,
                    dyMm * 0.001,
                  );
                  if (nextAddr) {
                    commitPinOverride(name, { ...nextAddr, locked: curLocked });
                  }
                } finally {
                  built.geometry.dispose();
                }
              };

              const resetPin = (name: HeadLandmarkName) => {
                const latest = useCharacterStore.getState().project.anatomy ?? anatomy;
                const existing = latest.head?.landmarkMaps?.[mode];
                if (!existing || !latest.head) return;
                const nextOv = { ...existing.overrides };
                delete nextOv[name];
                if (linkedSides) {
                  const mName = getMirroredLandmarkName(name);
                  if (mName) delete nextOv[mName];
                }
                commitAnatomy({
                  ...latest,
                  head: {
                    ...latest.head,
                    landmarkMaps: {
                      ...latest.head.landmarkMaps,
                      [mode]: {
                        ...existing,
                        topologySignature: getRealSignature(),
                        overrides: nextOv,
                      },
                    },
                  },
                });
              };

              return (
                <div className="mt-2 space-y-2 text-[11px]">
                  <label className="flex cursor-pointer items-center justify-between text-zinc-300">
                    <span>Show Pins &amp; Curves</span>
                    <input
                      type="checkbox"
                      checked={diagOverlay}
                      onChange={(e) => setDiagOverlay(e.target.checked)}
                      className="h-3.5 w-3.5 accent-amber-400"
                    />
                  </label>
                  <select
                    aria-label="Select landmark pin"
                    value={selectedPin}
                    onChange={(e) => setSelectedPin(e.target.value as HeadLandmarkName)}
                    className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200"
                  >
                    {HEAD_LANDMARK_NAMES.map((n) => (
                      <option key={n} value={n}>{n} (q{savedMap?.overrides?.[n]?.baseQuadId ?? defaults[n].baseQuadId})</option>
                    ))}
                  </select>
                  <div className="flex items-center justify-between text-[10px] text-zinc-400">
                    <span className="font-mono">quad #{curQuad} · ({curU.toFixed(2)}, {curV.toFixed(2)})</span>
                    <label className="flex cursor-pointer items-center gap-1">
                      <input
                        type="checkbox"
                        checked={curLocked}
                        onChange={(e) => updatePinUV(selectedPin, { locked: e.target.checked })}
                      />
                      Lock
                    </label>
                  </div>
                  <div className="text-[10px] text-zinc-500">Move pin on surface (3 mm steps — drives live face artwork!)</div>
                  <div className="grid grid-cols-4 gap-1">
                    <button type="button" disabled={curLocked} onClick={() => nudgePinMM(selectedPin, -3, 0)} className="rounded border border-zinc-700 bg-zinc-900 py-1 hover:bg-zinc-800 disabled:opacity-40">← X</button>
                    <button type="button" disabled={curLocked} onClick={() => nudgePinMM(selectedPin, 3, 0)} className="rounded border border-zinc-700 bg-zinc-900 py-1 hover:bg-zinc-800 disabled:opacity-40">→ X</button>
                    <button type="button" disabled={curLocked} onClick={() => nudgePinMM(selectedPin, 0, -3)} className="rounded border border-zinc-700 bg-zinc-900 py-1 hover:bg-zinc-800 disabled:opacity-40">↓ Y</button>
                    <button type="button" disabled={curLocked} onClick={() => nudgePinMM(selectedPin, 0, 3)} className="rounded border border-zinc-700 bg-zinc-900 py-1 hover:bg-zinc-800 disabled:opacity-40">↑ Y</button>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    <button type="button" disabled={curLocked} onClick={() => updatePinUV(selectedPin, { u: curU - 0.08 })} className="rounded border border-zinc-800 bg-zinc-950 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 disabled:opacity-40">−U</button>
                    <button type="button" disabled={curLocked} onClick={() => updatePinUV(selectedPin, { u: curU + 0.08 })} className="rounded border border-zinc-800 bg-zinc-950 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 disabled:opacity-40">+U</button>
                    <button type="button" disabled={curLocked} onClick={() => updatePinUV(selectedPin, { v: curV - 0.08 })} className="rounded border border-zinc-800 bg-zinc-950 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 disabled:opacity-40">−V</button>
                    <button type="button" disabled={curLocked} onClick={() => updatePinUV(selectedPin, { v: curV + 0.08 })} className="rounded border border-zinc-800 bg-zinc-950 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 disabled:opacity-40">+V</button>
                  </div>
                  <button
                    type="button"
                    onClick={() => resetPin(selectedPin)}
                    className="w-full rounded border border-zinc-700 bg-zinc-900 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800"
                  >
                    Reset Pin to Rest Default
                  </button>
                </div>
              );
            })()}
          </details>}
        </>
      )}
    </div>
  );
};
