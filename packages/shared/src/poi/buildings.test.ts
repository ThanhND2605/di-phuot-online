import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  BUILDING_SHIFT_STEP_M,
  POI_BUILDING_MODELS,
  POI_KINDS,
  PoiBuildingDefSchema,
  PoiBuildingCatalogSchema,
} from '@phuot/shared';
import type { NetworkSegment, PoiBuildingDef } from '@phuot/shared';
import {
  BUILDING_GAP_M,
  BUILDING_MAX_SHIFT_M,
  BUILDING_ROAD_CLEAR_M,
  TERRAIN_CARVE,
  createLocalProjection,
  insideObstacle,
  placePoiBuildings,
  poiSegmentId,
  sampleRouteAt,
} from '@phuot/shared';
import type { GuardRailFile, Poi, PoiBuildingPlacement, RoadNetwork } from '@phuot/shared';

type Point = { x: number; y: number };
const EPS = 1e-7;
function at<T>(items: readonly T[], i = 0): T {
  const item = items[i];
  if (item === undefined) throw new Error(`Missing fixture/result at ${i}`);
  return item;
}
function corners(p: PoiBuildingPlacement): Point[] {
  const s = Math.sin(p.headingRad),
    c = Math.cos(p.headingRad);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([w, d]) => ({
    x: p.x + (w ?? 0) * p.halfWidthM * c + (d ?? 0) * p.halfDepthM * s,
    y: p.y - (w ?? 0) * p.halfWidthM * s + (d ?? 0) * p.halfDepthM * c,
  }));
}
function edges(poly: readonly Point[]): [Point, Point][] {
  return poly.map((p, i) => [p, at(poly, (i + 1) % poly.length)]);
}
function pointEdge(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
  );
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
function cross(a: Point, b: Point, p: Point): number {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}
function edgeDistance(a: Point, b: Point, c: Point, d: Point): number {
  const abC = cross(a, b, c),
    abD = cross(a, b, d),
    cdA = cross(c, d, a),
    cdB = cross(c, d, b);
  if (
    ((abC > 0 && abD < 0) || (abC < 0 && abD > 0)) &&
    ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0))
  )
    return 0;
  return Math.min(pointEdge(a, c, d), pointEdge(b, c, d), pointEdge(c, a, b), pointEdge(d, a, b));
}
function contains(poly: readonly Point[], p: Point): boolean {
  const values = edges(poly).map(([a, b]) => cross(a, b, p));
  return values.every((v) => v >= 0) || values.every((v) => v <= 0);
}
function polygonGap(a: readonly Point[], b: readonly Point[]): number {
  if (contains(a, at(b)) || contains(b, at(a))) return 0;
  return Math.min(
    ...edges(a).flatMap(([u, v]) => edges(b).map(([w, z]) => edgeDistance(u, v, w, z))),
  );
}
function circleGap(poly: readonly Point[], center: Point): number {
  return contains(poly, center)
    ? 0
    : Math.min(...edges(poly).map(([a, b]) => pointEdge(center, a, b)));
}
function verifyGeometry(
  network: RoadNetwork,
  pois: readonly Poi[],
  result: ReturnType<typeof placePoiBuildings>,
  guardRails?: GuardRailFile,
  keepOut: readonly (Point & { radiusM: number })[] = [],
): void {
  expect([...result.placed.map((p) => p.poiId), ...result.signOnly].sort()).toEqual(
    pois.map((p) => p.id).sort(),
  );
  const polygons = result.placed.map(corners);
  for (const [i, p] of result.placed.entries()) {
    const original = pois.find((poi) => poi.id === p.poiId);
    if (original === undefined) throw new Error(`Unknown POI ${p.poiId}`);
    const segment = network.segments.find((s) => s.id === p.segmentId);
    if (segment === undefined) throw new Error(`Unknown segment ${p.segmentId}`);
    expect(p.segmentId).toBe(poiSegmentId(original, 'ha-giang'));
    expect(p.kind).toBe(original.kind);
    expect(Math.abs(p.distM - original.distM)).toBeLessThanOrEqual(BUILDING_MAX_SHIFT_M + EPS);
    expect(p.distM).toBeGreaterThanOrEqual(0);
    expect(p.distM).toBeLessThanOrEqual(segment.lengthM);
    expect([p.x, p.y, p.sign.x, p.sign.y, p.headingRad].every(Number.isFinite)).toBe(true);
    const poly = at(polygons, i);
    const radius = Math.hypot(p.halfWidthM, p.halfDepthM);
    for (const road of network.segments)
      for (let j = 1; j < road.points.length; j++) {
        const a = at(road.points, j - 1),
          b = at(road.points, j);
        // Bounding-box rejection only; every potentially close edge is checked exactly.
        const reach = radius + BUILDING_ROAD_CLEAR_M;
        if (
          p.x < Math.min(a.x, b.x) - reach ||
          p.x > Math.max(a.x, b.x) + reach ||
          p.y < Math.min(a.y, b.y) - reach ||
          p.y > Math.max(a.y, b.y) + reach
        )
          continue;
        const gap =
          contains(poly, a) || contains(poly, b)
            ? 0
            : Math.min(...edges(poly).map(([u, v]) => edgeDistance(u, v, a, b)));
        expect(gap, `road clearance ${p.poiId}/${road.id}`).toBeGreaterThanOrEqual(
          BUILDING_ROAD_CLEAR_M - EPS,
        );
      }
    for (let j = 0; j < i; j++)
      expect(polygonGap(poly, at(polygons, j)), `building gap ${p.poiId}`).toBeGreaterThanOrEqual(
        BUILDING_GAP_M - EPS,
      );
    for (const rail of guardRails?.segments ?? [])
      if (rail.id === p.segmentId) {
        for (const span of rail.spans)
          if (span.side === p.side) {
            expect(span.toM < p.distM - p.halfWidthM || span.fromM > p.distM + p.halfWidthM).toBe(
              true,
            );
          }
      }
    for (const circle of keepOut)
      expect(circleGap(poly, circle)).toBeGreaterThanOrEqual(circle.radiusM - EPS);
    expect(circleGap(poly, p.sign)).toBeLessThanOrEqual(6 + EPS);
    for (const other of result.placed)
      expect(insideObstacle(other.obstacle, p.sign.x, p.sign.y)).toBe(false);
    expect(insideObstacle(p.obstacle, p.x, p.y)).toBe(true);
    expect(
      insideObstacle(
        p.obstacle,
        p.x + Math.sin(p.headingRad) * (p.halfDepthM - 0.1),
        p.y + Math.cos(p.headingRad) * (p.halfDepthM - 0.1),
      ),
    ).toBe(true);
    const anchor = sampleRouteAt(segment.points, p.distM);
    expect(p.x).toBeCloseTo(
      anchor.x + Math.cos(anchor.headingRad) * p.side * (BUILDING_ROAD_CLEAR_M + p.halfDepthM),
      6,
    );
    expect(p.y).toBeCloseTo(
      anchor.y - Math.sin(anchor.headingRad) * p.side * (BUILDING_ROAD_CLEAR_M + p.halfDepthM),
      6,
    );
    expect(Math.sin(p.headingRad)).toBeCloseTo(-p.side * Math.cos(anchor.headingRad), 6);
    expect(Math.cos(p.headingRad)).toBeCloseTo(p.side * Math.sin(anchor.headingRad), 6);
    // Same-side shoulder offset in the anchor's road frame.
    expect(
      (p.sign.x - anchor.x) * Math.cos(anchor.headingRad) -
        (p.sign.y - anchor.y) * Math.sin(anchor.headingRad),
    ).toBeCloseTo(p.side * (TERRAIN_CARVE.halfWidthM + 2.1), 6);
    expect(p.obstacle).toEqual({
      shape: 'box',
      kind: 'house',
      x: p.x,
      y: p.y,
      halfWidthM: p.halfWidthM,
      halfLengthM: p.halfDepthM,
      headingRad: p.headingRad,
    });
    expect(p.exclusion).toEqual({ x: p.x, y: p.y, radiusM: radius + 2 });
  }
}

