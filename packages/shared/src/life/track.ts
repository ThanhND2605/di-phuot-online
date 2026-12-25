import { junctionAhead, uTurn } from '../network/position.ts';
import type { NetPos } from '../network/position.ts';
import type { RoadNetwork } from '../network/schema.ts';
import { sampleRouteAt } from '../world/route-sampling.ts';
import type { VehicleProfile } from './schema.ts';
import { vehiclePose } from './traffic.ts';
import type { Vehicle, VehiclePose } from './traffic.ts';

const TURN_REACH_M = 12;
/** Pitch follows the road exactly up to this grade and flattens out towards the second one. */
const TRUE_GRADE = 0.25;
const MAX_GRADE = 0.5;
/** How far back a vehicle may have been in the previous frame when it changed road. */
const CHANGE_LOOK_M = 40;

/** One curve through a junction, between the plain poses where it starts and ends. */
interface Turn {
  readonly from: VehiclePose;
  readonly to: VehiclePose;
  readonly inM: number;
  readonly outM: number;
  /** End of the old road and start of the new one, both at the junction. */
  readonly mouth: NetPos;
  readonly exit: NetPos;
}
export interface VehicleTrack {
  readonly pose: VehiclePose;
  readonly id: number;
  readonly at: NetPos;
  readonly turn: Turn | null;
}

/** Curves of neighbouring junctions share the road between them. */
function reachM(network: RoadNetwork, from: NetPos): number {
  const next = junctionAhead(network, from, 2 * TURN_REACH_M);
  return next && next.distanceM > 0 ? next.distanceM / 2 : TURN_REACH_M;
}

/** The curve over the junction ahead, or null when the vehicle stays on its road. */
function turnAhead(
  network: RoadNetwork,
  pos: NetPos,
  profile: Pick<VehicleProfile, 'laneOffsetM'>,
  withinM: number,
): Turn | null {
  const ahead = junctionAhead(network, pos, withinM);
  // The straightest exit, which is the one stepTraffic takes.
  const exit = ahead?.exits[0];
  if (!ahead || !exit || exit.segmentId === pos.segmentId) return null;
  const mouth: NetPos = { ...pos, distM: pos.distM + pos.dir * ahead.distanceM };
  const lengthOf = (id: string): number =>
    network.segments.find((segment) => segment.id === id)?.lengthM ?? 0;
  // A road may end closer to the junction than the curve would like to start.
  const inM = Math.min(
    reachM(network, uTurn(mouth)),
    pos.dir === 1 ? mouth.distM : lengthOf(pos.segmentId) - mouth.distM,
  );
  const outM = Math.min(
    reachM(network, exit),
    exit.dir === 1 ? lengthOf(exit.segmentId) - exit.distM : exit.distM,
  );
  if (inM <= 0 || outM <= 0) return null;
  const { segmentId, distM, dir } = exit;
  return {
    from: vehiclePose(network, { ...mouth, distM: mouth.distM - mouth.dir * inM }, profile),
    to: vehiclePose(network, { segmentId, distM: distM + dir * outM, dir }, profile),
    inM,
    outM,
    mouth,
    exit: { segmentId, distM, dir },
  };
}

/** Cubic Hermite between the two poses; the heading is the direction of its derivative. */
function onCurve({ from, to, inM, outM }: Turn, travelledM: number, plain: VehiclePose) {
  const lengthM = inM + outM;
  const t = travelledM / lengthM;
  const ax = Math.sin(from.headingRad) * lengthM;
  const ay = Math.cos(from.headingRad) * lengthM;
  const bx = Math.sin(to.headingRad) * lengthM;
  const by = Math.cos(to.headingRad) * lengthM;
  const h01 = t * t * (3 - 2 * t);
  const h10 = t * (1 - t) * (1 - t);
  const h11 = t * t * (t - 1);
  const d01 = 6 * t * (1 - t);
  const d10 = (1 - t) * (1 - 3 * t);
  const d11 = t * (3 * t - 2);
  const spanX = to.x - from.x;
  const spanY = to.y - from.y;
  return {
    x: from.x + spanX * h01 + ax * h10 + bx * h11,
    y: from.y + spanY * h01 + ay * h10 + by * h11,
    elevM: plain.elevM,
    headingRad: Math.atan2(spanX * d01 + ax * d10 + bx * d11, spanY * d01 + ay * d10 + by * d11),
    lateralM: plain.lateralM,
  };
}

