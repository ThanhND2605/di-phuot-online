import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SPEED_SCALE } from '../ride/motorbike.ts';
import type { RoadsideEventSpot } from './roadside.ts';
import { roadsideVisitAt } from './visit.ts';
import type { VisitRider } from './visit.ts';

const spot = (distM: number, segmentId = 'main'): RoadsideEventSpot => ({
  id: `${segmentId}-${distM}`,
  eventId: 'corn-seller',
  segmentId,
  distM,
  side: 1,
});
const corn = spot(5000);
const rider = (patch: Partial<VisitRider> = {}): VisitRider => ({
  segmentId: 'main',
  distM: 4700,
  dir: 1,
  speedMps: 12.5,
  brakeMps2: 5,
  canStop: true,
  ...patch,
});
/** Metres to go to the stall, whichever way the rider comes from. */
const from = (gapM: number, patch: Partial<VisitRider> = {}) => {
  const dir = patch.dir ?? 1;
  return roadsideVisitAt([corn], rider({ ...patch, distM: 5000 - gapM * dir }));
};

describe('the button for a place beside the road', () => {
  it.each([1, -1] as const)('comes early enough to decide, in direction %s', (dir) => {
    // At 45 km/h the bike covers 37.5 road metres a second.
    expect(from(300, { dir })).toEqual({ spot: corn, here: false });
    expect(from(340, { dir })).toBeUndefined();
    // The fastest bike sees it from further away, but not before the smoke.
    expect(from(500, { dir, speedMps: 22.2 })).toEqual({ spot: corn, here: false });
    expect(from(530, { dir, speedMps: 22.2 })).toBeUndefined();
  });

  it('stays as long as the bike can still stop there', () => {
    expect(from(25)).toEqual({ spot: corn, here: false });
    expect(from(15)).toBeUndefined();
    expect(from(165, { speedMps: 22.2 })).toEqual({ spot: corn, here: false });
    expect(from(150, { speedMps: 22.2 })).toBeUndefined();
    // Worn brakes need more room.
    expect(from(25, { brakeMps2: 2 })).toBeUndefined();
    expect(from(130, { brakeMps2: 2 })).toEqual({ spot: corn, here: false });
  });

  it('leaves at least five seconds to press it at any speed', () => {
    for (let speedMps = 4; speedMps <= 22.2; speedMps += 0.7) {
      const seen = Array.from({ length: 700 }, (_, gapM) => gapM).filter((gapM) =>
        from(gapM, { speedMps }),
      );
      const noticeS = (Math.max(...seen) - Math.min(...seen)) / (speedMps * SPEED_SCALE);
      expect(noticeS, `${speedMps} m/s`).toBeGreaterThanOrEqual(5);
    }
  });

  it('is there for a rider who waits a little way off, too', () => {
    expect(from(100, { speedMps: 0 })).toEqual({ spot: corn, here: false });
    expect(from(160, { speedMps: 0 })).toBeUndefined();
  });

  it('opens at once for whoever is slow and right beside the place, before or past it', () => {
    for (const gapM of [16, 5, 0, -5, -16])
      for (const speedMps of [0, 4])
        expect(from(gapM, { speedMps }), `${gapM} m`).toEqual({ spot: corn, here: true });
    // 15 km/h, as for every other place to visit.
    expect(from(-5, { speedMps: 4.2 })).toBeUndefined();
    expect(from(-17, { speedMps: 0 })).toBeUndefined();
  });

  it('never asks a passenger or a walker to stop the bike', () => {
    expect(from(100, { canStop: false })).toBeUndefined();
    expect(from(100, { canStop: false, speedMps: 0 })).toBeUndefined();
    expect(from(10, { canStop: false, speedMps: 3 })).toEqual({ spot: corn, here: true });
  });

  it('skips places already visited and other roads', () => {
    const near = rider({ distM: 4900 });
    expect(roadsideVisitAt([corn], near, [corn.id])).toBeUndefined();
    expect(roadsideVisitAt([spot(5000, 'branch')], near)).toBeUndefined();
    const here = rider({ distM: 5000, speedMps: 0 });
    expect(roadsideVisitAt([corn], here, [corn.id])).toBeUndefined();
    expect(roadsideVisitAt([spot(5000, 'branch')], here)).toBeUndefined();
    expect(roadsideVisitAt([], near)).toBeUndefined();
  });

  it('prefers the place right here to the next one', () => {
    const next = spot(5120);
    const at = (distM: number, speedMps: number) =>
      roadsideVisitAt([next, corn], rider({ distM, speedMps }));
    expect(at(5010, 0)).toEqual({ spot: corn, here: true });
    expect(at(5020, 0)).toEqual({ spot: next, here: false });
    expect(at(4950, 12.5)).toEqual({ spot: corn, here: false });
  });

  it('only ever offers what a rider can reach', () => {
    fc.assert(
      fc.property(
        fc.record({
          distM: fc.double({ min: 0, max: 10_000, noNaN: true }),
          dir: fc.constantFrom(1 as const, -1 as const),
          speedMps: fc.double({ min: 0, max: 25, noNaN: true }),
          brakeMps2: fc.double({ min: 0.5, max: 8, noNaN: true }),
          canStop: fc.boolean(),
        }),
        (patch) => {
          const visit = roadsideVisitAt([corn], rider(patch));
          if (!visit) return;
          const gapM = (corn.distM - patch.distM) * patch.dir;
          if (visit.here) {
            expect(Math.abs(gapM)).toBeLessThanOrEqual(16);
            expect(patch.speedMps * 3.6).toBeLessThan(15);
            return;
          }
          expect(patch.canStop).toBe(true);
          expect(gapM).toBeGreaterThanOrEqual(0);
          expect(gapM).toBeLessThanOrEqual(520);
          // With all of the brakes the bike stands at most forty metres past the place.
          const stopM = (patch.speedMps ** 2 * SPEED_SCALE) / (2 * patch.brakeMps2);
          expect(stopM).toBeLessThanOrEqual(gapM + 40);
        },
      ),
    );
  });

  it('refuses a rider that is no number', () => {
    for (const patch of [{ distM: NaN }, { speedMps: NaN }, { speedMps: -1 }, { brakeMps2: 0 }])
      expect(() => roadsideVisitAt([corn], rider(patch)), JSON.stringify(patch)).toThrow(
        RangeError,
      );
  });
});
