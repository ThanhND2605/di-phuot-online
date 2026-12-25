import { advance, junctionAhead, uTurn } from '../network/position.ts';
import type { Dir, JunctionExit, NetPos } from '../network/position.ts';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import { requireRange } from '../sim/validate.ts';
import { TERRAIN_CARVE } from '../terrain/ground-sampler.ts';
import { routeFrameAt } from '../world/route-frame.ts';
import { sampleRouteAt } from '../world/route-sampling.ts';
import { RIDER_BODY_RADIUS_M } from './contact.ts';
import { besideRoad } from './pose.ts';
import { pickWeighted, placeRandom } from './random.ts';
import type { VehicleKind, VehicleProfile } from './schema.ts';

export const TRAFFIC_MAX_VEHICLES = 6;
export const TRAFFIC_SPAWN_AHEAD_M = 350;
export const TRAFFIC_DESPAWN_M = 500;

const MAX_DT_S = 1;
const STEP_S = 0.1;
const ACCEL_MPS2 = 1.5;
const COMFORT_BRAKE_MPS2 = 2.5;
const HARD_BRAKE_MPS2 = 8;
const REACTION_S = 0.5;
const STANDING_GAP_M = 3;
const HOLD_GAP_M = 8;
const RIDER_HALF_LENGTH_M = 1;
const STOPPED_M = 0.2;

const BEND_ACCEL_MPS2 = 2;
const BEND_MIN_MPS = 2;
const BEND_WINDOW_M = 14;
const BEND_LOOK_M = [0, 8, 16, 28] as const;
const TURN_MPS = 4;
const TURN_MIN_RAD = 0.5;

// Within LINE_M of a junction a vehicle is committed; others wait behind that line.
const JUNCTION_LOOK_M = 60;
const LINE_M = 20;

// Seconds of full-density traffic between two vehicles.
const SPAWN_GAP_S = { min: 10, max: 26 };
const FIRST_SPAWN_S = { min: 2, max: 12 };
const SPAWN_ROOM_M = 40;
// On a switchback the road 350 m ahead can be right above the rider: nothing may pop up there.
const SPAWN_MIN_CROW_M = 150;
const PASSED_M = 250;
const END_OF_ROAD_CROW_M = 100;

const MOVE_OVER_MAX_M = 0.7;
const PASSING_GAP_M = 0.45;

const FLASH_M = 120;
const BLIND_OFFSET_M = 6;

export interface Vehicle extends NetPos {
  id: number;
  kind: VehicleKind;
  /** Real road metres per second, on purpose not multiplied by SPEED_SCALE. */
  speedMps: number;
  flashing: boolean;
}
export interface TrafficState {
  readonly vehicles: readonly Vehicle[];
  readonly nextId: number;
  readonly rngSeed: number;
  /** Seconds of full-density traffic left before the next vehicle. */
  readonly untilSpawnS: number;
}
export interface TrafficContext {
  network: RoadNetwork;
  rider: NetPos;
  dtS: number;
  density: number;
  vehicles: readonly VehicleProfile[];
  /** Places nobody may drive through right now, such as a herd on the road. */
  holds: readonly { segmentId: string; distM: number }[];
  /** Where on or beside the asphalt the rider is, positive right of their travel. */
  riderLateralM?: number;
}
export interface VehiclePose {
  x: number;
  y: number;
  elevM: number;
  /** Clockwise from north, along the direction of travel. */
  headingRad: number;
  /** Positive right of travel, as for the rider. */
  lateralM: number;
}

/**
 * How far an oncoming driver moves over to the verge for a rider near the middle of the road,
 * where the lanes alone leave a few centimetres. riderLateralM is seen from the vehicle.
 */
export function moveOverM(
  profile: Pick<VehicleProfile, 'laneOffsetM' | 'halfWidthM'>,
  riderLateralM: number,
): number {
  const { laneOffsetM, halfWidthM } = profile;
  // Somebody on the driver's own verge is not helped by it.
  if (riderLateralM > laneOffsetM) return 0;
  const roomM = Math.min(MOVE_OVER_MAX_M, TERRAIN_CARVE.halfWidthM - laneOffsetM - halfWidthM);
  const wantedM = riderLateralM + RIDER_BODY_RADIUS_M + PASSING_GAP_M + halfWidthM - laneOffsetM;
  return Math.max(0, Math.min(roomM, wantedM));
}

