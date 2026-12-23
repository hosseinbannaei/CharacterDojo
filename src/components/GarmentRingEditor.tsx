import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  GARMENT_ANCHOR_OPTIONS,
  diagnoseGarmentRingSpec,
  findMirroredRingLayer,
  getLayerSide,
  inferTemplateIdFromLayer,
  resetSingleRingInSpec,
  resetWholeTemplateSpec,
  updateRingInSpec,
  updateRingPointInSpec,
} from '../engine/procedural/wardrobeAuthoring';
import {
  detectPolygonSelfIntersections,
  insertGarmentRing,
  insertGarmentRingPoint,
  removeGarmentRing,
  removeGarmentRingPoint,
} from '../engine/procedural/wardrobeRings';
import type { GarmentRing, GarmentRingSpec, WardrobeLayer } from '../engine/schema/characterSchema';

export interface GarmentRingSelection {
  layerId: string;
  ringId: string;
  pointId: string | null;
}

export interface GarmentRingEditorProps {
  layer: WardrobeLayer;
  wardrobe: readonly WardrobeLayer[];
  selectedRingId?: string | null;
  selectedPointId?: string | null;
  onSelectLayer: (layerId: string) => void;
  onChangeSpec: (nextSpec: GarmentRingSpec) => void;
  onBeginDrag: () => void;
  onCommitDrag: () => void;
  onCancelDrag: () => void;
  onSelectionChange?: (selection: GarmentRingSelection) => void;
}

const SVG_SIZE = 220;
const SVG_HALF = SVG_SIZE / 2;

