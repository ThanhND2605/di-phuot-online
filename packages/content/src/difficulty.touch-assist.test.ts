import { describe, expect, it } from 'vitest';
import {
  initSteerRide,
  RIDE_ROAD_HALF_WIDTH_M,
  routeFrameAt,
  STEER_SHOULDER_M,
  stepSteerRide,
} from '@phuot/shared';
import type { SteerRideContext } from '@phuot/shared';
import { defaultMotorbike, haGiangNetwork, laneAssist, touchLaneAssist } from './index.ts';

/** Metres covered at 30 km/h without touching the steering, up to 1 km. */
function handsOffM(assist: number, startM: number): number {
  const context: SteerRideContext = {
    network: haGiangNetwork,
    params: defaultMotorbike,
    dtS: 0.05,
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    assist,
    gradeAt: (road, distM) => routeFrameAt(road.points, distM).grade,
    curvatureAt: (road, distM) => routeFrameAt(road.points, distM).curvaturePerM,
    offRoad: { groundElevM: () => 100 },
  };
  const speedMps = 30 / 3.6;
  let state = initSteerRide(haGiangNetwork, {
    segmentId: 'ha-giang',
    distM: startM,
    dir: 1,
    lateralM: 1.6,
    speedMps,
    leanRad: 0,
    odometerM: 0,
  });
  for (let step = 0; step < 5000; step++) {
    const covered = state.distM - startM;
    if (Math.abs(state.lateralM) > RIDE_ROAD_HALF_WIDTH_M + STEER_SHOULDER_M || covered >= 1000)
      return covered;
    const input = {
      throttle: state.speedMps < speedMps ? 0.8 : 0,
      brake: state.speedMps > speedMps * 1.05 ? 0.6 : 0,
      steer: 0,
    };
    state = stepSteerRide(state, input, context).state;
  }
  throw new Error(`Got stuck at ${state.distM}`);
}
const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!;

describe('lane assist when steering with a finger', () => {
  it('changes only Phượt, and Thật stays without help', () => {
    expect(touchLaneAssist).toEqual({ ...laneAssist, phuot: 0.5 });
    expect(touchLaneAssist.real).toBe(0);
  });

  it('is a light help on the real road: far better than none, still not steering for you', () => {
    const starts = Array.from({ length: 40 }, (_, index) => 500 + index * 4000);
    const covered = (assist: number) => starts.map((startM) => handsOffM(assist, startM));
    const none = median(covered(0));
    const touch = covered(touchLaneAssist.phuot);
    expect(median(touch)).toBeGreaterThan(none * 3);
    // On most kilometres a rider who never steers still ends up off the road.
    expect(touch.filter((metres) => metres < 1000).length).toBeGreaterThan(starts.length / 2);
  });
});
