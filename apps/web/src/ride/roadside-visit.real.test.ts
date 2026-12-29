import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  defaultMotorbike,
  difficulties,
  economy,
  eventRatePerKm,
  haGiangNetwork,
  haGiangPois,
  haGiangRoadsideEvents,
  haGiangRoute,
  laneAssist,
} from '@phuot/content';
import {
  AUTOPILOT_STOP_WINDOW_M,
  initSteerRide,
  RIDE_ROAD_HALF_WIDTH_M,
  routeFrameAt,
  stepSteerRide,
  type DifficultyId,
  type RoadsideEventSpot,
  type SteerRideContext,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

const DT_S = 0.05;
// Read before the hook below turns the random events off, which would leave these lists empty too.
const places = (
  [
    [1, 'hoa-dao'],
    [2, 'lua-chin'],
    [3, 'tam-giac-mach'],
  ] as const
).flatMap(([seed, seasonId]) => haGiangRoadsideEvents({ seed, seasonId, difficultyId: 'real' }));
const rates = { ...eventRatePerKm };
beforeEach(() => {
  for (const id of Object.keys(eventRatePerKm) as DifficultyId[]) eventRatePerKm[id] = 0;
});
afterEach(() => {
  Object.assign(eventRatePerKm, rates);
  useGameStore.setState(null, true);
});

/** Rides up to a real place on the real road with the autopilot, and visits it. */
function visit(spot: RoadsideEventSpot, dir: 1 | -1) {
  const road = haGiangNetwork.segments.find(({ id }) => id === spot.segmentId)!;
  let ride = initSteerRide(haGiangNetwork, {
    segmentId: spot.segmentId,
    distM: Math.min(road.lengthM - 1, Math.max(1, spot.distM - 450 * dir)),
    dir,
    lateralM: 1.4,
    speedMps: 8,
    leanRad: 0,
    odometerM: 0,
  });
  const session = new SimSession(
    defaultMotorbike,
    { ...difficulties, relaxed: { ...difficulties.relaxed, failuresEnabled: false } },
    new URLSearchParams('difficulty=relaxed&weather=clear&seed=1&skipPrep=1'),
    ride,
    {
      economy,
      haGiangPois,
      network: haGiangNetwork,
      roadsideEvents: () => [spot],
    },
    haGiangRoute,
    { write: () => true },
  );
  const ctx: SteerRideContext = {
    network: haGiangNetwork,
    params: session.params,
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    dtS: DT_S,
    assist: laneAssist.relaxed,
    gradeAt: (segment, at) => routeFrameAt(segment.points, at).grade,
    curvatureAt: (segment, at) => routeFrameAt(segment.points, at).curvaturePerM,
  };
  session.toggleAutopilot();
  let pressed = false;
  for (let i = 0; i < 120 / DT_S && !session.event; i++) {
    ctx.params = session.params;
    const command = session.steering({ throttle: 0, brake: 0, steer: 0 });
    const { state } = stepSteerRide(ride, command, ctx);
    session.commit(ride, state, DT_S, ctx.gradeAt(road, state.distM) * dir, 0);
    ride = state;
    if (!pressed && useGameStore.getState()?.nearbyEvent) {
      pressed = true;
      session.visitEvent();
    }
  }
  return { event: session.event?.id, offM: Math.abs(ride.distM - spot.distM), pressed };
}

it('the bike comes to a stop at real places, uphill, downhill and in bends', () => {
  const offM: number[] = [];
  for (const spot of places)
    for (const dir of [1, -1] as const) {
      const result = visit(spot, dir);
      const label = `${spot.id} ${dir}`;
      expect(result, label).toMatchObject({ pressed: true, event: spot.eventId });
      expect(result.offM, label).toBeLessThanOrEqual(AUTOPILOT_STOP_WINDOW_M);
      offM.push(result.offM);
    }
  expect(offM.length).toBeGreaterThan(20);
  // Nearly always right in front of it.
  offM.sort((a, b) => a - b);
  expect(offM[Math.floor(offM.length * 0.9)]).toBeLessThanOrEqual(15);
}, 120_000);
