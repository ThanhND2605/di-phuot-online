import { expect, it } from 'vitest';
import { initEventState } from '../events/scheduler.ts';
import { createInitialState } from '../sim/step.ts';
import type { DifficultyParams } from '../sim/types.ts';
import { parseSave, SAVE_MAX_EVENT_SPOTS, serializeSave, type SaveGame } from './schema.ts';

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
function save(usedEventSpotIds?: string[]): SaveGame {
  const sim = createInitialState(difficulty, 42, 1);
  return {
    version: 1,
    savedAt: 1_800_000_000_000,
    tripId: 'trip-42',
    seed: 42,
    difficultyId: 'phuot',
    bikeId: 'wave-alpha',
    realWeather: true,
    sim,
    ride: { distM: 12_000, lateralM: -0.5 },
    inventory: { water: 1 },
    eventState: initEventState(42),
    pendingEventIds: [],
    ...(usedEventSpotIds && { usedEventSpotIds }),
    stats: { startClockMin: sim.clockMin, breakdowns: 1, playS: 1200, finished: false },
  };
}
const read = (value: unknown) => parseSave(JSON.stringify(value));

it('remembers the roadside places already visited', () => {
  const visited = save(['ha-giang-28500', 'vong-du-gia-9120']);
  expect(parseSave(serializeSave(visited))).toEqual({ ok: true, save: visited });
});

it('opens a save from before these places, and adds nothing to it', () => {
  const old = save();
  const opened = parseSave(serializeSave(old));
  expect(opened).toEqual({ ok: true, save: old });
  expect(serializeSave(old)).not.toContain('usedEventSpotIds');
});

it('has room for far more places than a trip can offer, and refuses nonsense', () => {
  expect(SAVE_MAX_EVENT_SPOTS).toBeGreaterThanOrEqual(40);
  const ids = Array.from({ length: SAVE_MAX_EVENT_SPOTS }, (_, index) => `road-${index}`);
  expect(read(save(ids)).ok).toBe(true);
  expect(read(save([...ids, 'one-more'])).ok).toBe(false);
  expect(read(save(['Not a slug'])).ok).toBe(false);
  expect(read({ ...save(), usedEventSpotIds: 'road-1' }).ok).toBe(false);
});
