import { afterEach, expect, it, vi } from 'vitest';
import {
  bikes,
  cutscenes,
  defaultMotorbike,
  difficulties,
  economy,
  haGiangPois,
  haGiangRoute,
  items,
  maintenanceVnd,
  packLimits,
} from '@phuot/content';
import { applyCrash, finalizePrep } from '@phuot/shared';
import type { Inventory, SaveGame } from '@phuot/shared';
import { hudAlertKey } from '../hud/hud-status';
import { useGameStore } from '../state/game-store';
import { CRASH_RECOVERY_MS, SimSession } from './sim-session';

function setup(inventory: Inventory = {}) {
  const repairPoi = haGiangPois.pois.find((poi) => poi.kind === 'repair');
  if (repairPoi === undefined) throw new Error('Missing repair POI');
  const bike = bikes.find((entry) => entry.id === 'wave');
  if (bike === undefined) throw new Error('Missing wave bike');
  const ride = { distM: repairPoi.distM, lateralM: 0, speedMps: 12, leanRad: 0 };
  const write = vi.fn<(save: SaveGame) => boolean>(() => true);
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    ride,
    // Keep the real repair POI, isolated from neighbouring shops for menu selection.
    { economy, haGiangPois: { ...haGiangPois, pois: [repairPoi] }, cutscenes },
    haGiangRoute,
    { write },
  );
  const result = finalizePrep({
    difficulty: { ...difficulties.phuot, failuresEnabled: true },
    // The first mulberry32 draw for seed 7 selects flatTyre.
    seed: 7,
    startWeekday: 6,
    bike,
    maintain: [],
    inventory,
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!result.ok) throw new Error(result.reason);
  session.startPrepared(result);
  return { session, ride, repairPoi };
}

function snapshot() {
  const store = useGameStore.getState();
  if (store === null) throw new Error('SimSession did not publish a snapshot');
  return store;
}

function recover(session: SimSession) {
  const crash = session.activeCrash;
  if (crash === undefined) throw new Error('Missing active crash');
  vi.advanceTimersByTime(CRASH_RECOVERY_MS[crash.tier]);
  // World owns the recovery deadline; SimSession exposes the completion callback.
  expect(performance.now() - crash.startedAtMs).toBeGreaterThanOrEqual(
    CRASH_RECOVERY_MS[crash.tier],
  );
  session.endCrash();
  expect(session.activeCrash).toBeUndefined();
  // Decline the fault event without repairing: the repair must come from shop/bag.
  expect(session.choose('walk')).toBe('success');
  expect(session.paused).toBe(false);
}

function expectBreakdown() {
  const before = snapshot();
  expect(before.sim.faults).toEqual(['flatTyre']);
  expect(before.recentEvents.at(-1)?.event.type).toBe('breakdown');
  // Soft assertion lets the repair and stale-event checks run even with the stub.
  expect
    .soft(() => {
      expect(hudAlertKey(before.sim)).toBe('hud.breakdown');
    })
    .not.toThrow();
}

function expectRepaired() {
  const after = snapshot();
  expect(after.sim.faults).toEqual([]);
  const last = after.recentEvents.at(-1);
  if (last === undefined) throw new Error('Missing historical breakdown event');
  expect(last.event.type).toBe('breakdown');
  expect(after.sim.fuelL).toBeGreaterThan(0);
  expect(after.sim.stamina).toBeGreaterThan(0);
  expect(hudAlertKey(after.sim)).toBeUndefined();
}

afterEach(() => {
  vi.useRealTimers();
  useGameStore.setState(null, true);
});

it('T26 clears the breakdown alert after shop repair despite the last breakdown event', () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const { session, repairPoi } = setup();
  expect(session.crash(50)).toBe(true);
  expectBreakdown();
  recover(session);
  session.openMenu(repairPoi);
  expect(snapshot().menu).toEqual(repairPoi);
  expect(session.repair('flatTyre')).toBe('success');
  expectRepaired();
});

it('T26 clears the breakdown alert after consuming a patch kit from the backpack', () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const { session } = setup({ 'patch-kit': 1 });
  expect(session.crash(50)).toBe(true);
  expectBreakdown();
  recover(session);
  session.toggleBackpack();
  expect(snapshot().backpack).toBe(true);
  expect(session.consume('patch-kit')).toBe('success');
  expect(session.inventory['patch-kit'] ?? 0).toBe(0);
  expectRepaired();
});

it('T26 charges stamina for a heavy crash only once through recovery and stationary ticks', () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const { session, ride } = setup();
  expect(session.state.stamina).toBe(100);
  const expected = applyCrash(session.state, 50, session.difficulty);
  expect(expected.state.stamina).toBe(70); // min(100 - 20, injured cap 70).
  expect(session.crash(50)).toBe(true);
  expect(session.state.stamina).toBe(expected.state.stamina);
  expect(snapshot().sim.stamina).toBe(70);
  expect(session.crash(50)).toBe(false);
  expect(session.state.stamina).toBe(70);
  for (let i = 0; i < CRASH_RECOVERY_MS.heavy / 1000; i += 1) {
    session.commit(ride, { ...ride, speedMps: 0 }, 1, 0, 0);
    vi.advanceTimersByTime(1000);
    expect(session.state.stamina).toBe(70);
  }
  session.endCrash();
  expect(session.choose('walk')).toBe('success');
  expect(session.paused).toBe(false);
  for (let i = 0; i < 10; i += 1) {
    session.commit(ride, { ...ride, speedMps: 0 }, 1, 0, 0);
  }
  expect(session.state.stamina).toBeLessThanOrEqual(70);
  expect(session.state.stamina).toBeGreaterThan(69);
  expect(snapshot().sim.stamina).toBe(session.state.stamina);
});
