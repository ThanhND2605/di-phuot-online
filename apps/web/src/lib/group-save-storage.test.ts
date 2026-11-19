import { afterEach, expect, it, vi } from 'vitest';
import {
  createInitialState,
  initEventState,
  initTripStats,
  parseGroupSave,
  SAVE_VERSION,
  serializeGroupSave,
  type GroupSave,
} from '@phuot/shared';
import { difficulties } from '@phuot/content';
import {
  clearGroupSave,
  GROUP_SAVE_KEY,
  loadGroupSave,
  writeGroupSave,
} from './group-save-storage';

const groupSave: GroupSave = {
  version: 1,
  roomCode: 'ABC234',
  save: {
    version: SAVE_VERSION,
    savedAt: 123,
    tripId: 'group-trip',
    seed: 777,
    difficultyId: 'real',
    bikeId: 'wave',
    realWeather: false,
    sim: createInitialState(difficulties.real, 777, 6),
    ride: { distM: 1234, lateralM: -1 },
    inventory: { water: 2, camera: 1 },
    eventState: initEventState(777),
    pendingEventIds: [],
    stats: initTripStats(360),
  },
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

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([undefined, {}])('handles missing window or localStorage (%s)', (value) => {
  vi.stubGlobal('window', value);
  expect(loadGroupSave()).toEqual({ ok: false, reason: 'empty' });
  expect(writeGroupSave(groupSave)).toBe(false);
  expect(clearGroupSave()).toBe(false);
});

it('catches a denied window.localStorage getter for every operation', () => {
  vi.stubGlobal('window', {
    get localStorage() {
      throw new Error('Denied');
    },
  });
  expect(writeGroupSave(groupSave)).toBe(false);
  expect(loadGroupSave()).toEqual({ ok: false, reason: 'empty' });
  expect(clearGroupSave()).toBe(false);
});

it('returns false when setItem exceeds the quota and preserves the previous save', () => {
  const local = storage();
  local.setItem(GROUP_SAVE_KEY, serializeGroupSave(groupSave));
  vi.spyOn(local, 'setItem').mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  expect(writeGroupSave(groupSave)).toBe(false);
  expect(loadGroupSave()).toEqual({ ok: true, groupSave });
});

it('catches getItem and removeItem errors without throwing', () => {
  const local = storage();
  vi.spyOn(local, 'getItem').mockImplementation(() => {
    throw new Error('Denied');
  });
  vi.spyOn(local, 'removeItem').mockImplementation(() => {
    throw new Error('Denied');
  });
  expect(loadGroupSave()).toEqual({ ok: false, reason: 'empty' });
  expect(clearGroupSave()).toBe(false);
});

it('reports malformed data and retains it without deleting either slot', () => {
  const local = storage();
  local.setItem('phuot-chibi:group-save:v1', '{broken');
  local.setItem('phuot-chibi:save:v1', 'solo-save');
  const remove = vi.spyOn(local, 'removeItem');
  expect(loadGroupSave()).toEqual({ ok: false, reason: 'malformed' });
  expect(local.getItem('phuot-chibi:group-save:v1')).toBe('{broken');
  expect(local.getItem('phuot-chibi:save:v1')).toBe('solo-save');
  expect(remove).toHaveBeenCalledTimes(0);
});

it('round trips and clears only the exact group key without accessing the solo slot', () => {
  const local = storage();
  local.setItem('phuot-chibi:save:v1', 'solo-save');
  local.setItem('other', 'keep');
  const get = vi.spyOn(local, 'getItem');
  const set = vi.spyOn(local, 'setItem');
  const remove = vi.spyOn(local, 'removeItem');
  expect(GROUP_SAVE_KEY).toBe('phuot-chibi:group-save:v1');
  expect(loadGroupSave()).toEqual({ ok: false, reason: 'empty' });
  expect(writeGroupSave(groupSave)).toBe(true);
  expect(set).toHaveBeenCalledExactlyOnceWith(
    'phuot-chibi:group-save:v1',
    serializeGroupSave(groupSave),
  );
  const loaded: ReturnType<typeof parseGroupSave> = loadGroupSave();
  expect(loaded).toEqual({ ok: true, groupSave });
  expect(get).toHaveBeenCalledTimes(2);
  expect(get).toHaveBeenNthCalledWith(1, 'phuot-chibi:group-save:v1');
  expect(get).toHaveBeenNthCalledWith(2, 'phuot-chibi:group-save:v1');
  expect(clearGroupSave()).toBe(true);
  expect(remove).toHaveBeenCalledExactlyOnceWith('phuot-chibi:group-save:v1');
  expect(local.getItem('phuot-chibi:group-save:v1')).toBeNull();
  expect(local.getItem('phuot-chibi:save:v1')).toBe('solo-save');
  expect(local.getItem('other')).toBe('keep');
  expect(loadGroupSave()).toEqual({ ok: false, reason: 'empty' });
});
