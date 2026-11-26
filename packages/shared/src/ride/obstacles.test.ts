import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  BIKE_RADIUS_M,
  insideObstacle,
  isSolidObstacle,
  sweepObstacles,
  type Obstacle,
} from './obstacles.ts';

const tree: Obstacle = { shape: 'circle', kind: 'tree', x: 10, y: 0, radiusM: 0.3 };
const box: Obstacle = {
  shape: 'box',
  kind: 'house',
  x: 10,
  y: 0,
  halfWidthM: 1,
  halfLengthM: 3,
  headingRad: 0,
};

// Independent signed distance oracle, used only by the property test.
// A rounded inflated boundary has signed distance +0.5 from the original shape.
function distanceToShape(obstacle: Obstacle, x: number, y: number): number {
  const dx = x - obstacle.x;
  const dy = y - obstacle.y;
  if (obstacle.shape === 'circle') return Math.hypot(dx, dy) - obstacle.radiusM;
  const width = dx * Math.cos(obstacle.headingRad) - dy * Math.sin(obstacle.headingRad);
  const length = dx * Math.sin(obstacle.headingRad) + dy * Math.cos(obstacle.headingRad);
  const qw = Math.abs(width) - obstacle.halfWidthM;
  const ql = Math.abs(length) - obstacle.halfLengthM;
  return Math.hypot(Math.max(qw, 0), Math.max(ql, 0)) + Math.min(Math.max(qw, ql), 0);
}

const finite = (min: number, max: number) => fc.double({ min, max, noNaN: true });
const position = fc.record({ x: finite(-20, 20), y: finite(-20, 20) });
const obstacleArb: fc.Arbitrary<Obstacle> = fc.oneof(
  fc.record({
    shape: fc.constant('circle' as const),
    kind: fc.constantFrom('tree' as const, 'rock' as const, 'corn' as const),
    x: finite(-10, 10),
    y: finite(-10, 10),
    radiusM: finite(0.2, 4),
  }),
  fc.record({
    shape: fc.constant('box' as const),
    kind: fc.constantFrom('house' as const, 'terrace' as const, 'corn' as const),
    x: finite(-10, 10),
    y: finite(-10, 10),
    halfWidthM: finite(0.2, 4),
    halfLengthM: finite(0.2, 4),
    headingRad: finite(-Math.PI, Math.PI),
  }),
);

