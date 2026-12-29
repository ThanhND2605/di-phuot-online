import { afterEach, expect, it, vi } from 'vitest';
import { defaultMotorbike, difficulties, economy, eventDefs, haGiangPois } from '@phuot/content';
import type { FinishedTrip, Route, SaveGame } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

// Cases next to the acceptance tests in sim-session.journal.test.ts.

const route: Route = {
  schemaVersion: 1,
  id: 'test-route',
  name: 'Test',
  attribution: [],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  lengthM: 10_000,
  points: [0, 10_000].map((distM) => ({ distM, x: distM, y: 0, elevM: 0, lat: 0, lon: 0 })),
  stops: [0, 5000, 10_000].map((distM) => ({
    id: `stop-${distM}`,
    name: 'Stop',
    kind: 'rest',
    distM,
    lat: 0,
    lon: 0,
    offsetM: 0,
  })),
};

function make(write: () => boolean = () => true) {
  const calls: string[] = [];
  const archived: FinishedTrip[] = [];
  const session = new SimSession(
    defaultMotorbike,
    { ...difficulties, phuot: { ...difficulties.phuot, failuresEnabled: false } },
    new URLSearchParams(),
    { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 },
    { economy, haGiangPois: { ...haGiangPois, routeId: route.id, pois: [] } },
    route,
    {
      write: () => {
        calls.push('save');
        return write();
      },
      archive: (trip) => {
        calls.push('archive');
        archived.push(structuredClone(trip));
        return true;
      },
    },
  );
  function ride(from: number, to: number) {
    const pose = { lateralM: 0, speedMps: 10, leanRad: 0 };
    for (let distM = from; distM < to; distM += 10)
      session.commit({ ...pose, distM }, { ...pose, distM: distM + 10 }, 0.5, 0, 0);
  }
  const legs = () => session.toSave().stats.journal?.legs;
  return { session, ride, legs, calls, archived };
}

/** A running trip from before journals, standing at this place. */
function savedAt(distM: number): SaveGame {
  const save = make().session.toSave();
  return {
    ...save,
    tripId: 'old-trip',
    ride: { ...save.ride, distM },
    // Random stops for rain or a corn seller would pause these rides.
    eventState: {
      ...save.eventState,
      counts: Object.fromEntries(eventDefs.map((event) => [event.id, 99])),
    },
  };
}

function resumed(distM: number, write?: () => boolean) {
  const made = make(write);
  expect(made.session.resume(savedAt(distM))).toBe('success');
  return made;
}

/** Taking over the bike puts the rider where the bike is. */
function moveTo(session: SimSession, distM: number) {
  session.applyTandemEffect({
    type: 'become-driver',
    share: null,
    pos: { segmentId: 'test-route', distM, dir: 1, lateralM: 0 },
  });
}

afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});

it('leaves a gap where the game moved the bike, also when fast travel comes next', () => {
  const { session, ride, legs } = resumed(0);
  ride(0, 500);
  moveTo(session, 2000);
  ride(2000, 2100);
  moveTo(session, 4000);
  session.menu = route.stops[1]!;
  expect(session.fastTravel()).toBe('success');
  expect(legs()).toEqual([
    { segmentId: 'test-route', fromM: 0, toM: 500 },
    { segmentId: 'test-route', fromM: 2000, toM: 2100 },
    { segmentId: 'test-route', fromM: 4000, toM: 10_000 },
  ]);
});

it('writes down a fast travel that is the first thing done in an old trip', () => {
  const { session, legs } = resumed(5000);
  session.menu = route.stops[1]!;
  expect(session.fastTravel()).toBe('success');
  expect(legs()).toEqual([{ segmentId: 'test-route', fromM: 5000, toM: 10_000 }]);
});

it.each([true, false])('archives after the save, also when saving worked: %s', (works) => {
  const { session, ride, calls } = resumed(9900, () => works);
  ride(9900, 10_000);
  expect(session.finished).toBe(true);
  expect(calls).toEqual(['save', 'archive']);
  expect(session.saveFailed).toBe(!works);
});

it('leaves an ended trip as it was when the driver falls later', () => {
  const { session, ride, archived } = resumed(9900);
  vi.spyOn(session, 'tandemRole', 'get').mockReturnValue('passenger');
  ride(9900, 10_000);
  expect(session.finished).toBe(true);
  session.partnerCrashed('heavy');
  session.saveNow();
  expect(archived).toHaveLength(2);
  expect(archived[1]!.stats.journal).toEqual(archived[0]!.stats.journal);
  expect(archived[1]!.stats.journal!.falls).toBe(0);
});
