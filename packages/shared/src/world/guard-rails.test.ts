import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { STEER_SHOULDER_M } from '../ride/steer-ride.ts';
import { GUARD_PAD_M, GUARD_SAMPLE_M, GUARD_SCAN_M, guardRailSpans } from './guard-rails.ts';
import type { RoutePointLike } from './route-sampling.ts';

const HALF_WIDTH = 2.9;
const SHOULDER = HALF_WIDTH + STEER_SHOULDER_M;
const points: readonly RoutePointLike[] = Array.from({ length: 201 }, (_, i) => ({
  x: i * 10,
  y: 0,
  elevM: 100,
  distM: i * 10,
}));
type Ground = (x: number, y: number) => number;
const flat: Ground = () => 100;
function cliff(intervals: readonly (readonly [number, number])[], side: 1 | -1 = -1): Ground {
  return (x, y) => {
    const outwardM = -side * y;
    return intervals.some(([a, b]) => x >= a && x <= b) && outwardM > 9
      ? 100 - (outwardM - 9) * 10
      : 100;
  };
}

describe('T22E-4 E1 guard wall detection acceptance', () => {
  it('1. north cliff yields one padded north span and no south wall', () => {
    expect([GUARD_SAMPLE_M, GUARD_SCAN_M, GUARD_PAD_M]).toEqual([5, 6, 5]);
    expect(SHOULDER).toBeCloseTo(4.4, 12);
    // cliffAhead needs a >3 m drop over a 2 m run: from the shoulder line y=4.4
    // the first 0.25 m sample meeting it is y=7.4 (4 m drop), 3 m out.
    const spans = guardRailSpans(points, cliff([[400, 600]]), HALF_WIDTH);
    expect(spans).toHaveLength(1);
    const span = spans[0];
    if (!span) throw new Error('Expected north guard span');
    expect(span.side).toBe(-1);
    expect(span.fromM).toBeGreaterThanOrEqual(390);
    expect(span.fromM).toBeLessThanOrEqual(400);
    expect(span.toM).toBeGreaterThanOrEqual(600);
    expect(span.toM).toBeLessThanOrEqual(610);
  });

  it('2. flat ground and a gentle 25 degree north slope need no walls', () => {
    expect(guardRailSpans(points, flat, HALF_WIDTH)).toEqual([]);
    const gentle: Ground = (_x, y) => 100 - Math.max(0, y - 9) * Math.tan((25 * Math.PI) / 180);
    expect(guardRailSpans(points, gentle, HALF_WIDTH)).toEqual([]);
  });

  it('3. a drop starting 20 m beyond the shoulder is outside the scan', () => {
    const distant: Ground = (_x, y) => 100 - Math.max(0, y - (SHOULDER + 20)) * 10;
    expect(guardRailSpans(points, distant, HALF_WIDTH)).toEqual([]);
  });

  it('4. a 60 m cliff gap stays separate while a 5 m gap merges', () => {
    expect(
      guardRailSpans(
        points,
        cliff([
          [400, 500],
          [560, 600],
        ]),
        HALF_WIDTH,
      ),
    ).toEqual([
      { side: -1, fromM: 395, toM: 505 },
      { side: -1, fromM: 555, toM: 605 },
    ]);
    expect(
      guardRailSpans(
        points,
        cliff([
          [400, 500],
          [505, 600],
        ]),
        HALF_WIDTH,
      ),
    ).toEqual([{ side: -1, fromM: 395, toM: 605 }]);
  });

  it('5. padding clamps at both segment endpoints', () => {
    expect(
      guardRailSpans(
        points,
        cliff([
          [0, 30],
          [1980, 2000],
        ]),
        HALF_WIDTH,
      ),
    ).toEqual([
      { side: -1, fromM: 0, toM: 35 },
      { side: -1, fromM: 1975, toM: 2000 },
    ]);
    // The final sample is required even when length is not a multiple of five.
    const short: readonly RoutePointLike[] = [
      { x: 0, y: 0, elevM: 100, distM: 0 },
      { x: 12, y: 0, elevM: 100, distM: 12 },
    ];
    expect(guardRailSpans(short, cliff([[12, 12]]), HALF_WIDTH)).toEqual([
      { side: -1, fromM: 7, toM: 12 },
    ]);
  });

  it('6. results are deterministic and invalid ground or widths throw RangeError', () => {
    const ground: Ground = (x, y) =>
      cliff([[400, 600]], -1)(x, y) + cliff([[800, 900]], 1)(x, y) - 100;
    const first = guardRailSpans(points, ground, HALF_WIDTH);
    expect(first).toEqual([
      { side: -1, fromM: 395, toM: 605 },
      { side: 1, fromM: 795, toM: 905 },
    ]);
    expect(guardRailSpans(points, ground, HALF_WIDTH)).toEqual(first);
    expect(() => guardRailSpans(points, () => NaN, HALF_WIDTH)).toThrow(RangeError);
    for (const width of [0, -1, NaN, Infinity, -Infinity]) {
      expect(() => guardRailSpans(points, flat, width)).toThrow(RangeError);
    }
  });

  it('7. random cliff intervals have one covering span on their own side', () => {
    fc.assert(
      fc.property(
        fc
          .integer({ min: 50, max: 1940 })
          .chain((a) => fc.tuple(fc.constant(a), fc.integer({ min: a + 10, max: 1950 }))),
        fc.constantFrom<1 | -1>(-1, 1),
        ([a, b], side) => {
          const spans = guardRailSpans(points, cliff([[a, b]], side), HALF_WIDTH);
          expect(spans).toHaveLength(1);
          const span = spans[0];
          if (!span) throw new Error('Expected one guard span');
          expect(span.side).toBe(side);
          expect(span.fromM).toBeLessThanOrEqual(a);
          expect(span.toM).toBeGreaterThanOrEqual(b);
          expect(span.toM - span.fromM).toBeLessThanOrEqual(
            b - a + 2 * (GUARD_PAD_M + GUARD_SAMPLE_M),
          );
        },
      ),
      { seed: 224001, numRuns: 100 },
    );
  });
});
