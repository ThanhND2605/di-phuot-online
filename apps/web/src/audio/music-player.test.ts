import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MusicTrack } from '@phuot/shared';
import { MusicPlayer } from './music-player';

class FakeAudio extends EventTarget {
  src = '';
  volume = 1;
  play = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  pause = vi.fn();
  load = vi.fn();
  getAttribute(name: string): string | null {
    return name === 'src' && this.src ? this.src : null;
  }
  removeAttribute(): void {
    this.src = '';
  }
}

const radio: MusicTrack = {
  id: 'r',
  title: 'Radio',
  source: 'radio',
  streamUrl: 'https://radio.test/live',
};
const song: MusicTrack = {
  id: 's',
  title: 'Song',
  source: 'radio',
  streamUrl: 'https://music.test/song',
};
const song2: MusicTrack = { ...song, id: 's2', streamUrl: 'https://music.test/song2' };
let storage: Map<string, string>;
let players: MusicPlayer[];
function setup() {
  const audio = new FakeAudio();
  const factory = vi.fn(() => audio as unknown as HTMLAudioElement);
  const player = new MusicPlayer(factory);
  players.push(player);
  return { audio, factory, player };
}

beforeEach(() => {
  storage = new Map();
  players = [];
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
});
afterEach(() => {
  players.forEach((player) => player.dispose());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('MusicPlayer', () => {
  it('creates one audio lazily, publishes immutable snapshots and supports controls', async () => {
    const { player, audio, factory } = setup();
    const initial = player.getSnapshot();
    const listener = vi.fn();
    const unsubscribe = player.subscribe(listener);
    expect(initial).toMatchObject({
      status: 'idle',
      track: null,
      queue: [],
      index: -1,
      volume: 0.6,
    });
    expect(factory).not.toHaveBeenCalled();
    expect(player.getSnapshot()).toBe(initial);
    const queue = [song, song2];
    const playing = player.playQueue(queue, 0);
    expect(player.getSnapshot().status).toBe('loading');
    await playing;
    queue.pop();
    expect(player.getSnapshot()).toMatchObject({ status: 'playing', track: song, index: 0 });
    expect(player.getSnapshot().queue).toHaveLength(2);
    expect(Object.isFrozen(player.getSnapshot())).toBe(true);
    expect(Object.isFrozen(player.getSnapshot().queue)).toBe(true);
    expect(Object.isFrozen(player.getSnapshot().track)).toBe(true);
    expect(initial.status).toBe('idle');
    player.pause();
    expect(player.getSnapshot().status).toBe('paused');
    await player.resume();
    expect(player.getSnapshot().status).toBe('playing');
    await player.next();
    expect(audio.src).toBe(song2.streamUrl);
    await player.next();
    expect(player.getSnapshot().index).toBe(1);
    await player.previous();
    await player.previous();
    expect(player.getSnapshot().index).toBe(0);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    listener.mockClear();
    player.stop();
    expect(player.getSnapshot()).toMatchObject({
      track: null,
      queue: [],
      index: -1,
      status: 'idle',
    });
    expect(audio.src).toBe('');
    expect(listener).not.toHaveBeenCalled();
  });

  it.each([
    ['NotAllowedError', 'blocked'],
    ['NotSupportedError', 'unsupported'],
  ])('handles play rejection %s', async (name, error) => {
    const { audio, player } = setup();
    audio.play.mockRejectedValueOnce(new DOMException('Cannot play', name));
    await player.playQueue([song]);
    expect(player.getSnapshot()).toMatchObject({ status: 'error', error });
    await player.resume();
    expect(player.getSnapshot()).toMatchObject({ status: 'playing', error: undefined });
  });

  it('reports media errors and ignores a pending play completion after the error', async () => {
    const { audio, player } = setup();
    let resolvePlay: (() => void) | undefined;
    audio.play.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolvePlay = resolve;
        }),
    );
    const pending = player.playQueue([song]);
    audio.dispatchEvent(new Event('error'));
    if (resolvePlay === undefined) throw new Error('Missing pending play');
    resolvePlay();
    await pending;
    expect(player.getSnapshot()).toMatchObject({ status: 'error', error: 'media' });
  });

  it.each(['pause', 'stop', 'dispose'] as const)(
    'ignores a stale play rejection after %s',
    async (action) => {
      const { audio, player } = setup();
      let rejectPlay: ((reason: Error) => void) | undefined;
      audio.play.mockImplementationOnce(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectPlay = reject;
          }),
      );
      const pending = player.playQueue([song]);
      player[action]();
      if (rejectPlay === undefined) throw new Error('Missing pending play');
      rejectPlay(new Error('Old play rejection'));
      await pending;
      expect(player.getSnapshot().status).toBe(action === 'pause' ? 'paused' : 'idle');
    },
  );

  it('does not let an old rejection replace a newer track', async () => {
    const { audio, player } = setup();
    let rejectPlay: ((reason: Error) => void) | undefined;
    audio.play.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectPlay = reject;
        }),
    );
    const old = player.playQueue([song]);
    await player.playQueue([radio]);
    if (rejectPlay === undefined) throw new Error('Missing pending play');
    rejectPlay(new Error('Old track'));
    await old;
    expect(player.getSnapshot()).toMatchObject({ status: 'playing', track: radio });
  });

  it('pauses ended radio without automatically advancing', async () => {
    const { player, audio } = setup();
    await player.playQueue([radio, song]);
    audio.dispatchEvent(new Event('ended'));
    expect(player.getSnapshot()).toMatchObject({ index: 0, track: radio, status: 'paused' });
  });

  it('clamps, saves and restores volume including the audio element', async () => {
    const { player, audio } = setup();
    player.setVolume(-1);
    expect(player.getSnapshot().volume).toBe(0);
    player.setVolume(2);
    expect(player.getSnapshot().volume).toBe(1);
    expect(storage.get('phuot.music.volume')).toBe('1');
    player.setVolume(0.25);
    await player.playQueue([song]);
    expect(audio.volume).toBe(0.25);
    player.setVolume(0.4);
    expect(audio.volume).toBe(0.4);
    expect(setup().player.getSnapshot().volume).toBe(0.4);
  });

  it.each(['', ' ', 'bad', 'NaN', 'Infinity', '-0.1', '1.1'])(
    'uses volume 0.6 for corrupt storage %s',
    (value) => {
      storage.set('phuot.music.volume', value);
      expect(setup().player.getSnapshot().volume).toBe(0.6);
    },
  );

  it('persists a radio station and restores it without autoplay', async () => {
    const { player } = setup();
    await player.playQueue([radio]);
    await player.playQueue([song]);
    expect(JSON.parse(storage.get('phuot.music.lastStation') ?? 'null')).toEqual(song);
    const restored = setup();
    expect(restored.player.getSnapshot()).toMatchObject({ track: song, status: 'idle' });
    expect(restored.factory).not.toHaveBeenCalled();
  });

  it.each([
    'broken json',
    '{}',
    JSON.stringify({ ...radio, streamUrl: 'http://unsafe.test' }),
    JSON.stringify({ id: 'youtube', title: 'Video', source: 'youtube', videoId: 'dQw4w9WgXcQ' }),
  ])('ignores an invalid saved station %s', (value) => {
    storage.set('phuot.music.lastStation', value);
    expect(setup().player.getSnapshot().track).toBeNull();
  });

  // Escaped JSON also exercises legacy records serialized with Unicode escapes.
  it.each([
    '{"id":"old","title":"Old","source":"\\u006aamendo","streamUrl":"https://music.test/old"}',
    '{"id":"old","title":"Old","source":"file","streamUrl":"blob:local"}',
  ])('ignores a retired source in saved station %s', (value) => {
    storage.set('phuot.music.lastStation', value);
    const { player, factory } = setup();
    expect(player.getSnapshot()).toMatchObject({
      track: null,
      queue: [],
      index: -1,
      status: 'idle',
    });
    expect(factory).not.toHaveBeenCalled();
  });

  it('plays when localStorage throws and handles empty or invalid queues', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('Denied');
      },
      setItem: () => {
        throw new Error('Full');
      },
    });
    const { player } = setup();
    player.setVolume(0.3);
    await player.playQueue([radio]);
    expect(player.getSnapshot().status).toBe('playing');
    await expect(player.playQueue([radio], 2)).rejects.toThrow(RangeError);
    await player.playQueue([]);
    expect(player.getSnapshot().status).toBe('idle');
  });
});

