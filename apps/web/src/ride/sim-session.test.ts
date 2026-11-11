import { afterEach, expect, it } from 'vitest';
import { defaultMotorbike, difficulties, economy, items } from '@phuot/content';
import { packTotals } from '@phuot/shared';
import type { Inventory, RideState, Route } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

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

it.each([
  { inventory: {}, weightKg: 0, result: 'success', arrivedM: 10_000 },
  {
    inventory: { water: 4, 'fuel-can': 3, 'tool-kit': 2, 'warm-jacket': 1, camera: 1 },
    weightKg: 15,
    result: 'insufficientFuel',
    arrivedM: 0,
  },
] satisfies { inventory: Inventory; weightKg: number; result: string; arrivedM: number }[])(
  'fastTravel with $weightKg kg and fuel between the empty/loaded thresholds returns $result',
  ({ inventory, weightKg, result, arrivedM }) => {
    const ride: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
    const session = new SimSession(
      defaultMotorbike,
      { ...difficulties, phuot: { ...difficulties.phuot, failuresEnabled: false } },
      // Flat 10 km at 40 km/h needs 0.27 L empty and 0.29025 L with 15 kg.
      new URLSearchParams('seed=1&fuel=0.28'),
      ride,
      {
        economy,
        haGiangPois: {
          schemaVersion: 1,
          routeId: route.id,
          generatedAt: route.generatedAt,
          attribution: route.attribution,
          pois: [],
        },
      },
      route,
    );
    session.inventory = inventory;
    expect(packTotals(session.inventory, items).weightKg).toBeCloseTo(weightKg, 10);
    session.openMenu(route.stops[0]!);
    expect(session.menu).toBe(route.stops[0]);
    const before = structuredClone(session.state);
    expect(session.fastTravel()).toBe(result);
    expect(ride.distM).toBe(arrivedM);
    if (result === 'insufficientFuel') {
      expect(session.state).toEqual(before);
      expect(session.menu).toBe(route.stops[0]);
    } else {
      expect(session.state.fuelL).toBeCloseTo(0.01, 10);
      expect(session.menu).toBeUndefined();
    }
  },
);
