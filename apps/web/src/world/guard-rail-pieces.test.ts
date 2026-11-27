import { describe, expect, it } from 'vitest';
import { sampleRouteAt, type RoutePointLike } from '@phuot/shared';
import { guardRailPieces } from './guard-rail-pieces';

const straight = [
  { x: 0, y: 0, elevM: 0, distM: 0 },
  { x: 0, y: 100, elevM: 0, distM: 100 },
];
const curve = [
  straight[0]!,
  { x: 0, y: 10, elevM: 0, distM: 10 },
  { x: 10, y: 20, elevM: 0, distM: 24.142 },
  { x: 30, y: 20, elevM: 0, distM: 44.142 },
];
describe('guard rail pieces', () => {
  it('fits blocks to the span and spaces posts evenly including both ends', () => {
    const pieces = guardRailPieces(straight, [{ fromM: 0, toM: 25, side: 1 }], 2.9, () => 5);
    const walls = pieces.filter((p) => p.kind === 'wall');
    const posts = pieces.filter((p) => p.kind === 'post');
    expect(walls).toHaveLength(13);
    expect(posts).toHaveLength(4);
    expect(posts.map((p) => p.distM)).toEqual([0, 25 / 3, 50 / 3, 25]);
    expect(walls.every((p) => p.lengthM < 2 && p.heightM === 0.6)).toBe(true);
    expect(posts.every((p) => p.x - p.widthM / 2 >= 4.4 && p.heightM === 0.9)).toBe(true);
  });
  for (const [name, points] of [
    ['straight', straight],
    ['curve', curve],
  ] as const) {
    for (const side of [-1, 1] as const) {
      it(`aligns the inner face and side on ${name}, side ${side}`, () => {
        const pieces = guardRailPieces(points, [{ fromM: 0, toM: 40, side }], 2.9, (x, y) => x + y);
        for (const p of pieces) {
          const center = sampleRouteAt(points, p.distM);
          const lateral =
            (p.x - center.x) * Math.cos(center.headingRad) -
            (p.y - center.y) * Math.sin(center.headingRad);
          expect(Math.sign(lateral)).toBe(side);
          expect(p.headingRad).toBe(center.headingRad);
          if (p.kind === 'wall') expect(Math.abs(lateral) - p.widthM / 2).toBeCloseTo(4.4, 10);
          expect(p.baseM).toBe(p.x + p.y);
        }
      });
    }
  }
  it('is deterministic and empty spans need no geometry', () => {
    const points: RoutePointLike[] = straight;
    const spans = [{ fromM: 3, toM: 4, side: -1 as const }];
    expect(guardRailPieces(points, spans, 2.9, () => 8)).toEqual(
      guardRailPieces(points, spans, 2.9, () => 8),
    );
    expect(guardRailPieces(points, [], 2.9, () => 8)).toEqual([]);
    expect(
      guardRailPieces(points, spans, 2.9, () => 8).filter((p) => p.kind === 'wall'),
    ).toHaveLength(1);
  });
});
