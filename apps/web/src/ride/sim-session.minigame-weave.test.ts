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
  type Room,
  type RoundOutcome,
  type SaveGame,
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

const PLACE = 'cong-troi-quan-ba';
const SCARF = 'khan-tho-cam-cham';
const QUEST_SCARF = 'khan-tho-cam';

function stopOf(match: (id: string) => boolean) {
  const found = haGiangNetwork.segments
    .find((segment) => segment.id === haGiangRoute.id)
    ?.stops.find((stop) => match(stop.id));
  if (found === undefined) throw new Error('Missing stop on the main segment');
  return found;
}
const quanBa = stopOf((id) => id === PLACE);
const elsewhere = stopOf((id) => id !== PLACE);

// A POI right beside the gate, once with its own id and once reusing the stop id.
function poi(id: string): Poi {
  return {
    id,
    osmId: 'node/1',
    kind: 'food',
    name: 'Quán cạnh cổng trời',
    distM: quanBa.distM,
    lat: quanBa.lat,
    lon: quanBa.lon,
    offsetM: 0,
  };
}

const room: Room = {
  code: 'ABC234',
  hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
  seed: 1,
  difficultyId: 'real',
  seasonId: 'hoa-dao',
  status: 'riding',
};

interface SetupOptions {
  owned?: string[];
  query?: string;
  pois?: Poi[];
  // Passing the same box to a second session models the same device after a reload.
  collection?: string[];
}

function setup({ owned = [], query = '', pois = [], collection }: SetupOptions = {}) {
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
  const writeGroup = vi.fn<(code: string, save: SaveGame) => boolean>(() => true);
  const loadKeepsakes = vi.fn<() => StorageResult<string[]>>(() => ({
    ok: true,
    value: [...box],
  }));
  const persist = (ids: readonly string[]): StorageResult<string[]> => {
    for (const id of ids) if (!box.includes(id)) box.push(id);
    return { ok: true, value: [...box] };
  };
  const addKeepsakes = vi.fn(persist);
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois: { ...haGiangPois, pois }, network: haGiangNetwork },
    haGiangRoute,
    { write, writeGroup, loadKeepsakes, addKeepsakes },
  );
  return {
    session,
    ride,
    write,
    writeGroup,
    loadKeepsakes,
    addKeepsakes,
    persist,
    collection: box,
  };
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

function saveAtGate(): SaveGame {
  const { session } = setup();
  start(session);
  return {
    ...session.toSave(),
    seed: 1,
    seasonId: 'hoa-dao',
    eventState: initEventState(1),
    pendingEventIds: [],
    ride: {
      distM: quanBa.distM,
      lateralM: 0,
      segmentId: haGiangRoute.id,
      dir: 1,
      odometerM: quanBa.distM,
    },
  };
}

function open(session: SimSession, target: Parameters<SimSession['openMenu']>[0]) {
  session.closeMenu();
  session.openMenu(target);
  // openMenu refuses silently, so every scene proves which menu it is really testing.
  expect(session.menu).toBe(target);
}

/** A trip restored beside Quản Bạ with the gate's menu open. */
function atGate(options: Parameters<typeof setup>[0] = {}, save = saveAtGate()): Context {
  const context = setup(options);
  expect(context.session.resume(save)).toBe('success');
  open(context.session, quanBa);
  context.write.mockClear();
  return context;
}

const today = (session: SimSession) => timeOfDay(session.state.clockMin).day;

function result(
  session: SimSession,
  grade: MiniGameGrade = 'good',
  at: { gameId?: string; placeId?: string; day?: number } = {},
): RoundOutcome {
  return { type: 'result', grade, gameId: 'weave', placeId: PLACE, day: today(session), ...at };
}
const skipped: RoundOutcome = { type: 'skipped', gameId: 'weave' };
const claimFor = (session: SimSession) => ({
  gameId: 'weave',
  placeId: PLACE,
  day: today(session),
});

const granted = { status: 'success', rewarded: true };
const noReward = { status: 'success', rewarded: false };
const unavailable = { status: 'unavailable', rewarded: false };
const storageUnavailable = { status: 'storageUnavailable', rewarded: false };

function expectNoClaims(session: SimSession) {
  expect(Object.hasOwn(session.toSave(), 'miniGameClaims')).toBe(false);
}

function expectNothingGranted({ session, addKeepsakes }: Context) {
  expect(addKeepsakes).not.toHaveBeenCalled();
  expect(earned).not.toHaveBeenCalled();
  expectNoClaims(session);
}

function roundTrip(save: SaveGame): SaveGame {
  const parsed = parseSave(serializeSave(save));
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.save;
}

