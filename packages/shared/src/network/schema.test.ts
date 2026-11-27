import { describe, expect, it } from 'vitest';

import type { RouteStop } from '../route/schema.ts';
import {
  RoadNetworkSchema,
  parseRoadNetwork,
  type RoadNetwork,
  type NetworkSegment,
  type Junction,
} from './schema.ts';

function segment(id: string, x: number, y: number, dx: number, dy: number): NetworkSegment {
  const lengthM = Math.hypot(dx, dy);
  const count = Math.ceil(lengthM / 10);
  return {
    id,
    name: id,
    lengthM,
    points: Array.from({ length: count + 1 }, (_, i) => ({
      lat: 0 + (y + (dy * i) / count) / 111_320,
      lon: 0 + (x + (dx * i) / count) / 111_320,
      x: x + (dx * i) / count,
      y: y + (dy * i) / count,
      elevM: 100,
      distM: (lengthM * i) / count,
    })),
    stops: [],
  };
}

function stop(id: string, distM: number): RouteStop {
  return { id, name: id, kind: 'scenic', lat: 0, lon: 0, distM, offsetM: 0 };
}

function fixture(): RoadNetwork {
  const junctions: Junction[] = [
    {
      id: 'north-turn',
      attachments: [
        { segmentId: 'main', distM: 300 },
        { segmentId: 'north', distM: 0 },
      ],
    },
    {
      id: 'south-turn',
      attachments: [
        { segmentId: 'main', distM: 600 },
        { segmentId: 'south', distM: 0 },
      ],
    },
  ];
  const main = segment('main', 0, 0, 1000, 0);
  main.stops = [stop('main-view', 500)];
  const north = segment('north', 300, 0, 0, 400);
  north.stops = [stop('north-view', 200)];
  return {
    schemaVersion: 1,
    id: 'test-network',
    name: 'Synthetic network',
    attribution: ['Synthetic test data'],
    generatedAt: '2026-01-01T00:00:00Z',
    origin: { lat: 0, lon: 0 },
    segments: [main, north, segment('south', 600, 0, 0, -200)],
    junctions,
  };
}

function expectValid(data: RoadNetwork): void {
  const before = JSON.stringify(data);
  expect(parseRoadNetwork(data)).toEqual(data);
  expect(RoadNetworkSchema.safeParse(data).success).toBe(true);
  expect(JSON.stringify(data)).toBe(before);
}

function expectInvalid(data: unknown): void {
  expect(() => parseRoadNetwork(data)).toThrow();
  expect(RoadNetworkSchema.safeParse(data).success).toBe(false);
}

