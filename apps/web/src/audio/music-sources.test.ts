import { afterEach, expect, it, vi } from 'vitest';
import { MusicSourceError, searchRadio } from './music-sources';

const station = {
  stationuuid: 'r1',
  name: 'VOV',
  url_resolved: 'https://radio.test/live',
  lastcheckok: 1,
  codec: 'MP3',
  votes: 100,
};
function json(raw: unknown): Response {
  return new Response(JSON.stringify(raw));
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('searches radio with HTTPS and shared playable filtering', async () => {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      json([station, { ...station, stationuuid: 'bad', url_resolved: 'http://radio.test' }]),
    );
  expect(await searchRadio('VOV', { fetchImpl })).toEqual([
    { id: 'r1', title: 'VOV', source: 'radio', streamUrl: station.url_resolved },
  ]);
  const call = fetchImpl.mock.calls[0];
  if (call === undefined) throw new Error('Missing fetch call');
  const url = new URL(String(call[0]));
  expect(url.protocol).toBe('https:');
  expect(url.searchParams.get('countrycode')).toBe('VN');
  expect(url.searchParams.get('is_https')).toBe('true');
  expect(url.pathname).toBe('/json/stations/search');
  expect(url.searchParams.get('name')).toBe('VOV');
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

it.each([searchRadio])('aborts a stalled search at 8 seconds', async (search) => {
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

it.each([searchRadio])('honors external abort without retries', async (search) => {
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

it.each([searchRadio])('never fetches for a signal already aborted', async (search) => {
  const controller = new AbortController();
  controller.abort();
  const fetchImpl = vi.fn<typeof fetch>();
  await expect(search('lofi', { signal: controller.signal, fetchImpl })).rejects.toMatchObject({
    name: 'AbortError',
  });
  expect(fetchImpl).not.toHaveBeenCalled();
});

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
