import { describe, expect, it } from 'vitest';

import { initEventState } from '../events/scheduler.ts';
import { createInitialState } from '../sim/step.ts';
import type { DifficultyParams } from '../sim/types.ts';
import { normalizeSaveRide, parseSave, SaveGameSchema, type SaveGame } from './schema.ts';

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

function validSave(): SaveGame {
  const sim = createInitialState(difficulty, 42, 1);
  return {
    version: 1,
    savedAt: 1_800_000_000_000,
    tripId: 'trip-42',
    seed: 42,
    difficultyId: 'phuot',
    bikeId: 'wave-alpha',
    realWeather: true,
    sim: { ...sim, clockMin: sim.clockMin + 60, odometerM: 12_345 },
    ride: { distM: 12_000, lateralM: -0.5 },
    inventory: { raincoat: 1, 'patch-kit': 2 },
    eventState: { ...initEventState(42), lastEventM: 10_000, counts: { 'thung-sam': 1 } },
    pendingEventIds: ['thung-sam'],
    stats: { startClockMin: sim.clockMin, breakdowns: 1, playS: 1200, finished: false },
  };
}

describe('optional saved network ride position', () => {
  it('10. accepts a legacy save and defaults segment, direction and odometer', () => {
    const save = validSave();
    expect(parseSave(JSON.stringify(save))).toEqual({ ok: true, save });
    expect(SaveGameSchema.parse(save).ride).toEqual(save.ride);
    expect(normalizeSaveRide(save.ride, 'ha-giang')).toEqual({
      segmentId: 'ha-giang',
      distM: 12_000,
      lateralM: -0.5,
      dir: 1,
      odometerM: 12_000,
    });
  });

  it.each([1, -1] as const)('11. preserves every saved network field with dir %s', (dir) => {
    const base = validSave();
    const ride = { ...base.ride, segmentId: 'lung-cu', dir, odometerM: 25_000 };
    const save = { ...base, ride };
    expect(parseSave(JSON.stringify(save))).toEqual({ ok: true, save });
    expect(SaveGameSchema.parse(save).ride).toEqual(ride);
    expect(normalizeSaveRide(ride, 'ha-giang')).toEqual(ride);
  });

  it.each([{ segmentId: 'lung-cu' }, { dir: -1 as const }, { odometerM: 0 }])(
    '11. defaults only absent fields when optional fields are independently supplied: %j',
    (fields) => {
      const ride = { ...validSave().ride, ...fields };
      const save = { ...validSave(), ride };
      expect(parseSave(JSON.stringify(save))).toEqual({ ok: true, save });
      expect(normalizeSaveRide(ride, 'ha-giang')).toEqual({
        segmentId: 'ha-giang',
        dir: 1,
        odometerM: ride.distM,
        ...ride,
      });
    },
  );

  it.each([
    ['zero direction', { dir: 0 }],
    ['direction two', { dir: 2 }],
    ['negative odometer', { odometerM: -1 }],
    ['non-slug segment', { segmentId: 'Lung Cu' }],
    ['empty segment', { segmentId: '' }],
    ['unknown ride key', { extra: true }],
  ])('12. rejects %s as invalid', (_label, fields) => {
    const base = validSave();
    const save = { ...base, ride: { ...base.ride, ...fields } };
    expect(parseSave(JSON.stringify(save))).toEqual({ ok: false, reason: 'invalid' });
    expect(SaveGameSchema.safeParse(save).success).toBe(false);
  });

  it.each([NaN, Infinity, -Infinity])(
    '12. rejects nonfinite odometer %s in schema and serialized save',
    (odometerM) => {
      const base = validSave();
      const save = { ...base, ride: { ...base.ride, odometerM } };
      expect(SaveGameSchema.safeParse(save).success).toBe(false);
      // JSON encodes these values as null; the schema must reject that too.
      expect(parseSave(JSON.stringify(save))).toEqual({ ok: false, reason: 'invalid' });
    },
  );
});
