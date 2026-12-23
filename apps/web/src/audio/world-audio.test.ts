import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SoundScene } from '@phuot/shared';
import { SoundSettingsStore } from './sound-settings';
import { WorldAudio } from './world-audio';

class Param {
  value = 0;
  setTargetAtTime = vi.fn<(value: number, time: number, constant: number) => void>((value) => {
    this.value = value;
  });
  setValueAtTime = vi.fn<(value: number, time: number) => void>((value) => {
    this.value = value;
  });
}
class Node {
  connect = vi.fn();
  disconnect = vi.fn();
}
class Gain extends Node {
  gain = new Param();
}
class Filter extends Node {
  type = '';
  frequency = new Param();
  Q = new Param();
}
class Source extends Node {
  type = '';
  frequency = new Param();
  buffer: unknown;
  loop = false;
  start = vi.fn();
  stop = vi.fn();
}
class Context {
  state = 'suspended';
  currentTime = 0;
  sampleRate = 16;
  destination = new Node();
  gains: Gain[] = [];
  filters: Filter[] = [];
  sources: Source[] = [];
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
  close = vi.fn(async () => {
    this.state = 'closed';
  });
  createGain() {
    const node = new Gain();
    this.gains.push(node);
    return node;
  }
  createBiquadFilter() {
    const node = new Filter();
    this.filters.push(node);
    return node;
  }
  createOscillator = () => this.source();
  createBufferSource = () => this.source();
  createBuffer = vi.fn(() => ({ getChannelData: () => new Float32Array(32) }));
  private source() {
    const node = new Source();
    this.sources.push(node);
    return node;
  }
}
class Visibility extends EventTarget {
  hidden = false;
  setHidden(hidden: boolean) {
    this.hidden = hidden;
    this.dispatchEvent(new Event('visibilitychange'));
  }
}

const scene: SoundScene = {
  engineOn: true,
  speedMps: 10,
  maxSpeedMps: 20,
  throttle: 0.3,
  brake: 0.5,
  surface: 'shoulder',
  grade: -0.1,
  raining: true,
  clockMin: 600,
  riverDistM: null,
  zones: { forest: 0, village: 0, pass: 0 },
};

let players: WorldAudio[];
beforeEach(() => {
  players = [];
  vi.spyOn(performance, 'now').mockReturnValue(0);
});
afterEach(() => {
  players.forEach((player) => player.dispose());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup(create?: () => AudioContext) {
  const context = new Context();
  const createContext = vi.fn(create ?? (() => context as unknown as AudioContext));
  const gestures = new EventTarget();
  const visibility = new Visibility();
  const settings = new SoundSettingsStore(() => ({ getItem: () => null, setItem: vi.fn() }));
  const readScene = vi.fn<() => SoundScene | null>(() => scene);
  const player = new WorldAudio(readScene, { createContext, gestures, visibility, settings });
  players.push(player);
  const gesture = (type = 'pointerdown') => gestures.dispatchEvent(new Event(type));
  return { player, context, createContext, gestures, visibility, settings, readScene, gesture };
}
async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}

it('creates nothing before capture gestures and builds one graph with one shared noise buffer', async () => {
  const { player, context, createContext, gesture, gestures, readScene } = setup();
  const remove = vi.spyOn(gestures, 'removeEventListener');
  player.update();
  expect(createContext).not.toHaveBeenCalled();
  expect(readScene).not.toHaveBeenCalled();
  gesture('keydown');
  gesture();
  await flush();
  expect(createContext).toHaveBeenCalledOnce();
  expect(context.resume).toHaveBeenCalledOnce();
  expect(remove).toHaveBeenCalledWith('pointerdown', expect.any(Function), true);
  expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function), true);
  gesture();
  expect(context.resume).toHaveBeenCalledOnce();
  expect(context.createBuffer).toHaveBeenCalledOnce();
  expect(context.sources).toHaveLength(5);
  expect(context.gains).toHaveLength(7); // Master, world, five channels; no unused effects bus.
  const [master, world, ...channels] = context.gains;
  expect(master?.connect).toHaveBeenCalledWith(context.destination);
  expect(world?.connect).toHaveBeenCalledWith(master);
  context.sources.forEach((source, index) => {
    expect(source.start).toHaveBeenCalledOnce();
    expect(source.connect).toHaveBeenCalledWith(context.filters[index]);
    expect(context.filters[index]?.connect).toHaveBeenCalledWith(channels[index]);
    expect(channels[index]?.connect).toHaveBeenCalledWith(world);
    expect(channels[index]?.gain.value).toBeGreaterThan(0);
  });
  const noises = context.sources.slice(1);
  expect(noises.every((source) => source.loop && source.buffer === noises[0]?.buffer)).toBe(true);
  expect(
    new Set(context.filters.map((filter) => `${filter.type}:${filter.frequency.value}`)).size,
  ).toBe(5);
});

