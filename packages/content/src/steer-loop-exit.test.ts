import { expect, it } from 'vitest';
import {
  initSteerRide,
  minTurnRadiusM,
  reachedLoopFinish,
  RIDE_ROAD_HALF_WIDTH_M,
  routeFrameAt,
  routeHeadingAt,
  sampleRouteAt,
  SPEED_SCALE,
  stepSteerRide,
  type NetworkSegment,
  type SteerRideContext,
  type SteerRideState,
} from '@phuot/shared';

import { laneAssist } from './difficulty.ts';
import { defaultMotorbike } from './motorbike.ts';
import { haGiangNetwork } from './network.ts';
import { haGiangTrip } from './trip.ts';

const DT = 0.05;

function segment(id: string): NetworkSegment {
  const found = haGiangNetwork.segments.find((entry) => entry.id === id);
  if (!found) throw new Error(`Missing segment: ${id}`);
  return found;
}

function steerHome(state: SteerRideState, main: NetworkSegment, ctx: SteerRideContext): number {
  // Once attached, ride the actual bends toward town using only steering input.
  // A 12 m lookahead avoids requiring a fixed heading on a curved real road.
  const target = sampleRouteAt(main.points, Math.max(0, state.distM - 12));
  const desired = Math.atan2(target.x - state.x, target.y - state.y);
  const error = Math.atan2(
    Math.sin(desired - state.headingRad),
    Math.cos(desired - state.headingRad),
  );
  const yaw =
    (Math.max(state.speedMps, 0.1) * SPEED_SCALE * DT) / minTurnRadiusM(state.speedMps, ctx.params);
  return Math.max(-1, Math.min(1, error / yaw));
}

it('leaves the Du Gia loop after a sharp turn onto QL34 and rides west to the loop finish', () => {
  const loop = segment('vong-du-gia');
  const main = segment('ha-giang');
  const junction = haGiangNetwork.junctions.find((entry) =>
    entry.attachments.some(
      (attachment) => attachment.segmentId === loop.id && attachment.distM === loop.lengthM,
    ),
  );
  if (!junction) throw new Error('Missing junction at the end of the Du Gia loop');
  const attachment = junction.attachments.find((entry) => entry.segmentId === main.id);
  if (!attachment) throw new Error('Loop exit is missing its main-road attachment');
  const junctionMainM = attachment.distM;
  expect(junctionMainM).toBeGreaterThan(5);
  expect(junctionMainM).toBeLessThan(main.lengthM);

  // Match World.tsx: real road width, grade/curvature and Phuot manual steering.
  // Flat ground isolates attachment from terrain loading, cliffs and obstacles.
  // Speed is integrated by stepRide, capped through params rather than overwritten.
  const ctx: SteerRideContext = {
    network: haGiangNetwork,
    dtS: DT,
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    params: { ...defaultMotorbike, maxSpeedMps: 8 },
    assist: laneAssist.phuot,
    gradeAt: (road, distM) => routeFrameAt(road.points, distM).grade,
    curvatureAt: (road, distM) => routeFrameAt(road.points, distM).curvaturePerM,
    offRoad: { groundElevM: () => 100 },
  };
  let current: SteerRideState = {
    ...initSteerRide(haGiangNetwork, {
      segmentId: loop.id,
      distM: loop.lengthM - 0.5,
      dir: 1,
      lateralM: 0,
      speedMps: 0,
      leanRad: 0,
      odometerM: 0,
    }),
    headingRad: routeHeadingAt(main.points, junctionMainM) + Math.PI,
  };
  let attached = false;
  let previousMainM = Infinity;
  for (let i = 0; i < 120 / DT; i++) {
    const steer = attached ? steerHome(current, main, ctx) : 0;
    current = stepSteerRide(current, { throttle: 1, brake: 0, steer }, ctx).state;
    if (current.segmentId === main.id) attached = true;
    if (attached) {
      expect(current.segmentId).toBe(main.id);
      expect(current.dir).toBe(-1);
      expect(current.distM).toBeLessThan(previousMainM);
      previousMainM = current.distM;
      if (current.distM <= 5) break;
    }
  }

  expect(current.segmentId, 'sharp QL34 exit must release the bike from vong-du-gia').toBe(main.id);
  expect(attached).toBe(true);
  expect(current.dir).toBe(-1);
  expect(current.distM).toBeLessThanOrEqual(5);
  expect(reachedLoopFinish(haGiangTrip, current, true)).toBe(true);
});
