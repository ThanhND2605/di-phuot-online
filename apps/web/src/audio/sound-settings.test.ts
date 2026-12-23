import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_SOUND_SETTINGS } from '@phuot/shared';
import { SoundSettingsStore } from './sound-settings';

afterEach(() => vi.unstubAllGlobals());

it.each(['{broken', 'null', '[]', '"bad"'])('recovers corrupt or invalid storage: %s', (stored) => {
  const store = new SoundSettingsStore(() => ({ getItem: () => stored, setItem: vi.fn() }));
  expect(store.getSnapshot()).toEqual(DEFAULT_SOUND_SETTINGS);
});

it('parses saved fields, clamps updates, persists JSON and publishes stable immutable snapshots', () => {
  const setItem = vi.fn();
  const store = new SoundSettingsStore(() => ({
    getItem: () => '{"world":2,"effects":0.24}',
    setItem,
  }));
  const before = store.getSnapshot();
  expect(before).toEqual({ world: 1, effects: 0.24 });
  expect(store.getSnapshot()).toBe(before);
  expect(Object.isFrozen(before)).toBe(true);
  const listener = vi.fn();
  const unsubscribe = store.subscribe(listener);
  store.setVolume('world', -1);
  expect(before.world).toBe(1);
  expect(store.getSnapshot()).toEqual({ world: 0, effects: 0.24 });
  expect(setItem).toHaveBeenLastCalledWith('phuot.sound.settings', '{"world":0,"effects":0.24}');
  store.setVolume('world', 0);
  expect(listener).toHaveBeenCalledTimes(1);
  unsubscribe();
  store.setVolume('effects', 0.9);
  expect(listener).toHaveBeenCalledTimes(1);
});

it('survives throwing storage getters and writes while still notifying audio subscribers', () => {
  const store = new SoundSettingsStore(() => {
    throw new Error('Storage disabled');
  });
  expect(store.getSnapshot()).toEqual(DEFAULT_SOUND_SETTINGS);
  const listener = vi.fn();
  store.subscribe(listener);
  expect(() => store.setVolume('world', 0.4)).not.toThrow();
  expect(store.getSnapshot().world).toBe(0.4);
  expect(listener).toHaveBeenCalledOnce();
});

it('reads the browser key and recovers a malformed individual field', () => {
  const getItem = vi.fn(() => '{"world":0.3,"effects":"bad"}');
  const setItem = vi.fn();
  vi.stubGlobal('localStorage', { getItem, setItem });
  const store = new SoundSettingsStore();
  expect(getItem).toHaveBeenCalledWith('phuot.sound.settings');
  expect(store.getSnapshot()).toEqual({ world: 0.3, effects: DEFAULT_SOUND_SETTINGS.effects });
  store.setVolume('effects', 0.45);
  expect(setItem).toHaveBeenCalledWith('phuot.sound.settings', '{"world":0.3,"effects":0.45}');
});
