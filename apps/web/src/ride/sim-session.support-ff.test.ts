import { afterEach, expect, it, vi } from 'vitest';
import {
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  laneAssist,
  rentalPoints,
  seasonById,
} from '@phuot/content';
import {
  advanceClock,
  applyBody,
  atRentalPoint,
  initSteerRide,
  planSupportRide,
  RIDE_ROAD_HALF_WIDTH_M,
  routeFrameAt,
  stepSteerRide,
  TIME_SCALE,
  type BikeShare,
  type RideInput,
  type SimInput,
  type SteerRideContext,
  type TandemState,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';
import * as sessionModule from './sim-session';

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

afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});

interface SupportFastForwardApi {
  skipSupportWait(): 'success' | 'unavailable';
  readonly supportFastForward: boolean;
  setSupportFastForward(on: boolean): 'success' | 'unavailable';
  readonly timeScale: number;
}
function hasFastForward(value: object): value is SupportFastForwardApi {
  return (
    'skipSupportWait' in value &&
    typeof value.skipSupportWait === 'function' &&
    'supportFastForward' in value &&
    'setSupportFastForward' in value &&
    typeof value.setSupportFastForward === 'function' &&
    'timeScale' in value
  );
}
function api(session: SimSession): SupportFastForwardApi {
  if (!hasFastForward(session)) throw new Error('Missing D4b-3 support fast-forward API');
  return session;
}
function rental() {
  const point = rentalPoints.find((p) => p.stopId === 'yen-minh');
  if (point === undefined) throw new Error('Missing Yen Minh rental');
  return point;
}
function book(session: SimSession) {
  const booked = session.callSupport();
  if (booked.status !== 'success') throw new Error('Expected support booking');
  return { ...booked, readyAtClockMin: session.state.clockMin + booked.waitMin };
}
function snapshot(session: SimSession, ride: ReturnType<typeof initSteerRide>) {
  return structuredClone({
    state: session.state,
    ride,
    params: session.params,
    inventory: session.inventory,
    supportReady: session.supportReady,
  });
}
const unavailableStates = [
  { label: 'walking without booking', state: { kind: 'stranded', status: 'walking' } },
  { label: 'waiting without booking', state: { kind: 'stranded', status: 'waiting-support' } },
  { label: 'support-ride', state: { kind: 'stranded', status: 'support-ride' } },
  { label: 'paired driver', state: paired('driver') },
  { label: 'paired passenger', state: paired('passenger') },
  { label: 'solo riding', state: { kind: 'solo', status: 'riding' } },
  { label: 'solo rented', state: { kind: 'solo', status: 'rented' } },
  { label: 'no binding', state: undefined },
] satisfies { label: string; state: TandemState | undefined }[];

it('exports SUPPORT_FAST_FORWARD_SCALE = 4 from sim-session', () => {
  expect(Reflect.get(sessionModule, 'SUPPORT_FAST_FORWARD_SCALE')).toBe(4);
});

it.each([0, 0.4])(
  'skips only the remaining wait (elapsed fraction %s) using shared idle body simulation',
  (elapsedFraction) => {
    const { session, ride } = setup(rental().distM - 1000);
    const { current, publishBikeState } = bind(session, { kind: 'stranded', status: 'walking' });
    const booked = book(session);
    current.state = { kind: 'stranded', status: 'waiting-support' };
    session.state.clockMin += booked.waitMin * elapsedFraction;
    const before = snapshot(session, ride);
    const remainingMin = booked.readyAtClockMin - before.state.clockMin;
    // Oracle: advanceClock + applyBody(activity: idle), not restBreak (which restores stamina).
    // Convert exactly the remaining game minutes to real seconds; do not use stepWalker’s multiplier.
    const input: SimInput = {
      realDtS: (remainingMin * 60) / TIME_SCALE,
      distanceM: 0,
      speedKmh: 0,
      grade: 0,
      brake: 0,
      roadRoughness: 0,
      raining: false,
      hasRaincoat: false,
      activity: 'idle',
      loadKg: 0,
      coldStaminaMul: seasonById(session.seasonId).coldStaminaMul,
    };
    const expected = {
      ...applyBody(structuredClone(before.state), input, session.difficulty).state,
      clockMin: advanceClock(before.state.clockMin, input.realDtS),
    };
    expect(session.supportReady).toBe(false);
    expect(api(session).skipSupportWait()).toBe('success');
    expect(session.state).toEqual(expected);
    expect(session.state.clockMin).toBe(booked.readyAtClockMin);
    expect(session.supportReady).toBe(true);
    expect(session.state.moneyVnd).toBe(before.state.moneyVnd);
    expect(session.state.bike).toEqual(before.state.bike);
    expect(session.state.fuelL).toBe(before.state.fuelL);
    expect(ride).toEqual(before.ride);
    expect(current.state).toEqual({ kind: 'stranded', status: 'waiting-support' });
    expect(publishBikeState).not.toHaveBeenCalled();
    expect(api(session).supportFastForward).toBe(false);
    expect(api(session).timeScale).toBe(1);
    const ready = snapshot(session, ride);
    expect(api(session).skipSupportWait()).toBe('unavailable');
    expect(snapshot(session, ride)).toEqual(ready);
  },
);

