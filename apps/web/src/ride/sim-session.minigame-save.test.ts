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
  type MiniGameGrade,
  type RideState,
  type Room,
  type RoundOutcome,
  type Route,
  type SaveGame,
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
  stops: [0, 1000, 10_000].map((distM) => ({
    id: `stop-${distM}`,
    name: 'Stop',
    kind: 'rest',
    distM,
    lat: 0,
    lon: 0,
    offsetM: 0,
  })),
};

function setup() {
  const ride: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
  const write = vi.fn((save: SaveGame) => save.version === 1);
  const writeGroup = vi.fn((roomCode: string, save: SaveGame) => roomCode !== '' && !!save);
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    ride,
    { economy, haGiangPois: { ...route, routeId: route.id, pois: [] } },
    route,
    { write, writeGroup },
  );
  return { session, write, writeGroup };
}

function start(session: SimSession) {
  const bike = bikes.find((entry) => entry.id === 'wave');
  if (bike === undefined) throw new Error('Missing bike');
  const result = finalizePrep({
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
  if (!result.ok) throw new Error(result.reason);
  session.startPrepared(result, { bikeId: 'wave' });
  session.difficulty.failuresEnabled = false;
}

function started() {
  const context = setup();
  start(context.session);
  return context;
}

const room: Room = {
  code: 'ABC234',
  hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
  seed: 777,
  difficultyId: 'real',
  status: 'riding',
};

const claim = { gameId: 'corn', placeId: 'stop-1000', day: 2 };

function result(
  grade: MiniGameGrade = 'good',
  at: { gameId?: string; placeId?: string; day?: number } = {},
): RoundOutcome {
  return { type: 'result', grade, ...claim, ...at };
}

function claimsOf(save: SaveGame) {
  return save.miniGameClaims;
}

function expectNoClaims(session: SimSession) {
  expect(Object.hasOwn(session.toSave(), 'miniGameClaims')).toBe(false);
}

afterEach(() => {
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
});

describe('SimSession.tryClaimMiniGameReward', () => {
  it('records one claim per game, place and day', () => {
    const { session } = started();
    expectNoClaims(session);
    expect(session.tryClaimMiniGameReward(result())).toBe(true);
    expect(session.tryClaimMiniGameReward(result())).toBe(false);
    expect(claimsOf(session.toSave())).toEqual([claim]);
    const others = [{ day: 3 }, { placeId: 'stop-0' }, { gameId: 'khen' }];
    for (const other of others) {
      expect(session.tryClaimMiniGameReward(result('good', other))).toBe(true);
    }
    expect(claimsOf(session.toSave())).toEqual([
      claim,
      ...others.map((other) => ({ ...claim, ...other })),
    ]);
    const save = session.toSave();
    expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
  });

  it('leaves saving to the caller so bonus and claim share one snapshot', () => {
    const { session, write, writeGroup } = started();
    const writes = write.mock.calls.length;
    expect(session.tryClaimMiniGameReward(result())).toBe(true);
    expect(write).toHaveBeenCalledTimes(writes);
    expect(writeGroup).not.toHaveBeenCalled();
    expect(session.saveNow()).toBe(true);
    expect(write).toHaveBeenCalledTimes(writes + 1);
    expect(write.mock.lastCall?.[0].miniGameClaims).toEqual([claim]);
  });

  it('writes group claims only to the group slot, on the caller save', () => {
    const { session, write, writeGroup } = setup();
    expect(session.enterGroup(room)).toBe(true);
    start(session);
    const writes = writeGroup.mock.calls.length;
    expect(session.tryClaimMiniGameReward(result())).toBe(true);
    expect(writeGroup).toHaveBeenCalledTimes(writes);
    expect(session.saveNow()).toBe(true);
    expect(writeGroup.mock.lastCall?.[1].miniGameClaims).toEqual([claim]);
    expect(write).not.toHaveBeenCalled();
  });

  it.each<{ name: string; outcome: RoundOutcome }>([
    { name: 'low grade', outcome: result('low') },
    { name: 'pass grade', outcome: result('pass') },
    { name: 'skipped', outcome: { type: 'skipped', gameId: 'corn' } },
    { name: 'NaN day', outcome: result('good', { day: Number.NaN }) },
    { name: 'infinite day', outcome: result('good', { day: Infinity }) },
    { name: 'negative day', outcome: result('good', { day: -1 }) },
    { name: 'fractional day', outcome: result('good', { day: 0.5 }) },
    { name: 'empty gameId', outcome: result('good', { gameId: '' }) },
    { name: 'empty placeId', outcome: result('good', { placeId: '' }) },
  ])('refuses $name without recording it', ({ outcome }) => {
    const { session } = started();
    expect(session.tryClaimMiniGameReward(outcome)).toBe(false);
    // tại sao: NaN không bằng chính nó nên phải gọi lại để lộ việc cấp thưởng lặp.
    expect(session.tryClaimMiniGameReward(outcome)).toBe(false);
    expectNoClaims(session);
    expect(session.tryClaimMiniGameReward(result())).toBe(true);
    expect(claimsOf(session.toSave())).toEqual([claim]);
  });

  it('does not share the ledger with another session', () => {
    const first = started().session;
    expect(first.tryClaimMiniGameReward(result())).toBe(true);
    const second = started().session;
    expectNoClaims(second);
    expect(second.tryClaimMiniGameReward(result())).toBe(true);
  });

  it('startPrepared clears claims made before the trip', () => {
    const { session } = setup();
    session.tryClaimMiniGameReward(result());
    start(session);
    expectNoClaims(session);
    expect(session.tryClaimMiniGameReward(result())).toBe(true);
  });

  it('keeps exported snapshots independent from the live ledger', () => {
    const { session } = started();
    const empty = session.toSave();
    expect(session.tryClaimMiniGameReward(result())).toBe(true);
    expect(Object.hasOwn(empty, 'miniGameClaims')).toBe(false);
    const exported = session.toSave();
    const claims = claimsOf(exported);
    if (claims?.[0] === undefined) throw new Error('Missing exported claim');
    claims[0].day = 9;
    claims.length = 0;
    expect(claimsOf(session.toSave())).toEqual([claim]);
    expect(session.tryClaimMiniGameReward(result())).toBe(false);
    const before = session.toSave();
    expect(session.tryClaimMiniGameReward(result('good', { day: 3 }))).toBe(true);
    expect(claimsOf(before)).toEqual([claim]);
  });

  for (const group of [false, true]) {
    const restore = (session: SimSession, save: SaveGame) =>
      group ? session.resumeGroup(room, save) : session.resume(save);
    const source = () => {
      const { session } = setup();
      if (group) expect(session.enterGroup(room)).toBe(true);
      start(session);
      return session;
    };

    it('refuses a replayed claim after restore: group=' + group, () => {
      const first = source();
      expect(first.tryClaimMiniGameReward(result())).toBe(true);
      const save = structuredClone(first.toSave());
      const parsed = parseSave(serializeSave(save));
      if (!parsed.ok) throw new Error(parsed.reason);
      const target = setup().session;
      expect(restore(target, parsed.save)).toBe('success');
      expect(target.tryClaimMiniGameReward(result())).toBe(false);
      expect(target.tryClaimMiniGameReward(result('good', { day: 3 }))).toBe(true);
      expect(claimsOf(target.toSave())).toEqual([claim, { ...claim, day: 3 }]);
      expect(claimsOf(parsed.save)).toEqual([claim]);
    });

    it('isolates the restored ledger from the input save: group=' + group, () => {
      const first = source();
      expect(first.tryClaimMiniGameReward(result())).toBe(true);
      const save = first.toSave();
      const target = setup().session;
      expect(restore(target, save)).toBe('success');
      const claims = claimsOf(save);
      if (claims?.[0] === undefined) throw new Error('Missing saved claim');
      claims[0].day = 9;
      claims.length = 0;
      expect(target.tryClaimMiniGameReward(result())).toBe(false);
      expect(claimsOf(target.toSave())).toEqual([claim]);
    });

    it('starts a legacy save with an empty ledger: group=' + group, () => {
      const save = source().toSave();
      expect(Object.hasOwn(save, 'miniGameClaims')).toBe(false);
      const target = setup().session;
      // tại sao: làm bẩn sổ trước để lộ trường hợp restore chỉ ghi đè khi save có field.
      target.tryClaimMiniGameReward(result());
      expect(restore(target, save)).toBe('success');
      expectNoClaims(target);
      expect(target.tryClaimMiniGameReward(result())).toBe(true);
      expect(claimsOf(target.toSave())).toEqual([claim]);
    });
  }
});
