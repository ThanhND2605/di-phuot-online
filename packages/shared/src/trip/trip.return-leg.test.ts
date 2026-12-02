import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { tripProgressM, type Trip } from '../index.ts';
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

// Independent legacy oracle: shortest distance after removing the closing junction.
const reduced = {
  ...network,
  junctions: network.junctions.filter((junction) => junction.id !== 'dong-vong'),
};
const loopEnd: NetPos = { segmentId: 'loop', distM: 8000, dir: 1 };
const loopEndProgress = networkDistanceM(reduced, origin, loopEnd);

function returning(distM: number): NetPos {
  return { segmentId: 'main', distM, dir: -1 };
}

describe('R2-A trip progress after completing the loop', () => {
  it.each([
    ['main', 0, 1],
    ['main', 400, -1],
    ['main', 500, -1],
    ['main', 6000, 1],
    ['branch', 2500, -1],
    ['loop', 0, 1],
    ['loop', 7000, 1],
    ['loop', 8000, -1],
  ] as const)(
    'keeps legacy progress at %s/%s/dir=%s with omitted or false flag',
    (segmentId, distM, dir) => {
      const pos: NetPos = { segmentId, distM, dir };
      const legacy = networkDistanceM(reduced, origin, pos);
      expect(tripProgressM(network, trip, pos)).toBe(legacy);
      expect(tripProgressM(network, trip, pos, false)).toBe(legacy);
    },
  );

  it('joins continuously at main 500 m: progress equals the loop end within 1 m', () => {
    expect(
      Math.abs(tripProgressM(network, trip, returning(500), true) - loopEndProgress),
    ).toBeLessThanOrEqual(1);
  });

  it.each([400, 0])('adds exactly 500 - %s m after the loop end', (distM) => {
    expect(tripProgressM(network, trip, returning(distM), true)).toBe(
      loopEndProgress + (500 - distM),
    );
  });

  it.each([
    ['main', 501, -1],
    ['main', 6000, -1],
    ['main', 10000, 1],
    ['branch', 2500, -1],
    ['loop', 7000, 1],
    ['loop', 8000, 1],
  ] as const)(
    'keeps legacy progress outside the return leg at %s/%s/dir=%s',
    (segmentId, distM, dir) => {
      const pos: NetPos = { segmentId, distM, dir };
      expect(tripProgressM(network, trip, pos, true)).toBe(networkDistanceM(reduced, origin, pos));
    },
  );

  it('strictly increases progress as distance decreases along the return leg', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 499 }),
        fc.integer({ min: 1, max: 500 }),
        (near, step) => {
          const far = Math.min(500, near + step);
          expect(tripProgressM(network, trip, returning(near), true)).toBeGreaterThan(
            tripProgressM(network, trip, returning(far), true),
          );
        },
      ),
      { seed: 20261202, numRuns: 200 },
    );
  });

  it('after passing the junction, leads every position on the loop including its endpoint', () => {
    // At exactly 500 m equality is required; strict ordering starts below 500 m.
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 499 }),
        fc.integer({ min: 0, max: 8000 }),
        (distM, loopDistM) => {
          const progress = tripProgressM(network, trip, returning(distM), true);
          expect(progress).toBeGreaterThan(loopEndProgress);
          expect(progress).toBeGreaterThan(
            tripProgressM(network, trip, { segmentId: 'loop', distM: loopDistM, dir: 1 }, true),
          );
        },
      ),
      { seed: 20261202, numRuns: 200 },
    );
  });
});
