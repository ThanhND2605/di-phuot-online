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
  type RoundOutcome,
  type Route,
  type SaveGame,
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

// Khai báo theo hợp đồng để file vẫn qua typecheck khi SimSession chưa có trò lùa dê.
interface HerdGame {
  readonly herdMiniGamePlaceId: string | undefined;
  settleHerdMiniGame(outcome: RoundOutcome): {
    status: 'success' | 'unavailable';
    rewarded: boolean;
    keepsake: boolean;
  };
}
type HerdSession = SimSession & HerdGame;

const HERD = 'dan-de-qua-duong';
const BELL = 'chuong-de';
const CLOCK_MIN = 1440 + 10 * 60;
const DAY = timeOfDay(CLOCK_MIN).day;
const PLACE = 'test-route:2';

const route: Route = {
  schemaVersion: 1,
  id: 'test-route',
  name: 'Test',
  attribution: [],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  lengthM: 10_000,
  points: [0, 10_000].map((distM) => ({ distM, x: distM, y: 0, elevM: 0, lat: 0, lon: 0 })),
  stops: [0, 10_000].map((distM) => ({
    id: `stop-${distM}`,
    name: 'Stop',
    kind: 'rest',
    distM,
    lat: 0,
    lon: 0,
    offsetM: 0,
  })),
};

// Passing the same box to a second session models the same device after a reload.
function setup(network = false, collection: string[] = []) {
  const base = network ? haGiangRoute : route;
  const ride: NetRideState = {
    segmentId: base.id,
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
    {
      economy,
      haGiangPois: network ? haGiangPois : { ...route, routeId: route.id, pois: [] },
      ...(network ? { network: haGiangNetwork } : {}),
    },
    base,
    { write, loadKeepsakes, addKeepsakes },
  ) as HerdSession;
  return { session, ride, write, loadKeepsakes, addKeepsakes, read, persist, collection };
}
type Context = ReturnType<typeof setup>;