it.each(unavailableStates)('skipSupportWait refuses $label without mutation', ({ state }) => {
  const { session, ride } = setup();
  if (state !== undefined) bind(session, state);
  const before = snapshot(session, ride);
  expect(api(session).skipSupportWait()).toBe('unavailable');
  expect(snapshot(session, ride)).toEqual(before);
});

it.each(['walking', 'support-ride'] as const)(
  'skipSupportWait refuses a booked taxi in %s without mutation',
  (status) => {
    const { session, ride } = setup();
    const { current } = bind(session, { kind: 'stranded', status: 'walking' });
    book(session);
    current.state = { kind: 'stranded', status };
    const before = snapshot(session, ride);
    expect(api(session).skipSupportWait()).toBe('unavailable');
    expect(snapshot(session, ride)).toEqual(before);
  },
);

it('failed callSupport does not authorize skipping the wait', () => {
  const { session, ride } = setup();
  const { current } = bind(session, { kind: 'stranded', status: 'walking' });
  session.state.moneyVnd = 0;
  expect(session.callSupport()).toEqual({ status: 'insufficientFunds' });
  current.state = { kind: 'stranded', status: 'waiting-support' };
  const before = snapshot(session, ride);
  expect(api(session).skipSupportWait()).toBe('unavailable');
  expect(snapshot(session, ride)).toEqual(before);
});

it.each([0, 1])('refuses skipping at deadline plus %s minutes without mutation', (lateMin) => {
  const { session, ride } = setup();
  const { current } = bind(session, { kind: 'stranded', status: 'walking' });
  const booked = book(session);
  current.state = { kind: 'stranded', status: 'waiting-support' };
  session.state.clockMin = booked.readyAtClockMin + lateMin;
  expect(session.supportReady).toBe(true);
  const before = snapshot(session, ride);
  expect(api(session).skipSupportWait()).toBe('unavailable');
  expect(snapshot(session, ride)).toEqual(before);
});

it('toggles support fast-forward on and off during support-ride without advancing simulation', () => {
  const { session, ride } = setup();
  const { current } = bind(session, { kind: 'stranded', status: 'walking' });
  const booked = book(session);
  session.state.clockMin = booked.readyAtClockMin;
  current.state = { kind: 'stranded', status: 'support-ride' };
  const before = snapshot(session, ride);
  expect(api(session).supportFastForward).toBe(false);
  expect(api(session).timeScale).toBe(1);
  expect(api(session).setSupportFastForward(true)).toBe('success');
  expect(api(session).supportFastForward).toBe(true);
  expect(api(session).timeScale).toBe(4);
  expect(snapshot(session, ride)).toEqual(before);
  expect(api(session).setSupportFastForward(false)).toBe('success');
  expect(api(session).supportFastForward).toBe(false);
  expect(api(session).timeScale).toBe(1);
  expect(snapshot(session, ride)).toEqual(before);
});

it.each(unavailableStates.filter(({ label }) => label !== 'support-ride'))(
  'setSupportFastForward refuses $label and keeps scale 1',
  ({ state }) => {
    const { session, ride } = setup();
    if (state !== undefined) bind(session, state);
    const before = snapshot(session, ride);
    for (const on of [true, false]) {
      expect(api(session).setSupportFastForward(on)).toBe('unavailable');
      expect(api(session).supportFastForward).toBe(false);
      expect(api(session).timeScale).toBe(1);
      expect(snapshot(session, ride)).toEqual(before);
    }
  },
);

