import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MusicSourceError, searchJamendo, searchRadio } from './music-sources';

const station = {
  stationuuid: 'r1',
  name: 'Lofi',
  url_resolved: 'https://radio.test/live',
  lastcheckok: 1,
  codec: 'MP3',
  votes: 100,
};
const envelope = {
  headers: { status: 'success', error_message: '' },
  results: [
    { id: 's1', name: 'Lofi song', artist_name: 'Artist', audio: 'https://music.test/song' },
  ],
};
function json(raw: unknown): Response {
  return new Response(JSON.stringify(raw));
}

beforeEach(() => {
  vi.stubEnv('VITE_JAMENDO_CLIENT_ID', ' public-client ');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('searches radio with HTTPS and shared playable filtering', async () => {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      json([station, { ...station, stationuuid: 'bad', url_resolved: 'http://radio.test' }]),
    );
  expect(await searchRadio('lofi', { fetchImpl })).toEqual([
    { id: 'r1', title: 'Lofi', source: 'radio', streamUrl: station.url_resolved },
  ]);
  const call = fetchImpl.mock.calls[0];
  if (call === undefined) throw new Error('Missing fetch call');
  const url = new URL(String(call[0]));
  expect(url.protocol).toBe('https:');
  expect(url.pathname).toBe('/json/stations/search');
  expect(url.searchParams.get('name')).toBe('lofi');
  expect(call[1]?.headers).toBeUndefined();
});

it('retries a different HTTPS mirror after a network error', async () => {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(new TypeError('Offline'))
    .mockResolvedValueOnce(json([station]));
  expect(await searchRadio('', { fetchImpl })).toHaveLength(1);
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  const first = fetchImpl.mock.calls[0];
  const second = fetchImpl.mock.calls[1];
  if (first === undefined || second === undefined) throw new Error('Missing mirror calls');
  expect(new URL(String(first[0])).origin).not.toBe(new URL(String(second[0])).origin);
});

it.each(['fetch', 'http'])('reports network after all mirrors fail via %s', async (mode) => {
  const fetchImpl = vi.fn<typeof fetch>();
  if (mode === 'fetch') fetchImpl.mockRejectedValue(new TypeError('Offline'));
  else fetchImpl.mockImplementation(async () => new Response('', { status: 503 }));
  const result = searchRadio('lofi', { fetchImpl });
  await expect(result).rejects.toBeInstanceOf(MusicSourceError);
  await expect(result).rejects.toMatchObject({ kind: 'network' });
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

it.each(['invalid json', '{}'])('reports invalid radio response: %s', async (raw) => {
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => new Response(raw));
  await expect(searchRadio('lofi', { fetchImpl })).rejects.toMatchObject({ kind: 'badResponse' });
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

it('recovers from invalid JSON on the first mirror', async () => {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response('bad'))
    .mockResolvedValueOnce(json([station]));
  expect(await searchRadio('lofi', { fetchImpl })).toHaveLength(1);
});

it('parses Jamendo tracks and trims the public client ID', async () => {
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json(envelope));
  expect(await searchJamendo('lofi', { fetchImpl })).toEqual([
    {
      id: 's1',
      source: 'jamendo',
      title: 'Lofi song',
      artist: 'Artist',
      streamUrl: 'https://music.test/song',
    },
  ]);
  const call = fetchImpl.mock.calls[0];
  if (call === undefined) throw new Error('Missing Jamendo call');
  const url = new URL(String(call[0]));
  expect(url.searchParams.get('client_id')).toBe('public-client');
  expect(url.searchParams.get('search')).toBe('lofi');
});

it.each([undefined, '', '  '])('does not fetch without a client ID: %s', async (id) => {
  vi.stubEnv('VITE_JAMENDO_CLIENT_ID', id);
  const fetchImpl = vi.fn<typeof fetch>();
  await expect(searchJamendo('lofi', { fetchImpl })).rejects.toMatchObject({
    kind: 'notConfigured',
  });
  expect(fetchImpl).not.toHaveBeenCalled();
});

it('maps Jamendo API errors', async () => {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      json({ headers: { status: 'failed', error_message: 'Invalid client' }, results: [] }),
    );
  await expect(searchJamendo('lofi', { fetchImpl })).rejects.toMatchObject({
    kind: 'api',
    message: 'Invalid client',
  });
});

it.each(['garbage', '{}'])('reports malformed Jamendo response %s', async (raw) => {
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(raw));
  await expect(searchJamendo('lofi', { fetchImpl })).rejects.toMatchObject({ kind: 'badResponse' });
});

it.each([searchRadio, searchJamendo])('aborts a stalled search at 8 seconds', async (search) => {
  vi.useFakeTimers();
  let signal: AbortSignal | null | undefined;
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation((_url, init) => {
    signal = init?.signal;
    return new Promise<Response>((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(signal?.reason), { once: true });
    });
  });
  const result = search('lofi', { fetchImpl });
  const assertion = expect(result).rejects.toMatchObject({ kind: 'timeout' });
  await vi.advanceTimersByTimeAsync(7999);
  expect(signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await assertion;
  expect(signal?.aborted).toBe(true);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it.each([searchRadio, searchJamendo])('honors external abort without retries', async (search) => {
  const controller = new AbortController();
  let signal: AbortSignal | null | undefined;
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation((_url, init) => {
    signal = init?.signal;
    return new Promise<Response>(() => undefined);
  });
  const result = search('lofi', { signal: controller.signal, fetchImpl });
  controller.abort();
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  expect(signal?.aborted).toBe(true);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

it.each([searchRadio, searchJamendo])(
  'never fetches for a signal already aborted',
  async (search) => {
    const controller = new AbortController();
    controller.abort();
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(search('lofi', { signal: controller.signal, fetchImpl })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  },
);

it('times out even when the JSON body stalls', async () => {
  vi.useFakeTimers();
  const response = new Response();
  vi.spyOn(response, 'json').mockImplementation(() => new Promise<unknown>(() => undefined));
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response);
  const result = searchRadio('lofi', { fetchImpl });
  const assertion = expect(result).rejects.toMatchObject({ kind: 'timeout' });
  await vi.advanceTimersByTimeAsync(8000);
  await assertion;
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});
