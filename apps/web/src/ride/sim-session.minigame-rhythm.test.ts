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
  poiSegmentId,
  serializeSave,
  timeOfDay,
  type Inventory,
  type MiniGameGrade,
  type NetRideState,
  type Poi,
  type Quest,
  type QuestCargo,
  type RoundOutcome,
  type RouteStop,
  type SaveGame,
  type SeasonId,
  type SimState,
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

type Status = 'success' | 'unavailable';
interface Settlement {
  status: Status;
  rewarded: boolean;
}
// Khai báo theo hợp đồng để file vẫn qua typecheck khi SimSession chưa có ba trò này.
interface RhythmGames {
  readonly khenMiniGamePlaceId: string | undefined;
  settleKhenMiniGame(outcome: RoundOutcome): Settlement & { keepsake: boolean };
  readonly poundCakeMiniGamePlaceId: string | undefined;
  settlePoundCakeMiniGame(outcome: RoundOutcome): Settlement & { cake: 'packed' | 'eaten' | null };
  readonly shuttlecockMiniGamePlaceId: string | undefined;
  settleShuttlecockMiniGame(outcome: RoundOutcome): Settlement;
  readonly tripTitles: readonly string[];
}
type RhythmSession = SimSession & RhythmGames;

const OLD_TOWN = 'pho-co-dong-van';
const KHEN_CHARM = 'khen-nho';
const TITLE = 'shuttlecock-ace';

function stop(id: string): RouteStop {
  const found = haGiangNetwork.segments.flatMap((entry) => entry.stops).find((s) => s.id === id);
  if (!found) throw new Error(`Missing stop ${id}`);
  return found;
}

const homestays = haGiangPois.pois.filter(
  (entry) => entry.kind === 'lodging' && /homestay/i.test(entry.name),
);
const homestay = homestays[0];
const plainLodging = haGiangPois.pois.find(
  (entry) => entry.kind === 'lodging' && !/homestay/i.test(entry.name),
);
const homestayDiner = haGiangPois.pois.find(
  (entry) => entry.kind !== 'lodging' && /homestay/i.test(entry.name),
);
if (!homestay || !plainLodging || !homestayDiner)
  throw new Error('Missing POIs for the khen tests');

type Place = Poi | RouteStop;

function segmentOf(place: Place): string {
  if ('osmId' in place) return poiSegmentId(place, haGiangRoute.id);
  const segment = haGiangNetwork.segments.find((entry) => entry.stops.includes(place));
  if (!segment) throw new Error(`No segment holds ${place.id}`);
  return segment.id;
}

/** A shop standing exactly at a stop; it may even borrow the stop's id. */
function poiAt(place: RouteStop, id: string): Poi {
  return {
    id,
    osmId: 'node/1',
    kind: 'food',
    name: 'Quán đầu bản',
    distM: place.distM,
    lat: place.lat,
    lon: place.lon,
    offsetM: 0,
    segmentId: segmentOf(place),
  };
}

interface SetupOptions {
  pois?: Poi[];
  quests?: readonly Quest[];
  // Passing the same box to a second session models the same device after a reload.
  collection?: string[];
}

function setup({ pois = [], quests = [], collection = [] }: SetupOptions = {}) {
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
  const read = (): StorageResult<string[]> => ({ ok: true, value: [...collection] });
  const persist = (ids: readonly string[]): StorageResult<string[]> => {
    for (const id of ids) if (!collection.includes(id)) collection.push(id);
    return { ok: true, value: [...collection] };
  };
  const loadKeepsakes = vi.fn(read);
  const addKeepsakes = vi.fn(persist);
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    ride,
    { economy, haGiangPois: { ...haGiangPois, pois }, network: haGiangNetwork, quests },
    haGiangRoute,
    { write, loadKeepsakes, addKeepsakes },
  ) as RhythmSession;
  return { session, ride, write, loadKeepsakes, addKeepsakes, read, persist, collection };
}
type Context = ReturnType<typeof setup>;

