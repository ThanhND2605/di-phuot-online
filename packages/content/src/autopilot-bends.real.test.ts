import { describe, expect, it } from 'vitest';
import {
  autopilotCommand,
  initSteerRide,
  RIDE_ROAD_HALF_WIDTH_M,
  routeFrameAt,
  shakeSteer,
  STEER_SHOULDER_M,
  stepSteerRide,
} from '@phuot/shared';
import type { Dir, NetworkSegment, SteerRideContext } from '@phuot/shared';
import { defaultMotorbike } from './motorbike.ts';
import { haGiangNetwork } from './network.ts';

const TIMEOUT_MS = 120_000;
const RUN_UP_M = 90;
const RUN_OUT_M = 50;
const SHARP_RADIUS_M = 12;

/** Places where the drawn road, not its smoothed version, turns sharply. */
function sharpBends(road: NetworkSegment): number[] {
  const bends: number[] = [];
  for (let distM = RUN_UP_M; distM < road.lengthM - RUN_UP_M; distM += 4) {
    if (Math.abs(routeFrameAt(road.points, distM, 10).curvaturePerM) < 1 / SHARP_RADIUS_M) continue;
    if (distM - (bends.at(-1) ?? -Infinity) > RUN_OUT_M) bends.push(distM);
  }
  return bends;
}

interface Rider {
  dtS: number;
  laneM: number;
  /** 0 is rested, 1 is worn out. */
  shake: number;
}

/** Furthest the bike gets from the middle of the road, or why the ride went wrong. */
function rideThrough(road: NetworkSegment, bendM: number, dir: Dir, rider: Rider) {
  const context: SteerRideContext = {
    network: haGiangNetwork,
    params: defaultMotorbike,
    dtS: rider.dtS,
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    assist: 0,
    gradeAt: (segment, distM) => routeFrameAt(segment.points, distM).grade,
    curvatureAt: (segment, distM) => routeFrameAt(segment.points, distM).curvaturePerM,
    // Level ground beside the road lets the bike leave it instead of holding it at the shoulder.
    offRoad: { groundElevM: () => 100 },
  };
  let state = initSteerRide(haGiangNetwork, {
    segmentId: road.id,
    distM: bendM - dir * RUN_UP_M,
    dir,
    lateralM: rider.laneM,
    // From rest: the run-up itself may lie in another bend.
    speedMps: 0,
    leanRad: 0,
    odometerM: 0,
  });
  let widestM = 0;
  for (let step = 0; step * rider.dtS < 180; step++) {
    const { input } = autopilotCommand(state, {
      ...context,
      stops: [],
      skipStopIds: new Set<string>(),
      laneOffsetM: rider.laneM,
    });
    const steer = shakeSteer(input.steer, rider.shake, step * rider.dtS);
    state = stepSteerRide(state, { ...input, steer }, context).state;
    if (state.segmentId !== road.id) return { widestM, problem: null };
    if (state.dir !== dir) return { widestM, problem: 'turned round' };
    widestM = Math.max(widestM, Math.abs(state.lateralM));
    if ((state.distM - bendM) * dir > RUN_OUT_M) return { widestM, problem: null };
  }
  return { widestM, problem: 'never got through' };
}

function failures(rider: Rider, bendsOf = sharpBends): string[] {
  return haGiangNetwork.segments.flatMap((road) =>
    bendsOf(road).flatMap((bendM) =>
      ([1, -1] as const).flatMap((dir) => {
        const { widestM, problem } = rideThrough(road, bendM, dir, rider);
        const left = widestM > RIDE_ROAD_HALF_WIDTH_M + STEER_SHOULDER_M;
        return problem || left
          ? [`${road.id}@${bendM} dir ${dir}: ${problem ?? ''} ${widestM.toFixed(2)} m`]
          : [];
      }),
    ),
  );
}

describe('autopilot in the sharpest bends of the real roads', () => {
  it('finds the bends that used to throw the rider off', () => {
    const main = haGiangNetwork.segments.find(({ id }) => id === 'ha-giang')!;
    expect(sharpBends(main).some((distM) => Math.abs(distM - 59_370) < 15)).toBe(true);
    expect(haGiangNetwork.segments.flatMap(sharpBends).length).toBeGreaterThan(50);
  });

  it.each([1.75, 2.3])(
    'stays on the road at km 59.37 from lane %s, at any frame rate',
    (laneM) => {
      const only = (road: NetworkSegment) => (road.id === 'ha-giang' ? [59_370] : []);
      for (const dtS of [1 / 60, 0.05, 0.1])
        for (const shake of [0, 1]) expect(failures({ dtS, laneM, shake }, only)).toEqual([]);
    },
    TIMEOUT_MS,
  );

  it.each([
    ['rested', { dtS: 0.05, laneM: 1.75, shake: 0 }],
    ['worn out, with slow frames', { dtS: 0.1, laneM: 1.75, shake: 1 }],
    ['along the right edge', { dtS: 0.05, laneM: 2.3, shake: 0 }],
    ['along the left edge', { dtS: 0.05, laneM: -2.3, shake: 0 }],
  ])(
    'never leaves the road, %s',
    (_, rider) => {
      expect(failures(rider)).toEqual([]);
    },
    TIMEOUT_MS,
  );
});
