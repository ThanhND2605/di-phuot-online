import { afterEach, expect, it, vi } from 'vitest';
import {
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  items,
  seasonById,
} from '@phuot/content';
import {
  initSteerRide,
  packTotals,
  simInputFromRide,
  type TandemState,
  type BikeShare,
  type NetRideState,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

interface TandemBinding {
  state(): TandemState;
  publishBikeState(share: BikeShare): void;
}
interface BindingApi {
  setTandem(binding: TandemBinding | undefined): void;
  readonly tandemRole: 'solo' | 'driver' | 'passenger' | 'walker';
}
function hasBinding(value: object): value is BindingApi {
  return 'setTandem' in value && typeof value.setTandem === 'function' && 'tandemRole' in value;
}
function bindingApi(session: SimSession): BindingApi {
  if (!hasBinding(session)) throw new Error('Missing D3c-4 setTandem/tandemRole');
  return session;
}
function paired(role: 'driver' | 'passenger'): TandemState {
  return {
    kind: 'paired',
    role,
    partnerId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
    epoch: 3,
    partnerConnected: true,
    partnerLastSeenMs: 0,
  };
}
function setup(distM = 1000, query = 'seed=1&weather=clear&season=summer') {
  const ride = initSteerRide(haGiangNetwork, {
    segmentId: haGiangRoute.id,
    distM,
    dir: 1,
    lateralM: 0,
    speedMps: 10,
    leanRad: 0,
    odometerM: 0,
  });
  const session = new SimSession(
    defaultMotorbike,
    { ...difficulties, phuot: { ...difficulties.phuot, failuresEnabled: false } },
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois, network: haGiangNetwork },
    haGiangRoute,
    { write: () => true, writeGroup: () => true },
    () => Date.UTC(2026, 11, 13),
  );
  if (!session.preparing) session.tripId = 't31-acceptance';
  session.state.moneyVnd = 5_000_000;
  session.state.stamina = 80;
  return { session, ride };
}
function bind(session: SimSession, initial: TandemState) {
  const current = { state: initial };
  const publishBikeState = vi.fn<(share: BikeShare) => void>();
  bindingApi(session).setTandem({ state: () => current.state, publishBikeState });
  return { current, publishBikeState };
}
function inputFor(
  session: SimSession,
  prev: NetRideState,
  next: NetRideState,
  dtS = 10,
  grade = 0.1,
  brake = 0,
) {
  return {
    ...simInputFromRide({
      prevDistM: prev.odometerM,
      nextDistM: next.odometerM,
      realDtS: dtS,
      speedMps: (prev.speedMps + next.speedMps) / 2,
      grade,
      brake,
      roadRoughness: 0,
      raining: false,
      hasRaincoat: false,
      loadKg: packTotals(session.inventory, items).weightKg,
    }),
    coldStaminaMul: seasonById(session.seasonId).coldStaminaMul,
  };
}
afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});

import {
  applyPassengerCrash,
  applyRideLimits,
  bikeShareOf,
  stepPassenger,
  stepSim,
  tandemLoadKg,
  tandemMotorbikeParams,
  withBikeShare,
  TANDEM_CONSTANTS,
  type CrashTier,
  type TandemEffect,
} from '@phuot/shared';