function saveAt(place: Place, seasonId: SeasonId = 'hoa-dao'): SaveGame {
  const { session } = setup();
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
  const save = session.toSave();
  return {
    ...save,
    seed: 1,
    seasonId,
    // Low meters keep every reward visible instead of hiding it behind a cap.
    sim: { ...save.sim, stamina: 50, satiety: 40 },
    eventState: initEventState(1),
    pendingEventIds: [],
    ride: {
      distM: place.distM,
      lateralM: 0,
      segmentId: segmentOf(place),
      dir: 1,
      odometerM: place.distM,
    },
  };
}

function open({ session }: Context, target: Place) {
  session.closeMenu();
  session.endCutscene();
  session.openMenu(target);
  // openMenu refuses silently, so every scene proves which menu it is really testing.
  expect(session.menu).toBe(target);
}

function visit(context: Context, place: Place) {
  context.session.closeMenu();
  Object.assign(context.ride, { segmentId: segmentOf(place), distM: place.distM, speedMps: 0 });
  open(context, place);
}

interface SceneOptions extends SetupOptions {
  seasonId?: SeasonId;
  save?: SaveGame;
}

/** A trip restored at the place with its menu open and no writes counted yet. */
function at(place: Place, { seasonId, save, ...options }: SceneOptions = {}): Context {
  const context = setup({
    ...options,
    pois: options.pois ?? ('osmId' in place ? [place] : []),
  });
  expect(context.session.resume(save ?? saveAt(place, seasonId))).toBe('success');
  open(context, place);
  context.write.mockClear();
  return context;
}

const today = (session: SimSession) => timeOfDay(session.state.clockMin).day;
function nextDay({ session }: Context) {
  session.state = { ...session.state, clockMin: session.state.clockMin + 1440 };
}
function adjust({ session }: Context, sim: Partial<SimState>) {
  session.state = { ...session.state, ...sim };
}

type GameId = 'khen' | 'pound-cake' | 'shuttlecock';
function good(
  gameId: GameId,
  { session }: Context,
  over: { grade?: MiniGameGrade; gameId?: string; placeId?: string; day?: number } = {},
): RoundOutcome {
  const placeId = session.menu?.id;
  if (placeId === undefined) throw new Error('A round needs an open menu');
  return { type: 'result', grade: 'good', gameId, placeId, day: today(session), ...over };
}
const claim = (gameId: GameId, placeId: string, day: number) => ({ gameId, placeId, day });

function snapshot({ session, collection }: Context) {
  // savedAt cố định để hai ảnh chụp chỉ khác nhau khi chuyến đi thật sự đổi.
  return structuredClone({ save: session.toSave(1), collection });
}

function expectUntouched(context: Context, run: () => void) {
  const before = snapshot(context);
  context.write.mockClear();
  context.addKeepsakes.mockClear();
  run();
  expect(snapshot(context)).toEqual(before);
  expect(context.write).not.toHaveBeenCalled();
  expect(context.addKeepsakes).not.toHaveBeenCalled();
}

function reload(context: Context, place: Place, options: SetupOptions = {}): Context {
  const written = context.write.mock.lastCall?.[0];
  if (written === undefined) throw new Error('The reward did not write a trip save');
  const parsed = parseSave(serializeSave(written));
  if (!parsed.ok) throw new Error(parsed.reason);
  return at(place, { ...options, collection: context.collection, save: parsed.save });
}

interface Game {
  gameId: GameId;
  places: readonly string[];
  placeId(session: RhythmSession): string | undefined;
  settle(session: RhythmSession, outcome: RoundOutcome): Settlement;
  first: object;
  again: object;
  none: object;
}

