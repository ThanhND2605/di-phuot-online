import { describe, expect, it } from 'vitest';
import {
  CRASH_MIN_SPEED_MPS,
  autopilotCommand,
  autopilotSurroundings,
  createCrossing,
  createRoadsideLife,
  createTraffic,
  crossingBlocks,
  followVehicle,
  haltVehicle,
  initSteerRide,
  LIFE_CHUNK_M,
  RIDE_ROAD_HALF_WIDTH_M,
  routeFrameAt,
  stepCrossing,
  stepSteerRide,
  junctionAhead,
  stepTraffic,
  vehicleContact,
} from '@phuot/shared';
import type {
  CrossingState,
  Dir,
  NetworkSegment,
  SteerRideContext,
  VehicleTrack,
} from '@phuot/shared';
import { haGiangLifeInput, haGiangLifeRules } from './life.ts';
import { defaultMotorbike } from './motorbike.ts';
import { haGiangNetwork } from './network.ts';

const NEAR_M = 400;
const PASSED_M = 60;

const segments = new Map(haGiangNetwork.segments.map((segment) => [segment.id, segment]));
function segmentOf(id: string): NetworkSegment {
  const segment = segments.get(id);
  if (!segment) throw new Error(`Missing road ${id}`);
  return segment;
}
const profiles = new Map(haGiangLifeRules.vehicles.map((profile) => [profile.kind, profile]));

interface Trip {
  segmentId: string;
  distM: number;
  dir: Dir;
  laneOffsetM: number;
  seed: number;
  /** Simulated seconds. */
  seconds: number;
  /** Bike steps of 0.1 s in one drawn frame, and how long that frame lasts for the others. */
  steps: number;
  frameS: number;
}
interface Outcome {
  km: number;
  /** Closing speed and place of every fall. */
  crashes: string[];
  longestStopS: number;
  stoppedAt: string;
  met: number;
  herds: number;
}

