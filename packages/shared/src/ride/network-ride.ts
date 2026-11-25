import { advance, junctionAhead, type ChooseExit, type NetPos } from '../network/position.ts';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import { stepRide, type MotorbikeParams, type RideInput, type RideState } from './motorbike.ts';

export const UTURN_MAX_SPEED_MPS = 1.5;

export interface NetRideState extends RideState, NetPos {
  odometerM: number;
}

export interface NetRideContext {
  dtS: number;
  network: RoadNetwork;
  roadHalfWidthM: number;
  params: MotorbikeParams;
  gradeAt: (segment: NetworkSegment, distM: number) => number;
  curvatureAt: (segment: NetworkSegment, distM: number) => number;
  choose?: ChooseExit;
}

export function preferSameSegment(segmentId: string): ChooseExit {
  // Exits already exclude reversing, so matching the segment preserves the incoming direction.
  return (exits) => exits.find((exit) => exit.segmentId === segmentId) ?? exits[0];
}

export function stepNetworkRide(state: NetRideState, input: RideInput, ctx: NetRideContext) {
  const segment = ctx.network.segments.find((entry) => entry.id === state.segmentId);
  if (!segment) throw new Error(`Unknown segment: ${state.segmentId}`);

  const ride = stepRide({ ...state, distM: 0 }, input, {
    dtS: ctx.dtS,
    grade: ctx.gradeAt(segment, state.distM) * state.dir,
    curvaturePerM: ctx.curvatureAt(segment, state.distM) * state.dir,
    // Measure this step independently so segment endpoints cannot truncate the physics distance.
    routeLengthM: Number.MAX_SAFE_INTEGER,
    roadHalfWidthM: ctx.roadHalfWidthM,
    params: ctx.params,
  });
  let currentSegmentId = state.segmentId;
  const defaultChoose: ChooseExit = (exits) => {
    const chosen = preferSameSegment(currentSegmentId)(exits);
    if (chosen) currentSegmentId = chosen.segmentId;
    return chosen;
  };
  const movement = advance(
    ctx.network,
    { segmentId: state.segmentId, distM: state.distM, dir: state.dir },
    ride.distM,
    ctx.choose ?? defaultChoose,
  );
  const endSegment = ctx.network.segments.find((entry) => entry.id === movement.pos.segmentId)!;
  const atEndpoint =
    (movement.pos.dir === 1 && movement.pos.distM === endSegment.lengthM) ||
    (movement.pos.dir === -1 && movement.pos.distM === 0);
  const blocked =
    movement.blocked || (atEndpoint && junctionAhead(ctx.network, movement.pos, 0) === null);
  return {
    state: {
      ...ride,
      ...movement.pos,
      // A dead end can consume only part of the distance requested by the physics step.
      odometerM: state.odometerM + movement.travelledM,
      speedMps: blocked ? 0 : ride.speedMps,
    },
    blocked,
    crossedJunctionIds: movement.crossedJunctionIds,
  };
}

export function uTurnRide(state: NetRideState): NetRideState {
  if (state.speedMps > UTURN_MAX_SPEED_MPS) return state;
  return {
    ...state,
    dir: state.dir === 1 ? -1 : 1,
    // Lateral offset is relative to travel direction; negation keeps the bike on the same spot.
    lateralM: -state.lateralM,
    speedMps: 0,
    leanRad: 0,
  };
}
