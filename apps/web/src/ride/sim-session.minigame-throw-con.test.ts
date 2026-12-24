import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  items,
  maintenanceVnd,
  packLimits,
} from '@phuot/content';
import {
  finalizePrep,
  initEventState,
  parseSave,
  serializeSave,
  timeOfDay,
  type MiniGameGrade,
  type NetRideState,
  type Poi,
  type RoundOutcome,
  type SaveGame,
  type SeasonId,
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

const PLACE = 'du-gia';
const CON = 'qua-con-du-gia';
const QUEST_CHARM = 'moc-khoa-qua-con';

// Du Già lies on the loop, not on the main segment.
const segment = haGiangNetwork.segments.find((entry) =>
  entry.stops.some((stop) => stop.id === PLACE),
);
const duGia = segment?.stops.find((stop) => stop.id === PLACE);
const elsewhere = haGiangNetwork.segments
  .find((entry) => entry.id === haGiangRoute.id)
  ?.stops.find((stop) => stop.id !== PLACE);
if (!segment || !duGia || !elsewhere) throw new Error('Missing stops for the throw-con tests');

function poi(id: string): Poi {
  return {
    id,
    osmId: 'node/1',
    kind: 'food',
    name: 'Quán đầu bản',
    distM: duGia!.distM,
    lat: duGia!.lat,
    lon: duGia!.lon,
    offsetM: 0,
    segmentId: segment!.id,
  };
}

interface SetupOptions {
  owned?: string[];
  pois?: Poi[];
  // Passing the same box to a second session models the same device after a reload.
  collection?: string[];
}

function setup({ owned = [], pois = [], collection }: SetupOptions = {}) {
  const box = collection ?? [...owned];
  const ride: NetRideState = {
    segmentId: haGiangRoute.id,
    distM: 0,
    dir: 1,
    odometerM: 0,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
  };
  const write = vi.fn<(save: SaveGame) => boolean>(() => true);
  const persist = (ids: readonly string[]): StorageResult<string[]> => {
    for (const id of ids) if (!box.includes(id)) box.push(id);
    return { ok: true, value: [...box] };
  };
  const addKeepsakes = vi.fn(persist);
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    ride,
    { economy, haGiangPois: { ...haGiangPois, pois }, network: haGiangNetwork },
    haGiangRoute,
    {
      write,
      loadKeepsakes: (): StorageResult<string[]> => ({ ok: true, value: [...box] }),
      addKeepsakes,
    },
  );
  return { session, ride, write, addKeepsakes, persist, collection: box };
}
type Context = ReturnType<typeof setup>;

