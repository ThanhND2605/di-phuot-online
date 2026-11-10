import { describe, expect, it } from 'vitest';

import { RouteSchema, parseRoute } from './schema.ts';

function validRoute() {
  return {
    schemaVersion: 1,
    id: 'ha-giang-meo-vac',
    name: 'Hà Giang to Mèo Vạc',
    attribution: ['OpenStreetMap'],
    generatedAt: '2026-11-10T00:00:00Z',
    origin: { lat: 22.82, lon: 104.98 },
    lengthM: 200,
    points: [
      { lat: 22.82, lon: 104.98, x: 0, y: 0, elevM: 100, distM: 0 },
      { lat: 22.821, lon: 104.981, x: 100, y: 100, elevM: 110, distM: 100 },
      { lat: 22.822, lon: 104.982, x: 200, y: 200, elevM: 120, distM: 200 },
    ],
    stops: [
      {
        id: 'ha-giang',
        name: 'Hà Giang',
        kind: 'start',
        lat: 22.82,
        lon: 104.98,
        distM: 0,
        offsetM: 0,
      },
      {
        id: 'meo-vac',
        name: 'Mèo Vạc',
        kind: 'finish',
        lat: 22.822,
        lon: 104.982,
        distM: 200,
        offsetM: 5,
      },
    ],
  };
}

describe('RouteSchema', () => {
  it('parses a valid route with three points and two stops', () => {
    const route = validRoute();
    expect(parseRoute(route)).toEqual(route);
  });

  it('rejects missing and unknown fields', () => {
    const missingName: Partial<ReturnType<typeof validRoute>> = validRoute();
    delete missingName.name;
    expect(RouteSchema.safeParse(missingName).success).toBe(false);
    expect(RouteSchema.safeParse({ ...validRoute(), unexpected: true }).success).toBe(false);
    expect(
      RouteSchema.safeParse({ ...validRoute(), points: [{ ...validRoute().points[0], extra: 1 }] })
        .success,
    ).toBe(false);
  });

  it.each([
    [
      'latitude outside bounds',
      (route: ReturnType<typeof validRoute>) => (route.points[1]!.lat = 91),
    ],
    [
      'non-finite local coordinate',
      (route: ReturnType<typeof validRoute>) => (route.points[1]!.x = Infinity),
    ],
    [
      'nonzero first distance',
      (route: ReturnType<typeof validRoute>) => (route.points[0]!.distM = 1),
    ],
    [
      'decreasing point distance',
      (route: ReturnType<typeof validRoute>) => (route.points[2]!.distM = 99),
    ],
    [
      'equal point distance',
      (route: ReturnType<typeof validRoute>) => (route.points[2]!.distM = 100),
    ],
    [
      'last point beyond length tolerance',
      (route: ReturnType<typeof validRoute>) => (route.points[2]!.distM = 202),
    ],
    [
      'stop beyond route length',
      (route: ReturnType<typeof validRoute>) => (route.stops[1]!.distM = 202),
    ],
    ['stops out of order', (route: ReturnType<typeof validRoute>) => (route.stops[0]!.distM = 201)],
    [
      'duplicate stop ID',
      (route: ReturnType<typeof validRoute>) => (route.stops[1]!.id = 'ha-giang'),
    ],
    ['invalid route slug', (route: ReturnType<typeof validRoute>) => (route.id = 'Ha Giang')],
    [
      'invalid timestamp',
      (route: ReturnType<typeof validRoute>) => (route.generatedAt = 'yesterday'),
    ],
  ])('rejects %s', (_label, change) => {
    const route = validRoute();
    change(route);
    expect(RouteSchema.safeParse(route).success).toBe(false);
  });

  it('includes issue paths in parseRoute errors', () => {
    const route = validRoute();
    route.points[2]!.distM = 100;
    route.stops[1]!.id = 'ha-giang';
    expect(() => parseRoute(route)).toThrow(/points\.2\.distM:[\s\S]*stops\.1\.id:/);
  });
});
