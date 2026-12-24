import { describe, expect, it } from 'vitest';
import {
  createInitialState,
  initEventState,
  parseGroupSave,
  parseSave,
  SAVE_VERSION,
  SaveGameSchema,
  serializeGroupSave,
  serializeSave,
  type DifficultyParams,
  type SaveGame,
} from '@phuot/shared';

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

function legacySave(): SaveGame {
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

const claim = { gameId: 'corn', placeId: 'yen-minh', day: 2 };

function withClaims(claims: unknown): unknown {
  return { ...legacySave(), miniGameClaims: claims };
}

// tại sao: schema đang strict nên chỉ kiểm tra "bị từ chối" sẽ xanh dù chưa có field.
function expectControlAccepted(): void {
  const control = withClaims([claim]);
  expect(parseSave(JSON.stringify(control))).toEqual({ ok: true, save: control });
}

const invalidClaims: { name: string; claims: unknown; path: (string | number)[] }[] = [
  { name: 'negative day', claims: [{ ...claim, day: -1 }], path: [0, 'day'] },
  { name: 'fractional day', claims: [{ ...claim, day: 0.5 }], path: [0, 'day'] },
  { name: 'string day', claims: [{ ...claim, day: '2' }], path: [0, 'day'] },
  { name: 'null day', claims: [{ ...claim, day: null }], path: [0, 'day'] },
  { name: 'missing day', claims: [{ gameId: 'corn', placeId: 'yen-minh' }], path: [0, 'day'] },
  { name: 'empty gameId', claims: [{ ...claim, gameId: '' }], path: [0, 'gameId'] },
  { name: 'numeric gameId', claims: [{ ...claim, gameId: 1 }], path: [0, 'gameId'] },
  { name: 'missing gameId', claims: [{ placeId: 'yen-minh', day: 2 }], path: [0, 'gameId'] },
  { name: 'empty placeId', claims: [{ ...claim, placeId: '' }], path: [0, 'placeId'] },
  { name: 'numeric placeId', claims: [{ ...claim, placeId: 1 }], path: [0, 'placeId'] },
  { name: 'missing placeId', claims: [{ gameId: 'corn', day: 2 }], path: [0, 'placeId'] },
  { name: 'duplicate key', claims: [claim, { ...claim }], path: [] },
  {
    name: 'separated duplicate key',
    claims: [claim, { ...claim, day: 3 }, { ...claim }],
    path: [],
  },
  { name: 'non-array', claims: claim, path: [] },
];

describe('SaveGame.miniGameClaims', () => {
  it('keeps the legacy version 1 shape without injecting the field', () => {
    const save = legacySave();
    expect(SAVE_VERSION).toBe(1);
    const raw = serializeSave(save);
    expect(raw).toBe(JSON.stringify(save));
    const result = parseSave(raw);
    expect(result).toEqual({ ok: true, save });
    if (!result.ok) throw new Error(result.reason);
    expect(Object.hasOwn(result.save, 'miniGameClaims')).toBe(false);
    const groupSave = { version: 1 as const, roomCode: 'ABC234', save };
    expect(serializeGroupSave(groupSave)).toBe(JSON.stringify(groupSave));
    expect(parseGroupSave(serializeGroupSave(groupSave))).toEqual({ ok: true, groupSave });
  });

  it.each([
    { name: 'day zero', claims: [{ ...claim, day: 0 }] },
    { name: 'same game and place on another day', claims: [claim, { ...claim, day: 3 }] },
    {
      name: 'same game and day at another place',
      claims: [claim, { ...claim, placeId: 'dong-van' }],
    },
    { name: 'same place and day in another game', claims: [claim, { ...claim, gameId: 'khen' }] },
  ])('round trips $name in solo and group saves', ({ claims }) => {
    const save = { ...legacySave(), miniGameClaims: claims };
    expect(parseSave(JSON.stringify(save))).toEqual({ ok: true, save });
    expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
    const groupSave = { version: 1 as const, roomCode: 'ABC234', save };
    expect(parseGroupSave(JSON.stringify(groupSave))).toEqual({ ok: true, groupSave });
    expect(parseGroupSave(serializeGroupSave(groupSave))).toEqual({ ok: true, groupSave });
  });

  it.each(invalidClaims)('parseSave and parseGroupSave reject $name', ({ claims }) => {
    expectControlAccepted();
    const save = withClaims(claims);
    expect(parseSave(JSON.stringify(save))).toEqual({ ok: false, reason: 'invalid' });
    expect(parseGroupSave(JSON.stringify({ version: 1, roomCode: 'ABC234', save })).ok).toBe(false);
  });

  it.each([
    ...invalidClaims,
    { name: 'NaN day', claims: [{ ...claim, day: Number.NaN }], path: [0, 'day'] },
    { name: 'infinite day', claims: [{ ...claim, day: Infinity }], path: [0, 'day'] },
  ])('Zod points to the claims field for $name', ({ claims, path }) => {
    expectControlAccepted();
    const result = SaveGameSchema.safeParse(withClaims(claims));
    if (result.success) throw new Error('Expected Zod validation failure');
    expect(result.error.name).toBe('ZodError');
    expect(
      result.error.issues.some((issue) =>
        ['miniGameClaims', ...path].every((part, i) => issue.path[i] === part),
      ),
    ).toBe(true);
  });
});
