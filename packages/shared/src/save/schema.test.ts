import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ZodError } from 'zod';
import { createInitialState } from '../sim/step.ts';
import { SIM_CONSTANTS } from '../sim/types.ts';
import type { DifficultyParams, FaultId } from '../sim/types.ts';
import { initEventState } from '../events/scheduler.ts';
import { parseSave, serializeSave, SAVE_VERSION, SAVE_MAX_PENDING_EVENTS } from './schema';
import type { SaveGame } from './schema';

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

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true }).map((n) => (n === 0 ? 0 : n));
const meter = finite(0, 100);
const faultIds: FaultId[] = ['flatTyre', 'brakeFade', 'brokenChain', 'overheat'];

type SaveCase = [string, (save: SaveGame) => unknown];
const invalidCases: SaveCase[] = [
  ['fuel exceeds tank', (s) => ({ ...s, sim: { ...s.sim, fuelL: SIM_CONSTANTS.tankL + 0.1 } })],
  ['negative fuel', (s) => ({ ...s, sim: { ...s.sim, fuelL: -1 } })],
  ['stamina 101', (s) => ({ ...s, sim: { ...s.sim, stamina: 101 } })],
  ['negative tyre', (s) => ({ ...s, sim: { ...s.sim, bike: { ...s.sim.bike, tyre: -1 } } })],
  ['unknown fault', (s) => ({ ...s, sim: { ...s.sim, faults: ['unknown'] } })],
  ['duplicate faults', (s) => ({ ...s, sim: { ...s.sim, faults: ['flatTyre', 'flatTyre'] } })],
  ['fractional money', (s) => ({ ...s, sim: { ...s.sim, moneyVnd: 1.5 } })],
  ['negative money', (s) => ({ ...s, sim: { ...s.sim, moneyVnd: -1 } })],
  ['weekday 7', (s) => ({ ...s, sim: { ...s.sim, startWeekday: 7 } })],
  ['rngSeed over uint32', (s) => ({ ...s, sim: { ...s.sim, rngSeed: 2 ** 32 } })],
  ['negative odometer', (s) => ({ ...s, sim: { ...s.sim, odometerM: -1 } })],
  ['negative ride distance', (s) => ({ ...s, ride: { ...s.ride, distM: -1 } })],
  ['unknown inventory key', (s) => ({ ...s, inventory: { sword: 1 } })],
  ['zero inventory count', (s) => ({ ...s, inventory: { raincoat: 0 } })],
  ['fractional inventory count', (s) => ({ ...s, inventory: { raincoat: 1.5 } })],
  ['negative event distance', (s) => ({ ...s, eventState: { ...s.eventState, lastEventM: -1 } })],
  [
    'non-slug event count key',
    (s) => ({ ...s, eventState: { ...s.eventState, counts: { 'Bad Key': 1 } } }),
  ],
  [
    '11 pending events',
    (s) => ({ ...s, pendingEventIds: Array.from({ length: 11 }, (_, i) => `event-${i}`) }),
  ],
  ['non-slug pending event', (s) => ({ ...s, pendingEventIds: ['Bad Event'] })],
  ['empty trip id', (s) => ({ ...s, tripId: '' })],
  ['65 character trip id', (s) => ({ ...s, tripId: 'a'.repeat(65) })],
  ['fractional seed', (s) => ({ ...s, seed: 1.5 })],
  ['unknown difficulty', (s) => ({ ...s, difficultyId: 'hard' })],
  ['non-slug bike id', (s) => ({ ...s, bikeId: 'Wave X' })],
  ['negative savedAt', (s) => ({ ...s, savedAt: -1 })],
  ['extra root field', (s) => ({ ...s, extra: true })],
  ['extra sim field', (s) => ({ ...s, sim: { ...s.sim, extra: true } })],
  ['extra ride field', (s) => ({ ...s, ride: { ...s.ride, extra: true } })],
  ['clock before start', (s) => ({ ...s, sim: { ...s.sim, clockMin: s.stats.startClockMin - 1 } })],
  ['extra bike field', (s) => ({ ...s, sim: { ...s.sim, bike: { ...s.sim.bike, extra: true } } })],
  ['extra event state field', (s) => ({ ...s, eventState: { ...s.eventState, extra: true } })],
  ['extra stats field', (s) => ({ ...s, stats: { ...s.stats, extra: true } })],
];

