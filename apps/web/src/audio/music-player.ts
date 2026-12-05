import { MusicTrackSchema, type MusicTrack } from '@phuot/shared';

// Radio servers can keep connections open without supplying enough data to start.
const STARTUP_TIMEOUT_MS = 15_000;
// Allow brief buffering, but release streams that stop making playback progress.
const STALL_TIMEOUT_MS = 20_000;

export interface MusicSnapshot {
  readonly track: Readonly<MusicTrack> | null;
  readonly status: 'idle' | 'loading' | 'playing' | 'paused' | 'error';
  readonly error?: 'blocked' | 'media' | 'unsupported';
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
  private audio: HTMLAudioElement | undefined;
  private listeners = new Set<() => void>();
  private snapshot: MusicSnapshot;
  private objectUrl: string | undefined;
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
    const track = station === null ? null : Object.freeze(station);
    this.snapshot = Object.freeze({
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

  private onError = (): void => {
    if (this.snapshot.track === null) return;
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
    if (this.snapshot.track === null) return;
    if (
      this.snapshot.track.source === 'jamendo' &&
      this.snapshot.index + 1 < this.snapshot.queue.length
    ) {
      void this.next();
    } else {
      this.generation++;
      this.clearTimers();
      this.update({ status: 'paused' });
    }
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
    if (this.audio !== undefined) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    if (this.objectUrl !== undefined) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = undefined;
    }
  }

  private async start(): Promise<void> {
    if (this.disposed || this.snapshot.track === null) return;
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
    this.update({ track, queue, index, status: 'loading' });
    if (track.source === 'radio') writeStored('phuot.music.lastStation', JSON.stringify(track));
    await this.start();
  }

  async playFile(file: File): Promise<void> {
    if (this.disposed) return;
    this.release();
    const streamUrl = URL.createObjectURL(file);
    this.objectUrl = streamUrl;
    const track = Object.freeze({
      id: streamUrl,
      source: 'file' as const,
      title: file.name,
      streamUrl,
    });
    this.update({ track, queue: Object.freeze([track]), index: 0, status: 'loading' });
    await this.start();
  }

  pause(): void {
    if (this.disposed || this.snapshot.track === null) return;
    this.generation++;
    this.clearTimers();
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

  next(): Promise<void> {
    const { queue, index } = this.snapshot;
    if (index + 1 >= queue.length) return Promise.resolve();
    return this.playQueue(queue, index + 1);
  }

  previous(): Promise<void> {
    const { queue, index } = this.snapshot;
    if (index <= 0) return Promise.resolve();
    return this.playQueue(queue, index - 1);
  }

  setVolume(value: number): void {
    if (this.disposed) return;
    const volume = Number.isNaN(value) ? 0.6 : Math.min(1, Math.max(0, value));
    if (this.audio !== undefined) this.audio.volume = volume;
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
