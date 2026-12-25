import { describe, expect, it } from 'vitest';
import { obstacleDistanceM, standUpSpot } from '../index.ts';
import type { StandingVehicle } from '../index.ts';
import { straight } from './fixtures.ts';

const at = (distM: number, dir: 1 | -1 = 1) => ({ segmentId: 'thang', distM, dir });
const coach = (x: number, y: number): StandingVehicle => ({
  pose: { x, y, headingRad: 0 },
  halfWidthM: 1.2,
  halfLengthM: 4.5,
});
const gapM = ({ pose, ...size }: StandingVehicle, x: number, y: number) =>
  obstacleDistanceM({ shape: 'box', kind: 'rock', ...pose, ...size }, x, y);

describe('standUpSpot', () => {
  it('is right here, in the own lane, when only the other lane is taken', () => {
    expect(standUpSpot(straight, at(500), [coach(-1.6, 503)], [])).toEqual({
      ...at(500),
      lateralM: 1.6,
    });
    expect(standUpSpot(straight, at(500, -1), [coach(1.6, 503)], [])).toEqual({
      ...at(500, -1),
      lateralM: 1.6,
    });
  });

  it('steps back from a vehicle in the own lane', () => {
    for (const dir of [1, -1] as const) {
      const ahead = coach(dir * 1.6, 500 + dir * 4);
      const spot = standUpSpot(straight, at(500, dir), [ahead], []);
      expect((spot.distM - 500) * dir).toBeLessThan(0);
      expect((spot.distM - 500) * dir).toBeGreaterThan(-5);
      expect(gapM(ahead, dir * 1.6, spot.distM)).toBeGreaterThanOrEqual(1.3);
    }
  });

  it('goes to the other end of a queue when there is no room behind', () => {
    const queue = [470, 480, 490, 500].map((y) => coach(1.6, y));
    const spot = standUpSpot(straight, at(501), queue, []);
    expect(spot.distM).toBeGreaterThan(505);
    for (const vehicle of queue) expect(gapM(vehicle, 1.6, spot.distM)).toBeGreaterThanOrEqual(1.3);
  });

  it('keeps out of the way of a herd on this road only', () => {
    const spot = standUpSpot(straight, at(500), [], [{ segmentId: 'thang', distM: 501 }]);
    expect(Math.abs(spot.distM - 501)).toBeGreaterThan(4);
    const elsewhere = [{ segmentId: 'khac', distM: 500 }];
    expect(standUpSpot(straight, at(500), [], elsewhere).distM).toBe(500);
  });

  it('stays on the road at its very end, and stands somewhere on a full one', () => {
    expect(standUpSpot(straight, at(3000), [], []).distM).toBe(2999);
    const jam = Array.from({ length: 40 }, (_, i) => coach(1.6, 340 + i * 8));
    expect(standUpSpot(straight, at(500), jam, []).distM).toBe(500);
    expect(() => standUpSpot(straight, { ...at(1), segmentId: 'mat' }, [], [])).toThrow(RangeError);
  });
});
