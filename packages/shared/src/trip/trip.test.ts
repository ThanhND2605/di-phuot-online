import fc from 'fast-check';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import {
  TripSchema,
  parseTrip,
  validateTrip,
  tripProgressM,
  reachedBusChoice,
  reachedLoopFinish,
  type Trip,
} from '../index.ts';
import { networkDistanceM, type NetPos } from '../network/position.ts';
import { parseRoadNetwork, type NetworkSegment } from '../network/schema.ts';

function segment(id: string, lengthM: number, startX: number, endX: number): NetworkSegment {
  return {
    id,
    name: id,
    lengthM,
    stops:
      id === 'main'
        ? [
            {
              id: 'ben-xe',
              name: 'Bến xe',
              kind: 'finish',
              lat: 0,
              lon: 0,
              distM: 10000,
              offsetM: 0,
            },
          ]
        : [],
    points: [
      { distM: 0, x: startX },
      { distM: lengthM, x: endX },
    ].map(({ distM, x }) => ({ distM, x, y: 0, lat: 0, lon: x / 111320, elevM: 100 })),
  };
}
const network = parseRoadNetwork({
  schemaVersion: 1,
  id: 'trip-network',
  name: 'Synthetic loop and dead-end branch',
  attribution: ['Synthetic test data'],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  segments: [
    segment('main', 10000, 0, 10000),
    segment('loop', 8000, 10000, 500),
    segment('branch', 3000, 5000, 8000),
  ],
  junctions: [
    {
      id: 'vao-vong',
      attachments: [
        { segmentId: 'main', distM: 10000 },
        { segmentId: 'loop', distM: 0 },
      ],
    },
    {
      id: 'dong-vong',
      attachments: [
        { segmentId: 'main', distM: 500 },
        { segmentId: 'loop', distM: 8000 },
      ],
    },
    {
      id: 'nga-re',
      attachments: [
        { segmentId: 'main', distM: 5000 },
        { segmentId: 'branch', distM: 0 },
      ],
    },
  ],
});
const trip: Trip = {
  mainSegmentId: 'main',
  busStopId: 'ben-xe',
  loopSegmentId: 'loop',
  progressExcludedJunctionIds: ['dong-vong'],
};
const origin: NetPos = { segmentId: 'main', distM: 0, dir: 1 };

describe('T22F trip configuration', () => {
  it('parses the strict trip configuration', () => {
    expect(TripSchema.parse(trip)).toEqual(trip);
    expect(parseTrip(trip)).toEqual(trip);
  });
  it.each(['mainSegmentId', 'busStopId', 'loopSegmentId', 'progressExcludedJunctionIds'] as const)(
    'rejects invalid slug in %s',
    (field) => {
      const input = {
        ...trip,
        [field]: field === 'progressExcludedJunctionIds' ? ['Bad Slug'] : 'Bad Slug',
      };
      expect(TripSchema.safeParse(input).success).toBe(false);
      expect(() => parseTrip(input)).toThrow(z.ZodError);
    },
  );
  it.each(['mainSegmentId', 'busStopId', 'loopSegmentId', 'progressExcludedJunctionIds'] as const)(
    'rejects missing %s',
    (field) => {
      const input: Partial<Trip> = { ...trip };
      delete input[field];
      expect(TripSchema.safeParse(input).success).toBe(false);
      expect(() => parseTrip(input)).toThrow(z.ZodError);
    },
  );
  it('rejects unknown fields', () => {
    const input = { ...trip, unexpected: true };
    expect(TripSchema.safeParse(input).success).toBe(false);
    expect(() => parseTrip(input)).toThrow(z.ZodError);
  });
  it('validates references against the network', () => {
    expect(() => validateTrip(trip, network)).not.toThrow();
  });
  it.each([
    ['main segment', { mainSegmentId: 'missing' }],
    ['loop segment', { loopSegmentId: 'missing' }],
    ['bus stop', { busStopId: 'missing' }],
    ['excluded junction', { progressExcludedJunctionIds: ['missing'] }],
  ])('rejects unknown %s with RangeError', (_label, override) => {
    expect(() => validateTrip({ ...trip, ...override }, network)).toThrow(RangeError);
  });
  it('rejects a bus stop on the loop instead of the main segment', () => {
    const movedStop = parseRoadNetwork({
      ...network,
      segments: network.segments.map((s) => ({
        ...s,
        stops: s.id === 'loop' ? [{ ...network.segments[0]!.stops[0]!, distM: 8000 }] : [],
      })),
    });
    expect(() => validateTrip(trip, movedStop)).toThrow(RangeError);
  });
});

