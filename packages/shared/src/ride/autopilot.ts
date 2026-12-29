import { clamp } from '../math/clamp.ts';
import {
  advance,
  junctionAhead,
  type ChooseExit,
  type Dir,
  type NetPos,
} from '../network/position.ts';
import { directedSampleAt, routeFrameAt } from '../world/route-frame.ts';
import { SPEED_SCALE } from './motorbike.ts';
import { preferSameSegment } from './network-ride.ts';
import { minTurnRadiusM } from './steer-ride.ts';
import { requireRange } from '../sim/validate.ts';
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

/** Lane for meeting others: near the edge, because long vehicles swing out in bends. */
export const AUTOPILOT_KEEP_RIGHT_M = 2.1;

const ONCOMING_NEAR_M = 120;
/** Bends are cut at touring speed; slower, the bike stays in its half while others pass. */
const MEETING_TURN_MARGIN = 0.35;
const MEETING_MIN_MPS = 2.5;
/**
 * The ride smooths the road over thirty metres, which hides how sharp a hairpin really is.
 * Its true shape decides the speed, down to a walking pace the bike can always turn at.
 */
const BEND_WINDOW_M = 10;
const BEND_MIN_MPS = 1.6;
/** A tighter bend than this has no room for a bike on the inside, so it is ridden from outside. */
const BEND_ROOM_M = 6;
/** Swings out only as far as it must while somebody comes the other way. */
const MEETING_BEND_ROOM_M = 4;
const EDGE_SPARE_M = 0.6;
/** Moves over this long before such a bend. */
const BEND_NOTICE_M = 8;
/** Part of the brakes the planner counts on, and the least it works with. */
export const BRAKE_SHARE = 0.75;
const BRAKE_MIN_MPS2 = 0.4;
/** Aims this far short of a line, which leaves room for the lag of the brakes. */
const HOLD_SPARE_M = 1;
/** A line this far behind has been crossed for good. */
const HOLD_PAST_M = 8;
const HOLD_REGAIN_PER_S = 0.5;
/** Held below this speed the rider is waiting rather than riding. */
const WAITING_MPS = 4;
const DEAD_END_M = 15;

/** A line nobody may cross for now. */
export interface AutopilotHold {
  segmentId: string;
  distM: number;
  /** How fast the line itself moves away, in real road metres per second. */
  speedMps: number;
  cause?: 'herd' | 'vehicle';
  /** It stands at the end of the road and will never clear. */
  parked?: boolean;
}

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
  holds?: readonly AutopilotHold[];
  /** Road metres to the nearest oncoming vehicle. */
  oncomingM?: number;
  /** Way through junctions when looking for holds; by default the road goes on. */
  chooseExit?: ChooseExit;
}

export interface AutopilotCommand {
  input: RideInput;
  targetSpeedMps: number;
  arrived: { kind: 'stop'; stopId: string } | { kind: 'deadEnd' } | null;
  /** What the rider is waiting for right now. */
  waitingFor: AutopilotHold | null;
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
  if (ctx.oncomingM !== undefined) requireRange('oncomingM', ctx.oncomingM);
  for (const hold of ctx.holds ?? []) {
    requireRange('hold.distM', hold.distM, -Infinity);
    requireRange('hold.speedMps', hold.speedMps);
  }
}

export interface PathPoint {
  /** Metres to ride; negative once passed. */
  distanceM: number;
  /** Direction of travel there. */
  dir: Dir;
  /** Metres since the last junction, or Infinity on the road the rider is on. */
  onRoadM: number;
}

/** Follows the road ahead, through junctions, to a place on it; null when it is not on the way. */
export function pathAhead(
  network: RoadNetwork,
  from: NetPos,
  to: { segmentId: string; distM: number },
  { reachM, pastM, choose }: { reachM: number; pastM: number; choose?: ChooseExit | undefined },
): PathPoint | null {
  let pos: NetPos = { segmentId: from.segmentId, distM: from.distM, dir: from.dir };
  let riddenM = 0;
  for (let first = true; ; first = false) {
    const junction = junctionAhead(network, pos, reachM - riddenM);
    if (pos.segmentId === to.segmentId) {
      const alongM = (to.distM - pos.distM) * pos.dir;
      const lastM = junction?.distanceM ?? reachM - riddenM;
      if (alongM >= (first ? -pastM : 0) && alongM <= lastM)
        return {
          distanceM: riddenM + alongM,
          dir: pos.dir,
          onRoadM: first ? Infinity : alongM,
        };
    }
    if (!junction) return null;
    const exit = (choose ?? preferSameSegment(pos.segmentId))(junction.exits);
    if (!exit) return null;
    riddenM += junction.distanceM;
    pos = { segmentId: exit.segmentId, distM: exit.distM, dir: exit.dir };
  }
}