describe('where the weaving game opens', () => {
  it('opens only while the Quản Bạ stop menu is open', () => {
    const context = setup();
    expect(context.session.weaveMiniGamePlaceId).toBeUndefined();
    expect(context.session.resume(saveAtGate())).toBe('success');
    expect(context.session.weaveMiniGamePlaceId).toBeUndefined();
    open(context.session, quanBa);
    expect(context.session.weaveMiniGamePlaceId).toBe(PLACE);
    const outcome = result(context.session);
    context.session.closeMenu();
    expect(context.session.weaveMiniGamePlaceId).toBeUndefined();
    expect(context.session.settleWeaveMiniGame(outcome)).toEqual(unavailable);
    expect(context.session.settleWeaveMiniGame(skipped)).toEqual(unavailable);
    expectNothingGranted(context);
  });

  it.each(['quan-canh-cong', PLACE])('stays shut at a nearby POI with id %s', (id) => {
    const nearby = poi(id);
    const context = atGate({ pois: [nearby] });
    expect(context.session.weaveMiniGamePlaceId).toBe(PLACE);
    open(context.session, nearby);
    expect(context.session.weaveMiniGamePlaceId).toBeUndefined();
    expect(context.session.settleWeaveMiniGame(result(context.session))).toEqual(unavailable);
    expectNothingGranted(context);
  });

  it('stays shut at another stop', () => {
    const context = atGate();
    expect(context.session.weaveMiniGamePlaceId).toBe(PLACE);
    context.session.closeMenu();
    Object.assign(context.ride, { distM: elsewhere.distM, speedMps: 0 });
    open(context.session, elsewhere);
    expect(context.session.weaveMiniGamePlaceId).toBeUndefined();
    expect(context.session.settleWeaveMiniGame(result(context.session))).toEqual(unavailable);
    expectNothingGranted(context);
  });

  it.each<{ name: string; at: { gameId?: string; placeId?: string; dayOffset?: number } }>([
    { name: 'another game', at: { gameId: 'corn' } },
    { name: 'another place', at: { placeId: elsewhere.id } },
    { name: 'yesterday', at: { dayOffset: -1 } },
    { name: 'tomorrow', at: { dayOffset: 1 } },
  ])('refuses a result from $name', ({ at: { dayOffset = 0, ...at } }) => {
    const context = atGate();
    const { session } = context;
    const stale = result(session, 'good', { ...at, day: today(session) + dayOffset });
    expect(session.settleWeaveMiniGame(stale)).toEqual(unavailable);
    expectNothingGranted(context);
    expect(session.settleWeaveMiniGame(result(session))).toEqual(granted);
  });
});

describe('settling the weaving game', () => {
  it.each<{ name: string; grade?: MiniGameGrade }>([
    { name: 'skip' },
    { name: 'low', grade: 'low' },
    { name: 'pass', grade: 'pass' },
  ])('costs and records nothing on $name', ({ grade }) => {
    const context = atGate();
    const { session } = context;
    const before = structuredClone({ sim: session.state, inventory: session.inventory });
    const outcome = grade ? result(session, grade) : skipped;
    expect(session.settleWeaveMiniGame(outcome)).toEqual(noReward);
    expect({ sim: session.state, inventory: session.inventory }).toEqual(before);
    expectNothingGranted(context);
    expect(session.weaveMiniGamePlaceId).toBe(PLACE);
    expect(session.settleWeaveMiniGame(result(session))).toEqual(granted);
  });

  it.each([
    { name: 'without the quest scarf', owned: [] },
    { name: 'beside the quest scarf', owned: [QUEST_SCARF] },
  ])('grants the indigo scarf once $name and saves the claim', ({ owned }) => {
    const context = atGate({ owned });
    const { session, write, addKeepsakes, collection } = context;
    const before = structuredClone({ sim: session.state, inventory: session.inventory });
    expect(session.settleWeaveMiniGame(result(session))).toEqual(granted);
    expect(addKeepsakes).toHaveBeenCalledExactlyOnceWith([SCARF]);
    expect(earned).toHaveBeenCalledExactlyOnceWith([SCARF]);
    expect(collection).toEqual([...owned, SCARF]);
    expect({ sim: session.state, inventory: session.inventory }).toEqual(before);
    expect(write.mock.lastCall?.[0].miniGameClaims).toEqual([claimFor(session)]);

    expect(session.settleWeaveMiniGame(result(session))).toEqual(noReward);
    expect(addKeepsakes).toHaveBeenCalledTimes(1);
    expect(earned).toHaveBeenCalledTimes(1);
    expect(session.toSave().miniGameClaims).toEqual([claimFor(session)]);
  });

  it('does not grant, wear or claim again for an owned scarf on a later day', () => {
    const save = saveAtGate();
    const context = atGate(
      { owned: [SCARF] },
      { ...save, sim: { ...save.sim, clockMin: save.sim.clockMin + 1440 } },
    );
    expect(context.session.settleWeaveMiniGame(result(context.session))).toEqual(noReward);
    expectNothingGranted(context);
  });

  it.each([false, true])(
    'keeps the claim and the scarf through a trip save (group=%s)',
    (group) => {
      const first = setup();
      const restore = (session: SimSession, save: SaveGame) =>
        group
          ? session.resumeGroup({ ...room, difficultyId: save.difficultyId }, save)
          : session.resume(save);
      expect(restore(first.session, saveAtGate())).toBe('success');
      open(first.session, quanBa);
      expect(first.session.settleWeaveMiniGame(result(first.session))).toEqual(granted);
      const written = group ? first.writeGroup.mock.lastCall?.[1] : first.write.mock.lastCall?.[0];
      if (written === undefined) throw new Error('The reward did not write a trip save');
      const saved = roundTrip(written);
      expect(saved.miniGameClaims).toEqual([claimFor(first.session)]);
      earned.mockClear();

      const next = setup({ collection: first.collection });
      expect(restore(next.session, saved)).toBe('success');
      open(next.session, quanBa);
      expect(next.session.settleWeaveMiniGame(result(next.session))).toEqual(noReward);
      expect(next.addKeepsakes).not.toHaveBeenCalled();
      expect(earned).not.toHaveBeenCalled();
      expect(next.session.toSave().miniGameClaims).toEqual([claimFor(next.session)]);
    },
  );
});

