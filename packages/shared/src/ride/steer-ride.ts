import { clamp } from '../math/clamp.ts';
import { advance, junctionAhead } from '../network/position.ts';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import { routeHeadingAt } from '../world/route-heading.ts';
import { routeUpperBound, sampleRouteAt } from '../world/route-sampling.ts';
import {
  MAX_STEP_S,
  SPEED_SCALE,
  stepRide,
  type MotorbikeParams,
  type RideInput,
} from './motorbike.ts';
import type { NetRideContext, NetRideState } from './network-ride.ts';
import {
  BIKE_RADIUS_M,
  CORN_MAX_SPEED_MPS,
  insideObstacle,
  sweepObstacles,
  type Obstacle,
  type ObstacleKind,
} from './obstacles.ts';

export interface SteerRideState extends NetRideState {
  x: number;
  y: number;
  headingRad: number;
  // Hold the player-chosen offset, positive right of travel; old states default to lateralM.
  holdLateralM?: number;
}

export interface SteerRideContext extends NetRideContext {
  assist: number;
  obstacles?: (x: number, y: number, radiusM: number) => readonly Obstacle[];
  offRoad?: { groundElevM(x: number, y: number): number; cliff?: 'barrier' | 'fall' };
  guardRail?: (segmentId: string, distM: number, side: 1 | -1) => boolean;
}

export const STEER_SHOULDER_M = 1.5;
// Sharp turns can reverse chainage before crossing a junction; keep recovery
// local to its approaches so nearby hairpins cannot steal the rider's pose.
export const JUNCTION_REATTACH_RADIUS_M = 30;
export const OFFROAD_MAX_M = 50;
export const OFFROAD_SPEED_CAP_MPS = 25 / 3.6;
export const CRASH_MIN_SPEED_MPS = 8 / 3.6;
export const WALL_SLOPE_DEG = 35;
export const CLIFF_DROP_M = 3;
export const CLIFF_DROP_RUN_M = 2;
export const CLIFF_SLOPE_DEG = 40;
export const CLIFF_WARN_M = 5;

export function cliffAhead(
  ground: (x: number, y: number) => number,
  x: number,
  y: number,
  headingRad: number,
  lookM: number,
): number | null {
  if (![x, y, headingRad, lookM].every(Number.isFinite) || lookM < 0) {
    throw new RangeError('Invalid cliff scan');
  }
  const dx = Math.sin(headingRad);
  const dy = Math.cos(headingRad);
  const terrain = { groundElevM: ground };
  for (let distM = 0; distM <= lookM; distM += 0.25) {
    const px = x + dx * distM;
    const py = y + dy * distM;
    const slope = groundSlope(terrain, px, py, headingRad);
    const here = ground(px, py);
    const ahead = ground(px + dx * CLIFF_DROP_RUN_M, py + dy * CLIFF_DROP_RUN_M);
    if (!Number.isFinite(here) || !Number.isFinite(ahead)) {
      throw new RangeError('Invalid ground elevation');
    }
    if (here - ahead > CLIFF_DROP_M || slope < (-CLIFF_SLOPE_DEG * Math.PI) / 180) {
      return distM;
    }
  }
  return null;
}

export function rescueToRoad(
  state: SteerRideState,
  network: RoadNetwork,
  roadHalfWidthM: number,
): SteerRideState {
  if (!Number.isFinite(roadHalfWidthM) || roadHalfWidthM < 0.5) {
    throw new RangeError('Invalid rescue road width');
  }
  // Use the directed road frame, as lateralM is relative to the rider's dir.
  return initSteerRide(network, {
    ...state,
    lateralM: (Math.sign(state.lateralM) || 1) * (roadHalfWidthM - 0.5),
    speedMps: 0,
  });
}

const OFFROAD_DECEL_MPS2 = 6;
const BRUSH_DEPTH_M = 10;
const GENTLE_SLOPE_RAD = (15 * Math.PI) / 180;

