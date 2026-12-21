import { afterEach, expect, it, vi } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  laneAssist,
  rentalPoints,
} from '@phuot/content';
import * as shared from '@phuot/shared';
import type { TandemState } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import * as simulation from './sim-session';

const rental = rentalPoints.find((p) => p.stopId === 'yen-minh');
if (!rental) throw new Error('Missing Yen Minh rental');
const target = rental;
function setup(query = 'seed=1&weather=clear&season=summer', distM = target.distM - 300) {
  const ride = shared.initSteerRide(haGiangNetwork, {
    segmentId: haGiangRoute.id,
    distM,
    dir: 1,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
    odometerM: 0,
  });
  const sim = new simulation.SimSession(
    defaultMotorbike,
    { ...difficulties, phuot: { ...difficulties.phuot, failuresEnabled: false } },
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois, network: haGiangNetwork },
    haGiangRoute,
    { write: () => true, writeGroup: () => true },
    () => Date.UTC(2026, 11, 13),
  );
  sim.state.moneyVnd = 5_000_000;
  if (!sim.preparing) sim.tripId = 'recovery-trip';
  return sim;
}
function bind(sim: simulation.SimSession, state: TandemState) {
  const current = { state };
  sim.setTandem({ state: () => current.state, publishBikeState: () => {} });
  return current;
}
function savedBooking(status: 'waiting-support' | 'support-ride', rentalId = target.id) {
  const source = setup();
  const save = source.toSave(42);
  return {
    ...save,
    tandem: { status, support: { rentalId, readyAtClockMin: save.sim.clockMin + 12 } },
  };
}
function restore(status: 'waiting-support' | 'support-ride', rentalId = target.id) {
  const save = savedBooking(status, rentalId);
  const sim = setup('');
  expect(sim.resume(save)).toBe('success');
  const current = bind(sim, { kind: 'stranded', status });
  return { sim, save, current };
}
afterEach(() => {
  vi.restoreAllMocks();
  useGameStore.setState(null, true);
});
it.each(['solo', 'driver'] as const)(
  'R5 handover applies known bike params and saves identity as %s',
  (role) => {
    const sim = setup();
    if (role === 'driver')
      bind(sim, {
        kind: 'paired',
        role: 'driver',
        partnerId: '22222222-2222-4222-8222-222222222222',
        epoch: 5,
        partnerConnected: true,
        partnerLastSeenMs: 0,
      });
    const bike = bikes.find((b) => b.id === 'exciter');
    if (!bike) throw new Error('Missing exciter');
    const share = { ...shared.bikeShareOf(sim.state), fuelL: 1.25 };
    const pos = {
      segmentId: haGiangRoute.id,
      distM: target.distM - 100,
      dir: -1 as const,
      lateralM: -0.4,
    };
    const before = structuredClone(sim.state);
    const effect = { type: 'become-driver' as const, share, pos, bikeId: bike.id };
    sim.applyTandemEffect(effect);
    expect(sim.toSave().bikeId).toBe(bike.id);
    expect(Reflect.get(sim, 'bikeId')).toBe(bike.id);
    expect(sim.params).toEqual(
      shared.applyRideLimits(
        role === 'driver' ? shared.tandemMotorbikeParams(bike.params) : bike.params,
        sim.limits,
      ),
    );
    expect(sim.state).toEqual(shared.withBikeShare(before, share));
    expect(sim.rideState).toMatchObject(pos);
  },
);
it('R5 unknown bike preserves identity/params while applying share and position', () => {
  const sim = setup();
  const before = sim.toSave();
  const params = { ...sim.params };
  const share = { ...shared.bikeShareOf(sim.state), fuelL: 1 };
  const pos = {
    segmentId: haGiangRoute.id,
    distM: target.distM - 50,
    dir: 1 as const,
    lateralM: 0.3,
  };
  const effect = { type: 'become-driver' as const, bikeId: 'nonexistent-bike', share, pos };
  sim.applyTandemEffect(effect);
  expect(sim.toSave().bikeId).toBe(before.bikeId);
  expect(sim.params).toEqual(params);
  expect(shared.bikeShareOf(sim.state)).toEqual(share);
  expect(sim.rideState).toMatchObject(pos);
});
it.each(['waiting-support', 'support-ride'] as const)(
  'R6 toSave persists a live booking in %s',
  (status) => {
    const sim = setup();
    const current = bind(sim, { kind: 'stranded', status: 'walking' });
    const clock = sim.state.clockMin;
    const booking = sim.callSupport();
    expect(booking.status).toBe('success');
    if (booking.status !== 'success') throw new Error('Expected successful booking');
    current.state = { kind: 'stranded', status };
    expect(sim.toSave().tandem).toEqual({
      status,
      support: { rentalId: booking.rentalId, readyAtClockMin: clock + booking.waitMin },
    });
  },
);
it('R6 resume restores deadline without charging again and preserves booking on next save', () => {
  const { sim, save } = restore('waiting-support');
  expect(sim.state.moneyVnd).toBe(save.sim.moneyVnd);
  sim.state.clockMin = save.tandem.support.readyAtClockMin - 0.001;
  expect(sim.supportReady).toBe(false);
  sim.state.clockMin = save.tandem.support.readyAtClockMin;
  expect(sim.supportReady).toBe(true);
  expect(sim.state.moneyVnd).toBe(save.sim.moneyVnd);
  expect(sim.toSave().tandem).toEqual(save.tandem);
});
it('R6 unknown rental restores no booking and allows a fresh call after returning to walking', () => {
  const { sim, current, save } = restore('waiting-support', 'unknown-rental');
  sim.state.clockMin = save.tandem.support.readyAtClockMin + 1;
  expect(sim.supportReady).toBe(false);
  expect(sim.toSave().tandem).not.toHaveProperty('support');
  current.state = { kind: 'stranded', status: 'walking' };
  expect(sim.callSupport().status).toBe('success');
});
it('R6 resumed support ride drives to booked rental and stays stopped there', () => {
  const { sim, save } = restore('support-ride');
  sim.state.clockMin = save.tandem.support.readyAtClockMin;
  // Readiness is also an early assertion that this is a restored booking, not manual input.
  expect(sim.supportReady).toBe(true);
  let ride = shared.initSteerRide(haGiangNetwork, sim.rideState);
  const hostile = { throttle: 0, brake: 1, steer: 1 };
  for (let i = 0; i < 3000; i++) {
    const command = sim.steering(hostile);
    const result = shared.stepSteerRide(ride, command, {
      network: haGiangNetwork,
      params: sim.params,
      roadHalfWidthM: shared.RIDE_ROAD_HALF_WIDTH_M,
      dtS: 0.05,
      assist: laneAssist.phuot,
      gradeAt: (road, dist) => shared.routeFrameAt(road.points, dist).grade,
      curvatureAt: (road, dist) => shared.routeFrameAt(road.points, dist).curvaturePerM,
    });
    sim.commit(ride, result.state, 0.05, 0, hostile.brake);
    ride = result.state;
    if (shared.atRentalPoint(ride, [target]) && ride.speedMps < 0.01) break;
  }
  expect(shared.atRentalPoint(ride, rentalPoints)?.id).toBe(save.tandem.support.rentalId);
  expect(ride.speedMps).toBeCloseTo(0, 2);
  expect(sim.steering(hostile)).toMatchObject({ throttle: 0, brake: 1 });
});
it('R6 resume routes through a branch toward the saved rental rather than rebooking nearest', () => {
  const save = savedBooking('support-ride');
  save.ride = { ...save.ride, segmentId: 'lung-cu-ma-le', distM: 100, dir: -1 };
  save.sim.clockMin = save.tandem.support.readyAtClockMin;
  const sim = setup('');
  expect(sim.resume(save)).toBe('success');
  bind(sim, { kind: 'stranded', status: 'support-ride' });
  const junction = shared.junctionAhead(
    haGiangNetwork,
    sim.rideState,
    shared.AUTOPILOT_LOOKAHEAD_M,
  );
  expect(junction).not.toBeNull();
  const exit = vi.spyOn(shared, 'exitToward');
  sim.steering({ throttle: 0, brake: 1, steer: 1 });
  expect(exit).toHaveBeenCalledWith(haGiangNetwork, junction?.exits, { ...target, dir: 1 });
});
