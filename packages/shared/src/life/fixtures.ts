import type { LifeKind, LifeProfile, LifeRules, RoadNetwork } from '../index.ts';

// Shared by the life tests only: a small catalogue with round numbers, independent of the content data.
const base = {
  radiusM: 0.4,
  count: { min: 1, max: 1 },
  lateral: { minM: 5, maxM: 6.5 },
  strollM: 0,
  place: { village: 0.6, country: 0.2 },
  hours: { fromMin: 300, toMin: 1140 },
  rainMul: 0.3,
  seasonMul: {},
};

export const lifeRules: LifeRules = {
  profiles: [
    { ...base, kind: 'walker', group: 'person', strollM: 4 },
    { ...base, kind: 'child', group: 'person', count: { min: 1, max: 3 }, radiusM: 0.9 },
    { ...base, kind: 'farmer', group: 'person', lateral: { minM: 6, maxM: 7.5 } },
    { ...base, kind: 'sitter', group: 'person', place: { village: 0.9, country: 0.9 } },
    { ...base, kind: 'buffalo', group: 'animal', radiusM: 1.2, lateral: { minM: 6, maxM: 7 } },
    {
      ...base,
      kind: 'goat',
      group: 'animal',
      count: { min: 2, max: 4 },
      radiusM: 1.1,
      lateral: { minM: 6, maxM: 7 },
    },
    { ...base, kind: 'pig', group: 'animal', radiusM: 0.8 },
    { ...base, kind: 'dog', group: 'animal', strollM: 3 },
    { ...base, kind: 'chicken', group: 'animal', count: { min: 2, max: 5 }, radiusM: 0.8 },
  ],
  vehicles: [
    {
      kind: 'motorbike',
      halfWidthM: 0.4,
      halfLengthM: 1,
      laneOffsetM: 1.6,
      cruiseMps: 10,
      weight: 7,
    },
    { kind: 'truck', halfWidthM: 1.1, halfLengthM: 3, laneOffsetM: 1.6, cruiseMps: 7, weight: 2 },
    {
      kind: 'coach',
      halfWidthM: 1.15,
      halfLengthM: 4.5,
      laneOffsetM: 1.6,
      cruiseMps: 8,
      weight: 1,
    },
  ],
  markets: [{ zoneId: 'cho', everyDays: 3, firstDay: 1 }],
};

export function profileOf(kind: LifeKind): LifeProfile {
  const found = lifeRules.profiles.find((profile) => profile.kind === kind);
  if (!found) throw new Error(`Missing profile ${kind}`);
  return found;
}

type XY = readonly [x: number, y: number];

function segment(id: string, vertices: readonly XY[]) {
  let distM = 0;
  const points = vertices.map(([x, y], i) => {
    const before = vertices[i - 1];
    if (before) distM += Math.hypot(x - before[0], y - before[1]);
    return { x, y, lat: 23, lon: 105, elevM: 0, distM };
  });
  return { id, name: id, lengthM: distM, points, stops: [] };
}

function network(
  segments: RoadNetwork['segments'],
  junctions: RoadNetwork['junctions'] = [],
): RoadNetwork {
  return {
    schemaVersion: 1,
    id: 'thu',
    name: 'thu',
    attribution: ['test'],
    generatedAt: '2026-01-01T00:00:00Z',
    origin: { lat: 23, lon: 105 },
    segments,
    junctions,
  };
}

/** 3 km due north: right of travel is +x. */
export const straight = network([
  segment('thang', [
    [0, 0],
    [0, 1000],
    [0, 2000],
    [0, 3000],
  ]),
]);

/** Two parallel legs 16 m apart joined by a hairpin at the top. */
export const hairpin = network([
  segment('cua', [
    [0, 0],
    [0, 600],
    [3, 607],
    [8, 610],
    [13, 607],
    [16, 600],
    [16, 0],
  ]),
]);

/** A branch meeting the middle of a straight main road. */
export const fork = network(
  [
    segment('chinh', [
      [0, 0],
      [0, 1000],
      [0, 2000],
    ]),
    segment('nhanh', [
      [0, 1000],
      [400, 1200],
      [900, 1200],
    ]),
  ],
  [
    {
      id: 'nga-ba',
      attachments: [
        { segmentId: 'chinh', distM: 1000 },
        { segmentId: 'nhanh', distM: 0 },
      ],
    },
  ],
);
