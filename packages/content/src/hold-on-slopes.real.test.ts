import { expect, it } from 'vitest';
import {
  advance,
  applyRideLimits,
  autopilotCommand,
  createGuardRailLookup,
  createInitialState,
  junctionAhead,
  pathAhead,
  preferSameSegment,
  RIDE_ROAD_HALF_WIDTH_M,
  rideLimits,
  routeFrameAt,
  startRide,
  stepSteerRide,
  type AutopilotContext,
  type Dir,
  type NetworkSegment,
  type SteerRideContext,
  type SteerRideState,
} from '@phuot/shared';

import { bikes } from './bikes.ts';
import { difficulties } from './difficulty.ts';
import { haGiangGuardRails } from './guardrails.ts';
import { haGiangNetwork } from './network.ts';

// The integrator accepts 0.1 s (MAX_STEP_S); 30 steps per waiting sample keeps
// the full real-network sweep inexpensive, without skipping simulation time.
const DT = 0.1;
const idle = { throttle: 0, brake: 0, steer: 0 };
const dirs: readonly Dir[] = [1, -1];
const positionFields = ['x', 'y', 'distM', 'lateralM', 'odometerM'] as const;
const defaultBike = bikes.find((bike) => bike.id === 'wave');
if (defaultBike === undefined) throw new Error('Missing default wave bike');
const freshParams = defaultBike.params;
const guardRail = createGuardRailLookup(haGiangGuardRails);

// There is no effectiveParams symbol in this checkout. The actual shared path is
// sim/body.ts: rideLimits, FADED_BRAKE_FACTOR = 0.5 (the sole reduced brakeMul),
// then ride/sim-bridge.ts: applyRideLimits multiplies the original brakeDecelMps2.
// Derive that value through the public API, as SimSession.refreshParams does.
const fadedState = createInitialState(difficulties.phuot, 40, 1);
fadedState.faults = ['brakeFade'];
const fadedLimits = rideLimits(fadedState);
const wornParams = applyRideLimits(freshParams, fadedLimits);

function rideContext(params = freshParams): SteerRideContext {
  return {
    network: haGiangNetwork,
    params,
    dtS: DT,
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    assist: 0,
    gradeAt: (road, distM) => routeFrameAt(road.points, distM).grade,
    curvatureAt: (road, distM) => routeFrameAt(road.points, distM).curvaturePerM,
    guardRail,
    // Same observable road-departure setup as autopilot.real/road-end.real.
    offRoad: { groundElevM: () => 100 },
  };
}
function autoContext(ride: SteerRideContext, road: NetworkSegment): AutopilotContext {
  return { ...ride, stops: road.stops, skipStopIds: new Set(), laneOffsetM: 1.6 };
}
interface Site {
  road: NetworkSegment;
  distM: number;
  dir: Dir;
  grade: number;
}
function start(site: Site): SteerRideState {
  return startRide(haGiangNetwork, { segmentId: site.road.id, distM: site.distM, dir: site.dir });
}
function label(site: Site) {
  return `${site.road.id}@${site.distM} dir=${site.dir} grade=${site.grade}`;
}

// Includes the exact endpoint as well as every 100 m grid position.
function samples(lengthM: number, spacingM: number): number[] {
  const values = Array.from({ length: Math.floor(lengthM / spacingM) + 1 }, (_, i) => i * spacingM);
  if (values.at(-1) !== lengthM) values.push(lengthM);
  return values;
}

const allStops = haGiangNetwork.segments.flatMap((road) =>
  road.stops.map((stop) => ({ segmentId: road.id, distM: stop.distM })),
);
function clearAhead(site: Site): boolean {
  const pos = { segmentId: site.road.id, distM: site.distM, dir: site.dir };
  const ahead = advance(haGiangNetwork, pos, 300, preferSameSegment(site.road.id));
  if (ahead.blocked) return false;
  const road = haGiangNetwork.segments.find((entry) => entry.id === ahead.pos.segmentId);
  if (road === undefined) throw new Error(`Missing ahead road ${ahead.pos.segmentId}`);
  const endpoint = ahead.pos.dir === 1 ? road.lengthM : 0;
  if (ahead.pos.distM === endpoint && junctionAhead(haGiangNetwork, ahead.pos, 0) === null)
    return false;
  return !allStops.some(
    (stop) => pathAhead(haGiangNetwork, pos, stop, { reachM: 300, pastM: 0 }) !== null,
  );
}