describe('T22F progress without the loop-closing junction', () => {
  it.each([
    ['main 9000 = 9000', 'main', 9000, 1, 9000],
    ['loop 10000 + 2000 = 12000', 'loop', 2000, 1, 12000],
    ['branch 5000 + 2500 = 7500', 'branch', 2500, 1, 7500],
    ['reverse main 300 = 300', 'main', 300, -1, 300],
    ['clamp loop 8100 to 8000: 10000 + 8000 = 18000', 'loop', 8100, 1, 18000],
    ['clamp loop -100 to 0: 10000 + 0 = 10000', 'loop', -100, 1, 10000],
  ] as const)('%s', (_label, segmentId, distM, dir, expected) => {
    // Known limitation: the last 500 m after the loop have low progress on main.
    expect(tripProgressM(network, trip, { segmentId, distM, dir })).toBe(expected);
  });
  it('full network 500 + (8000 - 7000) = 1500; trip 10000 + 7000 = 17000', () => {
    const pos: NetPos = { segmentId: 'loop', distM: 7000, dir: 1 };
    expect(networkDistanceM(network, origin, pos)).toBe(1500);
    expect(tripProgressM(network, trip, pos)).toBe(17000);
  });
  it('rejects an unknown segment with RangeError', () => {
    expect(() => tripProgressM(network, trip, { ...origin, segmentId: 'missing' })).toThrow(
      RangeError,
    );
  });
  it('keeps progress finite and >= 0 on every segment, including clamped positions', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('main', 'loop', 'branch'),
        fc.integer({ min: -1000, max: 20000 }),
        fc.constantFrom<1 | -1>(1, -1),
        (segmentId, distM, dir) => {
          const value = tripProgressM(network, trip, { segmentId, distM, dir });
          expect(Number.isFinite(value)).toBe(true);
          expect(value).toBeGreaterThanOrEqual(0);
        },
      ),
      { seed: 20261127, numRuns: 200 },
    );
  });
  it('loop progress increases monotonically for 0 <= a <= b <= 8000', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 8000 }), fc.integer({ min: 0, max: 8000 }), (a, b) => {
        const first = tripProgressM(network, trip, {
          segmentId: 'loop',
          distM: Math.min(a, b),
          dir: 1,
        });
        const last = tripProgressM(network, trip, {
          segmentId: 'loop',
          distM: Math.max(a, b),
          dir: 1,
        });
        expect(first).toBeLessThanOrEqual(last);
      }),
      { seed: 20261127, numRuns: 200 },
    );
  });
});

describe('T22F bus choice at main finish', () => {
  it.each([
    ['9996 >= 10000 - 5', 'main', 9996, 1, true],
    ['9994 < 10000 - 5', 'main', 9994, 1, false],
    ['reverse 9999 cannot choose bus', 'main', 9999, -1, false],
    ['loop 0 cannot choose bus', 'loop', 0, 1, false],
  ] as const)('%s', (_label, segmentId, distM, dir, expected) => {
    expect(reachedBusChoice(network, trip, { segmentId, distM, dir })).toBe(expected);
  });
});

describe('T22F return finish after visiting the loop', () => {
  it.each([
    ['visited, reverse main 4 <= 5', 'main', 4, -1, true, true],
    ['unvisited, reverse main 4 <= 5', 'main', 4, -1, false, false],
    ['visited, forward main 4 <= 5', 'main', 4, 1, true, false],
    ['visited, reverse main 6 > 5', 'main', 6, -1, true, false],
    ['visited, reverse loop 0 <= 5', 'loop', 0, -1, true, false],
  ] as const)('%s', (_label, segmentId, distM, dir, visited, expected) => {
    expect(reachedLoopFinish(trip, { segmentId, distM, dir }, visited)).toBe(expected);
  });
});
