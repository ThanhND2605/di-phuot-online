import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  eventDefs,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  items,
  maintenanceVnd,
  packLimits,
  seasonById,
} from '@phuot/content';
import {
  applyChoice,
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
const INVENTORY = { 'patch-kit': 2, water: 2 };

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

// Seed and season are pinned: waiting moves the clock, and weather must not differ between runs.
function freshSave(network = false): SaveGame {
  const { session } = setup(network);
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
  return { ...session.toSave(), seed: 1, seasonId: 'hoa-dao', eventState: initEventState(1) };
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
  const eventId = scene.eventId ?? 'flat-tyre';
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

function brokenSave(scene: Scene = {}, extra: Partial<SaveGame> = {}): SaveGame {
  const save = freshSave(scene.segmentId !== undefined);
  return {
    ...save,
    inventory: { ...INVENTORY },
    ...extra,
    sim: {
      ...save.sim,
      moneyVnd: 200_000,
      satiety: 40,
      hydration: 60,
      stamina: 50,
      clockMin: CLOCK_MIN,
      faults: ['flatTyre', 'brokenChain'],
      bike: { ...save.sim.bike, tyre: 20 },
    },
  };
}

function open(scene: Scene = {}, extra: Partial<SaveGame> = {}) {
  return resumeAt(brokenSave(scene, extra), scene);
}

function outcome(
  grade: MiniGameGrade = 'good',
  at: { gameId?: string; placeId?: string; day?: number } = {},
): RoundOutcome {
  return { type: 'result', grade, gameId: 'patch', placeId: PLACE, day: DAY, ...at };
}

const skipped: RoundOutcome = { type: 'skipped', gameId: 'patch' };
const claim = { gameId: 'patch', placeId: PLACE, day: DAY };

function lastWrite(write: ReturnType<typeof setup>['write']): SaveGame {
  const save = write.mock.lastCall?.[0];
  if (save === undefined) throw new Error('Nothing was saved');
  return save;
}

function expectUntouched(context: ReturnType<typeof open>, before: SaveGame) {
  const { session, write } = context;
  expect(session.toSave(before.savedAt)).toEqual(before);
  expect(session.event?.id).toBe(before.pendingEventIds[0]);
  expect(write).not.toHaveBeenCalled();
}

// The content recipe with only the waiting time replaced, run through the shared event rules.
function patchedAfter(minutes: number, session: SimSession, before: SaveGame) {
  const recipe = eventDefs
    .find((event) => event.id === 'flat-tyre')
    ?.choices.find((choice) => choice.id === 'patch');
  if (recipe === undefined) throw new Error('Missing patch recipe');
  const result = applyChoice(
    before.sim,
    before.inventory,
    {
      ...recipe,
      effects: recipe.effects.map((effect) =>
        effect.type === 'wait' ? { ...effect, minutes } : effect,
      ),
    },
    {
      ...session.difficulty,
      staminaMul: session.difficulty.staminaMul * seasonById(session.seasonId).coldStaminaMul,
    },
    items,
    packLimits,
  );
  if (!result.ok) throw new Error(result.reason);
  return result;
}

function expectWaited(session: SimSession, before: SaveGame, minutes: number) {
  const expected = patchedAfter(minutes, session, before);
  expect(session.state).toEqual(expected.state);
  expect(session.inventory).toEqual(expected.inventory);
  expect(session.state.clockMin).toBeCloseTo(before.sim.clockMin + minutes, 6);
}

afterEach(() => {
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
});

describe('flat tyre choices that already exist', () => {
  it('patch uses one kit, waits 20 minutes and repairs only the tyre', () => {
    const { session, write } = open();
    const before = session.toSave();
    expect(session.choose('patch')).toBe('success');
    expectWaited(session, before, 20);
    expect(session.state.faults).toEqual(['brokenChain']);
    expect(session.state.bike.tyre).toBe(50);
    expect(session.inventory).toEqual({ 'patch-kit': 1, water: 2 });
    // Guards the oracle: a shorter wait really leaves a different body state.
    expect(patchedAfter(10, session, before).state.satiety).toBeGreaterThan(session.state.satiety);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('mechanic still costs 150.000 and 45 minutes and keeps the kits', () => {
    const { session } = open();
    expect(session.choose('mechanic')).toBe('success');
    expect(session.state.moneyVnd).toBe(50_000);
    expect(session.state.clockMin).toBeCloseTo(CLOCK_MIN + 45, 6);
    expect(session.state.faults).toEqual(['brokenChain']);
    expect(session.inventory).toEqual(INVENTORY);
  });

  it('walk still leaves the tyre flat and takes nothing', () => {
    const { session } = open();
    const before = structuredClone(session.state);
    expect(session.choose('walk')).toBe('success');
    expect(session.state).toEqual(before);
    expect(session.inventory).toEqual(INVENTORY);
  });
});

describe('SimSession patch mini game availability', () => {
  it('can be played while the tyre is flat and a kit is carried', () => {
    const { session } = open();
    expect(session.canPlayPatchMiniGame).toBe(true);
    expect(session.patchMiniGamePlaceId).toBe(PLACE);
  });

  it('cannot be played without a kit', () => {
    const { session } = open({}, { inventory: { water: 2 } });
    expect(session.patchMiniGamePlaceId).toBe(PLACE);
    expect(session.canPlayPatchMiniGame).toBe(false);
  });

  it('cannot be played once the fault is already gone', () => {
    const save = brokenSave();
    const { session } = resumeAt(save, { sim: { faults: [] } });
    expect(session.canPlayPatchMiniGame).toBe(false);
  });

  it.each([
    [0, 'test-route:0'],
    [499, 'test-route:0'],
    [500, 'test-route:1'],
    [1499, 'test-route:2'],
    [10_000, 'test-route:19'],
  ])('names the road cell at %i m', (distM, placeId) => {
    expect(open({ distM }).session.patchMiniGamePlaceId).toBe(placeId);
  });

  it('tells apart the same distance on two segments', () => {
    const loop = haGiangNetwork.segments.find((segment) => segment.id === 'vong-du-gia');
    if (loop === undefined) throw new Error('Missing loop segment');
    for (const segmentId of [haGiangRoute.id, loop.id]) {
      expect(open({ segmentId, distM: 1200 }).session.patchMiniGamePlaceId).toBe(`${segmentId}:2`);
    }
  });

  it('is closed during other events and after the event ends', () => {
    const other = open({ eventId: 'tea-invite' }).session;
    expect(other.canPlayPatchMiniGame).toBe(false);
    expect(other.patchMiniGamePlaceId).toBeUndefined();
    const { session } = open();
    expect(session.patchMiniGamePlaceId).toBe(PLACE);
    session.choose('walk');
    expect(session.patchMiniGamePlaceId).toBeUndefined();
    expect(session.canPlayPatchMiniGame).toBe(false);
  });
});

describe('SimSession.settlePatchMiniGame', () => {
  it('patches in 10 minutes and saves the repair and claim together', () => {
    const { session, write } = open();
    const before = session.toSave();
    expect(session.settlePatchMiniGame(outcome())).toEqual({ status: 'success', rewarded: true });
    expectWaited(session, before, 10);
    expect(session.state.faults).toEqual(['brokenChain']);
    expect(session.state.bike.tyre).toBe(50);
    expect(session.inventory).toEqual({ 'patch-kit': 1, water: 2 });
    expect(session.event?.id).not.toBe('flat-tyre');
    expect(write).toHaveBeenCalledTimes(1);
    const save = lastWrite(write);
    expect(save.sim).toEqual(session.state);
    expect(save.inventory).toEqual(session.inventory);
    expect(save.miniGameClaims).toEqual([claim]);
    expect(save.pendingEventIds).not.toContain('flat-tyre');
    expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
  });

  it.each<[string, RoundOutcome]>([
    ['low', outcome('low')],
    ['pass', outcome('pass')],
    ['skipped', skipped],
  ])('ends a %s round exactly like the normal patch', (_, round) => {
    const save = brokenSave();
    const normal = resumeAt(save);
    expect(normal.session.choose('patch')).toBe('success');
    const { session, write } = resumeAt(save);
    expect(session.settlePatchMiniGame(round)).toEqual({ status: 'success', rewarded: false });
    expect(session.state.clockMin).toBeCloseTo(CLOCK_MIN + 20, 6);
    expect(session.toSave(save.savedAt)).toEqual(normal.session.toSave(save.savedAt));
    expect(Object.hasOwn(lastWrite(write), 'miniGameClaims')).toBe(false);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('does not change the content recipe for later patches', () => {
    open().session.settlePatchMiniGame(outcome());
    const { session } = open();
    const before = session.toSave();
    expect(session.choose('patch')).toBe('success');
    expectWaited(session, before, 20);
    expect(eventDefs.find((event) => event.id === 'flat-tyre')?.choices[0]?.effects).toContainEqual(
      { type: 'wait', minutes: 20, activity: 'idle' },
    );
  });

  it('cannot be settled or patched twice', () => {
    const { session, write } = open();
    session.settlePatchMiniGame(outcome());
    const state = structuredClone(session.state);
    expect(session.settlePatchMiniGame(outcome())).toEqual({
      status: 'unavailable',
      rewarded: false,
    });
    expect(session.state).toEqual(state);
    expect(session.inventory).toEqual({ 'patch-kit': 1, water: 2 });
    expect(write).toHaveBeenCalledTimes(1);
  });

  it.each(['patch', 'mechanic', 'walk'])('refuses a round after choosing %s', (choice) => {
    const { session, write } = open();
    session.choose(choice);
    const before = session.toSave();
    expect(session.settlePatchMiniGame(outcome())).toEqual({
      status: 'unavailable',
      rewarded: false,
    });
    expect(session.toSave(before.savedAt)).toEqual(before);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('refuses a round while another event is open', () => {
    const context = open({ eventId: 'tea-invite' });
    const before = context.session.toSave();
    expect(context.session.settlePatchMiniGame(outcome())).toEqual({
      status: 'unavailable',
      rewarded: false,
    });
    expectUntouched(context, before);
  });

  it.each<[string, RoundOutcome]>([
    ['another game', outcome('good', { gameId: 'corn' })],
    ['another game skipped', { type: 'skipped', gameId: 'corn' }],
    ['another cell', outcome('good', { placeId: 'test-route:3' })],
    ['another segment', outcome('good', { placeId: 'vong-du-gia:2' })],
    ['yesterday', outcome('good', { day: DAY - 1 })],
    ['tomorrow', outcome('good', { day: DAY + 1 })],
    ['low grade from another cell', outcome('low', { placeId: 'test-route:3' })],
  ])('rejects a round from %s without touching the trip', (_, round) => {
    const context = open();
    const before = context.session.toSave();
    expect(context.session.settlePatchMiniGame(round)).toEqual({
      status: 'unavailable',
      rewarded: false,
    });
    expectUntouched(context, before);
  });

  it.each<[string, RoundOutcome]>([
    ['good', outcome()],
    ['skipped', skipped],
  ])('does not use a kit on a fault that is gone, after a %s round', (_, round) => {
    const context = resumeAt(brokenSave(), { sim: { faults: [] } });
    const before = context.session.toSave();
    expect(context.session.settlePatchMiniGame(round)).toEqual({
      status: 'unavailable',
      rewarded: false,
    });
    expectUntouched(context, before);
  });

  it.each<[string, RoundOutcome]>([
    ['good', outcome()],
    ['skipped', skipped],
  ])('refuses a %s round without a kit, keeping the event open', (_, round) => {
    const context = open({}, { inventory: { water: 2 } });
    const before = context.session.toSave();
    expect(context.session.settlePatchMiniGame(round)).toEqual({
      status: 'missingItem',
      rewarded: false,
    });
    expectUntouched(context, before);
  });

  it('keeps the daily reward when the first try had no kit', () => {
    const { session } = open({}, { inventory: { water: 2 } });
    session.settlePatchMiniGame(outcome());
    session.inventory = { ...INVENTORY };
    expect(session.settlePatchMiniGame(outcome())).toEqual({ status: 'success', rewarded: true });
  });

  it('claims the day the repair started when the wait crosses midnight', () => {
    const clockMin = 2 * 1440 - 5;
    const { session, write } = resumeAt(brokenSave(), { sim: { ...brokenSave().sim, clockMin } });
    expect(session.settlePatchMiniGame(outcome())).toEqual({ status: 'success', rewarded: true });
    expect(timeOfDay(session.state.clockMin).day).toBe(DAY + 1);
    expect(lastWrite(write).miniGameClaims).toEqual([claim]);
  });

  it('keeps the cell chosen when the event opened while the rider is carried on', () => {
    const { session, write } = open();
    session.rideState.distM = 1600;
    expect(session.patchMiniGamePlaceId).toBe(PLACE);
    expect(session.settlePatchMiniGame(outcome('good', { placeId: 'test-route:3' })).rewarded).toBe(
      false,
    );
    expect(write).not.toHaveBeenCalled();
    expect(session.settlePatchMiniGame(outcome())).toEqual({ status: 'success', rewarded: true });
    expect(lastWrite(write).miniGameClaims).toEqual([claim]);
  });

  it('is not blocked by the corn reward of the same place and day', () => {
    const corn = { gameId: 'corn', placeId: PLACE, day: DAY };
    const { session, write } = open({}, { miniGameClaims: [corn] });
    expect(session.settlePatchMiniGame(outcome())).toEqual({ status: 'success', rewarded: true });
    expect(lastWrite(write).miniGameClaims).toEqual([corn, claim]);
  });

  function rewardedSave() {
    const { session, write } = open();
    expect(session.settlePatchMiniGame(outcome()).rewarded).toBe(true);
    const parsed = parseSave(serializeSave(lastWrite(write)));
    if (!parsed.ok) throw new Error(parsed.reason);
    return parsed.save;
  }

  // The tyre goes flat again after the reload.
  const again = (clockMin: number) => ({
    faults: ['flatTyre' as const],
    clockMin,
  });

  it('gives the normal 20 minute patch after the daily reward, even after a reload', () => {
    const { session, write } = resumeAt(rewardedSave(), {
      distM: 1499,
      sim: again(CLOCK_MIN + 60),
    });
    const before = session.toSave();
    expect(session.settlePatchMiniGame(outcome())).toEqual({ status: 'success', rewarded: false });
    expectWaited(session, before, 20);
    expect(lastWrite(write).miniGameClaims).toEqual([claim]);
  });

  it.each([
    { name: 'next cell', distM: 1500, clockMin: CLOCK_MIN + 60, placeId: 'test-route:3' },
    { name: 'next day', distM: 1200, clockMin: CLOCK_MIN + 1440, placeId: PLACE },
  ])('rewards again in the $name', ({ distM, clockMin, placeId }) => {
    const { session, write } = resumeAt(rewardedSave(), { distM, sim: again(clockMin) });
    const before = session.toSave();
    const day = timeOfDay(clockMin).day;
    expect(session.settlePatchMiniGame(outcome('good', { placeId, day }))).toEqual({
      status: 'success',
      rewarded: true,
    });
    expectWaited(session, before, 10);
    expect(lastWrite(write).miniGameClaims).toEqual([claim, { gameId: 'patch', placeId, day }]);
  });
});
