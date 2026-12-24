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
  type Quest,
  type QuestStep,
  type RoundOutcome,
  type RouteStop,
  type SaveGame,
  type SimState,
} from '@phuot/shared';
import { SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';

afterEach(() => {
  useGameStore.setState(null, true);
});

// Khai báo theo hợp đồng để file vẫn qua typecheck khi SimSession chưa có trò chèo thuyền.
interface BoatGame {
  readonly boatMiniGamePlaceId: string | undefined;
  readonly canPlayBoatMiniGame: boolean;
  settleBoatMiniGame(outcome: RoundOutcome): {
    status: 'success' | 'unavailable' | 'insufficientFunds';
    rewarded: boolean;
  };
}
type BoatSession = SimSession & BoatGame;

const PIER = 'ma-pi-leng';
const FARE = 150_000;
const MONEY = 1_000_000;
const CLOCK_MIN = 1440 + 10 * 60;
const DAY = timeOfDay(CLOCK_MIN).day;

const mainStops = haGiangRoute.stops;
function stop(id: string): RouteStop {
  const found = mainStops.find((entry) => entry.id === id);
  if (!found) throw new Error(`Missing stop ${id}`);
  return found;
}
const pier = stop(PIER);

/** A shop standing exactly at the pier, borrowing its id. */
const pierShop: Poi = {
  id: PIER,
  osmId: 'node/1',
  kind: 'food',
  name: 'Quán bến thuyền',
  distM: pier.distM,
  lat: pier.lat,
  lon: pier.lon,
  offsetM: 0,
  segmentId: haGiangRoute.id,
};

interface SetupOptions {
  pois?: Poi[];
  quests?: readonly Quest[];
}

function setup({ pois = [], quests = [] }: SetupOptions = {}) {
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
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    ride,
    { economy, haGiangPois: { ...haGiangPois, pois }, network: haGiangNetwork, quests },
    haGiangRoute,
    {
      write,
      loadKeepsakes: () => ({ ok: true, value: [] }),
      addKeepsakes: (ids) => ({ ok: true, value: [...ids] }),
    },
  ) as BoatSession;
  return { session, ride, write };
}
type Context = ReturnType<typeof setup>;

function createSave(): SaveGame {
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
  const save = session.toSave(1);
  return {
    ...save,
    seed: 1,
    seasonId: 'hoa-dao',
    sim: {
      ...save.sim,
      moneyVnd: MONEY,
      stamina: 50,
      satiety: 80,
      hydration: 80,
      clockMin: CLOCK_MIN,
    },
    // Ba tiếng trên sông có thể gặp mưa hay sương; coi như đã gặp để không có sự kiện chen vào.
    eventState: { ...initEventState(1), fogSeen: true, counts: { 'rain-start': 1 } },
    pendingEventIds: [],
    ride: {
      distM: pier.distM,
      lateralM: 0,
      segmentId: haGiangRoute.id,
      dir: 1,
      odometerM: pier.distM,
    },
  };
}

// Mã chuyến và độ mòn xe là ngẫu nhiên, nên mọi cảnh phải bắt đầu từ cùng một chuyến mới so được.
const pierSave = createSave();

function open({ session }: Context, target: Poi | RouteStop) {
  session.closeMenu();
  session.endCutscene();
  session.openMenu(target);
  // openMenu refuses silently, so every scene proves which menu it is really testing.
  expect(session.menu).toBe(target);
}

interface Scene extends SetupOptions {
  save?: SaveGame;
  sim?: Partial<SimState>;
}

/** A trip restored at the pier with its menu open and no writes counted yet. */
function atPier({ save, sim, ...options }: Scene = {}): Context {
  const context = setup(options);
  const base = save ?? pierSave;
  expect(context.session.resume({ ...base, sim: { ...base.sim, ...sim } })).toBe('success');
  open(context, pier);
  context.write.mockClear();
  return context;
}

