import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ZodError } from 'zod';
import { createInitialState } from '../sim/step';
import type { DifficultyParams } from '../sim/types';
import { initEventState } from '../events/scheduler';
import { SaveGameSchema } from '../save/schema';
import type { SaveGame } from '../save/schema';
import {
  GROUP_SAVE_VERSION,
  GroupSaveSchema,
  parseGroupSave,
  serializeGroupSave,
} from './group-save';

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

function validGroupSave(): { version: 1; roomCode: string; save: SaveGame } {
  return { version: 1, roomCode: 'ABC234', save: validSave() };
}

type GroupSaveFixture = ReturnType<typeof validGroupSave>;
const invalidCases: [string, (group: GroupSaveFixture) => unknown][] = [
  ['invalid room code', (g) => ({ ...g, roomCode: 'ABCDE0' })],
  ['broken save', (g) => ({ ...g, save: { ...g.save, sim: { ...g.save.sim, fuelL: -1 } } })],
  ['seed above room limit', (g) => ({ ...g, save: { ...g.save, seed: 2_147_483_648 } })],
  ['negative seed', (g) => ({ ...g, save: { ...g.save, seed: -1 } })],
  ['extra group field', (g) => ({ ...g, extra: true })],
  ['extra save field', (g) => ({ ...g, save: { ...g.save, extra: true } })],
  ['string version', (g) => ({ ...g, version: '1' })],
];

function expectParseResult(raw: string | null | undefined): void {
  const result = parseGroupSave(raw);
  expect(typeof result).toBe('object');
  expect(result).not.toBeNull();
  expect(typeof result.ok).toBe('boolean');
  if (result.ok) {
    expect(GroupSaveSchema.safeParse(result.groupSave).success).toBe(true);
  } else {
    expect(['empty', 'malformed', 'version', 'invalid']).toContain(result.reason);
  }
}

describe('group save (group-sync-design §2.4)', () => {
  it('exports version 1', () => {
    expect(GROUP_SAVE_VERSION).toBe(1);
  });

  it('round-trips a complete valid SaveGame with deep equality', () => {
    const groupSave = validGroupSave();
    expect(SaveGameSchema.safeParse(groupSave.save).success).toBe(true);
    expect(GroupSaveSchema.parse(groupSave)).toEqual(groupSave);
    expect(parseGroupSave(serializeGroupSave(groupSave))).toEqual({ ok: true, groupSave });
  });

  it('serializes exactly as JSON.stringify', () => {
    const groupSave = validGroupSave();
    expect(serializeGroupSave(groupSave)).toBe(JSON.stringify(groupSave));
  });

  it.each([0, 2_147_483_647])('accepts room seed boundary %s', (seed) => {
    const groupSave = validGroupSave();
    groupSave.save.seed = seed;
    expect(parseGroupSave(serializeGroupSave(groupSave))).toEqual({ ok: true, groupSave });
  });

  it.each([null, undefined, '', '   '])('classifies empty input %j', (raw) => {
    expect(parseGroupSave(raw)).toEqual({ ok: false, reason: 'empty' });
  });

  it('classifies malformed JSON', () => {
    expect(parseGroupSave('{not json')).toEqual({ ok: false, reason: 'malformed' });
  });

  it('classifies numeric version 2 before validating the rest of the shape', () => {
    expect(parseGroupSave(JSON.stringify({ ...validGroupSave(), version: 2 }))).toEqual({
      ok: false,
      reason: 'version',
    });
    expect(parseGroupSave('{"version":2}')).toEqual({ ok: false, reason: 'version' });
  });

  it.each(invalidCases)('rejects %s as invalid', (_label, change) => {
    const value = change(validGroupSave());
    expect(GroupSaveSchema.safeParse(value).success).toBe(false);
    expect(parseGroupSave(JSON.stringify(value))).toEqual({ ok: false, reason: 'invalid' });
  });

  it.each(['[]', '42', 'null', '"group"', '{}'])('rejects invalid JSON shape %s', (raw) => {
    expect(parseGroupSave(raw)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('never throws for arbitrary strings', () => {
    fc.assert(fc.property(fc.string(), (raw) => expectParseResult(raw)));
  });

  it('never throws for JSON.stringify of arbitrary values', () => {
    fc.assert(fc.property(fc.anything(), (value) => expectParseResult(JSON.stringify(value))));
  });

  it.each([
    { roomCode: 'ABCDE0', seed: 42 },
    { roomCode: 'ABC234', seed: 2_147_483_648 },
    { roomCode: 'ABC234', seed: -1 },
  ])('throws ZodError when serializing invalid room or seed: %j', ({ roomCode, seed }) => {
    const groupSave = validGroupSave();
    groupSave.roomCode = roomCode;
    groupSave.save.seed = seed;
    expect(() => serializeGroupSave(groupSave)).toThrow(ZodError);
  });

  it('throws ZodError when serializing a broken nested save', () => {
    const groupSave = validGroupSave();
    groupSave.save.sim.fuelL = -1;
    expect(() => serializeGroupSave(groupSave)).toThrow(ZodError);
  });
});
