import {
  MusicTrackSchema,
  parseYouTubeLink,
  type MusicTrack,
  type MusicQueue,
  createQueue,
  addTrack,
  removeAt,
  moveTrack,
  playAt,
  nextIndex,
  previousIndex,
  setRepeat,
  shuffleQueue,
  parseStoredQueue,
  MAX_QUEUE,
} from '@phuot/shared';

import { loadYouTubeAPI, YouTubePlayer } from './youtube-player';

// Radio servers can keep connections open without supplying enough data to start.
const STARTUP_TIMEOUT_MS = 15_000;
// Allow brief buffering, but release streams that stop making playback progress.
const STALL_TIMEOUT_MS = 20_000;

export interface MusicSnapshot {
  readonly playlist: MusicQueue;
  readonly track: Readonly<MusicTrack> | null;
  readonly status: 'idle' | 'loading' | 'playing' | 'paused' | 'error';
  readonly error?: 'blocked' | 'media' | 'unsupported' | 'embedBlocked' | 'notFound';
  readonly volume: number;
  readonly queue: readonly Readonly<MusicTrack>[];
  readonly index: number;
}

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Playback remains available when storage is disabled or full.
  }
}

export class MusicPlayer {
  private youtube: YouTubePlayer | undefined;
  private youtubeWantsPlayback = false;
  private youtubeHost: HTMLElement | null = null;
  private audio: HTMLAudioElement | undefined;
  private listeners = new Set<() => void>();
  private snapshot: MusicSnapshot;
  private generation = 0;
  private disposed = false;
  private startupTimer: ReturnType<typeof setTimeout> | undefined;
  private stallTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly audioFactory: () => HTMLAudioElement;

  constructor(audioFactory: () => HTMLAudioElement = () => new Audio()) {
    this.audioFactory = audioFactory;
    const stored = readStored('phuot.music.volume');
    const volume = stored === null || stored.trim() === '' ? NaN : Number(stored);
    let station: MusicTrack | null = null;
    try {
      const parsed = MusicTrackSchema.safeParse(
        JSON.parse(readStored('phuot.music.lastStation') ?? 'null'),
      );
      if (parsed.success && parsed.data.source === 'radio') station = parsed.data;
    } catch {
      // Ignore corrupt persisted stations.
    }
    let playlist = createQueue();
    try {
      playlist = parseStoredQueue(JSON.parse(readStored('phuot.music.playlist') ?? 'null'));
    } catch {
      // Invalid JSON is equivalent to an empty saved playlist.
    }
    const track = station === null ? null : Object.freeze(station);
    this.snapshot = Object.freeze({
      playlist: this.freezePlaylist(playlist),
      track,
      status: 'idle',
      volume: Number.isFinite(volume) && volume >= 0 && volume <= 1 ? volume : 0.6,
      queue: Object.freeze(track === null ? [] : [track]),
      index: track === null ? -1 : 0,
    });
  }

  getSnapshot = (): MusicSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(patch: Partial<MusicSnapshot>): void {
    this.snapshot = Object.freeze({ ...this.snapshot, error: undefined, ...patch });
    this.listeners.forEach((listener) => listener());
  }

  private freezePlaylist(queue: MusicQueue): MusicQueue {
    queue.items.forEach(Object.freeze);
    Object.freeze(queue.items);
    return Object.freeze(queue);
  }

  private savePlaylist(playlist: MusicQueue): void {
    const frozen = this.freezePlaylist(playlist);
    writeStored('phuot.music.playlist', JSON.stringify(frozen));
    const active = this.snapshot.track?.source === 'youtube';
    this.update({
      playlist: frozen,
      ...(active
        ? {
            track: frozen.items[frozen.current] ?? null,
            queue: frozen.items,
            index: frozen.current,
          }
        : {}),
    });
  }

  addYouTubeTrack(
    track: Extract<MusicTrack, { source: 'youtube' }>,
    options: { next?: boolean; play?: boolean } = {},
  ): boolean {
    if (this.disposed) return false;
    const parsed = MusicTrackSchema.safeParse(track);
    if (!parsed.success || parsed.data.source !== 'youtube') return false;
    const queue = this.snapshot.playlist;
    const duplicate = queue.items.findIndex((item) => item.id === parsed.data.id);
    if (duplicate === -1 && queue.items.length >= MAX_QUEUE) return false;
    this.savePlaylist(addTrack(queue, parsed.data, options));
    if (options.play) {
      void this.playPlaylistIndex(
        this.snapshot.playlist.items.findIndex((item) => item.id === parsed.data.id),
      );
    }
    return true;
  }

