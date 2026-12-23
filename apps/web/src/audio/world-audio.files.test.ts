import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SOUND_EFFECTS, worldMix, type SoundScene } from '@phuot/shared';
import { WorldAudio } from './world-audio';
import { SoundSettingsStore } from './sound-settings';
import { soundFiles, type SoundFile } from './sound-files';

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
  buffer: { name?: string } | undefined;
  loop = false;
  type = '';
  frequency = new Param();
  onended: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
}
class Context {
  state = 'suspended';
  sampleRate = 16;
  currentTime = 0;
  destination = new Node();
  sources: Source[] = [];
  gains: Gain[] = [];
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
    const gain = new Gain();
    this.gains.push(gain);
    return gain;
  }
  createBiquadFilter() {
    return new Filter();
  }
  createBuffer() {
    return { getChannelData: () => new Float32Array(32) };
  }
  createBufferSource() {
    const source = new Source();
    this.sources.push(source);
    return source;
  }
  createOscillator = () => this.createBufferSource();
  decodeAudioData = vi.fn(async (bytes: ArrayBuffer) => ({
    name: new TextDecoder().decode(bytes),
  }));
}
class Visibility extends EventTarget {
  hidden = false;
  hide() {
    this.hidden = true;
    this.dispatchEvent(new Event('visibilitychange'));
  }
}
const scene: SoundScene = {
  engineOn: true,
  speedMps: 0,
  maxSpeedMps: 20,
  throttle: 0,
  brake: 0,
  grade: 0,
  surface: 'road',
  raining: false,
  clockMin: 330,
  zones: { forest: 1, village: 1, pass: 0 },
  riverDistM: 0,
};
const players: WorldAudio[] = [];
beforeEach(() => {
  vi.spyOn(performance, 'now').mockReturnValue(0);
});
afterEach(() => {
  players.splice(0).forEach((player) => player.dispose());
  vi.restoreAllMocks();
});
const bytes = (name: string) => new TextEncoder().encode(name).buffer;
function setup(options: { failFetch?: SoundFile; failDecode?: SoundFile; random?: number } = {}) {
  const context = new Context();
  const visibility = new Visibility();
  const gestures = new EventTarget();
  const settings = new SoundSettingsStore(() => ({ getItem: () => null, setItem: () => {} }));
  const read = vi.fn<() => SoundScene | null>(() => scene);
  const fetchFile = vi.fn<typeof fetch>(async (url, init) => {
    expect(context.state).toBe('running');
    expect(init?.signal?.aborted).toBe(false);
    const name = (Object.keys(soundFiles) as SoundFile[]).find((name) => soundFiles[name] === url);
    if (!name) throw new Error(`Unknown sound URL: ${String(url)}`);
    if (name === options.failFetch) throw new Error('Unavailable file');
    return new Response(bytes(name));
  });
  if (options.failDecode)
    context.decodeAudioData.mockImplementation(async (data) => {
      const name = new TextDecoder().decode(data);
      if (name === options.failDecode) throw new Error('Bad MP3');
      return { name };
    });
  const player = new WorldAudio(read, {
    createContext: () => context as unknown as AudioContext,
    visibility,
    gestures,
    settings,
    fetch: fetchFile,
    random: () => options.random ?? 0,
  });
  players.push(player);
  const unlock = () => gestures.dispatchEvent(new Event('pointerdown'));
  const loaded = async (count = 11) => {
    await vi.waitFor(() => expect(context.decodeAudioData).toHaveBeenCalledTimes(count));
    await Promise.resolve();
  };
  const named = (name: string) => context.sources.filter((source) => source.buffer?.name === name);
  const gainOf = (source: Source | undefined) => {
    if (!source) throw new Error('Missing sound source');
    const gain: unknown = source.connect.mock.calls[0]?.[0];
    if (!(gain instanceof Gain)) throw new Error('Missing source gain');
    return gain;
  };
  return { player, context, visibility, settings, fetchFile, read, unlock, loaded, named, gainOf };
}