function steepestSites(): Site[] {
  const candidates: Site[] = [];
  for (const road of haGiangNetwork.segments) {
    // Ten-metre search grid, with directed grades from actual elevation data.
    for (const distM of samples(road.lengthM, 10)) {
      const forwardGrade = routeFrameAt(road.points, distM).grade;
      for (const dir of dirs) {
        const grade = forwardGrade * dir;
        if (grade < 0) candidates.push({ road, distM, dir, grade });
      }
    }
  }
  candidates.sort(
    (a, b) => a.grade - b.grade || a.road.id.localeCompare(b.road.id) || a.distM - b.distM,
  );
  const selected: Site[] = [];
  for (const candidate of candidates) {
    if (
      selected.some(
        (site) =>
          site.road.id === candidate.road.id &&
          site.dir === candidate.dir &&
          Math.abs(site.distM - candidate.distM) < 200,
      )
    )
      continue;
    if (!clearAhead(candidate)) continue;
    selected.push(candidate);
    if (selected.length === 40) break;
  }
  return selected;
}

it('7. every real segment holds at 100 m intervals in both directions for 3 s', async ({
  annotate,
}) => {
  const ctx = rideContext();
  const failures: object[] = [];
  let checked = 0;
  let maxDisplacementM = 0;
  for (const road of haGiangNetwork.segments) {
    // The very ends belong to two roads at once, and the bike may be counted on either.
    for (const distM of samples(road.lengthM, 100).slice(1, -1)) {
      for (const dir of dirs) {
        const placed = startRide(haGiangNetwork, { segmentId: road.id, distM, dir });
        // The first step measures the same spot again along the smoothed road, which moves distM by
        // millimetres. Where the bike stands in the world must not change at all.
        const settled = stepSteerRide(placed, idle, ctx).state;
        const initial = { ...settled, x: placed.x, y: placed.y, odometerM: placed.odometerM };
        let current = settled;
        let maxErrorM = Math.hypot(settled.x - placed.x, settled.y - placed.y);
        let maxSpeedMps = 0;
        let changedRoute = false;
        for (let i = 0; i < 30; i++) {
          current = stepSteerRide(current, idle, ctx).state;
          for (const key of positionFields) {
            maxErrorM = Math.max(maxErrorM, Math.abs(current[key] - initial[key]));
          }
          maxSpeedMps = Math.max(maxSpeedMps, current.speedMps);
          changedRoute ||= current.segmentId !== initial.segmentId || current.dir !== initial.dir;
        }
        checked++;
        maxDisplacementM = Math.max(
          maxDisplacementM,
          Math.hypot(current.x - initial.x, current.y - initial.y),
        );
        if (maxErrorM > 1e-9 || maxSpeedMps !== 0 || changedRoute) {
          failures.push({
            segmentId: road.id,
            distM,
            dir,
            grade: ctx.gradeAt(road, distM) * dir,
            maxErrorM,
            maxSpeedMps,
            changedRoute,
            delta: Object.fromEntries(
              positionFields.map((key) => [key, current[key] - initial[key]]),
            ),
          });
        }
      }
    }
  }
  await annotate(
    JSON.stringify({ checked, failures: failures.length, maxDisplacementM }),
    'sweep measurements',
  );
  expect(checked).toBeGreaterThan(6000);
  // A few are enough to see what is wrong; thousands would bury it.
  expect({ count: failures.length, first: failures.slice(0, 5) }).toEqual({ count: 0, first: [] });
}, 20_000);

it('8. autopilot launches over 20 m in 20 s at the 40 steepest separated clear descents with fresh/worn brakes', async ({
  annotate,
}) => {
  expect(fadedLimits.brakeMul).toBe(0.5);
  expect(freshParams.brakeDecelMps2).toBe(5);
  expect(wornParams.brakeDecelMps2).toBe(2.5);
  const sites = steepestSites();
  expect(sites).toHaveLength(40);
  const measurements: object[] = [];
  const failures: object[] = [];
  for (const [brakes, params] of [
    ['fresh', freshParams],
    ['worn', wornParams],
  ] as const) {
    const ride = rideContext(params);
    for (const site of sites) {
      const auto = autoContext(ride, site.road);
      const initial = start(site);
      let current = initial;
      let arrived: ReturnType<typeof autopilotCommand>['arrived'] = null;
      let zeroThrottleSteps = 0;
      for (let i = 0; i < 200; i++) {
        const command = autopilotCommand(current, auto);
        if (command.input.throttle === 0) zeroThrottleSteps++;
        arrived = command.arrived;
        current = stepSteerRide(current, command.input, ride).state;
      }
      const travelledM = current.odometerM - initial.odometerM;
      const measurement = {
        site: label(site),
        brakes,
        travelledM,
        speedMps: current.speedMps,
        zeroThrottleSteps,
        arrived,
      };
      measurements.push(measurement);
      if (!(travelledM > 20)) failures.push(measurement);
    }
  }
  await annotate(JSON.stringify(measurements), 'launch measurements');
  expect(measurements).toHaveLength(80);
  expect(failures).toEqual([]);
}, 20_000);