  addYouTubeLink(text: string, options: { next?: boolean; play?: boolean } = {}): boolean {
    const link = parseYouTubeLink(text);
    if (link === null) return false;
    return this.addYouTubeTrack(
      {
        source: 'youtube',
        id: `youtube:${link.videoId ?? ''}:${link.playlistId ?? ''}`,
        title: 'YouTube',
        ...link,
      },
      options,
    );
  }

  removeFromPlaylist(index: number): void {
    if (this.disposed) return;
    const active =
      this.snapshot.track?.source === 'youtube' && index === this.snapshot.playlist.current;
    const playing = this.youtubeWantsPlayback;
    const playlist = removeAt(this.snapshot.playlist, index);
    if (active && !playing) this.release();
    this.savePlaylist(playlist);
    if (active) {
      if (playlist.current !== -1) {
        if (playing) void this.playPlaylistIndex(playlist.current);
        else this.update({ status: 'paused' });
      } else this.stop();
    }
  }

  movePlaylistItem(from: number, to: number): void {
    if (!this.disposed) this.savePlaylist(moveTrack(this.snapshot.playlist, from, to));
  }

  async playPlaylistIndex(index: number): Promise<void> {
    if (this.disposed) return;
    const playlist = playAt(this.snapshot.playlist, index);
    const track = playlist.items[index];
    if (track === undefined) throw new RangeError('Missing playlist item');
    // Invalidate pending radio/API work while retaining the existing iframe.
    this.generation++;
    this.clearTimers();
    this.audio?.pause();
    if (this.audio !== undefined) {
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.savePlaylist(playlist);
    this.update({ track, queue: playlist.items, index, status: 'loading' });
    await this.startYouTube(true);
  }

  setPlaylistRepeat(on: boolean): void {
    if (!this.disposed) this.savePlaylist(setRepeat(this.snapshot.playlist, on));
  }

  shufflePlaylist(): void {
    if (!this.disposed) this.savePlaylist(shuffleQueue(this.snapshot.playlist, Math.random));
  }

  private onError = (): void => {
    if (this.snapshot.track?.source !== 'radio') return;
    this.release();
    this.update({ status: 'error', error: 'media' });
  };

  private clearTimers(): void {
    clearTimeout(this.startupTimer);
    clearTimeout(this.stallTimer);
    this.startupTimer = undefined;
    this.stallTimer = undefined;
  }

  private onStalled = (): void => {
    if (this.snapshot.track?.source !== 'radio') return;
    if (this.snapshot.status !== 'playing' || this.stallTimer !== undefined) return;
    const generation = this.generation;
    this.stallTimer = setTimeout(() => {
      if (generation === this.generation) this.onError();
    }, STALL_TIMEOUT_MS);
  };

  private onProgress = (): void => {
    clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
  };

  private onEnded = (): void => {
    if (this.snapshot.track?.source !== 'radio') return;
    this.generation++;
    this.clearTimers();
    this.update({ status: 'paused' });
  };

  private getAudio(): HTMLAudioElement {
    if (this.audio === undefined) {
      this.audio = this.audioFactory();
      this.audio.volume = this.snapshot.volume;
      this.audio.addEventListener('error', this.onError);
      this.audio.addEventListener('ended', this.onEnded);
      this.audio.addEventListener('stalled', this.onStalled);
      this.audio.addEventListener('waiting', this.onStalled);
      this.audio.addEventListener('playing', this.onProgress);
      this.audio.addEventListener('timeupdate', this.onProgress);
    }
    return this.audio;
  }

  private release(): void {
    this.generation++;
    this.clearTimers();
    this.youtubeWantsPlayback = false;
    const youtube = this.youtube;
    this.youtube = undefined;
    youtube?.destroy();
    this.youtubeHost?.replaceChildren();
    if (this.audio !== undefined) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    }
  }

