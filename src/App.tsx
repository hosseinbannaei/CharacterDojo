import React, { useEffect, useState } from 'react';
import {
  User,
  Smile,
  Palette,
  Activity,
  FileCode2,
  ChevronRight,
  ChevronLeft,
  Wrench,
  Sparkles,
  Play,
  Command,
  PanelLeftOpen,
} from 'lucide-react';
import type { CanonicalRig } from './engine/rig/canonicalRig';
import { useCharacterStore, type WizardStep } from './store/useCharacterStore';
import { Viewport3D } from './components/Viewport3D';
import { AssetManagerView } from './components/AssetManagerView';
import { Step1Body } from './components/steps/Step1Body';
import { Step2FaceMask } from './components/steps/Step2FaceMask';
import { Step3ShaderStyle } from './components/steps/Step3ShaderStyle';
import { Step4Motion } from './components/steps/Step4Motion';
import { Step5BehaviorExport } from './components/steps/Step5BehaviorExport';
import {
  CollapsiblePane,
  CommandPalette,
  GameButton,
  GameUIProvider,
  THEMES,
  useCommandStore,
  useThemeStore,
  type ThemeTokens,
} from 'wrench-gui';

const Playtest = React.lazy(() => import('./components/Playtest').then(({ Playtest }) => ({ default: Playtest })));
const WrenchStudio = React.lazy(() => import('./studio/WrenchStudio').then(({ WrenchStudio }) => ({ default: WrenchStudio })));
const PlayerApp = React.lazy(() => import('./player/PlayerApp').then(({ PlayerApp }) => ({ default: PlayerApp })));

const DOJO_THEME: ThemeTokens = {
  ...THEMES['field-instruments'],
  id: 'character-dojo',
  name: 'Character Dojo',
  inspiration: 'Workshop steel, warm resin, and pale cyan focus',
  description: 'A distinct character workshop palette with clear amber commit actions.',
  colors: {
    ...THEMES['field-instruments'].colors,
    bg: '#11151a',
    surface: '#1a2026',
    surfaceElevated: '#252d34',
    border: '#414c54',
    accent: '#f0a64b',
    accentSecondary: '#5dbdb3',
    onAccent: '#171a1e',
    text: '#ede8dd',
    muted: '#aeb8b8',
    danger: '#dc7369',
    glow: '#f0a64b',
  },
  scene3d: {
    primaryColor: '#f0a64b',
    wireframeColor: '#5dbdb3',
    rimColor: '#f0a64b',
    fogColor: '#11151a',
  },
};

const WIZARD_STEPS: Array<{ step: WizardStep; title: string; subtitle: string; icon: React.ReactNode }> = [
  { step: 1, title: 'Body & Loadout', subtitle: 'Gear slots or 2D-to-3D', icon: <User className="h-4 w-4" /> },
  { step: 2, title: 'Face Mask', subtitle: '2D SVG symbolic mask', icon: <Smile className="h-4 w-4" /> },
  { step: 3, title: 'Shader & Style', subtitle: 'Noir / PS1 / Rim material', icon: <Palette className="h-4 w-4" /> },
  { step: 4, title: 'Procedural Motion', subtitle: 'Idle, Walk, Run & Attack', icon: <Activity className="h-4 w-4" /> },
  { step: 5, title: 'Behavior & Export', subtitle: 'Game JSON + GLB export', icon: <FileCode2 className="h-4 w-4" /> },
];

