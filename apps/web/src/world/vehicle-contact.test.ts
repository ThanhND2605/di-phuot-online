import {
  bikes,
  cutscenes,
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
  CRASH_MIN_SPEED_MPS,
  finalizePrep,
  initSteerRide,
  obstacleDistanceM,
  RIDER_BODY_RADIUS_M,
  RIDE_ROAD_HALF_WIDTH_M,
  routeFrameAt,
  standUpSpot,
  stepSteerRide,
} from '@phuot/shared';
import type { SaveGame, SteerRideState, VehicleKind } from '@phuot/shared';
import { describe, expect, it, vi } from 'vitest';
import { SimSession } from '../ride/sim-session';
import { TrafficLayer, type ActiveVehicle } from './TrafficLayer';
import { ContactWatch, resolveHit } from './vehicle-contact';

const AT_M = 5_030;
const ride = (distM: number, over: Partial<SteerRideState> = {}): SteerRideState => ({
  ...initSteerRide(haGiangNetwork, {
    segmentId: 'ha-giang',
    distM,
    dir: 1,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
    odometerM: distM,
    ...over,
  }),
});

function session(state: SteerRideState): SimSession {
  const sim = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    state,
    { economy, haGiangPois, cutscenes },
    haGiangRoute,
    { write: vi.fn<(save: SaveGame) => boolean>(() => true) },
  );
  const result = finalizePrep({
    difficulty: { ...difficulties.phuot, failuresEnabled: false },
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
  sim.startPrepared(result);
  return sim;
}
const gapM = ({ pose, profile }: ActiveVehicle, { x, y }: SteerRideState) =>
  obstacleDistanceM({ shape: 'box', kind: 'rock', ...pose, ...profileSize(profile) }, x, y);
const profileSize = ({ halfWidthM, halfLengthM }: ActiveVehicle['profile']) => ({
  halfWidthM,
  halfLengthM,
});

/** The part of the game loop that matters here, at any frame rate. */
function game(start: SteerRideState, kind: VehicleKind | null = 'truck') {
  const sim = session(start);
  const traffic = new TrafficLayer(haGiangNetwork, 1);
  const watch = new ContactWatch();
  const crash = vi.spyOn(sim, 'crash');
  let state = start;
  if (kind) traffic.force(kind, start);
  const frame = (dtS: number, throttle = 0, scale = 1) => {
    if (!sim.paused)
      for (let i = 0; i < scale * Math.ceil(dtS / 0.1 - 1e-9); i++) {
        const { state: next } = stepSteerRide(
          state,
          { throttle, brake: 0, steer: 0 },
          {
            network: haGiangNetwork,
            params: defaultMotorbike,
            dtS: Math.min(dtS, 0.1),
            roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
            assist: 1,
            gradeAt: () => 0,
            curvatureAt: (road, distM) => routeFrameAt(road.points, distM).curvaturePerM,
          },
        );
        watch.record(state, next);
        state = next;
      }
    traffic.move({
      dtS: sim.paused ? 0 : dtS,
      rider: state,
      riderLateralM: state.lateralM,
      scene: { clockMin: 60, raining: true, seasonId: 'hoa-dao' },
      holds: [],
      roads: { junctionHeightAt: () => undefined },
    });
    const hit = watch.check(traffic.vehicles);
    if (!hit) return null;
    const result = resolveHit(sim, state, haGiangNetwork, hit);
    if (result.halts) traffic.halt(hit.vehicle.id);
    return { ...result, hit };
  };
  const getUp = () => {
    state = ride(0, { ...state, ...standUpSpot(haGiangNetwork, state, bodies(), []), speedMps: 0 });
    state = initSteerRide(haGiangNetwork, state);
    watch.jump();
    sim.endCrash();
  };
  const bodies = () => traffic.vehicles.map(({ pose, profile }) => ({ ...profile, pose }));
  return {
    sim,
    traffic,
    watch,
    crash,
    frame,
    getUp,
    get state() {
      return state;
    },
    set state(next) {
      state = next;
    },
  };
}
const headOn = (speedMps: number) => ride(AT_M, { lateralM: -1.6, speedMps });

describe('running into a vehicle', () => {
  it.each([
    [1 / 60, 1],
    [0.1, 1],
    [1 / 3, 1],
    [1, 1],
    [1 / 60, 4],
    [1 / 3, 4],
  ])('is one fall beside it, at %f s a frame and time x%i', (dtS, scale) => {
    const world = game(headOn(14));
    const { sim, traffic, frame } = world;
    for (let t = 0; t < 12 && !sim.activeCrash; t += dtS) frame(dtS, 0, scale);
    expect(sim.activeCrash).toMatchObject({ hit: 'vehicle', tier: 'heavy' });
    const [truck] = traffic.vehicles;
    expect(truck!.speedMps).toBe(0);
    expect(world.state.speedMps).toBe(0);
    expect(gapM(truck!, world.state)).toBeGreaterThanOrEqual(RIDER_BODY_RADIUS_M);
    expect(gapM(truck!, world.state)).toBeLessThan(1);
    // Everybody stands still until the rider is up again.
    const { pose } = truck!;
    for (let i = 0; i < 20; i++) frame(dtS);
    expect(traffic.vehicles[0]!.pose).toEqual(pose);

    world.getUp();
    expect(sim.paused).toBe(false);
    expect(world.state).toMatchObject({ speedMps: 0, lateralM: 1.6, dir: 1 });
    expect(gapM(traffic.vehicles[0]!, world.state)).toBeGreaterThan(1.2);
    // The way is free, so the lorry leaves, and nobody falls again.
    for (let t = 0; t < 15; t += dtS) frame(dtS);
    expect(world.crash).toHaveBeenCalledTimes(1);
    const left = traffic.vehicles.find(({ id }) => id === truck!.id);
    if (left) expect(gapM(left, world.state)).toBeGreaterThan(30);
  });

  it('is worse the faster they meet', () => {
    const tierAt = (speedMps: number) => {
      const { sim, frame } = game(headOn(speedMps));
      for (let i = 0; i < 1500 && !sim.activeCrash; i++) frame(1 / 60);
      return sim.activeCrash?.tier;
    };
    // The lorry brakes, so most of the impact is the speed of the bike.
    expect(tierAt(5)).toBe('light');
    expect(tierAt(7)).toBe('scrape');
    expect(tierAt(14)).toBe('heavy');
  });

  it('is only a stop at walking pace', () => {
    const world = game(headOn(0));
    const { sim, traffic, frame } = world;
    for (let i = 0; i < 1200; i++) frame(1 / 60);
    const [truck] = traffic.vehicles;
    expect(truck!.speedMps).toBe(0);
    // A little throttle now and then keeps the bike below the speed of a fall.
    let touched = 0;
    for (let i = 0; i < 1500; i++)
      if (frame(1 / 60, world.state.speedMps < 1.2 ? 0.8 : 0)) touched++;
    expect(touched).toBeGreaterThan(0);
    expect(sim.activeCrash).toBeUndefined();
    expect(gapM(truck!, world.state)).toBeGreaterThanOrEqual(RIDER_BODY_RADIUS_M - 1e-6);
    expect(gapM(truck!, world.state)).toBeLessThan(0.6);
  });

  it('never happens to a pillion rider, and is a bump for those on foot', () => {
    const roles = [
      ['passenger', false],
      ['walker', true],
    ] as const;
    for (const [role, moved] of roles) {
      const world = game(headOn(14));
      vi.spyOn(world.sim, 'tandemRole', 'get').mockReturnValue(role);
      let hits = 0;
      for (let i = 0; i < 400; i++) {
        const result = world.frame(1 / 60);
        if (!result) continue;
        hits++;
        expect(result.crashed).toBe(false);
        if (moved) expect(gapM(result.hit.vehicle, world.state)).toBeGreaterThan(0.3);
        else expect(result.halts).toBe(false);
      }
      expect(hits).toBeGreaterThan(0);
      expect(world.crash).not.toHaveBeenCalled();
    }
  });

  it('is a bump for whoever pushes a bike without petrol', () => {
    const world = game(headOn(14));
    world.sim.state = { ...world.sim.state, fuelL: 0 };
    let hits = 0;
    for (let i = 0; i < 400; i++) if (world.frame(1 / 60)) hits++;
    expect(hits).toBeGreaterThan(0);
    expect(world.crash).not.toHaveBeenCalled();
  });

  it('is not imagined after a jump over or onto a vehicle', () => {
    const world = game(ride(AT_M));
    const { traffic, watch, frame } = world;
    for (let i = 0; i < 120; i++) frame(1 / 60);
    const truck = traffic.vehicles[0]!;
    // Fast travel to the far side of the lorry.
    world.state = ride(AT_M + 150, { lateralM: -1.6 });
    watch.jump();
    expect(frame(1 / 60)).toBeNull();
    // And right into the middle of it: the two just part again.
    const { distM } = truck.at;
    world.state = ride(distM, { lateralM: -1.6, speedMps: 10 });
    watch.jump();
    for (let i = 0; i < 120; i++) expect(frame(1 / 60)).toBeNull();
    expect(world.crash).not.toHaveBeenCalled();
  });

  it('does not count while the ride is paused', () => {
    const world = game(headOn(14));
    for (let i = 0; i < 20; i++) world.frame(1 / 60);
    world.sim.enterPhoto();
    const before = { ...world.state };
    for (let i = 0; i < 300; i++) expect(world.frame(1 / 60)).toBeNull();
    expect(world.state).toEqual(before);
    world.sim.exitPhoto();
    for (let i = 0; i < 400 && !world.sim.activeCrash; i++) world.frame(1 / 60);
    expect(world.sim.activeCrash?.hit).toBe('vehicle');
  });

  it('lets oncoming traffic pass a rider who keeps to the right or near the middle', () => {
    for (const lateralM of [-0.4, 0, 1.6]) {
      const world = game(ride(AT_M, { lateralM, speedMps: 12 }), 'coach');
      let passed = false;
      for (let i = 0; i < 400; i++) {
        expect(world.frame(1 / 60, 0.3)).toBeNull();
        const [coach] = world.traffic.vehicles;
        passed ||= coach !== undefined && coach.at.distM < world.state.distM;
      }
      expect(passed).toBe(true);
    }
  });

  it.each([60, 10, 3])('spares a rider who only holds the throttle, %i fps', (fps) => {
    let met = 0;
    let falls = 0;
    for (let seed = 1; seed <= 6; seed++) {
      let state = ride(0);
      const traffic = new TrafficLayer(haGiangNetwork, seed);
      const watch = new ContactWatch();
      const seen = new Set<number>();
      const steps = Math.ceil(10 / fps);
      for (let i = 0; i < 260 * fps && state.distM < 10_000; i++) {
        for (let k = 0; k < steps; k++) {
          const { state: next } = stepSteerRide(
            state,
            { throttle: 1, brake: 0, steer: 0 },
            {
              network: haGiangNetwork,
              params: defaultMotorbike,
              dtS: 1 / fps / steps,
              roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
              assist: 1,
              gradeAt: () => 0,
              curvatureAt: (road, distM) => routeFrameAt(road.points, distM).curvaturePerM,
            },
          );
          watch.record(state, next);
          state = next;
        }
        traffic.move({
          dtS: 1 / fps,
          rider: state,
          riderLateralM: state.lateralM,
          scene: { clockMin: 500, raining: false, seasonId: 'hoa-dao' },
          holds: [],
          roads: { junctionHeightAt: () => undefined },
        });
        for (const { id } of traffic.vehicles) seen.add(id);
        const hit = watch.check(traffic.vehicles);
        if (!hit) continue;
        // Only a bend taken at full speed, which carries the bike into the other lane.
        expect(state.lateralM).toBeLessThan(-0.7);
        if (hit.impactMps >= CRASH_MIN_SPEED_MPS) falls++;
        watch.jump();
      }
      met += seen.size;
    }
    expect(met).toBeGreaterThan(30);
    expect(falls).toBeLessThanOrEqual(1);
  });
});