function outcome(
  grade: MiniGameGrade = 'good',
  at: { gameId?: string; placeId?: string; day?: number } = {},
): RoundOutcome {
  return { type: 'result', grade, gameId: 'boat', placeId: PIER, day: DAY, ...at };
}
const skipped: RoundOutcome = { type: 'skipped', gameId: 'boat' };
const claim = (day = DAY) => ({ gameId: 'boat', placeId: PIER, day });

const unavailable = { status: 'unavailable', rewarded: false };
const broke = { status: 'insufficientFunds', rewarded: false };
const rode = { status: 'success', rewarded: false };
const won = { status: 'success', rewarded: true };

/** The same scene answered with the plain boat button: the yardstick for every round. */
function plainTrip(scene: Scene = {}): SaveGame {
  const { session } = atPier(scene);
  expect(session.boat()).toBe('success');
  return session.toSave(1);
}

function expectRefused(
  { session, write }: Context,
  rounds: readonly RoundOutcome[],
  refusal: object = unavailable,
) {
  const before = session.toSave(1);
  const { menu } = session;
  write.mockClear();
  for (const round of rounds) expect(session.settleBoatMiniGame(round)).toEqual(refusal);
  expect(session.toSave(1)).toEqual(before);
  expect(session.menu).toBe(menu);
  expect(write).not.toHaveBeenCalled();
}

function lastWrite({ write }: Context): SaveGame {
  const save = write.mock.lastCall?.[0];
  if (save === undefined) throw new Error('Nothing was saved');
  return save;
}

describe('where the boat game opens', () => {
  it('opens at the pier and shuts with the menu', () => {
    const context = atPier();
    const { session } = context;
    expect(session.boatMiniGamePlaceId).toBe(PIER);
    expect(session.canPlayBoatMiniGame).toBe(true);
    session.closeMenu();
    expect(session.boatMiniGamePlaceId).toBeUndefined();
    expect(session.canPlayBoatMiniGame).toBe(false);
    expectRefused(context, [outcome(), skipped]);
  });

  it('stays shut at a shop borrowing the id of the pier', () => {
    const context = atPier({ pois: [pierShop] });
    expect(context.session.boatMiniGamePlaceId).toBe(PIER);
    open(context, pierShop);
    expect(context.session.boatMiniGamePlaceId).toBeUndefined();
    expect(context.session.canPlayBoatMiniGame).toBe(false);
    expectRefused(context, [outcome(), skipped]);
  });

  it('stays shut at every other stop of the main road', () => {
    const context = atPier();
    const others = mainStops.filter((entry) => entry.id !== PIER);
    expect(others.length).toBeGreaterThan(5);
    for (const other of others) {
      context.session.closeMenu();
      Object.assign(context.ride, { distM: other.distM, speedMps: 0 });
      open(context, other);
      expect(context.session.boatMiniGamePlaceId, other.id).toBeUndefined();
      expect(context.session.canPlayBoatMiniGame, other.id).toBe(false);
      expectRefused(context, [outcome(), outcome('good', { placeId: other.id }), skipped]);
    }
  });

  it.each([
    { moneyVnd: FARE, can: true },
    { moneyVnd: FARE - 1, can: false },
    { moneyVnd: 0, can: false },
  ])('with $moneyVnd dong the game can be played: $can', ({ moneyVnd, can }) => {
    const { session } = atPier({ sim: { moneyVnd } });
    expect(session.boatMiniGamePlaceId).toBe(PIER);
    expect(session.canPlayBoatMiniGame).toBe(can);
  });
});

