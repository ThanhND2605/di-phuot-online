import { expect, it } from 'vitest';
import {
  createInitialState,
  initEventState,
  initTripStats,
  parseSave,
  SAVE_VERSION,
} from '../index.ts';
import type { SaveGame } from '../index.ts';

function legacySave(): SaveGame {
  const sim = createInitialState(
    {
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
    },
    42,
    6,
  );
  return {
    version: SAVE_VERSION,
    savedAt: 42,
    tripId: 'trip-42',
    seed: 42,
    difficultyId: 'phuot',
    bikeId: 'wave',
    realWeather: false,
    sim,
    ride: { distM: 0, lateralM: 0 },
    inventory: {},
    eventState: initEventState(42),
    pendingEventIds: [],
    stats: initTripStats(sim.clockMin),
  };
}

it('keeps legacy version 1 saves valid without adding trip fields', () => {
  const save = legacySave();
  expect(SAVE_VERSION).toBe(1);
  expect(parseSave(JSON.stringify(save))).toEqual({ ok: true, save });
});

it.each(['bus', 'loop'] as const)('round-trips loopVisited and finishKind %s', (finishKind) => {
  const base = legacySave();
  const save = {
    ...base,
    ride: { ...base.ride, loopVisited: true },
    stats: { ...base.stats, finished: true, finishKind },
  };
  expect(parseSave(JSON.stringify(save))).toEqual({ ok: true, save });
});

it.each(['yes', 1, null])('rejects invalid loopVisited %j', (loopVisited) => {
  const save = legacySave();
  expect(parseSave(JSON.stringify({ ...save, ride: { ...save.ride, loopVisited } }))).toEqual({
    ok: false,
    reason: 'invalid',
  });
});

it.each(['unknown', 1, null])('rejects invalid finishKind %j', (finishKind) => {
  const save = legacySave();
  expect(parseSave(JSON.stringify({ ...save, stats: { ...save.stats, finishKind } }))).toEqual({
    ok: false,
    reason: 'invalid',
  });
});