const segmentMaps = new WeakMap<RoadNetwork, Map<string, NetworkSegment>>();
function segmentOf(network: RoadNetwork, id: string): NetworkSegment {
  let map = segmentMaps.get(network);
  if (!map) {
    map = new Map(network.segments.map((segment) => [segment.id, segment]));
    segmentMaps.set(network, map);
  }
  const segment = map.get(id);
  if (!segment) throw new RangeError(`Unknown segment: ${id}`);
  return segment;
}

const between = (range: { min: number; max: number }, roll: number): number =>
  range.min + roll * (range.max - range.min);

export function createTraffic(seed: number): TrafficState {
  const random = placeRandom(seed, 'traffic');
  return {
    vehicles: [],
    nextId: 1,
    rngSeed: Math.floor(random() * 0x100000000),
    untilSpawnS: between(FIRST_SPAWN_S, random()),
  };
}

export function vehiclePose(
  network: RoadNetwork,
  vehicle: NetPos,
  profile: Pick<VehicleProfile, 'laneOffsetM'>,
): VehiclePose {
  const { points } = segmentOf(network, vehicle.segmentId);
  const { x, y, roadHeadingRad } = besideRoad(
    points,
    vehicle.distM,
    vehicle.dir * profile.laneOffsetM,
  );
  const headingRad = vehicle.dir === 1 ? roadHeadingRad : roadHeadingRad + Math.PI;
  return {
    x,
    y,
    elevM: sampleRouteAt(points, vehicle.distM).elevM,
    headingRad: Math.atan2(Math.sin(headingRad), Math.cos(headingRad)),
    lateralM: profile.laneOffsetM,
  };
}

/** The road just around one vehicle: the junction it nears, its exit, and the one it left. */
interface Plan {
  vehicle: Vehicle;
  profile: VehicleProfile;
  ahead: { junctionId: string; distM: number; exit: JunctionExit | undefined } | null;
  behindId: string | null;
}

function planOf(network: RoadNetwork, vehicle: Vehicle, profile: VehicleProfile): Plan {
  const ahead = junctionAhead(network, vehicle, JUNCTION_LOOK_M);
  return {
    vehicle,
    profile,
    // The straightest exit, which is also what advance() takes without a chooser.
    ahead: ahead && {
      junctionId: ahead.junctionId,
      distM: ahead.distanceM,
      exit: ahead.exits[0],
    },
    behindId: junctionAhead(network, uTurn(vehicle), LINE_M)?.junctionId ?? null,
  };
}

/** Metres along the plan's path to a road position, or null when the path misses it. */
function pathTo(plan: Plan, segmentId: string, distM: number, dir?: Dir): number | null {
  const { vehicle, ahead } = plan;
  if (vehicle.segmentId === segmentId && (dir === undefined || dir === vehicle.dir)) {
    const gapM = (distM - vehicle.distM) * vehicle.dir;
    const leavesFirst = ahead?.exit && ahead.exit.segmentId !== segmentId && gapM > ahead.distM;
    if (gapM > 0 && !leavesFirst) return gapM;
  }
  const exit = ahead?.exit;
  if (ahead && exit?.segmentId === segmentId && (dir === undefined || dir === exit.dir)) {
    const beyondM = (distM - exit.distM) * exit.dir;
    if (beyondM >= 0) return ahead.distM + beyondM;
  }
  return null;
}

/** Fastest speed from which gapM is still enough to match a leader that brakes. */
function safeSpeed(gapM: number, leaderMps: number): number {
  if (gapM <= STOPPED_M && leaderMps === 0) return 0;
  const lagMps = COMFORT_BRAKE_MPS2 * REACTION_S;
  const room = lagMps * lagMps + leaderMps * leaderMps + 2 * COMFORT_BRAKE_MPS2 * gapM;
  return Math.max(0, Math.sqrt(Math.max(0, room)) - lagMps);
}

const slowingTo = (speedMps: number, inM: number): number =>
  Math.sqrt(speedMps * speedMps + 2 * COMFORT_BRAKE_MPS2 * inM);

const turns = (plan: Plan): boolean =>
  plan.ahead?.exit !== undefined && plan.ahead.exit.segmentId !== plan.vehicle.segmentId;

