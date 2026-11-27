import { afterEach, expect, it, vi } from 'vitest';
import {
  bikes,
  cliffRules,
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
import type { DifficultyId, SaveGame } from '@phuot/shared';
import { RESCUE_SCREEN_MS, SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';

function setup(difficultyId: DifficultyId = 'phuot') {
  // Cố định seed của phiên lưu để thời tiết không sinh sự kiện ngẫu nhiên sau cứu hộ.
  vi.stubGlobal('crypto', { getRandomValues: (values: Uint32Array) => values.fill(1) });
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
    difficulty: difficulties[difficultyId],
    seed: 1,
    startWeekday: 6,
    bike: bikes.find((bike) => bike.id === 'wave')!,
    maintain: [],
    inventory: {},
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!result.ok) throw new Error(result.reason);
  session.startPrepared(result);
  write.mockClear();
  const rule = cliffRules[difficultyId];
  return {
    session,
    ride,
    write,
    rescue: { minutes: rule.rescueMinutes, priceVnd: rule.rescuePriceVnd },
  };
}

afterEach(() => {
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
});

it('rescues a phuot fall, stops the bike, applies severe limits and saves immediately', () => {
  const { session, ride, write, rescue } = setup();
  const before = structuredClone(session.state);
  const started = performance.now();
  const result = session.cliffFall(rescue);
  expect(result).toEqual({ tripOver: false, paidVnd: 400_000 });
  expect(session.paused).toBe(true);
  expect(session.state.injury).toBe('severe');
  expect(session.state.moneyVnd).toBe(before.moneyVnd - result!.paidVnd);
  expect(session.state.clockMin).toBe(before.clockMin + 150);
  expect(session.limits.maxSpeedKmh).toBeLessThanOrEqual(25);
  expect(session.params).toEqual(applyRideLimits(bikes[0]!.params, session.limits));
  expect(session.activeRescue).toMatchObject({ paidVnd: 400_000, minutes: 150 });
  expect(session.activeRescue!.startedAtMs).toBeGreaterThanOrEqual(started);
  expect(ride.speedMps).toBe(0);
  expect(useGameStore.getState()?.speedKmh).toBe(0);
  expect(useGameStore.getState()?.sim.injury).toBe('severe');
  expect(session.finished).toBe(false);
  expect(session.endedByCliff).toBe(false);
  expect(write).toHaveBeenCalledTimes(1);
  const save = write.mock.calls[0]![0];
  expect(save.sim.injury).toBe('severe');
  expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
  const snapshot = session.toSave(1);
  session.commit(ride, { ...ride, distM: 20, speedMps: 8 }, 1, 0, 0);
  expect(session.crash(50)).toBe(false);
  session.toggleBackpack();
  expect(session.backpack).toBe(false);
  expect(session.toSave(1)).toEqual(snapshot);
  session.endRescue();
  expect(session.activeRescue).toBeUndefined();
  expect(session.paused).toBe(false);
  session.endRescue();
  expect(session.paused).toBe(false);
  expect(RESCUE_SCREEN_MS).toBe(4000);
});

it.each(['cutscene', 'crash', 'rescue', 'finished'] as const)(
  'ignores a fall during %s without mutations or saving',
  (pausedBy) => {
    const { session, ride, write, rescue } = setup();
    if (pausedBy === 'cutscene') session.playCutscene('nghi-chan');
    if (pausedBy === 'crash') session.crash(10);
    if (pausedBy === 'rescue') session.cliffFall(rescue);
    if (pausedBy === 'finished') session.finished = true;
    expect(session.paused).toBe(true);
    write.mockClear();
    const before = session.toSave(1);
    const speed = ride.speedMps;
    const active = session.activeRescue;
    expect(session.cliffFall(rescue)).toBeNull();
    expect(session.toSave(1)).toEqual(before);
    expect(session.activeRescue).toBe(active);
    expect(ride.speedMps).toBe(speed);
    expect(write).not.toHaveBeenCalled();
  },
);

it('ends an already severe real trip without charging and persists completion', () => {
  const { session, write, rescue } = setup('real');
  session.state.injury = 'severe';
  const before = structuredClone(session.state);
  expect(session.cliffFall(rescue)).toEqual({ tripOver: true, paidVnd: 0 });
  expect(session.finished).toBe(true);
  expect(session.stats.finished).toBe(true);
  expect(session.endedByCliff).toBe(true);
  expect(session.state).toEqual({ ...before, clockMin: before.clockMin + 240 });
  expect(write).toHaveBeenCalledTimes(1);
  expect(write.mock.calls[0]![0].stats.finished).toBe(true);
  expect(write.mock.calls[0]![0].sim.moneyVnd).toBe(before.moneyVnd);
  session.endRescue();
  expect(session.paused).toBe(true);
});

it('allows the first real fall to continue and charges only available funds', () => {
  const { session, rescue } = setup('real');
  session.state.moneyVnd = 100_000;
  expect(session.cliffFall(rescue)).toEqual({ tripOver: false, paidVnd: 100_000 });
  expect(session.state.moneyVnd).toBe(0);
  expect(session.state.injury).toBe('severe');
  expect(session.finished).toBe(false);
  session.endRescue();
  expect(session.paused).toBe(false);
});
