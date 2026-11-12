import { describe, expect, it } from 'vitest';
import type { River } from '@phuot/shared';

import { haGiangWater } from './water.ts';
import { haGiangRoute } from './routes.ts';

// Independent segment projection oracle; no production proximity or ceiling helpers.
const segments = haGiangRoute.points.slice(1).map((b, i) => {
  const a = haGiangRoute.points[i]!;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    a,
    b,
    dx,
    dy,
    lengthSquared: dx * dx + dy * dy,
    minX: Math.min(a.x, b.x),
    maxX: Math.max(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxY: Math.max(a.y, b.y),
  };
});

function nearestRoad(p: River['points'][number]) {
  let distanceSquared = Infinity;
  let elevM = NaN;
  for (const s of segments) {
    // A bounding-box lower bound can only skip segments farther than the current best.
    const boxDx = Math.max(s.minX - p.x, 0, p.x - s.maxX);
    const boxDy = Math.max(s.minY - p.y, 0, p.y - s.maxY);
    if (boxDx * boxDx + boxDy * boxDy > distanceSquared) continue;
    const t =
      s.lengthSquared === 0
        ? 0
        : Math.min(1, Math.max(0, ((p.x - s.a.x) * s.dx + (p.y - s.a.y) * s.dy) / s.lengthSquared));
    const dx = p.x - (s.a.x + t * s.dx);
    const dy = p.y - (s.a.y + t * s.dy);
    const candidate = dx * dx + dy * dy;
    if (candidate < distanceSquared) {
      distanceSquared = candidate;
      elevM = s.a.elevM + t * (s.b.elevM - s.a.elevM);
    }
  }
  return { distanceM: Math.sqrt(distanceSquared), elevM };
}

function auditWater() {
  let total = 0;
  let checked = 0;
  let near = 0;
  const violations: string[] = [];
  for (const river of haGiangWater.rivers) {
    for (const p of river.points) {
      total++;
      const road = nearestRoad(p);
      // Count only points for which a finite distance and interpolated elevation were found.
      if (!Number.isFinite(road.distanceM) || !Number.isFinite(road.elevM)) continue;
      checked++;
      if (road.distanceM <= river.widthM / 2 + 32) {
        near++;
        const ceilingM = road.elevM - 1.5 + 0.11;
        if (p.levelM > ceilingM)
          violations.push(`${river.id} at (${p.x}, ${p.y}): ${p.levelM} > ${ceilingM}`);
      }
    }
  }
  return { total, checked, near, violations };
}
const audit = auditWater();

describe('haGiangWater road ceiling acceptance', () => {
  it('keeps every water point near the road below interpolated road elevation minus freeboard', () => {
    expect(
      audit.violations,
      `${audit.violations.length}/${audit.near} near-road points violate the ceiling; ${audit.checked}/${audit.total} distances checked`,
    ).toEqual([]);
  });

  it('has water and checks the distance of every point, even if none remain near the road', () => {
    expect(audit.total).toBeGreaterThan(0);
    expect(audit.checked).toBe(audit.total);
  });
});