const origin = { lat: 23, lon: 105 };
const projection = createLocalProjection(origin);
const catalog: PoiBuildingDef[] = [
  { kind: 'fuel', model: 'fuel-station', halfWidthM: 5, halfDepthM: 4 },
  { kind: 'food', model: 'food-stall', halfWidthM: 4, halfDepthM: 3 },
  { kind: 'lodging', model: 'homestay', halfWidthM: 5, halfDepthM: 4.5 },
  { kind: 'repair', model: 'repair-shop', halfWidthM: 3.5, halfDepthM: 3 },
];
function segment(
  id = 'ha-giang',
  xy: readonly [number, number][] = [
    [0, 0],
    [0, 200],
  ],
): NetworkSegment {
  let distM = 0;
  const points = xy.map(([x, y], i) => {
    const prev = xy[i - 1];
    if (prev !== undefined) distM += Math.hypot(x - prev[0], y - prev[1]);
    return { x, y, distM, elevM: 100, ...projection.toLatLon({ x, y }) };
  });
  return { id, name: id, points, lengthM: distM, stops: [] };
}
function network(segments = [segment()]): RoadNetwork {
  return {
    schemaVersion: 1,
    id: 'test',
    name: 'Test',
    origin,
    attribution: ['test'],
    generatedAt: '2026-12-21T00:00:00Z',
    segments,
    junctions: [],
  };
}
function poi(id = 'a', distM = 80, x = -20, y = distM, segmentId?: string): Poi {
  return {
    id,
    distM,
    kind: 'food',
    name: id,
    osmId: `manual/${id}`,
    offsetM: 20,
    ...projection.toLatLon({ x, y }),
    ...(segmentId === undefined ? {} : { segmentId }),
  };
}
function rails(sides: readonly (-1 | 1)[], fromM = 0, toM = 200): GuardRailFile {
  return {
    schemaVersion: 1,
    networkId: 'test',
    generatedAt: '2026-12-21T00:00:00Z',
    roadHalfWidthM: 3.5,
    segments: [{ id: 'ha-giang', spans: sides.map((side) => ({ side, fromM, toM })) }],
  };
}
function place(
  pois: readonly Poi[],
  extras: Partial<Parameters<typeof placePoiBuildings>[0]> = {},
) {
  return placePoiBuildings({
    network: network(),
    mainSegmentId: 'ha-giang',
    catalog,
    pois,
    ...extras,
  });
}