it.each(unavailableStates.filter(({ label }) => label !== 'support-ride'))(
  'clears fast-forward immediately when binding leaves support-ride for $label',
  ({ state }) => {
    const { session } = setup();
    const { current } = bind(session, { kind: 'stranded', status: 'support-ride' });
    expect(api(session).setSupportFastForward(true)).toBe('success');
    expect(api(session).timeScale).toBe(4);
    if (state === undefined) bindingApi(session).setTandem(undefined);
    else current.state = state;
    // No setter/steering/commit refresh: getters must observe a live binding transition.
    expect(api(session).timeScale).toBe(1);
    expect(api(session).supportFastForward).toBe(false);
    if (state !== undefined) {
      current.state = { kind: 'stranded', status: 'support-ride' };
      expect(api(session).supportFastForward).toBe(false);
      expect(api(session).timeScale).toBe(1);
    }
  },
);

it('successful rentBikeHere clears fast-forward even before caller changes the binding', () => {
  const { session } = setup(rental().distM);
  const { current } = bind(session, { kind: 'stranded', status: 'walking' });
  const booked = book(session);
  session.state.clockMin = booked.readyAtClockMin;
  current.state = { kind: 'stranded', status: 'support-ride' };
  expect(api(session).setSupportFastForward(true)).toBe('success');
  expect(api(session).timeScale).toBe(4);
  expect(session.rentBikeHere('exciter')).toBe('success');
  expect(api(session).supportFastForward).toBe(false);
  expect(api(session).timeScale).toBe(1);
  current.state = { kind: 'solo', status: 'rented' };
  expect(api(session).timeScale).toBe(1);
});

function driveSupport(fastForward: boolean) {
  const { session, ride: initialRide } = setup(rental().distM + 1000);
  let ride = initialRide;
  const { current } = bind(session, { kind: 'stranded', status: 'walking' });
  const plan = planSupportRide(haGiangNetwork, ride, rentalPoints);
  if (plan === null) throw new Error('Missing support plan');
  expect(plan.dir).toBe(-1);
  const booked = book(session);
  expect(booked.rentalId).toBe(plan.rental.id);
  session.state.clockMin = booked.readyAtClockMin;
  current.state = { kind: 'stranded', status: 'support-ride' };
  expect(api(session).setSupportFastForward(fastForward)).toBe('success');
  expect(api(session).timeScale).toBe(fastForward ? 4 : 1);
  const dtS = 0.05;
  const ctx: SteerRideContext = {
    network: haGiangNetwork,
    params: session.params,
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    dtS,
    assist: laneAssist.phuot,
    gradeAt: (road, at) => routeFrameAt(road.points, at).grade,
    curvatureAt: (road, at) => routeFrameAt(road.points, at).curvaturePerM,
  };
  const hostile: RideInput = { throttle: 0, brake: 1, steer: 1 };
  function frame() {
    for (let step = 0; step < api(session).timeScale; step++) {
      const command = session.steering(hostile);
      ctx.params = session.params;
      const result = stepSteerRide(ride, command, ctx);
      const road = haGiangNetwork.segments.find((s) => s.id === ride.segmentId);
      if (road === undefined) throw new Error('Missing current road');
      session.commit(
        ride,
        result.state,
        dtS,
        routeFrameAt(road.points, ride.distM).grade,
        hostile.brake,
      );
      ride = result.state;
    }
  }
  let frames = 0;
  for (; frames < 12000;) {
    frame();
    frames++;
    if (atRentalPoint(ride, rentalPoints)?.id === booked.rentalId && ride.speedMps < 0.01) break;
  }
  expect(frames).toBeLessThan(12000);
  expect(atRentalPoint(ride, rentalPoints)?.id).toBe(booked.rentalId);
  expect(ride.speedMps).toBeCloseTo(0, 2);
  const stopped = structuredClone(ride);
  // Keep simulating full accelerated frames after arrival to detect overshooting/drift.
  for (let i = 0; i < 8; i++) frame();
  expect(atRentalPoint(ride, rentalPoints)?.id).toBe(booked.rentalId);
  expect(ride.speedMps).toBeCloseTo(0, 2);
  expect(ride.distM).toBeCloseTo(stopped.distM, 6);
  return { frames, ride: stopped, rentalId: booked.rentalId };
}

it('reverse-main support-ride reaches the booked rental in at most one third of normal frames', () => {
  const normal = driveSupport(false);
  const fast = driveSupport(true);
  expect(fast.rentalId).toBe(normal.rentalId);
  expect(fast.ride.segmentId).toBe(normal.ride.segmentId);
  expect(fast.ride.distM).toBeCloseTo(normal.ride.distM, 6);
  expect(fast.frames).toBeLessThanOrEqual(normal.frames / 3);
});