const games: readonly Game[] = [
  {
    gameId: 'khen',
    places: [OLD_TOWN],
    placeId: (session) => session.khenMiniGamePlaceId,
    settle: (session, outcome) => session.settleKhenMiniGame(outcome),
    first: { rewarded: true, keepsake: true },
    again: { rewarded: true, keepsake: false },
    none: { rewarded: false, keepsake: false },
  },
  {
    gameId: 'pound-cake',
    places: ['meo-vac', 'du-gia'],
    placeId: (session) => session.poundCakeMiniGamePlaceId,
    settle: (session, outcome) => session.settlePoundCakeMiniGame(outcome),
    first: { rewarded: true, cake: 'packed' },
    again: { rewarded: true, cake: 'packed' },
    none: { rewarded: false, cake: null },
  },
  {
    gameId: 'shuttlecock',
    places: ['dinh-thu-ho-vuong', 'cot-co-lung-cu'],
    placeId: (session) => session.shuttlecockMiniGamePlaceId,
    settle: (session, outcome) => session.settleShuttlecockMiniGame(outcome),
    first: { rewarded: true },
    again: { rewarded: true },
    none: { rewarded: false },
  },
];

const success = (part: object) => ({ status: 'success', ...part });

describe.each(games)('$gameId: shared rules', (game) => {
  const { gameId, first, again, none } = game;
  const home = stop(game.places[0]!);
  const unavailable = { status: 'unavailable', ...none };
  const skipped: RoundOutcome = { type: 'skipped', gameId };

  function expectShut(context: Context, place: Place) {
    expect(game.placeId(context.session)).toBeUndefined();
    const outcome = good(gameId, context, { placeId: place.id });
    expectUntouched(context, () => {
      expect(game.settle(context.session, outcome)).toEqual(unavailable);
      expect(game.settle(context.session, skipped)).toEqual(unavailable);
    });
  }

  it.each(game.places)('opens and rewards at the stop %s', (id) => {
    const context = at(stop(id));
    expect(game.placeId(context.session)).toBe(id);
    expect(game.settle(context.session, good(gameId, context))).toEqual(success(first));
  });

  it('shuts together with the menu', () => {
    const context = at(home);
    const outcome = good(gameId, context);
    expect(game.placeId(context.session)).toBe(home.id);
    context.session.closeMenu();
    expect(game.placeId(context.session)).toBeUndefined();
    expectUntouched(context, () => {
      expect(game.settle(context.session, outcome)).toEqual(unavailable);
      expect(game.settle(context.session, skipped)).toEqual(unavailable);
    });
  });

  it.each(game.places)('stays shut at a shop borrowing the id of %s', (id) => {
    const place = stop(id);
    const shop = poiAt(place, id);
    const context = at(place, { pois: [shop] });
    expect(game.placeId(context.session)).toBe(id);
    open(context, shop);
    expectShut(context, shop);
  });

  it('stays shut at every other stop', () => {
    const context = at(home);
    expect(game.placeId(context.session)).toBe(home.id);
    const others = haGiangNetwork.segments
      .flatMap((segment) => segment.stops)
      .filter((entry) => !game.places.includes(entry.id));
    expect(others.length).toBeGreaterThan(5);
    for (const other of others) {
      visit(context, other);
      expectShut(context, other);
    }
  });

  it.each<{ name: string; over: { gameId?: string; placeId?: string; dayOffset?: number } }>([
    { name: 'another game', over: { gameId: 'weave' } },
    { name: 'another place', over: { placeId: 'yen-minh' } },
    { name: 'yesterday', over: { dayOffset: -1 } },
    { name: 'tomorrow', over: { dayOffset: 1 } },
  ])('refuses a result from $name', ({ over: { dayOffset = 0, ...over } }) => {
    const context = at(home);
    const stale = good(gameId, context, { ...over, day: today(context.session) + dayOffset });
    expectUntouched(context, () => {
      expect(game.settle(context.session, stale)).toEqual(unavailable);
    });
    expect(game.settle(context.session, good(gameId, context))).toEqual(success(first));
  });

  it('refuses a skip that belongs to another game', () => {
    const context = at(home);
    expectUntouched(context, () => {
      const foreign: RoundOutcome = { type: 'skipped', gameId: 'weave' };
      expect(game.settle(context.session, foreign)).toEqual(unavailable);
    });
  });

  it.each<{ name: string; grade?: MiniGameGrade }>([
    { name: 'skip' },
    { name: 'low', grade: 'low' },
    { name: 'pass', grade: 'pass' },
  ])('changes nothing on $name and keeps the reward for later', ({ grade }) => {
    const context = at(home);
    const outcome = grade ? good(gameId, context, { grade }) : skipped;
    expectUntouched(context, () => {
      expect(game.settle(context.session, outcome)).toEqual(success(none));
    });
    expect(game.settle(context.session, good(gameId, context))).toEqual(success(first));
  });

  it('rewards once a day with one save, and again the next day', () => {
    const context = at(home);
    const { session, write } = context;
    const day = today(session);
    expect(game.settle(session, good(gameId, context))).toEqual(success(first));
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.lastCall?.[0]).toMatchObject({
      sim: session.state,
      inventory: session.inventory,
      miniGameClaims: [claim(gameId, home.id, day)],
    });

    expectUntouched(context, () => {
      expect(game.settle(session, good(gameId, context))).toEqual(success(none));
    });

    nextDay(context);
    expect(game.settle(session, good(gameId, context))).toEqual(success(again));
    expect(session.toSave().miniGameClaims).toEqual([
      claim(gameId, home.id, day),
      claim(gameId, home.id, day + 1),
    ]);
  });

  it('keeps the claim and the reward through a reload', () => {
    const before = at(home);
    expect(game.settle(before.session, good(gameId, before))).toEqual(success(first));
    const context = reload(before, home);
    const { session } = context;
    expect(session.state).toEqual(before.session.state);
    expect(session.inventory).toEqual(before.session.inventory);
    expect(session.toSave().miniGameClaims).toEqual([claim(gameId, home.id, today(session))]);
    expectUntouched(context, () => {
      expect(game.settle(session, good(gameId, context))).toEqual(success(none));
    });
    nextDay(context);
    expect(game.settle(session, good(gameId, context))).toEqual(success(again));
  });
});

