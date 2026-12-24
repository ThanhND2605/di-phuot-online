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
const PLACE = 'test-route:2';

function setup(network = false) {
  const ride: NetRideState = {
    segmentId: network ? haGiangRoute.id : route.id,
    distM: 0,
    dir: 1,
    odometerM: 0,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
  };
  const write = vi.fn((save: SaveGame) => save.version === 1);
  const base = network ? haGiangRoute : route;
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
    { write },
  );
  return { session, write };
}

function freshSave(network = false): SaveGame {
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
  session.startPrepared(prep, { bikeId: 'wave' });
  return session.toSave();
}

interface Scene {
  eventId?: string;
  distM?: number;
  segmentId?: string;
  sim?: Partial<SimState>;
}

// The event is opened through the production restore path, exactly like a saved pending event.
function resumeAt(save: SaveGame, scene: Scene = {}) {
  const network = scene.segmentId !== undefined;
  const context = setup(network);
  const distM = scene.distM ?? 1200;
  const eventId = scene.eventId ?? 'corn-seller';
  const result = context.session.resume({
    ...save,
    sim: { ...save.sim, ...scene.sim },
    ride: {
      distM,
      lateralM: 0,
      ...(network ? { segmentId: scene.segmentId, dir: 1 as const, odometerM: distM } : {}),
    },
    pendingEventIds: [eventId],
  });
  expect(result).toBe('success');
  expect(context.session.event?.id).toBe(eventId);
  // Restoring must not save, so the write counts below belong to the action under test.
  expect(context.write).not.toHaveBeenCalled();
  return context;
}

function open(scene: Scene = {}) {
  return resumeAt(freshSave(scene.segmentId !== undefined), {
    ...scene,
    sim: {
      moneyVnd: 100_000,
      satiety: 40,
      stamina: 50,
      clockMin: CLOCK_MIN,
      ...scene.sim,
    },
  });
}

function outcome(
  grade: MiniGameGrade = 'good',
  at: { gameId?: string; placeId?: string; day?: number } = {},
): RoundOutcome {
  return { type: 'result', grade, gameId: 'corn', placeId: PLACE, day: DAY, ...at };
}

const skipped: RoundOutcome = { type: 'skipped', gameId: 'corn' };

function lastWrite(write: ReturnType<typeof setup>['write']): SaveGame {
  const save = write.mock.lastCall?.[0];
  if (save === undefined) throw new Error('Nothing was saved');
  return save;
}

function expectUntouched(context: ReturnType<typeof open>, before: SaveGame) {
  const { session, write } = context;
  expect(session.toSave(before.savedAt)).toEqual(before);
  expect(Object.hasOwn(session.toSave(), 'miniGameClaims')).toBe(false);
  expect(session.event?.id).toBe(before.pendingEventIds[0]);
  expect(write).not.toHaveBeenCalled();
}

afterEach(() => {
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
});

describe('corn seller choices that already exist', () => {
  it('buy still costs 20.000 and gives only 20 satiety', () => {
    const { session, write } = open();
    expect(session.choose('buy')).toBe('success');
    expect(session.state).toMatchObject({ moneyVnd: 80_000, satiety: 60, stamina: 50 });
    expect(session.event).toBeUndefined();
    expect(write).toHaveBeenCalledTimes(1);
    expect(Object.hasOwn(lastWrite(write), 'miniGameClaims')).toBe(false);
  });

  it('pass still changes nothing', () => {
    const { session } = open();
    const before = structuredClone(session.state);
    expect(session.choose('pass')).toBe('success');
    expect(session.state).toEqual(before);
    expect(session.event).toBeUndefined();
  });
});

describe('SimSession.cornMiniGamePlaceId', () => {
  it.each([
    [0, 'test-route:0'],
    [499, 'test-route:0'],
    [500, 'test-route:1'],
    [999, 'test-route:1'],
    [1000, 'test-route:2'],
    [1499, 'test-route:2'],
    // The end of the road belongs to the last 500 m cell, not to an empty one after it.
    [10_000, 'test-route:19'],
  ])('names the road cell at %i m', (distM, placeId) => {
    expect(open({ distM }).session.cornMiniGamePlaceId).toBe(placeId);
  });

  it('tells apart the same distance on two segments', () => {
    const loop = haGiangNetwork.segments.find((segment) => segment.id === 'vong-du-gia');
    if (loop === undefined) throw new Error('Missing loop segment');
    for (const segmentId of [haGiangRoute.id, loop.id]) {
      expect(open({ segmentId, distM: 1200 }).session.cornMiniGamePlaceId).toBe(`${segmentId}:2`);
    }
  });

  it('is empty without a corn seller event', () => {
    expect(open({ eventId: 'tea-invite' }).session.cornMiniGamePlaceId).toBeUndefined();
    const { session } = open();
    expect(session.cornMiniGamePlaceId).toBe(PLACE);
    session.choose('pass');
    expect(session.cornMiniGamePlaceId).toBeUndefined();
  });
});

