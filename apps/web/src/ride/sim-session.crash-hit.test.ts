import { expect, it, vi } from 'vitest';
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
import { finalizePrep } from '@phuot/shared';
import type { SaveGame } from '@phuot/shared';
import { SimSession } from './sim-session';

function setup() {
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
    difficulty: { ...difficulties.phuot, failuresEnabled: false },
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
  return session;
}

it('records the obstacle kind without changing crash tier behavior', () => {
  const withHit = setup();
  const withoutHit = setup();
  expect(withHit.crash(40, 'tree')).toBe(true);
  expect(withoutHit.crash(40)).toBe(true);
  expect(withHit.activeCrash?.hit).toBe('tree');
  expect(withHit.activeCrash?.tier).toBe(withoutHit.activeCrash?.tier);
  expect(withoutHit.activeCrash?.hit).toBeNull();
});

it('leaves active crash unchanged when a crash is rejected while paused or for invalid impact', () => {
  const session = setup();
  expect(session.crash(40, 'rock')).toBe(true);
  const before = structuredClone(session.activeCrash);
  expect(session.crash(20, 'house')).toBe(false);
  expect(session.activeCrash).toEqual(before);
  session.endCrash();
  expect(session.crash(Number.NaN, 'house')).toBe(false);
  expect(session.activeCrash).toBeUndefined();
});