function start(session: SimSession) {
  const bike = bikes.find((entry) => entry.id === 'wave');
  if (bike === undefined) throw new Error('Missing bike');
  const prep = finalizePrep({
    difficulty: session.difficulty,
    seed: 1,
    startWeekday: 6,
    bike,
    maintain: [],
    inventory: { water: 2, camera: 1 },
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!prep.ok) throw new Error(prep.reason);
  session.startPrepared(prep, { bikeId: 'wave' });
}

function saveAtDuGia(seasonId: SeasonId = 'hoa-dao'): SaveGame {
  const { session } = setup();
  start(session);
  return {
    ...session.toSave(),
    seed: 1,
    seasonId,
    eventState: initEventState(1),
    pendingEventIds: [],
    ride: {
      distM: duGia!.distM,
      lateralM: 0,
      segmentId: segment!.id,
      dir: 1,
      odometerM: duGia!.distM,
    },
  };
}

function open(session: SimSession, target: Parameters<SimSession['openMenu']>[0]) {
  session.closeMenu();
  session.openMenu(target);
  // openMenu refuses silently, so every scene proves which menu it is really testing.
  expect(session.menu).toBe(target);
}

/** A trip restored in Du Già with the stop's menu open. */
function atDuGia(options: SetupOptions = {}, save = saveAtDuGia()): Context {
  const context = setup(options);
  expect(context.session.resume(save)).toBe('success');
  open(context.session, duGia!);
  context.write.mockClear();
  return context;
}

const today = (session: SimSession) => timeOfDay(session.state.clockMin).day;

function result(
  session: SimSession,
  grade: MiniGameGrade = 'good',
  at: { gameId?: string; placeId?: string; day?: number } = {},
): RoundOutcome {
  return { type: 'result', grade, gameId: 'throw-con', placeId: PLACE, day: today(session), ...at };
}
const skipped: RoundOutcome = { type: 'skipped', gameId: 'throw-con' };
const claimFor = (session: SimSession) => ({
  gameId: 'throw-con',
  placeId: PLACE,
  day: today(session),
});

const granted = { status: 'success', rewarded: true };
const noReward = { status: 'success', rewarded: false };
const unavailable = { status: 'unavailable', rewarded: false };
const storageUnavailable = { status: 'storageUnavailable', rewarded: false };

function expectNothingGranted({ session, addKeepsakes }: Context) {
  expect(addKeepsakes).not.toHaveBeenCalled();
  expect(earned).not.toHaveBeenCalled();
  expect(Object.hasOwn(session.toSave(), 'miniGameClaims')).toBe(false);
}

function expectShut(context: Context) {
  expect(context.session.throwConMiniGamePlaceId).toBeUndefined();
  expect(context.session.settleThrowConMiniGame(result(context.session))).toEqual(unavailable);
  expect(context.session.settleThrowConMiniGame(skipped)).toEqual(unavailable);
  expectNothingGranted(context);
}

describe('where the throw-con game opens', () => {
  it('opens only while the Du Già stop menu is open', () => {
    const context = atDuGia();
    expect(context.session.throwConMiniGamePlaceId).toBe(PLACE);
    context.session.closeMenu();
    expectShut(context);
  });

  it.each<SeasonId>(['nuoc-do', 'he-lua-xanh', 'lua-chin', 'tam-giac-mach', 'hoa-cai'])(
    'stays shut in season %s',
    (seasonId) => {
      expect(atDuGia().session.throwConMiniGamePlaceId).toBe(PLACE);
      const context = atDuGia({}, saveAtDuGia(seasonId));
      expect(context.session.seasonId).toBe(seasonId);
      expectShut(context);
    },
  );

  it.each(['quan-dau-ban', PLACE])('stays shut at a nearby POI with id %s', (id) => {
    const nearby = poi(id);
    const context = atDuGia({ pois: [nearby] });
    expect(context.session.throwConMiniGamePlaceId).toBe(PLACE);
    open(context.session, nearby);
    expectShut(context);
  });

  it('stays shut at another stop', () => {
    const context = atDuGia();
    expect(context.session.throwConMiniGamePlaceId).toBe(PLACE);
    context.session.closeMenu();
    Object.assign(context.ride, {
      segmentId: haGiangRoute.id,
      distM: elsewhere.distM,
      speedMps: 0,
    });
    open(context.session, elsewhere);
    expectShut(context);
  });

  it.each<{ name: string; at: { gameId?: string; placeId?: string; dayOffset?: number } }>([
    { name: 'another game', at: { gameId: 'weave' } },
    { name: 'another place', at: { placeId: elsewhere.id } },
    { name: 'yesterday', at: { dayOffset: -1 } },
    { name: 'tomorrow', at: { dayOffset: 1 } },
  ])('refuses a result from $name', ({ at: { dayOffset = 0, ...at } }) => {
    const context = atDuGia();
    const { session } = context;
    const stale = result(session, 'good', { ...at, day: today(session) + dayOffset });
    expect(session.settleThrowConMiniGame(stale)).toEqual(unavailable);
    expectNothingGranted(context);
    expect(session.settleThrowConMiniGame(result(session))).toEqual(granted);
  });
});

describe('settling the throw-con game', () => {
  it.each<{ name: string; grade?: MiniGameGrade }>([
    { name: 'skip' },
    { name: 'low', grade: 'low' },
    { name: 'pass', grade: 'pass' },
  ])('costs and records nothing on $name', ({ grade }) => {
    const context = atDuGia();
    const { session } = context;
    const before = structuredClone({ sim: session.state, inventory: session.inventory });
    const outcome = grade ? result(session, grade) : skipped;
    expect(session.settleThrowConMiniGame(outcome)).toEqual(noReward);
    expect({ sim: session.state, inventory: session.inventory }).toEqual(before);
    expectNothingGranted(context);
    expect(session.settleThrowConMiniGame(result(session))).toEqual(granted);
  });

  it.each([
    { name: 'without the quest keychain', owned: [] },
    { name: 'beside the quest keychain', owned: [QUEST_CHARM] },
  ])('grants the festival ball once $name and saves the claim', ({ owned }) => {
    const context = atDuGia({ owned });
    const { session, write, addKeepsakes, collection } = context;
    const before = structuredClone({ sim: session.state, inventory: session.inventory });
    expect(session.settleThrowConMiniGame(result(session))).toEqual(granted);
    expect(addKeepsakes).toHaveBeenCalledExactlyOnceWith([CON]);
    expect(earned).toHaveBeenCalledExactlyOnceWith([CON]);
    expect(collection).toEqual([...owned, CON]);
    expect({ sim: session.state, inventory: session.inventory }).toEqual(before);
    expect(write.mock.lastCall?.[0].miniGameClaims).toEqual([claimFor(session)]);

    expect(session.settleThrowConMiniGame(result(session))).toEqual(noReward);
    expect(addKeepsakes).toHaveBeenCalledTimes(1);
    expect(earned).toHaveBeenCalledTimes(1);
    expect(session.toSave().miniGameClaims).toEqual([claimFor(session)]);
  });

  it('keeps the claim and the keepsake through a reload', () => {
    const first = atDuGia();
    expect(first.session.settleThrowConMiniGame(result(first.session))).toEqual(granted);
    const written = first.write.mock.lastCall?.[0];
    if (written === undefined) throw new Error('The reward did not write a trip save');
    const parsed = parseSave(serializeSave(written));
    if (!parsed.ok) throw new Error(parsed.reason);
    earned.mockClear();

    const next = atDuGia({ collection: first.collection }, parsed.save);
    expect(next.session.settleThrowConMiniGame(result(next.session))).toEqual(noReward);
    expect(next.addKeepsakes).not.toHaveBeenCalled();
    expect(earned).not.toHaveBeenCalled();
    expect(next.collection).toEqual([CON]);
    expect(next.session.toSave().miniGameClaims).toEqual([claimFor(next.session)]);
  });

  it('reports no reward when the box refuses the write, then allows a retry', () => {
    const context = atDuGia();
    const { session, addKeepsakes, persist, collection } = context;
    addKeepsakes.mockReturnValue({ ok: false, reason: 'write-failed' });
    expect(session.settleThrowConMiniGame(result(session))).toEqual(storageUnavailable);
    expect(earned).not.toHaveBeenCalled();
    expect(Object.hasOwn(session.toSave(), 'miniGameClaims')).toBe(false);

    addKeepsakes.mockImplementation(persist);
    // An autosave must not hand out the refused keepsake behind the player's back.
    expect(session.saveNow()).toBe(true);
    expect(collection).toEqual([]);
    expect(session.settleThrowConMiniGame(result(session))).toEqual(granted);
    expect(collection).toEqual([CON]);
    expect(earned).toHaveBeenCalledExactlyOnceWith([CON]);
    expect(session.toSave().miniGameClaims).toEqual([claimFor(session)]);
  });
});