function mustWait(plan: Plan, other: Plan): boolean {
  const { vehicle, ahead } = plan;
  if (!ahead || ahead.distM < LINE_M) return false;
  const from = other.vehicle;
  const sameRoad = from.segmentId === vehicle.segmentId;
  if (other.behindId === ahead.junctionId) {
    // Leaving on our side of the junction in the other lane, or ahead of us on our exit.
    if (sameRoad && from.dir === -vehicle.dir) return false;
    if (pathTo(plan, from.segmentId, from.distM, from.dir) === null) return true;
  }
  if (other.ahead?.junctionId !== ahead.junctionId) return false;
  if (sameRoad && from.dir === vehicle.dir) return false;
  const nearer =
    other.ahead.distM < ahead.distM || (other.ahead.distM === ahead.distM && from.id < vehicle.id);
  if (!turns(plan)) return turns(other) && other.ahead.distM < LINE_M;
  return !turns(other) || nearer;
}

function speedLimit(plan: Plan, plans: readonly Plan[], context: TrafficContext): number {
  const { vehicle, profile, ahead } = plan;
  const { points } = segmentOf(context.network, vehicle.segmentId);
  let limit = profile.cruiseMps;
  for (const lookM of BEND_LOOK_M) {
    const bend = routeFrameAt(points, vehicle.distM + vehicle.dir * lookM, BEND_WINDOW_M);
    const curvature = Math.abs(bend.curvaturePerM);
    if (curvature === 0) continue;
    const bendMps = Math.max(BEND_MIN_MPS, Math.sqrt(BEND_ACCEL_MPS2 / curvature));
    limit = Math.min(limit, slowingTo(bendMps, lookM));
  }
  if (ahead?.exit && Math.abs(ahead.exit.headingDeltaRad) > TURN_MIN_RAD) {
    limit = Math.min(limit, slowingTo(TURN_MPS, ahead.distM));
  }
  for (const hold of context.holds) {
    const gapM = pathTo(plan, hold.segmentId, hold.distM);
    if (gapM !== null) {
      limit = Math.min(limit, safeSpeed(gapM - profile.halfLengthM - HOLD_GAP_M, 0));
    }
  }
  if (context.riderLateralM !== undefined) {
    const { rider, riderLateralM } = context;
    for (const dir of [1, -1] as const) {
      const lateralM = riderLateralM * rider.dir * dir;
      // It waits only for a rider whom moving over does not help.
      const asideM = dir === rider.dir ? 0 : moveOverM(profile, lateralM);
      const besideM = lateralM - profile.laneOffsetM - asideM;
      if (Math.abs(besideM) >= profile.halfWidthM + RIDER_BODY_RADIUS_M) continue;
      const gapM = pathTo(plan, rider.segmentId, rider.distM, dir);
      if (gapM === null) continue;
      const roomM = gapM - profile.halfLengthM - RIDER_HALF_LENGTH_M - STANDING_GAP_M;
      limit = Math.min(limit, safeSpeed(roomM, 0));
    }
  }
  for (const other of plans) {
    if (other === plan) continue;
    const { segmentId, distM, dir, speedMps } = other.vehicle;
    const gapM = pathTo(plan, segmentId, distM, dir);
    if (gapM !== null) {
      const roomM = gapM - profile.halfLengthM - other.profile.halfLengthM - STANDING_GAP_M;
      limit = Math.min(limit, safeSpeed(roomM, speedMps));
    }
    if (ahead && mustWait(plan, other)) {
      limit = Math.min(limit, safeSpeed(ahead.distM - LINE_M - profile.halfLengthM, 0));
    }
  }
  return limit;
}

function drive(
  vehicles: readonly Vehicle[],
  context: TrafficContext,
  profiles: ReadonlyMap<VehicleKind, VehicleProfile>,
  dtS: number,
): { vehicle: Vehicle; ended: boolean }[] {
  const plans = vehicles.map((vehicle) => {
    const profile = profiles.get(vehicle.kind);
    if (!profile) throw new RangeError(`Missing vehicle profile: ${vehicle.kind}`);
    return planOf(context.network, vehicle, profile);
  });
  // Everyone decides from the same instant, so the order of the list cannot matter.
  return plans.map((plan) => {
    const { vehicle } = plan;
    const limit = speedLimit(plan, plans, context);
    const speedMps = Math.min(
      vehicle.speedMps + ACCEL_MPS2 * dtS,
      Math.max(limit, vehicle.speedMps - HARD_BRAKE_MPS2 * dtS),
    );
    const { pos, blocked } = advance(context.network, vehicle, speedMps * dtS);
    return {
      vehicle: { ...vehicle, ...pos, speedMps: blocked ? 0 : speedMps },
      ended: blocked,
    };
  });
}