it('fetches and decodes all eleven URLs only after unlock; starts exactly three buffer loops', async () => {
  const h = setup();
  h.player.update(0);
  expect(h.fetchFile).not.toHaveBeenCalled();
  expect(h.context.decodeAudioData).not.toHaveBeenCalled();
  h.unlock();
  await h.loaded();
  expect(h.fetchFile).toHaveBeenCalledTimes(11);
  for (const name of ['cicada', 'river', 'cricket']) {
    const source = h.named(name)[0];
    if (!source) throw new Error(`Missing loop ${name}`);
    expect(source.loop).toBe(true);
    expect(source.start).toHaveBeenCalledOnce();
  }
  h.read.mockReturnValue({ ...scene, clockMin: 720 });
  h.player.update(1000);
  expect(h.gainOf(h.named('cicada')[0]).gain.value).toBe(
    worldMix({ ...scene, clockMin: 720 }).cicada,
  );
  expect(h.gainOf(h.named('river')[0]).gain.value).toBe(worldMix(scene).river);
  h.read.mockReturnValue({ ...scene, clockMin: 1200 });
  h.player.update(1200);
  expect(h.gainOf(h.named('cricket')[0]).gain.value).toBeGreaterThan(0);
});

it.each(['fetch', 'decode'] as const)(
  'isolates one %s failure while other sounds keep playing',
  async (failure) => {
    const h = setup(failure === 'fetch' ? { failFetch: 'stamp' } : { failDecode: 'stamp' });
    h.unlock();
    await h.loaded(failure === 'fetch' ? 10 : 11);
    h.player.playEffect('stamp');
    h.player.playEffect('refuel');
    expect(h.named('stamp')).toHaveLength(0);
    expect(h.named('refuel')).toHaveLength(1);
    expect(h.named('river')).toHaveLength(1);
  },
);

it.each(['fetch', 'decode'] as const)(
  'aborts safely when disposed during %s without reviving sources',
  async (stage) => {
    const h = setup();
    const finishes: (() => void)[] = [];
    if (stage === 'fetch')
      h.fetchFile.mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            finishes.push(() => resolve(new Response(bytes('river'))));
          }),
      );
    else
      h.context.decodeAudioData.mockImplementation(
        () =>
          new Promise<{ name: string }>((resolve) => {
            finishes.push(() => resolve({ name: 'river' }));
          }),
      );
    h.unlock();
    await vi.waitFor(() =>
      expect(stage === 'fetch' ? h.fetchFile : h.context.decodeAudioData).toHaveBeenCalledTimes(11),
    );
    h.player.dispose();
    expect(finishes).toHaveLength(11);
    finishes.forEach((finish) => finish());
    await Promise.resolve();
    await Promise.resolve();
    h.player.playEffect('photo');
    expect(h.context.sources).toHaveLength(5);
    expect(h.context.close).toHaveBeenCalledOnce();
    if (stage === 'fetch') expect(h.context.decodeAudioData).not.toHaveBeenCalled();
    expect(h.fetchFile.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  },
);

it.each([0, 1])(
  'schedules rooster/khen within their real context time ranges (random=%s)',
  async (random) => {
    const h = setup({ random });
    h.unlock();
    await h.loaded();
    const roosterDue = 15 + random * 20;
    const khenDue = 45 + random * 75;
    h.context.currentTime = roosterDue - 0.1;
    h.player.update(1000_000);
    expect(h.named('rooster')).toHaveLength(0); // Wall/frame time cannot make it due.
    h.context.currentTime = roosterDue;
    h.player.update(1000_100);
    expect(h.named('rooster')).toHaveLength(1);
    h.read.mockReturnValue({ ...scene, zones: { forest: 0, village: 0, pass: 0 } });
    h.context.currentTime = khenDue;
    h.player.update(1000_200); // Morning khen channel is zero.
    expect(h.named('khen')).toHaveLength(0);
    h.read.mockReturnValue({ ...scene, clockMin: 720 });
    h.context.currentTime = khenDue * 2 - 0.1;
    h.player.update(1000_300);
    expect(h.named('khen')).toHaveLength(0);
    h.context.currentTime = khenDue * 2;
    h.player.update(1000_400);
    expect(h.named('khen')).toHaveLength(1);
    h.read.mockReturnValue(null);
    h.player.update(1000_500);
    expect(h.gainOf(h.named('khen')[0]).gain.setTargetAtTime).toHaveBeenLastCalledWith(
      0,
      khenDue * 2,
      0.08,
    );
    h.context.currentTime += khenDue * 10;
    h.player.update(1000_600);
    expect(h.named('khen')).toHaveLength(1);
    expect(h.named('rooster')).toHaveLength(1);
  },
);

