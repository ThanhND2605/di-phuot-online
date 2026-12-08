export type YouTubeState = 'playing' | 'paused' | 'buffering' | 'ended' | 'cued';
export type YouTubeError = 'media' | 'notFound' | 'embedBlocked';

export interface YouTubePlayerAPI {
  playVideo(): void;
  pauseVideo(): void;
  nextVideo(): void;
  previousVideo(): void;
  setVolume(volume: number): void;
  getVideoData(): { title?: string };
  destroy(): void;
}

export interface YouTubeOptions {
  host: string;
  width: number;
  height: number;
  videoId?: string;
  playerVars: {
    playsinline: number;
    rel: number;
    autoplay: number;
    list?: string;
    listType?: string;
  };
  events: {
    onReady(): void;
    onStateChange(event: { data: number }): void;
    onError(event: { data: number }): void;
  };
}

export interface YouTubeAPI {
  Player: new (element: HTMLElement, options: YouTubeOptions) => YouTubePlayerAPI;
}

type YouTubeWindow = Window & {
  YT?: unknown;
  onYouTubeIframeAPIReady?: () => void;
};

function getAPI(target: YouTubeWindow): YouTubeAPI | undefined {
  const api = target.YT;
  if (
    typeof api === 'object' &&
    api !== null &&
    'Player' in api &&
    typeof api.Player === 'function'
  ) {
    return api as YouTubeAPI;
  }
  return undefined;
}

let pending: Promise<YouTubeAPI> | undefined;

export function loadYouTubeAPI(): Promise<YouTubeAPI> {
  const target: YouTubeWindow = window;
  const api = getAPI(target);
  if (api !== undefined) return Promise.resolve(api);
  if (pending !== undefined) return pending;
  pending = new Promise<YouTubeAPI>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    const previous = target.onYouTubeIframeAPIReady;
    const cleanup = () => {
      clearTimeout(timer);
      script.onerror = null;
      if (target.onYouTubeIframeAPIReady === ready) target.onYouTubeIframeAPIReady = previous;
    };
    const fail = () => {
      cleanup();
      script.remove();
      pending = undefined;
      reject(new Error('YouTube IFrame API failed to load'));
    };
    const ready = () => {
      try {
        previous?.();
      } finally {
        const loaded = getAPI(target);
        if (loaded === undefined) fail();
        else {
          cleanup();
          resolve(loaded);
        }
      }
    };
    const timer = setTimeout(fail, 15_000);
    target.onYouTubeIframeAPIReady = ready;
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return pending;
}

export class YouTubePlayer {
  private readonly player: YouTubePlayerAPI;
  private active = true;
  private ready = false;
  private volume: number | undefined;

  constructor(
    api: YouTubeAPI,
    host: HTMLElement,
    track: { videoId?: string; playlistId?: string },
    callbacks: {
      ready(): void;
      state(state: YouTubeState, title: string): void;
      error(error: YouTubeError): void;
    },
  ) {
    // YouTube replaces this child, leaving the React-owned host intact.
    const child = document.createElement('div');
    host.appendChild(child);
    this.player = new api.Player(child, {
      // Privacy-enhanced embeds and YouTube's minimum visible viewport size.
      host: 'https://www.youtube-nocookie.com',
      width: 200,
      height: 200,
      ...(track.videoId === undefined ? {} : { videoId: track.videoId }),
      playerVars: {
        playsinline: 1,
        rel: 0,
        autoplay: 1,
        ...(track.playlistId === undefined ? {} : { list: track.playlistId }),
        ...(track.videoId === undefined ? { listType: 'playlist' } : {}),
      },
      events: {
        onReady: () => {
          if (!this.active) return;
          this.ready = true;
          if (this.volume !== undefined) this.player.setVolume(this.volume);
          callbacks.ready();
        },
        onStateChange: ({ data }) => {
          if (!this.active) return;
          const states: Record<number, YouTubeState> = {
            1: 'playing',
            2: 'paused',
            3: 'buffering',
            0: 'ended',
            5: 'cued',
          };
          const state = states[data];
          if (state !== undefined)
            callbacks.state(state, this.player.getVideoData().title?.trim() ?? '');
        },
        onError: ({ data }) => {
          if (!this.active) return;
          callbacks.error(
            data === 100 ? 'notFound' : data === 101 || data === 150 ? 'embedBlocked' : 'media',
          );
        },
      },
    });
  }

  play(): void {
    if (this.ready) this.player.playVideo();
  }
  pause(): void {
    if (this.ready) this.player.pauseVideo();
  }
  next(): void {
    if (this.ready) this.player.nextVideo();
  }
  previous(): void {
    if (this.ready) this.player.previousVideo();
  }
  setVolume(volume: number): void {
    // Commands can arrive while the iframe is still handshaking.
    this.volume = Math.round(Math.min(1, Math.max(0, volume)) * 100);
    if (this.ready) this.player.setVolume(this.volume);
  }
  destroy(): void {
    this.active = false;
    if (this.ready) this.player.pauseVideo();
    this.player.destroy();
  }
}
