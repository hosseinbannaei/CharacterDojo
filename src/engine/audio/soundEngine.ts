export type SoundWave = 'sine' | 'square' | 'sawtooth' | 'triangle' | 'noise';

export interface SoundRecipe {
  id: string;
  wave: SoundWave;
  freqStart: number;
  freqEnd: number;
  durationSec: number;
  gain: number;
  attackSec: number;
  filterFreqHz?: number;
  q?: number;
  modFreqHz?: number;
  modGain?: number;
}

export interface SoundVolumes {
  master?: number;
  sfx?: number;
  ambient?: number;
}

export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): void;
  linearRampToValueAtTime(value: number, endTime: number): void;
  exponentialRampToValueAtTime(value: number, endTime: number): void;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): AudioNodeLike;
  disconnect(): void;
}

export interface GainNodeLike extends AudioNodeLike {
  gain: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: Exclude<SoundWave, 'noise'>;
  frequency: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: 'lowpass' | 'bandpass' | 'highpass';
  frequency: AudioParamLike;
  Q: AudioParamLike;
}

export interface AudioBufferLike {
  getChannelData(channel: number): Float32Array;
}

export interface AudioBufferSourceNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  loop: boolean;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioContextLike {
  currentTime: number;
  sampleRate: number;
  state: 'suspended' | 'running' | 'closed' | string;
  destination: AudioNodeLike;
  resume(): Promise<void> | void;
  close(): Promise<void> | void;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createBuffer(numberOfChannels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): AudioBufferSourceNodeLike;
}

export type AudioContextFactory = () => AudioContextLike | null | undefined;

export interface SoundEngine {
  unlock(): void;
  play(id: string, pitchScale?: number): void;
  setVolumes(volumes: SoundVolumes): void;
  startAmbient(id: string): void;
  stopAmbient(): void;
  getMuted(): boolean;
  setMuted(muted: boolean): void;
  dispose(): void;
}

export const DEFAULT_SOUND_RECIPES: Readonly<Record<string, SoundRecipe>> = {
  footstep: {
    id: 'footstep',
    wave: 'noise',
    freqStart: 180,
    freqEnd: 80,
    durationSec: 0.08,
    gain: 0.2,
    attackSec: 0.005,
    filterFreqHz: 420,
    q: 1.2,
  },
  swing: {
    id: 'swing',
    wave: 'noise',
    freqStart: 900,
    freqEnd: 240,
    durationSec: 0.18,
    gain: 0.25,
    attackSec: 0.02,
    filterFreqHz: 750,
    q: 2.0,
  },
  telegraph: {
    id: 'telegraph',
    wave: 'triangle',
    freqStart: 320,
    freqEnd: 680,
    durationSec: 0.24,
    gain: 0.22,
    attackSec: 0.03,
    filterFreqHz: 1400,
    q: 1.5,
  },
  hit: {
    id: 'hit',
    wave: 'sawtooth',
    freqStart: 190,
    freqEnd: 52,
    durationSec: 0.14,
    gain: 0.42,
    attackSec: 0.004,
    filterFreqHz: 850,
    q: 1.0,
  },
  gunshot: {
    id: 'gunshot',
    wave: 'noise',
    freqStart: 2200,
    freqEnd: 260,
    durationSec: 0.11,
    gain: 0.44,
    attackSec: 0.002,
    filterFreqHz: 1850,
    q: 0.9,
  },
  parry: {
    id: 'parry',
    wave: 'square',
    freqStart: 1200,
    freqEnd: 620,
    durationSec: 0.22,
    gain: 0.3,
    attackSec: 0.002,
    filterFreqHz: 2800,
    q: 3.5,
    modFreqHz: 44,
    modGain: 120,
  },
  dodge: {
    id: 'dodge',
    wave: 'noise',
    freqStart: 600,
    freqEnd: 220,
    durationSec: 0.16,
    gain: 0.22,
    attackSec: 0.015,
    filterFreqHz: 600,
    q: 1.4,
  },
  pickup: {
    id: 'pickup',
    wave: 'sine',
    freqStart: 520,
    freqEnd: 1040,
    durationSec: 0.18,
    gain: 0.26,
    attackSec: 0.008,
  },
  door_unlock: {
    id: 'door_unlock',
    wave: 'triangle',
    freqStart: 220,
    freqEnd: 440,
    durationSec: 0.35,
    gain: 0.3,
    attackSec: 0.01,
    filterFreqHz: 1600,
    q: 2.0,
    modFreqHz: 18,
    modGain: 45,
  },
  checkpoint: {
    id: 'checkpoint',
    wave: 'sine',
    freqStart: 440,
    freqEnd: 880,
    durationSec: 0.32,
    gain: 0.28,
    attackSec: 0.012,
  },
  lap: {
    id: 'lap',
    wave: 'triangle',
    freqStart: 587,
    freqEnd: 1174,
    durationSec: 0.4,
    gain: 0.32,
    attackSec: 0.01,
  },
  countdown: {
    id: 'countdown',
    wave: 'square',
    freqStart: 660,
    freqEnd: 660,
    durationSec: 0.12,
    gain: 0.24,
    attackSec: 0.005,
    filterFreqHz: 1500,
    q: 1.0,
  },
  ambient_hub: {
    id: 'ambient_hub',
    wave: 'sine',
    freqStart: 110,
    freqEnd: 112,
    durationSec: 2.5,
    gain: 0.14,
    attackSec: 0.4,
    filterFreqHz: 320,
    q: 0.8,
    modFreqHz: 0.35,
    modGain: 6,
  },
  ambient_horror: {
    id: 'ambient_horror',
    wave: 'sawtooth',
    freqStart: 58,
    freqEnd: 54,
    durationSec: 3.0,
    gain: 0.16,
    attackSec: 0.5,
    filterFreqHz: 210,
    q: 3.2,
    modFreqHz: 0.5,
    modGain: 12,
  },
  ui_click: {
    id: 'ui_click',
    wave: 'sine',
    freqStart: 880,
    freqEnd: 420,
    durationSec: 0.05,
    gain: 0.18,
    attackSec: 0.002,
  },
};

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const safeFreq = (value: number): number => Math.max(1, value);

