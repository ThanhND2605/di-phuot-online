import { afterEach, describe, expect, it, vi } from 'vitest';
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
  type TandemState,
  type QuestStep,
  type Poi,
} from '@phuot/shared';
import { SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';
import type { StorageResult } from '../lib/passport-storage';

// Exercise start-time semantics even if eating consumes time. The default pure action
// remains real; only its elapsed time is controlled by this integration fixture.
const mealClock = vi.hoisted(() => ({ minutes: 0 }));
vi.mock('@phuot/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@phuot/shared')>();
  return {
    ...actual,
    buyMeal: (...args: Parameters<typeof actual.buyMeal>) => {
      const result = actual.buyMeal(...args);
      return result.ok
        ? {
            ...result,
            state: { ...result.state, clockMin: result.state.clockMin + mealClock.minutes },
          }
        : result;
    },
  };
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
function pair(s: SimSession, role: 'driver' | 'passenger' | 'walker') {
  const state: TandemState =
    role === 'walker'
      ? { kind: 'stranded', status: 'walking' }
      : {
          kind: 'paired',
          role,
          partnerId: 'peer',
          epoch: 1,
          partnerConnected: true,
          partnerLastSeenMs: 0,
        };
  s.setTandem({ state: () => state, publishBikeState: () => {} });
}
afterEach(() => {
  useGameStore.setState(null, true);
  mealClock.minutes = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('T34 N4b A–E: menu, accept, abandon, talk', () => {
  it('offers match the opened stop/POI triple, season, active and done filters', () => {
    const p = {
      ...quest('poi'),
      giver: { kind: 'poi' as const, segmentId: route.id, id: food.id },
    };
    const wrongSegment = { ...p, id: 'other-segment', giver: { ...p.giver, segmentId: 'branch' } };
    const wrongKind = { ...p, id: 'other-kind', giver: { ...p.giver, kind: 'stop' as const } };
    const seasonal = { ...quest('season'), seasonIds: ['tam-giac-mach' as const] };
    const { session: s, ride } = setup([quest(), p, wrongSegment, wrongKind, seasonal]);
    start(s);
    expect(s.questOffers).toEqual([]);
    visit(s, ride, 0);
    expect(s.questOffers.map((q) => q.id)).toEqual(['letter']);
    visit(s, ride, 3000);
    expect(s.questOffers.map((q) => q.id)).toEqual(['poi']);
    s.questLog.active.push({ questId: 'poi', stepIndex: 0, damaged: false });
    expect(s.questOffers).toEqual([]);
    s.questLog = { active: [], doneIds: ['poi'] };
    expect(s.questOffers).toEqual([]);
    s.closeMenu();
    expect(s.questOffers).toEqual([]);
  });
  it('accepts only a known quest while riding at its giver; saves and publishes immediately', () => {
    const { session: s, ride, write } = setup();
    const stop = route.stops.find((p) => p.id === giver.id);
    if (stop === undefined) throw new Error('Missing giver');
    // openMenu is intentionally blocked during preparation: seed its public menu
    // to isolate the preparing guard from the independent no-menu guard.
    s.menu = stop;
    expect(s.acceptQuest('letter')).toBe('unavailable');
    s.menu = undefined;
    start(s);
    expect(s.acceptQuest('letter')).toBe('unavailable');
    visit(s, ride, 0);
    expect(s.acceptQuest('missing')).toBe('unavailable');
    s.finished = true;
    expect(s.acceptQuest('letter')).toBe('unavailable');
    s.finished = false;
    const money = s.state.moneyVnd;
    write.mockClear();
    expect(s.acceptQuest('letter')).toBe('success');
    expect(s.state.moneyVnd).toBe(money);
    expect(write).toHaveBeenCalledTimes(1);
    expect(s.questLog.active).toEqual([{ questId: 'letter', stepIndex: 0, damaged: false }]);
    expect(useGameStore.getState()?.questLog).toEqual(s.questLog);
    expect(write.mock.calls[0]?.[0].quests).toEqual(s.questLog);
    expect(s.acceptQuest('letter')).toBe('alreadyActive');
  });
  it.each(['wrongPlace', 'wrongSeason', 'alreadyDone', 'tooMany'] as const)(
    'propagates %s with successful control',
    (reason) => {
      const q =
        reason === 'wrongSeason' ? { ...quest(), seasonIds: ['tam-giac-mach' as const] } : quest();
      const { session: s, ride, write } = setup([q]);
      start(s);
      visit(s, ride, reason === 'wrongPlace' ? 1000 : 0);
      if (reason === 'alreadyDone') s.questLog.doneIds = ['letter'];
      if (reason === 'tooMany')
        s.questLog.active = ['a', 'b', 'c'].map((questId) => ({
          questId,
          stepIndex: 0,
          damaged: false,
        }));
      write.mockClear();
      const before = s.toSave(1);
      expect(s.acceptQuest('letter')).toBe(reason);
      expect(s.toSave(1)).toEqual(before);
      expect(write).not.toHaveBeenCalled();
      const control = setup();
      start(control.session);
      visit(control.session, control.ride, 0);
      expect(control.session.acceptQuest('letter')).toBe('success');
    },
  );
  it.each(['overVolume', 'overWeight'] as const)(
    'counts inventory plus existing cargo exactly once: %s',
    (reason) => {
      // Raincoat = 2 L / 0.5 kg; old cargo = 10 L / 3 kg. At boundary 2+10+28=40 L, .5+3+11.5=15 kg.
      const old = quest('old', [
        {
          id: 'old',
          type: 'deliver',
          to: destination,
          cargo: [{ id: 'old', size: 'small', volumeL: 10, weightKg: 3 }],
        },
      ]);
      const incoming = quest('new', [
        {
          id: 'new',
          type: 'deliver',
          to: destination,
          cargo: [
            {
              id: 'new',
              size: 'small',
              volumeL: reason === 'overVolume' ? 28.1 : 28,
              weightKg: reason === 'overWeight' ? 11.6 : 11.5,
            },
          ],
        },
      ]);
      const { session: s, ride } = setup([old, incoming]);
      start(s);
      s.inventory = { raincoat: 1 };
      active(s, 'old');
      visit(s, ride, 0);
      expect(s.acceptQuest('new')).toBe(reason);
      s.inventory = {};
      expect(s.acceptQuest('new')).toBe('success');
    },
  );
  it.each(['solo', 'driver', 'passenger', 'walker'] as const)(
    'uses rider rack limits for %s',
    (role) => {
      const heavy = quest('books', [
        {
          id: 'books',
          type: 'deliver',
          to: destination,
          cargo: [{ id: 'books', size: 'bulky', slots: 2, weightKg: 18 }],
        },
      ]);
      const light = quest('light', [
        {
          id: 'light',
          type: 'deliver',
          to: destination,
          cargo: [{ id: 'light', size: 'bulky', slots: 1, weightKg: 15 }],
        },
      ]);
      const overweight = quest('weight', [
        {
          id: 'weight',
          type: 'deliver',
          to: destination,
          cargo: [{ id: 'weight', size: 'bulky', slots: 1, weightKg: 15.1 }],
        },
      ]);
      const { session: s, ride } = setup([heavy, light, overweight]);
      start(s);
      if (role !== 'solo') pair(s, role);
      visit(s, ride, 0);
      const tandem = role === 'driver' || role === 'passenger';
      expect(s.acceptQuest('books')).toBe(tandem ? 'overRackSlots' : 'success');
      if (tandem) {
        expect(s.acceptQuest('weight')).toBe('overRackWeight');
        expect(s.acceptQuest('light')).toBe('success');
      } else {
        expect(s.acceptQuest('light')).toBe('success'); /* 2+1=3 slots, 18+15=33 kg <=40 */
      }
    },
  );
  it('abandons without menu or penalty, immediately saves; rejects unknown/preparing/finished', () => {
    const { session: s, ride, write } = setup();
    active(s);
    expect(s.abandonQuest('letter')).toBe('unavailable');
    start(s);
    active(s);
    s.finished = true;
    expect(s.abandonQuest('letter')).toBe('unavailable');
    s.finished = false;
    expect(s.abandonQuest('missing')).toBe('unavailable');
    const money = s.state.moneyVnd;
    write.mockClear();
    expect(s.abandonQuest('letter')).toBe('success');
    expect(s.questLog.active).toEqual([]);
    expect(useGameStore.getState()?.questLog).toEqual(s.questLog);
    expect(s.state.moneyVnd).toBe(money);
    expect(write).toHaveBeenCalledTimes(1);
    expect(s.abandonQuest('letter')).toBe('unavailable');
    visit(s, ride, 0);
    expect(s.acceptQuest('letter')).toBe('success');
  });
  it('talk needs a matching menu, advances once, rewards once and saves once', () => {
    const { session: s, ride, write, addKeepsakes, order } = setup();
    start(s);
    active(s);
    expect(s.talkQuest()).toBe('unavailable');
    visit(s, ride, 0);
    expect(s.talkQuest()).toBe('unavailable');
    visit(s, ride, 1000);
    write.mockClear();
    order.length = 0;
    const money = s.state.moneyVnd;
    expect(s.talkQuest()).toBe('success');
    expect(s.state.moneyVnd).toBe(money + 61_000);
    expect(s.questLog).toEqual({ active: [], doneIds: ['letter'] });
    expect(addKeepsakes).toHaveBeenCalledWith(['sticker-km-0']);
    expect(order).toEqual(['keepsakes', 'save']);
    expect(write).toHaveBeenCalledTimes(1);
    expect(s.talkQuest()).toBe('unavailable');
    expect(s.state.moneyVnd).toBe(money + 61_000);
    expect(write).toHaveBeenCalledTimes(1);
  });
});

describe('F: successful actions use the start clock and precise action/meal', () => {
  it.each(['eat', 'sleep', 'rest', 'boat'] as const)(
    '%s emits only on success, with clock before wait',
    (action) => {
      const at =
        action === 'eat'
          ? { kind: 'poi' as const, segmentId: route.id, id: food.id }
          : action === 'sleep'
            ? { kind: 'poi' as const, segmentId: route.id, id: lodging.id }
            : { ...giver, id: action === 'boat' ? 'ma-pi-leng' : 'stop-0' };
      const q = quest('action', [
        {
          id: 'act',
          type: 'do',
          at,
          action,
          ...(action === 'eat' ? { mealId: 'chao-au-tau' } : {}),
          window: { fromMin: 1080, toMin: 1081 },
        },
      ]);
      const { session: s, ride, write } = setup([q]);
      start(s);
      active(s, q.id);
      const run = () =>
        action === 'eat'
          ? s.buyMeal('chao-au-tau')
          : action === 'sleep'
            ? s.stayOvernight()
            : s[action]();
      expect(run()).toBe('unavailable');
      expect(s.questLog.doneIds).toEqual([]);
      visit(
        s,
        ride,
        action === 'eat' ? 3000 : action === 'sleep' ? 4000 : action === 'boat' ? 2000 : 0,
      );
      s.state.clockMin = 1080;
      if (action === 'eat' || action === 'sleep' || action === 'boat') {
        s.state.moneyVnd = 0;
        expect(run()).toBe('insufficientFunds');
        expect(s.questLog.doneIds).toEqual([]);
        s.state.moneyVnd = 2_000_000;
      }
      write.mockClear();
      if (action === 'eat') mealClock.minutes = 15;
      expect(run()).toBe('success');
      expect(s.state.clockMin).toBeGreaterThan(1080);
      expect(s.questLog.doneIds).toEqual([q.id]);
      expect(write).toHaveBeenCalledTimes(1);
      expect(write.mock.calls[0]?.[0].quests?.doneIds).toEqual([q.id]);
    },
  );
  it.each([600, 1079, 1380])('porridge at minute %s cannot complete, but at 18:00 can', (clock) => {
    const q = quest('porridge', [
      {
        id: 'eat',
        type: 'do',
        at: { kind: 'poi', segmentId: route.id, id: food.id },
        action: 'eat',
        mealId: 'chao-au-tau',
        window: { fromMin: 1080, toMin: 1380 },
      },
    ]);
    const { session: s, ride } = setup([q]);
    start(s);
    active(s, q.id);
    visit(s, ride, 3000);
    s.state.clockMin = clock;
    mealClock.minutes = 15;
    expect(s.buyMeal('chao-au-tau')).toBe('success');
    expect(s.questLog.doneIds).toEqual([]);
    expect(s.state.clockMin).toBe(clock + 15);
    if (clock === 1079) expect(s.state.clockMin).toBeGreaterThan(1080);
    s.state.clockMin = 1080;
    expect(s.buyMeal('com-pho')).toBe('success');
    expect(s.questLog.doneIds).toEqual([]);
    s.state.clockMin = 1080;
    expect(s.buyMeal('chao-au-tau')).toBe('success');
    expect(s.questLog.doneIds).toEqual([q.id]);
  });
});

describe('G: photo place, pose and click time', () => {
  it('captures stop before closest POI within 120m; immutable click data survive movement', () => {
    const q = quest('photo', [
      {
        id: 'photo',
        type: 'photo',
        at: giver,
        poseId: 'dang-tay',
        window: { fromMin: 1020, toMin: 1080 },
      },
    ]);
    const { session: s, ride } = setup([q]);
    start(s);
    active(s, q.id);
    ride.distM = 6000;
    expect(s.questShot('dang-tay')).toBeUndefined();
    ride.distM = 0;
    s.state.clockMin = 1020;
    const shot = s.questShot('dang-tay');
    if (shot === undefined) throw new Error('Missing quest shot at stop');
    expect(shot).toEqual({ places: [giver], poseId: 'dang-tay', clockMin: 1020 });
    ride.distM = 6000;
    s.state.clockMin = 1200;
    s.recordQuestShot(shot);
    expect(s.questLog.doneIds).toEqual([q.id]);
  });
  it('orders stop then POI, stops at first advancing place and rejects wrong pose/time', () => {
    const stopPhoto = quest('stop-photo', [
      {
        id: 'photo',
        type: 'photo',
        at: giver,
        poseId: 'dang-tay',
        window: { fromMin: 1020, toMin: 1080 },
      },
    ]);
    const poiPlace: QuestPlace = { kind: 'poi', segmentId: route.id, id: food.id };
    const poiPhoto = {
      ...stopPhoto,
      id: 'poi-photo',
      steps: [{ id: 'photo', type: 'photo' as const, at: poiPlace }],
    };
    const { session: s } = setup([stopPhoto, poiPhoto], '', { ok: true, value: [] }, undefined, [
      { ...food, distM: 40 },
      { ...lodging, distM: 80 },
    ]);
    start(s);
    s.questLog.active = [stopPhoto, poiPhoto].map((q) => ({
      questId: q.id,
      stepIndex: 0,
      damaged: false,
    }));
    // Public menu does not affect shot location: its POIs come from constructor data, not menu.
    s.state.clockMin = 1020;
    const snapshot = s.questShot('dang-tay');
    if (snapshot === undefined) throw new Error('Missing combined place snapshot');
    expect(snapshot.places).toEqual([giver, poiPlace]);
    s.recordQuestShot({ places: [giver], poseId: 'ngoi-xe', clockMin: 1020 });
    expect(s.questLog.doneIds).toEqual([]);
    s.recordQuestShot({ places: [giver], poseId: 'dang-tay', clockMin: 1080 });
    expect(s.questLog.doneIds).toEqual([]);
    s.recordQuestShot({ places: [giver, poiPlace], poseId: 'dang-tay', clockMin: 1020 });
    expect(s.questLog.doneIds).toEqual(['stop-photo']);
    s.recordQuestShot({ places: [giver, poiPlace], poseId: 'dang-tay', clockMin: 1020 });
    expect(s.questLog.doneIds).toEqual(['stop-photo', 'poi-photo']);
  });
  it('includes nearest POI at 120 m but not 121 m', () => {
    const { session: s, ride } = setup();
    start(s);
    ride.distM = 3120;
    const shot = s.questShot('dang-tay');
    if (shot === undefined) throw new Error('Missing inclusive-radius photo');
    expect(shot.places).toEqual([{ kind: 'poi', segmentId: route.id, id: food.id }]);
    ride.distM = 3121;
    expect(s.questShot('dang-tay')).toBeUndefined();
  });
});

describe('H–J: reward storage, notices, save/resume and publication', () => {
  it.each(['owned', 'corrupt', 'write-failed', 'unavailable', 'success'] as const)(
    'handles keepsake storage: %s',
    (mode) => {
      const loaded: StorageResult<string[]> =
        mode === 'corrupt'
          ? { ok: false, reason: 'corrupt' }
          : { ok: true, value: mode === 'owned' ? ['sticker-km-0'] : [] };
      const added: StorageResult<string[]> =
        mode === 'write-failed' || mode === 'unavailable'
          ? { ok: false, reason: mode }
          : { ok: true, value: ['sticker-km-0'] };
      const {
        session: s,
        ride,
        write,
        addKeepsakes,
        loadKeepsakes,
        order,
      } = setup([quest()], '', loaded, added);
      start(s);
      active(s);
      visit(s, ride, 1000);
      write.mockClear();
      order.length = 0;
      expect(s.talkQuest()).toBe('success');
      expect(s.state.moneyVnd).toBe(2_061_000); // 2,000,000 + 61,000; ownership never removes cash.
      expect(loadKeepsakes).toHaveBeenCalled();
      expect(addKeepsakes).toHaveBeenCalledTimes(mode === 'owned' ? 0 : 1);
      expect(order).toEqual(mode === 'owned' ? ['save'] : ['keepsakes', 'save']);
      expect(write).toHaveBeenCalledTimes(1);
      expect(s.questNotice).toEqual({
        completed: [{ questId: 'letter', stepId: 'deliver' }],
        rewards: [
          {
            questId: 'letter',
            moneyVnd: 61_000,
            keepsakeIds: mode === 'owned' ? [] : ['sticker-km-0'],
          },
        ],
        keepsakesSaved: mode !== 'write-failed' && mode !== 'unavailable',
      });
      expect(write.mock.calls[0]?.[0].sim.moneyVnd).toBe(2_061_000);
      expect(write.mock.calls[0]?.[0].quests).toEqual(s.questLog);
      expect(s.toSave()).not.toHaveProperty('questNotice');
      const snapshot = useGameStore.getState();
      if (snapshot === null) throw new Error('No snapshot');
      expect(snapshot.questLog).toEqual(s.questLog);
      expect(snapshot.questNotice).toEqual(s.questNotice);
      expect(snapshot.sim.moneyVnd).toBe(2_061_000);
    },
  );
  it('default keepsake storage writes before the trip save', () => {
    const entries = new Map<string, string>();
    const order: string[] = [];
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => entries.get(key) ?? null,
        setItem: (key: string, value: string) => {
          entries.set(key, value);
          if (key.includes('keepsakes')) order.push('keepsakes');
        },
        removeItem: (key: string) => entries.delete(key),
      },
    });
    const ride: NetRideState = {
      segmentId: route.id,
      dir: 1,
      odometerM: 0,
      distM: 0,
      lateralM: 0,
      speedMps: 0,
      leanRad: 0,
    };
    const s = new SimSession(
      defaultMotorbike,
      difficulties,
      new URLSearchParams(),
      ride,
      { economy, quests: [quest()], haGiangPois: { ...route, routeId: route.id, pois: [] } },
      route,
      {
        write: () => {
          order.push('save');
          return true;
        },
      },
    );
    start(s);
    active(s);
    visit(s, ride, 1000);
    order.length = 0;
    expect(s.talkQuest()).toBe('success');
    expect(order).toEqual(['keepsakes', 'save']);
    expect(JSON.parse(entries.get('phuot-chibi:keepsakes:v1') ?? 'null')).toEqual({
      version: 1,
      ids: ['sticker-km-0'],
    });
  });
  it('debug URLs never read/write keepsakes, while persistent control does', () => {
    for (const query of ['seed=1', 'season=hoa-dao', '']) {
      const { session: s, ride, loadKeepsakes, addKeepsakes } = setup([quest()], query);
      start(s);
      active(s);
      visit(s, ride, 1000);
      expect(s.talkQuest()).toBe('success');
      expect(s.state.moneyVnd).toBe(2_061_000);
      if (query) expect(loadKeepsakes).not.toHaveBeenCalled();
      else expect(loadKeepsakes).toHaveBeenCalled();
      expect(addKeepsakes).toHaveBeenCalledTimes(query ? 0 : 1);
      expect(s.questNotice?.keepsakesSaved).toBe(query === '');
    }
  });
  it('two quests finish on one talk: cash sums, keepsakes deduplicate, only one save', () => {
    const { session: s, ride, write, addKeepsakes } = setup([quest('one'), quest('two')]);
    start(s);
    s.questLog.active = ['one', 'two'].map((questId) => ({
      questId,
      stepIndex: 0,
      damaged: false,
    }));
    visit(s, ride, 1000);
    write.mockClear();
    const observations: number[] = [];
    const unsubscribe = useGameStore.subscribe((snapshot) => {
      if (snapshot?.questLog?.doneIds.length === 2) observations.push(snapshot.sim.moneyVnd);
    });
    try {
      expect(s.talkQuest()).toBe('success');
    } finally {
      unsubscribe();
    }
    expect(s.state.moneyVnd).toBe(2_122_000); // 2,000,000 + 2 * 61,000.
    expect(s.questLog.doneIds).toEqual(['one', 'two']);
    expect(write).toHaveBeenCalledTimes(1);
    expect(addKeepsakes).toHaveBeenCalledWith(['sticker-km-0']);
    expect(s.questNotice?.completed).toEqual([
      { questId: 'one', stepId: 'deliver' },
      { questId: 'two', stepId: 'deliver' },
    ]);
    expect(s.questNotice?.rewards.map((r) => r.keepsakeIds)).toEqual([['sticker-km-0'], []]);
    expect(observations.length).toBeGreaterThan(0);
    expect(observations.every((m) => m === 2_122_000)).toBe(true);
  });
  it('notice appends sequential steps and keeps any previous write failure until dismissed', () => {
    const q = quest('chain', [
      { id: 'first', type: 'visit', at: giver },
      { id: 'last', type: 'visit', at: destination },
    ]);
    const {
      session: s,
      ride,
      addKeepsakes,
    } = setup([quest(), q], '', { ok: true, value: [] }, { ok: false, reason: 'write-failed' });
    start(s);
    active(s);
    visit(s, ride, 1000);
    expect(s.talkQuest()).toBe('success');
    active(s, q.id);
    visit(s, ride, 0);
    expect(s.talkQuest()).toBe('success');
    expect(s.questNotice?.completed).toHaveLength(2);
    expect(s.questNotice?.keepsakesSaved).toBe(false);
    addKeepsakes.mockReturnValue({ ok: true, value: ['sticker-km-0'] });
    visit(s, ride, 1000);
    expect(s.talkQuest()).toBe('success');
    expect(s.questNotice?.completed).toHaveLength(3);
    expect(s.questNotice?.keepsakesSaved).toBe(false);
    s.dismissQuestNotice();
    expect(s.questNotice).toBeNull();
    expect(useGameStore.getState()?.questNotice).toBeNull();
    s.preparing = true;
    start(s);
    expect(s.questNotice).toBeNull();
  });
  it('accept/save/resume/complete rewards exactly once and never persists notices', () => {
    const q = quest('chain', [
      { id: 'first', type: 'visit', at: giver },
      { id: 'last', type: 'visit', at: destination },
    ]);
    const source = setup([q]);
    start(source.session);
    visit(source.session, source.ride, 0);
    expect(source.session.acceptQuest(q.id)).toBe('success');
    expect(source.session.talkQuest()).toBe('success');
    expect(source.session.questNotice?.completed).toHaveLength(1);
    const parsed = parseSave(serializeSave(source.session.toSave()));
    if (!parsed.ok) throw new Error('Save did not parse');
    const target = setup([q]);
    target.session.questNotice = source.session.questNotice;
    expect(target.session.resume(parsed.save)).toBe('success');
    expect(target.session.questNotice).toBeNull();
    visit(target.session, target.ride, 1000);
    const money = target.session.state.moneyVnd;
    expect(target.session.talkQuest()).toBe('success');
    expect(target.session.state.moneyVnd).toBe(money + q.rewardVnd);
    expect(target.session.talkQuest()).toBe('unavailable');
    const again = setup([q]);
    expect(again.session.resume(target.session.toSave())).toBe('success');
    visit(again.session, again.ride, 1000);
    expect(again.session.talkQuest()).toBe('unavailable');
    expect(again.session.state.moneyVnd).toBe(money + q.rewardVnd);
    target.session.preparing = true;
    start(target.session);
    expect(target.session.questNotice).toBeNull();
  });
  it.each([false, true])('relaxed trip saves into the correct slot: group=%s', (group) => {
    const { session: s, ride, write, writeGroup } = setup();
    if (group) expect(s.enterGroup(room)).toBe(true);
    start(s);
    if (!group) s.difficulty = { ...difficulties.relaxed, failuresEnabled: false };
    visit(s, ride, 0);
    write.mockClear();
    writeGroup.mockClear();
    expect(s.acceptQuest('letter')).toBe('success');
    expect(write).toHaveBeenCalledTimes(group ? 0 : 1);
    expect(writeGroup).toHaveBeenCalledTimes(group ? 1 : 0);
    if (group) expect(writeGroup.mock.calls[0]?.[0]).toBe(room.code);
    visit(s, ride, 1000);
    write.mockClear();
    writeGroup.mockClear();
    expect(s.talkQuest()).toBe('success');
    expect(write).toHaveBeenCalledTimes(group ? 0 : 1);
    expect(writeGroup).toHaveBeenCalledTimes(group ? 1 : 0);
  });
});

