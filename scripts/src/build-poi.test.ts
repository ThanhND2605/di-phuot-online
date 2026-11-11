import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS_M, PoiFileSchema, RouteSchema, type Poi, type PoiKind } from '@phuot/shared';
import { buildPois, classifyElement, type ManualPoi, type OverpassElement } from './build-poi.ts';

// Independent inverse of the local projection: north = R * Δlat(rad),
// east = R * cos(23°) * Δlon(rad). No production projection helper in this oracle.
const origin = { lat: 23, lon: 105 };
const metersPerDegree = (EARTH_RADIUS_M * Math.PI) / 180;
function at(x: number, y: number) {
  return {
    lat: origin.lat + y / metersPerDegree,
    lon: origin.lon + x / (metersPerDegree * Math.cos((23 * Math.PI) / 180)),
  };
}

const route = RouteSchema.parse({
  schemaVersion: 1,
  id: 'test-route',
  name: 'Straight 2 km route',
  attribution: ['© OpenStreetMap contributors'],
  generatedAt: '2026-11-11T00:00:00Z',
  origin,
  lengthM: 2000,
  points: [0, 1000, 2000].map((y) => ({ ...at(0, y), x: 0, y, elevM: 100, distM: y })),
  stops: [],
});

function node(
  id: number,
  x: number,
  y: number,
  tags: Record<string, string> = { amenity: 'fuel' },
): OverpassElement {
  return { type: 'node', id, ...at(x, y), tags };
}

function poiById(pois: Poi[], id: string): Poi {
  const poi = pois.find((candidate) => candidate.id === id);
  if (poi === undefined) throw new Error(`Expected POI ${id}`);
  return poi;
}

describe('classifyElement acceptance', () => {
  it.each<[Record<string, string>, PoiKind]>([
    [{ amenity: 'fuel' }, 'fuel'],
    [{ amenity: 'restaurant' }, 'food'],
    [{ amenity: 'cafe' }, 'food'],
    [{ amenity: 'fast_food' }, 'food'],
    [{ tourism: 'guest_house' }, 'lodging'],
    [{ tourism: 'hostel' }, 'lodging'],
    [{ tourism: 'hotel' }, 'lodging'],
    [{ tourism: 'motel' }, 'lodging'],
    [{ shop: 'motorcycle_repair' }, 'repair'],
    [{ shop: 'motorcycle' }, 'repair'],
    [{ craft: 'motorcycle_repair' }, 'repair'],
    [{ 'service:vehicle:motorcycle': 'yes' }, 'repair'],
  ])('classifies %j as %s', (tags, kind) => {
    expect(classifyElement(tags)).toBe(kind);
  });

  it.each<Record<string, string>>([
    {},
    { amenity: 'school' },
    { tourism: 'viewpoint' },
    { shop: 'car_repair' },
    { craft: 'car_repair' },
    { 'service:vehicle:motorcycle': 'no' },
  ])('ignores unrelated tags %j', (tags) => {
    expect(classifyElement(tags)).toBeUndefined();
  });
});

