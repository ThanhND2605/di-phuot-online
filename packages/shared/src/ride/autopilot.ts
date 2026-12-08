import { clamp } from '../math/clamp.ts';
import { advance, junctionAhead, type NetPos } from '../network/position.ts';
import { directedSampleAt } from '../world/route-frame.ts';
import { SPEED_SCALE } from './motorbike.ts';
import { preferSameSegment } from './network-ride.ts';
import { minTurnRadiusM } from './steer-ride.ts';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import type { MotorbikeParams, RideInput } from './motorbike.ts';
import type { SteerRideState } from './steer-ride.ts';

export const AUTOPILOT_CRUISE_MPS = 45 / 3.6;
export const AUTOPILOT_LOOKAHEAD_M = 200;
export const AUTOPILOT_SAMPLE_M = 5;
export const AUTOPILOT_DECEL_MPS2 = 2.5;
export const AUTOPILOT_TURN_MARGIN = 0.7;
export const AUTOPILOT_DOWNHILL_GAIN = 3;
export const AUTOPILOT_DOWNHILL_MIN = 0.6;
export const AUTOPILOT_STOP_WINDOW_M = 40;
export const AUTOPILOT_ARRIVE_SPEED_MPS = 0.5;

export interface AutopilotStop {
  id: string;
  distM: number;
}

export interface AutopilotContext {
  network: RoadNetwork;
  params: MotorbikeParams;
  roadHalfWidthM: number;
  gradeAt(segment: NetworkSegment, distM: number): number;
  curvatureAt(segment: NetworkSegment, distM: number): number;
  stops: readonly AutopilotStop[];
  skipStopIds: ReadonlySet<string>;
  laneOffsetM: number;
}

export interface AutopilotCommand {
  input: RideInput;
  targetSpeedMps: number;
  arrived: { kind: 'stop'; stopId: string } | { kind: 'deadEnd' } | null;
}

function roadFor(ctx: AutopilotContext, segmentId: string): NetworkSegment {
  const road = ctx.network.segments.find((segment) => segment.id === segmentId);
  if (road === undefined) throw new RangeError(`Unknown segment: ${segmentId}`);
  return road;
}

// advance reports blocked only after attempting to go beyond the endpoint.
// Detect equality too, so an endpoint on the sample grid still has a zero limit.
function atDeadEnd(pos: NetPos, ctx: AutopilotContext): boolean {
  const road = roadFor(ctx, pos.segmentId);
  return (
    pos.distM === (pos.dir === 1 ? road.lengthM : 0) && junctionAhead(ctx.network, pos, 0) === null
  );
}

function validate(state: SteerRideState, ctx: AutopilotContext): void {
  if (
    ![state.speedMps, state.distM, state.lateralM, state.headingRad, ctx.laneOffsetM].every(
      Number.isFinite,
    ) ||
    Math.abs(ctx.laneOffsetM) > ctx.roadHalfWidthM
  ) {
    throw new RangeError('Invalid autopilot pose or lane offset');
  }
  roadFor(ctx, state.segmentId);
}

function nearestStop(state: SteerRideState, ctx: AutopilotContext) {
  let nearest: { stop: AutopilotStop; distanceM: number } | undefined;
  for (const stop of ctx.stops) {
    const distanceM = (stop.distM - state.distM) * state.dir;
    if (ctx.skipStopIds.has(stop.id) || distanceM < -AUTOPILOT_STOP_WINDOW_M) continue;
    if (nearest === undefined || Math.abs(distanceM) < Math.abs(nearest.distanceM)) {
      nearest = { stop, distanceM };
    }
  }
  return nearest;
}

/**
 * Back-propagate local speed limits with v² = u² + 2ad. Road metres are
 * accelerated by SPEED_SCALE, so braking distance must be converted too.
 * Include exact stop/endpoint positions: a five-metre grid alone can miss them.
 * Sampling uses advance and binary-search route callbacks, never a polyline scan.
 */
