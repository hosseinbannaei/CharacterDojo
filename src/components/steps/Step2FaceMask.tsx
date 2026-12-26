import React, { useState } from 'react';
import {
  cloneProceduralFaceConfig,
  DEFAULT_PROCEDURAL_FACE_CONFIG,
  makeDefaultLeftEye,
  makeDefaultRightEye,
  makeThirdEye,
  PROCEDURAL_FACE_PRESETS,
  type ProceduralBrowSide,
  type ProceduralEyeUnit,
  type ProceduralFaceConfig,
} from '../../engine/face/proceduralFaceSchema';
import { FACE_MASK_PRESETS } from '../../engine/face/svgFaceMask';
import { useCharacterStore } from '../../store/useCharacterStore';
import { DynamicFaceEditor } from './DynamicFaceEditor';

type EditorTab = 'eyes' | 'brows' | 'lips' | 'nose';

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
  <div className="flex items-center gap-2">
    <span className="w-24 shrink-0 text-[11px] text-zinc-400">{label}</span>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="flex-1"
    />
    <span className="w-11 text-right font-mono text-[10px] text-zinc-400">
      {value.toFixed(digits)}
    </span>
  </div>
);

interface ToggleRowProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, checked, onChange }) => (
  <label className="flex cursor-pointer items-center justify-between text-[11px] text-zinc-300">
    <span>{label}</span>
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="h-3.5 w-3.5 accent-amber-400"
    />
  </label>
);

interface ColorRowProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

const ColorRow: React.FC<ColorRowProps> = ({ label, value, onChange }) => (
  <div className="flex items-center justify-between">
    <span className="text-[11px] text-zinc-400">{label}</span>
    <input
      type="color"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-6 w-12 cursor-pointer rounded border border-zinc-700 bg-zinc-900"
    />
  </div>
);

function findPairedEyeIndex(eyes: ReadonlyArray<ProceduralEyeUnit>, index: number): number {
  const eye = eyes[index];
  if (!eye) return -1;
  if (eye.id === 'eye_L') return eyes.findIndex((e, i) => i !== index && e.id === 'eye_R');
  if (eye.id === 'eye_R') return eyes.findIndex((e, i) => i !== index && e.id === 'eye_L');
  if (Math.abs(eye.x) < 0.002) return -1;
  return eyes.findIndex(
    (e, i) => i !== index && Math.abs(e.x + eye.x) < 0.005 && Math.abs(e.y - eye.y) < 0.005,
  );
}