function createSave(network: boolean): SaveGame {
  const { session } = setup(network);
  const bike = bikes.find((entry) => entry.id === 'wave');
  if (bike === undefined) throw new Error('Missing bike');
  const prep = finalizePrep({
    difficulty: session.difficulty,
    seed: session.seed,
    startWeekday: 6,
    bike,
    maintain: [],
    inventory: { water: 2, camera: 1 },
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!prep.ok) throw new Error(prep.reason);
  session.startPrepared(prep, { bikeId: 'wave', seasonId: 'hoa-dao' });
  const save = session.toSave(1);
  // Mid meters keep every change visible instead of hiding it behind a cap.
  return {
    ...save,
    seed: 1,
    sim: { ...save.sim, stamina: 50, satiety: 40, hydration: 50, clockMin: CLOCK_MIN },
    // Coi như đã gặp mưa và sương để thời tiết không chen thêm sự kiện vào giữa lúc chờ dê.
    eventState: { ...initEventState(1), fogSeen: true, counts: { 'rain-start': 1 } },
  };
}
// Mã chuyến và độ mòn xe là ngẫu nhiên, nên mọi cảnh phải bắt đầu từ cùng một chuyến mới so được.
const roadSave = createSave(false);
const networkSave = createSave(true);

interface Scene {
  save?: SaveGame;
  eventIds?: string[];
  distM?: number;
  segmentId?: string;
  sim?: Partial<SimState>;
  collection?: string[];
}

function sceneSave(scene: Scene): SaveGame {
  const network = scene.segmentId !== undefined;
  const save = scene.save ?? (network ? networkSave : roadSave);
  const distM = scene.distM ?? 1200;
  return {
    ...save,
    sim: { ...save.sim, ...scene.sim },
    ride: {
      distM,
      lateralM: 0,
      ...(network ? { segmentId: scene.segmentId, dir: 1 as const, odometerM: distM } : {}),
    },
    pendingEventIds: scene.eventIds ?? [HERD],
  };
}

/** The event is opened through the production restore path, like a saved pending event. */
function open(scene: Scene = {}): Context {
  const context = setup(scene.segmentId !== undefined, scene.collection);
  const save = sceneSave(scene);
  expect(context.session.resume(save)).toBe('success');
  expect(context.session.event?.id).toBe(save.pendingEventIds[0]);
  expect(context.write).not.toHaveBeenCalled();
  return context;
}

/** The same scene answered with the plain 'cho' button: the yardstick for every round. */
function waited(scene: Scene = {}): SaveGame {
  const { session } = open(scene);
  expect(session.choose('cho')).toBe('success');
  return session.toSave(1);
}

function outcome(
  grade: MiniGameGrade = 'good',
  at: { gameId?: string; placeId?: string; day?: number } = {},
): RoundOutcome {
  return { type: 'result', grade, gameId: 'herd', placeId: PLACE, day: DAY, ...at };
}
const skipped: RoundOutcome = { type: 'skipped', gameId: 'herd' };
const claim = (placeId = PLACE, day = DAY) => ({ gameId: 'herd', placeId, day });

const unavailable = { status: 'unavailable', rewarded: false, keepsake: false };
const plain = { status: 'success', rewarded: false, keepsake: false };
const watered = { status: 'success', rewarded: true, keepsake: false };
const firstWin = { status: 'success', rewarded: true, keepsake: true };

function lastWrite({ write }: Context): SaveGame {
  const save = write.mock.lastCall?.[0];
  if (save === undefined) throw new Error('Nothing was saved');
  return save;
}

function reparsed(save: SaveGame): SaveGame {
  const parsed = parseSave(serializeSave(save));
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.save;
}

function expectRefused(context: Context, rounds: readonly RoundOutcome[]) {
  const { session, write, addKeepsakes, collection } = context;
  const before = structuredClone({ save: session.toSave(1), collection });
  const openEvent = session.event;
  write.mockClear();
  for (const round of rounds) expect(session.settleHerdMiniGame(round)).toEqual(unavailable);
  expect({ save: session.toSave(1), collection }).toEqual(before);
  expect(session.event).toBe(openEvent);
  expect(write).not.toHaveBeenCalled();
  expect(addKeepsakes).not.toHaveBeenCalled();
}

describe('SimSession.herdMiniGamePlaceId', () => {
  it.each([
    [0, 'test-route:0'],
    [499, 'test-route:0'],
    [500, 'test-route:1'],
    [1499, 'test-route:2'],
    // The end of the road belongs to the last 500 m cell, not to an empty one after it.
    [10_000, 'test-route:19'],
  ])('names the road cell at %i m', (distM, placeId) => {
    expect(open({ distM }).session.herdMiniGamePlaceId).toBe(placeId);
  });

  it('tells apart the same distance on two segments', () => {
    for (const segmentId of [haGiangRoute.id, 'vong-du-gia']) {
      expect(open({ segmentId }).session.herdMiniGamePlaceId).toBe(`${segmentId}:2`);
    }
  });

  it('keeps the cell where the event opened even if the bike rolls on', () => {
    const { session, ride } = open();
    ride.distM = 3000;
    expect(session.herdMiniGamePlaceId).toBe(PLACE);
    expect(session.settleHerdMiniGame(outcome('good', { placeId: 'test-route:6' }))).toEqual(
      unavailable,
    );
    expect(session.settleHerdMiniGame(outcome())).toEqual(firstWin);
  });

  it('takes the cell when a queued herd finally opens, not when it was queued', () => {
    const { session, ride } = open({ eventIds: ['tea-invite', HERD] });
    expect(session.herdMiniGamePlaceId).toBeUndefined();
    ride.distM = 1700;
    expect(session.choose('pass')).toBe('success');
    expect(session.event?.id).toBe(HERD);
    expect(session.herdMiniGamePlaceId).toBe('test-route:3');
  });

  it('exists only while the herd is on the road', () => {
    const { session } = open();
    expect(session.herdMiniGamePlaceId).toBe(PLACE);
    expect(session.cornMiniGamePlaceId).toBeUndefined();
    session.choose('dat-xe');
    expect(session.event).toBeUndefined();
    expect(session.herdMiniGamePlaceId).toBeUndefined();
  });
});

describe('SimSession.settleHerdMiniGame: the wait', () => {
  it.each<[string, RoundOutcome]>([
    ['skipped', skipped],
    ['low', outcome('low')],
    ['pass', outcome('pass')],
  ])('makes a %s round exactly the plain wait, in one save', (_, round) => {
    const context = open();
    const { session, write, addKeepsakes } = context;
    expect(session.settleHerdMiniGame(round)).toEqual(plain);
    expect(session.toSave(1)).toEqual(waited());
    expect(session.state.clockMin).toBeCloseTo(CLOCK_MIN + 10, 6);
    expect(session.event).toBeUndefined();
    expect(write).toHaveBeenCalledTimes(1);
    expect(Object.hasOwn(lastWrite(context), 'miniGameClaims')).toBe(false);
    expect(addKeepsakes).not.toHaveBeenCalled();
  });

  it('gives a good round the wait, 15 water, the claim and the bell in one save', () => {
    const context = open();
    const { session, write, addKeepsakes, collection } = context;
    const reference = waited();
    expect(session.settleHerdMiniGame(outcome())).toEqual(firstWin);
    expect(session.toSave(1)).toEqual({
      ...reference,
      sim: { ...reference.sim, hydration: reference.sim.hydration + 15 },
      miniGameClaims: [claim()],
    });
    expect(session.event).toBeUndefined();
    expect(write).toHaveBeenCalledTimes(1);
    const save = lastWrite(context);
    expect(save.sim).toEqual(session.state);
    expect(save.miniGameClaims).toEqual([claim()]);
    expect(save.pendingEventIds).toEqual([]);
    expect(reparsed(save)).toEqual(save);
    expect(addKeepsakes).toHaveBeenCalledExactlyOnceWith([BELL]);
    expect(earned).toHaveBeenCalledExactlyOnceWith([BELL]);
    expect(collection).toEqual([BELL]);
  });

  it('stops the water at the cap and still counts the round', () => {
    const { session } = open({ sim: { hydration: 95 } });
    expect(session.settleHerdMiniGame(outcome())).toEqual(firstWin);
    expect(session.state.hydration).toBe(100);
    expect(session.toSave().miniGameClaims).toEqual([claim()]);
  });

  it('claims the day the round was played when the wait runs past midnight', () => {
    const { session } = open({ sim: { clockMin: 2 * 1440 - 5 } });
    expect(session.settleHerdMiniGame(outcome('good', { day: 1 }))).toEqual(firstWin);
    expect(timeOfDay(session.state.clockMin).day).toBe(2);
    expect(session.toSave().miniGameClaims).toEqual([claim(PLACE, 1)]);
  });
});

describe('SimSession.settleHerdMiniGame: refusals', () => {
  it.each<[string, RoundOutcome]>([
    ['another game', outcome('good', { gameId: 'corn' })],
    ['another game skipped', { type: 'skipped', gameId: 'corn' }],
    ['another cell', outcome('good', { placeId: 'test-route:3' })],
    ['another segment', outcome('good', { placeId: 'vong-du-gia:2' })],
    ['yesterday', outcome('good', { day: DAY - 1 })],
    ['tomorrow', outcome('good', { day: DAY + 1 })],
    ['a low round from another cell', outcome('low', { placeId: 'test-route:3' })],
  ])('rejects %s and leaves the herd waiting', (_, round) => {
    const context = open();
    expectRefused(context, [round]);
    expect(context.session.settleHerdMiniGame(outcome())).toEqual(firstWin);
  });

  it('rejects a herd round while another event is open', () => {
    expectRefused(open({ eventIds: ['corn-seller'] }), [outcome(), skipped]);
  });

  it.each(['cho', 'dat-xe'])('rejects a round after the rider already chose %s', (choice) => {
    const context = open();
    expect(context.session.choose(choice)).toBe('success');
    expectRefused(context, [outcome(), skipped]);
  });

  it('cannot be settled twice', () => {
    const { session, write } = open();
    expect(session.settleHerdMiniGame(outcome())).toEqual(firstWin);
    const before = session.toSave(1);
    for (const round of [outcome(), skipped])
      expect(session.settleHerdMiniGame(round)).toEqual(unavailable);
    expect(session.choose('cho')).toBe('unavailable');
    expect(session.toSave(1)).toEqual(before);
    expect(write).toHaveBeenCalledTimes(1);
  });
});

describe('SimSession.settleHerdMiniGame: once per cell and day', () => {
  /** A won trip after a reload; the same device keeps its keepsake box. */
  function won() {
    const context = open();
    expect(context.session.settleHerdMiniGame(outcome())).toEqual(firstWin);
    return { save: reparsed(lastWrite(context)), collection: context.collection };
  }

  it('only waits on a second good round in the same cell and day', () => {
    // 1499 m vẫn nằm trong ô thứ 2.
    const scene: Scene = { ...won(), distM: 1499 };
    const context = open(scene);
    expect(context.session.settleHerdMiniGame(outcome())).toEqual(plain);
    expect(context.session.toSave(1)).toEqual(waited(scene));
    expect(lastWrite(context).miniGameClaims).toEqual([claim()]);
    expect(context.addKeepsakes).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'next cell', distM: 1500, clockMin: CLOCK_MIN + 10, placeId: 'test-route:3', day: DAY },
    { name: 'next day', distM: 1200, clockMin: CLOCK_MIN + 1440, placeId: PLACE, day: DAY + 1 },
  ])('gives water again in the $name, but no second bell', ({ distM, clockMin, placeId, day }) => {
    const scene: Scene = { ...won(), distM, sim: { clockMin, hydration: 50 } };
    const context = open(scene);
    const reference = waited(scene);
    expect(context.session.settleHerdMiniGame(outcome('good', { placeId, day }))).toEqual(watered);
    expect(context.session.state).toEqual({
      ...reference.sim,
      hydration: reference.sim.hydration + 15,
    });
    expect(lastWrite(context).miniGameClaims).toEqual([claim(), claim(placeId, day)]);
    expect(context.addKeepsakes).not.toHaveBeenCalled();
    expect(context.collection).toEqual([BELL]);
  });
});