function groundSlope(
  ground: NonNullable<SteerRideContext['offRoad']>,
  x: number,
  y: number,
  heading: number,
): number {
  const here = ground.groundElevM(x, y);
  const ahead = ground.groundElevM(x + Math.sin(heading), y + Math.cos(heading));
  if (!Number.isFinite(here) || !Number.isFinite(ahead)) {
    throw new RangeError('Invalid ground elevation');
  }
  return Math.atan(ahead - here);
}

function terrainCap(slope: number): number {
  // Continuous power loss above 15 degrees: about 2 m/s at 20 degrees,
  // approaching walking speed at 35. Gentle terrain adds no passive drag.
  return OFFROAD_SPEED_CAP_MPS * Math.exp(-Math.max(0, slope - GENTLE_SLOPE_RAD) * 14);
}

const DIRECTION_HYSTERESIS = Math.sin((5 * Math.PI) / 180);
const wrap = (angle: number): number => {
  const result = Math.atan2(Math.sin(angle), Math.cos(angle));
  return result <= -Math.PI ? Math.PI : result;
};

function roadFor(network: RoadNetwork, id: string): NetworkSegment {
  const road = network.segments.find((segment) => segment.id === id);
  if (!road) throw new RangeError(`Unknown segment: ${id}`);
  return road;
}

