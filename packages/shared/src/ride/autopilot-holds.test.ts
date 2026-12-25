import { describe, expect, it } from 'vitest';

import { parseRoadNetwork, type NetworkSegment, type RoadNetwork } from '../network/schema.ts';
import {
  AUTOPILOT_CRUISE_MPS,
  autopilotCommand,
  autopilotTargetSpeed,
  type AutopilotContext,
} from './autopilot.ts';
import { SPEED_SCALE, type MotorbikeParams } from './motorbike.ts';
import { initSteerRide, stepSteerRide, type SteerRideState } from './steer-ride.ts';

// Same physical values as content's defaultMotorbike; shared cannot depend on content.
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
const CRUISE = AUTOPILOT_CRUISE_MPS;
const HALF_WIDTH = 2.9;

function segment(id = 'main', startY = 0): NetworkSegment {
  return {
    id,
    name: id,
    lengthM: 2000,
    stops: [],
    points: [0, 2000].map((distM) => ({
      x: 0,
      y: startY + distM,
      distM,
      elevM: 100,
      lat: 0,
      lon: 0,
    })),
  };
}
function network(connected = false): RoadNetwork {
  return parseRoadNetwork({
    schemaVersion: 1,
    id: 'autopilot-test',
    name: 'Autopilot test road',
    attribution: ['Synthetic test data'],
    generatedAt: '2026-12-05T00:00:00Z',
    origin: { lat: 0, lon: 0 },
    segments: connected ? [segment(), segment('next', 2000)] : [segment()],
    junctions: connected
      ? [
          {
            id: 'join',
            attachments: [
              { segmentId: 'main', distM: 2000 },
              { segmentId: 'next', distM: 0 },
            ],
          },
        ]
      : [],
  });
}
const road = network();
function context(overrides: Partial<AutopilotContext> = {}): AutopilotContext {
  return {
    network: road,
    params,
    roadHalfWidthM: HALF_WIDTH,
    gradeAt: () => 0,
    curvatureAt: () => 0,
    stops: [],
    skipStopIds: new Set<string>(),
    laneOffsetM: 1,
    ...overrides,
  };
}
function state(overrides: Partial<SteerRideState> = {}, net = road): SteerRideState {
  const base = initSteerRide(net, {
    segmentId: 'main',
    distM: 600,
    dir: 1,
    lateralM: 1,
    speedMps: 8,
    leanRad: 0,
    odometerM: 0,
    ...overrides,
  });
  return { ...base, ...overrides };
}

const DT_S = 1 / 30;
/** Rides on with fresh surroundings every frame. */
function ride(
  start: SteerRideState,
  seconds: number,
  around: (state: SteerRideState, timeS: number) => Partial<AutopilotContext>,
  net = road,
) {
  let at = start;
  const track: SteerRideState[] = [];
  for (let i = 0; i < seconds / DT_S; i++) {
    const { input } = autopilotCommand(at, context({ network: net, ...around(at, i * DT_S) }));
    at = stepSteerRide(at, input, {
      network: net,
      dtS: DT_S,
      gradeAt: () => 0,
      curvatureAt: () => 0,
      roadHalfWidthM: HALF_WIDTH,
      params,
      assist: 0,
    }).state;
    track.push(at);
  }
  return track;
}
const last = (track: SteerRideState[]): SteerRideState => {
  const end = track.at(-1);
  if (!end) throw new Error('Empty ride');
  return end;
};

