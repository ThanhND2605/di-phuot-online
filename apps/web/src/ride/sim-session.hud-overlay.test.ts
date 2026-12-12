import { afterEach, expect, it } from 'vitest';
import {
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
} from '@phuot/content';
import { initSteerRide } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

function setup() {
  const ride = initSteerRide(haGiangNetwork, {
    segmentId: haGiangRoute.id,
    distM: 500,
    dir: 1,
    odometerM: 0,
    lateralM: 0,
    speedMps: 5,
    leanRad: 0,
  });
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('seed=1&skipPrep=1&weather=clear'),
    ride,
    { economy, haGiangPois: { ...haGiangPois, pois: [] }, network: haGiangNetwork },
    haGiangRoute,
    { write: () => true },
  );
  return { ride, session };
}
afterEach(() => useGameStore.setState(null, true));

it.each(['menu', 'map'] as const)(
  '%s freezes motion, resources and clock and releases control',
  (id) => {
    const { ride, session } = setup();
    session.toggleAutopilot();
    expect(session.autopilotOn).toBe(true);
    const activity = session.groupActivity;
    session.setHudOverlay(id, true);
    expect(session.paused).toBe(true);
    expect(session.pausedExceptHudOverlay).toBe(false);
    expect(ride.speedMps).toBe(0);
    expect(session.groupActivity).toEqual(activity);
    expect(useGameStore.getState()).toMatchObject({
      speedKmh: 0,
      autopilotOn: false,
      autopilotOffReason: 'paused',
    });
    const before = structuredClone(session.state);
    const distM = ride.distM;
    // Exercise commit's own pause guard even if a caller supplies a physics step.
    for (let i = 0; i < 200; i++) {
      session.commit(ride, { ...ride, distM: ride.distM + 1, speedMps: 5 }, 0.05, 0, 0);
    }
    expect(ride.distM).toBe(distM);
    expect(session.state).toEqual(before);
    session.setHudOverlay(id, false);
    expect(session.paused).toBe(false);
    expect(session.autopilotOn).toBe(false);
    session.commit(ride, { ...ride, distM: distM + 1, speedMps: 2 }, 0.05, 0, 0);
    expect(session.state.clockMin).toBeGreaterThan(before.clockMin);
  },
);

it('tracks overlapping overlays idempotently and publishes only changes', () => {
  const { session } = setup();
  session.setHudOverlay('menu', true);
  const snapshot = useGameStore.getState();
  session.setHudOverlay('menu', true);
  expect(useGameStore.getState()).toBe(snapshot);
  session.setHudOverlay('map', true);
  session.setHudOverlay('menu', false);
  session.setHudOverlay('menu', false);
  expect(session.paused).toBe(true);
  session.setHudOverlay('map', false);
  session.setHudOverlay('map', false);
  expect(session.paused).toBe(false);
});

it.each(['menu', 'map'] as const)('%s cannot clear a backpack pause', (id) => {
  const { session } = setup();
  session.toggleBackpack();
  session.setHudOverlay(id, true);
  session.setHudOverlay(id, false);
  expect(session.backpack).toBe(true);
  expect(session.pausedExceptHudOverlay).toBe(true);
  expect(session.paused).toBe(true);
  session.toggleBackpack();
  expect(session.paused).toBe(false);
});