const otherSeasons: SeasonId[] = ['nuoc-do', 'he-lua-xanh', 'lua-chin', 'tam-giac-mach', 'hoa-cai'];

describe('seasons', () => {
  it.each(otherSeasons)('shuts only the shuttlecock game in %s', (seasonId) => {
    const place = stop('dinh-thu-ho-vuong');
    expect(at(place).session.shuttlecockMiniGamePlaceId).toBe(place.id);
    const context = at(place, { seasonId });
    expect(context.session.seasonId).toBe(seasonId);
    expect(context.session.shuttlecockMiniGamePlaceId).toBeUndefined();
    expectUntouched(context, () => {
      for (const outcome of [
        good('shuttlecock', context),
        { type: 'skipped', gameId: 'shuttlecock' } as const,
      ]) {
        expect(context.session.settleShuttlecockMiniGame(outcome)).toEqual({
          status: 'unavailable',
          rewarded: false,
        });
      }
    });
    expect(context.session.tripTitles).toEqual([]);
    expect(at(stop(OLD_TOWN), { seasonId }).session.khenMiniGamePlaceId).toBe(OLD_TOWN);
    expect(at(stop('meo-vac'), { seasonId }).session.poundCakeMiniGamePlaceId).toBe('meo-vac');
  });
});

describe('khen at homestays', () => {
  it.each(homestays)('opens and rewards at $id', (place) => {
    const context = at(place);
    expect(context.session.khenMiniGamePlaceId).toBe(place.id);
    expect(context.session.settleKhenMiniGame(good('khen', context))).toEqual(
      success({ rewarded: true, keepsake: true }),
    );
  });

  it.each([
    { name: 'lodging that is not a homestay', place: plainLodging },
    { name: 'a restaurant with homestay in its name', place: homestayDiner },
  ])('stays shut at $name', ({ place }) => {
    expect(at(homestay).session.khenMiniGamePlaceId).toBe(homestay.id);
    const context = at(place);
    expect(context.session.khenMiniGamePlaceId).toBeUndefined();
    expectUntouched(context, () => {
      expect(context.session.settleKhenMiniGame(good('khen', context))).toEqual({
        status: 'unavailable',
        rewarded: false,
        keepsake: false,
      });
    });
  });

  it('rewards each place once on the same day, but gives the keepsake only once', () => {
    const context = at(stop(OLD_TOWN), { pois: [homestay] });
    const { session, collection } = context;
    const day = today(session);
    expect(session.settleKhenMiniGame(good('khen', context))).toEqual(
      success({ rewarded: true, keepsake: true }),
    );
    visit(context, homestay);
    expect(session.settleKhenMiniGame(good('khen', context))).toEqual(
      success({ rewarded: true, keepsake: false }),
    );
    expect(session.state.stamina).toBe(70);
    expect(collection).toEqual([KHEN_CHARM]);
    expect(session.toSave().miniGameClaims).toEqual([
      claim('khen', OLD_TOWN, day),
      claim('khen', homestay.id, day),
    ]);
  });
});