describe('E6 obstacle geometry acceptance', () => {
  it('1. circle contact includes the 0.5 m bike radius and outward normal', () => {
    expect(BIKE_RADIUS_M).toBe(0.5);
    const hit = sweepObstacles([tree], 0, 0, 20, 0);
    if (!hit) throw new Error('Expected circle contact');
    expect(Math.abs(hit.t - 0.46)).toBeLessThanOrEqual(1e-9);
    expect(hit.normalX).toBeCloseTo(-1, 9);
    expect(hit.normalY).toBeCloseTo(0, 9);
    expect(hit.obstacle).toBe(tree);
  });

  it('2. circle near misses distinguish y=0.79 from y=0.81', () => {
    expect(sweepObstacles([tree], 0, 2, 20, 2)).toBeNull();
    const hit = sweepObstacles([tree], 0, 0.79, 20, 0.79);
    if (!hit) throw new Error('Expected near-tangent circle contact');
    expect(hit.obstacle).toBe(tree);
    expect(sweepObstacles([tree], 0, 0.81, 20, 0.81)).toBeNull();
  });

  it('3. box length follows north at heading 0 and east at pi/2', () => {
    for (const [headingRad, expectedT] of [
      [0, 0.425],
      [Math.PI / 2, 0.325],
    ] as const) {
      const hit = sweepObstacles([{ ...box, headingRad }], 0, 0, 20, 0);
      if (!hit) throw new Error('Expected box contact');
      expect(Math.abs(hit.t - expectedT)).toBeLessThanOrEqual(1e-9);
      expect(hit.normalX).toBeCloseTo(-1, 9);
      expect(hit.normalY).toBeCloseTo(0, 9);
    }
  });

  it('4. box corners are rounded by the bike radius rather than square-expanded', () => {
    const hit = sweepObstacles([{ ...box, x: 0, halfLengthM: 1 }], 5, 5, 0, 0);
    if (!hit) throw new Error('Expected rounded corner contact');
    const contact = 1 + 0.5 / Math.SQRT2;
    expect(Math.abs(hit.t - (5 - contact) / 5)).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(5 - 5 * hit.t - contact)).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(hit.normalX - 1 / Math.SQRT2)).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(hit.normalY - 1 / Math.SQRT2)).toBeLessThanOrEqual(1e-6);
  });

  it('5. ignores starting containment but still finds a later obstacle', () => {
    // Start outside the own footprint but inside its inflation, for both shapes.
    for (const containing of [
      { ...tree, x: 0 },
      { ...box, x: 0, halfWidthM: 0.3 },
    ]) {
      expect(sweepObstacles([containing], 0.4, 0, 20, 0)).toBeNull();
      const hit = sweepObstacles([containing, tree], 0.4, 0, 20, 0);
      if (!hit) throw new Error('Expected later obstacle despite initial containment');
      expect(hit.obstacle).toBe(tree);
      expect(hit.t).toBeCloseTo((9.2 - 0.4) / (20 - 0.4), 9);
    }
  });

  it('6. nearest solid wins; corn is traversable and containment uses its own footprint', () => {
    for (const kind of ['tree', 'house', 'rock', 'terrace'] as const) {
      expect(isSolidObstacle(kind)).toBe(true);
    }
    expect(isSolidObstacle('corn')).toBe(false);
    const nearer: Obstacle = { ...tree, x: 5 };
    const corn: Obstacle = { ...box, kind: 'corn', x: 2 };
    const hit = sweepObstacles([tree, corn, nearer], 0, 0, 20, 0);
    if (!hit) throw new Error('Expected nearest solid contact');
    expect(hit.obstacle).toBe(nearer);
    expect(hit.t).toBeCloseTo(0.21, 9);
    expect(sweepObstacles([corn], 0, 0, 20, 0)).toBeNull();
    expect(insideObstacle(corn, 2, 0)).toBe(true);
    expect(insideObstacle(corn, 3.01, 0)).toBe(false);
    expect(insideObstacle(corn, 2, 3.01)).toBe(false);
    const rotated: Obstacle = { ...corn, headingRad: Math.PI / 2 };
    expect(insideObstacle(rotated, 4.99, 0)).toBe(true);
    expect(insideObstacle(rotated, 5.01, 0)).toBe(false);
    expect(insideObstacle(tree, 10, 0)).toBe(true);
    expect(insideObstacle(tree, 10.31, 0)).toBe(false);
  });

  it('7. rejects non-finite geometry and invalid dimensions by RangeError; stationary is null', () => {
    for (const invalid of [NaN, Infinity, -Infinity]) {
      for (let coordinate = 0; coordinate < 4; coordinate++) {
        const segment: [number, number, number, number] = [0, 0, 20, 0];
        segment[coordinate] = invalid;
        expect(() => sweepObstacles([tree], ...segment)).toThrow(RangeError);
      }
      for (const obstacle of [
        { ...tree, x: invalid },
        { ...tree, y: invalid },
        { ...tree, radiusM: invalid },
        { ...box, halfLengthM: invalid },
        { ...box, halfWidthM: invalid },
        { ...box, headingRad: invalid },
      ]) {
        expect(() => sweepObstacles([obstacle], 0, 0, 20, 0)).toThrow(RangeError);
      }
    }
    for (const obstacle of [
      { ...tree, radiusM: 0 },
      { ...tree, radiusM: -1 },
      { ...box, halfWidthM: -1 },
      { ...box, halfWidthM: 0 },
      { ...box, halfLengthM: 0 },
    ]) {
      expect(() => sweepObstacles([obstacle], 0, 0, 20, 0)).toThrow(RangeError);
    }
    expect(sweepObstacles([tree], 0, 0, 0, 0)).toBeNull();
  });

  it('8. seeded sweeps touch the inflated boundary before any other eligible solid', () => {
    fc.assert(
      fc.property(
        fc.array(obstacleArb, { minLength: 1, maxLength: 12 }),
        position,
        position,
        (obstacles, from, to) => {
          const hit = sweepObstacles(obstacles, from.x, from.y, to.x, to.y);
          if (!hit) return;
          expect(hit.t).toBeGreaterThanOrEqual(0);
          expect(hit.t).toBeLessThanOrEqual(1);
          expect(obstacles).toContain(hit.obstacle);
          expect(hit.obstacle.kind).not.toBe('corn');
          const x = from.x + (to.x - from.x) * hit.t;
          const y = from.y + (to.y - from.y) * hit.t;
          expect(Math.abs(distanceToShape(hit.obstacle, x, y) - 0.5)).toBeLessThanOrEqual(1e-6);
          expect(Math.abs(Math.hypot(hit.normalX, hit.normalY) - 1)).toBeLessThanOrEqual(1e-6);
          const eligible = obstacles.filter(
            (obstacle) =>
              obstacle.kind !== 'corn' && distanceToShape(obstacle, from.x, from.y) > 0.5,
          );
          const before = Math.max(0, hit.t - 1e-6);
          const samples = [
            before,
            ...Array.from({ length: Math.ceil(before * 200) }, (_, i) => i / 200),
          ];
          for (const t of samples) {
            for (const obstacle of eligible) {
              expect(
                distanceToShape(
                  obstacle,
                  from.x + (to.x - from.x) * t,
                  from.y + (to.y - from.y) * t,
                ),
              ).toBeGreaterThanOrEqual(0.5 - 1e-9);
            }
          }
        },
      ),
      {
        seed: 66008,
        numRuns: 200,
        examples: [
          [[tree], { x: 0, y: 0 }, { x: 20, y: 0 }],
          [[{ ...box, x: 0, halfLengthM: 1 }], { x: 5, y: 5 }, { x: 0, y: 0 }],
        ],
      },
    );
  });
});
