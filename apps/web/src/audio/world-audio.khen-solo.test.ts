import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setKhenSolo, WorldAudio } from './world-audio';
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
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
  close = vi.fn(async () => {
    this.state = 'closed';
  });
  gains: Gain[] = [];
  createGain() {
    const gain = new Gain();
    this.gains.push(gain);
    return gain;
  }
  createBiquadFilter = () => new Filter();
  createBuffer = () => ({ getChannelData: () => new Float32Array(32) });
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
  set(hidden: boolean) {
    this.hidden = hidden;
    this.dispatchEvent(new Event('visibilitychange'));
  }
}

const players: WorldAudio[] = [];
beforeEach(() => {
  vi.spyOn(performance, 'now').mockReturnValue(0);
});
afterEach(() => {
  players.splice(0).forEach((player) => player.dispose());
  vi.restoreAllMocks();
});

function setup(failKhen = false) {
  const context = new Context();
  const visibility = new Visibility();
  const gestures = new EventTarget();
  const settings = new SoundSettingsStore(() => ({ getItem: () => null, setItem: () => {} }));
  const fetchFile = vi.fn<typeof fetch>(async (url) => {
    const name = (Object.keys(soundFiles) as SoundFile[]).find((n) => soundFiles[n] === url);
    if (!name || (failKhen && name === 'khen')) throw new Error('Unavailable file');
    return new Response(new TextEncoder().encode(name).buffer);
  });
  // Cảnh null như khi mở menu/trò chơi: mọi lớp nền về 0.
  const player = new WorldAudio(() => null, {
    createContext: () => context as unknown as AudioContext,
    visibility,
    gestures,
    settings,
    fetch: fetchFile,
    random: () => 0,
  });
  players.push(player);
  const unlock = async (decoded = 11) => {
    gestures.dispatchEvent(new Event('pointerdown'));
    await vi.waitFor(() => expect(context.decodeAudioData).toHaveBeenCalledTimes(decoded));
    await Promise.resolve();
  };
  const khen = () => context.sources.filter((s) => s.buffer?.name === 'khen');
  const gainOf = (source: Source | undefined): Gain => {
    const gain: unknown = source?.connect.mock.calls[0]?.[0];
    if (!(gain instanceof Gain)) throw new Error('Missing source gain');
    return gain;
  };
  return { player, context, visibility, settings, unlock, khen, gainOf };
}

it('starts no khen voice before unlock and starts one once the buffer is loaded', async () => {
  const h = setup();
  h.player.setKhenSolo(0.5);
  expect(h.khen()).toHaveLength(0);
  await h.unlock();
  h.player.update(1000);
  const [voice, ...rest] = h.khen();
  expect(rest).toHaveLength(0);
  expect(voice?.loop).toBe(true);
  expect(voice?.start).toHaveBeenCalledOnce();
  expect(h.gainOf(voice).gain.value).toBe(0.5);
});

it('rises fast, releases slower and cuts fastest, clamping the level', async () => {
  const h = setup();
  await h.unlock();
  h.player.setKhenSolo(0.2);
  const gain = h.gainOf(h.khen()[0]).gain;
  h.player.setKhenSolo(5);
  h.player.setKhenSolo(0.2);
  h.player.setKhenSolo(0);
  const calls = gain.setTargetAtTime.mock.calls.map(([value, , constant]) => [value, constant]);
  expect(calls).toEqual([
    [0.2, 0.04],
    [1, 0.04],
    [0.2, 0.25],
    [0, 0.06],
  ]);
  expect(h.khen()).toHaveLength(1);
});

it('keeps the solo voice independent of the (null) world scene, even through update()', async () => {
  const h = setup();
  await h.unlock();
  h.player.setKhenSolo(0.7);
  h.player.update(5000);
  h.player.update(9000);
  expect(h.gainOf(h.khen()[0]).gain.value).toBe(0.7);
  expect(h.khen()).toHaveLength(1);
});

it('null fades the voice out and stops it, then a new solo starts a fresh voice', async () => {
  const h = setup();
  await h.unlock();
  h.player.setKhenSolo(0.5);
  const first = h.khen()[0];
  h.context.currentTime = 2;
  h.player.setKhenSolo(null);
  expect(h.gainOf(first).gain.value).toBe(0);
  expect(first?.stop).toHaveBeenCalledWith(2 + 0.06 * 6);
  h.player.update(3000);
  expect(h.khen()).toHaveLength(1);
  h.player.setKhenSolo(0.5);
  expect(h.khen()).toHaveLength(2);
});

it('ignores non-finite levels as null instead of throwing', async () => {
  const h = setup();
  await h.unlock();
  h.player.setKhenSolo(0.5);
  expect(() => h.player.setKhenSolo(Number.NaN)).not.toThrow();
  expect(h.khen()[0]?.stop).toHaveBeenCalledOnce();
});

it('follows the world volume bus, so muting silences the solo too', async () => {
  const h = setup();
  await h.unlock();
  h.player.setKhenSolo(0.8);
  // Giọng solo chỉ nối vào world bus (gain thứ hai sau master), không có đường vòng qua mute.
  const worldBus = h.context.gains[1];
  expect(h.gainOf(h.khen()[0]).connect).toHaveBeenCalledWith(worldBus);
  h.settings.setVolume('world', 0);
  expect(worldBus?.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 0, 0.05);
});

it('stops when the tab hides and restarts on its own when it shows again', async () => {
  const h = setup();
  await h.unlock();
  h.player.setKhenSolo(0.6);
  const first = h.khen()[0];
  h.visibility.set(true);
  expect(first?.stop).toHaveBeenCalled();
  h.player.setKhenSolo(0.9);
  expect(h.khen()).toHaveLength(1);
  h.visibility.set(false);
  await vi.waitFor(() => expect(h.context.state).toBe('running'));
  await Promise.resolve();
  h.player.update(8000);
  expect(h.khen()).toHaveLength(2);
  expect(h.gainOf(h.khen()[1]).gain.value).toBe(0.9);
});

it('stays silent without throwing when the khen file failed to load', async () => {
  const h = setup(true);
  h.player.setKhenSolo(0.5);
  await h.unlock(10);
  h.player.update(1000);
  expect(() => h.player.setKhenSolo(0.9)).not.toThrow();
  h.player.update(5000);
  expect(h.khen()).toHaveLength(0);
});

it('swallows node failures and the module function reaches only the live instance', async () => {
  const h = setup();
  await h.unlock();
  vi.spyOn(h.context, 'createBufferSource').mockImplementation(() => {
    throw new Error('device lost');
  });
  expect(() => setKhenSolo(0.5)).not.toThrow();
  h.player.dispose();
  expect(() => setKhenSolo(0.5)).not.toThrow();
});

it('does nothing after dispose', async () => {
  const h = setup();
  await h.unlock();
  h.player.dispose();
  const before = h.context.sources.length;
  h.player.setKhenSolo(0.5);
  expect(h.context.sources.length).toBe(before);
});
