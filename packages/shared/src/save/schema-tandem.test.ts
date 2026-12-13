import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import * as shared from '../index.ts';
import { createInitialState } from '../sim/step.ts';
import { initEventState } from '../events/scheduler.ts';
import type { SaveGame } from './schema.ts';

const partnerId = '22222222-2222-4222-8222-222222222222';
interface Api {
  TandemSaveSchema: z.ZodType;
}
function isApi(value: object): value is Api {
  return 'TandemSaveSchema' in value && value.TandemSaveSchema instanceof z.ZodType;
}
function schema(): z.ZodType {
  if (!isApi(shared)) throw new Error('Missing T31 D3 TandemSaveSchema export');
  return shared.TandemSaveSchema;
}
function validSave(): SaveGame {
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
      startMoneyVnd: 2000000,
    },
    42,
    1,
  );
  return {
    version: 1,
    savedAt: 100,
    tripId: 'trip-42',
    seed: 42,
    difficultyId: 'phuot',
    bikeId: 'wave-alpha',
    realWeather: false,
    sim,
    ride: { distM: 0, lateralM: 0 },
    inventory: {},
    eventState: initEventState(42),
    pendingEventIds: [],
    stats: { startClockMin: sim.clockMin, breakdowns: 0, playS: 0, finished: false },
  };
}
const valid = [
  ...(['riding', 'walking', 'waiting-support', 'support-ride', 'rented'] as const).map(
    (status) => ({ status }),
  ),
  ...(['driver', 'passenger'] as const).map((role) => ({
    status: 'riding' as const,
    partnerId,
    role,
    epoch: 0,
  })),
];
describe('T31 D3 tandem persistence', () => {
  it('keeps SAVE_VERSION 1 and legacy saves unchanged', () => {
    expect(shared.SAVE_VERSION).toBe(1);
    const save = validSave();
    expect(shared.SaveGameSchema.parse(save)).toEqual(save);
    expect(shared.parseSave(shared.serializeSave(save))).toEqual({ ok: true, save });
    expect(Object.hasOwn(shared.SaveGameSchema.parse(save), 'tandem')).toBe(false);
  });
  it.each(valid)('validates strict TandemSave %j', (tandem) =>
    expect(schema().parse(tandem)).toEqual(tandem),
  );
  it.each(valid)('round-trips nested solo/group save with tandem %j', (tandem) => {
    const save = { ...validSave(), tandem };
    expect(shared.SaveGameSchema.parse(save)).toEqual(save);
    expect(shared.parseSave(shared.serializeSave(save))).toEqual({ ok: true, save });
    const groupSave = { version: 1 as const, roomCode: 'ABC234', save };
    expect(shared.GroupSaveSchema.parse(groupSave)).toEqual(groupSave);
    expect(shared.parseGroupSave(shared.serializeGroupSave(groupSave))).toEqual({
      ok: true,
      groupSave,
    });
  });
  const invalid = [
    { status: 'flying' },
    { status: 'riding', extra: true },
    { status: 'riding', partnerId: 'bad', role: 'driver', epoch: 0 },
    { status: 'riding', partnerId, role: 'pilot', epoch: 0 },
    ...[-1, 0.5, Infinity, NaN].map((epoch) => ({
      status: 'riding',
      partnerId,
      role: 'driver',
      epoch,
    })),
    ...[1, 2, 3, 4, 5, 6].map((mask) => ({
      status: 'riding',
      ...(mask & 1 ? { partnerId } : {}),
      ...(mask & 2 ? { role: 'driver' } : {}),
      ...(mask & 4 ? { epoch: 0 } : {}),
    })),
    ...['walking', 'waiting-support', 'support-ride', 'rented'].map((status) => ({
      status,
      partnerId,
      role: 'driver',
      epoch: 0,
    })),
  ];
  it.each(invalid)('rejects invalid tandem %j standalone and nested', (tandem) => {
    expect(() => schema().parse(tandem)).toThrow(z.ZodError);
    const save = { ...validSave(), tandem };
    expect(() => shared.SaveGameSchema.parse(save)).toThrow(z.ZodError);
    expect(shared.parseSave(JSON.stringify(save))).toEqual({ ok: false, reason: 'invalid' });
    const groupSave = { version: 1 as const, roomCode: 'ABC234', save };
    expect(shared.parseGroupSave(JSON.stringify(groupSave))).toEqual({
      ok: false,
      reason: 'invalid',
    });
    // Reflect.apply lets the deliberately invalid payload reach the runtime guard.
    expect(() => Reflect.apply(shared.serializeGroupSave, undefined, [groupSave])).toThrow(
      z.ZodError,
    );
  });
});
