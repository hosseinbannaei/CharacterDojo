import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SOUND_RECIPES,
  createSoundEngine,
  type AudioBufferSourceNodeLike,
  type AudioContextLike,
  type AudioParamLike,
  type BiquadFilterNodeLike,
  type GainNodeLike,
  type OscillatorNodeLike,
} from '../soundEngine';

function createMockParam(initial = 0): AudioParamLike & {
  setCalls: Array<[number, number]>;
  expCalls: Array<[number, number]>;
  linCalls: Array<[number, number]>;
} {
  const param = {
    value: initial,
    setCalls: [] as Array<[number, number]>,
    expCalls: [] as Array<[number, number]>,
    linCalls: [] as Array<[number, number]>,
    setValueAtTime(value: number, startTime: number) {
      param.value = value;
      param.setCalls.push([value, startTime]);
    },
    linearRampToValueAtTime(value: number, endTime: number) {
      param.value = value;
      param.linCalls.push([value, endTime]);
    },
    exponentialRampToValueAtTime(value: number, endTime: number) {
      param.value = value;
      param.expCalls.push([value, endTime]);
    },
  };
  return param;
}

function createMockContext() {
  const gains: GainNodeLike[] = [];
  const oscillators: OscillatorNodeLike[] = [];
  const bufferSources: AudioBufferSourceNodeLike[] = [];
  const filters: BiquadFilterNodeLike[] = [];

  const resume = vi.fn();
  const close = vi.fn();

  const ctx: AudioContextLike = {
    currentTime: 0,
    sampleRate: 44100,
    state: 'suspended',
    destination: {
      connect: vi.fn(),
      disconnect: vi.fn(),
    },
    resume,
    close,
    createGain: () => {
      const node: GainNodeLike = {
        gain: createMockParam(1),
        connect: vi.fn(function (this: GainNodeLike) {
          return this;
        }),
        disconnect: vi.fn(),
      };
      gains.push(node);
      return node;
    },
    createOscillator: () => {
      const node: OscillatorNodeLike = {
        type: 'sine',
        frequency: createMockParam(440),
        connect: vi.fn(function (this: OscillatorNodeLike) {
          return this;
        }),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillators.push(node);
      return node;
    },
    createBiquadFilter: () => {
      const node: BiquadFilterNodeLike = {
        type: 'lowpass',
        frequency: createMockParam(1000),
        Q: createMockParam(1),
        connect: vi.fn(function (this: BiquadFilterNodeLike) {
          return this;
        }),
        disconnect: vi.fn(),
      };
      filters.push(node);
      return node;
    },
    createBuffer: (_channels: number, length: number) => {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    },
    createBufferSource: () => {
      const node: AudioBufferSourceNodeLike = {
        buffer: null,
        loop: false,
        connect: vi.fn(function (this: AudioBufferSourceNodeLike) {
          return this;
        }),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      bufferSources.push(node);
      return node;
    },
  };

  return { ctx, gains, oscillators, bufferSources, filters, resume, close };
}

const EXPECTED_IDS = [
  'footstep',
  'swing',
  'telegraph',
  'hit',
  'parry',
  'dodge',
  'pickup',
  'door_unlock',
  'checkpoint',
  'lap',
  'countdown',
  'ambient_hub',
  'ambient_horror',
  'ui_click',
];

describe('soundEngine', () => {
  it('defines all required default sound recipes', () => {
    for (const id of EXPECTED_IDS) {
      expect(DEFAULT_SOUND_RECIPES[id]).toBeDefined();
      expect(DEFAULT_SOUND_RECIPES[id].id).toBe(id);
    }
  });

  it('gracefully no-ops when AudioContext is absent', () => {
    const engine = createSoundEngine(DEFAULT_SOUND_RECIPES, () => null);
    expect(engine.getMuted()).toBe(true);
    expect(() => engine.unlock()).not.toThrow();
    expect(() => engine.setMuted(false)).not.toThrow();
    expect(() => engine.play('hit')).not.toThrow();
    expect(() => engine.startAmbient('ambient_hub')).not.toThrow();
    expect(() => engine.stopAmbient()).not.toThrow();
    expect(() => engine.setVolumes({ master: 0.5, sfx: 0.5, ambient: 0.5 })).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
  });

  it('starts muted and does not play until unmuted', () => {
    const mock = createMockContext();
    const engine = createSoundEngine(DEFAULT_SOUND_RECIPES, () => mock.ctx);

    expect(engine.getMuted()).toBe(true);
    engine.play('ui_click');
    expect(mock.oscillators).toHaveLength(0);
    expect(mock.bufferSources).toHaveLength(0);

    engine.setMuted(false);
    expect(engine.getMuted()).toBe(false);
    engine.play('ui_click');
    expect(mock.oscillators).toHaveLength(1);
  });

  it('unlocks a suspended AudioContext', () => {
    const mock = createMockContext();
    const engine = createSoundEngine(DEFAULT_SOUND_RECIPES, () => mock.ctx);

    engine.unlock();
    expect(mock.resume).toHaveBeenCalledTimes(1);
  });

  it('plays every default recipe without errors', () => {
    const mock = createMockContext();
    const engine = createSoundEngine(DEFAULT_SOUND_RECIPES, () => mock.ctx);
    engine.setMuted(false);

    for (const id of EXPECTED_IDS) {
      expect(() => engine.play(id)).not.toThrow();
    }

    expect(mock.oscillators.length + mock.bufferSources.length).toBeGreaterThanOrEqual(
      EXPECTED_IDS.length,
    );
  });

  it('applies pitch scaling to oscillator frequencies', () => {
    const mock = createMockContext();
    const engine = createSoundEngine(DEFAULT_SOUND_RECIPES, () => mock.ctx);
    engine.setMuted(false);

    engine.play('pickup', 2);
    const osc = mock.oscillators[0];
    expect(osc.frequency.value).toBe(DEFAULT_SOUND_RECIPES.pickup.freqEnd * 2);
    const freqParam = osc.frequency as ReturnType<typeof createMockParam>;
    expect(freqParam.setCalls[0][0]).toBe(DEFAULT_SOUND_RECIPES.pickup.freqStart * 2);
  });

  it('clamps volumes between 0 and 1', () => {
    const mock = createMockContext();
    const engine = createSoundEngine(DEFAULT_SOUND_RECIPES, () => mock.ctx);
    engine.unlock();
    engine.setMuted(false);

    engine.setVolumes({ master: 2.5, sfx: -0.4, ambient: 0.7 });
    // gains[0] = master, gains[1] = sfx, gains[2] = ambient
    expect(mock.gains[0].gain.value).toBe(1);
    expect(mock.gains[1].gain.value).toBe(0);
    expect(mock.gains[2].gain.value).toBe(0.7);
  });

  it('starts, replaces, and stops ambient sounds cleanly', () => {
    const mock = createMockContext();
    const engine = createSoundEngine(DEFAULT_SOUND_RECIPES, () => mock.ctx);
    engine.setMuted(false);

    engine.startAmbient('ambient_hub');
    const firstOsc = mock.oscillators[0];
    expect(firstOsc.start).toHaveBeenCalledTimes(1);

    engine.startAmbient('ambient_horror');
    expect(firstOsc.stop).toHaveBeenCalledTimes(1);

    engine.stopAmbient();
    const lastOsc = mock.oscillators[mock.oscillators.length - 1];
    expect(lastOsc.stop).toHaveBeenCalledTimes(1);
  });

  it('disposes the context and ignores subsequent calls', () => {
    const mock = createMockContext();
    const engine = createSoundEngine(DEFAULT_SOUND_RECIPES, () => mock.ctx);
    engine.setMuted(false);
    engine.startAmbient('ambient_hub');

    engine.dispose();
    expect(mock.close).toHaveBeenCalledTimes(1);

    const oscCountAfterDispose = mock.oscillators.length;
    engine.play('hit');
    expect(mock.oscillators.length).toBe(oscCountAfterDispose);
  });
});
