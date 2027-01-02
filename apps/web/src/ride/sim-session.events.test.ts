// Fast travel must feed the travelled distance and breakdowns to the event scheduler (T10 review).
import { afterEach, expect, it } from 'vitest';
import { defaultMotorbike, difficulties, economy } from '@phuot/content';
import type { RideState, Route } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';
import { eventRatePerKm } from '@phuot/content';

const route: Route = {
  schemaVersion: 1,
  id: 'flat-route',
  name: 'Flat 10 km',
  attribution: ['test'],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  lengthM: 10_000,
  points: [0, 10_000].map((distM) => ({ distM, x: distM, y: 0, elevM: 0, lat: 0, lon: 0 })),
  stops: [0, 10_000].map((distM) => ({
    id: `stop-${distM}`,
    name: `Stop ${distM}`,
    kind: 'rest',
    distM,
    lat: 0,
    lon: 0,
    offsetM: 0,
  })),
};

afterEach(() => useGameStore.setState(null, true));

it('fastTravel interrupted by a breakdown immediately opens the matching fault event', () => {
  const ride: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
  const session = new SimSession(
    defaultMotorbike,
    { ...difficulties, phuot: { ...difficulties.phuot, failureMul: 1_000_000 } },
    new URLSearchParams('seed=1'),
    ride,
    {
      economy,
      haGiangPois: { ...route, routeId: route.id, pois: [] },
    },
    route,
  );
  session.openMenu(route.stops[0]!);
  expect(session.fastTravel()).toBe('interrupted');
  expect(ride.distM).toBeGreaterThan(0);
  expect(ride.distM).toBeLessThan(route.lengthM);
  const breakdown = useGameStore
    .getState()!
    .recentEvents.find(({ event }) => event.type === 'breakdown')?.event;
  expect(breakdown).toEqual({ type: 'breakdown', fault: 'flatTyre' });
  expect(session.event?.trigger).toEqual({ kind: 'fault', fault: 'flatTyre' });
  expect(useGameStore.getState()!.event).toBe(session.event);
  expect(session.menu).toBeUndefined();
  expect(session.paused).toBe(true);
});

it('fastTravel schedules a random event across the travelled distance at a high rate', () => {
  const originalRate = eventRatePerKm.phuot;
  eventRatePerKm.phuot = 1;
  try {
    const ride: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
    const session = new SimSession(
      defaultMotorbike,
      { ...difficulties, phuot: { ...difficulties.phuot, failuresEnabled: false } },
      // Without a season the calendar decides which events can be drawn.
      new URLSearchParams('seed=1&season=hoa-cai'),
      ride,
      {
        economy,
        haGiangPois: { ...route, routeId: route.id, pois: [] },
      },
      route,
    );
    session.openMenu(route.stops[0]!);
    expect(session.fastTravel()).toBe('success');
    expect(ride.distM).toBe(route.lengthM);
    expect(session.event?.trigger.kind).toBe('random');
    expect(session.eventState.lastEventM).toBe(ride.distM);
    expect(useGameStore.getState()!.event).toBe(session.event);
    expect(session.menu).toBeUndefined();
    expect(session.paused).toBe(true);
  } finally {
    eventRatePerKm.phuot = originalRate;
  }
});