describe('MusicPlayer playback deadlines', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    players.forEach((player) => player.dispose());
    vi.useRealTimers();
  });

  it('releases a hung startup at 15 seconds and allows retrying', async () => {
    const { player, audio } = setup();
    audio.play.mockImplementationOnce(() => new Promise<void>(() => undefined));
    void player.playQueue([radio]);
    vi.advanceTimersByTime(14_999);
    expect(player.getSnapshot().status).toBe('loading');
    vi.advanceTimersByTime(1);
    expect(player.getSnapshot()).toMatchObject({ status: 'error', error: 'media' });
    expect(audio.src).toBe('');
    expect(audio.pause).toHaveBeenCalledTimes(1);
    expect(audio.load).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    await player.resume();
    expect(audio.src).toBe(radio.streamUrl);
    expect(player.getSnapshot()).toMatchObject({ status: 'playing', error: undefined });
  });

  it('clears the startup deadline when play resolves before it', async () => {
    const { player, audio } = setup();
    let resolvePlay: (() => void) | undefined;
    audio.play.mockImplementationOnce(
      () => new Promise<void>((resolve) => (resolvePlay = resolve)),
    );
    const pending = player.playQueue([radio]);
    vi.advanceTimersByTime(14_999);
    if (resolvePlay === undefined) throw new Error('Missing pending play');
    resolvePlay();
    await pending;
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(40_000);
    expect(player.getSnapshot()).toMatchObject({ status: 'playing', error: undefined });
    expect(audio.src).toBe(radio.streamUrl);
  });

  it('clears the startup deadline on rejection', async () => {
    const { player, audio } = setup();
    audio.play.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
    await player.playQueue([radio]);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(15_000);
    expect(player.getSnapshot()).toMatchObject({ status: 'error', error: 'blocked' });
  });

  it('does not let an old startup deadline overwrite a new track', async () => {
    const { player, audio } = setup();
    audio.play.mockImplementationOnce(() => new Promise<void>(() => undefined));
    void player.playQueue([song]);
    vi.advanceTimersByTime(10_000);
    await player.playQueue([radio]);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(40_000);
    expect(player.getSnapshot()).toMatchObject({
      status: 'playing',
      track: radio,
      error: undefined,
    });
    expect(audio.src).toBe(radio.streamUrl);
  });

  it('ignores late completion without clearing the new generation deadline', async () => {
    const { player, audio } = setup();
    let resolveOld: (() => void) | undefined;
    audio.play
      .mockImplementationOnce(() => new Promise<void>((resolve) => (resolveOld = resolve)))
      .mockImplementationOnce(() => new Promise<void>(() => undefined));
    const old = player.playQueue([song]);
    vi.advanceTimersByTime(10_000);
    void player.playQueue([radio]);
    if (resolveOld === undefined) throw new Error('Missing old play');
    resolveOld();
    await old;
    vi.advanceTimersByTime(5_000);
    expect(player.getSnapshot()).toMatchObject({ status: 'loading', track: radio });
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(10_000);
    expect(player.getSnapshot()).toMatchObject({ status: 'error', error: 'media' });
    expect(audio.src).toBe('');
  });

  it.each(['stalled', 'waiting'])('releases a stream after 20 seconds of %s', async (event) => {
    const { player, audio } = setup();
    await player.playQueue([radio]);
    audio.dispatchEvent(new Event(event));
    vi.advanceTimersByTime(19_999);
    expect(player.getSnapshot().status).toBe('playing');
    audio.dispatchEvent(new Event(event));
    vi.advanceTimersByTime(1);
    expect(player.getSnapshot()).toMatchObject({ status: 'error', error: 'media' });
    expect(audio.src).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['playing', 'timeupdate'])('clears a stall on %s', async (event) => {
    const { player, audio } = setup();
    await player.playQueue([radio]);
    audio.dispatchEvent(new Event('stalled'));
    vi.advanceTimersByTime(19_999);
    audio.dispatchEvent(new Event(event));
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(40_000);
    expect(player.getSnapshot()).toMatchObject({ status: 'playing', error: undefined });
    audio.dispatchEvent(new Event('waiting'));
    vi.advanceTimersByTime(20_000);
    expect(player.getSnapshot()).toMatchObject({ status: 'error', error: 'media' });
  });

  it.each(['pause', 'stop', 'dispose'] as const)('clears a pending startup on %s', (action) => {
    const { player, audio } = setup();
    audio.play.mockImplementationOnce(() => new Promise<void>(() => undefined));
    void player.playQueue([radio]);
    expect(vi.getTimerCount()).toBe(1);
    player[action]();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(40_000);
    expect(player.getSnapshot()).toMatchObject({
      status: action === 'pause' ? 'paused' : 'idle',
      error: undefined,
    });
  });

  it.each(['pause', 'stop', 'dispose'] as const)('clears a stall on %s', async (action) => {
    const { player, audio } = setup();
    await player.playQueue([radio]);
    audio.dispatchEvent(new Event('waiting'));
    expect(vi.getTimerCount()).toBe(1);
    player[action]();
    audio.dispatchEvent(new Event('stalled'));
    audio.dispatchEvent(new Event('waiting'));
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(40_000);
    expect(player.getSnapshot()).toMatchObject({
      status: action === 'pause' ? 'paused' : 'idle',
      error: undefined,
    });
  });

  it('clears a stall when switching tracks or reaching the end', async () => {
    const { player, audio } = setup();
    await player.playQueue([song]);
    audio.dispatchEvent(new Event('stalled'));
    await player.playQueue([radio]);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(20_000);
    expect(player.getSnapshot()).toMatchObject({ status: 'playing', track: radio });
    audio.dispatchEvent(new Event('waiting'));
    audio.dispatchEvent(new Event('ended'));
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(20_000);
    expect(player.getSnapshot()).toMatchObject({ status: 'paused', error: undefined });
  });
});

