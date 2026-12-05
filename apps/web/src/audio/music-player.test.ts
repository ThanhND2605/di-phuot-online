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
  source: 'jamendo',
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

  it('revokes file URLs on replacement, stop and dispose without uploading', async () => {
    const create = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValueOnce('blob:first')
      .mockReturnValueOnce('blob:second')
      .mockReturnValueOnce('blob:third');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const { player, audio } = setup();
    const file = new File(['music'], 'local.mp3', { type: 'audio/mpeg' });
    await player.playFile(file);
    expect(create).toHaveBeenCalledWith(file);
    expect(player.getSnapshot().track).toMatchObject({
      source: 'file',
      title: 'local.mp3',
      streamUrl: 'blob:first',
    });
    await player.playFile(file);
    expect(revoke).toHaveBeenCalledWith('blob:first');
    await player.playQueue([radio]);
    expect(revoke).toHaveBeenCalledWith('blob:second');
    await player.playFile(file);
    player.dispose();
    player.dispose();
    expect(revoke.mock.calls).toEqual([['blob:first'], ['blob:second'], ['blob:third']]);
    expect(audio.src).toBe('');
    audio.dispatchEvent(new Event('error'));
    audio.dispatchEvent(new Event('ended'));
    await player.playFile(file);
    await player.resume();
    expect(create).toHaveBeenCalledTimes(3);
    expect(player.getSnapshot().status).toBe('idle');
  });

  it('releases a local file URL on stop and does not auto advance files', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:local');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const { player, audio } = setup();
    await player.playFile(new File(['music'], 'local.mp3'));
    audio.dispatchEvent(new Event('ended'));
    expect(player.getSnapshot()).toMatchObject({ status: 'paused', index: 0 });
    expect(audio.play).toHaveBeenCalledTimes(1);
    player.stop();
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:local');
    expect(player.getSnapshot()).toMatchObject({ status: 'idle', track: null });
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

  it('advances ended Jamendo songs, stops at queue end and never auto advances radio', async () => {
    const { player, audio } = setup();
    await player.playQueue([song, song2]);
    audio.dispatchEvent(new Event('ended'));
    await Promise.resolve();
    expect(player.getSnapshot()).toMatchObject({ index: 1, status: 'playing' });
    audio.dispatchEvent(new Event('ended'));
    expect(player.getSnapshot()).toMatchObject({ index: 1, status: 'paused' });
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
    expect(JSON.parse(storage.get('phuot.music.lastStation') ?? 'null')).toEqual(radio);
    const restored = setup();
    expect(restored.player.getSnapshot()).toMatchObject({ track: radio, status: 'idle' });
    expect(restored.factory).not.toHaveBeenCalled();
  });

  it.each([
    'broken json',
    '{}',
    JSON.stringify({ ...radio, streamUrl: 'http://unsafe.test' }),
    JSON.stringify(song),
  ])('ignores an invalid saved station %s', (value) => {
    storage.set('phuot.music.lastStation', value);
    expect(setup().player.getSnapshot().track).toBeNull();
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