// Search only reachable chainage, not the whole polyline: a nearby hairpin must
// never steal the pose. Binary search and scalar candidates avoid per-point arrays.
function project(road: NetworkSegment, x: number, y: number, oldM: number, windowM: number) {
  const lo = Math.max(0, oldM - windowM);
  const hi = Math.min(road.lengthM, oldM + windowM);
  let best = Infinity;
  let distM = oldM;
  for (let i = Math.max(1, routeUpperBound(road.points, lo)); i < road.points.length; i++) {
    const a = road.points[i - 1]!;
    const b = road.points[i]!;
    if (a.distM > hi) break;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    const t =
      lengthSq === 0
        ? 0
        : clamp(
            ((x - a.x) * dx + (y - a.y) * dy) / lengthSq,
            Math.max(0, (lo - a.distM) / (b.distM - a.distM)),
            Math.min(1, (hi - a.distM) / (b.distM - a.distM)),
          );
    const error = (x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2;
    if (error < best) {
      best = error;
      distM = a.distM + t * (b.distM - a.distM);
    }
  }
  const point = sampleRouteAt(road.points, distM);
  const heading = routeHeadingAt(road.points, distM);
  const lateral = (x - point.x) * Math.cos(heading) - (y - point.y) * Math.sin(heading);
  // Retain endpoint overshoot for junction crossing and dead-end detection.
  const along = (x - point.x) * Math.sin(heading) + (y - point.y) * Math.cos(heading);
  const extendedM = distM + (distM === 0 || distM === road.lengthM ? along : 0);
  return { distM, extendedM, lateral, heading, point };
}

export function stepSteerRide(
  state: SteerRideState,
  input: RideInput,
  ctx: SteerRideContext,
): {
  state: SteerRideState;
  blocked: boolean;
  crossedJunctionIds: string[];
  surface: 'road' | 'shoulder' | 'offroad';
  impact:
    | { kind: 'wall'; speedMps: number; hit?: ObstacleKind }
    | { kind: 'fall'; speedMps: number }
    | null;
  hazard: { kind: 'cliff'; distM: number } | null;
} {
  const hold = state.holdLateralM ?? state.lateralM;
  if (
    ![state.x, state.y, state.headingRad, state.lateralM, hold, ctx.assist].every(
      Number.isFinite,
    ) ||
    ctx.assist < 0 ||
    ctx.assist > 1
  )
    throw new RangeError('Invalid pose or assist');
  let road = roadFor(ctx.network, state.segmentId);
  const shoulder = ctx.roadHalfWidthM + STEER_SHOULDER_M;
  const limit = shoulder + (ctx.offRoad ? OFFROAD_MAX_M : 0);
  const initial = ctx.offRoad ? project(road, state.x, state.y, state.distM, 2 * limit + 1) : null;
  const offroad = initial !== null && Math.abs(initial.lateral) > shoulder;
  const slope = ctx.offRoad ? groundSlope(ctx.offRoad, state.x, state.y, state.headingRad) : 0;
  const ride = stepRide({ ...state, distM: 0 }, input, {
    dtS: ctx.dtS,
    // Downhill gravity belongs inside stepRide so braking is integrated before
    // its zero-speed clamp. Uphill power is handled by the terrain cap below.
    grade: offroad
      ? slope < -GENTLE_SLOPE_RAD
        ? Math.tan(slope)
        : 0
      : // Whoever stops on a hill keeps the brake on; only the throttle lets go of it. Elsewhere
        // the bike would roll off while its rider looks at the view.
        state.speedMps === 0 && input.throttle === 0
        ? 0
        : ctx.gradeAt(road, state.distM) * state.dir,
    curvaturePerM: ctx.curvatureAt(road, state.distM) * state.dir,
    routeLengthM: Number.MAX_SAFE_INTEGER,
    roadHalfWidthM: ctx.roadHalfWidthM,
    params: ctx.params,
  });
  const dt = Math.min(ctx.dtS, MAX_STEP_S);
  let speedMps = ride.speedMps;
  let distance = speedMps * SPEED_SCALE * dt;
  const roadHeading = routeHeadingAt(road.points, state.distM);
  const directedHeading = wrap(roadHeading + (state.dir === -1 ? Math.PI : 0));
  // Correct tangent-following lag toward the chosen offset, so curves do not
  // cause outward drift or pull the rider back to the centre. Assist also works
  // off-road so leaving the shoulder does not prevent recovery to the chosen lane.
  const target = directedHeading - Math.atan((state.lateralM - hold) / 8);
  const yawLimit = distance / minTurnRadiusM(ride.speedMps, ctx.params);
  const assistYaw =
    distance > 0
      ? wrap(target - state.headingRad) *
        (1 - Math.exp(-4 * ctx.assist * dt)) *
        (1 - Math.abs(input.steer))
      : 0;
  // Pivot only at rest; while rolling the geometric radius remains a hard limit.
  const pivot = ride.speedMps === 0 ? 0.8 * dt : 0;
  let headingRad = wrap(
    state.headingRad +
      clamp(input.steer * yawLimit + assistYaw, -yawLimit, yawLimit) +
      input.steer * pivot,
  );
  let x = state.x + Math.sin(headingRad) * distance;
  let y = state.y + Math.cos(headingRad) * distance;
  // A bounded chainage neighbourhood covers the corridor without a global
  // nearest-road search that could teleport the projection across a hairpin.
  const windowM = distance + 2 * limit + 1;
  let projection = project(road, x, y, state.distM, windowM);
  let impact: { kind: 'wall' | 'fall'; speedMps: number; hit?: ObstacleKind } | null = null;
  let hazard: { kind: 'cliff'; distM: number } | null = null;
  let guardContact = false;
  if (ctx.offRoad && ctx.guardRail && !offroad && Math.abs(projection.lateral) > shoulder) {
    // Projection uses the +chainage frame, so reversing dir never swaps wall sides.
    const side = projection.lateral > 0 ? 1 : -1;
    let inside = 0;
    let outside = 1;
    // Locate contact on the swept pose rather than querying the wall at the end
    // of the step, which could already be beyond the end of a guarded span.
    for (let i = 0; i < 40; i++) {
      const fraction = (inside + outside) / 2;
      const at = project(
        road,
        state.x + (x - state.x) * fraction,
        state.y + (y - state.y) * fraction,
        state.distM,
        windowM,
      );
      if (side * at.lateral <= shoulder) inside = fraction;
      else outside = fraction;
    }
    const contactX = state.x + (x - state.x) * inside;
    const contactY = state.y + (y - state.y) * inside;
    const contact = project(road, contactX, contactY, state.distM, windowM);
    if (ctx.guardRail(road.id, contact.distM, side)) {
      guardContact = true;
      const error = wrap(headingRad - contact.heading);
      const normal = speedMps * Math.abs(Math.sin(error));
      if (normal >= CRASH_MIN_SPEED_MPS) {
        impact = { kind: 'wall', speedMps: normal };
        speedMps = 0;
        x = contactX;
        y = contactY;
        projection = contact;
      } else {
        speedMps *= Math.cos(error) ** 2;
        x += (side * shoulder - projection.lateral) * Math.cos(projection.heading);
        y -= (side * shoulder - projection.lateral) * Math.sin(projection.heading);
        projection = project(road, x, y, state.distM, windowM);
        headingRad = wrap(contact.heading + (Math.cos(error) < 0 ? Math.PI : 0));
      }
    }
  }
  if (ctx.offRoad && !guardContact && (offroad || Math.abs(projection.lateral) > shoulder)) {
    const travelSlope = groundSlope(ctx.offRoad, state.x, state.y, headingRad);
    const aheadSlope = groundSlope(ctx.offRoad, x, y, headingRad);
    if (Math.max(travelSlope, aheadSlope) > (WALL_SLOPE_DEG * Math.PI) / 180) {
      // Reject this step before entering a wall. No stored collision flag is
      // needed: the stopped state cannot emit another impact on the next step.
      if (state.speedMps >= CRASH_MIN_SPEED_MPS) {
        impact = { kind: 'wall', speedMps: state.speedMps };
      }
      speedMps = 0;
    } else {
      const cap = terrainCap(travelSlope);
      // Suppress thrust above the cap, but bleed entry momentum over time.
      speedMps = Math.min(speedMps, Math.max(cap, state.speedMps - OFFROAD_DECEL_MPS2 * dt));
      const brush = clamp(
        (limit - Math.abs(initial?.lateral ?? projection.lateral)) / BRUSH_DEPTH_M,
        0,
        1,
      );
      if (brush < 1) speedMps = Math.min(speedMps, cap * brush);
    }
    distance = speedMps * SPEED_SCALE * dt;
    x = state.x + Math.sin(headingRad) * distance;
    y = state.y + Math.cos(headingRad) * distance;
    projection = project(road, x, y, state.distM, windowM);
    // Report the cap at the resulting pose too; brush density changes during
    // this step, so the next frame must not start above its local brush cap.
    const brush = clamp((limit - Math.abs(projection.lateral)) / BRUSH_DEPTH_M, 0, 1);
    if (brush < 1) speedMps = Math.min(speedMps, terrainCap(travelSlope) * brush);
    if (ctx.offRoad.cliff) {
      // One local sweep covers both the warning and the entire travelled step,
      // so fast motion cannot tunnel through an edge beyond the warning range.
      const edgeM = cliffAhead(
        ctx.offRoad.groundElevM,
        state.x,
        state.y,
        headingRad,
        distance + CLIFF_WARN_M,
      );
      if (edgeM !== null) {
        if (edgeM <= CLIFF_WARN_M) hazard = { kind: 'cliff', distM: edgeM };
        const clearanceM = ctx.offRoad.cliff === 'barrier' ? 0.3 : 0;
        if (distance > 0 && edgeM <= distance + clearanceM) {
          // Arrival emits once; thrust or gravity against an edge where the
          // bike is already stopped must not generate another fall each frame.
          if (ctx.offRoad.cliff === 'fall' && (edgeM > 0 || state.speedMps > 0)) {
            impact = { kind: 'fall', speedMps };
          }
          // Retain only travel up to contact; recompute the road projection so
          // chainage and odometer describe the stopped pose, not the rejected step.
          distance = Math.max(0, edgeM - clearanceM);
          speedMps = 0;
          x = state.x + Math.sin(headingRad) * distance;
          y = state.y + Math.cos(headingRad) * distance;
          projection = project(road, x, y, state.distM, windowM);
        }
      }
    }
  }
  if (ctx.offRoad && ctx.obstacles) {
    // Terrain caps, guard walls and cliff stops define the segment actually travelled.
    const dx = x - state.x;
    const dy = y - state.y;
    const travelM = Math.hypot(dx, dy);
    const obstacles = ctx.obstacles(
      state.x + dx / 2,
      state.y + dy / 2,
      travelM / 2 + BIKE_RADIUS_M + 1,
    );
    const hit = sweepObstacles(obstacles, state.x, state.y, x, y);
    if (hit) {
      const approach = Math.max(0, -(dx * hit.normalX + dy * hit.normalY) / travelM);
      const normalSpeed = speedMps * approach;
      // Back off by one micrometre along travel so a later step cannot skip this
      // obstacle as initial containment. Never move backwards past the start.
      const fraction = Math.max(0, hit.t - 1e-6 / travelM);
      x = state.x + dx * fraction;
      y = state.y + dy * fraction;
      distance = travelM * fraction;
      projection = project(road, x, y, state.distM, windowM);
      if (normalSpeed >= CRASH_MIN_SPEED_MPS) {
        impact = { kind: 'wall', speedMps: normalSpeed, hit: hit.obstacle.kind };
        speedMps = 0;
      } else {
        speedMps *= 1 - approach * approach;
        // The two tangent headings differ by pi; choose the one closest to the
        // rider's heading, preserving forward travel through glancing contacts.
        const tangent = Math.atan2(hit.normalY, -hit.normalX);
        headingRad = wrap(tangent + (Math.cos(tangent - headingRad) < 0 ? Math.PI : 0));
      }
    }
    for (const obstacle of obstacles) {
      if (obstacle.kind === 'corn' && insideObstacle(obstacle, x, y)) {
        speedMps = Math.min(speedMps, CORN_MAX_SPEED_MPS);
      }
    }
  }
  const delta = projection.extendedM - state.distM;
  // Actual longitudinal motion, not the hysteretic display direction, decides
  // which junction was crossed near a perpendicular heading.
  const movement = advance(
    ctx.network,
    { ...state, dir: delta < 0 ? -1 : 1 },
    Math.abs(delta),
    (exits) => {
      let chosen = exits[0];
      let best = Infinity;
      for (const exit of exits) {
        const segment = roadFor(ctx.network, exit.segmentId);
        const h = routeHeadingAt(segment.points, exit.distM) + (exit.dir === -1 ? Math.PI : 0);
        const error = Math.abs(wrap(h - headingRad));
        if (error < best) {
          best = error;
          chosen = exit;
        }
      }
      return chosen;
    },
  );
  let dir = state.dir;
  if (movement.pos.segmentId !== road.id) {
    road = roadFor(ctx.network, movement.pos.segmentId);
    projection = project(road, x, y, movement.pos.distM, windowM);
    dir = movement.pos.dir;
  }
  let reattachedJunctionId: string | undefined;
  if (road.id === state.segmentId && Math.abs(projection.lateral) > ctx.roadHalfWidthM) {
    let bestRoad = road;
    let bestProjection = projection;
    for (const junction of ctx.network.junctions) {
      const incoming = junction.attachments.find((attachment) => attachment.segmentId === road.id);
      if (!incoming || Math.abs(projection.distM - incoming.distM) > JUNCTION_REATTACH_RADIUS_M)
        continue;
      for (const attachment of junction.attachments) {
        if (attachment.segmentId === road.id) continue;
        const candidateRoad = roadFor(ctx.network, attachment.segmentId);
        const candidate = project(
          candidateRoad,
          x,
          y,
          attachment.distM,
          JUNCTION_REATTACH_RADIUS_M,
        );
        if (
          Math.abs(candidate.lateral) <= shoulder &&
          Math.abs(candidate.lateral) < Math.abs(bestProjection.lateral)
        ) {
          bestRoad = candidateRoad;
          bestProjection = candidate;
          reattachedJunctionId = junction.id;
        }
      }
    }
    road = bestRoad;
    projection = bestProjection;
    // Emit the same crossing event as advance so trip and landmark consumers
    // also observe turns whose chainage never passed the original attachment.
    if (reattachedJunctionId && !movement.crossedJunctionIds.includes(reattachedJunctionId)) {
      movement.crossedJunctionIds.push(reattachedJunctionId);
    }
  }
  const alignment = Math.cos(headingRad - projection.heading);
  if (alignment > DIRECTION_HYSTERESIS) dir = 1;
  else if (alignment < -DIRECTION_HYSTERESIS) dir = -1;
  const lateral = clamp(projection.lateral, -limit, limit);
  if (lateral !== projection.lateral) {
    // Remove only the penetration; tangential motion survives contact. Squared
    // normal velocity gives a grazing impact little loss, a direct hit full loss.
    const error = wrap(headingRad - projection.heading);
    speedMps = ctx.offRoad ? 0 : speedMps * Math.cos(error) ** 2;
    headingRad = wrap(projection.heading + (alignment < 0 ? Math.PI : 0));
    x += (lateral - projection.lateral) * Math.cos(projection.heading);
    y -= (lateral - projection.lateral) * Math.sin(projection.heading);
  }
  const outwardEndpoint =
    (projection.distM === 0 && alignment < 0) ||
    (projection.distM === road.lengthM && alignment > 0);
  const blocked =
    (reattachedJunctionId === undefined && movement.blocked) ||
    (distance > 0 &&
      outwardEndpoint &&
      junctionAhead(
        ctx.network,
        { segmentId: road.id, distM: projection.distM, dir: alignment < 0 ? -1 : 1 },
        0,
      ) === null);
  if (blocked) {
    x = projection.point.x + lateral * Math.cos(projection.heading);
    y = projection.point.y - lateral * Math.sin(projection.heading);
    speedMps = 0;
  }
  return {
    state: {
      ...state,
      segmentId: road.id,
      distM: projection.distM,
      dir,
      lateralM: lateral * dir,
      // Steering (including a pivot) chooses a new lane; a new road frame resets
      // the target. Going off-road retains the chosen lane for assisted recovery.
      holdLateralM:
        input.steer !== 0 || dir !== state.dir || road.id !== state.segmentId
          ? lateral * dir
          : hold,
      x,
      y,
      headingRad,
      speedMps,
      leanRad: ride.leanRad,
      odometerM: state.odometerM + Math.hypot(x - state.x, y - state.y),
    },
    blocked,
    crossedJunctionIds: movement.crossedJunctionIds,
    surface:
      Math.abs(lateral) <= ctx.roadHalfWidthM
        ? 'road'
        : Math.abs(lateral) <= shoulder
          ? 'shoulder'
          : 'offroad',
    impact,
    hazard,
  };
}

export function initSteerRide(network: RoadNetwork, ride: NetRideState): SteerRideState {
  const road = roadFor(network, ride.segmentId);
  const point = sampleRouteAt(road.points, ride.distM);
  const headingRad = wrap(
    routeHeadingAt(road.points, ride.distM) + (ride.dir === -1 ? Math.PI : 0),
  );
  return {
    ...ride,
    // Establish the chosen lane at spawn/rescue, before even an idle first step.
    holdLateralM: ride.lateralM,
    x: point.x + ride.lateralM * Math.cos(headingRad),
    y: point.y - ride.lateralM * Math.sin(headingRad),
    headingRad,
  };
}

export function minTurnRadiusM(speedMps: number, params: MotorbikeParams): number {
  // Geometric walking radius plus speed-squared growth from a lateral acceleration
  // budget. Use the bike's lean limit so different bikes retain their handling.
  return 2.5 + speedMps ** 2 / (9.81 * Math.max(0.25, Math.tan(params.maxLeanRad)));
}
