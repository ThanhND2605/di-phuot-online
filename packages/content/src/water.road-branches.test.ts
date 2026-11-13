import { describe, expect, it } from 'vitest';
import type { River } from '@phuot/shared';

import { haGiangWater } from './water.ts';
import { haGiangRoute } from './routes.ts';

const radiusFor = (river: River) => river.widthM / 2 + 32;
const segments = haGiangRoute.points.slice(1).map((b, i) => {
  const a = haGiangRoute.points[i]!;
  return {
    a,
    b,
    dx: b.x - a.x,
    dy: b.y - a.y,
    lengthSquared: (b.x - a.x) ** 2 + (b.y - a.y) ** 2,
    minX: Math.min(a.x, b.x),
    maxX: Math.max(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxY: Math.max(a.y, b.y),
  };
});

function auditWater() {
  const violations: string[] = [];
  let checkedPairs = 0;
  for (const river of haGiangWater.rivers) {
    const radius = radiusFor(river);
    const radiusSquared = radius * radius;
    for (const p of river.points) {
      for (const s of segments) {
        const boxDx = Math.max(s.minX - p.x, 0, p.x - s.maxX);
        const boxDy = Math.max(s.minY - p.y, 0, p.y - s.maxY);
        if (boxDx * boxDx + boxDy * boxDy > radiusSquared) continue;
        const t =
          s.lengthSquared === 0
            ? 0
            : Math.min(
                1,
                Math.max(0, ((p.x - s.a.x) * s.dx + (p.y - s.a.y) * s.dy) / s.lengthSquared),
              );
        const projectedX = s.a.x + t * s.dx;
        const projectedY = s.a.y + t * s.dy;
        const dx = p.x - projectedX;
        const dy = p.y - projectedY;
        if (dx * dx + dy * dy > radiusSquared) continue;
        checkedPairs++;
        const roadElevation = s.a.elevM + t * (s.b.elevM - s.a.elevM);
        const ceilingM = roadElevation - 1.5 + 0.11;
        if (p.levelM > ceilingM)
          violations.push(
            `${river.id} at (${p.x}, ${p.y}): level ${p.levelM}, ceiling ${ceilingM}`,
          );
      }
    }
  }
  return { checkedPairs, violations };
}

const audit = auditWater();

describe('haGiangWater ceilings across every nearby road branch', () => {
  it('keeps every water point below every nearby segment ceiling', () => {
    expect(
      audit.violations,
      `${audit.violations.length} violations among ${audit.checkedPairs} checked (point, segment) pairs`,
    ).toEqual([]);
  });

  it('checks at least one nearby (point, segment) pair', () => {
    expect(audit.checkedPairs).toBeGreaterThan(0);
  });
});
