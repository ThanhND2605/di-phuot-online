import { afterEach, expect, it, vi } from 'vitest';
import { fetchWeather } from './weather';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it('requests the fixed forecast location and parses the response', async () => {
  const forecast = {
    hourly: { time: ['2026-11-11T07:00'], precipitation: [1], weather_code: [61] },
  };
  const request = vi.fn().mockResolvedValue(new Response(JSON.stringify(forecast)));
  vi.stubGlobal('fetch', request);
  expect(await fetchWeather()).toEqual(forecast);
  const url = new URL(request.mock.calls[0]![0] as string);
  expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    latitude: '23.05',
    longitude: '105.25',
    hourly: 'precipitation,weather_code',
    timezone: 'Asia/Bangkok',
    forecast_days: '3',
  });
});
it.each([
  new Response('Unavailable', { status: 503 }),
  new Response('not JSON'),
  new Response(
    JSON.stringify({
      hourly: { time: ['2026-11-11T07:00'], precipitation: [], weather_code: [61] },
    }),
  ),
])('falls back for unsuccessful or invalid responses', async (response) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  expect(await fetchWeather()).toBeNull();
});
it('aborts an unresponsive request after five seconds and falls back', async () => {
  vi.useFakeTimers();
  let signal: AbortSignal | null | undefined;
  vi.stubGlobal(
    'fetch',
    (_url: string, options: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        signal = options.signal;
        signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      }),
  );
  const result = fetchWeather();
  await vi.advanceTimersByTimeAsync(4999);
  expect(signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(signal?.aborted).toBe(true);
  expect(await result).toBeNull();
});
