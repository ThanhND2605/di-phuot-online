import { afterEach, expect, it, vi } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  items,
  maintenanceVnd,
  packLimits,
} from '@phuot/content';
import {
  finalizePrep,
  type NetRideState,
  type Quest,
  type QuestPlace,
  type Route,
  type SaveGame,
  type Room,
  type QuestStep,
  type Poi,
} from '@phuot/shared';
import { SimSession } from './sim-session';
import type { StorageResult } from '../lib/passport-storage';
const earned = vi.hoisted(() => vi.fn<(ids: readonly string[]) => void>());
vi.mock('../state/keepsake-store', () => ({ useKeepsakeStore: { getState: () => ({ earned }) } }));
afterEach(() => vi.clearAllMocks());
const route: Route = {
  schemaVersion: 1,
  id: 'test-route',
  name: 'Test',
  attribution: [],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  lengthM: 10_000,
  points: [0, 10_000].map((distM) => ({ distM, x: distM, y: 0, elevM: 0, lat: 0, lon: 0 })),
  stops: [0, 1000, 2000, 10_000].map((distM) => ({
    id: distM === 2000 ? 'ma-pi-leng' : `stop-${distM}`,
    name: 'Stop',
    kind: 'rest',
    distM,
    lat: 0,
    lon: 0,
    offsetM: 0,
  })),
};
const giver: QuestPlace = { kind: 'stop', segmentId: route.id, id: 'stop-0' };
const destination: QuestPlace = { kind: 'stop', segmentId: route.id, id: 'stop-1000' };
const food = {
  id: 'food',
  osmId: 'node/1',
  kind: 'food' as const,
  name: 'Food',
  distM: 3000,
  lat: 0,
  lon: 0,
  offsetM: 0,
};
const lodging = { ...food, id: 'lodging', kind: 'lodging' as const, distM: 4000 };
function quest(
  id = 'letter',
  steps: QuestStep[] = [
    {
      id: 'deliver',
      type: 'deliver',
      to: destination,
      cargo: [{ id: 'parcel', size: 'small', volumeL: 4, weightKg: 2 }],
    },
  ],
): Quest {
  return { id, giver, steps, rewardVnd: 61_000, keepsakeIds: ['sticker-km-0'] };
}
const room: Room = {
  code: 'ABC234',
  hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
  seed: 777,
  difficultyId: 'relaxed',
  status: 'riding',
};
function setup(
  catalog: readonly Quest[] = [quest()],
  query = '',
  owned: StorageResult<string[]> = { ok: true, value: [] },
  addResult?: StorageResult<string[]>,
  pois: Poi[] = [food, lodging],
) {
  const ride: NetRideState = {
    segmentId: route.id,
    dir: 1,
    odometerM: 0,
    distM: 0,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
  };
  const order: string[] = [];
  const write = vi.fn<(save: SaveGame) => boolean>(() => {
    order.push('save');
    return true;
  });
  const writeGroup = vi.fn<(code: string, save: SaveGame) => boolean>(() => {
    order.push('group');
    return true;
  });
  const loadKeepsakes = vi.fn(() => owned);
  const addKeepsakes = vi.fn((ids: readonly string[]): StorageResult<string[]> => {
    order.push('keepsakes');
    return addResult ?? { ok: true, value: [...ids] };
  });
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(query),
    ride,
    {
      economy,
      quests: catalog,
      haGiangPois: { ...route, routeId: route.id, pois },
    },
    route,
    { write, writeGroup, loadKeepsakes, addKeepsakes },
    () => Date.UTC(2026, 2, 10),
  );
  return { session, ride, write, writeGroup, loadKeepsakes, addKeepsakes, order };
}
function start(session: SimSession) {
  const bike = bikes.find((b) => b.id === 'wave');
  if (bike === undefined) throw new Error('Missing wave');
  const prep = finalizePrep({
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
  if (!prep.ok) throw new Error(prep.reason);
  session.setForecast(
    {
      hourly: {
        time: Array.from({ length: 1000 }, (_, i) => String(i)),
        precipitation: Array<number>(1000).fill(0),
        weather_code: Array<number>(1000).fill(0),
      },
    },
    'used',
  );
  session.startPrepared(prep, { bikeId: bike.id, seasonId: 'hoa-dao' });
  session.difficulty = { ...session.difficulty, failuresEnabled: false };
  session.state.moneyVnd = 2_000_000;
}
function visit(s: SimSession, ride: NetRideState, distM: number) {
  s.closeMenu();
  Object.assign(ride, { distM, speedMps: 0 });
  const target =
    distM === food.distM
      ? food
      : distM === lodging.distM
        ? lodging
        : route.stops.find((p) => p.distM === distM);
  if (target === undefined) throw new Error(`Missing place ${distM}`);
  s.openMenu(target);
  expect(s.menu?.id).toBe(target.id);
}
function active(s: SimSession, id = 'letter', stepIndex = 0) {
  // Public N4a log seeds isolate downstream integration failures from the accept stub.
  s.questLog = { active: [{ questId: id, stepIndex, damaged: false }], doneIds: [] };
}
it.each(['real', 'failed', 'preview'] as const)('reward earned hook: %s', (mode) => {
  const result: StorageResult<string[]> =
    mode === 'failed'
      ? { ok: false, reason: 'write-failed' }
      : { ok: true, value: ['sticker-km-0'] };
  const { session, ride, addKeepsakes } = setup(
    [quest()],
    mode === 'preview' ? 'km=1' : '',
    { ok: true, value: [] },
    result,
  );
  if (mode === 'real') expect(session.enterGroup(room)).toBe(true);
  start(session);
  active(session);
  visit(session, ride, 1000);
  expect(session.talkQuest()).toBe('success');
  if (mode === 'real') {
    expect(addKeepsakes).toHaveBeenCalledWith(['sticker-km-0']);
    expect(earned).toHaveBeenCalledExactlyOnceWith(['sticker-km-0']);
  } else expect(earned).not.toHaveBeenCalled();
});
it('empty reward never calls earned', () => {
  const q = { ...quest(), keepsakeIds: [] };
  const { session, ride, addKeepsakes } = setup([q]);
  start(session);
  active(session);
  visit(session, ride, 1000);
  expect(session.talkQuest()).toBe('success');
  expect(addKeepsakes).not.toHaveBeenCalled();
  expect(earned).not.toHaveBeenCalled();
});
