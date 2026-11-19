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
import { finalizePrep, parseSave, serializeSave } from '@phuot/shared';
import type { RideState, Room, Route, SaveGame } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

const room: Room = {
  code: 'ABC234',
  hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
  difficultyId: 'real',
  seed: 777,
  status: 'riding',
};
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

function setup(query = '') {
  const ride: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
  const write = vi.fn<(save: SaveGame) => boolean>(() => true);
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois: { ...route, routeId: route.id, pois: [] } },
    route,
    { write },
  );
  return { session, write };
}

function start(session: SimSession) {
  const result = finalizePrep({
    difficulty: session.difficulty,
    seed: session.seed,
    startWeekday: 6,
    bike: bikes.find((bike) => bike.id === 'wave')!,
    maintain: [],
    inventory: { water: 2, camera: 1 },
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!result.ok) throw new Error(result.reason);
  session.startPrepared(result, { bikeId: 'wave' });
}

afterEach(() => useGameStore.setState(null, true));

describe('SimSession group acceptance', () => {
  it('enters a group during normal preparation and disables persistence', () => {
    const { session } = setup();
    expect(session.preparing).toBe(true);
    expect(session.persistent).toBe(true);
    expect(session.group).toBe(undefined);
    expect(session.enterGroup(room)).toBe(true);
    expect(session.group).toEqual({ code: 'ABC234', difficultyId: 'real', seed: 777 });
    expect(session.seed).toBe(777);
    expect(session.difficulty.id).toBe('real');
    expect(session.preparing).toBe(true);
    expect(session.persistent).toBe(false);
  });

  it('rebuilds constructor-equivalent state and publishes the group seed and difficulty', () => {
    // Construct the reference first: its constructor also publishes to the singleton store.
    const reference = setup('seed=777&difficulty=real&skipPrep=0').session;
    const { session } = setup();
    expect(reference.preparing).toBe(true);
    expect(session.enterGroup(room)).toBe(true);
    // Includes the constructor's Wave rental deduction before rideLimits is calculated.
    expect(session.state).toEqual(reference.state);
    expect(session.limits).toEqual(reference.limits);
    expect(session.difficulty).toEqual(reference.difficulty);
    expect(session.eventState).toEqual(reference.eventState);
    expect(useGameStore.getState()?.seed).toBe(777);
    expect(useGameStore.getState()?.difficultyId).toBe('real');
    expect(useGameStore.getState()?.session).toBe(session);
  });

  it('neither saves a started group trip nor resumes a valid solo save', () => {
    const source = setup().session;
    start(source);
    const save = source.toSave(1000);
    expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
    const { session, write } = setup();
    expect(session.enterGroup(room)).toBe(true);
    start(session);
    expect(session.preparing).toBe(false);
    expect(session.saveNow()).toBe(false);
    expect(write).toHaveBeenCalledTimes(0);
    expect(session.resume(save)).toBe('unavailable');
    expect(session.group).toEqual({ code: 'ABC234', difficultyId: 'real', seed: 777 });
    expect(write).toHaveBeenCalledTimes(0);

    // Also check while preparing, when a solo session would accept this save.
    const preparing = setup();
    expect(preparing.session.enterGroup(room)).toBe(true);
    expect(preparing.session.preparing).toBe(true);
    expect(preparing.session.resume(save)).toBe('unavailable');
    expect(preparing.write).toHaveBeenCalledTimes(0);
  });

  it('rejects entering a group after the trip has started without changing the seed', () => {
    const { session } = setup();
    start(session);
    const seed = session.seed;
    expect(session.preparing).toBe(false);
    expect(session.enterGroup(room)).toBe(false);
    expect(session.group).toBe(undefined);
    expect(session.seed).toBe(seed);
  });

  it('keeps the local multiplayer dev mode away from the solo save', () => {
    const { session } = setup('net=local');
    expect(session.preparing).toBe(true);
    expect(session.persistent).toBe(false);
  });

  it('never enables persistence for a session opened with km=1', () => {
    const { session, write } = setup('km=1');
    expect(session.persistent).toBe(false);
    // km=1 bypasses preparation in the constructor, so group entry must be refused.
    expect(session.preparing).toBe(false);
    expect(session.enterGroup(room)).toBe(false);
    expect(session.group).toBe(undefined);
    expect(session.persistent).toBe(false);
    expect(session.saveNow()).toBe(false);
    expect(write).toHaveBeenCalledTimes(0);
  });
});
