import { afterEach, expect, it, vi } from 'vitest';
import type { FinishedTrip } from '@phuot/shared';
import { archiveTrip, loadTrips, TRIPS_KEY } from './store';

// A case next to the acceptance tests in store.test.ts.

function trip(tripId: string, titles: string[] = []): FinishedTrip {
  return {
    tripId,
    finishedAt: 1000,
    group: false,
    endedByCliff: false,
    stranded: false,
    titles,
    difficultyId: 'relaxed',
    bikeId: 'wave',
    helpedQuestIds: [],
    stats: { startClockMin: 420, breakdowns: 0, playS: 10, finished: true, finishKind: 'bus' },
    sim: { clockMin: 500, odometerM: 1000, moneyVnd: 5 },
  };
}

afterEach(() => vi.unstubAllGlobals());

it('changes nothing when the oldest trip comes again on a full device', () => {
  const data = new Map<string, string>();
  let capacity = Number.POSITIVE_INFINITY;
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (value.length > capacity) throw new Error('QuotaExceededError');
        data.set(key, value);
      },
    },
  });
  archiveTrip(trip('old'));
  archiveTrip(trip('new'));
  const before = data.get(TRIPS_KEY)!;
  capacity = before.length;
  expect(archiveTrip(trip('old', ['a-title-that-does-not-fit']))).toBe(true);
  expect(data.get(TRIPS_KEY)).toBe(before);
  expect(loadTrips().map((entry) => entry.tripId)).toEqual(['new', 'old']);
});