describe('POI building schema and constants', () => {
  it('accepts all four definitions and fixes public constants', () => {
    expect(PoiBuildingCatalogSchema.parse(catalog)).toEqual(catalog);
    for (const def of catalog) expect(PoiBuildingDefSchema.parse(def)).toEqual(def);
    expect(POI_BUILDING_MODELS).toEqual(['fuel-station', 'food-stall', 'homestay', 'repair-shop']);
    expect(TERRAIN_CARVE.halfWidthM).toBe(3.5);
    expect(BUILDING_ROAD_CLEAR_M).toBe(7.5);
    expect(BUILDING_GAP_M).toBe(1);
    expect(BUILDING_MAX_SHIFT_M).toBe(30);
    expect(BUILDING_SHIFT_STEP_M).toBe(2);
  });
  it.each([0, -1, NaN, Infinity, -Infinity])('rejects invalid dimension %s', (value) => {
    for (const key of ['halfWidthM', 'halfDepthM'])
      expect(() => PoiBuildingDefSchema.parse({ ...at(catalog), [key]: value })).toThrow(
        z.ZodError,
      );
  });
  it('rejects unknown kind/model and extra keys', () => {
    for (const patch of [{ kind: 'scenic' }, { model: 'castle' }, { extra: true }])
      expect(() => PoiBuildingDefSchema.parse({ ...at(catalog), ...patch })).toThrow(z.ZodError);
  });
  it.each(POI_KINDS)('rejects missing or duplicated %s', (kind) => {
    expect(() => PoiBuildingCatalogSchema.parse(catalog.filter((d) => d.kind !== kind))).toThrow(
      z.ZodError,
    );
    const def = catalog.find((d) => d.kind === kind);
    if (def === undefined) throw new Error('Missing catalog fixture');
    expect(() => PoiBuildingCatalogSchema.parse([...catalog, def])).toThrow(z.ZodError);
  });
});

