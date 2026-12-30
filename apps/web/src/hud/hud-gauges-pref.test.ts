import { afterEach, expect, it, vi } from 'vitest';
import { HUD_GAUGES_KEY, parseGaugesAlways } from './hud-prefs';

afterEach(() => vi.unstubAllGlobals());

it('is on only after a clear yes', () => {
  expect(parseGaugesAlways('{"v":1,"always":true}')).toBe(true);
  expect(parseGaugesAlways('{"v":1,"always":false}')).toBe(false);
});

it.each([
  null,
  '',
  '{',
  'null',
  'true',
  '1',
  '"true"',
  '[]',
  '{}',
  '{"always":true}',
  '{"v":2,"always":true}',
  '{"v":1}',
  '{"v":1,"always":"true"}',
  '{"v":1,"always":1}',
])('broken or missing data means off: %s', (raw) => {
  expect(parseGaugesAlways(raw)).toBe(false);
});

it('comes back after the page was closed', async () => {
  const saved = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    },
  });
  vi.resetModules();
  const first = await import('./hud-prefs');
  expect(first.getGaugesAlways()).toBe(false);
  first.setGaugesAlways(true);
  expect(first.getGaugesAlways()).toBe(true);
  expect(saved.has(HUD_GAUGES_KEY)).toBe(true);

  vi.resetModules();
  const second = await import('./hud-prefs');
  expect(second.getGaugesAlways()).toBe(true);
  second.setGaugesAlways(false);

  vi.resetModules();
  expect((await import('./hud-prefs')).getGaugesAlways()).toBe(false);
});

it('leaves the pins alone', async () => {
  const setItem = vi.fn();
  vi.stubGlobal('window', { localStorage: { getItem: () => null, setItem } });
  vi.resetModules();
  const store = await import('./hud-prefs');
  store.setGaugesAlways(true);
  expect(store.getPins()).toEqual(store.DEFAULT_PINS);
  store.resetPins();
  expect(store.getGaugesAlways()).toBe(true);
});

it('works in memory when the browser refuses to store', async () => {
  const fail = () => {
    throw new Error('Denied');
  };
  vi.stubGlobal('window', { localStorage: { getItem: fail, setItem: fail } });
  vi.resetModules();
  const store = await import('./hud-prefs');
  expect(store.getGaugesAlways()).toBe(false);
  store.setGaugesAlways(true);
  expect(store.getGaugesAlways()).toBe(true);
});