const sameLane = (a: NetPos, b: NetPos): boolean => a.segmentId === b.segmentId && a.dir === b.dir;

/** Metres driven along the curve, or null when the position is not on it. */
function alongTurnM({ mouth, exit, inM, outM }: Turn, at: NetPos): number | null {
  const beforeM = (mouth.distM - at.distM) * mouth.dir;
  if (sameLane(at, mouth) && beforeM >= 0 && beforeM <= inM) return inM - beforeM;
  const pastM = (at.distM - exit.distM) * exit.dir;
  if (sameLane(at, exit) && pastM >= 0 && pastM <= outM) return inM + pastM;
  return null;
}

/**
 * Where to draw a vehicle: its lane, except that it steers through a junction where it changes
 * road instead of jumping from one lane to the other. A pure function of the position and of
 * the road the vehicle came from, so the path does not depend on the frame rate.
 */
export function followVehicle(
  network: RoadNetwork,
  track: VehicleTrack | undefined,
  vehicle: Vehicle,
  profile: Pick<VehicleProfile, 'laneOffsetM'>,
): VehicleTrack {
  const plain = vehiclePose(network, vehicle, profile);
  const at: NetPos = { segmentId: vehicle.segmentId, distM: vehicle.distM, dir: vehicle.dir };
  const steer = (turn: Turn | null): VehicleTrack | null => {
    const alongM = turn && alongTurnM(turn, at);
    if (!turn || alongM === null) return null;
    return { pose: onCurve(turn, alongM, plain), id: vehicle.id, at, turn };
  };
  const before = track?.id === vehicle.id ? track : undefined;
  return (
    steer(before?.turn ?? null) ??
    // A long frame can jump from before the curve straight onto its far half.
    (before && !sameLane(before.at, at)
      ? steer(turnAhead(network, before.at, profile, CHANGE_LOOK_M))
      : null) ??
    steer(turnAhead(network, at, profile, TURN_REACH_M)) ?? {
      pose: plain,
      id: vehicle.id,
      at,
      turn: null,
    }
  );
}

/**
 * Surveyed height aheadM further along the vehicle's path (behind it when negative). While it
 * turns, one axle may still stand on the old road and the other on the new one.
 */
export function roadAheadM(network: RoadNetwork, track: VehicleTrack, aheadM: number): number {
  const { at, turn } = track;
  let { segmentId, distM } = at;
  distM += at.dir * aheadM;
  if (turn) {
    const { mouth, exit } = turn;
    const beyondM = sameLane(at, mouth)
      ? (distM - mouth.distM) * mouth.dir
      : (distM - exit.distM) * exit.dir;
    const road = beyondM >= 0 ? exit : mouth;
    segmentId = road.segmentId;
    distM = road.distM + road.dir * beyondM;
  }
  const segment = network.segments.find(({ id }) => id === segmentId);
  if (!segment) throw new RangeError(`Unknown segment: ${segmentId}`);
  return sampleRouteAt(segment.points, Math.max(0, Math.min(segment.lengthM, distM))).elevM;
}

export interface VehicleStance {
  /** Height of the ground under the vehicle's origin. */
  elevM: number;
  /** Nose up is positive. */
  pitchRad: number;
}

/**
 * Stands a vehicle on the ground heights under its two axles. Survey artefacts reach grades over
 * 90 %, where a lorry would stand on its nose: there the pitch stops short and both axles share
 * the error.
 */
export function vehicleStance(
  frontM: number,
  rearM: number,
  axles: { frontAxleM: number; rearAxleM: number },
): VehicleStance {
  const { frontAxleM, rearAxleM } = axles;
  const road = (frontM - rearM) / (frontAxleM - rearAxleM);
  const spare = MAX_GRADE - TRUE_GRADE;
  const steep = Math.max(0, Math.abs(road) - TRUE_GRADE);
  const grade =
    Math.sign(road) * (Math.min(Math.abs(road), TRUE_GRADE) + spare * Math.tanh(steep / spare));
  return {
    elevM: (frontM + rearM) / 2 - (grade * (frontAxleM + rearAxleM)) / 2,
    pitchRad: Math.atan(grade),
  };
}
