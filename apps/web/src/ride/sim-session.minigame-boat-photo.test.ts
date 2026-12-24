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
  timeOfDay,
  type MiniGameGrade,
  type NetRideState,
  type Poi,
  type Quest,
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
  settleBoatMiniGame(
    outcome: RoundOutcome,
    photoReady?: boolean,
  ): {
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
const claim = (day = DAY) => ({ gameId: 'boat', placeId: PIER, day });

describe('boat round without a photo', () => {
  it('still charges the trip but keeps the souvenir for another try today', () => {
    const { session } = atPier();
    expect(session.settleBoatMiniGame(outcome(), false)).toEqual({
      status: 'success',
      rewarded: false,
    });
    expect(session.state.moneyVnd).toBe(MONEY - FARE);
    expect(session.toSave(2).miniGameClaims ?? []).toEqual([]);
    expect(session.settleBoatMiniGame(outcome(), true)).toEqual({
      status: 'success',
      rewarded: true,
    });
    expect(session.state.moneyVnd).toBe(MONEY - 2 * FARE);
    expect(session.toSave(3).miniGameClaims).toEqual([claim()]);
  });
});
