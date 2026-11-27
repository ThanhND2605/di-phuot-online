import { describe, expect, it } from 'vitest';
import { parseRoadNetwork, type NetworkSegment } from '../network/schema.ts';
import type { NetPos } from '../network/position.ts';
import { networkLagWarnings, type NetLagInput } from './lag.ts';

function segment(id: string, lengthM: number, startX: number, vertical: boolean): NetworkSegment {
  return {
    id,
    name: id,
    lengthM,
    stops: [],
    points: [0, lengthM].map((distM) => ({
      lat: (vertical ? distM : 0) / 111320,
      lon: (startX + (vertical ? 0 : distM)) / 111320,
      x: startX + (vertical ? 0 : distM),
      y: vertical ? distM : 0,
      elevM: 100,
      distM,
    })),
  };
}
const network = parseRoadNetwork({
  schemaVersion: 1,
  id: 'lag-network',
  name: 'Lag fixture',
  attribution: ['Synthetic test data'],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  segments: [segment('main', 10000, 0, false), segment('branch', 3000, 5000, true)],
  junctions: [
    {
      id: 'fork',
      attachments: [
        { segmentId: 'main', distM: 5000 },
        { segmentId: 'branch', distM: 0 },
      ],
    },
  ],
});
const origin: NetPos = { segmentId: 'main', distM: 0, dir: 1 };
function rider(userId: string, segmentId: string, distM: number): NetLagInput {
  return { userId, pos: { segmentId, distM, dir: 1 } };
}

describe('E5 network lag with extrapolated peers', () => {
  it('clamps a friend past the branch dead end: gap = (9000 - 5000) + 3000 = 7000 m', () => {
    const result = networkLagWarnings(
      network,
      origin,
      rider('me', 'main', 9000),
      [rider('friend', 'branch', 3400)],
      new Set(),
    );
    expect(result).toEqual(new Map([['friend', 7000]]));
  });
  it('clamps a negative friend distance to the segment start: gap = 9000 m', () => {
    const result = networkLagWarnings(
      network,
      origin,
      rider('me', 'main', 9000),
      [rider('friend', 'main', -50)],
      new Set(),
    );
    expect(result).toEqual(new Map([['friend', 9000]]));
  });
});
