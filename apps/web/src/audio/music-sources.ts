import {
  JamendoError,
  jamendoSearchUrl,
  parseJamendoTracks,
  pickPlayableStations,
  radioSearchPath,
  type MusicTrack,
} from '@phuot/shared';

export class MusicSourceError extends Error {
  readonly kind: 'notConfigured' | 'network' | 'timeout' | 'badResponse' | 'api';

  constructor(kind: MusicSourceError['kind'], message: string) {
    super(message);
    this.kind = kind;
    this.name = 'MusicSourceError';
  }
}

export interface MusicSearchOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

// Browser clients cannot do DNS SRV discovery. Keep HTTPS fallback mirrors and
// randomize the starting server, then retry others as recommended by
// https://api.radio-browser.info/ . Do not set the browser-controlled User-Agent.
const RADIO_MIRRORS = ['https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info'];

async function withDeadline<T>(
  options: MusicSearchOptions,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const abort = (): void => controller.abort(options.signal?.reason);
  options.signal?.addEventListener('abort', abort, { once: true });
  if (options.signal?.aborted) abort();
  const timer = setTimeout(
    () =>
      controller.abort(new MusicSourceError('timeout', 'Music search timed out after 8 seconds')),
    8000,
  );
  let onAbort: (() => void) | undefined;
  try {
    const cancelled = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(controller.signal.reason);
      controller.signal.addEventListener('abort', onAbort, { once: true });
      if (controller.signal.aborted) onAbort();
    });
    if (controller.signal.aborted) return await cancelled;
    return await Promise.race([run(controller.signal), cancelled]);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
    if (onAbort !== undefined) controller.signal.removeEventListener('abort', onAbort);
  }
}

async function requestTracks(
  url: string,
  signal: AbortSignal,
  fetchImpl: typeof fetch,
  parse: (raw: unknown) => MusicTrack[],
): Promise<MusicTrack[]> {
  let response: Response;
  try {
    response = await fetchImpl(url, { signal });
  } catch {
    if (signal.aborted) throw signal.reason;
    throw new MusicSourceError('network', 'Music service could not be reached');
  }
  if (!response.ok) throw new MusicSourceError('network', `Music service HTTP ${response.status}`);
  try {
    const raw: unknown = await response.json();
    return parse(raw);
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (error instanceof JamendoError) throw new MusicSourceError('api', error.message);
    throw new MusicSourceError('badResponse', 'Invalid music service response');
  }
}

export function searchRadio(
  query: string,
  options: MusicSearchOptions = {},
): Promise<MusicTrack[]> {
  return withDeadline(options, async (signal) => {
    const start = Math.floor(Math.random() * RADIO_MIRRORS.length);
    let lastError: unknown = new MusicSourceError('network', 'No radio mirrors available');
    for (let offset = 0; offset < RADIO_MIRRORS.length; offset++) {
      const mirror = RADIO_MIRRORS[(start + offset) % RADIO_MIRRORS.length];
      if (mirror === undefined) throw new Error('Missing radio mirror');
      if (signal.aborted) throw signal.reason;
      try {
        return await requestTracks(
          mirror + radioSearchPath(query),
          signal,
          options.fetchImpl ?? fetch,
          pickPlayableStations,
        );
      } catch (error) {
        if (signal.aborted) throw signal.reason;
        lastError = error;
      }
    }
    throw lastError;
  });
}

export function searchJamendo(
  query: string,
  options: MusicSearchOptions = {},
): Promise<MusicTrack[]> {
  const clientId = import.meta.env.VITE_JAMENDO_CLIENT_ID?.trim();
  if (!clientId) {
    return Promise.reject(
      new MusicSourceError('notConfigured', 'Jamendo client_id is not configured'),
    );
  }
  return withDeadline(options, (signal) =>
    requestTracks(
      jamendoSearchUrl(clientId, query),
      signal,
      options.fetchImpl ?? fetch,
      parseJamendoTracks,
    ),
  );
}