  private async start(): Promise<void> {
    if (this.disposed || this.snapshot.track === null) return;
    if (this.snapshot.track.source === 'youtube') return this.startYouTube();
    this.clearTimers();
    const generation = ++this.generation;
    this.update({ status: 'loading' });
    try {
      const audio = this.getAudio();
      if (audio.getAttribute('src') !== this.snapshot.track.streamUrl) {
        audio.src = this.snapshot.track.streamUrl;
      }
      this.startupTimer = setTimeout(() => {
        if (generation === this.generation) this.onError();
      }, STARTUP_TIMEOUT_MS);
      await audio.play();
      if (generation === this.generation) {
        this.clearTimers();
        this.update({ status: 'playing' });
      }
    } catch (error) {
      if (generation !== this.generation) return;
      this.clearTimers();
      const name = error instanceof Error ? error.name : '';
      this.update({
        status: 'error',
        error: name === 'NotSupportedError' ? 'unsupported' : 'blocked',
      });
    }
  }

  attachYouTubeHost(host: HTMLElement | null): void {
    if (this.disposed || this.youtubeHost === host) return;
    if (this.snapshot.track?.source === 'youtube' && this.youtubeHost !== null) this.stop();
    this.youtubeHost = host;
  }

  playYouTubeLink(text: string): boolean {
    return this.addYouTubeLink(text, { play: true });
  }

  private armYouTubeStartup(generation: number): void {
    this.clearTimers();
    this.startupTimer = setTimeout(() => {
      if (generation !== this.generation) return;
      // Keep the visible iframe so its own play button can recover from autoplay blocking.
      this.clearTimers();
      this.update({ status: 'error', error: 'blocked' });
    }, STARTUP_TIMEOUT_MS);
  }

  private async startYouTube(load = false): Promise<void> {
    const track = this.snapshot.track;
    if (track?.source !== 'youtube') return;
    if (this.youtubeHost === null) {
      this.update({ status: 'error', error: 'unsupported' });
      return;
    }
    this.youtubeWantsPlayback = true;
    this.update({ status: 'loading' });
    if (this.youtube !== undefined && !load) {
      this.armYouTubeStartup(this.generation);
      this.youtube.play();
      return;
    }
    const generation = ++this.generation;
    const current = () => generation === this.generation && !this.disposed;
    let ready = this.youtube !== undefined;
    const callbacks = {
      ready: () => {
        if (!current()) return;
        ready = true;
        this.youtube?.setVolume(this.snapshot.volume);
        if (!this.youtubeWantsPlayback) this.youtube?.pause();
        else this.youtube?.play();
      },
      state: (state: import('./youtube-player').YouTubeState, title: string) => {
        if (!current()) return;
        if (state === 'ended' && this.youtubeWantsPlayback) {
          if (track.playlistId !== undefined && !this.atYouTubeBoundary('last')) return;
          const next = nextIndex(this.snapshot.playlist);
          if (next !== null) {
            void this.playPlaylistIndex(next);
            return;
          }
          this.youtubeWantsPlayback = false;
        }
        if (ready && state === 'playing') this.youtubeWantsPlayback = true;
        if (ready && state === 'paused') this.youtubeWantsPlayback = false;
        const status = !this.youtubeWantsPlayback
          ? 'paused'
          : state === 'playing'
            ? 'playing'
            : state === 'paused' || state === 'ended'
              ? 'paused'
              : state === 'buffering'
                ? 'loading'
                : this.snapshot.status;
        if (state === 'playing' || state === 'ended') this.clearTimers();
        if (title !== '') {
          const playlist = this.snapshot.playlist;
          this.savePlaylist({
            ...playlist,
            items: playlist.items.map((item, index) =>
              index === playlist.current ? { ...item, title } : item,
            ),
          });
        }
        this.update({ status });
      },
      error: (error: import('./youtube-player').YouTubeError) => {
        if (!current()) return;
        this.release();
        this.update({ status: 'error', error });
      },
    };
    if (this.youtube !== undefined) {
      this.armYouTubeStartup(generation);
      this.youtube.load(track, callbacks);
      return;
    }
    try {
      const api = await loadYouTubeAPI();
      if (!current() || this.youtubeHost === null) return;
      this.armYouTubeStartup(generation);
      this.youtube = new YouTubePlayer(api, this.youtubeHost, track, callbacks);
    } catch {
      if (!current()) return;
      this.release();
      this.update({ status: 'error', error: 'media' });
    }
  }

