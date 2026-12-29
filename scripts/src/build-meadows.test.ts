import { describe, expect, it } from 'vitest';
import {
  GROUND_KINDS,
  GROUND_SIZE,
  groundFrame,
  MEADOW_ROAD_GAP_M,
  onGround,
  type GroundKind,
  type OpenGround,
} from '@phuot/shared';
import { buildMeadows, MEADOW_SPACING_M, type MeadowInput } from './build-meadows.ts';

type Points = MeadowInput['segments'][number]['points'];
/** A road through the given corners, level at 100 m. */
function road(id: string, corners: readonly (readonly [number, number])[]) {
  const points: Points[number][] = [];
  let distM = 0;
  for (let i = 1; i < corners.length; i++) {
    const [[ax, ay], [bx, by]] = [corners[i - 1]!, corners[i]!];
    const length = Math.hypot(bx - ax, by - ay);
    const steps = Math.ceil(length / 5);
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
      const t = k / steps;
      points.push({
        x: ax + (bx - ax) * t,
        y: ay + (by - ay) * t,
        elevM: 100,
        distM: distM + length * t,
      });
    }
    distM += length;
  }
  return { id, lengthM: distM, points };
}
/** Due east, five kilometres; its right side lies in the south. */
const straight = road('main', [
  [0, 0],
  [5000, 0],
]);
const find = (extra: Partial<MeadowInput> = {}) =>
  buildMeadows({
    segments: [straight],
    groundM: () => 100,
    riverM: () => null,
    isClosed: () => false,
    ...extra,
  });
function corners(kind: GroundKind, ground: OpenGround, points: Points = straight.points) {
  const frame = groundFrame(points, ground);
  const { alongM, deepM } = GROUND_SIZE[kind];
  return [-1, 0, 1].flatMap((right) =>
    [0, 0.5, 1].map((deep) => onGround(frame, (right * alongM) / 2, deep * deepM)),
  );
}

// Ground is read point by point, which takes a busy computer longer than the usual five seconds.
describe('open ground beside the roads', { timeout: 30_000 }, () => {
  it('is found for every kind along a road over a plain, well apart and beside the bike', () => {
    const grounds = find();
    for (const kind of GROUND_KINDS) {
      const found = grounds[kind];
      expect(found.length, kind).toBeGreaterThanOrEqual(3);
      const at = found.map(({ distM }) => distM).sort((a, b) => a - b);
      for (let i = 1; i < at.length; i++)
        expect(at[i]! - at[i - 1]!, kind).toBeGreaterThanOrEqual(MEADOW_SPACING_M);
      for (const ground of found)
        for (const { y } of corners(kind, ground))
          expect(Math.abs(y), kind).toBeGreaterThanOrEqual(
            kind === 'meadow' ? MEADOW_ROAD_GAP_M : 6,
          );
    }
  });

  it('is never water, and never a place that was closed', () => {
    // The river runs along the south side, so everything has to go north.
    const wet = find({ riverM: (_x, y) => (y < -4 ? 0 : null) });
    const shut = find({ isClosed: (_id, distM, side) => side === -1 || distM < 2500 });
    for (const kind of GROUND_KINDS) {
      expect(wet[kind].length, kind).toBeGreaterThan(0);
      for (const { side } of wet[kind]) expect(side, kind).toBe(-1);
      expect(shut[kind].length, kind).toBeGreaterThan(0);
      for (const { side, distM } of shut[kind]) {
        expect(side, kind).toBe(1);
        expect(distM, kind).toBeGreaterThanOrEqual(2500);
      }
    }
  });

  it('keeps out of the other leg of a hairpin and off a second road', () => {
    const bend = road('main', [
      [0, 0],
      [3000, 0],
      [3000, 45],
      [0, 45],
    ]);
    const other = road('other', [
      [0, -50],
      [3000, -50],
    ]);
    const grounds = find({ segments: [bend, other] });
    let checked = 0;
    for (const kind of GROUND_KINDS)
      for (const ground of grounds[kind]) {
        const own = ground.segmentId === 'main' ? bend : other;
        for (const at of corners(kind, ground, own.points)) {
          let [nearest, elsewhere] = [Infinity, Infinity];
          for (const { id, points } of [bend, other])
            for (const p of points) {
              const gap = Math.hypot(p.x - at.x, p.y - at.y);
              nearest = Math.min(nearest, gap);
              // The front may come close to its own stretch of road only.
              if (id !== own.id || Math.abs(p.distM - ground.distM) > 90)
                elsewhere = Math.min(elsewhere, gap);
            }
          expect(nearest, kind).toBeGreaterThanOrEqual(kind === 'meadow' ? MEADOW_ROAD_GAP_M : 6);
          expect(elsewhere, kind).toBeGreaterThanOrEqual(13);
          checked++;
        }
      }
    expect(checked).toBeGreaterThan(20);
    for (const { distM, segmentId } of grounds.field)
      // Forty-five metres between two roads are not enough for a field.
      expect(segmentId === 'main' && distM < 2900 ? 'between' : 'outside').toBe('outside');
  });

  it('is neither a steep slope nor the bottom of a drop, whatever the side', () => {
    for (const groundM of [
      (_x: number, y: number) => 100 + 0.6 * Math.max(0, Math.abs(y) - 6),
      (_x: number, y: number) => (Math.abs(y) < 8 ? 100 : 60),
      (x: number) => 100 + 0.2 * (x - 2500),
      () => undefined,
    ])
      expect(find({ groundM })).toEqual({ market: [], field: [], meadow: [] });
  });

  it('takes the rising side of a gentle slope, where riders see all of it', () => {
    const grounds = find({ groundM: (_x, y) => 100 + 0.09 * y });
    for (const kind of GROUND_KINDS) {
      expect(grounds[kind].length, kind).toBeGreaterThan(0);
      // The left of somebody riding east is north, uphill.
      for (const { side } of grounds[kind]) expect(side, kind).toBe(-1);
    }
  });

  it('is no knoll: a field cut into steps there would pile up like a pyramid', () => {
    // Nothing but the place in front of the knoll is open.
    const fields = (heightM: number) =>
      find({
        groundM: (x, y) =>
          100 +
          0.04 * Math.abs(y) +
          heightM * Math.exp(-((x - 2530) ** 2 + (Math.abs(y) - 38) ** 2) / (2 * 10 ** 2)),
        isClosed: (_id, distM) => Math.abs(distM - 2500) > 48,
      }).field.length;
    expect(fields(3)).toBe(1);
    expect(fields(9)).toBe(0);
  });

  it('has no field in the middle of a sharp double bend, where riders look past half of it', () => {
    const fields = (bendDeg: number) => {
      const bendRad = (bendDeg * Math.PI) / 180;
      const [dx, dy] = [24 * Math.cos(bendRad), 24 * Math.sin(bendRad)];
      const bends = [
        [0, 0],
        [2488, 0],
        [2488 + dx, dy],
        [5000, dy],
      ] as const;
      return find({
        segments: [road('main', bends)],
        // Nothing but the bend itself is open.
        isClosed: (_id, distM) => Math.abs(distM - 2500) > 48,
      }).field.length;
    };
    expect(fields(20)).toBe(1);
    expect(fields(31)).toBe(0);
  });

  it('is not hidden behind a bank', () => {
    const { meadow } = find({
      groundM: (_x, y) => (Math.abs(Math.abs(y) - 14) < 4 ? 106 : 100),
    });
    expect(meadow).toEqual([]);
  });

  it('stays the same however often it is looked for', () => {
    expect(find()).toEqual(find());
  });
});
