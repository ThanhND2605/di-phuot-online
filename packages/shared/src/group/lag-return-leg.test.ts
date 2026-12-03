import { describe, expect, it, vi } from 'vitest';
import { tripProgressM, type Trip } from '../index.ts';
import type { NetPos } from '../network/position.ts';
import { parseRoadNetwork, type NetworkSegment } from '../network/schema.ts';
import { LAG_WARN_M, networkLagWarnings, type NetLagInput } from './lag.ts';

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

const a: NetLagInput = {
  userId: 'a',
  pos: { segmentId: 'main', distM: 400, dir: -1 },
  loopVisited: true,
};
const b: NetLagInput = {
  userId: 'b',
  pos: { segmentId: 'loop', distM: 5000, dir: 1 },
  loopVisited: false,
};
const progress = (pos: NetPos, loopVisited = false): number =>
  tripProgressM(network, trip, pos, loopVisited);

// Physical road gap: (500 - 400) + (8000 - 5000) = 3100 m > LAG_WARN_M.
const gapM = 3100;

describe('R2-A multiplayer return-leg leader and lag warnings', () => {
  it.each(['a', 'b'])('A leads and only B is warned when local rider is %s', (localId) => {
    const [me, friend] = localId === 'a' ? [a, b] : [b, a];
    if (me === undefined || friend === undefined) throw new Error('Missing test rider');
    const warnings = networkLagWarnings(network, origin, me, [friend], new Map(), progress);
    expect(gapM).toBeGreaterThan(LAG_WARN_M);
    expect(warnings.has('a')).toBe(false);
    expect(warnings).toEqual(new Map([['b', gapM]]));
  });

  it('passes each rider loopVisited flag to the progress callback', () => {
    const query = vi.fn(progress);
    networkLagWarnings(network, origin, b, [a], new Map(), query);
    expect(query.mock.calls).toEqual([
      [b.pos, false],
      [a.pos, true],
    ]);
  });

  it.each([undefined, false])(
    'keeps legacy leader B and warning A when A flag is %s',
    (loopVisited) => {
      const legacyA: NetLagInput = { userId: a.userId, pos: a.pos };
      if (loopVisited !== undefined) legacyA.loopVisited = loopVisited;
      expect(networkLagWarnings(network, origin, legacyA, [b], new Map(), progress)).toEqual(
        new Map([['a', gapM]]),
      );
    },
  );
});