function defaultContextFactory(): AudioContextLike | null {
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

export function createSoundEngine(
  recipes: Readonly<Record<string, SoundRecipe>> = DEFAULT_SOUND_RECIPES,
  contextFactory: AudioContextFactory = defaultContextFactory,
): SoundEngine {
  let ctx: AudioContextLike | null = null;
  let masterGain: GainNodeLike | null = null;
  let sfxGain: GainNodeLike | null = null;
  let ambientGain: GainNodeLike | null = null;
  let muted = true;
  let disposed = false;

  let masterVol = 1;
  let sfxVol = 1;
  let ambientVol = 1;

  let activeAmbientStop: (() => void) | null = null;

  const ensureContext = (): AudioContextLike | null => {
    if (disposed) return null;
    if (ctx) return ctx;
    const created = contextFactory();
    if (!created) return null;
    ctx = created;
    masterGain = ctx.createGain();
    sfxGain = ctx.createGain();
    ambientGain = ctx.createGain();
    sfxGain.connect(masterGain);
    ambientGain.connect(masterGain);
    masterGain.connect(ctx.destination);
    applyGains();
    return ctx;
  };

  const applyGains = (): void => {
    if (masterGain) masterGain.gain.value = muted ? 0 : masterVol;
    if (sfxGain) sfxGain.gain.value = sfxVol;
    if (ambientGain) ambientGain.gain.value = ambientVol;
  };

  const createNoiseBuffer = (context: AudioContextLike, durationSec: number): AudioBufferLike => {
    const sampleRate = context.sampleRate || 44100;
    const frameCount = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = context.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  };

  const connectFilterIfNeeded = (
    context: AudioContextLike,
    recipe: SoundRecipe,
    source: AudioNodeLike,
    destination: AudioNodeLike,
  ): void => {
    if (typeof recipe.filterFreqHz === 'number') {
      const filter = context.createBiquadFilter();
      filter.type = recipe.wave === 'noise' ? 'bandpass' : 'lowpass';
      filter.frequency.setValueAtTime(safeFreq(recipe.filterFreqHz), context.currentTime);
      filter.Q.setValueAtTime(recipe.q ?? 1, context.currentTime);
      source.connect(filter);
      filter.connect(destination);
    } else {
      source.connect(destination);
    }
  };

  const stopAmbient = (): void => {
    if (activeAmbientStop) {
      activeAmbientStop();
      activeAmbientStop = null;
    }
  };

  const unlock = (): void => {
    const context = ensureContext();
    if (!context) return;
    if (context.state === 'suspended') {
      void context.resume();
    }
  };

  const play = (id: string, pitchScale = 1): void => {
    if (disposed || muted) return;
    const recipe = recipes[id];
    if (!recipe) return;
    const context = ensureContext();
    if (!context || !sfxGain) return;

    const now = context.currentTime;
    const duration = Math.max(0.01, recipe.durationSec);
    const attack = Math.min(duration, Math.max(0.001, recipe.attackSec));
    const scale = pitchScale > 0 && Number.isFinite(pitchScale) ? pitchScale : 1;

    const env = context.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(Math.max(0.0001, recipe.gain), now + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    env.connect(sfxGain);

    if (recipe.wave === 'noise') {
      const src = context.createBufferSource();
      src.buffer = createNoiseBuffer(context, duration);
      connectFilterIfNeeded(context, recipe, src, env);
      src.start(now);
      src.stop(now + duration);
      return;
    }

    const osc = context.createOscillator();
    osc.type = recipe.wave;
    osc.frequency.setValueAtTime(safeFreq(recipe.freqStart * scale), now);
    osc.frequency.exponentialRampToValueAtTime(safeFreq(recipe.freqEnd * scale), now + duration);

    if (typeof recipe.modFreqHz === 'number' && typeof recipe.modGain === 'number') {
      const mod = context.createOscillator();
      const modGain = context.createGain();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(safeFreq(recipe.modFreqHz), now);
      modGain.gain.setValueAtTime(recipe.modGain, now);
      mod.connect(modGain);
      modGain.connect(osc.frequency as unknown as AudioNodeLike);
      mod.start(now);
      mod.stop(now + duration);
    }

    connectFilterIfNeeded(context, recipe, osc, env);
    osc.start(now);
    osc.stop(now + duration);
  };

  const startAmbient = (id: string): void => {
    if (disposed) return;
    stopAmbient();
    const recipe = recipes[id];
    if (!recipe) return;
    const context = ensureContext();
    if (!context || !ambientGain) return;

    const now = context.currentTime;
    const env = context.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(
      Math.max(0.0001, recipe.gain),
      now + Math.max(0.01, recipe.attackSec),
    );
    env.connect(ambientGain);

    if (recipe.wave === 'noise') {
      const src = context.createBufferSource();
      src.buffer = createNoiseBuffer(context, Math.max(0.5, recipe.durationSec));
      src.loop = true;
      connectFilterIfNeeded(context, recipe, src, env);
      src.start(now);
      activeAmbientStop = () => {
        try {
          src.stop();
        } catch {
          // already stopped
        }
        src.disconnect();
        env.disconnect();
      };
      return;
    }

    const osc = context.createOscillator();
    osc.type = recipe.wave;
    osc.frequency.setValueAtTime(safeFreq(recipe.freqStart), now);

    let mod: OscillatorNodeLike | null = null;
    if (typeof recipe.modFreqHz === 'number' && typeof recipe.modGain === 'number') {
      mod = context.createOscillator();
      const modGain = context.createGain();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(safeFreq(recipe.modFreqHz), now);
      modGain.gain.setValueAtTime(recipe.modGain, now);
      mod.connect(modGain);
      modGain.connect(osc.frequency as unknown as AudioNodeLike);
      mod.start(now);
    }

    connectFilterIfNeeded(context, recipe, osc, env);
    osc.start(now);

    activeAmbientStop = () => {
      try {
        osc.stop();
      } catch {
        // already stopped
      }
      if (mod) {
        try {
          mod.stop();
        } catch {
          // already stopped
        }
        mod.disconnect();
      }
      osc.disconnect();
      env.disconnect();
    };
  };

  const setVolumes = (volumes: SoundVolumes): void => {
    if (typeof volumes.master === 'number' && Number.isFinite(volumes.master)) {
      masterVol = clamp01(volumes.master);
    }
    if (typeof volumes.sfx === 'number' && Number.isFinite(volumes.sfx)) {
      sfxVol = clamp01(volumes.sfx);
    }
    if (typeof volumes.ambient === 'number' && Number.isFinite(volumes.ambient)) {
      ambientVol = clamp01(volumes.ambient);
    }
    applyGains();
  };

  const getMuted = (): boolean => muted;

  const setMuted = (value: boolean): void => {
    muted = Boolean(value);
    applyGains();
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    stopAmbient();
    masterGain?.disconnect();
    sfxGain?.disconnect();
    ambientGain?.disconnect();
    if (ctx) {
      void ctx.close();
      ctx = null;
    }
    masterGain = null;
    sfxGain = null;
    ambientGain = null;
  };

  return {
    unlock,
    play,
    setVolumes,
    startAmbient,
    stopAmbient,
    getMuted,
    setMuted,
    dispose,
  };
}
