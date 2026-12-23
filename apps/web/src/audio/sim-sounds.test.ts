import { afterEach, expect, it, vi } from 'vitest';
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
  type NetRideState,
  type Quest,
  type Room,
  type SoundEffect,
  type StampKey,
} from '@phuot/shared';
import { SimSession } from '../ride/sim-session';
import { useGameStore } from '../state/game-store';
import { passportSoundSink } from './passport-sound';

function setup(quests: readonly Quest[] = [], distM = 0) {
  const ride: NetRideState = {
    segmentId: haGiangRoute.id,
    distM,
    dir: 1,
    odometerM: 0,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
  };
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    ride,
    { economy, haGiangPois, network: haGiangNetwork, quests },
    haGiangRoute,
    { write: () => true, writeGroup: () => true },
  );
  const sound = vi.fn<(effect: SoundEffect) => void>();
  session.onSound = sound;
  return { session, ride, sound };
}
function start(session: SimSession) {
  const bike = bikes.find((bike) => bike.id === 'wave');
  if (!bike) throw new Error('Missing wave');
  const prep = finalizePrep({
    difficulty: { ...difficulties.phuot, failuresEnabled: false },
    seed: 1,
    startWeekday: 6,
    bike,
    maintain: [],
    inventory: { camera: 1 },
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!prep.ok) throw new Error(prep.reason);
  session.startPrepared(prep);
}
afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});

it.each(['wall', 'tree', 'cliff'] as const)(
  'emits one crash for %s and rejects duplicate impacts during recovery',
  (kind) => {
    const { session, sound } = setup();
    start(session);
    if (kind === 'cliff') {
      expect(session.cliffFall({ minutes: 10, priceVnd: 1000 })).not.toBeNull();
      expect(session.cliffFall({ minutes: 10, priceVnd: 1000 })).toBeNull();
    } else {
      expect(session.crash(20, kind === 'tree' ? 'tree' : undefined)).toBe(true);
      expect(session.crash(20, kind === 'tree' ? 'tree' : undefined)).toBe(false);
    }
    expect(session.paused).toBe(true);
    expect(sound.mock.calls).toEqual([['crash']]);
  },
);

it('emits refuel once on successful purchase while the fuel menu pauses sim; failed actions are silent', () => {
  const { session, sound } = setup();
  start(session);
  session.state.fuelL = 1;
  session.state.moneyVnd = 0;
  expect(session.refuel(1)).toBe('unavailable');
  const fuel = haGiangPois.pois.find((poi) => poi.kind === 'fuel');
  if (!fuel) throw new Error('Missing fuel POI');
  session.menu = fuel;
  expect(session.paused).toBe(true);
  expect(session.refuel(1)).toBe('insufficientFunds');
  expect(sound).not.toHaveBeenCalled();
  session.state.moneyVnd = 1_000_000;
  expect(session.refuel(1)).toBe('success');
  expect(sound.mock.calls).toEqual([['refuel']]);
  session.state.fuelL = 4;
  expect(session.refuel(1)).toBe('tankFull');
  expect(sound.mock.calls).toEqual([['refuel']]);
});

it('emits one quest sound when multiple quests complete together, and none for repeated interaction', () => {
  const stop = haGiangRoute.stops[0];
  if (!stop) throw new Error('Missing route origin');
  const place = { kind: 'stop' as const, segmentId: haGiangRoute.id, id: stop.id };
  const quests: Quest[] = ['one', 'two'].map((id) => ({
    id,
    giver: place,
    steps: [{ id: 'visit', type: 'visit', at: place }],
    rewardVnd: 50_000,
    keepsakeIds: [],
  }));
  const { session, sound } = setup(quests);
  start(session);
  session.questLog = {
    active: quests.map(({ id }) => ({ questId: id, stepIndex: 0, damaged: false })),
    doneIds: [],
  };
  session.menu = stop;
  expect(session.talkQuest()).toBe('success');
  expect(session.questNotice?.completed).toHaveLength(2);
  expect(session.questLog.doneIds).toEqual(['one', 'two']);
  expect(sound.mock.calls).toEqual([['quest']]);
  expect(session.talkQuest()).toBe('unavailable');
  session.dismissQuestNotice();
  expect(sound.mock.calls).toEqual([['quest']]);
});