describe('buildPois acceptance', () => {
  it('uses way center and emits the OSM identity and original coordinates', () => {
    const center = at(-60, 1400);
    const { pois } = buildPois(
      [{ type: 'way', id: 456, center, tags: { tourism: 'hotel', name: 'Nhà nghỉ' } }],
      route,
    );
    expect(pois).toHaveLength(1);
    expect(poiById(pois, 'lodging-way-456')).toEqual({
      id: 'lodging-way-456',
      osmId: 'way/456',
      kind: 'lodging',
      name: 'Nhà nghỉ',
      ...center,
      distM: expect.closeTo(1400, 6),
      offsetM: expect.closeTo(60, 6),
    });
  });

  it('projects onto both segments with distances checked by hand', () => {
    const { pois } = buildPois([node(123, 120, 400), node(124, -60, 1400)], route);
    // (120,400) -> (0,400): t=400/1000=.4; dist=400, offset=120.
    // (-60,1400) -> (0,1400): t=.4 on segment 2; dist=1000+400=1400, offset=60.
    const first = poiById(pois, 'fuel-node-123');
    expect(first.distM).toBeCloseTo(400, 6);
    expect(first.offsetM).toBeCloseTo(120, 6);
    expect(first.osmId).toBe('node/123');
    const second = poiById(pois, 'fuel-node-124');
    expect(second.distM).toBeCloseTo(1400, 6);
    expect(second.offsetM).toBeCloseTo(60, 6);
  });

  it('clamps projection to an endpoint and uses Euclidean offset there', () => {
    // (30,-40) projects to start (0,0): offset=sqrt(30²+40²)=50, dist=0.
    const { pois } = buildPois([node(1, 30, -40)], route);
    const poi = poiById(pois, 'fuel-node-1');
    expect(poi.distM).toBe(0);
    expect(poi.offsetM).toBeCloseTo(50, 6);
  });

  it('filters offsets above 300 m while preserving an exact 300 m boundary', () => {
    // Latitude 0 and y=0 avoid roundoff from subtracting a nonzero projection origin.
    const boundaryRoute = RouteSchema.parse({
      ...route,
      origin: { lat: 0, lon: 0 },
      points: [0, 1000, 2000].map((x) => ({
        lat: 0,
        lon: x / metersPerDegree,
        x,
        y: 0,
        elevM: 100,
        distM: x,
      })),
    });
    const { pois } = buildPois(
      [
        {
          type: 'node',
          id: 1,
          lat: 300 / metersPerDegree,
          lon: 400 / metersPerDegree,
          tags: { amenity: 'fuel' },
        },
        {
          type: 'node',
          id: 2,
          lat: 301 / metersPerDegree,
          lon: 800 / metersPerDegree,
          tags: { amenity: 'fuel' },
        },
      ],
      boundaryRoute,
    );
    expect(pois.map((poi) => poi.id)).toEqual(['fuel-node-1']);
    expect(poiById(pois, 'fuel-node-1').offsetM).toBeCloseTo(300, 6);
  });

  it('ignores unclassified elements', () => {
    expect(buildPois([node(1, 0, 400, { amenity: 'school' })], route).pois).toEqual([]);
  });

  it.each([
    [{ 'name:vi': 'Tên Việt', name: 'English', amenity: 'fuel' }, 'Tên Việt'],
    [{ name: 'Tên gốc', amenity: 'fuel' }, 'Tên gốc'],
    [{ amenity: 'fuel' }, ''],
  ])('selects name from %j', (tags, name) => {
    const { pois } = buildPois([node(123, 0, 400, tags)], route);
    expect(poiById(pois, 'fuel-node-123').name).toBe(name);
  });

  it('merges same-kind POIs less than 100 m apart, preferring a name over offset', () => {
    const { pois } = buildPois(
      [node(1, 5, 400), node(2, 200, 450, { amenity: 'fuel', name: 'Có tên' })],
      route,
    );
    expect(pois.map((poi) => poi.id)).toEqual(['fuel-node-2']);
  });

  it.each([true, false])('breaks equally named=%s candidates by smaller offset', (named) => {
    const tags: Record<string, string> = named
      ? { amenity: 'fuel', name: 'Quán' }
      : { amenity: 'fuel' };
    const { pois } = buildPois([node(1, 100, 400, tags), node(2, 20, 450, tags)], route);
    expect(pois.map((poi) => poi.id)).toEqual(['fuel-node-2']);
  });

  it('uses along-route separation for merging even on opposite sides of the road', () => {
    const { pois } = buildPois([node(1, -250, 400), node(2, 200, 450)], route);
    expect(pois.map((poi) => poi.id)).toEqual(['fuel-node-2']);
  });

  it('keeps same-kind POIs at exactly 100 m separation', () => {
    // A zero origin avoids cancellation: (100 / metersPerDegree) * metersPerDegree = 100.
    const boundaryRoute = RouteSchema.parse({
      ...route,
      lengthM: 200,
      origin: { lat: 0, lon: 0 },
      points: [0, 100, 200].map((y) => ({
        lat: y / metersPerDegree,
        lon: 0,
        x: 0,
        y,
        elevM: 100,
        distM: y,
      })),
    });
    const elements: OverpassElement[] = [0, 100].map((y, i) => ({
      type: 'node',
      id: i + 1,
      lat: y / metersPerDegree,
      lon: 0,
      tags: { amenity: 'fuel' },
    }));
    const { pois } = buildPois(elements, boundaryRoute);
    expect(pois.map((poi) => poi.id)).toEqual(['fuel-node-1', 'fuel-node-2']);
  });

  it('keeps different kinds at the same location', () => {
    const { pois } = buildPois([node(1, 10, 400), node(2, 10, 400, { amenity: 'cafe' })], route);
    expect(pois.map((poi) => poi.id).sort()).toEqual(['food-node-2', 'fuel-node-1']);
  });

  it('sorts the output by increasing distM', () => {
    const { pois } = buildPois([node(3, 0, 1800), node(1, 0, 200), node(2, 0, 900)], route);
    expect(pois.map((poi) => poi.id)).toEqual(['fuel-node-1', 'fuel-node-2', 'fuel-node-3']);
    expect(pois.map((poi) => poi.distM)).toEqual([
      expect.closeTo(200, 6),
      expect.closeTo(900, 6),
      expect.closeTo(1800, 6),
    ]);
  });

  it('is deterministic after reversing inputs, including merge and sort ties', () => {
    const elements = [
      node(1, 20, 400),
      node(2, 20, 400),
      node(3, 20, 400, { amenity: 'cafe' }),
      node(4, 0, 1500),
    ];
    const supplements: ManualPoi[] = [
      { slug: 'quan-an', kind: 'food', name: 'Quán', ...at(0, 1000) },
      { slug: 'nha-nghi', kind: 'lodging', name: 'Nhà nghỉ', ...at(0, 1800) },
    ];
    const result = buildPois(elements, route, supplements);
    expect(result.pois).toHaveLength(5);
    expect(buildPois([...elements].reverse(), route, [...supplements].reverse())).toEqual(result);
  });

  it('adds and projects supplements with manual/<slug> source identities', () => {
    const manual: ManualPoi = { slug: 'sua-xe', kind: 'repair', name: 'Sửa xe', ...at(80, 1200) };
    const { pois, gaps } = buildPois([node(1, 0, 400)], route, [manual]);
    expect(pois).toHaveLength(2);
    const poi = pois.find((candidate) => candidate.osmId === 'manual/sua-xe');
    if (poi === undefined) throw new Error('Expected manual/sua-xe');
    expect(poi).toMatchObject({ kind: 'repair', name: 'Sửa xe', lat: manual.lat, lon: manual.lon });
    expect(poi.distM).toBeCloseTo(1200, 6);
    expect(poi.offsetM).toBeCloseTo(80, 6);
    expect(gaps.repair).toBeCloseTo(1.2, 6);
  });

  it('reports maximum gaps in km including both endpoints and absent kinds', () => {
    const { gaps } = buildPois(
      [
        node(1, 0, 400),
        node(2, 0, 1400),
        node(3, 0, 300, { amenity: 'cafe' }),
        node(4, 0, 1700, { tourism: 'hotel' }),
      ],
      route,
    );
    // Fuel: max(400,1000,600)/1000=1; food: max(300,1700)/1000=1.7;
    // lodging: max(1700,300)/1000=1.7; absent repair: 2000/1000=2.
    expect(gaps).toEqual({
      fuel: expect.closeTo(1, 6),
      food: expect.closeTo(1.7, 6),
      lodging: expect.closeTo(1.7, 6),
      repair: 2,
    });
  });

  it('reports a whole-route gap for every kind when no POIs exist', () => {
    expect(buildPois([], route)).toEqual({
      pois: [],
      gaps: { fuel: 2, food: 2, lodging: 2, repair: 2 },
    });
  });

  it('produces POIs accepted by the real PoiFileSchema', () => {
    const { pois } = buildPois(
      [node(123, 120, 400), node(2, -60, 1400, { amenity: 'cafe' })],
      route,
    );
    expect(pois).toHaveLength(2);
    const file = {
      schemaVersion: 1,
      routeId: route.id,
      generatedAt: route.generatedAt,
      attribution: route.attribution,
      pois,
    };
    expect(PoiFileSchema.parse(file)).toEqual(file);
  });
});
