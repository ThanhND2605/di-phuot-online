import {
  CRASH_MIN_SPEED_MPS,
  RIDER_BODY_RADIUS_M,
  SPEED_SCALE,
  obstacleDistanceM,
  routeHeadingAt,
  sampleRouteAt,
  vehicleContact,
} from '@phuot/shared';
import type { RoadNetwork, SteerRideState, VehicleContact, VehiclePose } from '@phuot/shared';
import type { SimSession } from '../ride/sim-session';
import type { ActiveVehicle } from './TrafficLayer';

/** Above this share of the speed goes into the vehicle: a stop rather than a slide along it. */
const HEAD_ON = 0.7;
/** A vehicle that rolls into somebody faster than this stops as well. */
const ROLLING_MPS = 0.3;

type Spot = Pick<VehiclePose, 'x' | 'y' | 'headingRad'>;
export interface VehicleHit extends VehicleContact {
  vehicle: ActiveVehicle;
  /** The bike step in which they touched. */
  from: SteerRideState;
  to: SteerRideState;
}

const wrap = (rad: number): number => Math.atan2(Math.sin(rad), Math.cos(rad));
const between = (a: Spot, b: Spot, share: number): Spot => ({
  x: a.x + (b.x - a.x) * share,
  y: a.y + (b.y - a.y) * share,
  headingRad: a.headingRad + wrap(b.headingRad - a.headingRad) * share,
});

/**
 * Compares what the bike rode this frame with what every vehicle drove. Only steps really ridden
 * are recorded, so fast travel, a rescue or a loaded trip never sweeps across the road.
 */
export class ContactWatch {
  private readonly path: { from: SteerRideState; to: SteerRideState }[] = [];
  /** Vehicles the rider was put on top of; they count again once the two are apart. */
  private readonly overlapping = new Set<number>();
  private jumped = true;

  record(from: SteerRideState, to: SteerRideState) {
    this.path.push({ from, to });
  }

  /** The bike was put somewhere else. */
  jump() {
    this.path.length = 0;
    this.jumped = true;
  }

  check(vehicles: readonly ActiveVehicle[]): VehicleHit | null {
    const { path, overlapping } = this;
    const [first] = path;
    if (!first) return null;
    if (this.jumped) {
      this.jumped = false;
      overlapping.clear();
      for (const vehicle of vehicles)
        if (reachM(vehicle, vehicle.before, first.from) <= RIDER_BODY_RADIUS_M)
          overlapping.add(vehicle.id);
    }
    let hit: VehicleHit | null = null;
    for (const [i, { from, to }] of path.entries()) {
      for (const vehicle of vehicles) {
        if (overlapping.has(vehicle.id)) continue;
        hit = touch(vehicle, from, to, i / path.length, (i + 1) / path.length);
        if (hit) break;
      }
      if (hit) break;
    }
    const last = path.at(-1);
    if (last && overlapping.size > 0)
      for (const id of overlapping) {
        const vehicle = vehicles.find((entry) => entry.id === id);
        if (!vehicle || reachM(vehicle, vehicle.pose, last.to) > RIDER_BODY_RADIUS_M)
          overlapping.delete(id);
      }
    path.length = 0;
    return hit;
  }
}

function reachM({ profile }: ActiveVehicle, { x, y, headingRad }: Spot, at: SteerRideState) {
  const { halfWidthM, halfLengthM } = profile;
  const box = { shape: 'box', kind: 'rock', x, y, headingRad, halfWidthM, halfLengthM } as const;
  return obstacleDistanceM(box, at.x, at.y);
}