describe('SimSession.settleBoatMiniGame: one real trip', () => {
  it.each<[string, RoundOutcome]>([
    ['skipped', skipped],
    ['low', outcome('low')],
    ['pass', outcome('pass')],
  ])('makes a %s round exactly one plain boat trip', (_, round) => {
    const { session } = atPier();
    expect(session.settleBoatMiniGame(round)).toEqual(rode);
    expect(session.toSave(1)).toEqual(plainTrip());
    expect(session.state.moneyVnd).toBe(MONEY - FARE);
    expect(session.state.clockMin).toBeCloseTo(CLOCK_MIN + 180, 6);
    expect(Object.hasOwn(session.toSave(), 'miniGameClaims')).toBe(false);
    expect(session.menu).toBe(pier);
    // Lượt chưa giỏi không làm mất phần thưởng của ngày hôm đó.
    expect(session.settleBoatMiniGame(outcome())).toEqual(won);
  });

  it('adds only the claim to a good trip and saves both together', () => {
    const context = atPier();
    const { session, write } = context;
    expect(session.settleBoatMiniGame(outcome())).toEqual(won);
    expect(session.toSave(1)).toEqual({ ...plainTrip(), miniGameClaims: [claim()] });
    expect(session.menu).toBe(pier);
    expect(write).toHaveBeenCalledTimes(1);
    const save = lastWrite(context);
    expect(save.sim).toEqual(session.state);
    expect(save.sim.moneyVnd).toBe(MONEY - FARE);
    expect(save.miniGameClaims).toEqual([claim()]);
  });

  it('sails and charges again on the same day without a second reward', () => {
    const { session } = atPier();
    expect(session.settleBoatMiniGame(outcome())).toEqual(won);
    expect(session.settleBoatMiniGame(outcome())).toEqual(rode);
    expect(session.state.moneyVnd).toBe(MONEY - 2 * FARE);
    expect(session.state.clockMin).toBeCloseTo(CLOCK_MIN + 360, 6);
    expect(session.toSave().miniGameClaims).toEqual([claim()]);
    expect(session.menu).toBe(pier);
  });

  it('remembers the claim through a reload, and rewards again the next day', () => {
    const before = atPier();
    expect(before.session.settleBoatMiniGame(outcome())).toEqual(won);
    const parsed = parseSave(serializeSave(lastWrite(before)));
    if (!parsed.ok) throw new Error(parsed.reason);
    const { session } = atPier({ save: parsed.save });
    expect(session.state).toEqual(before.session.state);
    expect(session.settleBoatMiniGame(outcome())).toEqual(rode);
    expect(session.toSave().miniGameClaims).toEqual([claim()]);

    session.state = { ...session.state, clockMin: CLOCK_MIN + 1440 };
    expect(session.settleBoatMiniGame(outcome('good', { day: DAY + 1 }))).toEqual(won);
    expect(session.state.moneyVnd).toBe(MONEY - 3 * FARE);
    expect(session.toSave().miniGameClaims).toEqual([claim(), claim(DAY + 1)]);
  });

  it('claims the day the round started when the trip runs past midnight', () => {
    const { session } = atPier({ sim: { clockMin: 1440 + 23 * 60 } });
    expect(session.settleBoatMiniGame(outcome('good', { day: 1 }))).toEqual(won);
    expect(timeOfDay(session.state.clockMin).day).toBe(2);
    expect(session.toSave().miniGameClaims).toEqual([claim(1)]);

    // Ngày cũ đã qua; sang ngày mới thì được thưởng lại.
    expect(session.settleBoatMiniGame(outcome('good', { day: 1 }))).toEqual(unavailable);
    expect(session.settleBoatMiniGame(outcome('good', { day: 2 }))).toEqual(won);
    expect(session.toSave().miniGameClaims).toEqual([claim(1), claim(2)]);
    expect(session.state.moneyVnd).toBe(MONEY - 2 * FARE);
  });
});

