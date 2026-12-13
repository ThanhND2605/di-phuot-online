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

import { bikes, rentalPoints, laneAssist } from '@phuot/content';
import {
  exitToward,
  junctionAhead,
  STRANDED_CONSTANTS,
  stepWalker,
  stepSim,
  planSupportRide,
  supportWaitMin,
  atRentalPoint,
  rentBikeAt,
  applyRideLimits,
  stepSteerRide,
  routeFrameAt,
  RIDE_ROAD_HALF_WIDTH_M,
  type RideInput,
  type SteerRideContext,
} from '@phuot/shared';
interface StrandedApi {
  callSupport():
    | { status: 'success'; fareVnd: number; waitMin: number; rentalId: string }
    | { status: 'unavailable' | 'insufficientFunds' };
  readonly supportReady: boolean;
  rentBikeHere(bikeId: string): 'success' | 'unavailable' | 'insufficientFunds';
  busHomeHere(): 'success' | 'unavailable';
}
function api(session: SimSession): StrandedApi {
  if (
    !('callSupport' in session) ||
    typeof session.callSupport !== 'function' ||
    !('supportReady' in session) ||
    !('rentBikeHere' in session) ||
    typeof session.rentBikeHere !== 'function' ||
    !('busHomeHere' in session) ||
    typeof session.busHomeHere !== 'function'
  )
    throw new Error('Missing D3c-4 stranded API');
  return session as SimSession & StrandedApi;
}
function rental() {
  const point = rentalPoints.find((p) => p.stopId === 'yen-minh');
  if (point === undefined) throw new Error('Missing Yen Minh rental');
  return point;
}
it('walker commits shared body simulation with doubled stamina cost and preserves the bike', () => {
  const { session, ride } = setup();
  bind(session, { kind: 'stranded', status: 'walking' });
  const before = structuredClone(session.state);
  const next = { ...ride, distM: ride.distM + 100, odometerM: 100 };
  const input = inputFor(session, ride, next);
  const solo = stepSim(before, input, session.difficulty).state;
  session.commit(ride, next, 10, 0.1, 0);
  expect(session.state).toEqual(stepWalker(before, input, session.difficulty).state);
  expect(before.stamina - session.state.stamina).toBeCloseTo(
    (before.stamina - solo.stamina) * STRANDED_CONSTANTS.walkStaminaMul,
    10,
  );
  expect(session.params).toEqual(
    applyRideLimits(
      { ...defaultMotorbike, maxSpeedMps: STRANDED_CONSTANTS.walkSpeedMps },
      session.limits,
    ),
  );
});
it('exhausted walker has effectively zero maximum speed', () => {
  const { session, ride } = setup();
  session.state.stamina = 0;
  bind(session, { kind: 'stranded', status: 'walking' });
  session.commit(ride, { ...ride }, 0.05, 0, 0);
  expect(session.params.maxSpeedMps).toBeCloseTo(0, 6);
});
it.each(['walking', 'waiting-support', 'support-ride'] as const)(
  'broadcasts stranded activity %s',
  (status) => {
    const { session } = setup();
    const { current } = bind(session, { kind: 'stranded', status: 'walking' });
    current.state = { kind: 'stranded', status };
    expect(session.groupActivity.activity).toBe(status);
  },
);
it.each(['refuel', 'repair', 'callRescue', 'fastTravel'] as const)(
  'walker refuses %s without spending',
  (service) => {
    const { session } = setup();
    session.state.fuelL = 0;
    session.state.faults = ['flatTyre'];
    if (service === 'refuel' || service === 'repair')
      session.menu = {
        id: 'service',
        osmId: 'node/1',
        kind: service === 'refuel' ? 'fuel' : 'repair',
        name: 'Service',
        distM: 1000,
        lat: 0,
        lon: 0,
        offsetM: 0,
      };
    if (service === 'fastTravel') session.menu = haGiangRoute.stops[0];
    bind(session, { kind: 'stranded', status: 'walking' });
    const before = structuredClone(session.state);
    expect(
      service === 'refuel'
        ? session.refuel(1)
        : service === 'repair'
          ? session.repair('flatTyre')
          : session[service](),
    ).toBe('unavailable');
    expect(session.state).toEqual(before);
  },
);
it('support books the road plan, charges once and becomes ready at the exact clock deadline', () => {
  const { session, ride } = setup(rental().distM - 1000);
  bind(session, { kind: 'stranded', status: 'walking' });
  const plan = planSupportRide(haGiangNetwork, ride, rentalPoints);
  if (plan === null) throw new Error('Missing support plan');
  const wait = supportWaitMin(session.seed);
  const before = structuredClone(session.state);
  expect(api(session).callSupport()).toEqual({
    status: 'success',
    fareVnd: plan.fareVnd,
    waitMin: wait.waitMin,
    rentalId: plan.rental.id,
  });
  expect(session.state.moneyVnd).toBe(before.moneyVnd - plan.fareVnd);
  expect(api(session).supportReady).toBe(false);
  session.state.clockMin = before.clockMin + wait.waitMin - 0.001;
  expect(api(session).supportReady).toBe(false);
  session.state.clockMin = before.clockMin + wait.waitMin;
  expect(api(session).supportReady).toBe(true);
});
it('support rejects insufficient funds without changing money', () => {
  const { session } = setup();
  bind(session, { kind: 'stranded', status: 'walking' });
  session.state.moneyVnd = 0;
  const before = structuredClone(session.state);
  expect(api(session).callSupport()).toEqual({ status: 'insufficientFunds' });
  expect(session.state).toEqual(before);
  expect(api(session).supportReady).toBe(false);
});
it.each([
  paired('driver'),
  paired('passenger'),
  { kind: 'solo', status: 'riding' },
  { kind: 'stranded', status: 'waiting-support' },
  { kind: 'stranded', status: 'support-ride' },
] satisfies TandemState[])('callSupport unavailable in $kind/$status', (state) => {
  const { session } = setup();
  bind(session, state);
  const before = structuredClone(session.state);
  expect(api(session).callSupport()).toEqual({ status: 'unavailable' });
  expect(session.state).toEqual(before);
});
it.each(['reverse-main', 'branch-junction'] as const)(
  'support drives real roads (%s), ignores hostile input and stops at booked rental',
  (scenario) => {
    const game = setup(rental().distM + 1000);
    const { session } = game;
    if (scenario === 'branch-junction') {
      Object.assign(
        game.ride,
        initSteerRide(haGiangNetwork, {
          ...game.ride,
          segmentId: 'lung-cu-ma-le',
          distM: 100,
          dir: -1,
          speedMps: 0,
        }),
      );
    }
    let ride = game.ride;
    const { current } = bind(session, { kind: 'stranded', status: 'walking' });
    const plan = planSupportRide(haGiangNetwork, ride, rentalPoints);
    if (plan === null) throw new Error('Missing support plan');
    const junction =
      scenario === 'branch-junction' ? junctionAhead(haGiangNetwork, ride, 200) : null;
    const expectedExit =
      junction === null
        ? undefined
        : exitToward(haGiangNetwork, junction.exits, {
            segmentId: plan.rental.segmentId,
            distM: plan.rental.distM,
            dir: 1,
          });
    if (scenario === 'branch-junction' && expectedExit === undefined)
      throw new Error('Expected rental exit at real junction');
    let tookExpectedExit = false;
    const booked = api(session).callSupport();
    if (booked.status !== 'success') throw new Error('Expected support booking');
    session.state.clockMin += booked.waitMin;
    current.state = { kind: 'stranded', status: 'support-ride' };
    const wave = bikes.find((b) => b.id === 'wave');
    if (wave === undefined) throw new Error('Missing wave');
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
    for (let i = 0; i < 12000; i++) {
      const command = session.steering(hostile);
      ctx.params = session.params;
      const result = stepSteerRide(ride, command, ctx);
      const grade = routeFrameAt(
        haGiangNetwork.segments.find((s) => s.id === ride.segmentId)?.points ?? haGiangRoute.points,
        ride.distM,
      ).grade;
      session.commit(ride, result.state, dtS, grade, hostile.brake);
      if (expectedExit !== undefined && result.state.segmentId !== ride.segmentId) {
        expect(result.state.segmentId).toBe(expectedExit.segmentId);
        expect(result.state.dir).toBe(expectedExit.dir);
        tookExpectedExit = true;
      }
      ride = result.state;
      if (atRentalPoint(ride, rentalPoints)?.id === booked.rentalId && ride.speedMps < 0.01) break;
    }
    if (scenario === 'branch-junction') expect(tookExpectedExit).toBe(true);
    expect(booked.rentalId).toBe(plan.rental.id);
    expect(atRentalPoint(ride, rentalPoints)?.id).toBe(booked.rentalId);
    expect(ride.speedMps).toBeCloseTo(0, 2);
    expect(session.params).toEqual(applyRideLimits(wave.params, session.limits));
    const stopped = session.steering(hostile);
    const result = stepSteerRide(ride, stopped, { ...ctx, params: session.params });
    session.commit(ride, result.state, dtS, 0, hostile.brake);
    expect(atRentalPoint(result.state, rentalPoints)?.id).toBe(booked.rentalId);
    expect(result.state.speedMps).toBeCloseTo(0, 2);
  },
);
it.each(['walking', 'support-ride'] as const)(
  'rents a selected bike at the rental in %s using shared pricing and condition',
  (status) => {
    const { session, ride } = setup(rental().distM);
    const { current } = bind(session, { kind: 'stranded', status });
    const bike = bikes.find((b) => b.id === 'exciter');
    if (bike === undefined) throw new Error('Missing exciter');
    const expected = rentBikeAt(structuredClone(session.state), bike, session.seed);
    if (!expected.ok) throw new Error('Expected affordable rental');
    expect(api(session).rentBikeHere(bike.id)).toBe('success');
    expect(session.state).toEqual(expected.state);
    // The caller dispatches the shared rent transition after a successful local purchase.
    current.state = { kind: 'solo', status: 'rented' };
    session.commit(ride, { ...ride }, 0, 0, 0);
    expect(session.params).toEqual(applyRideLimits(bike.params, session.limits));
  },
);
it('cannot rent without funds, unknown bike or away from a rental', () => {
  const { session } = setup(rental().distM);
  bind(session, { kind: 'stranded', status: 'walking' });
  session.state.moneyVnd = 0;
  const before = structuredClone(session.state);
  expect(api(session).rentBikeHere('wave')).toBe('insufficientFunds');
  expect(api(session).rentBikeHere('missing-bike')).toBe('unavailable');
  expect(session.state).toEqual(before);
  const away = setup(1000).session;
  bind(away, { kind: 'stranded', status: 'walking' });
  expect(api(away).rentBikeHere('wave')).toBe('unavailable');
  expect(api(away).busHomeHere()).toBe('unavailable');
});
it.each(['walking', 'support-ride'] as const)('bus ends the trip from a rental in %s', (status) => {
  const { session, ride } = setup(rental().distM);
  bind(session, { kind: 'stranded', status });
  expect(api(session).busHomeHere()).toBe('success');
  expect(session.finished).toBe(true);
  expect(session.stats).toMatchObject({ finished: true, finishKind: 'bus' });
  expect(ride.speedMps).toBe(0);
});
it.each([
  paired('driver'),
  paired('passenger'),
  { kind: 'solo', status: 'riding' },
  { kind: 'stranded', status: 'waiting-support' },
] satisfies TandemState[])('rental and bus refuse $kind/$status even at rental', (state) => {
  const { session } = setup(rental().distM);
  bind(session, state);
  const before = structuredClone(session.state);
  expect(api(session).rentBikeHere('wave')).toBe('unavailable');
  expect(api(session).busHomeHere()).toBe('unavailable');
  expect(session.state).toEqual(before);
  expect(session.finished).toBe(false);
});
