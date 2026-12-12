import { describe, expect, it } from 'vitest';
import { createInitialState } from '../sim/step.ts';
import type { DifficultyParams } from '../sim/types.ts';
import { initEventState } from '../events/scheduler.ts';
import type { CharacterLook } from '../character/look.ts';
import { parseGroupSave, serializeGroupSave } from '../group/group-save.ts';
import { parseSave, serializeSave } from './schema.ts';
import type { SaveGame } from './schema.ts';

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

const character: CharacterLook = {
  gender: 'female',
  hairId: 'ponytail',
  helmetId: 'adventure',
  shirtColor: 'pink',
  pantsColor: 'mint',
  helmetColor: 'lavender',
};

describe('save character (T29 K1a)', () => {
  it('accepts a legacy save without adding a character key', () => {
    const save = validSave();
    const result = parseSave(JSON.stringify(save));
    expect(result).toEqual({ ok: true, save });
    if (!result.ok) throw new Error('Expected a valid legacy save');
    expect(Object.hasOwn(result.save, 'character')).toBe(false);
  });

  it('parses and preserves a valid character', () => {
    const save = { ...validSave(), character };
    const result = parseSave(JSON.stringify(save));
    expect(result).toEqual({ ok: true, save });
    if (!result.ok) throw new Error('Expected a save with character');
    const parsed = 'character' in result.save ? result.save.character : undefined;
    if (parsed === undefined) throw new Error('Save lost character');
    expect(parsed).toEqual(character);
  });

  it('preserves character through serializeSave and parseSave', () => {
    // The inferred variable remains assignable before SaveGame gains character.
    const save = { ...validSave(), character };
    expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
  });

  it.each([
    ['female with crew', { ...character, hairId: 'crew' }],
    ['unknown color', { ...character, shirtColor: 'black' }],
  ])('classifies character with %s as invalid', (_label, invalidCharacter) => {
    expect(parseSave(JSON.stringify({ ...validSave(), character: invalidCharacter }))).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  it('parses and round-trips a GroupSave with nested save.character', () => {
    const groupSave = {
      version: 1 as const,
      roomCode: 'ABC234',
      save: { ...validSave(), character },
    };
    expect(parseGroupSave(JSON.stringify(groupSave))).toEqual({ ok: true, groupSave });
    expect(parseGroupSave(serializeGroupSave(groupSave))).toEqual({ ok: true, groupSave });
  });
});