/** Rides the real roads the way the game does, frame by frame, with everybody around. */
function ride(trip: Trip): Outcome {
  const dtS = trip.frameS;
  const life = createRoadsideLife(haGiangLifeInput(trip.seed));
  const context: SteerRideContext = {
    network: haGiangNetwork,
    params: defaultMotorbike,
    dtS: 0.1,
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    assist: 0,
    gradeAt: (road, distM) => routeFrameAt(road.points, distM).grade,
    curvatureAt: (road, distM) => routeFrameAt(road.points, distM).curvaturePerM,
  };
  let rider = initSteerRide(haGiangNetwork, {
    segmentId: trip.segmentId,
    distM: trip.distM,
    dir: trip.dir,
    lateralM: trip.laneOffsetM,
    speedMps: 0,
    leanRad: 0,
    odometerM: 0,
  });
  let traffic = createTraffic(trip.seed);
  const tracks = new Map<number, VehicleTrack>();
  const crossings = new Map<string, CrossingState>();
  const out: Outcome = {
    km: 0,
    crashes: [],
    longestStopS: 0,
    stoppedAt: '',
    met: 0,
    herds: 0,
  };
  const met = new Set<number>();
  let stillS = 0;
  const finish = (): Outcome => ({ ...out, km: rider.odometerM / 1000, met: met.size });
  for (let i = 0; i < trip.seconds / dtS; i++) {
    const here = Math.floor(rider.distM / LIFE_CHUNK_M);
    for (let index = here - 1; index <= here + 1; index++) {
      if (index < 0 || index * LIFE_CHUNK_M >= segmentOf(rider.segmentId).lengthM) continue;
      for (const herd of life.herds(rider.segmentId, index))
        if (!crossings.has(herd.id)) crossings.set(herd.id, createCrossing(herd));
    }
    const waiting = [...crossings.values()].filter(
      ({ phase, herd }) => phase !== 'done' && herd.segmentId === rider.segmentId,
    );
    const vehicles = traffic.vehicles.map((vehicle) => ({
      at: vehicle,
      speedMps: vehicle.speedMps,
      halfLengthM: profiles.get(vehicle.kind)?.halfLengthM ?? 0,
    }));
    const path = [rider];
    let waitingFor = 'nothing';
    for (let step = 0; step < trip.steps; step++) {
      const command = autopilotCommand(rider, {
        ...context,
        stops: [],
        skipStopIds: new Set<string>(),
        laneOffsetM: trip.laneOffsetM,
        ...autopilotSurroundings(
          haGiangNetwork,
          rider,
          waiting.map(({ herd }) => herd),
          vehicles,
        ),
      });
      if (command.arrived) return finish();
      waitingFor = command.waitingFor?.cause ?? waitingFor;
      rider = stepSteerRide(rider, command.input, context).state;
      path.push(rider);
    }

    for (const [id, crossing] of crossings) {
      if (crossing.herd.segmentId !== rider.segmentId) continue;
      const riderAheadM = (crossing.herd.distM - rider.distM) * rider.dir;
      const next = stepCrossing(crossing, { dtS, riderAheadM, horn: false });
      if (next.phase === 'done' && crossing.phase !== 'done') out.herds++;
      if (riderAheadM < -PASSED_M || Math.abs(riderAheadM) > NEAR_M) crossings.delete(id);
      else crossings.set(id, next);
    }
    traffic = stepTraffic(traffic, {
      network: haGiangNetwork,
      rider,
      riderLateralM: rider.lateralM,
      dtS,
      density: 1,
      vehicles: haGiangLifeRules.vehicles,
      holds: [...crossings.values()].filter(crossingBlocks).map(({ herd }) => herd),
    });
    for (const vehicle of traffic.vehicles) {
      const profile = profiles.get(vehicle.kind);
      if (!profile) throw new Error('Unknown vehicle');
      const was = tracks.get(vehicle.id);
      const track = followVehicle(haGiangNetwork, was, vehicle, profile);
      tracks.set(vehicle.id, track);
      if (!was) continue;
      if (Math.hypot(track.pose.x - rider.x, track.pose.y - rider.y) > 60) continue;
      met.add(vehicle.id);
      let hit: ReturnType<typeof vehicleContact> = null;
      for (let step = 0; step < trip.steps && !hit; step++) {
        const [from, to] = [path[step], path[step + 1]];
        if (!from || !to) throw new Error('Short path');
        const between = (share: number) => ({
          x: was.pose.x + (track.pose.x - was.pose.x) * share,
          y: was.pose.y + (track.pose.y - was.pose.y) * share,
          headingRad: share < 0.5 ? was.pose.headingRad : track.pose.headingRad,
        });
        hit = vehicleContact({
          rider: { from, to, headingRad: to.headingRad, speedMps: to.speedMps },
          vehicle: {
            from: between(step / trip.steps),
            to: between((step + 1) / trip.steps),
            speedMps: vehicle.speedMps,
            ...profile,
          },
        });
      }
      if (!hit) continue;
      if (hit.impactMps >= CRASH_MIN_SPEED_MPS)
        out.crashes.push(
          `seed ${trip.seed}: ${vehicle.kind} at ${hit.impactMps.toFixed(1)} m/s, ${rider.segmentId}@${rider.distM.toFixed(0)}`,
        );
      traffic = haltVehicle(traffic, vehicle.id);
    }
    stillS = rider.speedMps < 0.2 ? stillS + dtS : 0;
    if (stillS > out.longestStopS) {
      out.longestStopS = stillS;
      out.stoppedAt = `${trip.seed}: ${rider.segmentId}@${rider.distM.toFixed(0)} for ${waitingFor}`;
    }
  }
  return finish();
}

const SMOOTH = { steps: 1, frameS: 0.1 };
/** Five pictures a second. */
const SLOW = { steps: 2, frameS: 0.2 };
/** The taxi of a stranded friend, fast forwarded. With other seeds it now and then bumps a vehicle, which never makes a taxi fall. */
const TAXI = { steps: 4, frameS: 0.1 };
const LANES_M = [0, 1, 1.6, -1];