describe('K–N: cargo affects fuel, fast travel, crashes and roadside choices', () => {
  it.each(['solo', 'driver'] as const)(
    '%s burns more fuel with 20 kg cargo, returns to baseline after deliver/abandon',
    (role) => {
      const q = quest('heavy', [
        {
          id: 'heavy',
          type: 'deliver',
          to: destination,
          cargo: [
            { id: 'heavy', size: 'bulky', slots: 1, weightKg: 18 },
            { id: 'small', size: 'small', volumeL: 4, weightKg: 2 },
          ],
        },
      ]);
      const loaded = setup([q]);
      const bare = setup([q]);
      for (const t of [loaded, bare]) {
        start(t.session);
        t.session.inventory = { camera: 1 };
        if (role === 'driver') pair(t.session, 'driver');
      }
      active(loaded.session, q.id);
      const advance = (s: SimSession, ride: NetRideState) => {
        const next = {
          ...ride,
          distM: ride.distM + 100,
          odometerM: ride.odometerM + 100,
          speedMps: 10,
        };
        const previous = { ...ride, speedMps: 10 };
        Object.assign(ride, next);
        s.commit(previous, ride, 10, 0.1, 0);
      };
      const fuel = loaded.session.state.fuelL;
      advance(loaded.session, loaded.ride);
      advance(bare.session, bare.ride);
      // Same 100 m, 10 s, grade .1: pack camera .8 kg; cargo adds 20 kg before driver tandemLoadKg.
      // 100 m = .1 km, base 2.7 L/100 km, 36 km/h gives 1.005, grade .1 gives 1.8.
      // Camera .8 + cargo 20 + driver passenger body 60 => solo 20.8 / driver 80.8 kg.
      const expectedUsed =
        ((0.1 * 2.7) / 100) *
        1.005 *
        1.8 *
        (1 + 0.005 * (20.8 + (role === 'driver' ? 60 : 0))) *
        loaded.session.difficulty.fuelMul;
      expect(fuel - loaded.session.state.fuelL).toBeCloseTo(expectedUsed, 12);
      expect(fuel - loaded.session.state.fuelL).toBeGreaterThan(fuel - bare.session.state.fuelL);
      for (const release of ['deliver', 'abandon']) {
        active(loaded.session, q.id);
        visit(loaded.session, loaded.ride, 1000);
        expect(
          release === 'deliver' ? loaded.session.talkQuest() : loaded.session.abandonQuest(q.id),
        ).toBe('success');
        loaded.session.closeMenu();
        Object.assign(loaded.session.state, structuredClone(bare.session.state));
        Object.assign(loaded.ride, bare.ride);
        advance(loaded.session, loaded.ride);
        advance(bare.session, bare.ride);
        expect(loaded.session.state.fuelL).toBeCloseTo(bare.session.state.fuelL, 12);
      }
    },
  );
  it('cargo blocks fast travel without position/money/time/save changes; unavailable takes priority', () => {
    const { session: s, ride, write } = setup();
    start(s);
    active(s);
    expect(s.fastTravel()).toBe('unavailable');
    visit(s, ride, 10_000);
    expect(s.fastTravel()).toBe('unavailable');
    visit(s, ride, 0);
    write.mockClear();
    const before = s.toSave(1);
    expect(s.fastTravel()).toBe('questCargo');
    expect(s.toSave(1)).toEqual(before);
    expect(write).not.toHaveBeenCalled();
    expect(s.abandonQuest('letter')).toBe('success');
    expect(s.fastTravel()).toBe('success');
    expect(ride.distM).toBe(1000);
  });
  it.each(['photo', 'visit', 'do'] as const)('noncargo %s quest permits fast travel', (type) => {
    const step: QuestStep =
      type === 'do'
        ? { id: 'step', type, at: destination, action: 'rest' }
        : { id: 'step', type, at: destination };
    const { session: s, ride } = setup([quest('no-cargo', [step])]);
    start(s);
    active(s, 'no-cargo');
    visit(s, ride, 0);
    expect(s.fastTravel()).toBe('success');
    expect(ride.distM).toBe(1000);
  });
  it.each([
    [10, 'light', false],
    [30, 'scrape', false],
    [50, 'heavy', true],
  ] as const)(
    'crash %s uses tier %s and saves damaged=%s in that crash',
    (impact, tier, damaged) => {
      const { session: s, ride, write, addKeepsakes } = setup();
      start(s);
      active(s);
      write.mockClear();
      expect(s.crash(impact)).toBe(true);
      expect(s.activeCrash?.tier).toBe(tier);
      expect(s.questLog.active[0]?.damaged).toBe(damaged);
      expect(write).toHaveBeenCalledTimes(1);
      expect(write.mock.calls[0]?.[0].quests?.active[0]?.damaged).toBe(damaged);
      s.endCrash();
      visit(s, ride, 1000);
      const money = s.state.moneyVnd;
      expect(s.talkQuest()).toBe('success');
      // 61,000 / 2 = 30,500, round UP to next 1,000 => 31,000.
      expect(s.state.moneyVnd - money).toBe(damaged ? 31_000 : 61_000);
      expect(addKeepsakes).toHaveBeenCalledWith(['sticker-km-0']);
    },
  );
  it('cliff fall marks cargo heavy before its only save and still gives full keepsakes', () => {
    const { session: s, ride, write, addKeepsakes } = setup();
    start(s);
    active(s);
    write.mockClear();
    expect(s.cliffFall({ minutes: 150, priceVnd: 400_000 })).toEqual({
      tripOver: false,
      paidVnd: 400_000,
    });
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0]?.[0].quests?.active[0]?.damaged).toBe(true);
    s.endRescue();
    visit(s, ride, 1000);
    const money = s.state.moneyVnd;
    expect(s.talkQuest()).toBe('success');
    expect(s.state.moneyVnd).toBe(money + 31_000);
    expect(addKeepsakes).toHaveBeenCalledWith(['sticker-km-0']);
  });
  it.each(['solo', 'driver', 'passenger', 'walker'] as const)(
    'partner crash only damages passenger cargo: %s',
    (role) => {
      const { session: s } = setup();
      start(s);
      active(s);
      if (role !== 'solo') pair(s, role);
      for (const tier of ['light', 'scrape'] as const) {
        s.partnerCrashed(tier);
        expect(s.questLog.active[0]?.damaged).toBe(false);
      }
      s.partnerCrashed('heavy');
      expect(s.questLog.active[0]?.damaged).toBe(role === 'passenger');
      if (role !== 'passenger') {
        pair(s, 'passenger');
        s.partnerCrashed('heavy');
        expect(s.questLog.active[0]?.damaged).toBe(true);
      }
    },
  );
  it.each(['volume', 'weight'] as const)(
    'roadside gainItem respects remaining %s after quest cargo, and allows it after removal',
    (dimension) => {
      // Water: 1.5 L / 1.6 kg. Cargo 39 L leaves 1 L, or 14 kg leaves 1 kg: neither fits water.
      const q = quest('full', [
        {
          id: 'full',
          type: 'deliver',
          to: destination,
          cargo: [
            {
              id: 'full',
              size: 'small',
              volumeL: dimension === 'volume' ? 39 : 1,
              weightKg: dimension === 'weight' ? 14 : 1,
            },
          ],
        },
      ]);
      const { session: s } = setup([q]);
      start(s);
      active(s, q.id);
      const event = {
        id: 'gift',
        weight: 1,
        maxPerTrip: 1,
        trigger: { kind: 'random' as const },
        choices: [{ id: 'take', effects: [{ type: 'gainItem' as const, item: 'water' as const }] }],
      };
      s.event = event;
      expect(s.choose('take')).toBe('success');
      expect(s.inventory.water ?? 0).toBe(0);
      expect(s.abandonQuest(q.id)).toBe('success');
      s.event = event;
      expect(s.choose('take')).toBe('success');
      expect(s.inventory.water).toBe(1);
    },
  );
});