export const GarmentRingEditor: React.FC<GarmentRingEditorProps> = ({
  layer,
  wardrobe,
  selectedRingId: controlledRingId,
  selectedPointId: controlledPointId,
  onSelectLayer,
  onChangeSpec,
  onBeginDrag,
  onCommitDrag,
  onCancelDrag,
  onSelectionChange,
}) => {
  const spec = layer.rings;
  const [selectedRingId, setSelectedRingId] = useState<string>(() => controlledRingId ?? spec?.rings[0]?.id ?? '');
  const [selectedPointId, setSelectedPointId] = useState<string | null>(() => controlledPointId ?? spec?.rings[0]?.points[0]?.id ?? null);
  const [draggingPointId, setDraggingPointId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const isDraggingRef = useRef(false);

  useEffect(() => {
    if (controlledRingId && controlledRingId !== selectedRingId) {
      setSelectedRingId(controlledRingId);
    }
  }, [controlledRingId, selectedRingId]);

  useEffect(() => {
    if (controlledPointId !== undefined && controlledPointId !== selectedPointId) {
      setSelectedPointId(controlledPointId);
    }
  }, [controlledPointId, selectedPointId]);

  const activeRing: GarmentRing | undefined = useMemo(() => {
    if (!spec) return undefined;
    return spec.rings.find((r) => r.id === selectedRingId) ?? spec.rings[0];
  }, [spec, selectedRingId]);

  const activePoint = useMemo(() => {
    if (!activeRing) return undefined;
    return activeRing.points.find((p) => p.id === selectedPointId) ?? activeRing.points[0];
  }, [activeRing, selectedPointId]);

  useEffect(() => {
    if (!activeRing) return;
    if (activeRing.id !== selectedRingId) {
      setSelectedRingId(activeRing.id);
    }
    const pointId = activePoint?.id ?? null;
    if (pointId !== selectedPointId) {
      setSelectedPointId(pointId);
    }
    onSelectionChange?.({ layerId: layer.id, ringId: activeRing.id, pointId });
  }, [layer.id, activeRing, activePoint, selectedRingId, selectedPointId, onSelectionChange]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isDraggingRef.current) {
        e.preventDefault();
        isDraggingRef.current = false;
        setDraggingPointId(null);
        onCancelDrag();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancelDrag]);

  if (!spec || !activeRing) return null;

  const diagnostic = diagnoseGarmentRingSpec(spec);
  const templateId = inferTemplateIdFromLayer(layer);
  const layerSide = getLayerSide(layer);
  const mirroredLayer = findMirroredRingLayer(wardrobe, layer);

  const scaledPoints = activeRing.points.map((p) => ({
    ...p,
    sx: p.x * activeRing.scaleU,
    sy: p.y * activeRing.scaleV,
  }));
  const crossingEdges = detectPolygonSelfIntersections(
    scaledPoints.map((p) => ({ x: p.sx, y: p.sy })),
  );
  const crossingEdgeIndices = new Set<number>();
  for (const [a, b] of crossingEdges) {
    crossingEdgeIndices.add(a);
    crossingEdgeIndices.add(b);
  }

  const maxExtent = Math.max(
    1.2,
    ...scaledPoints.map((p) => Math.max(Math.abs(p.sx), Math.abs(p.sy))),
  ) * 1.18;
  const toSvg = (sx: number, sy: number) => ({
    cx: SVG_HALF + (sx / maxExtent) * (SVG_HALF - 16),
    cy: SVG_HALF - (sy / maxExtent) * (SVG_HALF - 16),
  });
  const fromSvgClient = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    const nx = ((clientX - rect.left) / rect.width) * SVG_SIZE;
    const ny = ((clientY - rect.top) / rect.height) * SVG_SIZE;
    const sx = ((nx - SVG_HALF) / (SVG_HALF - 16)) * maxExtent;
    const sy = -((ny - SVG_HALF) / (SVG_HALF - 16)) * maxExtent;
    return {
      x: sx / Math.max(0.1, activeRing.scaleU),
      y: sy / Math.max(0.1, activeRing.scaleV),
    };
  };

  const applySpec = (fn: () => GarmentRingSpec) => {
    try {
      setErrorMsg(null);
      onChangeSpec(fn());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid ring edit.');
    }
  };

  const ringIndex = spec.rings.findIndex((r) => r.id === activeRing.id);
  const isFinalRing = ringIndex >= spec.rings.length - 1;

  const handlePointPointerDown = (e: React.PointerEvent<SVGCircleElement>, pointId: string) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedPointId(pointId);
    setDraggingPointId(pointId);
    isDraggingRef.current = true;
    onBeginDrag();
  };

  const handlePointPointerMove = (e: React.PointerEvent<SVGCircleElement>, pointId: string) => {
    if (!isDraggingRef.current || draggingPointId !== pointId) return;
    const { x, y } = fromSvgClient(e.clientX, e.clientY);
    applySpec(() => updateRingPointInSpec(spec, activeRing.id, pointId, { x, y }));
  };

  const handlePointPointerUp = (e: React.PointerEvent<SVGCircleElement>) => {
    if (!isDraggingRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    isDraggingRef.current = false;
    setDraggingPointId(null);
    onCommitDrag();
  };

  const handlePointPointerCancel = (e: React.PointerEvent<SVGCircleElement>) => {
    if (!isDraggingRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    isDraggingRef.current = false;
    setDraggingPointId(null);
    onCancelDrag();
  };

  return (
    <div className="space-y-2.5 border-t border-zinc-800/80 pt-2.5" aria-label="Ring garment editor">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-emerald-300">Ring Cross-Section</span>
          <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
            Side: {layerSide === 'center' ? 'Center' : layerSide}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {mirroredLayer && (
            <button
              type="button"
              onClick={() => onSelectLayer(mirroredLayer.id)}
              className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800"
              title={`Switch to ${mirroredLayer.name}`}
            >
              Switch {getLayerSide(mirroredLayer)}
            </button>
          )}
          {templateId && (
            <button
              type="button"
              onClick={() => applySpec(() => resetWholeTemplateSpec(templateId))}
              className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800"
              title="Reset whole ring template"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              Reset Template
            </button>
          )}
        </div>
      </div>

      {!diagnostic.valid && (
        <div
          role="alert"
          className="rounded border border-red-500/50 bg-red-950/50 px-2 py-1.5 text-[10px] text-red-200"
        >
          <div className="flex items-center gap-1 font-semibold text-red-300">
            <AlertTriangle className="h-3 w-3 shrink-0" />
            Invalid ring geometry — save blocked
          </div>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {diagnostic.errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {errorMsg && (
        <div className="rounded border border-amber-500/40 bg-amber-950/40 px-2 py-1 text-[10px] text-amber-200">
          {errorMsg}
        </div>
      )}

      {/* Ring Selector & Add/Remove */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500">
            Rings ({spec.rings.length})
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={isFinalRing}
              onClick={() =>
                applySpec(() => {
                  const next = insertGarmentRing(spec, activeRing.id, { t: 0.5 });
                  const inserted = next.rings[ringIndex + 1];
                  if (inserted) setSelectedRingId(inserted.id);
                  return next;
                })
              }
              className="flex items-center gap-0.5 rounded border border-emerald-500/50 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-35"
              title="Insert interpolated ring after selected"
            >
              <Plus className="h-2.5 w-2.5" />
              Insert Ring
            </button>
            <button
              type="button"
              disabled={spec.rings.length <= 2}
              onClick={() =>
                applySpec(() => {
                  const next = removeGarmentRing(spec, activeRing.id);
                  setSelectedRingId(next.rings[Math.min(ringIndex, next.rings.length - 1)].id);
                  return next;
                })
              }
              className="flex items-center gap-0.5 rounded border border-red-500/40 bg-red-500/10 px-1.5 py-0.5 text-[10px] text-red-200 hover:bg-red-500/20 disabled:opacity-35"
              title="Remove selected ring"
            >
              <Trash2 className="h-2.5 w-2.5" />
              Remove
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Garment rings">
          {spec.rings.map((r, idx) => {
            const isSel = r.id === activeRing.id;
            const hasIssue =
              diagnostic.crossingRings.some((c) => c.ringId === r.id) ||
              diagnostic.zeroAreaRings.includes(r.id);
            return (
              <button
                key={r.id}
                type="button"
                role="tab"
                aria-selected={isSel}
                onClick={() => setSelectedRingId(r.id)}
                className={`rounded border px-2 py-0.5 font-mono text-[10px] transition ${
                  isSel
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                    : hasIssue
                      ? 'border-red-500/60 bg-red-950/40 text-red-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700'
                }`}
              >
                {idx}: {r.id}
              </button>
            );
          })}
        </div>
      </div>

      {/* Oriented 2D SVG Cross-Section */}
      <div className="flex flex-col items-center rounded border border-zinc-800 bg-zinc-950 p-2">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`}
          width={SVG_SIZE}
          height={SVG_SIZE}
          className="touch-none select-none"
          aria-label={`Cross section for ring ${activeRing.id}`}
        >
          {/* Grid & Oriented Axes */}
          <circle
            cx={SVG_HALF}
            cy={SVG_HALF}
            r={(1 / maxExtent) * (SVG_HALF - 16)}
            fill="none"
            stroke="#27272a"
            strokeDasharray="3 3"
          />
          <line x1={10} y1={SVG_HALF} x2={SVG_SIZE - 10} y2={SVG_HALF} stroke="#3f3f46" strokeWidth="1" />
          <line x1={SVG_HALF} y1={10} x2={SVG_HALF} y2={SVG_SIZE - 10} stroke="#3f3f46" strokeWidth="1" />
          <text x={SVG_SIZE - 22} y={SVG_HALF - 5} fill="#71717a" fontSize="9">+U</text>
          <text x={SVG_HALF + 5} y={18} fill="#71717a" fontSize="9">+V</text>

          {/* Polygon Edges */}
          {scaledPoints.map((pt, i) => {
            const next = scaledPoints[(i + 1) % scaledPoints.length];
            const a = toSvg(pt.sx, pt.sy);
            const b = toSvg(next.sx, next.sy);
            const isCrossing = crossingEdgeIndices.has(i);
            const isSeamEdge = i === activeRing.seamOrigin;
            return (
              <line
                key={`e_${pt.id}`}
                x1={a.cx}
                y1={a.cy}
                x2={b.cx}
                y2={b.cy}
                stroke={isCrossing ? '#ef4444' : isSeamEdge ? '#22d3ee' : '#10b981'}
                strokeWidth={isCrossing || isSeamEdge ? 2.2 : 1.5}
              />
            );
          })}

          {/* Control Points */}
          {scaledPoints.map((pt, i) => {
            const { cx, cy } = toSvg(pt.sx, pt.sy);
            const isSelected = activePoint?.id === pt.id;
            const isSeam = i === activeRing.seamOrigin;
            return (
              <g key={pt.id}>
                {isSeam && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={9}
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="1.5"
                    strokeDasharray="2 2"
                  />
                )}
                {pt.crease && (
                  <rect
                    x={cx - 6}
                    y={cy - 6}
                    width={12}
                    height={12}
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="1.2"
                    transform={`rotate(45 ${cx} ${cy})`}
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 5.5 : 4}
                  fill={isSelected ? '#fbbf24' : pt.crease ? '#f59e0b' : '#34d399'}
                  stroke="#09090b"
                  strokeWidth="1.2"
                  className="cursor-grab active:cursor-grabbing"
                  aria-label={`Drag point ${pt.id}`}
                  onPointerDown={(e) => handlePointPointerDown(e, pt.id)}
                  onPointerMove={(e) => handlePointPointerMove(e, pt.id)}
                  onPointerUp={handlePointPointerUp}
                  onPointerCancel={handlePointPointerCancel}
                />
              </g>
            );
          })}
        </svg>
        <div className="mt-1 flex w-full items-center justify-between text-[9px] text-zinc-500">
          <span>Drag points · Esc cancels</span>
          <span className="flex items-center gap-2">
            <span className="text-cyan-400">◌ Seam</span>
            <span className="text-amber-400">◇ Crease</span>
          </span>
        </div>
      </div>

      {/* Selected Ring Transform Controls */}
      <div className="space-y-1.5 rounded border border-zinc-800/80 bg-zinc-900/40 p-2">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] font-semibold text-zinc-200">
            Ring: {activeRing.id}
          </span>
          {templateId && (
            <button
              type="button"
              onClick={() =>
                applySpec(() =>
                  resetSingleRingInSpec(spec, activeRing.id, resetWholeTemplateSpec(templateId)),
                )
              }
              className="flex items-center gap-0.5 text-[10px] text-zinc-400 hover:text-zinc-200"
              title="Reset this ring to template default"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              Reset Ring
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10px] text-zinc-400">
          <label className="space-y-0.5">
            <span>Anchor</span>
            <select
              aria-label={`Ring ${activeRing.id} anchor`}
              value={activeRing.anchor}
              onChange={(e) =>
                applySpec(() => updateRingInSpec(spec, activeRing.id, { anchor: e.target.value }))
              }
              className="block w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-zinc-200"
            >
              {GARMENT_ANCHOR_OPTIONS.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </label>
          <label className="space-y-0.5">
            <div className="flex justify-between">
              <span>Distance</span>
              <span className="font-mono text-zinc-300">{activeRing.distance.toFixed(2)}</span>
            </div>
            <input
              aria-label={`Ring ${activeRing.id} distance`}
              type="range"
              min={-0.5}
              max={1.5}
              step={0.01}
              value={activeRing.distance}
              onChange={(e) =>
                applySpec(() =>
                  updateRingInSpec(spec, activeRing.id, { distance: e.currentTarget.valueAsNumber }),
                )
              }
              className="block w-full"
            />
          </label>
          <label className="space-y-0.5">
            <div className="flex justify-between">
              <span>Offset U</span>
              <span className="font-mono text-zinc-300">{activeRing.offsetU.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.01}
              value={activeRing.offsetU}
              onChange={(e) =>
                applySpec(() =>
                  updateRingInSpec(spec, activeRing.id, { offsetU: e.currentTarget.valueAsNumber }),
                )
              }
              className="block w-full"
            />
          </label>
          <label className="space-y-0.5">
            <div className="flex justify-between">
              <span>Offset V</span>
              <span className="font-mono text-zinc-300">{activeRing.offsetV.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.01}
              value={activeRing.offsetV}
              onChange={(e) =>
                applySpec(() =>
                  updateRingInSpec(spec, activeRing.id, { offsetV: e.currentTarget.valueAsNumber }),
                )
              }
              className="block w-full"
            />
          </label>
          <label className="space-y-0.5">
            <div className="flex justify-between">
              <span>Scale U</span>
              <span className="font-mono text-zinc-300">{activeRing.scaleU.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={4}
              step={0.02}
              value={activeRing.scaleU}
              onChange={(e) =>
                applySpec(() =>
                  updateRingInSpec(spec, activeRing.id, { scaleU: e.currentTarget.valueAsNumber }),
                )
              }
              className="block w-full"
            />
          </label>
          <label className="space-y-0.5">
            <div className="flex justify-between">
              <span>Scale V</span>
              <span className="font-mono text-zinc-300">{activeRing.scaleV.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={4}
              step={0.02}
              value={activeRing.scaleV}
              onChange={(e) =>
                applySpec(() =>
                  updateRingInSpec(spec, activeRing.id, { scaleV: e.currentTarget.valueAsNumber }),
                )
              }
              className="block w-full"
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-[10px] text-zinc-400">
          {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
            <label key={axis} className="space-y-0.5">
              <div className="flex justify-between">
                <span>Rot {axis}</span>
                <span className="font-mono text-zinc-300">{activeRing.rotation[idx].toFixed(0)}°</span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={activeRing.rotation[idx]}
                onChange={(e) => {
                  const rot: [number, number, number] = [...activeRing.rotation] as [number, number, number];
                  rot[idx] = e.currentTarget.valueAsNumber;
                  applySpec(() => updateRingInSpec(spec, activeRing.id, { rotation: rot }));
                }}
                className="block w-full"
              />
            </label>
          ))}
        </div>

        <div className="flex items-center justify-between pt-1 text-[10px] text-zinc-400">
          <label className="flex items-center gap-1.5">
            <span>Seam Origin</span>
            <input
              type="number"
              min={0}
              max={activeRing.points.length - 1}
              value={activeRing.seamOrigin}
              onChange={(e) =>
                applySpec(() =>
                  updateRingInSpec(spec, activeRing.id, { seamOrigin: e.currentTarget.valueAsNumber }),
                )
              }
              className="w-12 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 font-mono text-zinc-200"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span>Crease°</span>
            <input
              type="number"
              min={0}
              max={180}
              value={spec.creaseAngleDeg}
              onChange={(e) =>
                applySpec(() => ({
                  ...spec,
                  creaseAngleDeg: Math.max(0, Math.min(180, e.currentTarget.valueAsNumber || 0)),
                }))
              }
              className="w-12 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 font-mono text-zinc-200"
            />
          </label>
        </div>
      </div>

      {/* Selected Point Controls */}
      {activePoint && (
        <div className="space-y-1.5 rounded border border-zinc-800/80 bg-zinc-900/40 p-2 text-[10px] text-zinc-400">
          <div className="flex items-center justify-between">
            <span className="font-mono font-semibold text-zinc-200">Point: {activePoint.id}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  applySpec(() => {
                    const next = insertGarmentRingPoint(spec, activeRing.id, activePoint.id, { t: 0.5 });
                    const r = next.rings.find((item) => item.id === activeRing.id);
                    const pIdx = activeRing.points.findIndex((p) => p.id === activePoint.id);
                    if (r?.points[pIdx + 1]) setSelectedPointId(r.points[pIdx + 1].id);
                    return next;
                  })
                }
                className="flex items-center gap-0.5 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-zinc-200 hover:bg-zinc-800"
              >
                <Plus className="h-2.5 w-2.5" />
                Insert Pt
              </button>
              <button
                type="button"
                disabled={activeRing.points.length <= 3}
                onClick={() =>
                  applySpec(() => {
                    const next = removeGarmentRingPoint(spec, activeRing.id, activePoint.id);
                    const r = next.rings.find((item) => item.id === activeRing.id);
                    setSelectedPointId(r?.points[0]?.id ?? null);
                    return next;
                  })
                }
                className="flex items-center gap-0.5 rounded border border-red-500/40 bg-red-500/10 px-1.5 py-0.5 text-red-200 hover:bg-red-500/20 disabled:opacity-35"
              >
                <Trash2 className="h-2.5 w-2.5" />
                Del
              </button>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="space-y-0.5">
              <span>X</span>
              <input
                type="number"
                step={0.05}
                value={Number(activePoint.x.toFixed(3))}
                onChange={(e) =>
                  applySpec(() =>
                    updateRingPointInSpec(spec, activeRing.id, activePoint.id, {
                      x: e.currentTarget.valueAsNumber || 0,
                    }),
                  )
                }
                className="w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 font-mono text-zinc-200"
              />
            </label>
            <label className="space-y-0.5">
              <span>Y</span>
              <input
                type="number"
                step={0.05}
                value={Number(activePoint.y.toFixed(3))}
                onChange={(e) =>
                  applySpec(() =>
                    updateRingPointInSpec(spec, activeRing.id, activePoint.id, {
                      y: e.currentTarget.valueAsNumber || 0,
                    }),
                  )
                }
                className="w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 font-mono text-zinc-200"
              />
            </label>
            <label className="flex items-end gap-1.5 pb-1 text-zinc-300">
              <input
                type="checkbox"
                checked={activePoint.crease}
                onChange={(e) =>
                  applySpec(() =>
                    updateRingPointInSpec(spec, activeRing.id, activePoint.id, {
                      crease: e.currentTarget.checked,
                    }),
                  )
                }
              />
              <span>Crease</span>
            </label>
          </div>
        </div>
      )}

      {/* Global Close Flags */}
      <div className="flex items-center gap-4 px-1 text-[10px] text-zinc-400">
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={spec.closeStart}
            onChange={(e) => applySpec(() => ({ ...spec, closeStart: e.currentTarget.checked }))}
          />
          <span>Close Start</span>
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={spec.closeEnd}
            onChange={(e) => applySpec(() => ({ ...spec, closeEnd: e.currentTarget.checked }))}
          />
          <span>Close End</span>
        </label>
      </div>
    </div>
  );
};
