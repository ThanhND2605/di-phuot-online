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
  parseSave,
  serializeSave,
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
import { useGameStore } from '../state/game-store';
import type { StorageResult } from '../lib/passport-storage';
const earned = vi.hoisted(() => vi.fn<(ids: readonly string[]) => void>());
vi.mock('../state/keepsake-store', () => ({ useKeepsakeStore: { getState: () => ({ earned }) } }));
afterEach(() => {
  vi.clearAllMocks();
  useGameStore.setState(null, true);
});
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
  const collection = owned.ok ? [...owned.value] : [];
  const loadKeepsakes = vi.fn<() => StorageResult<string[]>>(() =>
    owned.ok ? { ok: true, value: [...collection] } : owned,
  );
  const persist = (ids: readonly string[]): StorageResult<string[]> => {
    order.push('keepsakes');
    for (const id of ids) if (!collection.includes(id)) collection.push(id);
    return { ok: true, value: [...collection] };
  };
  const addKeepsakes = vi.fn(persist);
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
  return {
    session,
    ride,
    write,
    writeGroup,
    loadKeepsakes,
    addKeepsakes,
    order,
    collection,
    persist,
  };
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

function failReward(group = false) {
  const h = setup();
  if (group) expect(h.session.enterGroup(room)).toBe(true);
  start(h.session);
  const saveKeys = [...Object.keys(h.session.toSave()), 'quests'].sort();
  h.addKeepsakes.mockReturnValue({ ok: false, reason: 'write-failed' });
  active(h.session);
  visit(h.session, h.ride, 1000);
  h.write.mockClear();
  h.writeGroup.mockClear();
  expect(h.session.talkQuest()).toBe('success');
  expect(h.session.questNotice?.keepsakesSaved).toBe(false);
  expect(h.addKeepsakes).toHaveBeenCalledTimes(1);
  expect(group ? h.writeGroup : h.write).toHaveBeenCalledTimes(1);
  expect(h.session.saveFailed).toBe(false);
  expect(h.session.state.moneyVnd).toBe(2_000_000 + 61_000);
  expect(h.session.questLog).toEqual({ active: [], doneIds: ['letter'] });
  expect(earned).not.toHaveBeenCalled();
  const written = group ? h.writeGroup.mock.calls.at(-1)?.[1] : h.write.mock.calls.at(-1)?.[0];
  if (written === undefined) throw new Error('Quest completion did not write a trip save');
  expect(Object.keys(written).sort()).toEqual(saveKeys);
  const parsed = parseSave(serializeSave(written));
  if (!parsed.ok) throw new Error('Saved quest snapshot failed to round trip');
  const save = parsed.save;
  expect(save.quests).toEqual({ active: [], doneIds: ['letter'] });
  return { ...h, save };
}
function unchanged(session: SimSession, save: SaveGame) {
  expect(session.state.moneyVnd).toBe(save.sim.moneyVnd);
  expect(session.questLog).toEqual(save.quests);
  expect(session.questNotice).toBeNull();
  expect(Object.keys(session.toSave(123)).sort()).toEqual(Object.keys(save).sort());
}
it.each([false, true])('resume retries saved debt without replaying reward (group=%s)', (group) => {
  const first = failReward(group);
  const h = setup();
  expect(group ? h.session.resumeGroup(room, first.save) : h.session.resume(first.save)).toBe(
    'success',
  );
  unchanged(h.session, first.save);
  expect(h.addKeepsakes).toHaveBeenCalledExactlyOnceWith(['sticker-km-0']);
  expect(earned).toHaveBeenCalledExactlyOnceWith(['sticker-km-0']);
  expect(h.collection).toEqual(['sticker-km-0']);
  h.session.saveNow();
  expect(h.addKeepsakes).toHaveBeenCalledTimes(1);
  unchanged(h.session, first.save);
});
it.each([false, true])('failed resume retains debt for a later save (group=%s)', (group) => {
  const first = failReward(group);
  const h = setup();
  h.addKeepsakes.mockReturnValue({ ok: false, reason: 'write-failed' });
  expect(group ? h.session.resumeGroup(room, first.save) : h.session.resume(first.save)).toBe(
    'success',
  );
  unchanged(h.session, first.save);
  expect(h.addKeepsakes).toHaveBeenCalledTimes(1);
  expect(earned).not.toHaveBeenCalled();
  h.addKeepsakes.mockImplementation(h.persist);
  expect(h.session.saveNow()).toBe(true);
  expect(h.addKeepsakes).toHaveBeenCalledTimes(2);
  expect(earned).toHaveBeenCalledExactlyOnceWith(['sticker-km-0']);
  expect(h.collection).toEqual(['sticker-km-0']);
  unchanged(h.session, first.save);
  h.session.saveNow();
  expect(h.addKeepsakes).toHaveBeenCalledTimes(2);
});
it('recovers in the same session on the next save, without immediate double retry', () => {
  const h = failReward();
  const notice = structuredClone(h.session.questNotice);
  h.addKeepsakes.mockImplementation(h.persist);
  expect(h.session.saveNow()).toBe(true);
  expect(h.addKeepsakes).toHaveBeenCalledTimes(2);
  expect(earned).toHaveBeenCalledExactlyOnceWith(['sticker-km-0']);
  expect(h.collection).toEqual(['sticker-km-0']);
  expect(h.session.questNotice).toEqual(notice);
  expect(h.session.state.moneyVnd).toBe(h.save.sim.moneyVnd);
  expect(h.session.questLog).toEqual(h.save.quests);
  h.session.saveNow();
  expect(h.addKeepsakes).toHaveBeenCalledTimes(2);
});
it.each([false, true])(
  'owned keepsakes and unknown doneIds cause no writes or rewear (group=%s)',
  (group) => {
    const first = failReward(group);
    first.save.quests = { active: [], doneIds: ['letter', 'removed-quest'] };
    const h = setup([quest()], '', { ok: true, value: ['sticker-km-0'] });
    expect(group ? h.session.resumeGroup(room, first.save) : h.session.resume(first.save)).toBe(
      'success',
    );
    h.session.saveNow();
    unchanged(h.session, first.save);
    expect(h.addKeepsakes).not.toHaveBeenCalled();
    expect(earned).not.toHaveBeenCalled();
  },
);
it('unions debt of two completed quests and ignores a removed quest', () => {
  const h = setup([quest(), { ...quest('second'), keepsakeIds: ['silver-bracelet'] }]);
  start(h.session);
  const save = h.session.toSave(123);
  save.quests = { active: [], doneIds: ['letter', 'second', 'removed-quest'] };
  const resumed = setup([quest(), { ...quest('second'), keepsakeIds: ['silver-bracelet'] }]);
  expect(resumed.session.resume(save)).toBe('success');
  unchanged(resumed.session, save);
  expect(resumed.addKeepsakes.mock.calls.flatMap(([ids]) => ids).sort()).toEqual([
    'silver-bracelet',
    'sticker-km-0',
  ]);
  expect(earned.mock.calls.flatMap(([ids]) => ids).sort()).toEqual([
    'silver-bracelet',
    'sticker-km-0',
  ]);
  resumed.session.saveNow();
  expect(resumed.addKeepsakes).toHaveBeenCalledTimes(1);
});
it('debug sessions never read or write keepsakes, including save and rejected resume', () => {
  const source = setup();
  start(source.session);
  const save = source.session.toSave(123);
  const h = setup([quest()], 'km=1');
  expect(h.session.groupPersistent).toBe(false);
  expect(h.session.resume(save)).toBe('unavailable');
  expect(h.session.resumeGroup(room, save)).toBe('unavailable');
  start(h.session);
  active(h.session);
  visit(h.session, h.ride, 1000);
  expect(h.session.talkQuest()).toBe('success');
  expect(h.session.saveNow()).toBe(false);
  expect(h.loadKeepsakes).not.toHaveBeenCalled();
  expect(h.addKeepsakes).not.toHaveBeenCalled();
  expect(earned).not.toHaveBeenCalled();
});
it.each([false, true])(
  'starting a new trip attempts old debt once before discarding it (recovered=%s)',
  (recovered) => {
    const h = failReward();
    if (recovered) h.addKeepsakes.mockImplementation(h.persist);
    // Public preparation state models returning to preparation on this session.
    h.session.preparing = true;
    start(h.session);
    expect(h.addKeepsakes).toHaveBeenCalledTimes(2);
    expect(h.session.questLog).toEqual({ active: [], doneIds: [] });
    h.session.saveNow();
    expect(h.addKeepsakes).toHaveBeenCalledTimes(2);
    if (recovered) {
      expect(earned).toHaveBeenCalledExactlyOnceWith(['sticker-km-0']);
      expect(h.collection).toEqual(['sticker-km-0']);
    } else expect(earned).not.toHaveBeenCalled();
  },
);
it('two failed rewards accumulate debt, then both recover in one later save', () => {
  const quests = [quest(), { ...quest('second'), keepsakeIds: ['silver-bracelet'] }];
  const h = setup(quests);
  start(h.session);
  h.addKeepsakes.mockReturnValue({ ok: false, reason: 'write-failed' });
  h.session.questLog = {
    active: quests.map(({ id }) => ({ questId: id, stepIndex: 0, damaged: false })),
    doneIds: [],
  };
  visit(h.session, h.ride, 1000);
  expect(h.session.talkQuest()).toBe('success');
  expect(h.addKeepsakes).toHaveBeenCalledTimes(1);
  expect(h.session.state.moneyVnd).toBe(2_000_000 + 2 * 61_000);
  const saved = h.session.toSave(123);
  expect(saved.quests).toEqual({ active: [], doneIds: ['letter', 'second'] });
  h.addKeepsakes.mockImplementation(h.persist);
  expect(h.session.saveNow()).toBe(true);
  expect(h.collection.sort()).toEqual(['silver-bracelet', 'sticker-km-0']);
  expect(h.addKeepsakes).toHaveBeenCalledTimes(2);
  expect(earned.mock.calls.flatMap(([ids]) => ids).sort()).toEqual([
    'silver-bracelet',
    'sticker-km-0',
  ]);
  expect(h.session.questLog).toEqual(saved.quests);
  expect(h.session.state.moneyVnd).toBe(saved.sim.moneyVnd);
});
it('a save with only removed completed quests has no inferred debt', () => {
  const source = setup();
  start(source.session);
  const save = source.session.toSave(123);
  save.quests = { active: [], doneIds: ['removed-quest'] };
  const h = setup();
  expect(h.session.resume(save)).toBe('success');
  expect(h.session.saveNow()).toBe(true);
  unchanged(h.session, save);
  expect(h.addKeepsakes).not.toHaveBeenCalled();
  expect(earned).not.toHaveBeenCalled();
});
it('a thrown storage write is contained, keeps debt, and does not cancel trip saving', () => {
  const h = setup();
  start(h.session);
  active(h.session);
  visit(h.session, h.ride, 1000);
  h.addKeepsakes.mockImplementation(() => {
    throw new Error('keepsake disk offline');
  });
  expect(() => h.session.talkQuest()).not.toThrow();
  expect(h.addKeepsakes).toHaveBeenCalledTimes(1);
  expect(h.session.questNotice?.keepsakesSaved).toBe(false);
  expect(h.session.questLog.doneIds).toEqual(['letter']);
  expect(h.session.saveFailed).toBe(false);
  h.addKeepsakes.mockImplementation(h.persist);
  expect(h.session.saveNow()).toBe(true);
  expect(h.collection).toEqual(['sticker-km-0']);
  expect(earned).toHaveBeenCalledExactlyOnceWith(['sticker-km-0']);
});
it('the next periodic autosave retries debt without a reload or another quest event', () => {
  const h = failReward();
  h.session.closeMenu();
  h.addKeepsakes.mockImplementation(h.persist);
  const money = h.session.state.moneyVnd;
  const notice = structuredClone(h.session.questNotice);
  const previous = { ...h.ride, speedMps: 10 };
  const next = { ...previous, distM: 1100, odometerM: 100 };
  h.session.commit(previous, next, 30, 0, 0);
  // Completion and closing the menu both failed; the autosave is the third try.
  expect(h.addKeepsakes).toHaveBeenCalledTimes(3);
  expect(h.collection).toEqual(['sticker-km-0']);
  expect(earned).toHaveBeenCalledExactlyOnceWith(['sticker-km-0']);
  expect(h.session.state.moneyVnd).toBe(money);
  expect(h.session.questLog.doneIds).toEqual(['letter']);
  expect(h.session.questNotice).toEqual(notice);
});
it('resume subtracts owned keepsakes and retries only the missing reward', () => {
  const catalog = [quest(), { ...quest('second'), keepsakeIds: ['silver-bracelet'] }];
  const source = setup(catalog);
  start(source.session);
  const save = source.session.toSave(123);
  save.quests = { active: [], doneIds: ['letter', 'second', 'removed-quest'] };
  const h = setup(catalog, '', { ok: true, value: ['sticker-km-0'] });
  expect(h.session.resume(save)).toBe('success');
  expect(h.addKeepsakes).toHaveBeenCalledExactlyOnceWith(['silver-bracelet']);
  expect(earned).toHaveBeenCalledExactlyOnceWith(['silver-bracelet']);
  expect(h.collection).toEqual(['sticker-km-0', 'silver-bracelet']);
  unchanged(h.session, save);
});
it('unreadable storage on resume never re-wears a keepsake the player already owns', () => {
  const first = failReward();
  const h = setup([quest()], '', { ok: true, value: ['sticker-km-0'] });
  h.loadKeepsakes.mockReturnValueOnce({ ok: false, reason: 'unavailable' });
  h.addKeepsakes.mockReturnValue({ ok: false, reason: 'unavailable' });
  expect(h.session.resume(first.save)).toBe('success');
  h.addKeepsakes.mockClear().mockImplementation(h.persist);
  expect(h.session.saveNow()).toBe(true);
  expect(h.addKeepsakes).not.toHaveBeenCalled();
  expect(earned).not.toHaveBeenCalled();
  unchanged(h.session, first.save);
});
