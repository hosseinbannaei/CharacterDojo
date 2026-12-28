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
import { createNewHumanProject } from '../engine/anatomy/humanPreset';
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
  const setCameraPreset = useCharacterStore((s) => s.setCameraPreset);
  const [statusMessage, setStatusMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [pendingEnvelope, setPendingEnvelope] = useState<BodyLabEnvelope | null>(null);

  const isAnatomy = Boolean(project.anatomy?.enabled);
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
    <div className="space-y-3 text-xs text-zinc-300">
      {/* Primary High-Detail Human Creator */}
      <fieldset className="space-y-2.5 rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
        <legend className="px-1 font-semibold text-amber-300">Characters</legend>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
          <span>
            {isAnatomy
              ? 'High-detail shared anatomy, head, dynamic face & hair'
              : `Legacy project · ${activeRecipe ? `${activeRecipe.id} (${authoredCount} regions)` : 'Generated base'}`}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            data-preset="new_human"
            onClick={() => {
              loadProject(createNewHumanProject({ id: `human_${Date.now().toString(36)}` }));
              setCameraPreset('front');
              setStatusMessage('Created New Human (neutral A-pose, fitted starter outfit, open eyes & relaxed mouth).');
              setIsError(false);
            }}
            className={`rounded border px-2.5 py-1.5 font-semibold transition ${
              isAnatomy && project.anatomy?.outfit?.style === 'none'
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                : 'border-emerald-500/60 bg-emerald-950/40 text-emerald-200 hover:bg-emerald-900/50'
            }`}
          >
            New Human
          </button>
          <button
            type="button"
            data-preset="vesper"
            onClick={() => {
              loadProject(createVesperAnatomyProject({ id: 'vesper_anatomy_v2' }));
              setCameraPreset('front');
              setStatusMessage('Loaded Vesper (high-detail anatomy, R03/R04 identity & crimson lacquer outfit).');
              setIsError(false);
            }}
            className={`rounded border px-2.5 py-1.5 font-semibold transition ${
              isAnatomy && project.anatomy?.outfit?.style === 'vesper_lacquer'
                ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                : 'border-amber-400/60 bg-amber-950/40 text-amber-100 hover:bg-amber-900/50'
            }`}
          >
            Vesper
          </button>
          <button
            type="button"
            data-preset="violet_harlequin"
            onClick={() => {
              loadProject(createVioletHarlequinProject({ id: 'violet_harlequin_v1' }));
              setCameraPreset('front');
              setStatusMessage('Loaded Violet Harlequin (R2 charcoal skin, violet star eyes & twin-tails).');
              setIsError(false);
            }}
            className={`rounded border px-2.5 py-1.5 font-semibold transition ${
              isAnatomy && project.anatomy?.outfit?.style === 'violet_harlequin'
                ? 'border-purple-400 bg-purple-500/20 text-purple-100'
                : 'border-purple-400/60 bg-purple-950/40 text-purple-100 hover:bg-purple-900/50'
            }`}
          >
            Violet Harlequin
          </button>
        </div>

        <AnatomyCustomizerPanel />
      </fieldset>

      {/* Doll arm controls remain visible when editing a Doll project */}
      {!isAnatomy && activeRecipe?.dollArms && (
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
            {(['L', 'R'] as const)
              .filter((side) => !selectedDollArm || selectedDollArm === side)
              .map((side) => {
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

      {!isAnatomy && activeRecipe && skirt && (
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-zinc-800 p-2.5">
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
                onChange={(e) =>
                  updateBody({
                    guideRecipe: { ...activeRecipe, dollSkirt: { ...skirt, [key]: Number(e.target.value) } },
                  })
                }
              />
            </label>
          ))}
        </div>
      )}

      {/* Collapsed Legacy Projects section keeps older V1 procedural humans, dolls & Lab tools usable */}
      <details
        data-legacy-section="true"
        className="rounded-lg border border-zinc-800/80 bg-zinc-950/30 p-2.5"
      >
        <summary className="cursor-pointer select-none text-[11px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-200">
          Legacy Projects (V1 / Procedural &amp; Dolls)
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-[11px] text-zinc-500">
            Retired V1 procedural humans and distinct doll/segmented families kept loadable for existing projects. New human development uses the shared high-detail anatomy creator above.
          </p>

          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Legacy Procedural Humans (V1)
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const human = createRegularHumanPreset();
                  loadProject({
                    ...project,
                    name: 'Regular Human',
                    anatomy: undefined,
                    buildMode: 'procedural',
                    proportions: human.proportions,
                    proceduralBody: {
                      ...human.proceduralBody,
                      wardrobe: undefined,
                      faceConfig: undefined,
                      rootElevation: undefined,
                      correction: undefined,
                    },
                    material: human.material,
                    faceMask: human.faceMask,
                    parts: { ...project.parts, weapon: human.parts.weapon ?? 'weapon/none' },
                    motion: { ...project.motion, activeState: 'idle' },
                  });
                  setCameraPreset('front');
                  setStatusMessage('Loaded legacy Regular Human V1 (preserved appearance).');
                  setIsError(false);
                }}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200 hover:border-emerald-500/60"
              >
                Regular Human
              </button>
              <button
                type="button"
                onClick={() => {
                  const elegant = createElegantHumanPreset();
                  loadProject({
                    ...project,
                    name: 'Elegant Human',
                    anatomy: undefined,
                    buildMode: 'procedural',
                    proportions: elegant.proportions,
                    proceduralBody: {
                      ...elegant.proceduralBody,
                      wardrobe: undefined,
                      faceConfig: undefined,
                      rootElevation: undefined,
                      correction: undefined,
                    },
                    material: elegant.material,
                    faceMask: elegant.faceMask,
                    parts: { ...project.parts, weapon: elegant.parts.weapon ?? 'weapon/none' },
                    motion: { ...project.motion, activeState: 'idle' },
                  });
                  setCameraPreset('front');
                  setStatusMessage('Loaded legacy Elegant Human V1.');
                  setIsError(false);
                }}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200 hover:border-violet-500/60"
              >
                Elegant Human
              </button>
              <button
                type="button"
                onClick={() => {
                  loadProject(createMidnightDuchessProject({ id: project.id }));
                  setCameraPreset('front');
                  setStatusMessage('Loaded legacy Midnight Duchess.');
                  setIsError(false);
                }}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200 hover:border-rose-500/60"
              >
                Midnight Duchess
              </button>
              <button
                type="button"
                onClick={() => {
                  loadProject(createLowPolyMidnightDuchessProject({ id: project.id }));
                  setCameraPreset('front');
                  setStatusMessage('Loaded legacy Midnight Duchess (Low-poly).');
                  setIsError(false);
                }}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200 hover:border-rose-400/60"
              >
                Midnight Duchess (Low-poly)
              </button>
              <button
                type="button"
                onClick={() => {
                  loadProject(createGothicGunwomanProject({ id: project.id }));
                  setCameraPreset('front');
                  setStatusMessage('Loaded legacy Gothic Gunwoman.');
                  setIsError(false);
                }}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200 hover:border-red-500/60"
              >
                Gothic Gunwoman
              </button>
              <button
                type="button"
                onClick={() => {
                  const hero = createCrimsonAcademyPreset();
                  loadProject({
                    ...project,
                    name: 'Crimson Academy',
                    anatomy: undefined,
                    buildMode: 'procedural',
                    proportions: hero.proportions,
                    proceduralBody: hero.proceduralBody,
                    material: hero.material,
                    faceMask: hero.faceMask,
                    parts: { ...project.parts, weapon: hero.parts.weapon ?? 'weapon/none' },
                    motion: { ...project.motion, activeState: 'idle' },
                  });
                  setCameraPreset('front');
                  setStatusMessage('Loaded legacy Crimson Academy (Ref).');
                  setIsError(false);
                }}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200 hover:border-rose-500/60"
              >
                Crimson Academy (Ref)
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Dolls &amp; Segmented Families
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  loadProject({
                    ...project,
                    anatomy: undefined,
                    proceduralBody: {
                      ...project.proceduralBody,
                      topology: 'segmented',
                      guideRecipe: createPlainFigureRecipe(),
                      face: 'eyes',
                      rootElevation: undefined,
                      correction: undefined,
                    },
                  });
                  setStatusMessage('Loaded Plain Figure segmented starter.');
                  setIsError(false);
                }}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200 hover:border-amber-500/60"
              >
                Plain Figure
              </button>
              <button
                type="button"
                onClick={() => {
                  loadProject({
                    ...project,
                    anatomy: undefined,
                    proceduralBody: {
                      ...project.proceduralBody,
                      topology: 'segmented',
                      guideRecipe: createJointedDollRecipe(),
                      face: 'eyes',
                      rootElevation: undefined,
                      correction: undefined,
                    },
                  });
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
                  loadProject({
                    ...project,
                    anatomy: undefined,
                    material: {
                      ...project.material,
                      preset: 'arcane_rim',
                      ...MATERIAL_PRESETS.arcane_rim,
                      primaryColor: '#171522',
                      secondaryColor: '#241e35',
                    },
                    motion: { ...project.motion, activeState: 'twitch' },
                    proceduralBody: {
                      ...project.proceduralBody,
                      topology: 'segmented',
                      guideRecipe: createBrokenShadowRecipe(),
                      face: 'grin',
                      rootElevation: undefined,
                      correction: undefined,
                    },
                  });
                  setStatusMessage('Loaded Broken Shadow segmented starter.');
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
                  setStatusMessage('Loaded Doll (floating arms + authored hair).');
                  setIsError(false);
                }}
                className="rounded border border-pink-500/50 bg-pink-950/40 px-2.5 py-1 text-pink-200 hover:bg-pink-900/50"
              >
                Doll
              </button>
              <button
                type="button"
                onClick={() => {
                  loadProject(createFloatingDollProject({ id: project.id }));
                  setCameraPreset('front');
                  setStatusMessage('Loaded Floating Doll.');
                  setIsError(false);
                }}
                className="rounded border border-violet-500/50 bg-violet-950/40 px-2.5 py-1 text-violet-200 hover:bg-violet-900/50"
              >
                Floating Doll
              </button>
            </div>
          </div>

          {!isAnatomy && (
            <>
              <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800/70 pt-2">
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
                      setStatusMessage('Switched legacy look to Noir PS1.');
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
                      setStatusMessage('Switched legacy look to Painterly Anime.');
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
                      setStatusMessage(`Rerolled legacy body seed ${rerolled.seed}.`);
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

              <label className="block">
                Import Body Lab JSON
                <input
                  className="mt-1 block w-full text-xs text-zinc-400"
                  type="file"
                  accept=".json,application/json"
                  onChange={importJson}
                />
              </label>
            </>
          )}
        </div>
      </details>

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
    </div>
  );
}
