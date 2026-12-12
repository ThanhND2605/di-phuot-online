import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_PINS, HUD_IDS, parsePins } from './hud-prefs';

afterEach(() => vi.unstubAllGlobals());
it('defaults to backpack/photo/music/chat only', () => {
  expect(parsePins(null)).toEqual(['backpack', 'photo', 'music', 'chat']);
});
it.each([
  '{',
  'null',
  '{}',
  '42',
  '"backpack"',
  '{"v":2,"pins":[]}',
  '{"v":1,"pins":false}',
  '{"v":1,"pins":[],"known":false}',
])('rejects malformed data %s', (raw) => {
  expect(parsePins(raw)).toEqual(['backpack', 'photo', 'music', 'chat']);
});
it('filters unknown/non-string ids and duplicates, preserving deliberate empty pins', () => {
  expect(parsePins('["photo", "unknown", 3, null, "photo"]')).toEqual(['photo']);
  expect(parsePins('[]')).toEqual([]);
  expect(parsePins('{"v":1,"pins":["map","bogus"]}')).toEqual(['map']);
});
it('applies defaults only to ids absent from an older catalogue', () => {
  expect(
    parsePins(JSON.stringify({ v: 1, pins: ['photo'], known: ['backpack', 'photo', 'autopilot'] })),
  ).toEqual(['photo', 'music', 'chat']);
  expect(parsePins(JSON.stringify({ v: 1, pins: [], known: HUD_IDS }))).toEqual([]);
});
it('toggles twice, persists the catalogue and resets', async () => {
  vi.resetModules();
  const setItem = vi.fn();
  vi.stubGlobal('window', { localStorage: { getItem: () => null, setItem } });
  const store = await import('./hud-prefs');
  store.togglePin('backpack');
  expect(store.getPins()).toEqual(['photo', 'music', 'chat']);
  store.togglePin('backpack');
  expect(store.getPins()).toEqual(DEFAULT_PINS);
  store.togglePin('autopilot');
  expect(store.getPins()).toEqual(['backpack', 'photo', 'music', 'chat', 'autopilot']);
  store.resetPins();
  expect(store.getPins()).toEqual(DEFAULT_PINS);
  expect(setItem).toHaveBeenLastCalledWith(
    store.HUD_PINS_KEY,
    JSON.stringify({ v: 1, pins: DEFAULT_PINS, known: HUD_IDS }),
  );
});
it.each(['access', 'methods'])('survives denied storage %s in memory', async (kind) => {
  vi.resetModules();
  const fail = () => {
    throw new Error('Denied');
  };
  vi.stubGlobal(
    'window',
    kind === 'access'
      ? {
          get localStorage() {
            return fail();
          },
        }
      : { localStorage: { getItem: fail, setItem: fail } },
  );
  const store = await import('./hud-prefs');
  expect(store.getPins()).toEqual(DEFAULT_PINS);
  store.togglePin('backpack');
  expect(store.getPins()).toEqual(['photo', 'music', 'chat']);
  store.resetPins();
  expect(store.getPins()).toEqual(DEFAULT_PINS);
});