export function autopilotTargetSpeed(state: SteerRideState, ctx: AutopilotContext): number {
  validate(state, ctx);
  const cruise = Math.min(AUTOPILOT_CRUISE_MPS, ctx.params.maxSpeedMps);
  let targetSquared = cruise ** 2;
  const brakingBound = (limit: number, distanceM: number): void => {
    targetSquared = Math.min(
      targetSquared,
      limit ** 2 + (2 * AUTOPILOT_DECEL_MPS2 * Math.max(0, distanceM)) / SPEED_SCALE,
    );
  };
  // Invert the monotone radius law using its zero-speed and unit-speed values.
  // This keeps the planner tied to the bike's actual lean/radius budget.
  const baseRadius = minTurnRadiusM(0, ctx.params);
  const radiusPerSpeedSquared = minTurnRadiusM(1, ctx.params) - baseRadius;
  let pos = { segmentId: state.segmentId, distM: state.distM, dir: state.dir };
  for (let d = 0; d <= AUTOPILOT_LOOKAHEAD_M; d += AUTOPILOT_SAMPLE_M) {
    if (d > 0) {
      const movement = advance(
        ctx.network,
        pos,
        AUTOPILOT_SAMPLE_M,
        preferSameSegment(pos.segmentId),
      );
      pos = movement.pos;
      if (movement.blocked) {
        brakingBound(0, d - AUTOPILOT_SAMPLE_M + movement.travelledM);
        break;
      }
    }
    if (atDeadEnd(pos, ctx)) {
      brakingBound(0, d);
      break;
    }
    const road = roadFor(ctx, pos.segmentId);
    const curvature = Math.abs(ctx.curvatureAt(road, pos.distM));
    const curveSpeed =
      curvature === 0
        ? cruise
        : Math.sqrt(
            Math.max(0, (AUTOPILOT_TURN_MARGIN / curvature - baseRadius) / radiusPerSpeedSquared),
          );
    const gradeSpeed =
      cruise *
      clamp(
        1 + AUTOPILOT_DOWNHILL_GAIN * ctx.gradeAt(road, pos.distM) * pos.dir,
        AUTOPILOT_DOWNHILL_MIN,
        1,
      );
    brakingBound(Math.min(cruise, curveSpeed, gradeSpeed), d);
  }
  for (const stop of ctx.stops) {
    const distanceM = (stop.distM - state.distM) * state.dir;
    if (
      !ctx.skipStopIds.has(stop.id) &&
      distanceM >= -AUTOPILOT_STOP_WINDOW_M &&
      distanceM <= AUTOPILOT_LOOKAHEAD_M
    ) {
      brakingBound(0, distanceM);
    }
  }
  return Math.sqrt(targetSquared);
}

/**
 * Pure pursuit in the world frame; positive lateral and yaw are both right of
 * travel, including reverse chainage. Yaw is per metre, so steer needs no dt.
 * A proportional speed servo compensates drag/gravity before choosing exactly
 * one pedal. Arrival holds the brakes rather than creeping past the landmark.
 */
export function autopilotCommand(state: SteerRideState, ctx: AutopilotContext): AutopilotCommand {
  const targetSpeedMps = autopilotTargetSpeed(state, ctx);
  const stop = nearestStop(state, ctx);
  const ahead = advance(ctx.network, state, 15, preferSameSegment(state.segmentId));
  let arrived: AutopilotCommand['arrived'] = null;
  if (state.speedMps < AUTOPILOT_ARRIVE_SPEED_MPS) {
    if (stop !== undefined && Math.abs(stop.distanceM) <= AUTOPILOT_STOP_WINDOW_M) {
      arrived = { kind: 'stop', stopId: stop.stop.id };
    } else if (ahead.blocked || atDeadEnd(ahead.pos, ctx)) {
      arrived = { kind: 'deadEnd' };
    }
  }
  if (arrived !== null) {
    return { input: { throttle: 0, brake: 1, steer: 0 }, targetSpeedMps: 0, arrived };
  }
  const lookM = 4 + 0.5 * state.speedMps;
  const aim = advance(ctx.network, state, lookM, preferSameSegment(state.segmentId)).pos;
  const point = directedSampleAt(roadFor(ctx, aim.segmentId).points, aim.distM, aim.dir);
  const dx = point.x + ctx.laneOffsetM * Math.cos(point.headingRad) - state.x;
  const dy = point.y - ctx.laneOffsetM * Math.sin(point.headingRad) - state.y;
  const right = dx * Math.cos(state.headingRad) - dy * Math.sin(state.headingRad);
  const curvature = (2 * right) / Math.max(1, dx * dx + dy * dy);
  const steer = clamp(curvature * minTurnRadiusM(state.speedMps, ctx.params), -1, 1);
  const grade = ctx.gradeAt(roadFor(ctx, state.segmentId), state.distM) * state.dir;
  const gravity = (9.81 * grade) / Math.hypot(1, grade);
  const acceleration = 2 * (targetSpeedMps - state.speedMps);
  const effort = acceleration + ctx.params.dragDecelMps2 + gravity;
  const throttle = clamp(
    effort / (ctx.params.accelMps2 + Math.max(0, gravity) + ctx.params.dragDecelMps2),
    0,
    1,
  );
  const brake = throttle > 0 ? 0 : clamp(-effort / ctx.params.brakeDecelMps2, 0, 1);
  return { input: { throttle, brake, steer }, targetSpeedMps, arrived };
}