describe('khen reward', () => {
  const town = stop(OLD_TOWN);

  it('adds exactly 10 stamina and nothing else to the trip', () => {
    const context = at(town);
    const { session } = context;
    const before = structuredClone({ sim: session.state, inventory: session.inventory });
    session.settleKhenMiniGame(good('khen', context));
    expect(session.state).toEqual({ ...before.sim, stamina: 60 });
    expect(session.inventory).toEqual(before.inventory);
  });

  it.each<{ name: string; sim: Partial<SimState>; stamina: number }>([
    { name: 'a healthy rider', sim: { stamina: 95 }, stamina: 100 },
    { name: 'a rider already at the cap', sim: { stamina: 100 }, stamina: 100 },
    { name: 'an injured rider', sim: { stamina: 65, injury: 'injured' }, stamina: 70 },
  ])('stops at the stamina cap of $name and still counts', ({ sim, stamina }) => {
    const context = at(town);
    const { session } = context;
    adjust(context, sim);
    expect(session.settleKhenMiniGame(good('khen', context))).toEqual(
      success({ rewarded: true, keepsake: true }),
    );
    expect(session.state.stamina).toBe(stamina);
    expect(session.toSave().miniGameClaims).toEqual([claim('khen', OLD_TOWN, today(session))]);
  });

  it('hands out the keepsake only the first time', () => {
    const context = at(town);
    const { session, addKeepsakes, collection } = context;
    session.settleKhenMiniGame(good('khen', context));
    expect(addKeepsakes).toHaveBeenCalledExactlyOnceWith([KHEN_CHARM]);
    expect(earned).toHaveBeenCalledExactlyOnceWith([KHEN_CHARM]);
    nextDay(context);
    session.settleKhenMiniGame(good('khen', context));
    expect(session.state.stamina).toBe(70);
    expect(addKeepsakes).toHaveBeenCalledTimes(1);
    expect(earned).toHaveBeenCalledTimes(1);
    expect(collection).toEqual([KHEN_CHARM]);
  });

  it('rewards stamina without a second keepsake when an older trip earned it', () => {
    const context = at(town, { collection: [KHEN_CHARM] });
    const { session, addKeepsakes } = context;
    expect(session.settleKhenMiniGame(good('khen', context))).toEqual(
      success({ rewarded: true, keepsake: false }),
    );
    expect(session.state.stamina).toBe(60);
    expect(addKeepsakes).not.toHaveBeenCalled();
    expect(earned).not.toHaveBeenCalled();
  });

  it.each<{ name: string; breakBox: (context: Context) => void }>([
    {
      name: 'refuses the write',
      breakBox: ({ addKeepsakes }) =>
        addKeepsakes.mockReturnValue({ ok: false, reason: 'write-failed' }),
    },
    {
      name: 'throws on the write',
      breakBox: ({ addKeepsakes }) =>
        addKeepsakes.mockImplementation(() => {
          throw new Error('quota');
        }),
    },
    {
      name: 'cannot be read',
      breakBox: ({ loadKeepsakes }) =>
        loadKeepsakes.mockReturnValue({ ok: false, reason: 'unavailable' }),
    },
    {
      name: 'throws on the read',
      breakBox: ({ loadKeepsakes }) =>
        loadKeepsakes.mockImplementation(() => {
          throw new Error('denied');
        }),
    },
  ])('still rewards stamina when the box $name, and leaves no debt', ({ breakBox }) => {
    const context = at(town);
    const { session, write, loadKeepsakes, addKeepsakes, read, persist, collection } = context;
    breakBox(context);
    expect(session.settleKhenMiniGame(good('khen', context))).toEqual(
      success({ rewarded: true, keepsake: false }),
    );
    expect(session.state.stamina).toBe(60);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.lastCall?.[0]).toMatchObject({
      sim: { stamina: 60 },
      miniGameClaims: [claim('khen', OLD_TOWN, today(session))],
    });
    expect(earned).not.toHaveBeenCalled();

    loadKeepsakes.mockImplementation(read);
    addKeepsakes.mockImplementation(persist);
    // An autosave must not hand out the refused keepsake behind the player's back.
    expect(session.saveNow()).toBe(true);
    expect(collection).toEqual([]);
    expect(session.settleKhenMiniGame(good('khen', context))).toEqual(
      success({ rewarded: false, keepsake: false }),
    );
    expect(collection).toEqual([]);

    nextDay(context);
    expect(session.settleKhenMiniGame(good('khen', context))).toEqual(
      success({ rewarded: true, keepsake: true }),
    );
    expect(collection).toEqual([KHEN_CHARM]);
  });
});