export const Step2FaceMask: React.FC = () => {
  const faceMask = useCharacterStore((s) => s.project.faceMask);
  const anatomyEnabled = useCharacterStore((s) => Boolean(s.project.anatomy?.enabled));
  const buildMode = useCharacterStore((s) => s.project.buildMode);
  const face = useCharacterStore((s) => s.project.proceduralBody.face);
  const storedFaceConfig = useCharacterStore((s) => s.project.proceduralBody.faceConfig);
  const updateProceduralBody = useCharacterStore((s) => s.updateProceduralBody);
  const updateFaceMask = useCharacterStore((s) => s.updateFaceMask);
  const setCameraPreset = useCharacterStore((s) => s.setCameraPreset);

  const [activeTab, setActiveTab] = useState<EditorTab>('eyes');
  const [selectedEyeIndex, setSelectedEyeIndex] = useState(0);
  const [selectedBrowSide, setSelectedBrowSide] = useState<'left' | 'right'>('left');

  if (anatomyEnabled) {
    return <DynamicFaceEditor />;
  }

  const faceConfig: ProceduralFaceConfig = storedFaceConfig ?? DEFAULT_PROCEDURAL_FACE_CONFIG;
  const clampedEyeIndex = Math.min(selectedEyeIndex, Math.max(0, faceConfig.eyes.length - 1));
  const selectedEye = faceConfig.eyes[clampedEyeIndex];
  const pairedIndex = faceConfig.symmetry
    ? findPairedEyeIndex(faceConfig.eyes, clampedEyeIndex)
    : -1;

  const commitFaceConfig = (next: ProceduralFaceConfig) => {
    updateProceduralBody({ face: 'illustrated', faceConfig: next });
  };

  const applyPreset = (presetId: string) => {
    const preset = PROCEDURAL_FACE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedEyeIndex(0);
    commitFaceConfig(cloneProceduralFaceConfig(preset.config));
  };

  const updateSelectedEye = (patch: Partial<ProceduralEyeUnit>) => {
    if (!selectedEye) return;
    const nextEyes = faceConfig.eyes.map((eye, idx) => {
      if (idx === clampedEyeIndex) {
        return { ...eye, ...patch };
      }
      if (faceConfig.symmetry && idx === pairedIndex) {
        const mirroredPatch: Partial<ProceduralEyeUnit> = { ...patch };
        if (patch.x !== undefined) mirroredPatch.x = -patch.x;
        delete mirroredPatch.id;
        delete mirroredPatch.label;
        return { ...eye, ...mirroredPatch };
      }
      return eye;
    });
    commitFaceConfig({ ...faceConfig, eyes: nextEyes });
  };

  const updateEyeSpacing = (spacing: number) => {
    if (!selectedEye) return;
    const sign = selectedEye.x < 0 ? -1 : 1;
    updateSelectedEye({ x: sign * spacing });
  };

  const handleAddEye = () => {
    if (faceConfig.eyes.length >= 8) return;
    const existingIds = new Set(faceConfig.eyes.map((e) => e.id));
    let newEye: ProceduralEyeUnit;
    if (!existingIds.has('eye_L')) {
      newEye = makeDefaultLeftEye();
    } else if (!existingIds.has('eye_R')) {
      newEye = makeDefaultRightEye();
    } else if (!existingIds.has('eye_3')) {
      newEye = makeThirdEye();
    } else {
      const idx = faceConfig.eyes.length + 1;
      const side = idx % 2 === 0 ? 1 : -1;
      newEye = makeDefaultLeftEye({
        id: `eye_${idx}`,
        label: `Eye ${idx}`,
        x: side * 0.036,
        y: Math.min(0.132, 0.0846 + Math.floor((idx - 1) / 2) * 0.018),
        width: 0.026,
        opening: 0.009,
      });
    }
    const nextEyes = [...faceConfig.eyes, newEye];
    setSelectedEyeIndex(nextEyes.length - 1);
    commitFaceConfig({ ...faceConfig, eyes: nextEyes });
  };

  const handleRemoveSelectedEye = () => {
    if (!selectedEye) return;
    const nextEyes = faceConfig.eyes.filter((_, idx) => idx !== clampedEyeIndex);
    setSelectedEyeIndex(Math.max(0, clampedEyeIndex - 1));
    commitFaceConfig({ ...faceConfig, eyes: nextEyes });
  };

  const updateBrowSide = (patch: Partial<ProceduralBrowSide>) => {
    const brows = faceConfig.eyebrows;
    if (faceConfig.symmetry) {
      commitFaceConfig({
        ...faceConfig,
        eyebrows: {
          ...brows,
          left: { ...brows.left, ...patch },
          right: { ...brows.right, ...patch },
        },
      });
    } else {
      commitFaceConfig({
        ...faceConfig,
        eyebrows: {
          ...brows,
          [selectedBrowSide]: { ...brows[selectedBrowSide], ...patch },
        },
      });
    }
  };

  const activeBrowSide = faceConfig.symmetry
    ? faceConfig.eyebrows.left
    : faceConfig.eyebrows[selectedBrowSide];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          {buildMode === 'procedural' ? 'Projected vector face' : '2D SVG Face Symbols'}
        </span>
        <button
          onClick={() => setCameraPreset('front')}
          className="rounded-md bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-amber-400 hover:bg-zinc-700"
        >
          Focus Face
        </button>
      </div>

      {buildMode === 'procedural' ? (
        <div className="grid grid-cols-3 gap-2">
          {(['eyes', 'visor', 'grin', 'illustrated', 'blank'] as const).map((preset) => (
            <button
              key={preset}
              aria-pressed={face === preset}
              onClick={() => updateProceduralBody({ face: preset })}
              className="rounded-lg border border-zinc-700 p-2 text-xs capitalize text-zinc-300 aria-pressed:border-amber-400 aria-pressed:text-amber-300"
            >
              {preset === 'blank' ? 'Faceless' : preset}
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {FACE_MASK_PRESETS.map((preset) => {
            const active = faceMask.presetId === preset.id && !faceMask.customSvg.trim();
            return (
              <button
                key={preset.id}
                onClick={() => updateFaceMask({ presetId: preset.id, customSvg: '' })}
                className={`flex items-center gap-2.5 rounded-lg border p-2 text-left transition ${
                  active
                    ? 'border-amber-500 bg-amber-500/10 text-amber-300'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-zinc-950 p-1"
                  dangerouslySetInnerHTML={{ __html: preset.svg }}
                />
                <span className="text-xs font-medium">{preset.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {buildMode === 'procedural' && face === 'illustrated' && (
        <div className="space-y-3 border-t border-zinc-800/80 pt-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Face Presets
            </span>
            <button
              type="button"
              aria-pressed={faceConfig.symmetry}
              onClick={() => commitFaceConfig({ ...faceConfig, symmetry: !faceConfig.symmetry })}
              className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] font-medium text-zinc-300 aria-pressed:border-amber-400 aria-pressed:text-amber-300"
            >
              Symmetry: {faceConfig.symmetry ? 'On' : 'Off'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {PROCEDURAL_FACE_PRESETS.map((preset) => {
              const active = faceConfig.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  title={preset.description}
                  onClick={() => applyPreset(preset.id)}
                  className="rounded-md border border-zinc-800 bg-zinc-900/70 px-2 py-1.5 text-left text-[11px] text-zinc-300 transition hover:bg-zinc-800 aria-pressed:border-amber-400 aria-pressed:bg-amber-500/10 aria-pressed:text-amber-300"
                >
                  <div className="font-medium leading-tight">{preset.name}</div>
                  <div className="text-[9px] uppercase tracking-wider text-zinc-500">
                    {preset.category}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Feature Editor Tabs */}
          <div className="grid grid-cols-4 gap-1 rounded-lg bg-zinc-950/80 p-1">
            {(
              [
                ['eyes', `Eyes (${faceConfig.eyes.length})`],
                ['brows', 'Brows'],
                ['lips', 'Lips'],
                ['nose', 'Nose'],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                aria-pressed={activeTab === tabId}
                onClick={() => setActiveTab(tabId)}
                className="rounded-md px-1.5 py-1 text-[11px] font-medium text-zinc-400 transition hover:text-zinc-200 aria-pressed:bg-zinc-800 aria-pressed:text-amber-300"
              >
                {label}
              </button>
            ))}
          </div>

          {/* EYES TAB */}
          {activeTab === 'eyes' && (
            <div className="space-y-3 rounded-lg border border-zinc-800/80 bg-zinc-950/40 p-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {faceConfig.eyes.map((eye, idx) => (
                  <button
                    key={eye.id}
                    type="button"
                    aria-pressed={idx === clampedEyeIndex}
                    onClick={() => setSelectedEyeIndex(idx)}
                    className={`rounded border px-2 py-0.5 text-[10px] font-medium ${
                      idx === clampedEyeIndex
                        ? 'border-amber-400 bg-amber-500/10 text-amber-300'
                        : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                    } ${!eye.enabled ? 'opacity-50 line-through' : ''}`}
                  >
                    {eye.label ?? eye.id}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={faceConfig.eyes.length >= 8}
                  onClick={handleAddEye}
                  className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-emerald-400 hover:bg-zinc-800 disabled:opacity-40"
                >
                  + Add Eye
                </button>
                {selectedEye && (
                  <button
                    type="button"
                    onClick={handleRemoveSelectedEye}
                    className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-rose-400 hover:bg-zinc-800"
                  >
                    Remove
                  </button>
                )}
              </div>

              {!selectedEye ? (
                <p className="text-[11px] text-zinc-500">
                  No eyes active (eyeless). Click &ldquo;+ Add Eye&rdquo; to add one or more eyes.
                </p>
              ) : (
                <div className="space-y-2.5">
                  <ToggleRow
                    label={`Enable ${selectedEye.label ?? selectedEye.id}`}
                    checked={selectedEye.enabled}
                    onChange={(enabled) => updateSelectedEye({ enabled })}
                  />

                  <div className="space-y-1.5 border-t border-zinc-800/70 pt-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Placement &amp; Aperture
                    </div>
                    {faceConfig.symmetry && pairedIndex !== -1 ? (
                      <SliderRow
                        label="Eye Spacing"
                        value={Math.abs(selectedEye.x)}
                        min={0.014}
                        max={0.055}
                        step={0.0005}
                        digits={4}
                        onChange={updateEyeSpacing}
                      />
                    ) : (
                      <SliderRow
                        label="Position X"
                        value={selectedEye.x}
                        min={-0.065}
                        max={0.065}
                        step={0.0005}
                        digits={4}
                        onChange={(x) => updateSelectedEye({ x })}
                      />
                    )}
                    <SliderRow
                      label="Position Y"
                      value={selectedEye.y}
                      min={0.05}
                      max={0.14}
                      step={0.0005}
                      digits={4}
                      onChange={(y) => updateSelectedEye({ y })}
                    />
                    <SliderRow
                      label="Width"
                      value={selectedEye.width}
                      min={0.012}
                      max={0.055}
                      step={0.0005}
                      digits={4}
                      onChange={(width) => updateSelectedEye({ width })}
                    />
                    <SliderRow
                      label="Opening"
                      value={selectedEye.opening}
                      min={0.003}
                      max={0.026}
                      step={0.0004}
                      digits={4}
                      onChange={(opening) => updateSelectedEye({ opening })}
                    />
                    <SliderRow
                      label="Tilt (deg)"
                      value={selectedEye.tilt}
                      min={-90}
                      max={90}
                      step={1}
                      digits={0}
                      onChange={(tilt) => updateSelectedEye({ tilt })}
                    />
                  </div>

                  <div className="space-y-1.5 border-t border-zinc-800/70 pt-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Eye Contours
                    </div>
                    <SliderRow
                      label="Upper Arch"
                      value={selectedEye.upperArch}
                      min={-0.2}
                      max={1.4}
                      step={0.02}
                      onChange={(upperArch) => updateSelectedEye({ upperArch })}
                    />
                    <SliderRow
                      label="Upper Peak"
                      value={selectedEye.upperPeak}
                      min={0.2}
                      max={0.8}
                      step={0.02}
                      onChange={(upperPeak) => updateSelectedEye({ upperPeak })}
                    />
                    <SliderRow
                      label="Lower Arch"
                      value={selectedEye.lowerArch}
                      min={-0.2}
                      max={1.3}
                      step={0.02}
                      onChange={(lowerArch) => updateSelectedEye({ lowerArch })}
                    />
                    <SliderRow
                      label="Inner Corner"
                      value={selectedEye.innerDrop}
                      min={-0.01}
                      max={0.01}
                      step={0.0004}
                      digits={4}
                      onChange={(innerDrop) => updateSelectedEye({ innerDrop })}
                    />
                    <SliderRow
                      label="Outer Corner"
                      value={selectedEye.outerLift}
                      min={-0.01}
                      max={0.01}
                      step={0.0004}
                      digits={4}
                      onChange={(outerLift) => updateSelectedEye({ outerLift })}
                    />
                  </div>

                  <div className="space-y-1.5 border-t border-zinc-800/70 pt-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Sclera, Iris &amp; Pupil
                    </div>
                    <ToggleRow
                      label="Sclera"
                      checked={selectedEye.scleraEnabled}
                      onChange={(scleraEnabled) => updateSelectedEye({ scleraEnabled })}
                    />
                    {selectedEye.scleraEnabled && (
                      <>
                        <ColorRow
                          label="Sclera Color"
                          value={selectedEye.scleraColor}
                          onChange={(scleraColor) => updateSelectedEye({ scleraColor })}
                        />
                        <ToggleRow
                          label="Emissive Sclera (Symbolic)"
                          checked={selectedEye.scleraEmissive}
                          onChange={(scleraEmissive) => updateSelectedEye({ scleraEmissive })}
                        />
                      </>
                    )}

                    <ToggleRow
                      label="Iris"
                      checked={selectedEye.irisEnabled}
                      onChange={(irisEnabled) => updateSelectedEye({ irisEnabled })}
                    />
                    {selectedEye.irisEnabled && (
                      <>
                        <ToggleRow
                          label="Tint with Symbol Color"
                          checked={selectedEye.useSymbolColor}
                          onChange={(useSymbolColor) => updateSelectedEye({ useSymbolColor })}
                        />
                        {!selectedEye.useSymbolColor && (
                          <>
                            <ColorRow
                              label="Iris Color"
                              value={selectedEye.irisColor}
                              onChange={(irisColor) => updateSelectedEye({ irisColor })}
                            />
                            <ColorRow
                              label="Iris Lower Glow"
                              value={selectedEye.irisLowerColor}
                              onChange={(irisLowerColor) => updateSelectedEye({ irisLowerColor })}
                            />
                          </>
                        )}
                        <SliderRow
                          label="Iris Size"
                          value={selectedEye.irisSize}
                          min={0.35}
                          max={1.5}
                          step={0.02}
                          onChange={(irisSize) => updateSelectedEye({ irisSize })}
                        />
                        <SliderRow
                          label="Iris Aspect"
                          value={selectedEye.irisAspect}
                          min={0.6}
                          max={1.4}
                          step={0.02}
                          onChange={(irisAspect) => updateSelectedEye({ irisAspect })}
                        />
                        <SliderRow
                          label="Gaze X"
                          value={selectedEye.irisOffsetX}
                          min={-0.01}
                          max={0.01}
                          step={0.0005}
                          digits={4}
                          onChange={(irisOffsetX) => updateSelectedEye({ irisOffsetX })}
                        />
                        <SliderRow
                          label="Gaze Y"
                          value={selectedEye.irisOffsetY}
                          min={-0.008}
                          max={0.008}
                          step={0.0005}
                          digits={4}
                          onChange={(irisOffsetY) => updateSelectedEye({ irisOffsetY })}
                        />
                      </>
                    )}

                    <ToggleRow
                      label="Pupil"
                      checked={selectedEye.pupilEnabled}
                      onChange={(pupilEnabled) => updateSelectedEye({ pupilEnabled })}
                    />
                    {selectedEye.pupilEnabled && (
                      <>
                        <ColorRow
                          label="Pupil Color"
                          value={selectedEye.pupilColor}
                          onChange={(pupilColor) => updateSelectedEye({ pupilColor })}
                        />
                        <SliderRow
                          label="Pupil Size"
                          value={selectedEye.pupilSize}
                          min={0.2}
                          max={1.1}
                          step={0.02}
                          onChange={(pupilSize) => updateSelectedEye({ pupilSize })}
                        />
                        <SliderRow
                          label="Pupil Slit"
                          value={selectedEye.pupilSlit}
                          min={0.2}
                          max={1.1}
                          step={0.02}
                          onChange={(pupilSlit) => updateSelectedEye({ pupilSlit })}
                        />
                      </>
                    )}

                    <ToggleRow
                      label="Catchlight Highlight"
                      checked={selectedEye.highlightEnabled}
                      onChange={(highlightEnabled) => updateSelectedEye({ highlightEnabled })}
                    />
                    {selectedEye.highlightEnabled && (
                      <>
                        <ColorRow
                          label="Highlight Color"
                          value={selectedEye.highlightColor}
                          onChange={(highlightColor) => updateSelectedEye({ highlightColor })}
                        />
                        <SliderRow
                          label="Highlight Size"
                          value={selectedEye.highlightSize}
                          min={0.35}
                          max={1.9}
                          step={0.05}
                          onChange={(highlightSize) => updateSelectedEye({ highlightSize })}
                        />
                      </>
                    )}
                  </div>

                  <div className="space-y-1.5 border-t border-zinc-800/70 pt-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Eyelashes &amp; Lids
                    </div>
                    <ToggleRow
                      label="Upper Eyelash"
                      checked={selectedEye.upperLashEnabled}
                      onChange={(upperLashEnabled) => updateSelectedEye({ upperLashEnabled })}
                    />
                    {selectedEye.upperLashEnabled && (
                      <>
                        <SliderRow
                          label="Upper Thick"
                          value={selectedEye.upperLashThickness}
                          min={0.35}
                          max={2.4}
                          step={0.05}
                          onChange={(upperLashThickness) =>
                            updateSelectedEye({ upperLashThickness })
                          }
                        />
                        <SliderRow
                          label="Lash Wing"
                          value={selectedEye.upperLashWing}
                          min={0}
                          max={2.4}
                          step={0.05}
                          onChange={(upperLashWing) => updateSelectedEye({ upperLashWing })}
                        />
                      </>
                    )}
                    <ToggleRow
                      label="Lower Eyelash"
                      checked={selectedEye.lowerLashEnabled}
                      onChange={(lowerLashEnabled) => updateSelectedEye({ lowerLashEnabled })}
                    />
                    {selectedEye.lowerLashEnabled && (
                      <SliderRow
                        label="Lower Thick"
                        value={selectedEye.lowerLashThickness}
                        min={0.35}
                        max={2.4}
                        step={0.05}
                        onChange={(lowerLashThickness) =>
                          updateSelectedEye({ lowerLashThickness })
                        }
                      />
                    )}
                    {(selectedEye.upperLashEnabled || selectedEye.lowerLashEnabled) && (
                      <ColorRow
                        label="Lash Color"
                        value={selectedEye.lashColor}
                        onChange={(lashColor) => updateSelectedEye({ lashColor })}
                      />
                    )}
                    <ToggleRow
                      label="Orbital Crease"
                      checked={selectedEye.creaseEnabled}
                      onChange={(creaseEnabled) => updateSelectedEye({ creaseEnabled })}
                    />
                    {selectedEye.creaseEnabled && (
                      <ColorRow
                        label="Crease Color"
                        value={selectedEye.creaseColor}
                        onChange={(creaseColor) => updateSelectedEye({ creaseColor })}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* EYEBROWS TAB */}
          {activeTab === 'brows' && (
            <div className="space-y-2.5 rounded-lg border border-zinc-800/80 bg-zinc-950/40 p-2.5">
              <ToggleRow
                label="Enable Eyebrows"
                checked={faceConfig.eyebrows.enabled}
                onChange={(enabled) =>
                  commitFaceConfig({
                    ...faceConfig,
                    eyebrows: { ...faceConfig.eyebrows, enabled },
                  })
                }
              />
              {faceConfig.eyebrows.enabled && (
                <>
                  <ColorRow
                    label="Brow Color"
                    value={faceConfig.eyebrows.color}
                    onChange={(color) =>
                      commitFaceConfig({
                        ...faceConfig,
                        eyebrows: { ...faceConfig.eyebrows, color },
                      })
                    }
                  />
                  {!faceConfig.symmetry && (
                    <div className="flex items-center gap-1.5">
                      {(['left', 'right'] as const).map((side) => (
                        <button
                          key={side}
                          type="button"
                          aria-pressed={selectedBrowSide === side}
                          onClick={() => setSelectedBrowSide(side)}
                          className="flex-1 rounded border border-zinc-700 py-1 text-[10px] capitalize text-zinc-300 aria-pressed:border-amber-400 aria-pressed:text-amber-300"
                        >
                          {side} Brow
                        </button>
                      ))}
                    </div>
                  )}
                  {!faceConfig.symmetry && (
                    <ToggleRow
                      label={`Enable ${selectedBrowSide} Brow`}
                      checked={activeBrowSide.enabled}
                      onChange={(enabled) => updateBrowSide({ enabled })}
                    />
                  )}
                  <SliderRow
                    label="Height"
                    value={activeBrowSide.yOffset}
                    min={-0.015}
                    max={0.02}
                    step={0.0005}
                    digits={4}
                    onChange={(yOffset) => updateBrowSide({ yOffset })}
                  />
                  <SliderRow
                    label="Arch"
                    value={activeBrowSide.arch}
                    min={-0.006}
                    max={0.016}
                    step={0.0004}
                    digits={4}
                    onChange={(arch) => updateBrowSide({ arch })}
                  />
                  <SliderRow
                    label="Thickness"
                    value={activeBrowSide.thickness}
                    min={0.35}
                    max={2.2}
                    step={0.05}
                    onChange={(thickness) => updateBrowSide({ thickness })}
                  />
                  <SliderRow
                    label="Tilt (deg)"
                    value={activeBrowSide.tilt}
                    min={-25}
                    max={25}
                    step={1}
                    digits={0}
                    onChange={(tilt) => updateBrowSide({ tilt })}
                  />
                  <SliderRow
                    label="Length"
                    value={activeBrowSide.length}
                    min={0.55}
                    max={1.45}
                    step={0.02}
                    onChange={(length) => updateBrowSide({ length })}
                  />
                </>
              )}
            </div>
          )}

          {/* LIPS TAB */}
          {activeTab === 'lips' && (
            <div className="space-y-2.5 rounded-lg border border-zinc-800/80 bg-zinc-950/40 p-2.5">
              <ToggleRow
                label="Enable Lips"
                checked={faceConfig.lips.enabled}
                onChange={(enabled) =>
                  commitFaceConfig({
                    ...faceConfig,
                    lips: { ...faceConfig.lips, enabled },
                  })
                }
              />
              {faceConfig.lips.enabled && (
                <>
                  <SliderRow
                    label="Width"
                    value={faceConfig.lips.width}
                    min={0.55}
                    max={1.5}
                    step={0.02}
                    onChange={(width) =>
                      commitFaceConfig({ ...faceConfig, lips: { ...faceConfig.lips, width } })
                    }
                  />
                  <SliderRow
                    label="Upper Fullness"
                    value={faceConfig.lips.upperFullness}
                    min={0.35}
                    max={1.9}
                    step={0.05}
                    onChange={(upperFullness) =>
                      commitFaceConfig({
                        ...faceConfig,
                        lips: { ...faceConfig.lips, upperFullness },
                      })
                    }
                  />
                  <SliderRow
                    label="Lower Fullness"
                    value={faceConfig.lips.lowerFullness}
                    min={0.35}
                    max={1.9}
                    step={0.05}
                    onChange={(lowerFullness) =>
                      commitFaceConfig({
                        ...faceConfig,
                        lips: { ...faceConfig.lips, lowerFullness },
                      })
                    }
                  />
                  <SliderRow
                    label="Cupid's Bow"
                    value={faceConfig.lips.cupidBow}
                    min={0}
                    max={2.0}
                    step={0.05}
                    onChange={(cupidBow) =>
                      commitFaceConfig({ ...faceConfig, lips: { ...faceConfig.lips, cupidBow } })
                    }
                  />
                  <SliderRow
                    label="Corner Lift"
                    value={faceConfig.lips.cornerLift}
                    min={-0.006}
                    max={0.006}
                    step={0.0004}
                    digits={4}
                    onChange={(cornerLift) =>
                      commitFaceConfig({
                        ...faceConfig,
                        lips: { ...faceConfig.lips, cornerLift },
                      })
                    }
                  />
                  <SliderRow
                    label="Vertical Y"
                    value={faceConfig.lips.yOffset}
                    min={-0.012}
                    max={0.012}
                    step={0.0005}
                    digits={4}
                    onChange={(yOffset) =>
                      commitFaceConfig({ ...faceConfig, lips: { ...faceConfig.lips, yOffset } })
                    }
                  />
                  <ColorRow
                    label="Upper Lip Color"
                    value={faceConfig.lips.upperColor}
                    onChange={(upperColor) =>
                      commitFaceConfig({ ...faceConfig, lips: { ...faceConfig.lips, upperColor } })
                    }
                  />
                  <ColorRow
                    label="Lower Lip Color"
                    value={faceConfig.lips.lowerColor}
                    onChange={(lowerColor) =>
                      commitFaceConfig({ ...faceConfig, lips: { ...faceConfig.lips, lowerColor } })
                    }
                  />
                  <ColorRow
                    label="Lip Line Color"
                    value={faceConfig.lips.lineColor}
                    onChange={(lineColor) =>
                      commitFaceConfig({ ...faceConfig, lips: { ...faceConfig.lips, lineColor } })
                    }
                  />
                  <ToggleRow
                    label="Lip Highlight"
                    checked={faceConfig.lips.highlightEnabled}
                    onChange={(highlightEnabled) =>
                      commitFaceConfig({
                        ...faceConfig,
                        lips: { ...faceConfig.lips, highlightEnabled },
                      })
                    }
                  />
                  {faceConfig.lips.highlightEnabled && (
                    <ColorRow
                      label="Highlight Color"
                      value={faceConfig.lips.highlightColor}
                      onChange={(highlightColor) =>
                        commitFaceConfig({
                          ...faceConfig,
                          lips: { ...faceConfig.lips, highlightColor },
                        })
                      }
                    />
                  )}
                </>
              )}
            </div>
          )}

          {/* NOSE TAB */}
          {activeTab === 'nose' && (
            <div className="space-y-2.5 rounded-lg border border-zinc-800/80 bg-zinc-950/40 p-2.5">
              <ToggleRow
                label="Enable Nose Accent"
                checked={faceConfig.nose.enabled}
                onChange={(enabled) =>
                  commitFaceConfig({
                    ...faceConfig,
                    nose: { ...faceConfig.nose, enabled },
                  })
                }
              />
              {faceConfig.nose.enabled && (
                <>
                  <ColorRow
                    label="Shadow Color"
                    value={faceConfig.nose.color}
                    onChange={(color) =>
                      commitFaceConfig({ ...faceConfig, nose: { ...faceConfig.nose, color } })
                    }
                  />
                  <SliderRow
                    label="Width"
                    value={faceConfig.nose.width}
                    min={0.45}
                    max={1.7}
                    step={0.05}
                    onChange={(width) =>
                      commitFaceConfig({ ...faceConfig, nose: { ...faceConfig.nose, width } })
                    }
                  />
                  <SliderRow
                    label="Thickness"
                    value={faceConfig.nose.thickness}
                    min={0.35}
                    max={1.9}
                    step={0.05}
                    onChange={(thickness) =>
                      commitFaceConfig({ ...faceConfig, nose: { ...faceConfig.nose, thickness } })
                    }
                  />
                  <SliderRow
                    label="Vertical Y"
                    value={faceConfig.nose.yOffset}
                    min={-0.012}
                    max={0.012}
                    step={0.0005}
                    digits={4}
                    onChange={(yOffset) =>
                      commitFaceConfig({ ...faceConfig, nose: { ...faceConfig.nose, yOffset } })
                    }
                  />
                </>
              )}
            </div>
          )}
        </div>
      )}

      <div className="space-y-3 border-t border-zinc-800/80 pt-3">
        <div className="flex items-center justify-between">
          <span className="text-xs text-zinc-400">Symbol Color</span>
          <input
            type="color"
            value={faceMask.color}
            onChange={(e) => updateFaceMask({ color: e.target.value })}
            className="h-7 w-14 cursor-pointer rounded border border-zinc-700 bg-zinc-900"
          />
        </div>

        {(
          [
            ['emissiveIntensity', 'Glow / Emissive', 0, 3, 0.05],
            ['scale', 'Mask Scale', 0.4, 1.8, 0.02],
            ['offsetY', 'Vertical Offset', -0.3, 0.3, 0.01],
            ['tilt', 'Eye Tilt (deg)', -25, 25, 1],
          ] as const
        ).map(([key, label, min, max, step]) => (
          <div key={key} className="flex items-center gap-3">
            <span className="w-28 text-xs text-zinc-400">{label}</span>
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              value={faceMask[key]}
              onChange={(e) => updateFaceMask({ [key]: parseFloat(e.target.value) })}
              className="flex-1"
            />
            <span className="w-10 text-right font-mono text-[11px] text-zinc-400">
              {faceMask[key].toFixed(key === 'tilt' ? 0 : 2)}
            </span>
          </div>
        ))}
      </div>

      {buildMode !== 'procedural' && (
        <div className="border-t border-zinc-800/80 pt-3">
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Custom SVG Override (Optional)
          </label>
          <textarea
            rows={3}
            placeholder='<svg viewBox="0 0 256 256">...</svg>'
            value={faceMask.customSvg}
            onChange={(e) => updateFaceMask({ customSvg: e.target.value })}
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
          />
        </div>
      )}
    </div>
  );
};