/** A bend is blind when the road strays far from the straight line of sight. */
function hiddenByBend(network: RoadNetwork, vehicle: Vehicle, rider: NetPos): boolean {
  if (vehicle.segmentId !== rider.segmentId || vehicle.dir === rider.dir) return false;
  const gapM = (rider.distM - vehicle.distM) * vehicle.dir;
  if (gapM <= 0 || gapM > FLASH_M) return false;
  const { points } = segmentOf(network, rider.segmentId);
  const a = sampleRouteAt(points, vehicle.distM);
  const b = sampleRouteAt(points, rider.distM);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const sightM = Math.hypot(dx, dy);
  if (sightM === 0) return false;
  return [0.25, 0.5, 0.75].some((share) => {
    const p = sampleRouteAt(points, vehicle.distM + vehicle.dir * share * gapM);
    return Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / sightM > BLIND_OFFSET_M;
  });
}

/** The vehicle that hit somebody stands still at once; it drives on when its way is free. */
export function haltVehicle(state: TrafficState, id: number): TrafficState {
  if (!state.vehicles.some((vehicle) => vehicle.id === id)) return state;
  return {
    ...state,
    vehicles: state.vehicles.map((vehicle) =>
      vehicle.id === id ? { ...vehicle, speedMps: 0 } : vehicle,
    ),
  };
}

export function stepTraffic(state: TrafficState, context: TrafficContext): TrafficState {
  const { network, rider, density } = context;
  requireRange('dtS', context.dtS);
  requireRange('density', density, 0, 1);
  if (context.riderLateralM !== undefined)
    requireRange('riderLateralM', context.riderLateralM, -Infinity);
  const dtS = Math.min(context.dtS, MAX_DT_S);
  const profiles = new Map(context.vehicles.map((profile) => [profile.kind, profile]));
  const here = sampleRouteAt(segmentOf(network, rider.segmentId).points, rider.distM);
  const crowM = (pos: NetPos): number => {
    const at = sampleRouteAt(segmentOf(network, pos.segmentId).points, pos.distM);
    return Math.hypot(at.x - here.x, at.y - here.y);
  };

  let moved = state.vehicles.map((vehicle) => ({ vehicle, ended: false }));
  // Short substeps keep following distances safe when a slow device renders few frames.
  const substeps = Math.max(1, Math.ceil(dtS / STEP_S - 1e-9));
  for (let i = 0; i < substeps && moved.length > 0; i++) {
    moved = drive(
      moved.map((entry) => entry.vehicle),
      context,
      profiles,
      dtS / substeps,
    );
  }

  const vehicles: Vehicle[] = [];
  for (const { vehicle, ended } of moved) {
    const awayM = crowM(vehicle);
    const passed =
      vehicle.segmentId === rider.segmentId && (vehicle.distM - rider.distM) * rider.dir < 0;
    if (awayM > TRAFFIC_DESPAWN_M || (passed && awayM > PASSED_M)) continue;
    // At a dead end it parks until the rider is too far away to see it vanish.
    if (ended && awayM > END_OF_ROAD_CROW_M) continue;
    vehicles.push({ ...vehicle, flashing: hiddenByBend(network, vehicle, rider) });
  }

  const untilSpawnS = Math.max(0, state.untilSpawnS - dtS * density);
  const waiting = { vehicles, nextId: state.nextId, rngSeed: state.rngSeed, untilSpawnS };
  if (untilSpawnS > 0 || density === 0 || vehicles.length >= TRAFFIC_MAX_VEHICLES) return waiting;
  const { pos, blocked } = advance(network, rider, TRAFFIC_SPAWN_AHEAD_M);
  if (blocked || crowM(pos) < SPAWN_MIN_CROW_M) return waiting;
  const spot = sampleRouteAt(segmentOf(network, pos.segmentId).points, pos.distM);
  const crowded = vehicles.some((vehicle) => {
    const at = sampleRouteAt(segmentOf(network, vehicle.segmentId).points, vehicle.distM);
    return Math.hypot(at.x - spot.x, at.y - spot.y) < SPAWN_ROOM_M;
  });
  if (crowded) return waiting;
  const random = placeRandom(state.rngSeed, 'spawn');
  const weights = context.vehicles.map((profile) => profile.weight);
  const profile = context.vehicles[pickWeighted(weights, random())];
  if (!profile) return waiting;
  vehicles.push({
    ...uTurn(pos),
    id: state.nextId,
    kind: profile.kind,
    speedMps: profile.cruiseMps,
    flashing: false,
  });
  return {
    vehicles,
    nextId: state.nextId + 1,
    untilSpawnS: between(SPAWN_GAP_S, random()),
    rngSeed: Math.floor(random() * 0x100000000),
  };
}