function AppWorkspace() {
  const appMode = useCharacterStore((s) => s.appMode);
  const setAppMode = useCharacterStore((s) => s.setAppMode);
  const activeStep = useCharacterStore((s) => s.activeStep);
  const setStep = useCharacterStore((s) => s.setStep);
  const setManifest = useCharacterStore((s) => s.setManifest);
  const project = useCharacterStore((s) => s.project);
  const duchessPreview = useCharacterStore((s) => s.duchessPreview);
  const setDuchessPreview = useCharacterStore((s) => s.setDuchessPreview);
  const expressionWeight = useCharacterStore((s) => s.expressionWeight);
  const setExpressionWeight = useCharacterStore((s) => s.setExpressionWeight);
  const buildMode = project.buildMode;
  const anatomyEnabled = Boolean(project.anatomy?.enabled);
  const wizardSteps = React.useMemo(
    () =>
      WIZARD_STEPS.map((s) =>
        s.step === 2 && anatomyEnabled
          ? { ...s, title: 'Face & Landmarks', subtitle: 'Dynamic 2D face bound to head' }
          : s.step === 1 && anatomyEnabled
            ? { ...s, title: 'Human Creator', subtitle: 'High-detail body, head & wardrobe' }
            : s,
      ),
    [anatomyEnabled],
  );
  const [rig, setRig] = useState<CanonicalRig | null>(null);
  const [playtesting, setPlaytesting] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioPlaytestDoc, setStudioPlaytestDoc] = useState<import('./engine/project/projectSchema').WrenchProjectDocument | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorWidth, setInspectorWidth] = useState(395);
  const prevLightRef = React.useRef<import('./engine/shaders/noirToonMaterial').ViewportLightingMode>('dusk_arena');

  // Register editor-scoped commands for WrenchGUI CommandPalette (protected from text inputs & playtest!)
  useEffect(() => {
    const store = useCommandStore.getState();
    store.registerCommands([
      {
        id: 'dojo.frameFace',
        label: 'Frame Face',
        description: 'Focus camera straight onto the character face or restore previous view.',
        group: 'Camera',
        shortcuts: ['Mod+Shift+F'],
        keywords: ['face', 'camera', 'closeup', 'zoom'],
        when: () => !playtesting && !studioPlaytestDoc && appMode === 'forge',
        execute: () => useCharacterStore.getState().toggleFaceCloseupCamera(),
      },
      {
        id: 'dojo.toggleClay',
        label: 'Toggle Clay Mode',
        description: 'Switch viewport between neutral clay sculpt and active shaders.',
        group: 'Viewport',
        shortcuts: ['Mod+Shift+C'],
        keywords: ['clay', 'sculpt', 'shader', 'lighting'],
        when: () => !playtesting && !studioPlaytestDoc && appMode === 'forge',
        execute: () => {
          const s = useCharacterStore.getState();
          if (s.lightingMode === 'neutral_clay') {
            s.setLightingMode(prevLightRef.current);
          } else {
            prevLightRef.current = s.lightingMode;
            s.setLightingMode('neutral_clay');
          }
        },
      },
      {
        id: 'dojo.resetExpression',
        label: 'Reset Expression',
        description: 'Return temporary expression, gaze, and blink previews to saved defaults.',
        group: 'Face',
        keywords: ['face', 'expression', 'neutral', 'reset', 'smirk'],
        when: () => !playtesting && !studioPlaytestDoc,
        execute: () => {
          const s = useCharacterStore.getState();
          s.resetAnatomyPreviewState();
          s.setExpressionWeight(0);
        },
      },
      {
        id: 'dojo.toggleHairPreview',
        label: 'Toggle Hair Preview',
        description: 'Temporarily hide or show hair without changing the saved project.',
        group: 'Face',
        keywords: ['hair', 'hide', 'show', 'preview'],
        when: () => !playtesting && !studioPlaytestDoc,
        execute: () => {
          const s = useCharacterStore.getState();
          s.setAnatomyHairVisible(!s.anatomyHairVisible);
        },
      },
      {
        id: 'dojo.undoAnatomy',
        label: 'Undo Character Edit',
        description: 'Undo the last anatomy, head, hair, or face edit.',
        group: 'Edit',
        keywords: ['undo', 'revert'],
        when: () => !playtesting && useCharacterStore.getState().anatomyUndoStack.length > 0,
        execute: () => {
          useCharacterStore.getState().undoAnatomy();
        },
      },
      {
        id: 'dojo.redoAnatomy',
        label: 'Redo Character Edit',
        description: 'Redo the previously undone anatomy edit.',
        group: 'Edit',
        keywords: ['redo'],
        when: () => !playtesting && useCharacterStore.getState().anatomyRedoStack.length > 0,
        execute: () => {
          useCharacterStore.getState().redoAnatomy();
        },
      },
    ]);
    return () => {
      for (const id of [
        'dojo.frameFace',
        'dojo.toggleClay',
        'dojo.resetExpression',
        'dojo.toggleHairPreview',
        'dojo.undoAnatomy',
        'dojo.redoAnatomy',
      ]) {
        store.unregisterCommand(id);
      }
    };
  }, [playtesting, studioPlaytestDoc, appMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (playtesting || studioPlaytestDoc) return;
      const tag = (e.target as HTMLElement | null)?.tagName ?? '';
      const isEditingText =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean((e.target as HTMLElement | null)?.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        useCommandStore.getState().togglePalette();
        return;
      }
      if (useCommandStore.getState().paletteOpen) return;
      const match = useCommandStore.getState().findMatchingCommand(e, { isEditingText });
      if (match) {
        e.preventDefault();
        void match.execute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playtesting, studioPlaytestDoc]);

  useEffect(() => {
    if (appMode !== 'assets' && buildMode !== 'modular') return;
    fetch(`/assets/parts/manifest.json?t=${Date.now()}`)
      .then((r) => r.json())
      .then((data) => setManifest(data))
      .catch((err) => console.warn('Could not load parts manifest:', err));
  }, [appMode, buildMode, setManifest]);

  const currentMeta = WIZARD_STEPS.find((w) => w.step === activeStep)!;

  if (studioPlaytestDoc) return (
    <React.Suspense fallback={<div role="status" className="grid h-screen place-items-center">Launching Wrench player…</div>}>
      <PlayerApp
        initialProject={studioPlaytestDoc}
        isPlaytest
        onExit={() => setStudioPlaytestDoc(null)}
      />
    </React.Suspense>
  );

  if (playtesting) return (
    <React.Suspense fallback={<div role="status" className="grid h-screen place-items-center">Preparing the arena…</div>}>
      <Playtest
        project={project}
        onExit={() => setPlaytesting(false)}
        duchessPreview={duchessPreview}
        onToggleDuchessPreview={() => setDuchessPreview(!duchessPreview)}
        expressionWeight={expressionWeight}
        onExpressionWeightChange={setExpressionWeight}
      />
    </React.Suspense>
  );

  return (
    <div className="dojo-app-frame flex h-screen w-screen flex-col text-zinc-100">
      {/* Game-Like Top Navigation Bar */}
      <header className="aaa-glass relative z-10 flex h-12 shrink-0 items-center justify-between border-x-0 border-t-0 border-b border-white/10 bg-[#0b0e13]/85 px-4">
        <div className="flex items-center gap-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-cyan-300/30 bg-gradient-to-br from-cyan-400/20 via-slate-900 to-rose-500/20 text-cyan-300 shadow-[0_0_14px_rgba(103,232,249,0.22),0_0_10px_rgba(244,63,94,0.16)]">
            <Sparkles className="h-4 w-4 drop-shadow-[0_0_6px_rgba(103,232,249,0.55)]" />
          </div>
          <div>
            <h1 className="text-sm font-extrabold tracking-[0.14em] text-zinc-100">
              CHARACTER<span className="bg-gradient-to-r from-cyan-300 to-rose-400 bg-clip-text text-transparent drop-shadow-[0_0_8px_rgba(103,232,249,0.28)]">DOJO</span>
            </h1>
          </div>
        </div>

        {/* Mode Switcher: Character Forge vs Asset Manager */}
        <div className="dojo-mode-switch flex items-center gap-1 rounded-xl border border-white/10 bg-[#11161f]/75 p-1 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          <GameButton
            id="dojo-mode-forge"
            layoutGroup="dojo-mode-switch"
            ariaLabel="Character Forge mode"
            ariaPressed={appMode === 'forge' && !studioOpen}
            onActivate={() => { setStudioOpen(false); setAppMode('forge'); }}
            active={appMode === 'forge' && !studioOpen}
            icon={<User className="h-3.5 w-3.5" />}
            variant={appMode === 'forge' && !studioOpen ? 'primary' : 'ghost'}
            className="min-h-9 px-3 py-1"
          >
            Character Forge
          </GameButton>
          <GameButton
            id="dojo-mode-studio"
            layoutGroup="dojo-mode-switch"
            ariaLabel="Wrench Studio mode"
            ariaPressed={studioOpen}
            onActivate={() => setStudioOpen(true)}
            active={studioOpen}
            icon={<Sparkles className="h-3.5 w-3.5" />}
            variant={studioOpen ? 'primary' : 'ghost'}
            className="min-h-9 px-3 py-1"
          >
            Wrench Studio
          </GameButton>
          <GameButton
            id="dojo-mode-assets"
            layoutGroup="dojo-mode-switch"
            ariaLabel="Asset Manager mode"
            ariaPressed={appMode === 'assets' && !studioOpen}
            onActivate={() => { setStudioOpen(false); setAppMode('assets'); }}
            active={appMode === 'assets' && !studioOpen}
            icon={<Wrench className="h-3.5 w-3.5" />}
            variant={appMode === 'assets' && !studioOpen ? 'primary' : 'ghost'}
            className="min-h-9 px-3 py-1"
          >
            Asset Manager
          </GameButton>
        </div>

        <div className="flex items-center gap-2">
          <GameButton
            id="dojo-command-palette"
            ariaLabel="Open Command Palette (Ctrl+K)"
            title="Command Palette (Ctrl+K)"
            icon={<Command className="h-3.5 w-3.5" />}
            onActivate={() => useCommandStore.getState().setPaletteOpen(true)}
            variant="ghost"
            className="min-h-9 px-2.5 py-1 text-xs"
          >
            Commands
          </GameButton>
          {appMode === 'forge' && buildMode === 'procedural' && (
            <>
              <GameButton
                id="dojo-duchess-preview"
                ariaLabel="Enhanced preview (continuous knees and elbows, sculpted feet, blink and gaze, restrained expression, skin and cloth polish, layered bob hair with root depth and anisotropic highlights)"
                ariaPressed={duchessPreview}
                active={duchessPreview}
                title="Enhanced preview: continuous knees & elbows, sculpted feet, blink/gaze, restrained expression, skin/cloth polish, and layered bob hair with root depth & anisotropic highlights"
                onActivate={() => setDuchessPreview(!duchessPreview)}
                variant={duchessPreview ? 'primary' : 'default'}
                className="min-h-9 px-3 py-1"
              >
                Enhanced preview
              </GameButton>
              {duchessPreview && project.proceduralBody.face === 'illustrated' && (
                <div
                  role="group"
                  aria-label="Temporary expression weight"
                  className="flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-900/80 px-2.5 py-1 text-xs text-zinc-200"
                >
                  <label htmlFor="dojo-expression-weight" className="text-[11px] font-medium text-zinc-300">
                    Expression
                  </label>
                  <input
                    id="dojo-expression-weight"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={expressionWeight}
                    onChange={(e) => setExpressionWeight(parseFloat(e.target.value))}
                    aria-valuemin={0}
                    aria-valuemax={1}
                    aria-valuenow={expressionWeight}
                    className="w-16 accent-amber-400"
                  />
                  <span className="w-8 text-right font-mono text-[10px] text-zinc-400">
                    {Math.round(expressionWeight * 100)}%
                  </span>
                  {expressionWeight > 0 && (
                    <button
                      type="button"
                      onClick={() => setExpressionWeight(0)}
                      aria-label="Reset expression to neutral"
                      className="rounded px-1 text-[10px] font-semibold text-amber-300 hover:bg-zinc-800"
                    >
                      Neutral
                    </button>
                  )}
                </div>
              )}
              <GameButton id="dojo-playtest"
                icon={<Play className="h-3.5 w-3.5" />} onActivate={() => setPlaytesting(true)}
                variant="default" className="min-h-9 px-3 py-1">
                Playtest
              </GameButton>
            </>
          )}
        </div>
      </header>

      {/* Main Content */}
      {studioOpen ? (
        <div className="dojo-workspace min-h-0 flex-1">
          <React.Suspense fallback={<div role="status" className="grid h-full place-items-center">Opening Wrench Studio…</div>}>
            <WrenchStudio
              activeCharacterProject={project}
              onOpenCharacterForge={() => { setStudioOpen(false); setAppMode('forge'); }}
              onPlaytest={(doc) => setStudioPlaytestDoc(doc)}
            />
          </React.Suspense>
        </div>
      ) : appMode === 'assets' ? (
        <div className="dojo-workspace min-h-0 flex-1">
          <AssetManagerView />
        </div>
      ) : (
        <div className="dojo-workspace relative flex min-h-0 flex-1">
          {!inspectorOpen && (
            <button
              type="button"
              onClick={() => setInspectorOpen(true)}
              aria-label="Open character inspector"
              className="absolute top-3 left-3 z-20 flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900/90 px-2.5 py-1.5 text-xs font-medium text-zinc-200 shadow-lg backdrop-blur-md hover:border-amber-400 hover:text-amber-200"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" />
              Inspector
            </button>
          )}
          {/* Left Focused Wizard Panel via WrenchGUI CollapsiblePane */}
          <CollapsiblePane
            id="dojo-inspector-pane"
            title={currentMeta.title}
            subtitle={currentMeta.subtitle}
            side="left"
            open={inspectorOpen}
            onOpenChange={setInspectorOpen}
            mode="docked"
            sizePx={inspectorWidth}
            defaultSizePx={395}
            minPx={300}
            maxPx={540}
            onSizeChange={setInspectorWidth}
            glass
            headerRight={
              <span className="rounded-md bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                {activeStep}/5
              </span>
            }
            className="dojo-step-panel h-full shrink-0 border-r bg-zinc-950"
          >
            <div className="flex h-full min-h-0 flex-col">
              {/* Clean Stepper Rail */}
              <div className="dojo-step-rail grid grid-cols-5 gap-1 border-b px-3 py-2">
                {wizardSteps.map((s) => {
                  const active = s.step === activeStep;
                  const done = s.step < activeStep;
                  return (
                    <GameButton
                      key={s.step}
                      id={`dojo-step-${s.step}`}
                      onActivate={() => setStep(s.step)}
                      title={`${s.step}. ${s.title}`}
                      ariaLabel={`${s.step}. ${s.title}: ${s.subtitle}`}
                      ariaCurrent={active ? 'step' : undefined}
                      active={active}
                      variant={active ? 'primary' : 'default'}
                      icon={s.icon}
                      className={`w-full flex-col items-center justify-center gap-1 py-2 text-[10px] ${done ? 'opacity-90' : ''}`}
                    >
                      {s.step}
                    </GameButton>
                  );
                })}
              </div>

              {/* Focused Step Content */}
              <div className="flex-1 overflow-y-auto px-5 py-4">
                {activeStep === 1 && <Step1Body />}
                {activeStep === 2 && <Step2FaceMask />}
                {activeStep === 3 && <Step3ShaderStyle />}
                {activeStep === 4 && <Step4Motion />}
                {activeStep === 5 && <Step5BehaviorExport rig={rig} />}
              </div>

              {/* Wizard Footer Navigation */}
              <div className="flex items-center justify-between border-t border-zinc-800/80 px-5 py-3">
                <GameButton
                  id="dojo-step-back"
                  disabled={activeStep === 1}
                  onActivate={() => setStep((activeStep - 1) as WizardStep)}
                  variant="ghost"
                  icon={<ChevronLeft className="h-4 w-4" />}
                  className="min-h-10 px-3 py-1.5 text-xs"
                >
                  Back
                </GameButton>

                {activeStep < 5 && (
                  <GameButton
                    id="dojo-step-next"
                    onActivate={() => setStep((activeStep + 1) as WizardStep)}
                    variant="primary"
                    className="min-h-10 px-4 py-1.5 text-xs"
                  >
                    Next: {WIZARD_STEPS[activeStep].title}
                    <ChevronRight className="h-4 w-4" />
                  </GameButton>
                )}
              </div>
            </div>
          </CollapsiblePane>

          {/* Right 3D Viewport */}
          <main className="dojo-world h-full flex-1">
            <Viewport3D onRigReady={setRig} />
          </main>
        </div>
      )}
      <CommandPalette placeholder="Search commands (Frame Face, Toggle Clay, Reset Expression)…" />
    </div>
  );
}

export function App() {
  const [themeTarget, setThemeTarget] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const themes = useThemeStore.getState();
    themes.registerTheme(DOJO_THEME);
    themes.setTheme(DOJO_THEME.id);
  }, []);

  return (
    <div ref={setThemeTarget} className="dojo-root h-full w-full">
      {themeTarget && (
        <GameUIProvider
          enableCustomCursor={false}
          enableGlobalShortcuts={false}
          enableGamepad={false}
          themeTarget={themeTarget}
        >
          <AppWorkspace />
        </GameUIProvider>
      )}
    </div>
  );
}

export default App;