it('fades a playing rooster on leaving its zone and suppresses both calls when their channels are zero', async () => {
  const h = setup();
  h.unlock();
  await h.loaded();
  h.context.currentTime = 15;
  h.player.update(1000);
  expect(h.gainOf(h.named('rooster')[0]).gain.value).toBeGreaterThan(0);
  h.read.mockReturnValue({ ...scene, zones: { forest: 0, village: 0, pass: 0 } });
  h.player.update(1100);
  expect(h.gainOf(h.named('rooster')[0]).gain.setTargetAtTime).toHaveBeenLastCalledWith(
    0,
    15,
    0.08,
  );
  h.context.currentTime = 120;
  h.player.update(1200);
  expect(h.named('rooster')).toHaveLength(1);
  expect(h.named('khen')).toHaveLength(0);
});

it('routes all effects by soundBus, keeps them audible during pause and follows both sliders immediately', async () => {
  const h = setup();
  h.unlock();
  await h.loaded();
  h.read.mockReturnValue(null);
  h.player.update(1000);
  h.settings.setVolume('effects', 0.35);
  for (const effect of SOUND_EFFECTS) h.player.playEffect(effect, 0.6);
  for (const effect of SOUND_EFFECTS) {
    const gain = h.gainOf(h.named(effect)[0]);
    expect(gain.gain.value).toBe(0.6);
    const bus: unknown = gain.connect.mock.calls[0]?.[0];
    if (!(bus instanceof Gain)) throw new Error('Missing bus');
    expect(bus.gain.value).toBe(effect === 'crash' ? 0.7 : 0.35);
    h.settings.setVolume(effect === 'crash' ? 'world' : 'effects', 0.2);
    expect(bus.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.2, h.context.currentTime, 0.05);
    h.settings.setVolume('effects', 0.35);
  }
  h.player.update(1200);
  expect(h.gainOf(h.named('photo')[0]).gain.value).toBe(0.6);
});

it('drops locked, loading, hidden, disposed and suspended effects without replaying them later', async () => {
  const h = setup();
  h.player.playEffect('photo');
  h.unlock();
  h.player.playEffect('photo');
  await h.loaded();
  expect(h.named('photo')).toHaveLength(0);
  h.player.playEffect('photo');
  h.visibility.hide();
  h.player.playEffect('photo');
  expect(h.named('photo')[0]?.stop).toHaveBeenCalledOnce();
  h.visibility.hidden = false;
  h.player.playEffect('photo'); // Context is still suspended.
  expect(h.named('photo')).toHaveLength(1);
  h.context.state = 'running';
  h.player.update(1000);
  expect(h.named('photo')).toHaveLength(1);
  h.player.dispose();
  h.player.playEffect('photo');
  expect(h.named('photo')).toHaveLength(1);
});

it('caps one-shot voices at eight, frees ended nodes and never throws on bad gains or device errors', async () => {
  const h = setup();
  h.unlock();
  await h.loaded();
  for (const gain of [NaN, Infinity, -1, 0])
    expect(() => h.player.playEffect('photo', gain)).not.toThrow();
  expect(h.named('photo')).toHaveLength(0);
  for (let i = 0; i < 10; i++) h.player.playEffect('photo');
  expect(h.named('photo')).toHaveLength(8);
  const first = h.named('photo')[0];
  if (!first?.onended) throw new Error('Missing ended listener');
  first.onended();
  expect(first.disconnect).toHaveBeenCalledOnce();
  h.player.playEffect('photo');
  expect(h.named('photo')).toHaveLength(9);
  const second = h.named('photo')[1];
  if (!second?.onended) throw new Error('Missing second voice');
  second.onended();
  vi.spyOn(h.context, 'createBufferSource').mockImplementationOnce(() => {
    throw new Error('Device gone');
  });
  expect(() => h.player.playEffect('photo')).not.toThrow();
  h.player.playEffect('horn');
  expect(h.named('horn')).toHaveLength(1);
});

it('accepts a Vite-style inline data URL through fetch and decodeAudioData', async () => {
  const h = setup();
  const inline = 'data:audio/mpeg;base64,SUQz';
  const actualFetch = globalThis.fetch;
  h.fetchFile.mockImplementation(async () => actualFetch(inline));
  h.unlock();
  await h.loaded();
  expect(h.context.decodeAudioData).toHaveBeenCalledTimes(11);
  for (const [data] of h.context.decodeAudioData.mock.calls)
    expect(new TextDecoder().decode(data)).toBe('ID3');
});
