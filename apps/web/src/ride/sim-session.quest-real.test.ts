import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  haGiangTrip,
  items,
  maintenanceVnd,
  packLimits,
  quests,
} from '@phuot/content';
import {
  finalizePrep,
  poiSegmentId,
  type NetRideState,
  type Quest,
  type QuestPlace,
} from '@phuot/shared';
import { SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';
import type { StorageResult } from '../lib/passport-storage';

function setup(q: Quest) {
  const ride: NetRideState = {
    segmentId: haGiangRoute.id,
    distM: 0,
    dir: 1,
    odometerM: 0,
    speedMps: 0,
    leanRad: 0,
    lateralM: 0,
  };
  const owned = new Set<string>();
  const addKeepsakes = vi.fn((ids: readonly string[]): StorageResult<string[]> => {
    ids.forEach((id) => owned.add(id));
    return { ok: true, value: [...owned] };
  });
  const s = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    ride,
    { economy, haGiangPois, network: haGiangNetwork, trip: haGiangTrip, quests },
    haGiangRoute,
    { write: () => true, loadKeepsakes: () => ({ ok: true, value: [] }), addKeepsakes },
    () => Date.UTC(2026, 9, 10),
  );
  const bike = bikes.find((b) => b.id === 'wave');
  if (bike === undefined) throw new Error('Missing Wave');
  const prep = finalizePrep({
    difficulty: s.difficulty,
    seed: s.seed,
    startWeekday: 6,
    bike,
    maintain: [],
    inventory: { camera: 1 },
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!prep.ok) throw new Error(prep.reason);
  s.setForecast(
    {
      hourly: {
        time: Array.from({ length: 1000 }, (_, i) => String(i)),
        precipitation: Array<number>(1000).fill(0),
        weather_code: Array<number>(1000).fill(0),
      },
    },
    'used',
  );
  s.startPrepared(prep, { bikeId: bike.id, seasonId: q.seasonIds?.[0] ?? 'hoa-dao' });
  s.difficulty = { ...s.difficulty, failuresEnabled: false };
  s.state.moneyVnd = 2_000_000;
  return { s, ride, owned, addKeepsakes };
}
function visit(s: SimSession, ride: NetRideState, place: QuestPlace) {
  s.closeMenu();
  s.endCutscene();
  const segment = haGiangNetwork.segments.find((p) => p.id === place.segmentId);
  if (segment === undefined) throw new Error(`Unknown segment ${place.segmentId}`);
  const target =
    place.kind === 'stop'
      ? segment.stops.find((p) => p.id === place.id)
      : haGiangPois.pois.find(
          (p) => p.id === place.id && poiSegmentId(p, haGiangRoute.id) === place.segmentId,
        );
  if (target === undefined) throw new Error(`Unknown place ${JSON.stringify(place)}`);
  Object.assign(ride, { segmentId: place.segmentId, distM: target.distM, speedMps: 0, dir: 1 });
  s.openMenu(target);
  // Exact location with the complete POI catalog: a closer POI must not hide the quest venue.
  expect(s.menu?.id, `openMenu ${place.segmentId}/${place.id}`).toBe(place.id);
  return target;
}
afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('T34 N4b all 12 real quests through public session methods', () => {
  it('uses the approved complete catalog', () => {
    expect(quests).toHaveLength(12);
  });
  // Separate venue checks run even while acceptQuest is still a stub.
  it.each(quests)('real venues and sold meal are reachable: $id', (q) => {
    const { s, ride } = setup(q);
    visit(s, ride, q.giver);
    for (const step of q.steps) {
      visit(s, ride, step.type === 'deliver' ? step.to : step.at);
      if (step.type === 'do' && step.action === 'eat')
        expect(s.menuPrices?.meals.map((m) => m.id)).toContain(step.mealId);
      if (step.type === 'do' && step.action === 'boat') expect(s.menu?.id).toBe('ma-pi-leng');
    }
  });
  it.each(quests)('accepts, performs every step, awards exact cash and keepsakes: $id', (q) => {
    const { s, ride, owned, addKeepsakes } = setup(q);
    visit(s, ride, q.giver);
    expect(s.questOffers.map((p) => p.id)).toContain(q.id);
    expect(s.acceptQuest(q.id)).toBe('success');
    let cost = 0;
    for (const [index, step] of q.steps.entries()) {
      visit(s, ride, step.type === 'deliver' ? step.to : step.at);
      s.state.clockMin = 'window' in step && step.window ? step.window.fromMin : 720;
      if (step.type === 'deliver' || step.type === 'visit') expect(s.talkQuest()).toBe('success');
      else if (step.type === 'photo') {
        const shot = s.questShot(step.poseId ?? 'dang-tay');
        if (shot === undefined) throw new Error(`No photo venue for ${q.id}/${step.id}`);
        s.recordQuestShot(shot);
      } else if (step.action === 'eat') {
        const meal = s.menuPrices?.meals.find((m) => m.id === step.mealId);
        if (meal === undefined) throw new Error(`Meal ${step.mealId} not sold at ${step.at.id}`);
        cost += meal.priceVnd;
        expect(s.buyMeal(meal.id)).toBe('success');
      } else if (step.action === 'boat') {
        cost += economy.nhoQueBoatVnd;
        expect(s.boat()).toBe('success');
      } else throw new Error(`Unexpected real action ${step.action}`);
      if (index < q.steps.length - 1)
        expect(s.questLog.active).toContainEqual({
          questId: q.id,
          stepIndex: index + 1,
          damaged: false,
        });
      expect(s.questNotice?.completed).toContainEqual({ questId: q.id, stepId: step.id });
    }
    // Starting 2,000,000 minus displayed meal/boat charges plus the undamaged content reward.
    expect(s.state.moneyVnd).toBe(2_000_000 - cost + q.rewardVnd);
    expect([...owned].sort()).toEqual([...q.keepsakeIds].sort());
    expect(s.questLog).toEqual({ active: [], doneIds: [q.id] });
    expect(addKeepsakes).toHaveBeenCalledTimes(q.keepsakeIds.length ? 1 : 0);
    expect(s.talkQuest()).toBe('unavailable');
    expect(s.state.moneyVnd).toBe(2_000_000 - cost + q.rewardVnd);
  });
});