it.each(['new', 'pending', 'confirmed', 'unbound'] as const)(
  'sounds only a new passport stamp (existing=%s)',
  (existing) => {
    const stop = haGiangRoute.stops.find((stop) => stop.id === 'doc-bac-sum');
    if (!stop) throw new Error('Missing Bắc Sum');
    const { session, ride, sound } = setup([], stop.distM - 500);
    const key: StampKey = {
      networkId: haGiangNetwork.id,
      segmentId: haGiangRoute.id,
      stopId: stop.id,
    };
    const snapshot: { confirmed: StampKey[]; pending: StampKey[]; unbound: StampKey[] } = {
      confirmed: [],
      pending: [],
      unbound: [],
    };
    if (existing !== 'new') snapshot[existing].push(key);
    const recordArrival = vi.fn(() => {
      if (existing === 'new') snapshot.pending.push(key);
    });
    session.setPassport(passportSoundSink({ recordArrival }, () => snapshot));
    start(session);
    const next = { ...ride, distM: stop.distM, odometerM: 1, speedMps: 10 };
    session.commit(ride, next, 0.1, 0, 0);
    session.commit(next, { ...next, odometerM: 2 }, 0.1, 0, 0);
    expect(recordArrival).toHaveBeenCalledOnce();
    expect(sound.mock.calls).toEqual(existing === 'new' ? [['stamp']] : []);
    // Account synchronization updates state without calling the arrival operation.
    snapshot.confirmed.push(...snapshot.pending);
    snapshot.pending = [];
    session.saveNow();
    session.setForecast(null, 'fallback');
    expect(sound.mock.calls).toEqual(existing === 'new' ? [['stamp']] : []);
  },
);

it.each(['solo', 'group'] as const)(
  'restoring a %s trip remains silent even when arrival creates a stamp',
  (mode) => {
    const saved = setup();
    start(saved.session);
    const save = saved.session.toSave();
    const { session, sound } = setup();
    const recordArrival = vi.fn(() => true);
    session.setPassport({ recordArrival });
    const room: Room = {
      code: 'ABC234',
      hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
      difficultyId: save.difficultyId,
      seed: save.seed,
      status: 'riding',
    };
    expect(mode === 'solo' ? session.resume(save) : session.resumeGroup(room, save)).toBe(
      'success',
    );
    expect(recordArrival).toHaveBeenCalledOnce();
    expect(sound).not.toHaveBeenCalled();
  },
);

it('contains listener failure after a committed action', () => {
  const { session, sound } = setup();
  start(session);
  sound.mockImplementation(() => {
    throw new Error('Audio unavailable');
  });
  expect(session.crash(10)).toBe(true);
  expect(session.activeCrash?.tier).toBe('light');
  expect(sound).toHaveBeenCalledOnce();
});

it('sounds a completed step before the whole quest is done, without sounding an unchanged log', () => {
  const stop = haGiangRoute.stops[0];
  if (!stop) throw new Error('Missing route origin');
  const place = { kind: 'stop' as const, segmentId: haGiangRoute.id, id: stop.id };
  const quest: Quest = {
    id: 'two-steps',
    giver: place,
    steps: [
      { id: 'visit', type: 'visit', at: place },
      { id: 'photo', type: 'photo', at: place },
    ],
    rewardVnd: 50_000,
    keepsakeIds: [],
  };
  const { session, sound } = setup([quest]);
  start(session);
  session.questLog = { active: [{ questId: quest.id, stepIndex: 0, damaged: false }], doneIds: [] };
  session.menu = stop;
  expect(session.talkQuest()).toBe('success');
  expect(session.questLog.active[0]?.stepIndex).toBe(1);
  expect(session.questLog.doneIds).toEqual([]);
  expect(sound.mock.calls).toEqual([['quest']]);
  expect(session.talkQuest()).toBe('unavailable');
  expect(sound.mock.calls).toEqual([['quest']]);
});
