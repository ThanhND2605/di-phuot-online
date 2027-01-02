import { describe, expect, it } from 'vitest';

import {
  initSteerRide,
  parseRoadNetwork,
  routeFrameAt,
  stepSteerRide,
  type Dir,
  type MotorbikeParams,
  type RideInput,
  type SteerRideContext,
  type SteerRideState,
} from '../index.ts';

const DT = 1 / 60;
const idle: RideInput = { throttle: 0, brake: 0, steer: 0 };
const params: MotorbikeParams = {
  maxSpeedMps: 16.7,
  accelMps2: 1.5,
  brakeDecelMps2: 5,
  dragDecelMps2: 0.3,
  gradeSpeedFactor: 3,
  steerRateMps: 1.5,
  maxLeanRad: 0.5,
  leanRatePerS: 1,
};
const positionFields = ['x', 'y', 'distM', 'lateralM', 'odometerM'] as const;

function fixture(grade: number, dir: Dir = 1, assist = 0, lateralM = 1.6) {
  const network = parseRoadNetwork({
    schemaVersion: 1,
    id: 'hold-slopes',
    name: 'Straight road with real rise/run',
    attribution: ['Synthetic test data'],
    generatedAt: '2026-01-01T00:00:00Z',
    origin: { lat: 0, lon: 0 },
    junctions: [],
    segments: [
      {
        id: 'main',
        name: 'main',
        lengthM: 4000,
        stops: [],
        points: Array.from({ length: 401 }, (_, i) => ({
          x: 0,
          y: i * 10,
          lat: (i * 10) / 111_320,
          lon: 0,
          distM: i * 10,
          elevM: 2000 + grade * i * 10,
        })),
      },
    ],
  });
  const ctx: SteerRideContext = {
    network,
    params,
    dtS: DT,
    roadHalfWidthM: 2.9,
    assist,
    gradeAt: (road, distM) => routeFrameAt(road.points, distM).grade,
    curvatureAt: (road, distM) => routeFrameAt(road.points, distM).curvaturePerM,
    // Enable actual surface classification, including the shoulder and off-road.
    offRoad: { groundElevM: () => 100 },
  };
  const initial = initSteerRide(network, {
    segmentId: 'main',
    distM: 2000,
    dir,
    lateralM,
    odometerM: 123,
    speedMps: 0,
    leanRad: 0,
  });
  return { ctx, initial };
}

function run(initial: SteerRideState, ctx: SteerRideContext, input: RideInput, seconds: number) {
  let current = initial;
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    current = stepSteerRide(current, input, ctx).state;
  }
  return current;
}

function displacement(before: SteerRideState, after: SteerRideState) {
  return Object.fromEntries(positionFields.map((key) => [key, after[key] - before[key]]));
}

function expectHeld(before: SteerRideState, after: SteerRideState, label: string) {
  const detail = `${label}: ${JSON.stringify(displacement(before, after))}, speed=${after.speedMps}`;
  for (const key of positionFields) {
    expect(Math.abs(after[key] - before[key]), `${detail}, ${key}`).toBeLessThanOrEqual(1e-9);
  }
  expect(after.speedMps, detail).toBe(0);
}