it('registers capture listeners, including pointerdown before the button click', () => {
  const gestures = new EventTarget();
  const add = vi.spyOn(gestures, 'addEventListener');
  const player = new WorldAudio(() => scene, { gestures, visibility: new Visibility() });
  players.push(player);
  expect(add).toHaveBeenCalledWith('pointerdown', expect.any(Function), true);
  expect(add).toHaveBeenCalledWith('keydown', expect.any(Function), true);
});

it('retries a failed constructor on the next gesture', async () => {
  const { context, createContext, gesture } = setup();
  createContext.mockImplementationOnce(() => {
    throw new Error('No audio device');
  });
  gesture();
  await flush();
  expect(context.sources).toHaveLength(0);
  gesture();
  await flush();
  expect(createContext).toHaveBeenCalledTimes(2);
  expect(context.resume).toHaveBeenCalledOnce();
});

it('handles missing AudioContext and retries if the API becomes available', async () => {
  vi.stubGlobal('AudioContext', undefined);
  const context = new Context();
  const { createContext, gesture } = setup(() => new AudioContext());
  gesture();
  await flush();
  expect(createContext).toHaveBeenCalledOnce();
  vi.stubGlobal('AudioContext', function () {
    return context;
  });
  gesture();
  await flush();
  expect(context.resume).toHaveBeenCalledOnce();
});

it('catches resume rejection and retries the same context without duplicating nodes', async () => {
  const { context, gesture, createContext } = setup();
  context.resume.mockRejectedValueOnce(new Error('Autoplay denied'));
  gesture();
  await flush();
  expect(context.gains.slice(2).every((gain) => gain.gain.value === 0)).toBe(true);
  gesture('keydown');
  await flush();
  expect(context.resume).toHaveBeenCalledTimes(2);
  expect(createContext).toHaveBeenCalledOnce();
  expect(context.sources).toHaveLength(5);
});

it('suspends on hidden, resumes on visible, and never unlocks from visibility alone', async () => {
  const { context, createContext, visibility, gesture } = setup();
  visibility.setHidden(true);
  gesture();
  visibility.setHidden(false);
  await flush();
  expect(createContext).not.toHaveBeenCalled();
  gesture();
  await flush();
  visibility.setHidden(true);
  expect(context.gains[0]?.gain.value).toBe(0);
  expect(context.suspend).toHaveBeenCalledOnce();
  visibility.setHidden(false);
  await flush();
  expect(context.resume).toHaveBeenCalledTimes(2);
  expect(context.gains[0]?.gain.value).toBe(1);
});

it('rearms gestures when visible-tab resume is rejected', async () => {
  const { context, visibility, gesture } = setup();
  gesture();
  await flush();
  visibility.setHidden(true);
  context.resume.mockRejectedValueOnce(new Error('Device locked'));
  visibility.setHidden(false);
  await flush();
  expect(context.gains[0]?.gain.value).toBe(0);
  gesture();
  await flush();
  expect(context.gains[0]?.gain.value).toBe(1);
});

it('mutes all channels smoothly while paused and restores them when active', async () => {
  const { context, gesture, player, readScene } = setup();
  gesture();
  await flush();
  readScene.mockReturnValue(null);
  player.update(100);
  for (const gain of context.gains.slice(2)) {
    expect(gain.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 0, 0.08);
  }
  readScene.mockReturnValue(scene);
  player.update(200);
  expect(context.gains.slice(2).every((gain) => gain.gain.value > 0)).toBe(true);
});

it('changes world bus immediately outside the scene budget and retains effects without a bus', async () => {
  const { context, gesture, settings, readScene } = setup();
  gesture();
  await flush();
  settings.setVolume('world', 0.23);
  expect(context.gains[1]?.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.23, 0, 0.05);
  settings.setVolume('effects', 0.41);
  expect(settings.getSnapshot().effects).toBe(0.41);
  expect(context.gains).toHaveLength(7);
  expect(readScene).toHaveBeenCalledOnce();
});