describe('1–3. Road network schema acceptance', () => {
  it('1. parses a complete valid network and preserves all data', () => {
    expectValid(fixture());
  });

  const invalidCases: [string, (net: RoadNetwork) => void][] = [
    [
      'duplicate segment ID',
      (n) => {
        n.segments[1]!.id = 'main';
      },
    ],
    [
      'duplicate junction ID',
      (n) => {
        n.junctions[1]!.id = 'north-turn';
      },
    ],
    [
      'stop ID reused across segments',
      (n) => {
        n.segments[1]!.stops[0]!.id = 'main-view';
      },
    ],
    [
      'unknown attachment segment',
      (n) => {
        n.junctions[0]!.attachments[1]!.segmentId = 'missing';
      },
    ],
    [
      'negative attachment distance',
      (n) => {
        n.junctions[0]!.attachments[1]!.distM = -0.01;
      },
    ],
    [
      'attachment beyond segment length',
      (n) => {
        n.junctions[0]!.attachments[0]!.distM = 1000.01;
      },
    ],
    [
      'one attachment',
      (n) => {
        n.junctions[0]!.attachments.pop();
      },
    ],
    [
      'zero attachments',
      (n) => {
        n.junctions[0]!.attachments = [];
      },
    ],
    [
      'same segment attached twice',
      (n) => {
        n.junctions[0]!.attachments.push({ segmentId: 'main', distM: 301 });
      },
    ],
    [
      'stop just beyond length (no Route-style 1 m grace)',
      (n) => {
        n.segments[0]!.stops[0]!.distM = 1000.01;
      },
    ],
    [
      'first point distance not zero',
      (n) => {
        n.segments[0]!.points[0]!.distM = 1;
      },
    ],
    [
      'equal consecutive distances',
      (n) => {
        n.segments[0]!.points[1]!.distM = 0;
      },
    ],
    [
      'decreasing consecutive distances',
      (n) => {
        n.segments[0]!.points[2]!.distM = 9;
      },
    ],
    [
      'last point above length tolerance',
      (n) => {
        n.segments[0]!.points.at(-1)!.distM = 1001.01;
      },
    ],
    [
      'last point below length tolerance',
      (n) => {
        n.segments[0]!.points.at(-1)!.distM = 998.99;
      },
    ],
    [
      'no segments',
      (n) => {
        n.segments = [];
      },
    ],
    [
      'fewer than two points',
      (n) => {
        n.segments[0]!.points = n.segments[0]!.points.slice(0, 1);
      },
    ],
    [
      'zero length',
      (n) => {
        n.segments[0]!.lengthM = 0;
      },
    ],
    [
      'empty attribution',
      (n) => {
        n.attribution = [];
      },
    ],
    [
      'invalid network slug',
      (n) => {
        n.id = 'Bad ID';
      },
    ],
    [
      'invalid segment slug',
      (n) => {
        n.segments[0]!.id = 'Bad ID';
      },
    ],
    [
      'invalid junction slug',
      (n) => {
        n.junctions[0]!.id = 'Bad ID';
      },
    ],
    [
      'invalid datetime',
      (n) => {
        n.generatedAt = 'yesterday';
      },
    ],
    [
      'invalid origin latitude',
      (n) => {
        n.origin.lat = 91;
      },
    ],
    [
      'non-finite coordinate',
      (n) => {
        n.segments[0]!.points[1]!.x = Infinity;
      },
    ],
  ];

  it.each(invalidCases)('2–3. rejects %s through both entry points', (_label, mutate) => {
    const net = fixture();
    mutate(net);
    expectInvalid(net);
  });

  it('2–3. rejects unsupported schema versions', () => {
    expectInvalid({ ...fixture(), schemaVersion: 2 });
  });

  // main attachment is between samples at 300 and 310, so validation must interpolate.
  it.each([0, 4.99, 5])('2–3. accepts interpolated attachment separation %s m', (gap) => {
    const net = fixture();
    net.junctions[0]!.attachments[0]!.distM = 305;
    net.segments[1] = segment('north', 305 + gap, 0, 0, 400);
    expectValid(net);
  });

  it.each([
    [5.01, 0],
    [0, 5.01],
    [4, 4],
  ])('2–3. rejects interpolated separation vector (%s, %s) m', (dx, dy) => {
    const net = fixture();
    net.junctions[0]!.attachments[0]!.distM = 305;
    net.segments[1] = segment('north', 305 + dx, dy, 0, 400);
    expectInvalid(net);
  });

  it('2–3. checks every pair of attachments, not only against the first', () => {
    const net = fixture();
    net.segments[1] = segment('north', 300, 4, 0, 400);
    net.segments.push(segment('other', 300, -4, 100, 0));
    net.junctions[0]!.attachments.push({ segmentId: 'other', distM: 0 });
    expectInvalid(net); // Each branch is 4 m from main, but branches are 8 m apart.
  });

  it.each([-1, 1])('2–3. accepts final distance at the inclusive %s m tolerance', (offset) => {
    const net = fixture();
    net.segments[0]!.points.at(-1)!.distM += offset;
    expectValid(net);
  });

  it('rejects different junctions attached to the same segment at the same distance', () => {
    const net = fixture();
    net.segments.push(segment('north-turn-2-branch', 300, 0, 0, 250));
    net.junctions.push({
      id: 'north-turn-2',
      attachments: [
        { segmentId: 'main', distM: 300 },
        { segmentId: 'north-turn-2-branch', distM: 0 },
      ],
    });
    expectInvalid(net);
  });

  it('accepts different junctions attached to the same segment at distinct distances', () => {
    const net = fixture();
    net.segments.push(segment('north-turn-2-branch', 300.5, 0, 0, 250));
    net.junctions.push({
      id: 'north-turn-2',
      attachments: [
        { segmentId: 'main', distM: 300.5 },
        { segmentId: 'north-turn-2-branch', distM: 0 },
      ],
    });
    expectValid(net);
  });
});
