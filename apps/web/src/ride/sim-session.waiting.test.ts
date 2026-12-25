import { afterEach, expect, it, vi } from 'vitest';
import {
  cutscenes,
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  rentalPoints,
} from '@phuot/content';
import {
  autopilotSurroundings,
  initSteerRide,
  RIDE_ROAD_HALF_WIDTH_M,
  routeFrameAt,
  stepSteerRide,
  type AutopilotSurroundings,
  type TandemState,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

const HERD_M = 5_100;

function setup(distM: number) {
  let ride = initSteerRide(haGiangNetwork, {
    segmentId: 'ha-giang',
    distM,
    dir: 1,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
    odometerM: 0,
  });
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('difficulty=phuot&weather=clear&seed=1'),
    ride,
    { economy, haGiangPois: { ...haGiangPois, pois: [] }, network: haGiangNetwork, cutscenes },
    haGiangRoute,
    { write: () => true },
  );
  const tick = (times: number) => {
    for (let i = 0; i < times; i++) {
      const command = session.steering({ throttle: 0, brake: 0, steer: 0 });
      const { state } = stepSteerRide(ride, command, {
        network: haGiangNetwork,
        params: session.params,
        roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
        dtS: 0.05,
        assist: 0,
        gradeAt: (road, at) => routeFrameAt(road.points, at).grade,
        curvatureAt: (road, at) => routeFrameAt(road.points, at).curvaturePerM,
      });
      session.commit(ride, state, 0.05, 0, 0);
      ride = state;
    }
  };
  return {
    session,
    tick,
    get ride() {
      return ride;
    },
  };
}
const waiting = () => useGameStore.getState()?.autopilotWaiting;

afterEach(() => {
  useGameStore.setState(null, true);
});

it('waits for a herd with a notice that stays, then rides on', () => {
  const game = setup(HERD_M - 150);
  let herds = [{ segmentId: 'ha-giang', distM: HERD_M }];
  game.session.surroundings = (from, choose) =>
    autopilotSurroundings(haGiangNetwork, from, herds, [], choose);
  game.session.toggleAutopilot();
  expect(waiting()).toBe('');
  game.tick(600);
  expect(game.ride.speedMps).toBeLessThan(0.2);
  expect(HERD_M - game.ride.distM).toBeGreaterThan(8);
  expect(HERD_M - game.ride.distM).toBeLessThan(20);
  expect(game.session.autopilotOn).toBe(true);
  expect(waiting()).toBe('herd');
  // The notice makes no sense while a menu covers the road, or once the rider takes over.
  game.session.setHudOverlay('map', true);
  expect(waiting()).toBe('');
  game.session.setHudOverlay('map', false);
  game.session.toggleAutopilot();
  game.tick(10);
  expect(waiting()).toBe('herd');
  game.session.toggleAutopilot();
  expect(waiting()).toBe('');
  game.session.toggleAutopilot();
  herds = [];
  game.tick(200);
  expect(game.ride.distM).toBeGreaterThan(HERD_M);
  expect(waiting()).toBe('');
});

it('crawls behind a slow vehicle and says so', () => {
  const game = setup(5_000);
  let truckM = 5_060;
  game.session.surroundings = (from) =>
    autopilotSurroundings(
      haGiangNetwork,
      from,
      [],
      [{ at: { segmentId: 'ha-giang', distM: truckM, dir: 1 }, speedMps: 5, halfLengthM: 3 }],
    );
  game.session.toggleAutopilot();
  for (let i = 0; i < 800; i++) {
    truckM += 5 * 0.05;
    game.tick(1);
    expect(game.ride.distM).toBeLessThan(truckM - 3);
  }
  expect(waiting()).toBe('vehicle');
  expect(truckM - game.ride.distM).toBeLessThan(25);
});

it('makes the taxi of a stranded friend wait as well', () => {
  const rental = rentalPoints.find((point) => point.stopId === 'yen-minh')!;
  const game = setup(rental.distM - 1_000);
  const { session } = game;
  session.state.moneyVnd = 5_000_000;
  const at: { state: TandemState } = { state: { kind: 'stranded', status: 'walking' } };
  session.setTandem({ state: () => at.state, publishBikeState: vi.fn() });
  expect(session.callSupport().status).toBe('success');
  let around: AutopilotSurroundings = {
    holds: [{ segmentId: 'ha-giang', distM: rental.distM - 800, speedMps: 0, cause: 'herd' }],
  };
  session.surroundings = () => around;
  at.state = { kind: 'stranded', status: 'support-ride' };
  game.tick(800);
  expect(game.ride.speedMps).toBeLessThan(0.2);
  expect(Math.abs(game.ride.distM - (rental.distM - 800))).toBeLessThan(4);
  expect(waiting()).toBe('herd');
  around = { holds: [], oncomingM: 60 };
  game.tick(200);
  expect(game.ride.distM).toBeGreaterThan(rental.distM - 750);
  // Keeps right while somebody comes the other way.
  expect(game.ride.lateralM).toBeGreaterThan(1.2);
  expect(waiting()).toBe('');
});
