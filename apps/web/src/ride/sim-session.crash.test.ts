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
import { applyRideLimits, finalizePrep, parseSave, serializeSave } from '@phuot/shared';
import type { SaveGame } from '@phuot/shared';
import { CRASH_RECOVERY_MS, SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';

function setup(failuresEnabled = false) {
  const ride = { distM: 0, lateralM: 0, speedMps: 12, leanRad: 0 };
  const write = vi.fn<(save: SaveGame) => boolean>(() => true);
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    ride,
    { economy, haGiangPois, cutscenes },
    haGiangRoute,
    { write },
  );
  const result = finalizePrep({
    difficulty: { ...difficulties.phuot, failuresEnabled },
    seed: 1,
    startWeekday: 6,
    bike: bikes.find((bike) => bike.id === 'wave')!,
    maintain: [],
    inventory: { 'first-aid': 1 },
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!result.ok) throw new Error(result.reason);
  session.startPrepared(result);
  write.mockClear();
  return { session, ride, write };
}

afterEach(() => useGameStore.setState(null, true));

it('stops a heavy crash, freezes simulation, updates limits and saves injury immediately', () => {
  const { session, ride, write } = setup();
  const started = performance.now();
  expect(session.crash(50)).toBe(true);
  expect(session.activeCrash).toMatchObject({ tier: 'heavy', newFault: null });
  expect(session.activeCrash!.startedAtMs).toBeGreaterThanOrEqual(started);
  expect(session.paused).toBe(true);
  expect(session.state.injury).toBe('injured');
  expect(session.limits.maxSpeedKmh).toBeLessThanOrEqual(45);
  expect(session.params).toEqual(applyRideLimits(bikes[0]!.params, session.limits));
  expect(ride.speedMps).toBe(0);
  expect(useGameStore.getState()?.speedKmh).toBe(0);
  expect(write).toHaveBeenCalledTimes(1);
  const save = write.mock.calls[0]![0];
  expect(save.sim.injury).toBe('injured');
  expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
  const before = structuredClone(session.state);
  session.commit(ride, { ...ride, distM: 20, speedMps: 8 }, 1, 0, 0);
  expect(session.crash(50)).toBe(false);
  session.toggleBackpack();
  session.enterPhoto();
  expect(session.backpack).toBe(false);
  expect(session.photo).toBeUndefined();
  expect(session.state).toEqual(before);
  session.endCrash();
  expect(session.paused).toBe(false);
  expect(session.activeCrash).toBeUndefined();
  session.endCrash();
  expect(session.paused).toBe(false);
  session.toggleBackpack();
  expect(session.consume('first-aid')).toBe('success');
  expect(session.state.injury).toBe('none');
});

it('rejects a crash during a cutscene or after finishing without changing state or saving', () => {
  const { session, ride, write } = setup();
  session.playCutscene('nghi-chan');
  const before = session.toSave(1);
  const speed = ride.speedMps;
  expect(session.crash(50)).toBe(false);
  expect(session.toSave(1)).toEqual(before);
  expect(ride.speedMps).toBe(speed);
  expect(session.activeCrash).toBeUndefined();
  session.endCutscene();
  session.finished = true;
  expect(session.crash(50)).toBe(false);
  expect(session.toSave(1)).toEqual(before);
  expect(write).not.toHaveBeenCalled();
});

it('records a new crash fault once and queues its ordinary event until recovery', () => {
  const { session } = setup(true);
  expect(session.crash(50)).toBe(true);
  const fault = session.activeCrash!.newFault;
  expect(fault).not.toBeNull();
  expect(session.stats.breakdowns).toBe(1);
  expect(session.state.faults).toContain(fault);
  expect(useGameStore.getState()?.recentEvents).toContainEqual({
    event: { type: 'breakdown', fault },
    clockMin: session.state.clockMin,
  });
  expect(session.event).toBeUndefined();
  expect(session.toSave().pendingEventIds).toHaveLength(1);
  session.endCrash();
  expect(session.event?.trigger).toMatchObject({ kind: 'fault', fault });
  expect(session.stats.breakdowns).toBe(1);
});

it('keeps injury unchanged after a light crash and uses the named recovery durations', () => {
  const { session } = setup(true);
  const injury = session.state.injury;
  expect(session.crash(10)).toBe(true);
  expect(session.activeCrash).toMatchObject({ tier: 'light', newFault: null });
  expect(session.state.injury).toBe(injury);
  expect(session.stats.breakdowns).toBe(0);
  expect(CRASH_RECOVERY_MS).toEqual({ light: 3000, scrape: 4000, heavy: 6000 });
  session.endCrash();
  expect(session.paused).toBe(false);
});

it.each([NaN, Infinity, -1])('ignores invalid impact %s without changing the trip', (impact) => {
  const { session, write } = setup();
  const before = session.toSave(1);
  expect(session.crash(impact)).toBe(false);
  expect(session.toSave(1)).toEqual(before);
  expect(write).not.toHaveBeenCalled();
});
