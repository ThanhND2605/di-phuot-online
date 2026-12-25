import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BIKE_RADIUS_M, NO_DODGE, stepDodge } from '../index.ts';
import type { Dodge } from '../index.ts';

interface XY {
  x: number;
  y: number;
}
const distanceToPath = (p: XY, a: XY, b: XY): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const moved = (body: XY, dodge: Dodge): XY => ({ x: body.x + dodge.dx, y: body.y + dodge.dy });

/** The rider goes north along x = 0 at a world speed; returns every frame. */
function pass(
  body: XY & { radiusM: number },
  speedMps: number,
  dtS: number,
  fromY = -80,
  toY = 80,
) {
  let dodge: Dodge = NO_DODGE;
  const frames: { gapM: number; stepM: number; dodge: Dodge; riderY: number }[] = [];
  for (let y = fromY; y < toY; y += speedMps * dtS) {
    const from = { x: 0, y };
    const to = { x: 0, y: y + speedMps * dtS };
    const next = stepDodge(dodge, { dtS, body, rider: { from, to, headingRad: 0, speedMps } });
    frames.push({
      gapM: distanceToPath(moved(body, next), from, to) - body.radiusM,
      stepM: Math.hypot(next.dx - dodge.dx, next.dy - dodge.dy),
      dodge: next,
      riderY: to.y,
    });
    dodge = next;
  }
  return frames;
}

describe('stepDodge', () => {
  it('always gets out of the way, however fast the bike and however few the frames', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -3, max: 3, noNaN: true }),
        fc.double({ min: 0.2, max: 1.4, noNaN: true }),
        fc.double({ min: 1, max: 50, noNaN: true }),
        fc.constantFrom(1 / 60, 0.1, 0.33),
        fc.double({ min: -80, max: -1, noNaN: true }),
        (x, radiusM, speedMps, dtS, fromY) => {
          for (const { gapM } of pass({ x, y: 0, radiusM }, speedMps, dtS, fromY))
            expect(gapM).toBeGreaterThanOrEqual(BIKE_RADIUS_M - 1e-6);
        },
      ),
    );
  });

  it('is a hop aside, not a teleport, when the bike comes from afar', () => {
    for (const speedMps of [5, 15, 37])
      for (const x of [-0.8, 0, 0.3, 1]) {
        const frames = pass({ x, y: 0, radiusM: 0.5 }, speedMps, 1 / 60);
        for (const { stepM } of frames) expect(stepM).toBeLessThanOrEqual(6 / 60 + 1e-9);
      }
  });

  it('goes to the nearer side of the road', () => {
    const side = (x: number) =>
      pass({ x, y: 0, radiusM: 0.5 }, 20, 1 / 60, -80, 0).at(-1)?.dodge.dx;
    expect(side(0.4)).toBeGreaterThan(0);
    expect(side(-0.4)).toBeLessThan(0);
  });

  it('leaves those alone who are not in the way', () => {
    for (const { dodge } of pass({ x: 5, y: 0, radiusM: 0.5 }, 37, 1 / 60))
      expect(dodge).toEqual(NO_DODGE);
    // Parked close by, or riding away.
    const body = { x: 0, y: 0, radiusM: 0.5 };
    const at = { x: 0, y: -4 };
    expect(
      stepDodge(NO_DODGE, {
        dtS: 0.1,
        body,
        rider: { from: at, to: at, headingRad: 0, speedMps: 0 },
      }),
    ).toEqual(NO_DODGE);
    expect(
      stepDodge(NO_DODGE, {
        dtS: 0.1,
        body,
        rider: { from: { x: 0, y: 4 }, to: { x: 0, y: 5 }, headingRad: 0, speedMps: 10 },
      }),
    ).toEqual(NO_DODGE);
  });

  it('walks back calmly once the bike has gone', () => {
    const body = { x: 0, y: 0, radiusM: 0.5 };
    let dodge = pass(body, 20, 1 / 60).at(-1)?.dodge ?? NO_DODGE;
    const far = { x: 0, y: 200 };
    for (let i = 0; i < 60 * 8; i++) {
      const next = stepDodge(dodge, {
        dtS: 1 / 60,
        body,
        rider: { from: far, to: far, headingRad: 0, speedMps: 0 },
      });
      expect(Math.hypot(next.dx - dodge.dx, next.dy - dodge.dy)).toBeLessThanOrEqual(
        1.5 / 60 + 1e-9,
      );
      dodge = next;
    }
    expect(Math.hypot(dodge.dx, dodge.dy)).toBeLessThan(0.01);
  });

  it('walks around a bike that is parked on its way', () => {
    let dodge: Dodge = NO_DODGE;
    const at = { x: 0, y: 0 };
    for (let x = -4; x <= 4; x += 0.02) {
      const body = { x, y: 0.1, radiusM: 0.5 };
      dodge = stepDodge(dodge, {
        dtS: 1 / 45,
        body,
        rider: { from: at, to: at, headingRad: 0, speedMps: 0 },
      });
      const here = moved(body, dodge);
      expect(Math.hypot(here.x, here.y)).toBeGreaterThanOrEqual(0.5 + BIKE_RADIUS_M - 1e-6);
    }
  });

  it('stands still while time does, and rejects broken input', () => {
    const body = { x: 0, y: 0, radiusM: 0.5 };
    const rider = { from: { x: 0, y: -8 }, to: { x: 0, y: -8 }, headingRad: 0, speedMps: 20 };
    const dodge = { dx: 0.7, dy: 0 };
    expect(stepDodge(dodge, { dtS: 0, body, rider })).toEqual(dodge);
    expect(() => stepDodge(dodge, { dtS: -1, body, rider })).toThrow(RangeError);
    expect(() => stepDodge(dodge, { dtS: 0.1, body: { ...body, x: NaN }, rider })).toThrow(
      RangeError,
    );
  });
});
