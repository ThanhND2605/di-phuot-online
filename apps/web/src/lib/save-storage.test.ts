import { afterEach, expect, it, vi } from 'vitest';
import {
  createInitialState,
  initEventState,
  initTripStats,
  SAVE_VERSION,
  type SaveGame,
} from '@phuot/shared';
import { difficulties } from '@phuot/content';
import { clearSave, loadSave, SAVE_KEY, writeSave } from './save-storage';

const save: SaveGame = {
  version: SAVE_VERSION,
  savedAt: 123,
  tripId: 'test-trip',
  seed: 1,
  difficultyId: 'phuot',
  bikeId: 'wave',
  realWeather: false,
  sim: createInitialState(difficulties.phuot, 1, 6),
  ride: { distM: 123, lateralM: -1 },
  inventory: { water: 1 },
  eventState: initEventState(1),
  pendingEventIds: [],
  stats: initTripStats(360),
};
function storage() {
  const entries = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
    removeItem: (key: string) => {
      entries.delete(key);
    },
  };
  vi.stubGlobal('window', { localStorage });
  return localStorage;
}
afterEach(() => vi.unstubAllGlobals());
it.each([undefined, {}])('handles missing window or localStorage (%s)', (value) => {
  vi.stubGlobal('window', value);
  expect(loadSave()).toEqual({ ok: false, reason: 'empty' });
  expect(writeSave(save)).toBe(false);
  expect(clearSave()).toBe(false);
});
it('catches a denied localStorage getter', () => {
  vi.stubGlobal('window', {
    get localStorage() {
      throw new Error('Denied');
    },
  });
  expect(loadSave()).toEqual({ ok: false, reason: 'empty' });
  expect(writeSave(save)).toBe(false);
  expect(clearSave()).toBe(false);
});
it('returns false for quota errors', () => {
  const local = storage();
  vi.spyOn(local, 'setItem').mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  expect(writeSave(save)).toBe(false);
});
it('retains malformed data', () => {
  const local = storage();
  local.setItem(SAVE_KEY, '{broken');
  expect(loadSave()).toEqual({ ok: false, reason: 'malformed' });
  expect(local.getItem(SAVE_KEY)).toBe('{broken');
});
it('round trips a save and removes only the save key', () => {
  const local = storage();
  local.setItem('other', 'keep');
  expect(writeSave(save)).toBe(true);
  expect(loadSave()).toEqual({ ok: true, save });
  expect(clearSave()).toBe(true);
  expect(local.getItem(SAVE_KEY)).toBeNull();
  expect(local.getItem('other')).toBe('keep');
});
it('catches method access errors', () => {
  const local = storage();
  vi.spyOn(local, 'getItem').mockImplementation(() => {
    throw new Error('Denied');
  });
  vi.spyOn(local, 'removeItem').mockImplementation(() => {
    throw new Error('Denied');
  });
  expect(loadSave()).toEqual({ ok: false, reason: 'empty' });
  expect(clearSave()).toBe(false);
});
