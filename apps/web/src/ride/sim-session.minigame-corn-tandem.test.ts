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
  timeOfDay,
  type NetRideState,
  type RoundOutcome,
  type Route,
  type SaveGame,
} from '@phuot/shared';
import { SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';

// Ngồi sau đi qua ô 500 m khác giữa lượt: gánh ngô phải giữ ô lúc sự kiện mở.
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

const CLOCK_MIN = 1440 + 10 * 60;
const DAY = timeOfDay(CLOCK_MIN).day;
const OPEN_PLACE = 'test-route:2'; // 1000–1499 m
const MOVED_PLACE = 'test-route:3'; // 1500–1999 m

function createSession() {
  const ride: NetRideState = {
    segmentId: route.id,
    distM: 0,
    dir: 1,
    odometerM: 0,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
  };
  const write = vi.fn((save: SaveGame) => save.version === 1);
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    ride,
    { economy, haGiangPois: { ...route, routeId: route.id, pois: [] } },
    route,
    { write },
  );
  return { session, write };
}

function freshSave(): SaveGame {
  const { session } = createSession();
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
  session.startPrepared(prep, { bikeId: 'wave' });
  return session.toSave();
}

// Mở gánh ngô qua đường khôi phục lưu, giống lúc sự kiện đang chờ được nạp lại.
function openCornAt(distM: number) {
  const save = freshSave();
  const context = createSession();
  const result = context.session.resume({
    ...save,
    sim: { ...save.sim, moneyVnd: 100_000, satiety: 40, stamina: 50, clockMin: CLOCK_MIN },
    ride: { distM, lateralM: 0 },
    pendingEventIds: ['corn-seller'],
  });
  expect(result).toBe('success');
  expect(context.session.event?.id).toBe('corn-seller');
  expect(context.write).not.toHaveBeenCalled();
  return context;
}

afterEach(() => {
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
});

describe('corn seller while the passenger rides across a cell boundary', () => {
  it('keeps the cell chosen when the event opened and settles the round there', () => {
    const { session, write } = openCornAt(1200);
    expect(session.cornMiniGamePlaceId).toBe(OPEN_PLACE);

    // Giống World.commit: vị trí xe được cập nhật sang ô 500 m tiếp theo, sự kiện vẫn mở.
    session.rideState.distM = 1600;
    expect(session.event?.id).toBe('corn-seller');

    const round: RoundOutcome = {
      type: 'result',
      grade: 'good',
      gameId: 'corn',
      placeId: OPEN_PLACE,
      day: DAY,
    };
    expect(session.settleCornMiniGame(round)).toEqual({ status: 'success', rewarded: true });
    expect(session.state).toMatchObject({ moneyVnd: 80_000, satiety: 68, stamina: 55 });
    expect(session.event).toBeUndefined();
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.lastCall?.[0].miniGameClaims).toEqual([
      { gameId: 'corn', placeId: OPEN_PLACE, day: DAY },
    ]);
  });

  it('gives no bonus for a round claimed at the cell the rider moved into', () => {
    const { session, write } = openCornAt(1200);
    session.rideState.distM = 1600;

    const round: RoundOutcome = {
      type: 'result',
      grade: 'good',
      gameId: 'corn',
      placeId: MOVED_PLACE,
      day: DAY,
    };
    const result = session.settleCornMiniGame(round);
    expect(result.rewarded).toBe(false);
    expect(session.state.satiety).not.toBe(68);
    const claims = write.mock.lastCall?.[0].miniGameClaims ?? [];
    expect(claims.some((claim) => claim.placeId === MOVED_PLACE)).toBe(false);
  });
});
