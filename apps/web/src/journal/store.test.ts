import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FinishedTrip } from '@phuot/shared';
import { archiveTrip, loadTrips, TRIPS_KEY } from './store';

// Acceptance tests for T39 6.2, written before the code.

class FakeStorage {
  readonly data = new Map<string, string>();
  capacity = Number.POSITIVE_INFINITY;
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    let used = value.length;
    for (const [other, text] of this.data) if (other !== key) used += text.length;
    // Like a browser: a refused write leaves the old value.
    if (used > this.capacity) throw new Error('QuotaExceededError');
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}
let storage: FakeStorage;
const others = { 'phuot-chibi:save:v1': 'running trip', 'phuot-chibi:passport': 'stamps' };
function trip(tripId: string): FinishedTrip {
  return {
    tripId,
    finishedAt: 1000,
    group: false,
    endedByCliff: false,
    stranded: false,
    titles: [],
    difficultyId: 'relaxed',
    bikeId: 'wave',
    helpedQuestIds: [],
    stats: { startClockMin: 420, breakdowns: 0, playS: 10, finished: true, finishKind: 'bus' },
    sim: { clockMin: 500, odometerM: 1000, moneyVnd: 5 },
  };
}
const ids = () => loadTrips().map((entry) => entry.tripId);

beforeEach(() => {
  storage = new FakeStorage();
  for (const [key, value] of Object.entries(others)) storage.data.set(key, value);
  vi.stubGlobal('window', { localStorage: storage });
});
afterEach(() => {
  for (const [key, value] of Object.entries(others)) expect(storage.data.get(key)).toBe(value);
  vi.unstubAllGlobals();
});

it('keeps finished trips across a reload, newest first, once each', () => {
  expect(ids()).toEqual([]);
  expect(archiveTrip(trip('one'))).toBe(true);
  expect(archiveTrip(trip('two'))).toBe(true);
  expect(archiveTrip(trip('two'))).toBe(true);
  expect(ids()).toEqual(['two', 'one']);
  expect(loadTrips()[0]).toEqual(trip('two'));
});

it('gives up the oldest trips, and only those, when the device is full', () => {
  for (const id of ['one', 'two', 'three']) archiveTrip(trip(id));
  const used = [...storage.data.values()].reduce((sum, text) => sum + text.length, 0);
  storage.capacity = used + 10;
  expect(archiveTrip(trip('four'))).toBe(true);
  expect(ids()).toEqual(['four', 'three', 'two']);
});

it('keeps the old trips when not even one new trip fits', () => {
  archiveTrip(trip('one'));
  storage.capacity = 1;
  expect(archiveTrip(trip('two'))).toBe(false);
  expect(ids()).toEqual(['one']);
});

it('does not overwrite a list written by a newer game', () => {
  const newer = JSON.stringify({ version: 2, trips: [{ anything: true }] });
  storage.data.set(TRIPS_KEY, newer);
  expect(ids()).toEqual([]);
  expect(archiveTrip(trip('one'))).toBe(false);
  expect(storage.data.get(TRIPS_KEY)).toBe(newer);
});

it('replaces unreadable text', () => {
  storage.data.set(TRIPS_KEY, '{broken');
  expect(ids()).toEqual([]);
  expect(archiveTrip(trip('one'))).toBe(true);
  expect(ids()).toEqual(['one']);
});

it('survives a browser that denies storage or has none', () => {
  vi.stubGlobal('window', {
    get localStorage(): never {
      throw new Error('SecurityError');
    },
  });
  expect(loadTrips()).toEqual([]);
  expect(archiveTrip(trip('one'))).toBe(false);
  vi.stubGlobal('window', undefined);
  expect(loadTrips()).toEqual([]);
  expect(archiveTrip(trip('one'))).toBe(false);
});
