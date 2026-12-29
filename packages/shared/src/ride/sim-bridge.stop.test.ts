import { expect, it } from 'vitest';
import { simInputFromRide } from './sim-bridge.ts';

const args = {
  prevDistM: 100,
  nextDistM: 100.4,
  realDtS: 0.05,
  speedMps: 0,
  grade: 0,
  brake: 0,
  roadRoughness: 0,
  raining: false,
  hasRaincoat: false,
  loadKg: 0,
};

it('still counts the step in which something stopped the bike as riding', () => {
  expect(simInputFromRide(args)).toMatchObject({ activity: 'riding', speedKmh: 0 });
  expect(simInputFromRide(args).distanceM).toBeCloseTo(0.4, 9);
  // Standing still, or pushed back, is not riding.
  expect(simInputFromRide({ ...args, nextDistM: 100 }).activity).toBe('idle');
  expect(simInputFromRide({ ...args, nextDistM: 99 }).activity).toBe('idle');
});