describe('POI building placement acceptance', () => {
  it('places a left food stall at (-10.5,80), facing east, with sign (-5.6,80)', () => {
    const result = place([poi()]);
    const p = at(result.placed);
    expect(result.signOnly).toEqual([]);
    expect(result.placed).toHaveLength(1);
    expect(p).toMatchObject({
      poiId: 'a',
      kind: 'food',
      model: 'food-stall',
      segmentId: 'ha-giang',
      side: -1,
      distM: 80,
      halfWidthM: 4,
      halfDepthM: 3,
    });
    expect(p.x).toBeCloseTo(-10.5, 10);
    expect(p.y).toBeCloseTo(80, 10);
    expect(p.headingRad).toBeCloseTo(Math.PI / 2, 10);
    expect(p.sign.x).toBeCloseTo(-5.6, 10);
    expect(p.sign.y).toBeCloseTo(80, 10);
    expect(p.exclusion).toEqual({ x: p.x, y: p.y, radiusM: 7 });
    verifyGeometry(network(), [poi()], result);
  });
  it('chooses +6 before -6 for POIs 3 m apart (9 m width plus gap)', () => {
    const pois = [poi('a', 80), poi('b', 83)];
    const result = place(pois);
    expect(result.placed).toHaveLength(2);
    expect(at(result.placed, 1)).toMatchObject({ side: -1, distM: 89 });
    verifyGeometry(network(), pois, result);
  });
  it('places three colocated POIs at 80,90,70 in id order', () => {
    const pois = [poi('c'), poi('a'), poi('b')];
    const result = place(pois);
    expect(result.placed.map((p) => [p.poiId, p.distM, p.side])).toEqual([
      ['a', 80, -1],
      ['b', 90, -1],
      ['c', 70, -1],
    ]);
    verifyGeometry(network(), pois, result);
  });
  it('exhausts all shifts on the true side before switching sides', () => {
    const result = place([poi()], { guardRails: rails([-1]) });
    expect(at(result.placed)).toMatchObject({ side: 1, distM: 80 });
    verifyGeometry(network(), [poi()], result, rails([-1]));
  });
  it('tries the inclusive +30 m candidate before changing sides', () => {
    const result = place([poi()], { guardRails: rails([-1], 0, 105) });
    expect(at(result.placed)).toMatchObject({ side: -1, distM: 110 });
    verifyGeometry(network(), [poi()], result, rails([-1], 0, 105));
  });
  it('never tries +32 m when only that shift would clear the wall', () => {
    const result = place([poi()], { guardRails: rails([-1], 0, 107) });
    expect(at(result.placed)).toMatchObject({ side: 1, distM: 80 });
    verifyGeometry(network(), [poi()], result, rails([-1], 0, 107));
  });
  it('uses the true right side and points the frontage west', () => {
    const pois = [poi('right', 80, 20)];
    const result = place(pois);
    const p = at(result.placed);
    expect(p).toMatchObject({ side: 1, distM: 80 });
    expect(p.x).toBeCloseTo(10.5, 10);
    expect(Math.sin(p.headingRad)).toBeCloseTo(-1, 10);
    expect(Math.cos(p.headingRad)).toBeCloseTo(0, 10);
    verifyGeometry(network(), pois, result);
  });
  it('returns signOnly when both sides are walled', () => {
    expect(place([poi()], { guardRails: rails([-1, 1]) })).toEqual({ placed: [], signOnly: ['a'] });
  });
  it('blocks the whole footprint when a rail ends before the anchor', () => {
    const result = place([poi()], { guardRails: rails([-1], 50, 77) });
    expect(at(result.placed)).toMatchObject({ side: -1, distM: 82 });
  });
  it('shifts around a keepOut circle and falls back when no space remains', () => {
    const keepOut = [{ x: -10.5, y: 80, radiusM: 2.1 }];
    const result = place([poi()], { keepOut });
    expect(at(result.placed)).toMatchObject({ side: -1, distM: 88 });
    verifyGeometry(network(), [poi()], result, undefined, keepOut);
    expect(place([poi()], { keepOut: [{ x: 0, y: 80, radiusM: 100 }] })).toEqual({
      placed: [],
      signOnly: ['a'],
    });
  });
  it.each([0, 200])('clamps candidates at endpoint %s without leaving the segment', (distM) => {
    const pois = [poi('a', distM), poi('b', distM)];
    const result = place(pois);
    expect(result.placed.map((p) => p.distM)).toEqual(distM === 0 ? [0, 10] : [200, 190]);
    verifyGeometry(network(), pois, result);
  });
  it('checks the opposite arm of a hairpin, including rotated footprints', () => {
    const net = network([
      segment('ha-giang', [
        [0, 0],
        [0, 100],
        [9, 110],
        [18, 100],
        [18, 0],
      ]),
    ]);
    const pois = [poi('a', 80, 10), poi('b', 105, 10, 105), poi('c', 150, 10, 80)];
    const result = place(pois, { network: net });
    expect(result.placed.length).toBeGreaterThan(0);
    const first = at(result.placed);
    expect(first.side === -1 || first.distM !== 80).toBe(true);
    verifyGeometry(net, pois, result);
  });
  it('checks every segment at a crossing, not just the POI road', () => {
    const net = network([
      segment(),
      segment('cross', [
        [-100, 80],
        [100, 80],
      ]),
    ]);
    const pois = [poi()];
    const result = place(pois, { network: net });
    expect(at(result.placed)).toMatchObject({ distM: 92, side: -1 });
    verifyGeometry(net, pois, result);
  });
  it('honors branch segmentId and ignores segment stops', () => {
    const main = segment();
    main.stops = [
      {
        id: 'stop',
        name: 'Stop',
        kind: 'checkin',
        distM: 50,
        offsetM: 0,
        ...projection.toLatLon({ x: 0, y: 50 }),
      },
    ];
    const net = network([
      main,
      segment('branch', [
        [100, 0],
        [100, 200],
      ]),
    ]);
    const pois = [poi('branch-poi', 40, 80, 40, 'branch')];
    const result = place(pois, { network: net });
    expect(result.placed).toHaveLength(1);
    expect(at(result.placed)).toMatchObject({ segmentId: 'branch', distM: 40 });
    verifyGeometry(net, pois, result);
    expect(place([], { network: net })).toEqual({ placed: [], signOnly: [] });
  });
  it('sorts by segmentId, original distance, id and is deterministic under reversal', () => {
    const net = network([
      segment(),
      segment('branch', [
        [100, 0],
        [100, 200],
      ]),
    ]);
    const pois = [poi('z', 90), poi('b'), poi('a'), poi('branch-poi', 40, 80, 40, 'branch')];
    const result = place(pois, { network: net });
    expect(result.placed.map((p) => p.poiId)).toEqual(['branch-poi', 'a', 'b', 'z']);
    expect(place(pois, { network: net })).toEqual(result);
    expect(place([...pois].reverse(), { network: net })).toEqual(result);
  });
  it('preserves clearance, gaps, bounded shifts and exactly-once accounting on generated roads', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.array(fc.record({ distM: fc.integer({ min: 0, max: 200 }), side: fc.boolean() }), {
          minLength: 1,
          maxLength: 16,
        }),
        (curved, entries) => {
          const road = curved
            ? segment('ha-giang', [
                [0, 0],
                [0, 70],
                [30, 110],
                [30, 210],
              ])
            : segment();
          const net = network([road]);
          const pois = entries.map((entry, i) => {
            const anchor = sampleRouteAt(road.points, entry.distM);
            const side = entry.side ? 1 : -1;
            return poi(
              `poi-${i}`,
              entry.distM,
              anchor.x + Math.cos(anchor.headingRad) * side * 20,
              anchor.y - Math.sin(anchor.headingRad) * side * 20,
            );
          });
          const result = place(pois, { network: net });
          expect(result.placed.length).toBeGreaterThan(0);
          verifyGeometry(net, pois, result);
        },
      ),
      { numRuns: 80, seed: 321 },
    );
  });
});

describe('independent geometry oracle', () => {
  const square = [
    { x: -1, y: -1 },
    { x: 1, y: -1 },
    { x: 1, y: 1 },
    { x: -1, y: 1 },
  ];
  it('detects edge crossings without relying on corner containment', () => {
    expect(edgeDistance({ x: -2, y: 0 }, { x: 2, y: 0 }, { x: 0, y: -2 }, { x: 0, y: 2 })).toBe(0);
    const horizontal = square.map((p) => ({ x: p.x * 4, y: p.y / 2 }));
    const vertical = square.map((p) => ({ x: p.x / 2, y: p.y * 4 }));
    expect(polygonGap(horizontal, vertical)).toBe(0);
  });
  it('measures positive gaps and circle containment exactly', () => {
    expect(
      polygonGap(
        square,
        square.map((p) => ({ x: p.x + 3, y: p.y })),
      ),
    ).toBe(1);
    expect(circleGap(square, { x: 0, y: 0 })).toBe(0);
    expect(circleGap(square, { x: 2, y: 2 })).toBeCloseTo(Math.SQRT2, 12);
  });
});