it('reads scenes and updates parameters at most ten times per second, without new nodes or random calls', async () => {
  const { context, gesture, readScene, player } = setup();
  gesture();
  await flush();
  const random = vi.spyOn(Math, 'random');
  for (let ms = 1; ms < 1000; ms++) player.update(ms);
  expect(readScene).toHaveBeenCalledTimes(10);
  expect(context.gains[2]?.gain.setTargetAtTime).toHaveBeenCalledTimes(10);
  expect(context.sources[0]?.frequency.setTargetAtTime).toHaveBeenCalledTimes(10);
  expect(context.sources).toHaveLength(5);
  expect(context.createBuffer).toHaveBeenCalledOnce();
  expect(random).not.toHaveBeenCalled();
});

it('raises engine pitch with RPM while retaining a low-pass filter and smoothing', async () => {
  const { context, gesture, player, readScene } = setup();
  readScene.mockReturnValue({ ...scene, speedMps: 0, throttle: 0 });
  gesture();
  await flush();
  const idleHz = context.sources[0]!.frequency.value;
  readScene.mockReturnValue({ ...scene, speedMps: 20, throttle: 1 });
  player.update(100);
  expect(context.sources[0]!.frequency.value).toBeGreaterThan(idleHz);
  expect(context.filters[0]?.type).toBe('lowpass');
  expect(context.filters[0]!.frequency.value).toBeLessThan(500);
  expect(context.sources[0]?.frequency.setTargetAtTime).toHaveBeenLastCalledWith(
    expect.any(Number),
    0,
    0.12,
  );
});

it('silences invalid scenes instead of propagating worldMix range errors', async () => {
  const { context, gesture, player, readScene } = setup();
  gesture();
  await flush();
  readScene.mockReturnValue({ ...scene, maxSpeedMps: 0 });
  expect(() => player.update(100)).not.toThrow();
  expect(context.gains.slice(2).every((gain) => gain.gain.value === 0)).toBe(true);
});

it('disposes twice safely, stops sources, closes once and removes all subscriptions', async () => {
  const { context, gesture, player, visibility, settings, gestures, createContext } = setup();
  const remove = vi.spyOn(visibility, 'removeEventListener');
  const removeGesture = vi.spyOn(gestures, 'removeEventListener');
  gesture();
  await flush();
  player.dispose();
  player.dispose();
  expect(context.close).toHaveBeenCalledOnce();
  context.sources.forEach((source) => {
    expect(source.stop).toHaveBeenCalledOnce();
    expect(source.disconnect).toHaveBeenCalledOnce();
  });
  expect(remove).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  expect(removeGesture).toHaveBeenCalledWith('keydown', expect.any(Function), true);
  const busCalls = context.gains[1]!.gain.setTargetAtTime.mock.calls.length;
  settings.setVolume('world', 0.3);
  visibility.setHidden(true);
  visibility.setHidden(false);
  gesture();
  player.update(100);
  await flush();
  expect(context.gains[1]!.gain.setTargetAtTime).toHaveBeenCalledTimes(busCalls);
  expect(context.suspend).not.toHaveBeenCalled();
  expect(createContext).toHaveBeenCalledOnce();
});

it('does not revive a disposed context when its pending resume completes', async () => {
  const { context, gesture, player } = setup();
  let finish = () => {};
  context.resume.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  gesture();
  player.dispose();
  finish();
  await flush();
  expect(context.close).toHaveBeenCalledOnce();
  expect(context.gains[0]?.gain.setTargetAtTime).not.toHaveBeenCalled();
});

it('releases a partially built graph and retries without leaking the old context', async () => {
  const { context, gesture, createContext } = setup();
  vi.spyOn(context, 'createBiquadFilter').mockImplementationOnce(() => {
    throw new Error('Device failure');
  });
  gesture();
  await flush();
  expect(context.close).toHaveBeenCalledOnce();
  const replacement = new Context();
  createContext.mockReturnValue(replacement as unknown as AudioContext);
  gesture();
  await flush();
  expect(replacement.resume).toHaveBeenCalledOnce();
});
