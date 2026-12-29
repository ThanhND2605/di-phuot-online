import { expect, it } from 'vitest';
import {
  createInitialState,
  initSteerRide,
  RIDE_ROAD_HALF_WIDTH_M,
  routeFrameAt,
  simInputFromRide,
  stepSim,
  stepSteerRide,
} from '@phuot/shared';
import type { Dir, SteerRideContext } from '@phuot/shared';
import { defaultMotorbike, difficulties, haGiangNetwork } from './index.ts';

const DT = 0.05;
const context: SteerRideContext = {
  network: haGiangNetwork,
  params: defaultMotorbike,
  dtS: DT,
  roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
  assist: 0,
  gradeAt: (road, distM) => routeFrameAt(road.points, distM).grade,
  curvatureAt: (road, distM) => routeFrameAt(road.points, distM).curvaturePerM,
  offRoad: { groundElevM: () => 100 },
};

/** Full gas for 20 seconds, with the simulation following every step as the game does. */
function ride(segmentId: string, distM: number, dir: Dir, steer: number) {
  let bike = initSteerRide(haGiangNetwork, {
    segmentId,
    distM,
    dir,
    lateralM: 1.6,
    speedMps: 0,
    leanRad: 0,
    odometerM: 0,
  });
  let sim = createInitialState(difficulties.phuot, 40, 1);
  let stops = 0;
  for (let step = 0; step < 20 / DT; step++) {
    const result = stepSteerRide(bike, { throttle: 1, brake: 0, steer }, context);
    const input = simInputFromRide({
      prevDistM: bike.odometerM,
      nextDistM: result.state.odometerM,
      realDtS: DT,
      speedMps: result.state.speedMps,
      grade: 0,
      brake: 0,
      roadRoughness: 0,
      raining: false,
      hasRaincoat: false,
      loadKg: 0,
    });
    sim = stepSim(sim, input, difficulties.phuot).state;
    if (result.blocked && result.state.odometerM > bike.odometerM) stops++;
    bike = result.state;
  }
  return { stops, riddenM: bike.odometerM, simM: sim.odometerM };
}

const flagpoleM = haGiangNetwork.segments.find(({ id }) => id === 'lung-cu-cot-co')!.lengthM;
it.each([
  ['the start of the trip, steering full left', 'ha-giang', 1.4, 1, -1],
  ['the start of the trip, steering full right', 'ha-giang', 1.4, 1, 1],
  ['the start of the trip, facing backwards', 'ha-giang', 1.4, -1, 0],
  ['the flagpole at Lũng Cú, straight on', 'lung-cu-cot-co', flagpoleM - 30, 1, 0],
  ['the flagpole at Lũng Cú, steering', 'lung-cu-cot-co', flagpoleM - 1, 1, 1],
] as const)(
  'goes on when the road ends under full gas: %s',
  (_where, segmentId, distM, dir, steer) => {
    const { stops, riddenM, simM } = ride(segmentId, distM, dir, steer);
    // Guards the case itself: the bike has to be stopped in a step in which it still moved.
    expect(stops).toBeGreaterThan(0);
    expect(simM).toBeCloseTo(riddenM, 6);
  },
);