const trips: Trip[] = haGiangNetwork.segments.flatMap(({ id, lengthM }, road) =>
  ([1, -1] as const).map((dir, i) => {
    const pace = [SMOOTH, SLOW, TAXI][(road + i) % 3] ?? SMOOTH;
    return {
      segmentId: id,
      distM: lengthM * (0.2 + 0.13 * road),
      dir,
      laneOffsetM: LANES_M[(road + 2 * i) % LANES_M.length] ?? 0,
      seed: 10 * road + i + 1,
      seconds: 400 / Math.max(1, pace.steps / 2),
      ...pace,
    };
  }),
);

describe('autopilot among traffic and herds on the real roads', () => {
  it('never crashes and never gets stuck', () => {
    const outcomes = trips.map(ride);
    const total = (of: (outcome: Outcome) => number) =>
      outcomes.reduce((sum, outcome) => sum + of(outcome), 0);
    expect(outcomes.flatMap((outcome) => outcome.crashes)).toEqual([]);
    const longest = outcomes.reduce((a, b) => (b.longestStopS > a.longestStopS ? b : a));
    expect(longest.longestStopS, longest.stoppedAt).toBeLessThan(60);
    // The ride must have met enough of both to prove anything.
    expect(total((outcome) => outcome.km)).toBeGreaterThan(60);
    expect(total((outcome) => outcome.met)).toBeGreaterThan(100);
    expect(total((outcome) => outcome.herds)).toBeGreaterThan(30);
  }, 60_000);
});

describe('autopilot behind vehicles parked at the end of the road', () => {
  const ends = haGiangNetwork.segments.flatMap((road) =>
    ([1, -1] as const)
      .map((dir) => ({ road, dir, endM: dir === 1 ? road.lengthM : 0 }))
      .filter(
        ({ road: { id }, dir, endM }) =>
          junctionAhead(haGiangNetwork, { segmentId: id, distM: endM, dir }, 0) === null,
      ),
  );

  it('arrives there instead of waiting forever', () => {
    expect(ends.length).toBeGreaterThan(1);
    for (const { road, dir, endM } of ends)
      for (const kinds of [['truck'], ['motorbike'], ['coach', 'motorbike']] as const) {
        const context: SteerRideContext = {
          network: haGiangNetwork,
          params: defaultMotorbike,
          dtS: 0.1,
          roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
          assist: 0,
          gradeAt: (on, distM) => routeFrameAt(on.points, distM).grade,
          curvatureAt: (on, distM) => routeFrameAt(on.points, distM).curvaturePerM,
        };
        const place = { segmentId: road.id, dir };
        let rider = initSteerRide(haGiangNetwork, {
          ...place,
          distM: endM - dir * 400,
          lateralM: 0,
          speedMps: 0,
          leanRad: 0,
          odometerM: 0,
        });
        let traffic: ReturnType<typeof createTraffic> = {
          ...createTraffic(1),
          untilSpawnS: 1e9,
          vehicles: kinds.map((kind, id) => ({
            ...place,
            id,
            kind,
            distM: endM - dir * (330 - 30 * id),
            speedMps: 7,
            flashing: false,
          })),
        };
        let arrived = null;
        let timeS = 0;
        for (; timeS < 300 && !arrived; timeS += 0.1) {
          const vehicles = traffic.vehicles.map((vehicle) => ({
            at: vehicle,
            speedMps: vehicle.speedMps,
            halfLengthM: profiles.get(vehicle.kind)?.halfLengthM ?? 0,
          }));
          const command = autopilotCommand(rider, {
            ...context,
            stops: [],
            skipStopIds: new Set<string>(),
            laneOffsetM: 0,
            ...autopilotSurroundings(haGiangNetwork, rider, [], vehicles),
          });
          arrived = command.arrived;
          rider = stepSteerRide(rider, command.input, context).state;
          traffic = stepTraffic(traffic, {
            network: haGiangNetwork,
            rider,
            riderLateralM: rider.lateralM,
            dtS: 0.1,
            density: 1,
            vehicles: haGiangLifeRules.vehicles,
            holds: [],
          });
        }
        const where = `${road.id} ${dir} behind ${kinds.join('+')}`;
        expect(arrived, where).toEqual({ kind: 'deadEnd' });
        expect(Math.abs(endM - rider.distM), where).toBeLessThan(45);
      }
  }, 60_000);
});