describe('when the keepsake box cannot be used', () => {
  it.each([
    {
      name: 'refuses the write',
      fail: (context: Context) =>
        context.addKeepsakes.mockReturnValue({ ok: false, reason: 'write-failed' }),
    },
    {
      name: 'throws on write',
      fail: (context: Context) =>
        context.addKeepsakes.mockImplementation(() => {
          throw new Error('keepsake disk offline');
        }),
    },
  ])('reports no reward when storage $name, then allows a retry', ({ fail }) => {
    const context = atGate();
    const { session, addKeepsakes, persist, collection } = context;
    fail(context);
    expect(session.settleWeaveMiniGame(result(session))).toEqual(storageUnavailable);
    expect(addKeepsakes).toHaveBeenCalledTimes(1);
    expect(earned).not.toHaveBeenCalled();
    expectNoClaims(session);
    expect(session.weaveMiniGamePlaceId).toBe(PLACE);

    addKeepsakes.mockImplementation(persist);
    expect(session.settleWeaveMiniGame(result(session))).toEqual(granted);
    expect(collection).toEqual([SCARF]);
    expect(earned).toHaveBeenCalledExactlyOnceWith([SCARF]);
    expect(session.toSave().miniGameClaims).toEqual([claimFor(session)]);
  });

  it('wears the scarf only once when an autosave runs between failure and retry', () => {
    const context = atGate();
    const { session, addKeepsakes, persist, collection } = context;
    addKeepsakes.mockReturnValue({ ok: false, reason: 'write-failed' });
    expect(session.settleWeaveMiniGame(result(session))).toEqual(storageUnavailable);

    addKeepsakes.mockImplementation(persist);
    expect(session.saveNow()).toBe(true);
    session.settleWeaveMiniGame(result(session));
    expect(collection).toEqual([SCARF]);
    expect(earned).toHaveBeenCalledExactlyOnceWith([SCARF]);
    expect(session.toSave().miniGameClaims?.length ?? 0).toBeLessThanOrEqual(1);
  });

  it('can still be won after a failed grant is saved and restored', () => {
    const first = atGate();
    first.addKeepsakes.mockReturnValue({ ok: false, reason: 'write-failed' });
    expect(first.session.settleWeaveMiniGame(result(first.session))).toEqual(storageUnavailable);
    const saved = roundTrip(first.session.toSave());
    expect(Object.hasOwn(saved, 'miniGameClaims')).toBe(false);

    const next = atGate({}, saved);
    expect(next.session.settleWeaveMiniGame(result(next.session))).toEqual(granted);
    expect(next.collection).toEqual([SCARF]);
  });

  it('does not guess ownership when the box cannot be read', () => {
    const context = atGate({ owned: [SCARF] });
    context.loadKeepsakes.mockReturnValue({ ok: false, reason: 'unavailable' });
    expect(context.session.settleWeaveMiniGame(result(context.session))).toEqual(
      storageUnavailable,
    );
    expectNothingGranted(context);
  });

  it('never touches the box or records a claim in a debug trip', () => {
    const context = setup({ query: 'km=1' });
    const { session, ride } = context;
    start(session);
    Object.assign(ride, { distM: quanBa.distM, speedMps: 0 });
    open(session, quanBa);
    expect(session.settleWeaveMiniGame(result(session)).rewarded).toBe(false);
    expect(context.loadKeepsakes).not.toHaveBeenCalled();
    expectNothingGranted(context);
  });
});
