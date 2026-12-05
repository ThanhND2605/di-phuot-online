import { expect, it, type TestContext } from 'vitest';
import {
  autopilotCommand,
  initSteerRide,
  RIDE_ROAD_HALF_WIDTH_M,
  routeFrameAt,
  SPEED_SCALE,
  STEER_SHOULDER_M,
  stepSteerRide,
  type AutopilotCommand,
  type AutopilotContext,
  type NetworkSegment,
  type SteerRideContext,
} from '@phuot/shared';

import { laneAssist } from './difficulty.ts';
import { defaultMotorbike } from './motorbike.ts';
import { haGiangNetwork } from './network.ts';

const DT = 0.05;
const LANE_OFFSET_M = 1;
const TIMEOUT_MS = 60_000;

function segment(id: string): NetworkSegment {
  const found = haGiangNetwork.segments.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`Missing real segment: ${id}`);
  return found;
}
function stop(id: string) {
  const found = segment('ha-giang').stops.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`Missing real stop: ${id}`);
  return found;
}

interface Journey {
  label: string;
  startM: number;
  endM: number;
  dir: 1 | -1;
  assist: number;
  skipStopIds: ReadonlySet<string>;
  stopId?: string;
  checkTouringPace: boolean;
}

async function runJourney(journey: Journey, annotate: TestContext['annotate']): Promise<void> {
  expect(LANE_OFFSET_M).toBeLessThanOrEqual(RIDE_ROAD_HALF_WIDTH_M);
  const rideCtx: SteerRideContext = {
    network: haGiangNetwork,
    params: defaultMotorbike,
    dtS: DT,
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    assist: journey.assist,
    gradeAt: (road, distM) => routeFrameAt(road.points, distM).grade,
    curvatureAt: (road, distM) => routeFrameAt(road.points, distM).curvaturePerM,
    // Match steer-loop-exit: flat ground allows road departures to be observed
    // rather than hidden by the no-offRoad shoulder clamp. No streamed hazards.
    offRoad: { groundElevM: () => 100 },
  };
  const autoCtx: AutopilotContext = {
    ...rideCtx,
    stops: [],
    skipStopIds: journey.skipStopIds,
    laneOffsetM: LANE_OFFSET_M,
  };
  let current = initSteerRide(haGiangNetwork, {
    segmentId: 'ha-giang',
    distM: journey.startM,
    dir: journey.dir,
    lateralM: LANE_OFFSET_M,
    speedMps: 0,
    leanRad: 0,
    odometerM: 0,
  });
  // Three times the travel time at 25 km/h, plus a minute for launch/arrival.
  // This is a deterministic simulation bound, separate from the wall-clock timeout.
  const maxSteps = Math.ceil(
    ((Math.abs(journey.endM - journey.startM) / ((25 / 3.6) * SPEED_SCALE)) * 3 + 60) / DT,
  );
  let steps = 0;
  let inLaneSteps = 0;
  let arrived: AutopilotCommand['arrived'] = null;
  let finished = false;
  const startedAt = Date.now();
  try {
    for (let i = 0; i < maxSteps; i++) {
      const ctx = { ...autoCtx, stops: segment(current.segmentId).stops };
      const command = autopilotCommand(current, ctx);
      if (command.arrived !== null) {
        arrived = command.arrived;
        finished = true;
        break;
      }
      const result = stepSteerRide(current, command.input, rideCtx);
      current = result.state;
      steps++;
      const detail = `${journey.label}: step ${steps}, ${current.segmentId}@${current.distM.toFixed(2)}`;
      expect(result.blocked, detail).toBe(false);
      expect(result.impact, detail).toBeNull();
      expect(current.segmentId, detail).toBe('ha-giang');
      expect(current.dir, detail).toBe(journey.dir);
      expect(Math.abs(current.lateralM), detail).toBeLessThanOrEqual(
        RIDE_ROAD_HALF_WIDTH_M + STEER_SHOULDER_M,
      );
      if (Math.abs(current.lateralM - LANE_OFFSET_M) <= 1.5) inLaneSteps++;
      if (journey.stopId === undefined && (current.distM - journey.endM) * journey.dir >= 0) {
        finished = true;
        break;
      }
    }
    if (!finished) {
      throw new Error(
        `${journey.label}: exceeded ${maxSteps} steps (${(maxSteps * DT).toFixed(1)} simulated seconds) at ${current.segmentId}@${current.distM.toFixed(2)} without reaching the destination`,
      );
    }
    if (journey.stopId !== undefined) {
      expect(arrived).toEqual({ kind: 'stop', stopId: journey.stopId });
      expect(Math.abs(current.distM - stop(journey.stopId).distM)).toBeLessThanOrEqual(40);
      expect(current.speedMps).toBeLessThan(0.5);
    } else {
      expect(current.distM).toBeLessThanOrEqual(journey.endM);
    }
    if (journey.checkTouringPace) {
      expect(steps).toBeGreaterThan(0);
      expect(inLaneSteps / steps).toBeGreaterThanOrEqual(0.99);
      const averageKmh =
        (Math.abs(current.distM - journey.startM) / (steps * DT) / SPEED_SCALE) * 3.6;
      expect(averageKmh, `${journey.label}: average touring speed`).toBeGreaterThanOrEqual(25);
    }
  } finally {
    // Kept on failures too, so A2 can measure the real closed-loop cost.
    const timing = `${journey.label}: ${steps} steps, ${(steps * DT).toFixed(2)} simulated s, ${Date.now() - startedAt} wall ms`;
    await annotate(timing, 'simulation timing');
  }
}