describe('SimSession.settleCornMiniGame', () => {
  it('buys once and adds the good bonus and claim in a single save', () => {
    const { session, write } = open();
    expect(session.settleCornMiniGame(outcome())).toEqual({ status: 'success', rewarded: true });
    const expected = { moneyVnd: 80_000, satiety: 68, stamina: 55 };
    expect(session.state).toMatchObject(expected);
    expect(session.event).toBeUndefined();
    expect(write).toHaveBeenCalledTimes(1);
    const save = lastWrite(write);
    expect(save.sim).toMatchObject(expected);
    expect(save.miniGameClaims).toEqual([{ gameId: 'corn', placeId: PLACE, day: DAY }]);
    expect(save.pendingEventIds).toEqual([]);
    expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
  });

  it.each<[string, RoundOutcome]>([
    ['low', outcome('low')],
    ['pass', outcome('pass')],
    ['skipped', skipped],
  ])('gives only the normal purchase for a %s round', (_, round) => {
    const { session, write } = open();
    expect(session.settleCornMiniGame(round)).toEqual({ status: 'success', rewarded: false });
    expect(session.state).toMatchObject({ moneyVnd: 80_000, satiety: 60, stamina: 50 });
    expect(session.event).toBeUndefined();
    expect(write).toHaveBeenCalledTimes(1);
    expect(Object.hasOwn(lastWrite(write), 'miniGameClaims')).toBe(false);
  });

  it('cannot be settled or bought twice', () => {
    const { session, write } = open();
    session.settleCornMiniGame(outcome());
    const state = structuredClone(session.state);
    expect(session.settleCornMiniGame(outcome())).toEqual({
      status: 'unavailable',
      rewarded: false,
    });
    expect(session.choose('buy')).toBe('unavailable');
    expect(session.state).toEqual(state);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it.each(['buy', 'pass'])('refuses a round after the event ended with %s', (choice) => {
    const { session, write } = open();
    session.choose(choice);
    const before = session.toSave();
    expect(session.settleCornMiniGame(outcome())).toEqual({
      status: 'unavailable',
      rewarded: false,
    });
    expect(session.toSave(before.savedAt)).toEqual(before);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('refuses a corn round while another event is open', () => {
    const context = open({ eventId: 'tea-invite' });
    const before = context.session.toSave();
    expect(context.session.settleCornMiniGame(outcome())).toEqual({
      status: 'unavailable',
      rewarded: false,
    });
    expectUntouched(context, before);
  });

  it.each<[string, RoundOutcome]>([
    ['another game', outcome('good', { gameId: 'khen' })],
    ['another game skipped', { type: 'skipped', gameId: 'khen' }],
    ['another cell', outcome('good', { placeId: 'test-route:3' })],
    ['another segment', outcome('good', { placeId: 'vong-du-gia:2' })],
    ['yesterday', outcome('good', { day: DAY - 1 })],
    ['tomorrow', outcome('good', { day: DAY + 1 })],
    ['low grade from another cell', outcome('low', { placeId: 'test-route:3' })],
  ])('rejects a round from %s without touching the trip', (_, round) => {
    const context = open();
    const before = context.session.toSave();
    expect(context.session.settleCornMiniGame(round)).toEqual({
      status: 'unavailable',
      rewarded: false,
    });
    expectUntouched(context, before);
  });

  it.each<[string, RoundOutcome]>([
    ['good', outcome()],
    ['skipped', skipped],
  ])('refuses a %s round one dong short, keeping the event open', (_, round) => {
    const context = open({ sim: { moneyVnd: 19_999 } });
    const before = context.session.toSave();
    expect(context.session.settleCornMiniGame(round)).toEqual({
      status: 'insufficientFunds',
      rewarded: false,
    });
    expectUntouched(context, before);
  });

  it('sells with exactly 20.000 left', () => {
    const { session } = open({ sim: { moneyVnd: 20_000 } });
    expect(session.settleCornMiniGame(outcome())).toEqual({ status: 'success', rewarded: true });
    expect(session.state.moneyVnd).toBe(0);
  });

  it.each([
    { injury: 'none' as const, stamina: 98, cap: 100 },
    { injury: 'injured' as const, stamina: 68, cap: 70 },
    { injury: 'severe' as const, stamina: 40, cap: 40 },
  ])('caps the bonus when injury is $injury', ({ injury, stamina, cap }) => {
    const { session, write } = open({ sim: { injury, stamina, satiety: 75 } });
    expect(session.settleCornMiniGame(outcome())).toEqual({ status: 'success', rewarded: true });
    expect(session.state).toMatchObject({ satiety: 100, stamina: cap, injury });
    expect(lastWrite(write).sim).toMatchObject({ satiety: 100, stamina: cap });
  });

  function rewardedSave() {
    const { session, write } = open();
    expect(session.settleCornMiniGame(outcome()).rewarded).toBe(true);
    return lastWrite(write);
  }

  it('does not repeat the bonus after a reload at the same place and day', () => {
    const parsed = parseSave(serializeSave(rewardedSave()));
    if (!parsed.ok) throw new Error(parsed.reason);
    const { session, write } = resumeAt(parsed.save, { distM: 1499 });
    expect(session.settleCornMiniGame(outcome())).toEqual({ status: 'success', rewarded: false });
    expect(session.state).toMatchObject({ moneyVnd: 60_000, satiety: 88, stamina: 55 });
    expect(lastWrite(write).miniGameClaims).toEqual([{ gameId: 'corn', placeId: PLACE, day: DAY }]);
  });

  it.each([
    { name: 'next cell', distM: 1500, clockMin: CLOCK_MIN, placeId: 'test-route:3' },
    { name: 'next day', distM: 1200, clockMin: CLOCK_MIN + 1440, placeId: PLACE },
  ])('rewards again in the $name', ({ distM, clockMin, placeId }) => {
    const { session, write } = resumeAt(rewardedSave(), { distM, sim: { clockMin } });
    const day = timeOfDay(clockMin).day;
    expect(session.settleCornMiniGame(outcome('good', { placeId, day }))).toEqual({
      status: 'success',
      rewarded: true,
    });
    expect(lastWrite(write).miniGameClaims).toEqual([
      { gameId: 'corn', placeId: PLACE, day: DAY },
      { gameId: 'corn', placeId, day },
    ]);
  });
});