describe('stopped road bike holds its brakes on slopes', () => {
  it('1. holds for 10 s on 5%, 12%, 30% descents, both directions/assists and both shoulders', () => {
    const failures: object[] = [];
    for (const descent of [0.05, 0.12, 0.3]) {
      for (const dir of [1, -1] as const) {
        for (const assist of [0, 1]) {
          for (const lateralM of [1.6, -3.5, 3.5]) {
            const { initial, ctx } = fixture(-descent * dir, dir, assist, lateralM);
            const road = ctx.network.segments[0];
            if (road === undefined) throw new Error('Missing synthetic road');
            expect(ctx.gradeAt(road, initial.distM) * dir).toBeCloseTo(-descent, 12);
            let current = initial;
            let maxPositionErrorM = 0;
            let maxSpeedMps = 0;
            for (let i = 0; i < 600; i++) {
              const result = stepSteerRide(current, idle, ctx);
              current = result.state;
              expect(result.surface).toBe(Math.abs(lateralM) > 2.9 ? 'shoulder' : 'road');
              for (const key of positionFields) {
                maxPositionErrorM = Math.max(
                  maxPositionErrorM,
                  Math.abs(current[key] - initial[key]),
                );
              }
              maxSpeedMps = Math.max(maxSpeedMps, current.speedMps);
            }
            if (maxPositionErrorM > 1e-9 || maxSpeedMps !== 0) {
              failures.push({
                descent,
                dir,
                assist,
                lateralM,
                maxPositionErrorM,
                maxSpeedMps,
                delta: displacement(initial, current),
              });
            }
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('2. holds the exact braking position for 10 s after releasing full brake from 8 m/s', () => {
    const { initial, ctx } = fixture(-0.1);
    let current = { ...initial, speedMps: 8 };
    let brakingSteps = 0;
    while (current.speedMps > 0 && brakingSteps < 10 / DT) {
      current = stepSteerRide(current, { ...idle, brake: 1 }, ctx).state;
      brakingSteps++;
    }
    expect(current.speedMps).toBe(0);
    expect(brakingSteps).toBeGreaterThan(0);
    expect(current.odometerM - initial.odometerM).toBeGreaterThan(1);
    const stopped = current;
    for (let i = 0; i < 600; i++) {
      current = stepSteerRide(current, idle, ctx).state;
    }
    expectHeld(stopped, current, `braked in ${brakingSteps * DT} s; released for 10 s`);
  });

  it('3. throttle 0.1/1 downhill and throttle 1 uphill travel over 1 m in 3 s', async ({
    annotate,
  }) => {
    const measurements = [];
    for (const [grade, throttle] of [
      [-0.1, 0.1],
      [-0.1, 1],
      [0.1, 1],
    ] as const) {
      const { initial, ctx } = fixture(grade);
      const final = run(initial, ctx, { ...idle, throttle }, 3);
      const travelledM = final.odometerM - initial.odometerM;
      measurements.push({ grade, throttle, travelledM, speedMps: final.speedMps });
      expect(travelledM, JSON.stringify(measurements)).toBeGreaterThan(1);
    }
    await annotate(JSON.stringify(measurements), 'launch measurements');
  });

  it('4. a moving bike still accelerates when coasting down 10%', async ({ annotate }) => {
    const { initial, ctx } = fixture(-0.1);
    const final = run({ ...initial, speedMps: 5 }, ctx, idle, 3);
    expect(final.speedMps).toBeGreaterThan(5);
    await annotate(`Coasting speed: ${final.speedMps} m/s`, 'measurement');
  });

  it('5. steering at rest changes heading without moving x or y on a descent', () => {
    const { initial, ctx } = fixture(-0.1);
    const final = run(initial, ctx, { ...idle, steer: 1 }, 1);
    expect(Math.abs(final.headingRad - initial.headingRad)).toBeGreaterThan(0.1);
    expectHeld(initial, final, `steering heading=${final.headingRad}`);
  });

  it('6. off-road 15 m from the road still slides down a 20 degree hillside', async ({
    annotate,
  }) => {
    const { initial, ctx } = fixture(0, 1, 0, 15);
    const groundElevM = (_x: number, y: number) => 2000 - y * Math.tan((20 * Math.PI) / 180);
    const offRoadCtx = { ...ctx, offRoad: { groundElevM } };
    let current = initial;
    for (let i = 0; i < 120; i++) {
      const result = stepSteerRide(current, idle, offRoadCtx);
      expect(result.surface).toBe('offroad');
      current = result.state;
    }
    expect(current.speedMps).toBeGreaterThan(0.5);
    expect(groundElevM(current.x, current.y)).toBeLessThan(groundElevM(initial.x, initial.y));
    await annotate(`Off-road speed: ${current.speedMps} m/s`, 'measurement');
  });
});
