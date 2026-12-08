// Shared excludes DOM ambient types but URL is available in each target runtime.
declare const URL: {
  new (url: string): {
    protocol: string;
    hostname: string;
    pathname: string;
    searchParams: { get(name: string): string | null };
  };
};

export interface YouTubeLink {
  videoId?: string;
  playlistId?: string;
}

export function parseYouTubeLink(input: string): YouTubeLink | null {
  if (input.length > 2048) return null;
  const text = input.trim();
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const host = url.hostname;
    const mainHost = [
      'youtube.com',
      'www.youtube.com',
      'm.youtube.com',
      'music.youtube.com',
    ].includes(host);
    const embedHost = ['youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(host);
    let video: string | null = null;
    if (host === 'youtu.be') {
      video = /^\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? null;
    } else if (mainHost && url.pathname === '/watch') {
      video = url.searchParams.get('v');
    } else if (mainHost || embedHost) {
      const path = embedHost ? /^\/embed\/([^/]+)\/?$/ : /^\/(?:shorts|embed|live)\/([^/]+)\/?$/;
      video = path.exec(url.pathname)?.[1] ?? null;
      if (video === null && !(mainHost && url.pathname === '/playlist')) return null;
    } else return null;
    const playlist = url.searchParams.get('list');
    const result: YouTubeLink = {};
    if (video !== null) {
      if (!/^[A-Za-z0-9_-]{11}$/.test(video)) return null;
      result.videoId = video;
    }
    // Automatic Mix IDs are transient; retain only the independently playable video.
    if (playlist !== null && !playlist.startsWith('RD')) {
      if (!/^[A-Za-z0-9_-]{10,64}$/.test(playlist)) return null;
      result.playlistId = playlist;
    }
    return result.videoId === undefined && result.playlistId === undefined ? null : result;
  } catch {
    return null;
  }
}