describe('pound-cake reward', () => {
  const market = stop('meo-vac');
  const packed = success({ rewarded: true, cake: 'packed' });
  const eaten = success({ rewarded: true, cake: 'eaten' });

  function carrying(cargo: QuestCargo): SetupOptions['quests'] {
    return [
      {
        id: 'load',
        giver: { kind: 'stop', segmentId: haGiangRoute.id, id: 'yen-minh' },
        steps: [
          {
            id: 'deliver',
            type: 'deliver',
            to: { kind: 'stop', segmentId: haGiangRoute.id, id: 'tp-ha-giang' },
            cargo: [cargo],
          },
        ],
        rewardVnd: 60_000,
        keepsakeIds: [],
      },
    ];
  }

  function scene(inventory: Inventory, cargo?: QuestCargo): Context {
    const context = at(market, cargo ? { quests: carrying(cargo) } : {});
    context.session.inventory = { ...inventory };
    if (cargo) {
      context.session.questLog = {
        active: [{ questId: 'load', stepIndex: 0, damaged: false }],
        doneIds: [],
      };
    }
    return context;
  }

  // 4 lít và 4 kg, để phần còn trống tính nhẩm được.
  const light: Inventory = { water: 2, camera: 1 };

  function expectPacked(context: Context) {
    const { session, write } = context;
    const before = structuredClone({ sim: session.state, inventory: session.inventory });
    expect(session.settlePoundCakeMiniGame(good('pound-cake', context))).toEqual(packed);
    expect(session.state).toEqual(before.sim);
    const inventory = {
      ...before.inventory,
      'dry-food': (before.inventory['dry-food'] ?? 0) + 1,
    };
    expect(session.inventory).toEqual(inventory);
    expect(write.mock.lastCall?.[0].inventory).toEqual(inventory);
  }

  function expectEaten(context: Context) {
    const { session, write } = context;
    const before = structuredClone({ sim: session.state, inventory: session.inventory });
    expect(session.settlePoundCakeMiniGame(good('pound-cake', context))).toEqual(eaten);
    // Đúng hiệu ứng một gói lương khô: no +25, thể lực +5.
    expect(session.state).toEqual({ ...before.sim, satiety: 65, stamina: 55 });
    expect(session.inventory).toEqual(before.inventory);
    expect(write.mock.lastCall?.[0].sim).toEqual(session.state);
    expect(session.toSave().miniGameClaims).toEqual([
      claim('pound-cake', market.id, today(session)),
    ]);
    expectUntouched(context, () => {
      expect(session.settlePoundCakeMiniGame(good('pound-cake', context))).toEqual(
        success({ rewarded: false, cake: null }),
      );
    });
  }

  it('packs the first cake', () => expectPacked(scene(light)));
  it('packs the fifth cake', () => expectPacked(scene({ ...light, 'dry-food': 4 })));
  it('eats the sixth cake', () => expectEaten(scene({ ...light, 'dry-food': 5 })));

  it('eats when the bag itself is too heavy', () => {
    // 14,8 kg: thêm 0,4 kg là quá 15 kg.
    expectEaten(scene({ 'tool-kit': 2, water: 4, 'fuel-can': 3, 'patch-kit': 3 }));
  });

  const small = (volumeL: number, weightKg: number): QuestCargo => ({
    id: 'parcel',
    size: 'small',
    volumeL,
    weightKg,
  });

  it('packs into the last free litre beside quest cargo', () => {
    expectPacked(scene(light, small(35, 1)));
  });
  it('eats when quest cargo takes the last litre', () => expectEaten(scene(light, small(36, 1))));
  it('packs beside heavy quest cargo that still leaves room', () => {
    expectPacked(scene(light, small(1, 10.5)));
  });
  it('eats when quest cargo takes the last kilo', () => expectEaten(scene(light, small(1, 11))));

  it('ignores bulky cargo, which rides on the rack', () => {
    expectPacked(scene(light, { id: 'crate', size: 'bulky', slots: 1, weightKg: 14 }));
  });
});