interface Held {
  hold: AutopilotHold;
  distanceM: number;
  limitMps: number;
}

function heldBy(state: SteerRideState, ctx: AutopilotContext): Held | null {
  let held: Held | null = null;
  for (const hold of ctx.holds ?? []) {
    const path = pathAhead(ctx.network, state, hold, {
      reachM: AUTOPILOT_LOOKAHEAD_M,
      pastM: HOLD_PAST_M,
      choose: ctx.chooseExit,
    });
    if (!path) continue;
    const roomM = path.distanceM - HOLD_SPARE_M;
    const lineMps = hold.speedMps / SPEED_SCALE;
    const limitMps =
      roomM >= 0
        ? Math.sqrt(lineMps ** 2 + (2 * AUTOPILOT_DECEL_MPS2 * roomM) / SPEED_SCALE)
        : Math.max(0, lineMps + HOLD_REGAIN_PER_S * roomM);
    if (!held || limitMps < held.limitMps)
      held = {
        hold,
        distanceM: path.distanceM,
        limitMps: hold.speedMps === 0 && roomM < 0 ? 0 : limitMps,
      };
  }
  return held;
}

const isMeeting = ({ oncomingM }: Pick<AutopilotContext, 'oncomingM'>): boolean =>
  oncomingM !== undefined && oncomingM <= ONCOMING_NEAR_M;

/** Lane to steer for: the chosen one, or the right half while somebody comes the other way. */
export function autopilotLaneM(
  ctx: Pick<AutopilotContext, 'laneOffsetM' | 'roadHalfWidthM' | 'oncomingM'>,
): number {
  if (!isMeeting(ctx)) return ctx.laneOffsetM;
  return Math.max(
    ctx.laneOffsetM,
    Math.min(AUTOPILOT_KEEP_RIGHT_M, ctx.roadHalfWidthM - EDGE_SPARE_M),
  );
}

/** Sharpest turn from here to a little further on, to the right when positive. */
function bendAhead(points: NetworkSegment['points'], { distM, dir }: NetPos): number {
  let sharpest = 0;
  for (let aheadM = 0; aheadM <= BEND_NOTICE_M; aheadM += BEND_NOTICE_M / 2) {
    const bend = routeFrameAt(points, distM + aheadM * dir, BEND_WINDOW_M).curvaturePerM * dir;
    if (Math.abs(bend) > Math.abs(sharpest)) sharpest = bend;
  }
  return sharpest;
}

/** Swings wide where the inside of a bend, on the right when positive, is too tight to turn. */
function laneInBend(
  laneM: number,
  curvaturePerM: number,
  { roomM, widestM }: { roomM: number; widestM: number },
): number {
  const spareM = 1 / Math.abs(curvaturePerM) - roomM;
  const side = Math.sign(curvaturePerM);
  if (spareM >= laneM * side) return laneM;
  return side * Math.max(spareM, -widestM);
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
  return targetSpeed(state, ctx, null);
}

