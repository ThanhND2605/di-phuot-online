import { describe, expect, it } from 'vitest';
import { tripProgressM, type Trip } from '../index.ts';
import type { NetPos } from '../network/position.ts';
import { parseRoadNetwork, type NetworkSegment } from '../network/schema.ts';
import { networkLagWarnings, type NetLagInput } from './lag.ts';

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

const me: NetLagInput = { userId: 'me', pos: { segmentId: 'loop', distM: 2000, dir: 1 } };
const friend: NetLagInput = { userId: 'friend', pos: { segmentId: 'main', distM: 9000, dir: 1 } };
const previous = new Map<string, number>();

describe('T22F progress selects leader but road distance measures lag', () => {
  it('me leads: 10000 + 2000 = 12000 > 9000; friend gap (10000 - 9000) + 2000 = 3000', () => {
    const warnings = networkLagWarnings(network, origin, me, [friend], previous, (pos) =>
      tripProgressM(network, trip, pos),
    );
    expect(warnings).toEqual(new Map([['friend', 3000]]));
  });
  it('default friend leads: me 500 + (8000 - 2000) = 6500 < 9000; me gap 1000 + 2000 = 3000', () => {
    expect(networkLagWarnings(network, origin, me, [friend], previous)).toEqual(
      new Map([['me', 3000]]),
    );
  });
  it('ignores a friend whose progress throws, leaving 0 warnings', () => {
    const progress = (pos: NetPos): number => {
      if (pos.segmentId === 'main') throw new RangeError('Unavailable peer progress');
      return 12000;
    };
    // Equality also requires that the callback error does not escape.
    expect(networkLagWarnings(network, origin, me, [friend], previous, progress)).toEqual(
      new Map(),
    );
  });
});