const boundaryCases: SaveCase[] = [
  ['empty fuel', (s) => ({ ...s, sim: { ...s.sim, fuelL: 0 } })],
  ['full fuel', (s) => ({ ...s, sim: { ...s.sim, fuelL: SIM_CONSTANTS.tankL } })],
  ['stamina zero', (s) => ({ ...s, sim: { ...s.sim, stamina: 0 } })],
  ['stamina 100', (s) => ({ ...s, sim: { ...s.sim, stamina: 100 } })],
  ['rngSeed zero', (s) => ({ ...s, sim: { ...s.sim, rngSeed: 0 } })],
  ['rngSeed uint32 max', (s) => ({ ...s, sim: { ...s.sim, rngSeed: 4_294_967_295 } })],
  [
    '10 pending events',
    (s) => ({ ...s, pendingEventIds: Array.from({ length: 10 }, (_, i) => `event-${i}`) }),
  ],
  ['64 character trip id', (s) => ({ ...s, tripId: 'a'.repeat(64) })],
  ['empty inventory', (s) => ({ ...s, inventory: {} })],
  ['clock equals start', (s) => ({ ...s, sim: { ...s.sim, clockMin: s.stats.startClockMin } })],
  ['negative lateral distance', (s) => ({ ...s, ride: { ...s.ride, lateralM: -2.5 } })],
];

function expectParseResult(raw: string | undefined): void {
  // An uncaught exception fails the property, including during shrinking.
  const result = parseSave(raw);
  expect(typeof result).toBe('object');
  expect(result).not.toBeNull();
  expect(typeof result.ok).toBe('boolean');
  if (!result.ok) expect(['empty', 'malformed', 'version', 'invalid']).toContain(result.reason);
}

describe('save schema (save-design §1.1)', () => {
  it('round-trips a complete save with deep equality', () => {
    const save = validSave();
    expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
  });

  it('round-trips randomly generated valid simulation and ride values', () => {
    fc.assert(
      fc.property(
        fc.record({
          clockMin: finite(SIM_CONSTANTS.startClockMin, 1e7),
          fuelL: finite(0, SIM_CONSTANTS.tankL),
          stamina: meter,
          satiety: meter,
          hydration: meter,
          bike: fc.record({ tyre: meter, brake: meter, chain: meter, oil: meter }),
          moneyVnd: fc.integer({ min: 0, max: 1_000_000_000 }),
          odometerM: finite(0, 1e9),
          faults: fc.uniqueArray(fc.constantFrom(...faultIds)),
          distM: finite(0, 1e9),
          lateralM: finite(-1000, 1000),
        }),
        ({ distM, lateralM, ...sim }) => {
          const base = validSave();
          const save: SaveGame = {
            ...base,
            sim: { ...base.sim, ...sim },
            ride: { distM, lateralM },
          };
          expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
        },
      ),
    );
  });

  it.each([null, undefined, '', '   '])('classifies empty input %j', (raw) => {
    expect(parseSave(raw)).toEqual({ ok: false, reason: 'empty' });
  });
  it('classifies malformed JSON', () => {
    expect(parseSave('{not json')).toEqual({ ok: false, reason: 'malformed' });
  });
  it.each([2, 0])('classifies numeric version %s', (version) => {
    expect(parseSave(JSON.stringify({ ...validSave(), version }))).toEqual({
      ok: false,
      reason: 'version',
    });
  });
  it('rejects a string version', () => {
    expect(parseSave(JSON.stringify({ ...validSave(), version: '1' }))).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });
  it('rejects a missing version', () => {
    const save: Partial<SaveGame> = validSave();
    delete save.version;
    expect(parseSave(JSON.stringify(save))).toEqual({ ok: false, reason: 'invalid' });
  });
  it.each(['[]', '42', 'null', '"save"'])('rejects JSON non-object %s', (raw) => {
    expect(parseSave(raw)).toEqual({ ok: false, reason: 'invalid' });
  });
  it.each(invalidCases)('rejects %s', (_label, change) => {
    expect(parseSave(JSON.stringify(change(validSave())))).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });
  it.each(boundaryCases)('accepts boundary: %s', (_label, change) => {
    const save = change(validSave());
    expect(parseSave(JSON.stringify(save))).toEqual({ ok: true, save });
  });
  it('never throws for arbitrary strings', () => {
    fc.assert(
      fc.property(fc.string(), (raw) => {
        expectParseResult(raw);
      }),
    );
  });
  it('never throws for JSON.stringify of arbitrary values', () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        expectParseResult(JSON.stringify(value));
      }),
    );
  });
  it('throws ZodError when serializing an invalid save', () => {
    const save = validSave();
    save.sim.fuelL = -1;
    expect(() => serializeSave(save)).toThrow(ZodError);
  });
  it('serializes valid saves exactly as JSON.stringify', () => {
    const save = validSave();
    expect(serializeSave(save)).toBe(JSON.stringify(save));
  });
  it('exports version 1 and pending event limit 10', () => {
    expect(SAVE_VERSION).toBe(1);
    expect(SAVE_MAX_PENDING_EVENTS).toBe(10);
  });
});
