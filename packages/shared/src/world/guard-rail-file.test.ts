import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildGuardRailSegments,
  createGuardRailLookup,
  parseGuardRailFile,
  type GuardRailFile,
} from './guard-rail-file.ts';
import { guardRailSpans, type GuardSpan } from './guard-rails.ts';
import type { RoutePointLike } from './route-sampling.ts';

const HALF_WIDTH = 2.9;
const main = {
  id: 'main',
  points: Array.from({ length: 201 }, (_, i) => ({
    x: i * 10,
    y: 0,
    elevM: 100,
    distM: i * 10,
  })) satisfies readonly RoutePointLike[],
};
const spur = {
  id: 'flat-spur',
  points: Array.from({ length: 51 }, (_, i) => ({
    x: i * 10,
    y: 1000,
    elevM: 100,
    distM: i * 10,
  })) satisfies readonly RoutePointLike[],
};
type Ground = (x: number, y: number) => number;
function cliff(intervals: readonly (readonly [number, number])[], side: 1 | -1 = -1): Ground {
  return (x, y) => {
    const outwardM = -side * y;
    return Math.abs(y) < 100 && intervals.some(([a, b]) => x >= a && x <= b) && outwardM > 9
      ? 100 - (outwardM - 9) * 10
      : 100;
  };
}
function validFile(): GuardRailFile {
  return {
    schemaVersion: 1,
    networkId: 'ha-giang',
    generatedAt: '2026-01-01T00:00:00Z',
    roadHalfWidthM: HALF_WIDTH,
    segments: [
      {
        id: 'main',
        spans: [
          { side: -1, fromM: 395, toM: 505 },
          { side: -1, fromM: 505, toM: 605 },
          { side: 1, fromM: 795, toM: 905 },
        ],
      },
      {
        id: 'spur',
        spans: [
          { side: -1, fromM: 10, toM: 20 },
          { side: 1, fromM: 30, toM: 40 },
        ],
      },
    ],
  };
}