describe('shuttlecock title', () => {
  const palace = stop('dinh-thu-ho-vuong');
  const tower = stop('cot-co-lung-cu');

  it('changes only the ledger and names the title once however often it is won', () => {
    const context = at(palace);
    const { session } = context;
    const before = structuredClone({ sim: session.state, inventory: session.inventory });
    expect(session.tripTitles).toEqual([]);
    session.settleShuttlecockMiniGame(good('shuttlecock', context));
    expect({ sim: session.state, inventory: session.inventory }).toEqual(before);
    expect(session.tripTitles).toEqual([TITLE]);
    expect(context.addKeepsakes).not.toHaveBeenCalled();

    visit(context, tower);
    expect(session.settleShuttlecockMiniGame(good('shuttlecock', context))).toEqual(
      success({ rewarded: true }),
    );
    expect(session.toSave().miniGameClaims).toHaveLength(2);
    expect(session.tripTitles).toEqual([TITLE]);
  });

  it('needs a good round', () => {
    const context = at(palace);
    for (const grade of ['low', 'pass'] as const)
      context.session.settleShuttlecockMiniGame(good('shuttlecock', context, { grade }));
    expect(context.session.tripTitles).toEqual([]);
  });

  it('is not earned by another game', () => {
    const context = at(stop(OLD_TOWN));
    context.session.settleKhenMiniGame(good('khen', context));
    expect(context.session.tripTitles).toEqual([]);
  });

  it('survives a reload but does not leak into a new trip', () => {
    const before = at(palace);
    before.session.settleShuttlecockMiniGame(good('shuttlecock', before));
    expect(reload(before, palace).session.tripTitles).toEqual([TITLE]);
    expect(at(palace).session.tripTitles).toEqual([]);
  });
});
