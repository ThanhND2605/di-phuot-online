import { describe, expect, it } from 'vitest';
import { createInitialState } from '../sim/step.ts';
import type { DifficultyParams } from '../sim/types.ts';
import {
  addFinishedTrip,
  FINISHED_TRIPS_MAX,
  finishedTripFrom,
  parseFinishedTrips,
  serializeFinishedTrips,
  type FinishedTrip,
} from './finished-trip.ts';
import { parseSave, serializeSave, type SaveGame } from './schema.ts';
import { tripSummary } from './stats.ts';

// Acceptance tests for T39 6.2, written before the code.

const difficulty: DifficultyParams = {
  id: 'phuot',
  fuelMul: 1,
  staminaMul: 1,
  hungerMul: 1,
  wearMul: 1,
  failureMul: 1,
  fuelCanRunOut: true,
  failuresEnabled: true,
  fastTravel: true,
  startMoneyVnd: 2_000_000,
};
function finishedSave(patch: Partial<SaveGame> = {}): SaveGame {
  const save: SaveGame = {
    version: 1,
    savedAt: 1_700_000_000_000,
    tripId: 'trip-1',
    seed: 1,
    difficultyId: 'phuot',
    bikeId: 'wave',
    realWeather: false,
    seasonId: 'tam-giac-mach',
    quests: { active: [], doneIds: ['letter-home', 'corn-for-chickens'] },
    sim: { ...createInitialState(difficulty, 42, 1), clockMin: 3620, odometerM: 168_349 },
    ride: { distM: 100, lateralM: 0, segmentId: 'main', dir: 1, odometerM: 168_349 },
    inventory: { water: 1 },
    eventState: { rngSeed: 1, lastEventM: 0, counts: {}, fogSeen: false },
    pendingEventIds: [],
    stats: {
      startClockMin: 420,
      breakdowns: 3,
      playS: 3629,
      finished: true,
      finishKind: 'loop',
      journal: { legs: [{ segmentId: 'main', fromM: 0, toM: 168_000 }], falls: 2 },
    },
    ...patch,
  };
  // Guards the fixture itself: everything here must be a save the game could really write.
  const read = parseSave(serializeSave(save));
  if (!read.ok) throw new Error(read.reason);
  return read.save;
}
const extra = { group: false, endedByCliff: false, titles: [] };
function trip(tripId: string, savedAt = 1_700_000_000_000): FinishedTrip {
  const made = finishedTripFrom(finishedSave({ tripId, savedAt }), extra);
  if (!made) throw new Error('Expected a finished trip');
  return made;
}

describe('finishedTripFrom', () => {
  it('keeps what the journal pages need and nothing of the running game', () => {
    const save = finishedSave();
    const made = finishedTripFrom(save, {
      group: true,
      endedByCliff: false,
      titles: ['shuttlecock-ace'],
    });
    expect(made).toEqual({
      tripId: 'trip-1',
      finishedAt: save.savedAt,
      group: true,
      endedByCliff: false,
      titles: ['shuttlecock-ace'],
      difficultyId: 'phuot',
      bikeId: 'wave',
      seasonId: 'tam-giac-mach',
      helpedQuestIds: ['letter-home', 'corn-for-chickens'],
      stats: save.stats,
      sim: { clockMin: 3620, odometerM: 168_349, moneyVnd: save.sim.moneyVnd },
    });
    expect(tripSummary(made!.stats, made!.sim)).toEqual(tripSummary(save.stats, save.sim));
  });

  it('works for a trip without photos, quests, journal or season from an old save', () => {
    const { quests: _quests, seasonId: _seasonId, ...old } = finishedSave();
    const { journal: _journal, ...stats } = old.stats;
    const made = finishedTripFrom({ ...old, stats }, extra);
    expect(made).toMatchObject({ tripId: 'trip-1', helpedQuestIds: [] });
    expect(made).not.toHaveProperty('seasonId');
    expect(made!.stats).not.toHaveProperty('journal');
    expect(parseFinishedTrips(serializeFinishedTrips([made!]))).toEqual({
      ok: true,
      trips: [made],
    });
  });

  it('refuses a trip that is still going or has no identity', () => {
    const save = finishedSave();
    expect(
      finishedTripFrom({ ...save, stats: { ...save.stats, finished: false } }, extra),
    ).toBeNull();
    expect(finishedTripFrom({ ...save, tripId: '' }, extra)).toBeNull();
  });

  it('is a copy: riding on cannot change it', () => {
    const save = finishedSave();
    const made = finishedTripFrom(save, extra)!;
    save.stats.journal!.legs[0]!.toM = 1;
    save.quests!.doneIds.push('later');
    expect(made.stats.journal!.legs[0]!.toM).toBe(168_000);
    expect(made.helpedQuestIds).toHaveLength(2);
  });
});

describe('addFinishedTrip', () => {
  it('puts the newest first and keeps the last 30', () => {
    expect(FINISHED_TRIPS_MAX).toBe(30);
    let trips: FinishedTrip[] = [];
    for (let index = 0; index < 35; index++) trips = addFinishedTrip(trips, trip(`trip-${index}`));
    expect(trips).toHaveLength(30);
    expect(trips[0]!.tripId).toBe('trip-34');
    expect(trips.at(-1)!.tripId).toBe('trip-5');
  });

  it('keeps one entry per trip, in its place, with the first finish time and the newest content', () => {
    const before = [trip('new', 3000), trip('old', 1000)];
    const again = { ...trip('old', 9000), titles: ['late-title'] };
    const after = addFinishedTrip(before, again);
    expect(after.map((entry) => entry.tripId)).toEqual(['new', 'old']);
    expect(after[1]).toEqual({ ...again, finishedAt: 1000 });
    expect(before[1]!.titles).toEqual([]);
  });
});

describe('parseFinishedTrips', () => {
  it('round trips', () => {
    const trips = [trip('b'), trip('a')];
    expect(parseFinishedTrips(serializeFinishedTrips(trips))).toEqual({ ok: true, trips });
  });

  it.each([null, undefined, '', '{', '42', 'null', '[]', '{"version":1}'])(
    'starts empty from %o',
    (raw) => {
      expect(parseFinishedTrips(raw)).toEqual({ ok: true, trips: [] });
    },
  );

  it('drops only the broken trips', () => {
    const raw = JSON.parse(serializeFinishedTrips([trip('b'), trip('a')])) as { trips: unknown[] };
    raw.trips.splice(1, 0, { tripId: 'broken' }, null);
    const read = parseFinishedTrips(JSON.stringify(raw));
    expect(read.ok && read.trips.map((entry) => entry.tripId)).toEqual(['b', 'a']);
  });

  it('reports a list written by a newer game instead of treating it as empty', () => {
    expect(parseFinishedTrips(JSON.stringify({ version: 2, trips: [] }))).toEqual({
      ok: false,
      reason: 'version',
    });
  });
});