describe('SimSession.settleHerdMiniGame: a broken keepsake box', () => {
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
  ])('still gives water when the box $name, and leaves no debt', ({ breakBox }) => {
    const context = open();
    const { session, write, loadKeepsakes, addKeepsakes, read, persist, collection } = context;
    const reference = waited();
    breakBox(context);
    expect(session.settleHerdMiniGame(outcome())).toEqual(watered);
    expect(session.state.hydration).toBe(reference.sim.hydration + 15);
    expect(session.event).toBeUndefined();
    expect(write).toHaveBeenCalledTimes(1);
    expect(lastWrite(context).sim).toEqual(session.state);
    expect(lastWrite(context).miniGameClaims).toEqual([claim()]);
    expect(earned).not.toHaveBeenCalled();

    loadKeepsakes.mockImplementation(read);
    addKeepsakes.mockImplementation(persist);
    // An autosave must not hand out the refused bell behind the player's back.
    expect(session.saveNow()).toBe(true);
    expect(collection).toEqual([]);

    // The bell is still winnable at the next rewarded herd.
    const next = open({
      save: reparsed(lastWrite(context)),
      collection,
      sim: { clockMin: CLOCK_MIN + 1440 },
    });
    expect(collection).toEqual([]);
    expect(next.session.settleHerdMiniGame(outcome('good', { day: DAY + 1 }))).toEqual(firstWin);
    expect(collection).toEqual([BELL]);
  });
});
