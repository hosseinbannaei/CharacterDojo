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

const WIZARD_STEPS: Array<{ step: WizardStep; title: string; subtitle: string; icon: React.ReactNode }> = [
  { step: 1, title: 'Body & Loadout', subtitle: 'Gear slots or 2D-to-3D', icon: <User className="h-4 w-4" /> },
  { step: 2, title: 'Face Mask', subtitle: '2D SVG symbolic mask', icon: <Smile className="h-4 w-4" /> },
  { step: 3, title: 'Shader & Style', subtitle: 'Noir / PS1 / Rim material', icon: <Palette className="h-4 w-4" /> },
  { step: 4, title: 'Procedural Motion', subtitle: 'Idle, Walk, Run & Attack', icon: <Activity className="h-4 w-4" /> },
  { step: 5, title: 'Behavior & Export', subtitle: 'Game JSON + GLB export', icon: <FileCode2 className="h-4 w-4" /> },
];

export function App() {
  const appMode = useCharacterStore((s) => s.appMode);
  const setAppMode = useCharacterStore((s) => s.setAppMode);
  const activeStep = useCharacterStore((s) => s.activeStep);
  const setStep = useCharacterStore((s) => s.setStep);
  const setManifest = useCharacterStore((s) => s.setManifest);
  const [rig, setRig] = useState<CanonicalRig | null>(null);

  useEffect(() => {
    fetch(`/assets/parts/manifest.json?t=${Date.now()}`)
      .then((r) => r.json())
      .then((data) => setManifest(data))
      .catch((err) => console.warn('Could not load parts manifest:', err));
  }, [setManifest]);

  const currentMeta = WIZARD_STEPS.find((w) => w.step === activeStep)!;

  return (
    <div className="flex h-screen w-screen flex-col bg-zinc-950 text-zinc-100">
      {/* Game-Like Top Navigation Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-zinc-800/90 bg-zinc-950 px-4">
        <div className="flex items-center gap-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500 text-zinc-950 shadow-sm shadow-amber-500/30">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-extrabold tracking-wider text-zinc-100">
              CHARACTER<span className="text-amber-500">DOJO</span>
            </h1>
          </div>
        </div>

        {/* Mode Switcher: Character Forge vs Asset Manager */}
        <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900/90 p-1">
          <button
            onClick={() => setAppMode('forge')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1 text-xs font-semibold transition ${
              appMode === 'forge'
                ? 'bg-amber-500 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Character Forge
          </button>
          <button
            onClick={() => setAppMode('assets')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1 text-xs font-semibold transition ${
              appMode === 'assets'
                ? 'bg-amber-500 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            Asset Manager
          </button>
        </div>

        <div className="hidden items-center gap-2 font-mono text-[11px] text-zinc-500 sm:flex">
          <span className="rounded bg-zinc-900 px-2 py-0.5 text-zinc-400">19-Bone Canonical Rig</span>
        </div>
      </header>

      {/* Main Content */}
      {appMode === 'assets' ? (
        <div className="min-h-0 flex-1">
          <AssetManagerView />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          {/* Left Focused Wizard Panel */}
          <aside className="flex h-full w-[395px] shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950">
            {/* Clean Stepper Rail */}
            <div className="grid grid-cols-5 gap-1 border-b border-zinc-800/80 bg-zinc-900/40 px-3 py-2">
              {WIZARD_STEPS.map((s) => {
                const active = s.step === activeStep;
                const done = s.step < activeStep;
                return (
                  <button
                    key={s.step}
                    onClick={() => setStep(s.step)}
                    title={`${s.step}. ${s.title}`}
                    className={`flex flex-col items-center gap-1 rounded-lg py-2 text-[10px] font-medium transition ${
                      active
                        ? 'bg-amber-500 text-zinc-950 shadow-sm'
                        : done
                          ? 'bg-zinc-800/80 text-zinc-200 hover:bg-zinc-800'
                          : 'text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300'
                    }`}
                  >
                    {s.icon}
                    <span className="max-w-full truncate px-1">{s.step}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Step Title */}
            <div className="flex items-center justify-between border-b border-zinc-800/60 px-5 py-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-100">{currentMeta.title}</h2>
                <p className="text-xs text-zinc-500">{currentMeta.subtitle}</p>
              </div>
              <span className="rounded-md bg-zinc-900 px-2 py-1 font-mono text-[11px] text-zinc-400">
                {activeStep}/5
              </span>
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
              <button
                disabled={activeStep === 1}
                onClick={() => setStep((activeStep - 1) as WizardStep)}
                className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-900 disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
                Back
              </button>

              {activeStep < 5 && (
                <button
                  onClick={() => setStep((activeStep + 1) as WizardStep)}
                  className="flex items-center gap-1 rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
                >
                  Next: {WIZARD_STEPS[activeStep].title}
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </aside>

          {/* Right 3D Viewport */}
          <main className="h-full flex-1">
            <Viewport3D onRigReady={setRig} />
          </main>
        </div>
      )}
    </div>
  );
}

export default App;