describe('autopilot waits for others', () => {
  const herd = { segmentId: 'main', distM: 800, speedMps: 0 };

  it('stops at the line when a herd sets off 90 m ahead at full speed, then rides on', () => {
    const start = state({ distM: 710, speedMps: CRUISE });
    const waiting = ride(start, 30, () => ({ holds: [herd] }));
    for (const { distM } of waiting) expect(distM).toBeLessThan(803);
    expect(last(waiting).speedMps).toBeLessThan(0.2);
    expect(last(waiting).distM).toBeGreaterThan(785);
    expect(last(ride(last(waiting), 20, () => ({ holds: [] }))).distM).toBeGreaterThan(900);
  });

  it('keeps waiting after rolling a little over the line, but forgets what is behind', () => {
    const target = (distM: number, over: Partial<AutopilotContext> = {}) =>
      autopilotTargetSpeed(state({ distM }), context({ holds: [herd], ...over }));
    expect(target(803)).toBe(0);
    expect(target(820)).toBeCloseTo(CRUISE, 6);
    expect(target(500)).toBeCloseTo(CRUISE, 6);
    expect(target(780)).toBeLessThan(CRUISE / 2);
  });

  it('looks through a junction, and ignores roads it will not take', () => {
    const net = network(true);
    const from = state({ distM: 1970 }, net);
    const target = (segmentId: string) =>
      autopilotTargetSpeed(
        from,
        context({ network: net, holds: [{ segmentId, distM: 10, speedMps: 0 }] }),
      );
    expect(target('next')).toBeLessThan(CRUISE * 0.7);
    expect(target('main')).toBeCloseTo(CRUISE, 6);
  });

  it('follows a slow vehicle at its pace without ever touching it', () => {
    // The line moves with the vehicle; its speed is in real road metres per second.
    const lineAt = (timeS: number) => 700 + 7 * timeS;
    const track = ride(state({ distM: 600, speedMps: CRUISE }), 60, (_, timeS) => ({
      holds: [{ segmentId: 'main', distM: lineAt(timeS), speedMps: 7 }],
    }));
    for (const [i, { distM }] of track.entries())
      expect(distM).toBeLessThan(lineAt((i + 1) * DT_S) + 3);
    expect(last(track).speedMps * SPEED_SCALE).toBeCloseTo(7, 0);
    expect(lineAt(60) - last(track).distM).toBeLessThan(25);
  });

  it('does not mistake waiting for arriving at a stop further on', () => {
    const stops = [{ id: 'quan', distM: 830 }];
    const held = state({ distM: 799, speedMps: 0 });
    expect(autopilotCommand(held, context({ stops, holds: [herd] })).arrived).toBeNull();
    expect(autopilotCommand(held, context({ stops })).arrived).toEqual({
      kind: 'stop',
      stopId: 'quan',
    });
    // A stop before the herd is still reached.
    const near = [{ id: 'quan', distM: 798 }];
    expect(autopilotCommand(held, context({ stops: near, holds: [herd] })).arrived).toEqual({
      kind: 'stop',
      stopId: 'quan',
    });
  });

  it('rejects a broken hold', () => {
    const holds = [{ ...herd, distM: NaN }];
    expect(() => autopilotTargetSpeed(state(), context({ holds }))).toThrow(RangeError);
  });
});

describe('autopilot meets oncoming vehicles', () => {
  it('keeps right in time for a vehicle, then returns to the chosen lane', () => {
    for (const laneOffsetM of [-2, 0]) {
      const track = ride(
        state({ distM: 200, lateralM: laneOffsetM, speedMps: CRUISE }),
        14,
        (at) => {
          const gapM = 160 - (at.distM - 200);
          return { laneOffsetM, ...(gapM > 0 ? { oncomingM: gapM } : {}) };
        },
      );
      for (const at of track) {
        const leftM = 160 - (at.distM - 200);
        if (leftM > -6 && leftM < 12) expect(at.lateralM).toBeGreaterThan(1.1);
        expect(at.lateralM).toBeLessThan(HALF_WIDTH);
      }
      expect(last(track).lateralM).toBeCloseTo(laneOffsetM, 0);
    }
  });

  it('stays where it is when already on the right', () => {
    const track = ride(state({ distM: 200, lateralM: 2.2, speedMps: CRUISE }), 5, () => ({
      laneOffsetM: 2.2,
      oncomingM: 60,
    }));
    for (const { lateralM } of track) expect(lateralM).toBeCloseTo(2.2, 1);
  });
});
