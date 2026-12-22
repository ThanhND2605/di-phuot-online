import { expect, it } from 'vitest';
import {
  branchLandmarks,
  haGiangGuardRails,
  haGiangNetwork,
  haGiangPois,
  landmarks,
  poiBuildingCatalog,
} from '@phuot/content';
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

it('catalog supplies exactly the four approved models and half dimensions', () => {
  expect([...poiBuildingCatalog].sort((a, b) => a.kind.localeCompare(b.kind))).toEqual([
    { kind: 'food', model: 'food-stall', halfWidthM: 4, halfDepthM: 3 },
    { kind: 'fuel', model: 'fuel-station', halfWidthM: 5, halfDepthM: 4 },
    { kind: 'lodging', model: 'homestay', halfWidthM: 5, halfDepthM: 4.5 },
    { kind: 'repair', model: 'repair-shop', halfWidthM: 3.5, halfDepthM: 3 },
  ]);
});
it('places at least 85% of 267 real POIs while satisfying all geometry constraints', () => {
  const pois = haGiangPois.pois;
  expect(pois).toHaveLength(267);
  expect(
    Object.fromEntries(
      ['food', 'lodging', 'repair', 'fuel'].map((kind) => [
        kind,
        pois.filter((p) => p.kind === kind).length,
      ]),
    ),
  ).toEqual({ food: 109, lodging: 90, repair: 44, fuel: 24 });
  const projection = createLocalProjection(haGiangNetwork.origin);
  const keepOut = [...landmarks, ...branchLandmarks].map((l) => ({
    ...projection.toLocal(l),
    radiusM: l.exclusionM,
  }));
  const result = placePoiBuildings({
    network: haGiangNetwork,
    mainSegmentId: 'ha-giang',
    pois,
    catalog: poiBuildingCatalog,
    guardRails: haGiangGuardRails,
    keepOut,
  });
  expect(result.placed.length).toBeGreaterThanOrEqual(227); // ceil(267 * .85) = 227.
  for (const p of result.placed) {
    const def = poiBuildingCatalog.find((d) => d.kind === p.kind);
    if (def === undefined) throw new Error(`Missing catalog kind ${p.kind}`);
    expect(p).toMatchObject({
      model: def.model,
      halfWidthM: def.halfWidthM,
      halfDepthM: def.halfDepthM,
    });
  }
  verifyGeometry(haGiangNetwork, pois, result, haGiangGuardRails, keepOut);
}, 60_000);