describe('T22E-4 E2-A guard rail data acceptance', () => {
  it('1. parses both sides, touching spans, and a JSON round trip', () => {
    const file = validFile();
    expect(parseGuardRailFile(file)).toEqual(file);
    expect(parseGuardRailFile(JSON.parse(JSON.stringify(file)))).toEqual(file);
  });

  it('2. rejects invalid fields, strict keys, duplicate IDs, order, and overlaps with paths', () => {
    const file = validFile();
    const withSpans = (spans: unknown[]) => ({ ...file, segments: [{ id: 'main', spans }] });
    const invalid: [unknown, string][] = [
      [{ ...file, schemaVersion: 2 }, 'schemaVersion'],
      [{ ...file, networkId: 'Ha Giang' }, 'networkId'],
      [{ ...file, generatedAt: 'yesterday' }, 'generatedAt'],
      [{ ...file, roadHalfWidthM: 0 }, 'roadHalfWidthM'],
      [{ ...file, extra: true }, '(root)'],
      [withSpans([]), 'segments.0.spans'],
      [{ ...file, segments: [file.segments[0], file.segments[0]] }, 'segments.1.id'],
      [withSpans([{ side: -1, fromM: 5, toM: 5 }]), 'segments.0.spans.0'],
      [withSpans([{ side: -1, fromM: -1, toM: 5 }]), 'segments.0.spans.0.fromM'],
      [withSpans([{ side: 0, fromM: 0, toM: 5 }]), 'segments.0.spans.0.side'],
      [withSpans([{ side: -1, fromM: 0, toM: NaN }]), 'segments.0.spans.0.toM'],
      [
        withSpans([
          { side: 1, fromM: 0, toM: 5 },
          { side: -1, fromM: 10, toM: 20 },
        ]),
        'segments.0.spans',
      ],
      [
        withSpans([
          { side: -1, fromM: 395, toM: 505 },
          { side: -1, fromM: 500, toM: 605 },
        ]),
        'segments.0.spans',
      ],
      [withSpans([{ side: -1, fromM: 0, toM: 5, extra: true }]), 'segments.0.spans.0'],
      [
        { ...file, segments: [{ id: '', spans: [{ side: 1, fromM: 0, toM: 5 }] }] },
        'segments.0.id',
      ],
      [
        {
          ...file,
          segments: [{ id: 'main', spans: [{ side: 1, fromM: 0, toM: 5 }], extra: true }],
        },
        'segments.0',
      ],
    ];
    for (const [input, path] of invalid) {
      expect(() => parseGuardRailFile(input)).toThrow(Error);
      expect(() => parseGuardRailFile(input)).toThrow(/^Invalid guard rail file/);
      expect(() => parseGuardRailFile(input)).toThrow(path);
    }
  });

  it('3. builds only guarded segments in input order and propagates RangeError', () => {
    const ground = cliff([[400, 600]]);
    const spans = guardRailSpans(main.points, ground, HALF_WIDTH);
    expect(spans).toEqual([{ side: -1, fromM: 395, toM: 605 }]);
    const built = buildGuardRailSegments([main, spur], ground, HALF_WIDTH);
    expect(built).toEqual([{ id: 'main', spans }]);
    expect(parseGuardRailFile({ ...validFile(), segments: built }).segments).toEqual(built);
    const both: Ground = (x, y) => (Math.abs(y) < 100 ? ground(x, y) : ground(x, y - 1000));
    expect(buildGuardRailSegments([spur, main], both, HALF_WIDTH)).toEqual([
      { id: 'flat-spur', spans: guardRailSpans(spur.points, both, HALF_WIDTH) },
      { id: 'main', spans },
    ]);
    expect(() => buildGuardRailSegments([main], () => NaN, HALF_WIDTH)).toThrow(RangeError);
  });

  it('4. looks up inclusive endpoints, sides, unknown IDs, and non-finite distances', () => {
    const lookup = createGuardRailLookup({
      segments: [
        {
          id: 'main',
          spans: [
            { side: -1, fromM: 395, toM: 605 },
            { side: 1, fromM: 795, toM: 905 },
          ],
        },
      ],
    });
    const queries: [string, number, 1 | -1, boolean][] = [
      ['main', 500, -1, true],
      ['main', 395, -1, true],
      ['main', 605, -1, true],
      ['main', 394.99, -1, false],
      ['main', 500, 1, false],
      ['main', 800, 1, true],
      ['main', 800, -1, false],
      ['other', 500, -1, false],
      ['main', NaN, -1, false],
      ['main', Infinity, -1, false],
      ['main', -Infinity, -1, false],
    ];
    for (const [id, dist, side, expected] of queries) expect(lookup(id, dist, side)).toBe(expected);
  });

  it('5. agrees with a linear scan for random sorted non-overlapping spans', () => {
    const sideSpans = (side: 1 | -1) =>
      fc
        .uniqueArray(fc.integer({ min: 0, max: 5000 }), {
          minLength: 2,
          maxLength: 40,
        })
        .filter((ends) => ends.length % 2 === 0)
        .map((ends): GuardSpan[] => {
          const sorted = [...ends].sort((a, b) => a - b);
          const spans: GuardSpan[] = [];
          for (let i = 0; i < sorted.length; i += 2) {
            const fromM = sorted[i];
            const toM = sorted[i + 1];
            if (fromM === undefined || toM === undefined)
              throw new Error('Expected paired endpoints');
            spans.push({ side, fromM, toM });
          }
          return spans;
        });
    fc.assert(
      fc.property(
        sideSpans(-1),
        sideSpans(1),
        fc.array(fc.tuple(fc.integer({ min: -10, max: 5010 }), fc.constantFrom<1 | -1>(-1, 1)), {
          minLength: 1,
          maxLength: 100,
        }),
        (north, south, queries) => {
          const spans = [...north, ...south];
          const file = parseGuardRailFile({ ...validFile(), segments: [{ id: 'main', spans }] });
          const lookup = createGuardRailLookup(file);
          for (const [dist, side] of queries) {
            expect(lookup('main', dist, side)).toBe(
              spans.some((span) => span.side === side && span.fromM <= dist && dist <= span.toM),
            );
          }
        },
      ),
      { seed: 224002, numRuns: 100 },
    );
  });

  it('6. an empty segments list always returns false', () => {
    const lookup = createGuardRailLookup({ segments: [] });
    for (const dist of [-10, 0, 500, 5010, NaN, Infinity, -Infinity]) {
      for (const side of [-1, 1] as const) expect(lookup('main', dist, side)).toBe(false);
    }
  });
});