  async playQueue(tracks: readonly MusicTrack[], index = 0): Promise<void> {
    if (this.disposed) return;
    if (tracks.length === 0) {
      this.stop();
      return;
    }
    if (!Number.isInteger(index) || index < 0 || index >= tracks.length) {
      throw new RangeError('Music queue index is out of range');
    }
    const queue = Object.freeze(
      tracks.map((track) => Object.freeze(MusicTrackSchema.parse(track))),
    );
    const track = queue[index];
    if (track === undefined) throw new Error('Missing music track');
    this.release();
    if (track.source === 'youtube') {
      let playlist = { ...createQueue(), repeat: this.snapshot.playlist.repeat };
      for (const item of queue) {
        if (item.source === 'youtube' && playlist.items.length < MAX_QUEUE)
          playlist = addTrack(playlist, item);
      }
      const selected = playlist.items.findIndex((item) => item.id === track.id);
      this.savePlaylist(playAt(playlist, selected));
    }
    this.update({ track, queue, index, status: 'loading' });
    if (track.source === 'radio') writeStored('phuot.music.lastStation', JSON.stringify(track));
    await this.start();
  }

  pause(): void {
    if (this.disposed || this.snapshot.track === null) return;
    if (this.youtube === undefined) this.generation++;
    this.clearTimers();
    this.youtubeWantsPlayback = false;
    this.youtube?.pause();
    this.audio?.pause();
    this.update({ status: 'paused' });
  }

  resume(): Promise<void> {
    return this.start();
  }

  stop(): void {
    this.release();
    this.update({ track: null, queue: Object.freeze([]), index: -1, status: 'idle' });
  }

  private atYouTubeBoundary(edge: 'first' | 'last'): boolean {
    const items = this.youtube?.getPlaylist();
    const index = this.youtube?.getPlaylistIndex();
    // Metadata can be absent while a remote playlist is loading; do not skip it.
    if (items === undefined || items.length === 0 || index === undefined || index < 0) return false;
    return index === (edge === 'first' ? 0 : items.length - 1);
  }

  next(): Promise<void> {
    if (this.snapshot.track?.source === 'youtube') {
      if (this.snapshot.track.playlistId !== undefined && !this.atYouTubeBoundary('last')) {
        this.youtube?.next();
        return Promise.resolve();
      }
      const index = nextIndex(this.snapshot.playlist);
      return index === null ? Promise.resolve() : this.playPlaylistIndex(index);
    }
    const { queue, index } = this.snapshot;
    if (index + 1 >= queue.length) return Promise.resolve();
    return this.playQueue(queue, index + 1);
  }

  previous(): Promise<void> {
    if (this.snapshot.track?.source === 'youtube') {
      if (this.snapshot.track.playlistId !== undefined && !this.atYouTubeBoundary('first')) {
        this.youtube?.previous();
        return Promise.resolve();
      }
      const index = previousIndex(this.snapshot.playlist);
      return index === null || index === this.snapshot.playlist.current
        ? Promise.resolve()
        : this.playPlaylistIndex(index);
    }
    const { queue, index } = this.snapshot;
    if (index <= 0) return Promise.resolve();
    return this.playQueue(queue, index - 1);
  }

  setVolume(value: number): void {
    if (this.disposed) return;
    const volume = Number.isNaN(value) ? 0.6 : Math.min(1, Math.max(0, value));
    if (this.audio !== undefined) this.audio.volume = volume;
    this.youtube?.setVolume(volume);
    writeStored('phuot.music.volume', String(volume));
    this.update({ volume });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.audio?.removeEventListener('error', this.onError);
    this.audio?.removeEventListener('ended', this.onEnded);
    this.audio?.removeEventListener('stalled', this.onStalled);
    this.audio?.removeEventListener('waiting', this.onStalled);
    this.audio?.removeEventListener('playing', this.onProgress);
    this.audio?.removeEventListener('timeupdate', this.onProgress);
    this.stop();
    this.listeners.clear();
  }
}

export const musicPlayer = new MusicPlayer();