describe('SimSession.settleBoatMiniGame: refusals', () => {
  it.each<[string, RoundOutcome]>([
    ['another game', outcome('good', { gameId: 'weave' })],
    ['another game skipped', { type: 'skipped', gameId: 'weave' }],
    ['another place', outcome('good', { placeId: 'yen-minh' })],
    ['yesterday', outcome('good', { day: DAY - 1 })],
    ['tomorrow', outcome('good', { day: DAY + 1 })],
    ['a low round from another place', outcome('low', { placeId: 'yen-minh' })],
  ])('rejects %s without sailing', (_, round) => {
    const context = atPier();
    expectRefused(context, [round]);
    expect(context.session.settleBoatMiniGame(outcome())).toEqual(won);
  });

  it('changes nothing one dong short, and leaves the reward for later', () => {
    const context = atPier({ sim: { moneyVnd: FARE - 1 } });
    const { session } = context;
    expectRefused(context, [outcome(), outcome('low'), skipped], broke);
    expect(Object.hasOwn(session.toSave(), 'miniGameClaims')).toBe(false);
    session.state = { ...session.state, moneyVnd: FARE };
    expect(session.settleBoatMiniGame(outcome())).toEqual(won);
    expect(session.state.moneyVnd).toBe(0);
  });

  it('calls a foreign round unavailable even when the rider is broke', () => {
    const context = atPier({ sim: { moneyVnd: 0 } });
    expectRefused(context, [outcome('good', { day: DAY + 1 })]);
  });
});

describe('SimSession.settleBoatMiniGame: quests', () => {
  const at = { kind: 'stop' as const, segmentId: haGiangRoute.id, id: PIER };
  const sail = (id: string): QuestStep => ({ id, type: 'do', at, action: 'boat' });
  const quest = (steps: QuestStep[]): Quest => ({
    id: 'river',
    giver: at,
    steps,
    rewardVnd: 60_000,
    keepsakeIds: [],
  });
  function onQuest(steps: QuestStep[], sim: Partial<SimState> = {}): Context {
    const context = atPier({ quests: [quest(steps)], sim });
    context.session.questLog = {
      active: [{ questId: 'river', stepIndex: 0, damaged: false }],
      doneIds: [],
    };
    return context;
  }

  it.each<[string, RoundOutcome, object]>([
    ['skipped', skipped, rode],
    ['low', outcome('low'), rode],
    ['good', outcome(), won],
  ])('moves a boat step on by exactly one for a %s round', (_, round, result) => {
    // Hai bước thuyền liền nhau: báo tiến độ hai lần sẽ xong luôn cả nhiệm vụ.
    const { session } = onQuest([sail('first'), sail('second')]);
    expect(session.settleBoatMiniGame(round)).toEqual(result);
    expect(session.questLog).toEqual({
      active: [{ questId: 'river', stepIndex: 1, damaged: false }],
      doneIds: [],
    });
    expect(session.state.moneyVnd).toBe(MONEY - FARE);
  });

  it('pays a finished quest once and saves it with the claim', () => {
    const context = onQuest([sail('only')]);
    const { session } = context;
    expect(session.settleBoatMiniGame(outcome())).toEqual(won);
    expect(session.questLog).toEqual({ active: [], doneIds: ['river'] });
    expect(session.state.moneyVnd).toBe(MONEY - FARE + 60_000);
    const save = lastWrite(context);
    expect(save.quests).toEqual({ active: [], doneIds: ['river'] });
    expect(save.sim.moneyVnd).toBe(MONEY - FARE + 60_000);
    expect(save.miniGameClaims).toEqual([claim()]);

    expect(session.settleBoatMiniGame(outcome())).toEqual(rode);
    expect(session.state.moneyVnd).toBe(MONEY - 2 * FARE + 60_000);
  });

  it('judges the quest window by the hour the boat left, before midnight', () => {
    const evening: QuestStep = {
      id: 'evening',
      type: 'do',
      at,
      action: 'boat',
      window: { fromMin: 1380, toMin: 1439 },
    };
    const { session } = onQuest([evening], { clockMin: 1440 + 23 * 60 });
    expect(session.settleBoatMiniGame(outcome('good', { day: 1 }))).toEqual(won);
    expect(session.questLog.doneIds).toEqual(['river']);
  });

  it('does not move the quest when the round is refused or unpaid', () => {
    const context = onQuest([sail('only')], { moneyVnd: FARE - 1 });
    expectRefused(context, [outcome('good', { placeId: 'yen-minh' })]);
    expectRefused(context, [outcome(), skipped], broke);
    expect(context.session.questLog.active).toEqual([
      { questId: 'river', stepIndex: 0, damaged: false },
    ]);
  });
});