it('accepts at a POI using its place kind and segment, then rejects receiving it at a stop', () => {
  const q = {
    ...quest('poi-giver'),
    giver: { kind: 'poi' as const, segmentId: route.id, id: food.id },
  };
  const { session: s, ride } = setup([q]);
  start(s);
  visit(s, ride, 0);
  expect(s.acceptQuest(q.id)).toBe('wrongPlace');
  visit(s, ride, 3000);
  expect(s.acceptQuest(q.id)).toBe('success');
});
it('remaining choice limits clamp to zero when resumed cargo exceeds both pack limits', () => {
  // Content may change after saving: 42 L / 16 kg cargo exceeds 40 L / 15 kg.
  const q = quest('overfull', [
    {
      id: 'overfull',
      type: 'deliver',
      to: destination,
      cargo: [{ id: 'overfull', size: 'small', volumeL: 42, weightKg: 16 }],
    },
  ]);
  const { session: s } = setup([q]);
  start(s);
  active(s, q.id);
  const event = {
    id: 'gift',
    weight: 1,
    maxPerTrip: 1,
    trigger: { kind: 'random' as const },
    choices: [{ id: 'take', effects: [{ type: 'gainItem' as const, item: 'water' as const }] }],
  };
  s.event = event;
  expect(s.choose('take')).toBe('success');
  expect(s.inventory.water ?? 0).toBe(0);
  expect(s.abandonQuest(q.id)).toBe('success');
  s.event = event;
  expect(s.choose('take')).toBe('success');
  expect(s.inventory.water).toBe(1);
});
it('load unavailable behaves as an empty collection and permits first keepsake reward', () => {
  const {
    session: s,
    ride,
    addKeepsakes,
  } = setup([quest()], '', { ok: false, reason: 'unavailable' });
  start(s);
  active(s);
  visit(s, ride, 1000);
  expect(s.talkQuest()).toBe('success');
  expect(addKeepsakes).toHaveBeenCalledWith(['sticker-km-0']);
  expect(s.questNotice?.keepsakesSaved).toBe(true);
  expect(s.state.moneyVnd).toBe(2_061_000);
});
it('failed trip save leaves the already written keepsake and applied reward intact', () => {
  const { session: s, ride, write, order } = setup();
  start(s);
  active(s);
  visit(s, ride, 1000);
  order.length = 0;
  write.mockClear();
  write.mockReturnValue(false);
  expect(s.talkQuest()).toBe('success');
  expect(s.questNotice?.keepsakesSaved).toBe(true);
  expect(s.saveFailed).toBe(true);
  expect(write).toHaveBeenCalledTimes(1);
  expect(order).toEqual(['keepsakes']); // mockReturnValue replaces write's recording callback.
  expect(s.questLog.doneIds).toEqual(['letter']);
  expect(s.state.moneyVnd).toBe(2_061_000);
  write.mockReturnValue(true);
  expect(s.saveNow()).toBe(true);
  expect(s.talkQuest()).toBe('unavailable');
  expect(s.state.moneyVnd).toBe(2_061_000);
});
it('fast travel checks direction, segment and tandem unavailability before cargo', () => {
  const { session: s, ride } = setup();
  start(s);
  active(s);
  visit(s, ride, 0);
  ride.dir = -1;
  expect(s.fastTravel()).toBe('unavailable');
  ride.dir = 1;
  ride.segmentId = 'branch';
  expect(s.fastTravel()).toBe('unavailable');
  ride.segmentId = route.id;
  pair(s, 'driver');
  expect(s.fastTravel()).toBe('unavailable');
  s.setTandem(undefined);
  expect(s.fastTravel()).toBe('questCargo');
  expect(s.abandonQuest('letter')).toBe('success');
  expect(s.fastTravel()).toBe('success');
});
it('heavy crash leaves quests without cargo undamaged, while cargo is damaged', () => {
  const photo = quest('photo', [{ id: 'photo', type: 'photo', at: giver }]);
  const { session: s } = setup([quest(), photo]);
  start(s);
  s.questLog.active = ['letter', 'photo'].map((questId) => ({
    questId,
    stepIndex: 0,
    damaged: false,
  }));
  expect(s.crash(50)).toBe(true);
  expect(s.questLog.active).toEqual([
    { questId: 'letter', stepIndex: 0, damaged: true },
    { questId: 'photo', stepIndex: 0, damaged: false },
  ]);
});
it('solo rack accepts exactly 3 slots / 40 kg, rejects either excess', () => {
  const rack = (id: string, slots: number, weightKg: number) =>
    quest(id, [
      {
        id: 'rack',
        type: 'deliver',
        to: destination,
        cargo: [{ id: 'rack', size: 'bulky', slots, weightKg }],
      },
    ]);
  const { session: s, ride } = setup([
    rack('old', 2, 39),
    rack('slots', 2, 1),
    rack('weight', 1, 1.1),
    rack('boundary', 1, 1),
  ]);
  start(s);
  active(s, 'old');
  visit(s, ride, 0);
  // Existing 2 slots / 39 kg: +2 slots exceeds 3; +1.1 kg exceeds 40; +1 / 1 fits exactly.
  expect(s.acceptQuest('slots')).toBe('overRackSlots');
  expect(s.acceptQuest('weight')).toBe('overRackWeight');
  expect(s.acceptQuest('boundary')).toBe('success');
});
