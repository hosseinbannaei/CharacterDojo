import { useState, type ChangeEvent } from 'react';
import {
  BODY_LAB_RECIPE_STORAGE_KEY,
  parseBodyLabEnvelope,
  type BodyLabEnvelope,
} from '../engine/body/recipe';
import { HEAD_LAB_RECIPE_STORAGE_KEY, parseHeadRecipe } from '../engine/head/headRecipe';
import {
  createBrokenShadowRecipe,
  createCrimsonAcademyPreset,
  createElegantHumanPreset,
  createJointedDollRecipe,
  createPlainFigureRecipe,
  createRegularHumanPreset,
  rerollBodyRecipe,
} from '../engine/body/starters';
import type { DollArmSideConfig } from '../engine/body/recipe';
import { createDollProject, createFloatingDollProject } from '../engine/procedural/dollProject';
import { createMidnightDuchessProject } from '../engine/procedural/midnightDuchessProject';
import {
  createGothicGunwomanProject,
  createLowPolyMidnightDuchessProject,
} from '../engine/procedural/lowPolyProjects';
import { createVesperAnatomyProject } from '../engine/anatomy/vesperPreset';
import { createVioletHarlequinProject } from '../engine/anatomy/violetHarlequinPreset';
import { AnatomyCustomizerPanel } from './AnatomyCustomizerPanel';
import type { ProportionsConfig } from '../engine/schema/characterSchema';
import { MATERIAL_PRESETS } from '../engine/shaders/noirToonMaterial';
import { useCharacterStore } from '../store/useCharacterStore';

function computeProportionDiffs(
  current: ProportionsConfig,
  incoming: ProportionsConfig,
): Array<{ key: keyof ProportionsConfig; from: number; to: number }> {
  const diffs: Array<{ key: keyof ProportionsConfig; from: number; to: number }> = [];
  for (const key of Object.keys(current) as Array<keyof ProportionsConfig>) {
    if (Math.abs(current[key] - incoming[key]) > 0.005) {
      diffs.push({ key, from: current[key], to: incoming[key] });
    }
  }
  return diffs;
}