function targetSpeed(state: SteerRideState, ctx: AutopilotContext, known: Held | null): number {
  if (!known) validate(state, ctx);
  const cruise = Math.min(AUTOPILOT_CRUISE_MPS, ctx.params.maxSpeedMps);
  let targetSquared = cruise ** 2;
  // Worn brakes on a steep descent hold back far less than the planner would like.
  let steepestDown = 0;
  const brakingBound = (limit: number, distanceM: number): void => {
    const heldBackMps2 = BRAKE_SHARE * (ctx.params.brakeDecelMps2 - 9.81 * steepestDown);
    const decelMps2 = clamp(heldBackMps2, BRAKE_MIN_MPS2, AUTOPILOT_DECEL_MPS2);
    targetSquared = Math.min(
      targetSquared,
      limit ** 2 + (2 * decelMps2 * Math.max(0, distanceM)) / SPEED_SCALE,
    );
  };
  // Invert the monotone radius law using its zero-speed and unit-speed values.
  // This keeps the planner tied to the bike's actual lean/radius budget.
  const baseRadius = minTurnRadiusM(0, ctx.params);
  const radiusPerSpeedSquared = minTurnRadiusM(1, ctx.params) - baseRadius;
  const meeting = isMeeting(ctx);
  const turnMargin = meeting ? MEETING_TURN_MARGIN : AUTOPILOT_TURN_MARGIN;
  const slowestMps = meeting ? MEETING_MIN_MPS : 0;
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
            Math.max(
              slowestMps ** 2,
              (turnMargin / curvature - baseRadius) / radiusPerSpeedSquared,
            ),
          );
    const bend = Math.abs(routeFrameAt(road.points, pos.distM, BEND_WINDOW_M).curvaturePerM);
    const bendSpeed =
      bend === 0
        ? cruise
        : Math.sqrt(
            Math.max(BEND_MIN_MPS ** 2, (turnMargin / bend - baseRadius) / radiusPerSpeedSquared),
          );
    const grade = ctx.gradeAt(road, pos.distM) * pos.dir;
    steepestDown = Math.max(steepestDown, -grade);
    const gradeSpeed =
      cruise * clamp(1 + AUTOPILOT_DOWNHILL_GAIN * grade, AUTOPILOT_DOWNHILL_MIN, 1);
    brakingBound(Math.min(cruise, curveSpeed, bendSpeed, gradeSpeed), d);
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
  const held = known ?? heldBy(state, ctx);
  return Math.min(Math.sqrt(targetSquared), held?.limitMps ?? Infinity);
}

/**
 * Pure pursuit in the world frame; positive lateral and yaw are both right of
 * travel, including reverse chainage. Yaw is per metre, so steer needs no dt.
 * A proportional speed servo compensates drag/gravity before choosing exactly
 * one pedal. Arrival holds the brakes rather than creeping past the landmark.
 */
export function autopilotCommand(state: SteerRideState, ctx: AutopilotContext): AutopilotCommand {
  validate(state, ctx);
  const held = heldBy(state, ctx);
  const targetSpeedMps = targetSpeed(state, ctx, held);
  const waitingFor =
    held && held.limitMps <= targetSpeedMps && held.limitMps < WAITING_MPS ? held.hold : null;
  const stop = nearestStop(state, ctx);
  const ahead = advance(ctx.network, state, DEAD_END_M, preferSameSegment(state.segmentId));
  const heldAtM = held?.distanceM ?? Infinity;
  // As far as anybody gets: the road ends right behind the parked vehicle.
  const roadTaken = held?.hold.parked === true && heldAtM <= DEAD_END_M;
  let arrived: AutopilotCommand['arrived'] = null;
  if (state.speedMps < AUTOPILOT_ARRIVE_SPEED_MPS) {
    // Standing behind somebody is not arriving at what lies beyond them.
    if (
      stop !== undefined &&
      Math.abs(stop.distanceM) <= AUTOPILOT_STOP_WINDOW_M &&
      (stop.distanceM <= heldAtM || roadTaken)
    ) {
      arrived = { kind: 'stop', stopId: stop.stop.id };
    } else if (
      roadTaken ||
      (heldAtM > DEAD_END_M && (ahead.blocked || atDeadEnd(ahead.pos, ctx)))
    ) {
      arrived = { kind: 'deadEnd' };
    }
  }
  if (arrived !== null) {
    return {
      input: { throttle: 0, brake: 1, steer: 0 },
      targetSpeedMps: 0,
      arrived,
      waitingFor: null,
    };
  }
  // A shorter aim cuts bends less.
  const lookM = isMeeting(ctx) ? 3 + 0.3 * state.speedMps : 4 + 0.5 * state.speedMps;
  const aim = advance(ctx.network, state, lookM, preferSameSegment(state.segmentId)).pos;
  const { points } = roadFor(ctx, aim.segmentId);
  const point = directedSampleAt(points, aim.distM, aim.dir);
  const laneM = laneInBend(autopilotLaneM(ctx), bendAhead(points, aim), {
    roomM: isMeeting(ctx) ? MEETING_BEND_ROOM_M : BEND_ROOM_M,
    widestM: ctx.roadHalfWidthM - EDGE_SPARE_M,
  });
  const dx = point.x + laneM * Math.cos(point.headingRad) - state.x;
  const dy = point.y - laneM * Math.sin(point.headingRad) - state.y;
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
  // The servo would creep over a line it only just reached.
  const input =
    waitingFor && targetSpeedMps === 0
      ? { throttle: 0, brake: 1, steer }
      : { throttle, brake, steer };
  return { input, targetSpeedMps, arrived, waitingFor };
}