interface EffectApi {
  applyTandemEffect(effect: TandemEffect): void;
  partnerCrashed(tier: CrashTier): void;
}
function effectApi(session: SimSession): EffectApi {
  if (
    !('applyTandemEffect' in session) ||
    typeof session.applyTandemEffect !== 'function' ||
    !('partnerCrashed' in session) ||
    typeof session.partnerCrashed !== 'function'
  )
    throw new Error('Missing D3c-4 tandem effects/crash API');
  return session as SimSession & EffectApi;
}
function isRide(value: unknown): value is NetRideState {
  return (
    typeof value === 'object' &&
    value !== null &&
    'segmentId' in value &&
    typeof value.segmentId === 'string' &&
    'distM' in value &&
    typeof value.distM === 'number' &&
    'dir' in value &&
    (value.dir === 1 || value.dir === -1) &&
    'lateralM' in value &&
    typeof value.lateralM === 'number' &&
    'speedMps' in value &&
    typeof value.speedMps === 'number' &&
    'leanRad' in value &&
    typeof value.leanRad === 'number' &&
    'odometerM' in value &&
    typeof value.odometerM === 'number'
  );
}
function currentRide(value: object): NetRideState {
  if (!('ride' in value) || !isRide(value.ride)) throw new Error('Missing session ride');
  return value.ride;
}
it('unbound commit remains exactly stepSim and keeps the legacy save shape', () => {
  const { session, ride } = setup();
  const next = { ...ride, distM: ride.distM + 100, odometerM: 100 };
  const expected = stepSim(
    structuredClone(session.state),
    inputFor(session, ride, next),
    session.difficulty,
  ).state;
  session.commit(ride, next, 10, 0.1, 0);
  expect(session.state).toEqual(expected);
  expect(session.toSave()).not.toHaveProperty('tandem');
  expect(bindingApi(session).tandemRole).toBe('solo');
});
it.each([
  ['solo', { kind: 'solo', status: 'riding' }],
  ['driver', paired('driver')],
  ['passenger', paired('passenger')],
  ['walker', { kind: 'stranded', status: 'walking' }],
] satisfies [string, TandemState][])(
  'derives %s live from binding and detaches to solo',
  (role, state) => {
    const { session } = setup();
    const { current } = bind(session, state);
    expect(bindingApi(session).tandemRole).toBe(role);
    current.state = { kind: 'solo', status: 'rented' };
    expect(bindingApi(session).tandemRole).toBe('solo');
    bindingApi(session).setTandem(undefined);
    expect(bindingApi(session).tandemRole).toBe('solo');
  },
);
it('driver uses tandem load and bike factors, then publishes each committed bike', () => {
  const { session, ride } = setup();
  const solo = setup();
  session.inventory = { water: 2 };
  solo.session.inventory = { water: 2 };
  session.state.bike.brake = 20;
  solo.session.state.bike.brake = 20;
  const { publishBikeState } = bind(session, paired('driver'));
  publishBikeState.mockClear();
  const next = { ...ride, distM: ride.distM + 100, odometerM: 100 };
  const input = inputFor(session, ride, next);
  const expected = stepSim(
    structuredClone(session.state),
    { ...input, loadKg: tandemLoadKg(input.loadKg, 0) },
    session.difficulty,
  ).state;
  session.commit(ride, next, 10, 0.1, 0);
  solo.session.commit(solo.ride, { ...next }, 10, 0.1, 0);
  expect(session.state).toEqual(expected);
  expect(session.state.fuelL).toBeLessThan(solo.session.state.fuelL);
  expect(session.params).toEqual(
    applyRideLimits(tandemMotorbikeParams(defaultMotorbike), session.limits),
  );
  expect(publishBikeState).toHaveBeenCalledTimes(1);
  expect(publishBikeState).toHaveBeenLastCalledWith(bikeShareOf(session.state));
  session.commit(next, { ...next, odometerM: 200, distM: next.distM + 100 }, 10, 0.1, 0);
  expect(publishBikeState).toHaveBeenCalledTimes(2);
  expect(publishBikeState).toHaveBeenLastCalledWith(bikeShareOf(session.state));
});
it('passenger steps only the body at shared stamina factor and cannot steer', () => {
  const { session, ride } = setup();
  const solo = setup();
  const { publishBikeState } = bind(session, paired('passenger'));
  const before = structuredClone(session.state);
  const next = { ...ride, distM: ride.distM + 100, odometerM: 100 };
  const expected = stepPassenger(before, inputFor(session, ride, next), session.difficulty).state;
  session.commit(ride, next, 10, 0.1, 0);
  solo.session.commit(solo.ride, { ...next }, 10, 0.1, 0);
  expect(session.state).toEqual(expected);
  expect(bikeShareOf(session.state)).toEqual(bikeShareOf(before));
  expect(before.stamina - session.state.stamina).toBeCloseTo(
    (before.stamina - solo.session.state.stamina) * TANDEM_CONSTANTS.passengerStaminaFactor,
    10,
  );
  expect(session.steering({ throttle: 1, brake: 1, steer: -1 })).toEqual({
    throttle: 0,
    brake: 0,
    steer: 0,
  });
  expect(publishBikeState).not.toHaveBeenCalled();
});
function serviceMenu(session: SimSession, kind: 'fuel' | 'repair' | 'food' | 'lodging') {
  session.menu = {
    id: 'service',
    osmId: 'node/1',
    kind,
    name: 'Service',
    distM: 1000,
    lat: 0,
    lon: 0,
    offsetM: 0,
  };
}
it.each(['refuel', 'repair', 'callRescue', 'fastTravel'] as const)(
  'passenger blocks %s even with valid solo preconditions',
  (service) => {
    const { session } = setup();
    const solo = setup().session;
    for (const s of [session, solo]) {
      s.state.fuelL = 0;
      s.state.faults = ['flatTyre'];
      s.state.bike.tyre = 0;
      if (service === 'refuel') serviceMenu(s, 'fuel');
      if (service === 'repair') serviceMenu(s, 'repair');
      if (service === 'fastTravel') s.menu = haGiangRoute.stops[0];
    }
    bind(session, paired('passenger'));
    const before = structuredClone(session.state);
    const run = (s: SimSession) =>
      service === 'refuel'
        ? s.refuel(1)
        : service === 'repair'
          ? s.repair('flatTyre')
          : s[service]();
    expect(run(solo)).not.toBe('unavailable');
    expect(run(session)).toBe('unavailable');
    expect(session.state).toEqual(before);
  },
);
it.each(['buyMeal', 'stayOvernight', 'rest'] as const)(
  'passenger pays personally for %s exactly as solo',
  (service) => {
    const { session } = setup();
    const solo = setup().session;
    for (const s of [session, solo]) {
      s.state.satiety = 20;
      if (service === 'rest') s.menu = haGiangRoute.stops[0];
      else serviceMenu(s, service === 'buyMeal' ? 'food' : 'lodging');
    }
    bind(session, paired('passenger'));
    const run = (s: SimSession) => {
      if (service !== 'buyMeal') return s[service]();
      const meal = s.menuPrices?.meals[0];
      if (meal === undefined) throw new Error('Missing meal fixture');
      return s.buyMeal(meal.id);
    };
    expect(run(solo)).toBe('success');
    expect(run(session)).toBe('success');
    expect(session.state).toEqual(solo.state);
  },
);
it.each(['driver', 'passenger'] as const)(
  '%s cannot fast travel but boat still charges without relocation',
  (role) => {
    const { session } = setup();
    const solo = setup().session;
    bind(session, paired(role));
    session.menu = haGiangRoute.stops[0];
    const before = session.toSave();
    expect(session.fastTravel()).toBe('unavailable');
    expect(session.toSave().ride).toEqual(before.ride);
    expect(session.state).toEqual(before.sim);
    const stop = haGiangRoute.stops.find((s) => s.id === 'ma-pi-leng');
    if (stop === undefined) throw new Error('Missing boat stop');
    session.menu = stop;
    solo.menu = stop;
    expect(solo.boat()).toBe('success');
    expect(session.boat()).toBe('success');
    expect(session.state).toEqual(solo.state);
    expect(session.state.moneyVnd).toBeLessThan(before.sim.moneyVnd);
    expect(session.state.clockMin).toBeGreaterThan(before.sim.clockMin);
    expect(session.toSave().ride).toEqual(before.ride);
  },
);
it.each([true, false])(
  'become-driver independently transfers share (present=%s) and all position fields',
  (hasShare) => {
    const { session, ride } = setup();
    const before = structuredClone(session.state);
    const share = hasShare
      ? { ...bikeShareOf(before), fuelL: 1, faults: ['flatTyre'] as const }
      : null;
    const mutableShare = share === null ? null : { ...share, faults: [...share.faults] };
    const pos = { segmentId: 'lung-cu-cot-co', distM: 100, dir: -1 as const, lateralM: -1 };
    effectApi(session).applyTandemEffect({ type: 'become-driver', share: mutableShare, pos });
    expect(session.state).toEqual(
      mutableShare === null ? before : withBikeShare(before, mutableShare),
    );
    expect(currentRide(session)).toMatchObject({ ...pos, speedMps: 0 });
    expect(ride).toMatchObject({ ...pos, speedMps: 0 });
  },
);
it('become-driver with null pos preserves pose and null share preserves body and bike', () => {
  const { session } = setup();
  const before = structuredClone(session.state);
  const pose = structuredClone(currentRide(session));
  effectApi(session).applyTandemEffect({ type: 'become-driver', share: null, pos: null });
  expect(session.state).toEqual(before);
  expect(currentRide(session)).toEqual(pose);
  const share = { ...bikeShareOf(before), fuelL: 1 };
  effectApi(session).applyTandemEffect({ type: 'become-driver', share, pos: null });
  expect(session.state).toEqual(withBikeShare(before, share));
  expect(currentRide(session)).toEqual(pose);
});
it.each([
  { type: 'paired', partnerId: 'peer', role: 'passenger' },
  { type: 'unpaired' },
  { type: 'stranded' },
  { type: 'become-passenger', driverId: 'peer' },
  { type: 'request', kind: 'swap', from: 'peer' },
  { type: 'declined', kind: 'board' },
  { type: 'direction', dir: 'left', from: 'peer' },
  { type: 'emote', emote: 'wave', from: 'peer' },
  {
    type: 'bike-state',
    share: { fuelL: 1, bike: { tyre: 10, brake: 20, chain: 30, oil: 40 }, faults: [] },
  },
] satisfies TandemEffect[])('effect $type does not mutate sim or pose', (effect) => {
  const { session } = setup();
  const before = session.toSave();
  effectApi(session).applyTandemEffect(effect);
  expect(session.state).toEqual(before.sim);
  expect(session.toSave().ride).toEqual(before.ride);
});
it.each(['light', 'scrape', 'heavy'] as const)(
  'partner crash %s affects passenger body only',
  (tier) => {
    const { session } = setup();
    bind(session, paired('passenger'));
    const before = structuredClone(session.state);
    effectApi(session).partnerCrashed(tier);
    expect(session.state).toEqual(applyPassengerCrash(before, tier).state);
    expect(bikeShareOf(session.state)).toEqual(bikeShareOf(before));
  },
);
it.each([
  { kind: 'solo', status: 'riding' },
  paired('driver'),
  { kind: 'stranded', status: 'walking' },
] satisfies TandemState[])('partner crash is ignored for $kind', (state) => {
  const { session } = setup();
  bind(session, state);
  const before = structuredClone(session.state);
  effectApi(session).partnerCrashed('heavy');
  expect(session.state).toEqual(before);
});