export function BodyAuthoringPanel() {
  const project = useCharacterStore((s) => s.project);
  const loadProject = useCharacterStore((s) => s.loadProject);
  const selectedDollArm = useCharacterStore((s) => s.selectedDollArm);
  const selectDollArm = useCharacterStore((s) => s.selectDollArm);
  const updateBody = useCharacterStore((s) => s.updateProceduralBody);
  const updateProportions = useCharacterStore((s) => s.updateProportions);
  const updateMaterial = useCharacterStore((s) => s.updateMaterial);
  const updateFaceMask = useCharacterStore((s) => s.updateFaceMask);
  const updateMotion = useCharacterStore((s) => s.updateMotion);
  const setPart = useCharacterStore((s) => s.setPart);
  const setCameraPreset = useCharacterStore((s) => s.setCameraPreset);
  const [statusMessage, setStatusMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [pendingEnvelope, setPendingEnvelope] = useState<BodyLabEnvelope | null>(null);

  const body = project.proceduralBody;
  const activeRecipe = body.guideRecipe;
  const authoredCount = activeRecipe ? Object.keys(activeRecipe.regions).length : 0;
  const skirt = activeRecipe?.dollSkirt;

  const commitEnvelope = (env: BodyLabEnvelope, includeProportions: boolean) => {
    updateBody({
      topology: 'segmented',
      guideRecipe: env.guideRecipe,
      correction: undefined,
    });
    if (includeProportions) {
      updateProportions(env.proportions);
    }
    setPendingEnvelope(null);
    setIsError(false);
    setStatusMessage(
      `Equipped ${env.guideRecipe.id} (${Object.keys(env.guideRecipe.regions).length} regions).`,
    );
  };

  const stageEnvelope = (json: string) => {
    const env = parseBodyLabEnvelope(json);
    const diffs = computeProportionDiffs(project.proportions, env.proportions);
    const losesCorrection = Boolean(body.correction);
    if (diffs.length > 0 || losesCorrection || body.topology === 'continuous') {
      setPendingEnvelope(env);
      setIsError(false);
      setStatusMessage('Review conversion & proportion changes before applying.');
      return;
    }
    commitEnvelope(env, false);
  };

  const equipFromLab = () => {
    try {
      const saved = localStorage.getItem(BODY_LAB_RECIPE_STORAGE_KEY);
      if (!saved) {
        setIsError(true);
        setStatusMessage('Make an edit in Body Lab first so your recipe is saved locally.');
        return;
      }
      stageEnvelope(saved);
    } catch (err) {
      setIsError(true);
      setStatusMessage(err instanceof Error ? err.message : 'Could not read saved Body Lab recipe.');
    }
  };

  const importJson = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > 500_000) {
      setIsError(true);
      setStatusMessage('Body recipe file exceeds 500 KB limit.');
      return;
    }
    try {
      stageEnvelope(await file.text());
    } catch (err) {
      setIsError(true);
      setStatusMessage(err instanceof Error ? err.message : 'Invalid Body Lab JSON file. Current body preserved.');
    }
  };

  const pendingDiffs = pendingEnvelope
    ? computeProportionDiffs(project.proportions, pendingEnvelope.proportions)
    : [];

  return (
    <fieldset className="space-y-3 rounded-lg border border-zinc-800 p-3 text-xs text-zinc-300">
      <legend className="px-1 font-semibold text-amber-300">Authored body (V1)</legend>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <a
            className="text-amber-300 underline hover:text-amber-200"
            href={`${import.meta.env.BASE_URL}body-preview.html`}
            target="_blank"
            rel="noreferrer"
          >
            Open Body Lab
          </a>
          <a
            className="text-sky-300 underline hover:text-sky-200"
            href={`${import.meta.env.BASE_URL}head-preview.html`}
            target="_blank"
            rel="noreferrer"
          >
            Open Head Lab
          </a>
        </div>
        <span className="font-mono text-[11px] text-zinc-400">
          {activeRecipe ? `${activeRecipe.id} (${authoredCount} regions)` : 'Generated base'}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => {
            const human = createRegularHumanPreset();
            updateProportions(human.proportions);
            updateBody({
              ...human.proceduralBody,
              wardrobe: undefined,
              faceConfig: undefined,
              rootElevation: undefined,
              correction: undefined,
            });
            updateMaterial(human.material);
            updateFaceMask(human.faceMask);
            setPart('weapon', human.parts.weapon ?? 'weapon/none');
            updateMotion({ activeState: 'idle' });
            setStatusMessage('Loaded Regular Human V1 (measured proportions + head + editable hair).');
            setIsError(false);
          }}
          className="rounded border border-emerald-500/70 bg-emerald-950/50 px-2.5 py-1 font-semibold text-emerald-200 hover:bg-emerald-900/60"
        >
          Regular Human
        </button>
        <button
          type="button"
          onClick={() => {
            const elegant = createElegantHumanPreset();
            updateProportions(elegant.proportions);
            updateBody({
              ...elegant.proceduralBody,
              wardrobe: undefined,
              faceConfig: undefined,
              rootElevation: undefined,
              correction: undefined,
            });
            updateMaterial(elegant.material);
            updateFaceMask(elegant.faceMask);
            setPart('weapon', elegant.parts.weapon ?? 'weapon/none');
            updateMotion({ activeState: 'idle' });
            setStatusMessage('Loaded Elegant Human V1 (mature 7.5–8 heads proportions + refined silhouette).');
            setIsError(false);
          }}
          className="rounded border border-violet-500/70 bg-violet-950/50 px-2.5 py-1 font-semibold text-violet-200 hover:bg-violet-900/60"
        >
          Elegant Human
        </button>
        <button
          type="button"
          onClick={() => {
            loadProject(createMidnightDuchessProject({ id: project.id }));
            setCameraPreset('front');
            setStatusMessage('Loaded Midnight Duchess (Elegant Human + Gothic Crimson + platinum bob + dark tailored wardrobe).');
            setIsError(false);
          }}
          className="rounded border border-rose-500/70 bg-rose-950/50 px-2.5 py-1 font-semibold text-rose-200 hover:bg-rose-900/60"
        >
          Midnight Duchess
        </button>
        <button
          type="button"
          onClick={() => {
            loadProject(createLowPolyMidnightDuchessProject({ id: project.id }));
            setCameraPreset('front');
            setStatusMessage('Loaded Midnight Duchess (Low-poly) with target bob hair and garment rings.');
            setIsError(false);
          }}
          className="rounded border border-rose-400/70 bg-rose-950/40 px-2.5 py-1 font-semibold text-rose-100 hover:bg-rose-900/50"
        >
          Midnight Duchess (Low-poly)
        </button>
        <button
          type="button"
          onClick={() => {
            loadProject(createVesperAnatomyProject({ id: project.id }));
            setCameraPreset('front');
            setStatusMessage('Loaded Vesper (CC0 MPFB2 hybrid anatomy, R4 minimal face, graphic lighting & crimson lacquer outfit).');
            setIsError(false);
          }}
          className="rounded border border-amber-400/70 bg-amber-950/40 px-2.5 py-1 font-semibold text-amber-100 hover:bg-amber-900/50"
        >
          Vesper
        </button>
        <button
          type="button"
          onClick={() => {
            loadProject(createVioletHarlequinProject({ id: project.id }));
            setCameraPreset('front');
            setStatusMessage('Loaded Violet Harlequin (R2 charcoal skin, violet star eyes, ivory forelock twin-tails & diamond costume).');
            setIsError(false);
          }}
          className="rounded border border-purple-400/70 bg-purple-950/50 px-2.5 py-1 font-semibold text-purple-100 hover:bg-purple-900/60"
        >
          Violet Harlequin
        </button>
        <button
          type="button"
          onClick={() => {
            loadProject(createGothicGunwomanProject({ id: project.id }));
            setCameraPreset('front');
            setStatusMessage('Loaded Gothic Gunwoman with bun hair, puff sleeves, and garment rings.');
            setIsError(false);
          }}
          className="rounded border border-red-500/70 bg-red-950/50 px-2.5 py-1 font-semibold text-red-200 hover:bg-red-900/60"
        >
          Gothic Gunwoman
        </button>
        <button
          type="button"
          onClick={() => {
            updateBody({ topology: 'segmented', guideRecipe: createPlainFigureRecipe(), face: 'eyes', rootElevation: undefined, correction: undefined });
            setStatusMessage('Loaded Plain Figure starter.');
            setIsError(false);
          }}
          className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200 hover:border-amber-500/60"
        >
          Plain Figure
        </button>
        <button
          type="button"
          onClick={() => {
            updateBody({ topology: 'segmented', guideRecipe: createJointedDollRecipe(), face: 'eyes', rootElevation: undefined, correction: undefined });
            setStatusMessage('Loaded Ball-Jointed Doll starter.');
            setIsError(false);
          }}
          className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200 hover:border-amber-500/60"
        >
          Jointed Doll
        </button>
        <button
          type="button"
          onClick={() => {
            updateBody({ topology: 'segmented', guideRecipe: createBrokenShadowRecipe(), face: 'grin', rootElevation: undefined, correction: undefined });
            updateMaterial({ preset: 'arcane_rim', ...MATERIAL_PRESETS.arcane_rim, primaryColor: '#171522', secondaryColor: '#241e35' });
            updateMotion({ activeState: 'twitch' });
            setStatusMessage('Loaded Broken Shadow starter (grin + dark rim + twitch).');
            setIsError(false);
          }}
          className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200 hover:border-amber-500/60"
        >
          Broken Shadow
        </button>
        <button
          type="button"
          onClick={() => {
            loadProject(createDollProject({ id: project.id }));
            setCameraPreset('front');
            setStatusMessage('Loaded Doll (dark dress + floating arms + authored hair).');
            setIsError(false);
          }}
          className="rounded border border-pink-500/70 bg-pink-950/50 px-2.5 py-1 font-semibold text-pink-200 hover:bg-pink-900/60"
        >
          Doll
        </button>
        <button
          type="button"
          onClick={() => {
            loadProject(createFloatingDollProject({ id: project.id }));
            setCameraPreset('front');
            setStatusMessage('Loaded Floating Doll (shorter stature + elevated root + arm gaps).');
            setIsError(false);
          }}
          className="rounded border border-violet-500/70 bg-violet-950/50 px-2.5 py-1 font-semibold text-violet-200 hover:bg-violet-900/60"
        >
          Floating Doll
        </button>
        <div className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950/70 px-1.5 py-0.5">
          <span className="text-[10px] text-zinc-400">Look:</span>
          <button
            type="button"
            aria-pressed={project.material.preset === 'noir_ps1'}
            onClick={() => {
              const { rimColor, rimIntensity, outlineColor, outlineWidth, toonBands, flatShading, ps1Snap } = MATERIAL_PRESETS.noir_ps1;
              updateMaterial({
                preset: 'noir_ps1',
                rimColor,
                rimIntensity: project.proceduralBody.guideRecipe?.id === 'midnight_duchess_v1' ? 0.42 : rimIntensity,
                outlineColor,
                outlineWidth: project.proceduralBody.guideRecipe?.id === 'midnight_duchess_v1' ? 0.010 : outlineWidth,
                toonBands,
                flatShading: project.proceduralBody.guideRecipe?.id === 'midnight_duchess_v1' ? false : flatShading,
                ps1Snap: project.proceduralBody.guideRecipe?.id === 'midnight_duchess_v1' ? 0.0 : ps1Snap,
              });
              setStatusMessage('Switched look to Noir PS1 (same model, palette & outfit).');
              setIsError(false);
            }}
            className="rounded px-2 py-0.5 text-[11px] text-zinc-300 aria-pressed:bg-zinc-700 aria-pressed:text-white"
          >
            Noir
          </button>
          <button
            type="button"
            aria-pressed={project.material.preset === 'painterly_anime'}
            onClick={() => {
              const { rimColor, rimIntensity, outlineColor, outlineWidth, toonBands, flatShading, ps1Snap } = MATERIAL_PRESETS.painterly_anime;
              updateMaterial({
                preset: 'painterly_anime',
                rimColor,
                rimIntensity,
                outlineColor,
                outlineWidth,
                toonBands,
                flatShading,
                ps1Snap,
              });
              setStatusMessage('Switched look to Painterly Anime (same model, palette & outfit).');
              setIsError(false);
            }}
            className="rounded px-2 py-0.5 text-[11px] text-zinc-300 aria-pressed:bg-amber-500/25 aria-pressed:text-amber-200"
          >
            Painterly Anime
          </button>
        </div>
        {activeRecipe && (
          <button
            type="button"
            onClick={() => {
              const rerolled = rerollBodyRecipe(activeRecipe, activeRecipe.seed + 17);
              updateBody({ guideRecipe: rerolled });
              setStatusMessage(`Rerolled body seed ${rerolled.seed}.`);
              setIsError(false);
            }}
            className="rounded border border-sky-500/50 px-2.5 py-1 text-sky-200 hover:bg-sky-500/10"
          >
            Reroll Seed
          </button>
        )}
      </div>

      <AnatomyCustomizerPanel />

      {activeRecipe?.dollArms && (
        <div className="space-y-2 rounded border border-pink-500/30 bg-zinc-950/60 p-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-pink-200">
              Doll Arm Modules
            </span>
            <button
              type="button"
              onClick={() =>
                updateBody({
                  face: project.proceduralBody.face === 'blank' ? 'eyes' : 'blank',
                })
              }
              className="rounded border border-zinc-700 px-2 py-0.5 text-[11px] text-zinc-200 hover:bg-zinc-800"
            >
              Face: {project.proceduralBody.face === 'blank' ? 'Blank' : 'Eyes'}
            </button>
          </div>
          <div role="group" aria-label="Arm controls" className="flex gap-2">
            {([null, 'L', 'R'] as const).map((side) => (
              <button
                key={side ?? 'both'}
                type="button"
                aria-pressed={selectedDollArm === side}
                onClick={() => selectDollArm(side)}
                className="rounded border border-zinc-700 px-2 py-1 aria-pressed:border-amber-400"
              >
                {side === 'L' ? 'Left Arm' : side === 'R' ? 'Right Arm' : 'Both Arms'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(['L', 'R'] as const).filter((side) => !selectedDollArm || selectedDollArm === side).map((side) => {
              const arm = activeRecipe.dollArms![side];
              const updateSide = (patch: Partial<DollArmSideConfig>) => {
                updateBody({
                  guideRecipe: {
                    ...activeRecipe,
                    dollArms: {
                      ...activeRecipe.dollArms!,
                      [side]: { ...arm, ...patch },
                    },
                  },
                });
              };
              return (
                <div key={side} className="space-y-1 rounded border border-zinc-800 bg-zinc-900/60 p-2">
                  <div className="text-[11px] font-medium text-zinc-300">
                    {side === 'L' ? 'Left Arm (L)' : 'Right Arm (R)'}
                  </div>
                  <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                    <span>Kind</span>
                    <select
                      aria-label={`${side === 'L' ? 'Left' : 'Right'} Arm Kind`}
                      value={arm.kind}
                      onChange={(e) => updateSide({ kind: e.target.value as DollArmSideConfig['kind'] })}
                      className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-zinc-100"
                    >
                      <option value="round">round</option>
                      <option value="angular">angular</option>
                      <option value="empty">empty</option>
                    </select>
                  </label>
                  <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                    <span>Gap ({arm.gap.toFixed(3)}m)</span>
                    <input
                      aria-label={`${side === 'L' ? 'Left' : 'Right'} Arm Gap`}
                      type="range"
                      min={0}
                      max={0.25}
                      step={0.005}
                      value={arm.gap}
                      onChange={(e) => updateSide({ gap: Number(e.target.value) })}
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                    <span>Angle ({arm.angleDeg}°)</span>
                    <input
                      aria-label={`${side === 'L' ? 'Left' : 'Right'} Arm Angle`}
                      type="range"
                      min={-45}
                      max={45}
                      step={1}
                      value={arm.angleDeg}
                      onChange={(e) => updateSide({ angleDeg: Number(e.target.value) })}
                    />
                  </label>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={equipFromLab}
          className="rounded border border-amber-500/60 px-3 py-1.5 text-amber-200 hover:bg-amber-500/10"
        >
          Equip saved Body Lab recipe
        </button>
        <button
          type="button"
          onClick={() => {
            try {
              const saved = localStorage.getItem(HEAD_LAB_RECIPE_STORAGE_KEY);
              if (!saved) {
                setIsError(true);
                setStatusMessage('Edit a head in Head Lab first to save it locally.');
                return;
              }
              const parsed = parseHeadRecipe(saved);
              updateBody({ topology: 'segmented', headRecipe: parsed });
              setIsError(false);
              setStatusMessage(`Equipped Head Lab recipe (${parsed.id}).`);
            } catch (err) {
              setIsError(true);
              setStatusMessage(err instanceof Error ? err.message : 'Could not read Head Lab recipe.');
            }
          }}
          className="rounded border border-sky-500/60 px-3 py-1.5 text-sky-200 hover:bg-sky-500/10"
        >
          Equip saved Head Lab recipe
        </button>
        <button
          type="button"
          onClick={() => {
            const hero = createCrimsonAcademyPreset();
            updateProportions(hero.proportions);
            updateBody(hero.proceduralBody);
            updateMaterial(hero.material);
            updateFaceMask(hero.faceMask);
            setPart('weapon', hero.parts.weapon ?? 'weapon/none');
            updateMotion({ activeState: 'idle' });
            setCameraPreset('front');
            setStatusMessage('Loaded Crimson Academy (body + authored hair + outfit).');
            setIsError(false);
          }}
          className="rounded border border-rose-500/70 bg-rose-950/50 px-2.5 py-1 font-semibold text-rose-200 hover:bg-rose-900/60"
        >
          Crimson Academy (Ref)
        </button>
        {activeRecipe && (
          <button
            type="button"
            onClick={() => {
              updateBody({ guideRecipe: undefined });
              setStatusMessage('Reverted to generated procedural base.');
              setIsError(false);
            }}
            className="rounded border border-zinc-700 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800"
          >
            Clear authored body
          </button>
        )}
      </div>

      {activeRecipe && skirt && (
        <div className="grid grid-cols-2 gap-2">
          {([
            { key: 'length', label: 'Skirt Length', min: 0.28, max: 0.60 },
            { key: 'flare', label: 'Skirt Flare', min: 0.24, max: 0.50 },
          ] as const).map(({ key, label, min, max }) => (
            <label key={key} className="grid gap-1">
              {label}
              <input
                type="range"
                min={min}
                max={max}
                step={0.01}
                value={skirt[key]}
                onChange={(e) => updateBody({
                  guideRecipe: { ...activeRecipe, dollSkirt: { ...skirt, [key]: Number(e.target.value) } },
                })}
              />
            </label>
          ))}
        </div>
      )}

      <label className="block">
        Import Body Lab JSON
        <input
          className="mt-1 block w-full text-xs text-zinc-400"
          type="file"
          accept=".json,application/json"
          onChange={importJson}
        />
      </label>

      {pendingEnvelope && (
        <div className="space-y-2 rounded border border-amber-500/50 bg-zinc-900/90 p-2.5">
          <p className="font-semibold text-amber-200">
            Preview conversion for {pendingEnvelope.guideRecipe.id}
          </p>
          {body.topology === 'continuous' && (
            <p className="text-zinc-300">Switching from continuous topology to segmented authored recipe.</p>
          )}
          {body.correction && (
            <p className="text-rose-300">
              Warning: Applying an authored body recipe replaces the fitted reference mesh correction.
            </p>
          )}
          {pendingDiffs.length > 0 && (
            <ul className="space-y-0.5 font-mono text-[11px] text-zinc-300">
              {pendingDiffs.slice(0, 6).map((d) => (
                <li key={d.key}>
                  {d.key}: {d.from.toFixed(2)} → {d.to.toFixed(2)}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => {
            updateBody({ topology: 'segmented', guideRecipe: createPlainFigureRecipe(), face: 'eyes', correction: undefined });
            setStatusMessage('Loaded Plain Figure starter.');
            setIsError(false);
          }}
          className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200 hover:border-amber-500/60"
        >
          Plain Figure
        </button>
        <button
          type="button"
          onClick={() => {
            updateBody({ topology: 'segmented', guideRecipe: createJointedDollRecipe(), face: 'eyes', correction: undefined });
            setStatusMessage('Loaded Ball-Jointed Doll starter.');
            setIsError(false);
          }}
          className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200 hover:border-amber-500/60"
        >
          Jointed Doll
        </button>
        <button
          type="button"
          onClick={() => {
            updateBody({ topology: 'segmented', guideRecipe: createBrokenShadowRecipe(), face: 'grin', correction: undefined });
            updateMaterial({ preset: 'arcane_rim', ...MATERIAL_PRESETS.arcane_rim, primaryColor: '#171522', secondaryColor: '#241e35' });
            updateMotion({ activeState: 'twitch' });
            setStatusMessage('Loaded Broken Shadow starter (grin + dark rim + twitch).');
            setIsError(false);
          }}
          className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200 hover:border-amber-500/60"
        >
          Broken Shadow
        </button>
        <button
          type="button"
          onClick={() => {
            const hero = createCrimsonAcademyPreset();
            updateProportions(hero.proportions);
            updateBody(hero.proceduralBody);
            updateMaterial(hero.material);
            updateFaceMask(hero.faceMask);
            setPart('weapon', hero.parts.weapon ?? 'weapon/none');
            updateMotion({ activeState: 'idle' });
            setCameraPreset('front');
            setStatusMessage('Loaded Crimson Academy (body + authored hair + outfit).');
            setIsError(false);
          }}
          className="rounded border border-rose-500/70 bg-rose-950/50 px-2.5 py-1 font-semibold text-rose-200 hover:bg-rose-900/60"
        >
          Crimson Academy (Ref)
        </button>
        {activeRecipe && (
          <button
            type="button"
            onClick={() => {
              const rerolled = rerollBodyRecipe(activeRecipe, activeRecipe.seed + 17);
              updateBody({ guideRecipe: rerolled });
              setStatusMessage(`Rerolled body seed ${rerolled.seed}.`);
              setIsError(false);
            }}
            className="rounded border border-sky-500/50 px-2.5 py-1 text-sky-200 hover:bg-sky-500/10"
          >
            Reroll Seed
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => commitEnvelope(pendingEnvelope, true)}
              className="rounded bg-amber-500 px-2.5 py-1 font-semibold text-zinc-950"
            >
              Apply recipe + proportions
            </button>
            <button
              type="button"
              onClick={() => commitEnvelope(pendingEnvelope, false)}
              className="rounded border border-zinc-600 px-2.5 py-1 text-zinc-200"
            >
              Apply recipe only
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingEnvelope(null);
                setStatusMessage('Conversion canceled.');
              }}
              className="rounded px-2 py-1 text-zinc-400 hover:text-zinc-200"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <p role={isError ? 'alert' : 'status'} className={isError ? 'text-rose-300' : 'text-sky-300'}>
          {statusMessage}
        </p>
      )}
    </fieldset>
  );
}
