import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { YouTubePlayer, type YouTubeOptions } from './youtube-player';

function fakePlayer() {
  return {
    playVideo: vi.fn(),
    pauseVideo: vi.fn(),
    nextVideo: vi.fn(),
    previousVideo: vi.fn(),
    setVolume: vi.fn(),
    destroy: vi.fn(),
    getVideoData: vi.fn(() => ({ title: 'Title' })),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function loaderSetup() {
  const scripts: { src: string; onerror: (() => void) | null; remove: ReturnType<typeof vi.fn> }[] =
    [];
  const previous = vi.fn();
  const target: { YT?: unknown; onYouTubeIframeAPIReady?: () => void } = {
    onYouTubeIframeAPIReady: previous,
  };
  vi.stubGlobal('window', target);
  vi.stubGlobal('document', {
    createElement: () => ({ src: '', onerror: null, remove: vi.fn() }),
    head: { appendChild: (script: (typeof scripts)[number]) => scripts.push(script) },
  });
  return { target, previous, scripts };
}

describe('YouTube API loader', () => {
  it('shares concurrent loads, inserts one script and preserves the old callback', async () => {
    const { target, previous, scripts } = loaderSetup();
    const { loadYouTubeAPI } = await import('./youtube-player');
    const first = loadYouTubeAPI();
    expect(loadYouTubeAPI()).toBe(first);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.src).toBe('https://www.youtube.com/iframe_api');
    target.YT = { Player: vi.fn() };
    target.onYouTubeIframeAPIReady?.();
    await expect(first).resolves.toBe(target.YT);
    await expect(loadYouTubeAPI()).resolves.toBe(target.YT);
    expect(previous).toHaveBeenCalledTimes(1);
    expect(scripts).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['timeout', 'network'] as const)('rejects on %s and permits retry', async (failure) => {
    const { target, scripts } = loaderSetup();
    const { loadYouTubeAPI } = await import('./youtube-player');
    const pending = loadYouTubeAPI();
    const rejected = expect(pending).rejects.toThrow('YouTube IFrame API failed to load');
    const script = scripts[0];
    if (script === undefined) throw new Error('Missing script');
    if (failure === 'timeout') {
      vi.advanceTimersByTime(14_999);
      expect(script.remove).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
    } else script.onerror?.();
    await rejected;
    expect(script.remove).toHaveBeenCalledTimes(1);
    const retry = loadYouTubeAPI();
    expect(scripts).toHaveLength(2);
    target.YT = { Player: vi.fn() };
    target.onYouTubeIframeAPIReady?.();
    await expect(retry).resolves.toBe(target.YT);
  });
});

describe('YouTube adapter', () => {
  function setup(track: { videoId?: string; playlistId?: string } = { videoId: 'abcdefghijk' }) {
    const raw = fakePlayer();
    let options: YouTubeOptions | undefined;
    const Player = vi.fn(function (_element: HTMLElement, value: YouTubeOptions) {
      options = value;
      return raw;
    });
    const child = {};
    const host = { appendChild: vi.fn() };
    vi.stubGlobal('document', { createElement: vi.fn(() => child) });
    const callbacks = { ready: vi.fn(), state: vi.fn(), error: vi.fn() };
    const adapter = new YouTubePlayer({ Player }, host as unknown as HTMLElement, track, callbacks);
    if (options === undefined) throw new Error('Missing options');
    return { raw, options, callbacks, adapter, host, child, Player };
  }

  it.each([
    { videoId: 'abcdefghijk' },
    { videoId: 'abcdefghijk', playlistId: 'PL1234567890' },
    { playlistId: 'PL1234567890' },
  ])('uses correct embed options for %j', (track) => {
    const { options, host, child, Player } = setup(track);
    expect(host.appendChild).toHaveBeenCalledWith(child);
    expect(Player).toHaveBeenCalledWith(child, options);
    expect(options).toMatchObject({
      host: 'https://www.youtube-nocookie.com',
      width: 200,
      height: 200,
    });
    expect(options.videoId).toBe('videoId' in track ? track.videoId : undefined);
    expect(options.playerVars).toEqual({
      playsinline: 1,
      rel: 0,
      autoplay: 1,
      ...('playlistId' in track ? { list: track.playlistId } : {}),
      ...('videoId' in track ? {} : { listType: 'playlist' }),
    });
  });

  it.each([
    [1, 'playing'],
    [2, 'paused'],
    [3, 'buffering'],
    [0, 'ended'],
    [5, 'cued'],
  ] as const)('maps state %s', (data, state) => {
    const { options, callbacks } = setup();
    options.events.onStateChange({ data });
    expect(callbacks.state).toHaveBeenCalledWith(state, 'Title');
  });

  it.each([
    [2, 'media'],
    [5, 'media'],
    [100, 'notFound'],
    [101, 'embedBlocked'],
    [150, 'embedBlocked'],
    [153, 'media'],
  ] as const)('maps error %s', (data, error) => {
    const { options, callbacks } = setup();
    options.events.onError({ data });
    expect(callbacks.error).toHaveBeenCalledWith(error);
  });

  it('delegates controls and ignores callbacks and metadata after destroy', () => {
    const { adapter, raw, options, callbacks } = setup();
    options.events.onReady();
    expect(callbacks.ready).toHaveBeenCalledTimes(1);
    adapter.play();
    adapter.pause();
    adapter.next();
    adapter.previous();
    adapter.setVolume(0.37);
    expect(raw.playVideo).toHaveBeenCalledTimes(1);
    expect(raw.pauseVideo).toHaveBeenCalledTimes(1);
    expect(raw.nextVideo).toHaveBeenCalledTimes(1);
    expect(raw.previousVideo).toHaveBeenCalledTimes(1);
    expect(raw.setVolume).toHaveBeenCalledWith(37);
    options.events.onStateChange({ data: -1 });
    adapter.destroy();
    options.events.onReady();
    options.events.onStateChange({ data: 1 });
    options.events.onError({ data: 100 });
    expect(raw.destroy).toHaveBeenCalledTimes(1);
    expect(raw.getVideoData).not.toHaveBeenCalled();
    expect(callbacks.ready).toHaveBeenCalledTimes(1);
    expect(callbacks.state).not.toHaveBeenCalled();
    expect(callbacks.error).not.toHaveBeenCalled();
  });
});

it('defers volume and playback commands until the iframe is ready', () => {
  const raw = fakePlayer();
  let options: YouTubeOptions | undefined;
  const Player = vi.fn(function (_child: HTMLElement, value: YouTubeOptions) {
    options = value;
    return raw;
  });
  vi.stubGlobal('document', { createElement: () => ({}) });
  const adapter = new YouTubePlayer(
    { Player },
    { appendChild: vi.fn() } as unknown as HTMLElement,
    { videoId: 'abcdefghijk' },
    { ready: () => adapter.play(), state: vi.fn(), error: vi.fn() },
  );
  adapter.setVolume(0.37);
  adapter.play();
  adapter.pause();
  expect(raw.setVolume).not.toHaveBeenCalled();
  expect(raw.playVideo).not.toHaveBeenCalled();
  expect(raw.pauseVideo).not.toHaveBeenCalled();
  if (options === undefined) throw new Error('Missing options');
  options.events.onReady();
  expect(raw.setVolume).toHaveBeenCalledWith(37);
  expect(raw.playVideo).toHaveBeenCalledTimes(1);
  adapter.destroy();
});

it('reuses the iframe, defers loads until ready and filters events from the previous load', () => {
  let id = 'abcdefghijk';
  let position = 0;
  const raw = {
    ...fakePlayer(),
    getVideoData: () => ({ title: id, video_id: id }),
    loadVideoById: vi.fn(),
    loadPlaylist: vi.fn(),
    getPlaylist: () => ['abcdefghijk', 'lmnopqrstuv'],
    getPlaylistIndex: () => position,
  };
  let options: YouTubeOptions | undefined;
  const Player = vi.fn(function (_child: HTMLElement, value: YouTubeOptions) {
    options = value;
    return raw;
  });
  vi.stubGlobal('document', { createElement: () => ({}) });
  const original = { ready: vi.fn(), state: vi.fn(), error: vi.fn() };
  const current = { ready: vi.fn(), state: vi.fn(), error: vi.fn() };
  const adapter = new YouTubePlayer(
    { Player },
    { appendChild: vi.fn() } as unknown as HTMLElement,
    { videoId: id },
    original,
  );
  adapter.load({ videoId: 'lmnopqrstuv' }, current);
  expect(raw.loadVideoById).not.toHaveBeenCalled();
  if (options === undefined) throw new Error('Missing iframe options');
  options.events.onReady();
  expect(raw.loadVideoById).toHaveBeenCalledWith('lmnopqrstuv');
  expect(original.ready).not.toHaveBeenCalled();
  expect(current.ready).toHaveBeenCalledTimes(1);
  options.events.onStateChange({ data: 1 });
  options.events.onError({ data: 150 });
  expect(current.state).not.toHaveBeenCalled();
  expect(current.error).not.toHaveBeenCalled();
  options.events.onStateChange({ data: -1 });
  options.events.onStateChange({ data: 0 });
  expect(current.state).not.toHaveBeenCalled();
  id = 'lmnopqrstuv';
  options.events.onStateChange({ data: 1 });
  expect(current.state).toHaveBeenCalledWith('playing', id);
  adapter.load({ playlistId: 'PL1234567890' }, current);
  expect(raw.loadPlaylist).toHaveBeenCalledWith({ list: 'PL1234567890', listType: 'playlist' });
  // Shared IDs in two playlists must not make the preceding load's event current.
  options.events.onStateChange({ data: 1 });
  expect(current.state).toHaveBeenCalledTimes(1);
  options.events.onStateChange({ data: -1 });
  options.events.onStateChange({ data: 1 });
  position = 1;
  expect(adapter.getPlaylist()).toEqual(['abcdefghijk', 'lmnopqrstuv']);
  expect(adapter.getPlaylistIndex()).toBe(1);
  expect(Player).toHaveBeenCalledTimes(1);
  expect(raw.destroy).not.toHaveBeenCalled();
  adapter.destroy();
});

it.each(['video', 'playlist'] as const)(
  'isolates late B events during A → B → C for a %s selection',
  async (kind) => {
    const { MusicPlayer } = await import('./music-player');
    let id = 'abcdefghijk';
    let list = 'PLaaaaaaaaaa';
    let ids = [id];
    const raw = {
      ...fakePlayer(),
      loadVideoById: vi.fn(),
      loadPlaylist: vi.fn(),
      getVideoData: () => ({ title: `Title ${id}`, video_id: id }),
      getVideoUrl: () => `https://www.youtube.com/watch?v=${id}&list=${list}`,
      getPlaylist: () => ids,
      getPlaylistIndex: () => 0,
    };
    let options: YouTubeOptions | undefined;
    const Player = vi.fn(function (_child: HTMLElement, value: YouTubeOptions) {
      options = value;
      return raw;
    });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
    vi.stubGlobal('window', { YT: { Player } });
    vi.stubGlobal('document', { createElement: () => ({}) });
    const player = new MusicPlayer();
    player.attachYouTubeHost({
      appendChild: vi.fn(),
      replaceChildren: vi.fn(),
    } as unknown as HTMLElement);
    const tracks = [
      { id: 'A', videoId: 'abcdefghijk', playlistId: 'PLaaaaaaaaaa' },
      { id: 'B', videoId: 'lmnopqrstuv', playlistId: 'PLbbbbbbbbbb' },
      { id: 'C', videoId: '12345678901', playlistId: 'PLcccccccccc' },
    ];
    for (const track of tracks) {
      player.addYouTubeTrack({
        source: 'youtube',
        id: track.id,
        title: track.id,
        ...(kind === 'playlist' ? { playlistId: track.playlistId } : { videoId: track.videoId }),
      });
    }
    await player.playPlaylistIndex(0);
    if (options === undefined) throw new Error('Missing iframe options');
    const events = options.events;
    events.onReady();
    events.onStateChange({ data: 1 });
    await player.playPlaylistIndex(1);
    await player.playPlaylistIndex(2);
    const snapshot = player.getSnapshot();
    expect(snapshot).toMatchObject({ status: 'loading', track: { id: 'C', title: 'C' } });
    expect(vi.getTimerCount()).toBe(1);
    id = 'lmnopqrstuv';
    list = 'PLbbbbbbbbbb';
    // B and C may share videos: membership alone cannot identify the requested list.
    ids = [id, '12345678901'];
    for (const data of [-1, 1, 0]) {
      events.onStateChange({ data });
      expect(player.getSnapshot()).toBe(snapshot);
      expect(vi.getTimerCount()).toBe(1);
    }
    events.onError({ data: 150 });
    expect(player.getSnapshot()).toBe(snapshot);
    vi.advanceTimersByTime(14_999);
    expect(player.getSnapshot()).toBe(snapshot);
    vi.advanceTimersByTime(1);
    expect(player.getSnapshot()).toMatchObject({ status: 'error', error: 'blocked' });
    // The iframe play button can recover after the genuine startup deadline.
    list = 'PLcccccccccc';
    if (kind === 'video') id = '12345678901';
    ids = [id, '12345678901'];
    events.onStateChange({ data: -1 });
    events.onStateChange({ data: 1 });
    expect(player.getSnapshot()).toMatchObject({
      status: 'playing',
      track: { id: 'C', title: `Title ${id}` },
    });
    const playing = player.getSnapshot();
    id = 'lmnopqrstuv';
    list = 'PLbbbbbbbbbb';
    for (const data of [-1, 1, 0]) events.onStateChange({ data });
    expect(player.getSnapshot()).toBe(playing);
    expect(Player).toHaveBeenCalledTimes(1);
    expect(raw.destroy).not.toHaveBeenCalled();
    player.dispose();
  },
);