it(
  'C1 rides Phuot without lane assist from Ha Giang to Bac Sum at touring pace',
  async ({ annotate }) => {
    expect(laneAssist.phuot).toBe(0);
    await runJourney(
      {
        label: 'C1 Bac Sum / phuot',
        startM: 50,
        endM: stop('doc-bac-sum').distM,
        dir: 1,
        assist: laneAssist.phuot,
        skipStopIds: new Set(['tp-ha-giang']),
        stopId: 'doc-bac-sum',
        checkTouringPace: true,
      },
      annotate,
    );
  },
  TIMEOUT_MS,
);

for (const difficulty of ['phuot', 'relaxed'] as const) {
  for (const [startM, stopId] of [
    [105_000, 'doc-tham-ma'],
    [150_000, 'ma-pi-leng'],
  ] as const) {
    it(
      `C2 rides ${difficulty} through the pass from ${startM} to ${stopId} at touring pace`,
      async ({ annotate }) => {
        await runJourney(
          {
            label: `C2 ${stopId} / ${difficulty}`,
            startM,
            endM: stop(stopId).distM,
            dir: 1,
            assist: laneAssist[difficulty],
            skipStopIds: new Set(),
            stopId,
            checkTouringPace: true,
          },
          annotate,
        );
      },
      TIMEOUT_MS,
    );
  }
}

it(
  'C3 rides in reverse from 165 km to 160 km without leaving the shoulder or blocking',
  async ({ annotate }) => {
    await runJourney(
      {
        label: 'C3 reverse / phuot',
        startM: 165_000,
        endM: 160_000,
        dir: -1,
        assist: laneAssist.phuot,
        skipStopIds: new Set(
          haGiangNetwork.segments.flatMap((road) => road.stops.map((entry) => entry.id)),
        ),
        checkTouringPace: false,
      },
      annotate,
    );
  },
  TIMEOUT_MS,
);

it(
  'C4 stays on ha-giang through Sa Phin junction and stops at the Hmong King palace',
  async ({ annotate }) => {
    await runJourney(
      {
        label: 'C4 Sa Phin / phuot',
        startM: 128_000,
        endM: stop('dinh-thu-ho-vuong').distM,
        dir: 1,
        assist: laneAssist.phuot,
        skipStopIds: new Set(),
        stopId: 'dinh-thu-ho-vuong',
        checkTouringPace: true,
      },
      annotate,
    );
  },
  TIMEOUT_MS,
);