function touch(
  vehicle: ActiveVehicle,
  from: SteerRideState,
  to: SteerRideState,
  fromShare: number,
  toShare: number,
): VehicleHit | null {
  const { pose, before, profile, speedMps } = vehicle;
  const { halfWidthM, halfLengthM } = profile;
  const near =
    Math.hypot(to.x - from.x, to.y - from.y) +
    Math.hypot(pose.x - before.x, pose.y - before.y) +
    halfLengthM +
    2;
  if (Math.hypot(pose.x - to.x, pose.y - to.y) > near) return null;
  const end = between(before, pose, toShare);
  const contact = vehicleContact({
    rider: { from, to, headingRad: to.headingRad, speedMps: to.speedMps },
    vehicle: { from: between(before, pose, fromShare), to: end, speedMps, halfWidthM, halfLengthM },
  });
  if (!contact) return null;
  // The vehicle is drawn at the end of the frame, so the rider has to end up beside it there.
  const turn = pose.headingRad - end.headingRad;
  const sin = Math.sin(turn);
  const cos = Math.cos(turn);
  const dx = contact.x - end.x;
  const dy = contact.y - end.y;
  return {
    ...contact,
    x: pose.x + dx * cos + dy * sin,
    y: pose.y + dy * cos - dx * sin,
    normalX: contact.normalX * cos + contact.normalY * sin,
    normalY: contact.normalY * cos - contact.normalX * sin,
    vehicle,
    from,
    to,
  };
}

/** Puts the bike down beside the vehicle; its speed and heading are up to the caller. */
function putBeside(state: SteerRideState, network: RoadNetwork, hit: VehicleHit) {
  const awayM = ({ x, y }: SteerRideState) => Math.hypot(x - hit.x, y - hit.y);
  // The step may have crossed a junction: measure along the road on which they touched.
  const base = awayM(hit.from) < awayM(hit.to) ? hit.from : hit.to;
  const { segmentId, dir } = base;
  const road = network.segments.find((segment) => segment.id === segmentId);
  if (!road) throw new Error(`Unknown segment: ${segmentId}`);
  const heading = routeHeadingAt(road.points, base.distM);
  const alongM = (hit.x - base.x) * Math.sin(heading) + (hit.y - base.y) * Math.cos(heading);
  const distM = Math.max(0, Math.min(road.lengthM, base.distM + alongM));
  const at = sampleRouteAt(road.points, distM);
  const across = routeHeadingAt(road.points, distM);
  const lateralM = dir * ((hit.x - at.x) * Math.cos(across) - (hit.y - at.y) * Math.sin(across));
  const { x, y } = hit;
  Object.assign(state, { segmentId, dir, distM, lateralM, holdLateralM: lateralM, x, y });
}

/**
 * What a touch does to the ride: a fall when they met hard enough, else the bike only stops or
 * slides along. Nobody falls who walks, pushes an empty bike or sits on the taxi.
 */
export function resolveHit(
  sim: Pick<SimSession, 'crash' | 'paused' | 'tandemRole' | 'state'>,
  state: SteerRideState,
  network: RoadNetwork,
  hit: VehicleHit,
): { crashed: boolean; halts: boolean } {
  // On the pillion the driver's own game decides what the bike runs into.
  if (sim.paused || sim.tandemRole === 'passenger') return { crashed: false, halts: false };
  putBeside(state, network, hit);
  const { vehicle, normalX, normalY, impactMps } = hit;
  const { headingRad } = vehicle.pose;
  const outMps =
    vehicle.speedMps * (Math.sin(headingRad) * normalX + Math.cos(headingRad) * normalY);
  const onFoot = sim.tandemRole === 'walker' || sim.state.fuelL <= 0;
  if (!onFoot && impactMps >= CRASH_MIN_SPEED_MPS) {
    state.speedMps = 0;
    if (sim.crash(impactMps * 3.6, 'vehicle')) return { crashed: true, halts: true };
  }
  const share = -(Math.sin(state.headingRad) * normalX + Math.cos(state.headingRad) * normalY);
  if (share > 0) {
    // Behind a vehicle that drives away the bike keeps rolling at its pace.
    const followMps = Math.max(0, -outMps) / SPEED_SCALE;
    if (share > HEAD_ON) state.speedMps = Math.min(state.speedMps, followMps);
    else {
      state.speedMps *= 1 - share * share;
      const along = Math.atan2(normalY, -normalX);
      const back = Math.cos(along - state.headingRad) < 0 ? Math.PI : 0;
      state.headingRad = wrap(along + back);
    }
  }
  return { crashed: false, halts: outMps > ROLLING_MPS };
}
