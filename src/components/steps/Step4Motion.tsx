import React from 'react';
import type { MotionState } from '../../engine/schema/characterSchema';
import { useCharacterStore } from '../../store/useCharacterStore';

const STATES: Array<{ id: MotionState; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'run', label: 'Run' },
  { id: 'melee', label: 'Melee' },
  { id: 'cast', label: 'Cast' },
  { id: 'ranged', label: 'Ranged' },
  { id: 'twitch', label: 'Twitch' },
];

const HZ_OPTIONS = [
  { hz: 0, label: 'Smooth' },
  { hz: 24, label: '24 Hz' },
  { hz: 15, label: '15 Hz' },
  { hz: 12, label: '12 Hz (PS1)' },
];

export const Step4Motion: React.FC = () => {
  const motion = useCharacterStore((s) => s.project.motion);
  const updateMotion = useCharacterStore((s) => s.updateMotion);

  const isAttack = motion.activeState === 'melee' || motion.activeState === 'cast' || motion.activeState === 'ranged';

  return (
    <div className="space-y-5">
      <div>
        <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Animation State
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {STATES.map((st) => (
            <button
              key={st.id}
              onClick={() => updateMotion({ activeState: st.id })}
              className={`rounded-lg border py-2 text-xs font-semibold transition ${
                motion.activeState === st.id
                  ? 'border-amber-500 bg-amber-500 text-zinc-950'
                  : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Quantize Rate */}
      <div>
        <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Playback Quantization
        </span>
        <div className="grid grid-cols-4 gap-1.5">
          {HZ_OPTIONS.map((opt) => (
            <button
              key={opt.hz}
              onClick={() => updateMotion({ quantizeHz: opt.hz })}
              className={`rounded-lg border py-1.5 text-[11px] font-medium transition ${
                motion.quantizeHz === opt.hz
                  ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                  : 'border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:bg-zinc-800'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* State-Specific Focused Sliders */}
      <div className="space-y-3 border-t border-zinc-800/80 pt-3">
        <span className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
          {motion.activeState} Parameters
        </span>

        {motion.activeState === 'idle' &&
          (
            [
              ['breathing', 'Breathing', 0, 2, 0.05],
              ['sway', 'Body Sway', 0, 2, 0.05],
              ['stanceWidth', 'Stance Width', 0.6, 1.5, 0.02],
              ['armRelax', 'Arm Relax', 0, 1.5, 0.05],
            ] as const
          ).map(([key, label, min, max, step]) => (
            <div key={key} className="flex items-center gap-3">
              <span className="w-28 text-xs text-zinc-400">{label}</span>
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={motion.idle[key]}
                onChange={(e) =>
                  updateMotion({ idle: { ...motion.idle, [key]: parseFloat(e.target.value) } })
                }
                className="flex-1"
              />
              <span className="w-10 text-right font-mono text-[11px] text-zinc-400">
                {motion.idle[key].toFixed(2)}
              </span>
            </div>
          ))}

        {motion.activeState === 'walk' &&
          (
            [
              ['speed', 'Walk Speed', 0.4, 2, 0.05],
              ['stride', 'Stride Length', 0.4, 1.8, 0.05],
              ['bounce', 'Vertical Bob', 0, 2, 0.05],
              ['armSwing', 'Arm Swing', 0, 2, 0.05],
              ['lean', 'Torso Lean', -0.4, 0.5, 0.02],
            ] as const
          ).map(([key, label, min, max, step]) => (
            <div key={key} className="flex items-center gap-3">
              <span className="w-28 text-xs text-zinc-400">{label}</span>
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={motion.walk[key]}
                onChange={(e) =>
                  updateMotion({ walk: { ...motion.walk, [key]: parseFloat(e.target.value) } })
                }
                className="flex-1"
              />
              <span className="w-10 text-right font-mono text-[11px] text-zinc-400">
                {motion.walk[key].toFixed(2)}
              </span>
            </div>
          ))}

        {motion.activeState === 'run' && (
          <>
            {(
              [
                ['speed', 'Run Speed', 0.5, 2.2, 0.05],
                ['stride', 'Stride', 0.5, 1.8, 0.05],
                ['forwardLean', 'Forward Lean', 0, 0.6, 0.02],
                ['armPump', 'Arm Pump', 0, 2, 0.05],
              ] as const
            ).map(([key, label, min, max, step]) => (
              <div key={key} className="flex items-center gap-3">
                <span className="w-28 text-xs text-zinc-400">{label}</span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={motion.run[key]}
                  onChange={(e) =>
                    updateMotion({ run: { ...motion.run, [key]: parseFloat(e.target.value) } })
                  }
                  className="flex-1"
                />
                <span className="w-10 text-right font-mono text-[11px] text-zinc-400">
                  {motion.run[key].toFixed(2)}
                </span>
              </div>
            ))}
            <label className="flex items-center justify-between pt-1 text-xs text-zinc-300">
              <span>Arms-Back Sprint Style</span>
              <input
                type="checkbox"
                checked={motion.run.armsBack}
                onChange={(e) =>
                  updateMotion({ run: { ...motion.run, armsBack: e.target.checked } })
                }
                className="h-4 w-4 accent-amber-500"
              />
            </label>
          </>
        )}

        {isAttack &&
          (
            [
              ['speed', 'Attack Speed', 0.4, 2.2, 0.05],
              ['windup', 'Windup Ratio', 0.1, 0.6, 0.02],
              ['power', 'Swing Power', 0.4, 1.8, 0.05],
              ['torsoTwist', 'Torso Twist', 0, 1.8, 0.05],
            ] as const
          ).map(([key, label, min, max, step]) => (
            <div key={key} className="flex items-center gap-3">
              <span className="w-28 text-xs text-zinc-400">{label}</span>
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={motion.attack[key]}
                onChange={(e) =>
                  updateMotion({ attack: { ...motion.attack, [key]: parseFloat(e.target.value) } })
                }
                className="flex-1"
              />
              <span className="w-10 text-right font-mono text-[11px] text-zinc-400">
                {motion.attack[key].toFixed(2)}
              </span>
            </div>
          ))}
      </div>
    </div>
  );
};