function downhillStop(): Site {
  let best: Site | undefined;
  // Require at least 10% descent throughout the approach, not just at its endpoint.
  for (const road of haGiangNetwork.segments) {
    for (const dir of dirs) {
      for (const distM of samples(road.lengthM, 10)) {
        if (distM - 60 * dir < 0 || distM - 60 * dir > road.lengthM) continue;
        const grades = Array.from(
          { length: 13 },
          (_, i) => routeFrameAt(road.points, distM - i * 5 * dir).grade * dir,
        );
        const grade = Math.max(...grades);
        // Steeper than 20% is bad elevation data, where worn brakes cannot stop any bike.
        if (Math.min(...grades) < -0.2) continue;
        if (grade <= -0.1 && (best === undefined || grade < best.grade))
          best = { road, distM, dir, grade };
      }
    }
  }
  if (best === undefined) throw new Error('No real 60 m approach descending at least 10%');
  return best;
}

it('9. autopilot arrives from rest 0.5/1/2/3/5/10/41/45/60 m before a real downhill stop within 60 s', async ({
  annotate,
}) => {
  const stop = downhillStop();
  expect(stop.grade).toBeLessThanOrEqual(-0.1);
  const failures: object[] = [];
  const measurements: object[] = [];
  const cases = [freshParams, wornParams].flatMap((params) =>
    [0.5, 1, 2, 3, 5, 10, 41, 45, 60].map((distanceM) => ({ params, distanceM })),
  );
  for (const { params, distanceM } of cases) {
    const ride = rideContext(params);
    const auto: AutopilotContext = {
      ...autoContext(ride, stop.road),
      stops: [{ id: 'hold-acceptance-stop', distM: stop.distM }],
    };
    let current = start({ ...stop, distM: stop.distM - distanceM * stop.dir });
    let arrived: ReturnType<typeof autopilotCommand>['arrived'] = null;
    let stallS = 0;
    let maxStallS = 0;
    let seconds = 0;
    for (let i = 0; i <= 600; i++) {
      const command = autopilotCommand(current, auto);
      arrived = command.arrived;
      if (arrived !== null || i === 600) break;
      const next = stepSteerRide(current, command.input, ride).state;
      const movedM = Math.hypot(next.x - current.x, next.y - current.y);
      stallS = movedM <= 1e-9 && command.waitingFor === null ? stallS + DT : 0;
      maxStallS = Math.max(maxStallS, stallS);
      current = next;
      seconds = (i + 1) * DT;
    }
    const measurement = {
      stop: label(stop),
      brakeDecelMps2: params.brakeDecelMps2,
      distanceM,
      seconds,
      arrived,
      remainingM: Math.abs(stop.distM - current.distM),
      speedMps: current.speedMps,
      maxStallS,
    };
    measurements.push(measurement);
    if (
      arrived?.kind !== 'stop' ||
      arrived.stopId !== 'hold-acceptance-stop' ||
      current.speedMps >= 0.5 ||
      Math.abs(stop.distM - current.distM) > 40 ||
      maxStallS >= 3
    )
      failures.push(measurement);
  }
  await annotate(JSON.stringify(measurements), 'arrival measurements');
  expect(measurements).toHaveLength(18);
  expect(failures).toEqual([]);
}, 20_000);

it('10. an autopilot at rest gives gas everywhere unless it has arrived, for only gas lets go of the brake', () => {
  const stuck: string[] = [];
  let checked = 0;
  for (const params of [freshParams, wornParams]) {
    const ride = rideContext(params);
    for (const road of haGiangNetwork.segments) {
      const auto = autoContext(ride, road);
      for (const distM of samples(road.lengthM, 50)) {
        for (const dir of dirs) {
          const { input, arrived } = autopilotCommand(
            startRide(haGiangNetwork, { segmentId: road.id, distM, dir }),
            auto,
          );
          checked++;
          if (arrived === null && input.throttle === 0)
            stuck.push(`${road.id}@${distM} dir=${dir}`);
        }
      }
    }
  }
  expect(checked).toBeGreaterThan(20_000);
  expect(stuck).toEqual([]);
}, 20_000);
