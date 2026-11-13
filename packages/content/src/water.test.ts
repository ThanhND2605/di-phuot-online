import { describe, expect, it } from 'vitest';
import type { River } from '@phuot/shared';

import { haGiangWater } from './water.ts';
import haGiangJson from '../routes/ha-giang.json';
import { haGiangRoute } from './routes.ts';

function length(river: River): number {
  return river.points.slice(1).reduce((total, p, i) => {
    const prev = river.points[i]!;
    return total + Math.hypot(p.x - prev.x, p.y - prev.y);
  }, 0);
}

describe('haGiangWater acceptance with real terrain', () => {
  it('credits OpenStreetMap and provides rivers for the actual route', () => {
    expect(
      haGiangWater.attribution.some((credit: string) => credit.includes('OpenStreetMap')),
    ).toBe(true);
    expect(haGiangWater.routeId).toBe(haGiangRoute.id);
    expect(haGiangWater.rivers.length).toBeGreaterThanOrEqual(1);
  });

  it('contains at least one named Nho Quế river', () => {
    expect(
      haGiangWater.rivers.filter((river: River) => /Nho Quế/i.test(river.name)).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('places Nho Quế below the Mã Pí Lèng road near kilometre 154', () => {
    expect(haGiangRoute.points.length).toBeGreaterThan(0);
    const road = haGiangRoute.points.reduce((nearest, p) =>
      Math.abs(p.distM - 154_000) < Math.abs(nearest.distM - 154_000) ? p : nearest,
    );
    const candidates = haGiangWater.rivers
      .filter((river: River) => /Nho Quế/i.test(river.name))
      .flatMap((river: River) => river.points)
      .filter(
        (p: River['points'][number]) =>
          Math.hypot(p.x - road.x, p.y - road.y) <= 1300 &&
          p.levelM >= 380 &&
          p.levelM <= 520 &&
          road.elevM - p.levelM >= 400,
      );
    // One point must satisfy distance, absolute elevation and vertical drop together.
    expect(candidates.length).toBeGreaterThanOrEqual(1);
  });

  it('contains at least 3 km of Nho Quế centreline', () => {
    const rivers = haGiangWater.rivers.filter((river: River) => /Nho Quế/i.test(river.name));
    expect(
      rivers.reduce((total: number, river: River) => total + length(river), 0),
    ).toBeGreaterThanOrEqual(3000);
  });

  it('keeps plausible elevations, positive sampling intervals <=17 m, and runs >=100 m', () => {
    expect(haGiangWater.rivers.length).toBeGreaterThan(0);
    for (const river of haGiangWater.rivers) {
      expect(river.points.length).toBeGreaterThanOrEqual(2);
      expect(length(river)).toBeGreaterThanOrEqual(100);
      river.points.forEach((p: River['points'][number], i: number) => {
        expect(p.levelM).toBeGreaterThanOrEqual(50);
        expect(p.levelM).toBeLessThanOrEqual(2000);
        if (i > 0) {
          const prev = river.points[i - 1]!;
          const step = Math.hypot(p.x - prev.x, p.y - prev.y);
          expect(step).toBeGreaterThan(0);
          expect(step).toBeLessThanOrEqual(17);
        }
      });
    }
  });

  it('keeps every water point within the terrain corridor including tile margins', () => {
    expect(haGiangWater.rivers.length).toBeGreaterThan(0);
    // The terrain corridor is generated from the source polyline, not the denser runtime spline.
    expect(haGiangJson.points.length).toBeGreaterThan(0);
    for (const river of haGiangWater.rivers) {
      for (const p of river.points) {
        let nearest = Infinity;
        for (const road of haGiangJson.points)
          nearest = Math.min(nearest, Math.hypot(p.x - road.x, p.y - road.y));
        expect(nearest, `${river.id} at (${p.x}, ${p.y})`).toBeLessThanOrEqual(2200);
      }
    }
  });
});
