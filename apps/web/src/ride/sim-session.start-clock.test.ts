import { afterEach, expect, it } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  haGiangPois,
  haGiangRoute,
  items,
  maintenanceVnd,
  packLimits,
  seasonById,
} from '@phuot/content';
import {
  finalizePrep,
  isNight,
  seededWeather,
  type RideState,
  type Room,
  type SaveGame,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

const room: Room = {
  code: 'ABC234',
  hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
  difficultyId: 'phuot',
  seed: 777,
  status: 'riding',
};
function setup(query = '') {
  const writes: SaveGame[] = [];
  const ride: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois },
    haGiangRoute,
    {
      write: (save) => {
        writes.push(save);
        return true;
      },
      writeGroup: () => true,
    },
  );
  return { session, writes };
}
function start(session: SimSession, startClockMin?: number) {
  const bike = bikes.find((entry) => entry.id === 'wave');
  if (bike === undefined) throw new Error('Thiếu xe Wave');
  const result = finalizePrep({
    difficulty: session.difficulty,
    seed: session.seed,
    startWeekday: 6,
    bike,
    maintain: [],
    inventory: {},
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!result.ok) throw new Error(result.reason);
  session.startPrepared(result, { bikeId: bike.id, startClockMin });
}
afterEach(() => useGameStore.setState(null, true));

it('leaves at the chosen hour, in the ride, the statistics and the save', () => {
  const { session, writes } = setup();
  start(session, 17 * 60 + 42);
  expect(session.state.clockMin).toBe(1062);
  expect(session.stats.startClockMin).toBe(1062);
  expect(writes.at(-1)?.sim.clockMin).toBe(1062);
  expect(writes.at(-1)?.stats.startClockMin).toBe(1062);
  expect(useGameStore.getState()?.sim.clockMin).toBe(1062);
});

it('can leave after dark', () => {
  const { session } = setup();
  start(session, 21 * 60);
  expect(isNight(session.state.clockMin)).toBe(true);
});

it('keeps seven in the morning when no hour was chosen', () => {
  const { session } = setup();
  start(session);
  expect(session.state.clockMin).toBe(420);
});

it.each([NaN, Infinity, -Infinity, -1, 1440, 5000])('ignores an impossible hour: %s', (clock) => {
  const { session } = setup();
  start(session, clock);
  expect(session.state.clockMin).toBe(420);
  expect(session.stats.startClockMin).toBe(420);
});

it('lets the playtest hour in the link win', () => {
  const { session } = setup('hour=9&skipPrep=0');
  start(session, 1062);
  expect(session.state.clockMin).toBe(540);
});

it('does not let one rider of a group leave at their own hour', () => {
  const { session } = setup();
  expect(session.enterGroup(room)).toBe(true);
  start(session, 1062);
  expect(session.state.clockMin).toBe(420);
});

it('has the weather of the chosen hour from the first metre, not that of seven o’clock', () => {
  const fogCenterM = haGiangRoute.stops.find((stop) => stop.id === 'ma-pi-leng')?.distM;
  if (fogCenterM === undefined) throw new Error('Thiếu Mã Pí Lèng');
  let changed = 0;
  for (let seed = 1; seed <= 80; seed++) {
    const { session } = setup(`seed=${seed}&skipPrep=0&season=he-lua-xanh`);
    const at = (clockMin: number) =>
      seededWeather(seed, clockMin, 0, fogCenterM, seasonById('he-lua-xanh'));
    start(session, 1062);
    expect(session.weather).toEqual(at(1062));
    if (at(420).raining !== at(1062).raining) changed++;
  }
  // Nếu không mã nào đổi trời giữa hai giờ thì phép thử ở trên chẳng chứng minh được gì.
  expect(changed).toBeGreaterThan(5);
});