// The IFrame API is simulated in Node: these tests never load remote scripts.
describe('MusicPlayer YouTube', () => {
  const video: MusicTrack = {
    source: 'youtube',
    id: 'yt',
    title: 'YouTube',
    videoId: 'abcdefghijk',
  };
  const playlist: MusicTrack = { ...video, playlistId: 'PL1234567890' };
  type Options = import('./youtube-player').YouTubeOptions;
  let instances: { options: Options; raw: ReturnType<typeof makeRaw> }[];
  function makeRaw() {
    return {
      playVideo: vi.fn(),
      pauseVideo: vi.fn(),
      nextVideo: vi.fn(),
      previousVideo: vi.fn(),
      setVolume: vi.fn(),
      destroy: vi.fn(),
      getVideoData: vi.fn(() => ({ title: 'Actual title' })),
    };
  }
  function latest() {
    const instance = instances.at(-1);
    if (instance === undefined) throw new Error('Missing YouTube player');
    return instance;
  }
  function host() {
    const childNodes: HTMLElement[] = [];
    return {
      childNodes,
      appendChild: vi.fn((child: HTMLElement) => childNodes.push(child)),
      replaceChildren: vi.fn(() => childNodes.splice(0)),
    } as unknown as HTMLElement;
  }
  async function play(player: MusicPlayer, track = video) {
    player.attachYouTubeHost(host());
    await player.playQueue([track]);
    return latest();
  }
  beforeEach(() => {
    vi.useFakeTimers();
    instances = [];
    vi.stubGlobal('window', {
      YT: {
        Player: vi.fn(function (_child: HTMLElement, options: Options) {
          const raw = makeRaw();
          instances.push({ options, raw });
          return raw;
        }),
      },
    });
    vi.stubGlobal('document', { createElement: () => ({}) });
  });
  afterEach(() => {
    players.forEach((player) => player.dispose());
    vi.useRealTimers();
  });

  it('rejects invalid links without changing the snapshot and gives stable valid IDs', async () => {
    const { player } = setup();
    const initial = player.getSnapshot();
    expect(player.playYouTubeLink('https://example.com/watch?v=abcdefghijk')).toBe(false);
    expect(player.getSnapshot()).toBe(initial);
    player.attachYouTubeHost(host());
    expect(player.playYouTubeLink('https://youtu.be/abcdefghijk')).toBe(true);
    await Promise.resolve();
    const id = player.getSnapshot().track?.id;
    expect(player.playYouTubeLink('https://youtube.com/watch?v=abcdefghijk')).toBe(true);
    await Promise.resolve();
    expect(player.getSnapshot().track?.id).toBe(id);
    expect(player.getSnapshot().track?.title).toBe('YouTube');
  });

  it('releases radio, publishes frozen title updates, handles states and preserves radio storage', async () => {
    const { player, audio } = setup();
    await player.playQueue([radio]);
    const saved = storage.get('phuot.music.lastStation');
    const { options, raw } = await play(player);
    expect(audio.pause).toHaveBeenCalled();
    expect(audio.src).toBe('');
    expect(audio.load).toHaveBeenCalled();
    options.events.onReady();
    expect(raw.setVolume).toHaveBeenCalledWith(60);
    expect(raw.playVideo).toHaveBeenCalledTimes(1);
    options.events.onStateChange({ data: 5 });
    expect(player.getSnapshot().status).toBe('loading');
    const loading = player.getSnapshot();
    options.events.onStateChange({ data: 1 });
    expect(player.getSnapshot()).toMatchObject({
      status: 'playing',
      track: { title: 'Actual title' },
    });
    expect(player.getSnapshot()).not.toBe(loading);
    expect(Object.isFrozen(player.getSnapshot().track)).toBe(true);
    expect(Object.isFrozen(player.getSnapshot().queue)).toBe(true);
    expect(player.getSnapshot().queue[0]).toBe(player.getSnapshot().track);
    options.events.onStateChange({ data: 3 });
    expect(player.getSnapshot().status).toBe('loading');
    vi.advanceTimersByTime(40_000);
    expect(player.getSnapshot().status).toBe('loading');
    options.events.onStateChange({ data: 2 });
    expect(player.getSnapshot().status).toBe('paused');
    options.events.onStateChange({ data: 0 });
    expect(player.getSnapshot().status).toBe('paused');
    expect(storage.get('phuot.music.lastStation')).toBe(saved);
  });

  it.each([
    [150, 'embedBlocked'],
    [100, 'notFound'],
    [5, 'media'],
  ] as const)('reports error %s', async (data, error) => {
    const { player } = setup();
    const { options, raw } = await play(player);
    options.events.onError({ data });
    expect(player.getSnapshot()).toMatchObject({ status: 'error', error });
    expect(raw.destroy).toHaveBeenCalledTimes(1);
  });

  it('reports missing host as unsupported', async () => {
    const { player } = setup();
    await player.playQueue([video]);
    expect(player.getSnapshot()).toMatchObject({ status: 'error', error: 'unsupported' });
  });

  it.each(['iframe', 'panel'] as const)(
    'keeps the iframe after autoplay timeout and recovers via %s',
    async (control) => {
      const { player } = setup();
      const container = host();
      player.attachYouTubeHost(container);
      await player.playQueue([video]);
      const instance = latest();
      instance.options.events.onReady();
      const child = container.childNodes[0];
      if (child === undefined) throw new Error('Missing iframe child');
      vi.advanceTimersByTime(14_999);
      expect(player.getSnapshot().status).toBe('loading');
      vi.advanceTimersByTime(1);
      expect(player.getSnapshot()).toMatchObject({ status: 'error', error: 'blocked' });
      expect(instance.raw.destroy).not.toHaveBeenCalled();
      expect(instance.raw.pauseVideo).not.toHaveBeenCalled();
      expect(container.childNodes).toHaveLength(1);
      expect(container.childNodes[0]).toBe(child);
      expect(vi.getTimerCount()).toBe(0);
      if (control === 'panel') {
        await player.resume();
        expect(instance.raw.playVideo).toHaveBeenCalledTimes(2);
      }
      instance.options.events.onStateChange({ data: 1 });
      expect(player.getSnapshot()).toMatchObject({ status: 'playing', error: undefined });
      expect(instances).toHaveLength(1);
      expect(latest()).toBe(instance);
      expect(instance.raw.destroy).not.toHaveBeenCalled();
      expect(container.childNodes[0]).toBe(child);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('accepts iframe play and pause after pausing from the panel', async () => {
    const { player } = setup();
    const { options, raw } = await play(player);
    options.events.onReady();
    options.events.onStateChange({ data: 1 });
    player.pause();
    options.events.onStateChange({ data: 2 });
    expect(player.getSnapshot().status).toBe('paused');
    expect(raw.pauseVideo).toHaveBeenCalledTimes(1);
    options.events.onStateChange({ data: 1 });
    expect(player.getSnapshot()).toMatchObject({ status: 'playing', error: undefined });
    expect(raw.pauseVideo).toHaveBeenCalledTimes(1);
    options.events.onStateChange({ data: 2 });
    expect(player.getSnapshot().status).toBe('paused');
    options.events.onStateChange({ data: 3 });
    expect(player.getSnapshot().status).toBe('paused');
  });

  it('pauses, resumes and applies restored and changed volume', async () => {
    storage.set('phuot.music.volume', '0.37');
    const { player } = setup();
    const { options, raw } = await play(player);
    options.events.onReady();
    options.events.onStateChange({ data: 1 });
    expect(raw.setVolume).toHaveBeenCalledWith(37);
    player.pause();
    options.events.onStateChange({ data: 2 });
    expect(player.getSnapshot().status).toBe('paused');
    expect(raw.pauseVideo).toHaveBeenCalledTimes(1);
    await player.resume();
    options.events.onStateChange({ data: 1 });
    expect(player.getSnapshot().status).toBe('playing');
    player.setVolume(0.2);
    expect(raw.setVolume).toHaveBeenLastCalledWith(20);
    expect(raw.destroy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(40_000);
    expect(player.getSnapshot().status).toBe('playing');
  });

  it.each([false, true])(
    'uses playlist navigation only with playlistId (%s)',
    async (hasPlaylist) => {
      const { player } = setup();
      const { options, raw } = await play(player, hasPlaylist ? playlist : video);
      options.events.onReady();
      await player.next();
      await player.previous();
      expect(raw.nextVideo).toHaveBeenCalledTimes(hasPlaylist ? 1 : 0);
      expect(raw.previousVideo).toHaveBeenCalledTimes(hasPlaylist ? 1 : 0);
      options.events.onStateChange({ data: 1 });
      options.events.onStateChange({ data: 0 });
      expect(player.getSnapshot().status).toBe(hasPlaylist ? 'playing' : 'paused');
    },
  );

  it('destroys YouTube on radio switch and ignores all stale callbacks and metadata', async () => {
    const { player } = setup();
    const { options, raw } = await play(player);
    options.events.onReady();
    await player.playQueue([radio]);
    const snapshot = player.getSnapshot();
    expect(raw.pauseVideo).toHaveBeenCalledTimes(1);
    expect(raw.destroy).toHaveBeenCalledTimes(1);
    options.events.onReady();
    options.events.onStateChange({ data: 1 });
    options.events.onError({ data: 100 });
    expect(raw.getVideoData).not.toHaveBeenCalled();
    expect(player.getSnapshot()).toBe(snapshot);
  });

  it.each(['stop', 'dispose', 'detach'] as const)(
    'destroys YouTube and ignores stale events after %s',
    async (action) => {
      const { player } = setup();
      const { options, raw } = await play(player);
      if (action === 'detach') player.attachYouTubeHost(null);
      else player[action]();
      expect(raw.destroy).toHaveBeenCalledTimes(1);
      const snapshot = player.getSnapshot();
      options.events.onReady();
      options.events.onStateChange({ data: 1 });
      expect(player.getSnapshot()).toBe(snapshot);
      expect(snapshot.status).toBe('idle');
    },
  );

  it('cancels pending API creation after stop and reports API timeout as media', async () => {
    let ready: (() => void) | undefined;
    const target = {
      YT: undefined as unknown,
      get onYouTubeIframeAPIReady() {
        return ready;
      },
      set onYouTubeIframeAPIReady(value) {
        ready = value;
      },
    };
    vi.stubGlobal('window', target);
    vi.stubGlobal('document', {
      createElement: () => ({ remove: vi.fn() }),
      head: { appendChild: vi.fn() },
    });
    const { player } = setup();
    player.attachYouTubeHost(host());
    const pending = player.playQueue([video]);
    vi.advanceTimersByTime(15_000);
    await pending;
    expect(player.getSnapshot()).toMatchObject({ status: 'error', error: 'media' });
    const retry = player.resume();
    player.stop();
    target.YT = { Player: vi.fn() };
    ready?.();
    await retry;
    expect(player.getSnapshot().status).toBe('idle');
    expect(instances).toHaveLength(0);
  });
  it('honors a panel pause before ready without starting playback', async () => {
    const { player } = setup();
    const { options, raw } = await play(player);
    player.pause();
    options.events.onReady();
    expect(raw.playVideo).not.toHaveBeenCalled();
    expect(raw.pauseVideo).toHaveBeenCalledTimes(1);
    expect(player.getSnapshot().status).toBe('paused');
    await player.resume();
    options.events.onStateChange({ data: 1 });
    expect(player.getSnapshot().status).toBe('playing');
  });

  it('ignores callbacks from an older YouTube track', async () => {
    const { player } = setup();
    const old = await play(player);
    await player.playQueue([playlist]);
    const snapshot = player.getSnapshot();
    old.options.events.onReady();
    old.options.events.onStateChange({ data: 1 });
    old.options.events.onError({ data: 150 });
    expect(player.getSnapshot()).toBe(snapshot);
    expect(old.raw.getVideoData).not.toHaveBeenCalled();
    latest().options.events.onReady();
    latest().options.events.onStateChange({ data: 1 });
    expect(player.getSnapshot().status).toBe('playing');
  });

  it('cancels creation when paused during API loading and retries on resume', async () => {
    const Player = vi.fn(function (_child: HTMLElement, options: Options) {
      const raw = makeRaw();
      instances.push({ options, raw });
      return raw;
    });
    const target: { YT?: unknown; onYouTubeIframeAPIReady?: () => void } = {};
    vi.stubGlobal('window', target);
    vi.stubGlobal('document', {
      createElement: () => ({ remove: vi.fn() }),
      head: { appendChild: vi.fn() },
    });
    const { player } = setup();
    player.attachYouTubeHost(host());
    const pending = player.playQueue([video]);
    player.pause();
    target.YT = { Player };
    target.onYouTubeIframeAPIReady?.();
    await pending;
    expect(Player).not.toHaveBeenCalled();
    expect(player.getSnapshot().status).toBe('paused');
    await player.resume();
    expect(Player).toHaveBeenCalledTimes(1);
  });
});

describe('YouTube persistent playlist', () => {
  const first = { source: 'youtube', id: 'first', title: 'First', videoId: 'abcdefghijk' } as const;
  const second = { ...first, id: 'second', title: 'Second', videoId: 'lmnopqrstuv' };
  const third = { ...first, id: 'third', videoId: '12345678901' };
  type Options = import('./youtube-player').YouTubeOptions;
  function queueSetup() {
    let videoId = first.videoId as string;
    let title = 'First';
    let ids = [first.videoId as string, second.videoId];
    let position = 0;
    const raw = {
      playVideo: vi.fn(),
      pauseVideo: vi.fn(),
      destroy: vi.fn(),
      setVolume: vi.fn(),
      nextVideo: vi.fn(),
      previousVideo: vi.fn(),
      loadVideoById: vi.fn(),
      loadPlaylist: vi.fn(),
      getPlaylist: () => ids,
      getPlaylistIndex: () => position,
      getVideoData: () => ({ title, video_id: videoId }),
    };
    const options: Options[] = [];
    const Player = vi.fn(function (_child: HTMLElement, value: Options) {
      options.push(value);
      return raw;
    });
    vi.stubGlobal('window', { YT: { Player } });
    vi.stubGlobal('document', { createElement: () => ({}) });
    const { player, audio } = setup();
    const host = { appendChild: vi.fn(), replaceChildren: vi.fn() } as unknown as HTMLElement;
    player.attachYouTubeHost(host);
    const latest = () => {
      const value = options.at(-1);
      if (value === undefined) throw new Error('Missing iframe options');
      return value;
    };
    return {
      player,
      audio,
      raw,
      Player,
      host,
      latest,
      state: (data: number) => latest().events.onStateChange({ data }),
      metadata: (id: string, name = id) => {
        videoId = id;
        title = name;
        latest().events.onStateChange({ data: -1 });
      },
      playlist: (list: string[], index: number) => {
        ids = list;
        position = index;
      },
      async start() {
        player.addYouTubeTrack(first);
        player.addYouTubeTrack(second);
        await player.playPlaylistIndex(0);
        latest().events.onReady();
        latest().events.onStateChange({ data: 1 });
      },
    };
  }

  it('validates input, inserts next, deduplicates and freezes every playlist level', async () => {
    const q = queueSetup();
    expect(q.player.addYouTubeLink('invalid')).toBe(false);
    expect(q.player.addYouTubeTrack({ ...first, videoId: 'bad' })).toBe(false);
    await q.start();
    expect(q.player.addYouTubeTrack(third, { next: true })).toBe(true);
    expect(q.player.getSnapshot().playlist.items.map((item) => item.id)).toEqual([
      'first',
      'third',
      'second',
    ]);
    expect(q.player.addYouTubeTrack(second, { play: true })).toBe(true);
    expect(q.player.getSnapshot().playlist.current).toBe(2);
    expect(q.player.getSnapshot().playlist.items).toHaveLength(3);
    const snapshot = q.player.getSnapshot();
    expect(snapshot.track).toBe(snapshot.playlist.items[2]);
    expect(Object.isFrozen(snapshot.playlist)).toBe(true);
    expect(Object.isFrozen(snapshot.playlist.items)).toBe(true);
    expect(Object.isFrozen(snapshot.playlist.items[0])).toBe(true);
    expect(q.raw.loadVideoById).toHaveBeenCalledWith(second.videoId);
  });

  it('rejects a 201st item without throwing but still plays duplicates at capacity', async () => {
    const q = queueSetup();
    for (let index = 0; index < 200; index++) {
      expect(q.player.addYouTubeTrack({ ...first, id: String(index) })).toBe(true);
    }
    expect(q.player.addYouTubeTrack(first)).toBe(false);
    expect(q.player.addYouTubeTrack({ ...first, id: '199' }, { play: true })).toBe(true);
    await Promise.resolve();
    expect(q.player.getSnapshot().playlist.current).toBe(199);
    expect(q.player.getSnapshot().playlist.items).toHaveLength(200);
  });

  it.each([false, true])('finishes the last item with repeat=%s', async (repeat) => {
    const q = queueSetup();
    await q.start();
    q.player.setPlaylistRepeat(repeat);
    q.state(0);
    expect(q.raw.loadVideoById).toHaveBeenCalledWith(second.videoId);
    q.metadata(second.videoId);
    q.state(1);
    q.state(0);
    expect(q.player.getSnapshot()).toMatchObject({
      playlist: { current: repeat ? 0 : 1, repeat },
      status: repeat ? 'loading' : 'paused',
    });
    if (repeat) expect(q.raw.loadVideoById).toHaveBeenLastCalledWith(first.videoId);
    expect(q.Player).toHaveBeenCalledTimes(1);
    expect(q.raw.destroy).not.toHaveBeenCalled();
  });

  it('navigates inside remote playlists and crosses their boundaries only at first/last video', async () => {
    const q = queueSetup();
    q.player.addYouTubeTrack({ ...first, playlistId: 'PL1234567890' });
    q.player.addYouTubeTrack(second);
    await q.player.playPlaylistIndex(0);
    q.latest().events.onReady();
    q.state(1);
    q.state(0);
    expect(q.player.getSnapshot().playlist.current).toBe(0);
    await q.player.next();
    expect(q.raw.nextVideo).toHaveBeenCalledTimes(1);
    q.playlist([first.videoId, second.videoId], 1);
    q.metadata(second.videoId);
    await q.player.previous();
    expect(q.raw.previousVideo).toHaveBeenCalledTimes(1);
    q.state(0);
    expect(q.player.getSnapshot().playlist.current).toBe(1);
    q.state(-1);
    q.state(1);
    await q.player.previous();
    expect(q.raw.loadPlaylist).toHaveBeenCalledWith({ list: 'PL1234567890', listType: 'playlist' });
    q.playlist([first.videoId, second.videoId], 0);
    q.metadata(first.videoId);
    q.state(1);
    q.player.setPlaylistRepeat(true);
    await q.player.previous();
    expect(q.player.getSnapshot().playlist.current).toBe(1);
  });

  it('keeps playback through moves, shuffle and removal of another item', async () => {
    const q = queueSetup();
    await q.start();
    q.player.addYouTubeTrack(third);
    q.player.movePlaylistItem(0, 2);
    expect(q.player.getSnapshot().track?.id).toBe('first');
    expect(q.player.getSnapshot().playlist.current).toBe(2);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    q.player.shufflePlaylist();
    expect(q.player.getSnapshot().playlist.current).toBe(0);
    expect(q.player.getSnapshot().playlist.items.map((item) => item.id)).toEqual([
      'first',
      'third',
      'second',
    ]);
    q.player.removeFromPlaylist(1);
    expect(q.player.getSnapshot().status).toBe('playing');
    expect(q.raw.loadVideoById).not.toHaveBeenCalled();
    expect(q.raw.pauseVideo).not.toHaveBeenCalled();
    expect(q.Player).toHaveBeenCalledTimes(1);
  });

  it('plays the replacement when removing the playing item and stops when no replacement exists', async () => {
    const q = queueSetup();
    await q.start();
    q.player.removeFromPlaylist(0);
    expect(q.player.getSnapshot().track?.id).toBe('second');
    expect(q.raw.loadVideoById).toHaveBeenCalledWith(second.videoId);
    q.metadata(second.videoId);
    q.state(1);
    q.player.removeFromPlaylist(0);
    expect(q.player.getSnapshot()).toMatchObject({
      track: null,
      status: 'idle',
      playlist: { items: [], current: -1 },
    });
    expect(q.raw.destroy).toHaveBeenCalledTimes(1);
    expect(q.host.replaceChildren).toHaveBeenCalled();
  });

  it('persists metadata, restores without autoplay and tolerates corrupt or unavailable storage', async () => {
    const q = queueSetup();
    await q.start();
    q.metadata(first.videoId, 'Updated title');
    q.state(1);
    q.player.setPlaylistRepeat(true);
    const restored = setup();
    expect(restored.player.getSnapshot()).toMatchObject({
      status: 'idle',
      playlist: { current: 0, repeat: true, items: [{ title: 'Updated title' }, second] },
    });
    expect(restored.factory).not.toHaveBeenCalled();
    expect(q.Player).toHaveBeenCalledTimes(1);
    for (const corrupt of ['broken', '{}', '{"items":[{}],"current":0,"repeat":false}']) {
      storage.set('phuot.music.playlist', corrupt);
      expect(setup().player.getSnapshot().playlist).toEqual({
        items: [],
        current: -1,
        repeat: false,
      });
    }
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('Denied');
      },
      setItem: () => {
        throw new Error('Full');
      },
    });
    expect(setup().player.addYouTubeTrack(first)).toBe(true);
  });

  it('keeps the playlist when radio plays and resumes YouTube through its selected row', async () => {
    const q = queueSetup();
    await q.start();
    const saved = q.player.getSnapshot().playlist;
    await q.player.playQueue([radio]);
    expect(q.player.getSnapshot().playlist).toBe(saved);
    expect(q.raw.destroy).toHaveBeenCalledTimes(1);
    await q.player.playPlaylistIndex(0);
    q.latest().events.onReady();
    q.state(1);
    q.player.pause();
    await q.player.resume();
    expect(q.raw.playVideo).toHaveBeenCalled();
    expect(q.audio.src).toBe('');
    expect(q.player.getSnapshot().playlist.current).toBe(0);
  });

  it('rejects old metadata, ended and errors during a reused player transition', async () => {
    const q = queueSetup();
    await q.start();
    await q.player.playPlaylistIndex(1);
    const snapshot = q.player.getSnapshot();
    q.state(0);
    q.state(1);
    q.latest().events.onError({ data: 150 });
    expect(q.player.getSnapshot()).toBe(snapshot);
    q.metadata(second.videoId, 'Second title');
    q.state(1);
    expect(q.player.getSnapshot()).toMatchObject({
      status: 'playing',
      track: { id: 'second', title: 'Second title' },
    });
  });
  it('keeps a replacement paused and rejects invalid indices with RangeError', async () => {
    const q = queueSetup();
    await q.start();
    q.player.pause();
    q.player.removeFromPlaylist(0);
    expect(q.player.getSnapshot()).toMatchObject({
      track: second,
      status: 'paused',
      playlist: { current: 0 },
    });
    await q.player.resume();
    expect(q.Player).toHaveBeenCalledTimes(2);
    expect(() => q.player.removeFromPlaylist(-1)).toThrow(RangeError);
    expect(() => q.player.movePlaylistItem(0, 3)).toThrow(RangeError);
    await expect(q.player.playPlaylistIndex(8)).rejects.toThrow(RangeError);
  });

  it('uses the newest selection when the existing iframe has not become ready yet', async () => {
    const q = queueSetup();
    q.player.addYouTubeTrack(first);
    q.player.addYouTubeTrack(second);
    await q.player.playPlaylistIndex(0);
    await q.player.playPlaylistIndex(1);
    expect(q.raw.loadVideoById).not.toHaveBeenCalled();
    q.latest().events.onReady();
    expect(q.raw.loadVideoById).toHaveBeenCalledWith(second.videoId);
    q.metadata(second.videoId);
    q.state(1);
    expect(q.player.getSnapshot()).toMatchObject({ track: { id: 'second' }, status: 'playing' });
    expect(q.Player).toHaveBeenCalledTimes(1);
  });
});
