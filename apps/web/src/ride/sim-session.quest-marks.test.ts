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

function realQuest(id: string): Quest {
  const q = quests.find((entry) => entry.id === id);
  if (q === undefined) throw new Error(`Missing quest ${id}`);
  return q;
}

describe('T34 N5 real session quest marks and talks', () => {
  it('changes offer to delivery target, then reveals the remaining offer', () => {
    const q = realQuest('thu-len-cao-nguyen');
    const { s, ride } = setup(q);
    expect(s.questTalks).toEqual([]);
    const giver = visit(s, ride, q.giver);
    expect(giver.id).toBe('tp-ha-giang');
    expect(s.questMark(giver)).toBe('offer');
    expect(s.acceptQuest(q.id)).toBe('success');
    expect(s.questMark(giver)).toBe(null);
    const step = q.steps[0];
    if (step === undefined || step.type !== 'deliver') throw new Error('Missing letter delivery');
    expect(step.to).toEqual({ kind: 'stop', segmentId: 'ha-giang', id: 'cong-troi-quan-ba' });
    s.closeMenu();
    expect(s.questTalks).toEqual([]);
    const target = visit(s, ride, step.to);
    expect(s.questMark(target)).toBe('target');
    expect(s.questTalks).toEqual([{ questId: 'thu-len-cao-nguyen', stepId: 'giao-thu' }]);
    expect(s.talkQuest()).toBe('success');
    expect(s.questTalks).toEqual([]);
    expect(s.questOffers.map((entry) => entry.id)).toEqual(['nui-doi-cho-ba']);
    expect(s.questMark(target)).toBe('offer');
  });
  it('marks the real honey POI and leaves an unrelated food POI unmarked', () => {
    const q = realQuest('mat-ong-dau-mua');
    const { s, ride } = setup(q);
    visit(s, ride, q.giver);
    expect(s.acceptQuest(q.id)).toBe('success');
    const target = haGiangPois.pois.find((entry) => entry.id === 'food-node-4752606622');
    if (target === undefined) throw new Error('Missing honey POI');
    const other = haGiangPois.pois.find(
      (entry) => entry.id !== target.id && entry.kind === target.kind,
    );
    if (other === undefined) throw new Error('Missing other food POI');
    expect(s.questLog.active).toEqual([{ questId: q.id, stepIndex: 0, damaged: false }]);
    expect(s.questMark(target)).toBe('target');
    expect(s.questMark(other)).toBe(null);
  });
  it('uses the current menu and clock, and suppresses talks during preparation and after finish', () => {
    const q = realQuest('nguoi-trong-tam-anh-cu');
    const { s, ride } = setup(q);
    // Start at an actual visit step; receipt and capacity are covered by quest-real.
    s.questLog.active = [{ questId: q.id, stepIndex: 0, damaged: false }];
    const step = q.steps[0];
    if (step === undefined || step.type !== 'visit') throw new Error('Missing photo story visit');
    visit(s, ride, step.at);
    s.state.clockMin = 720;
    expect(s.questTalks).toEqual([{ questId: q.id, stepId: step.id }]);
    s.preparing = true;
    expect(s.questTalks).toEqual([]);
    s.preparing = false;
    s.finished = true;
    expect(s.questTalks).toEqual([]);
    s.finished = false;
    expect(s.questTalks).toEqual([{ questId: q.id, stepId: step.id }]);
    visit(s, ride, q.giver);
    expect(s.questTalks).toEqual([]);
  });
});
