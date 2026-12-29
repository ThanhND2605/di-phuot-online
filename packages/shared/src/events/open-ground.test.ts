import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { groundFrame, GROUND_KINDS, onGround, parseOpenGroundFile } from './open-ground.ts';
import type { OpenGround } from './open-ground.ts';
import { OPEN_GROUND_REACH_M, PLACES_APART_M, roadsideEventSpots } from './roadside.ts';
import type { RoadPlace, RoadsideEventInput } from './roadside.ts';
import type { EventDef } from './schema.ts';

const event = (id: string, weight: number): EventDef => ({
  id,
  trigger: { kind: 'random' },
  weight,
  maxPerTrip: 4,
  roadside: true,
  choices: [
    { id: 'visit', effects: [{ type: 'hydration', delta: 5 }] },
    { id: 'pass', effects: [] },
  ],
});
const defs = [event('corn', 3), event('market', 2)];
const roads = [
  { id: 'main', lengthM: 165_000 },
  { id: 'loop', lengthM: 137_000 },
];
const seeds = Array.from({ length: 150 }, (_, i) => i * 7919 + 1);
/** Straight roads far away from each other. */
const awayM = (a: RoadPlace, b: RoadPlace) =>
  a.segmentId === b.segmentId ? Math.abs(a.distM - b.distM) : 50_000;
const every = (stepM: number): RoadPlace[] =>
  roads.flatMap(({ id, lengthM }) =>
    Array.from({ length: Math.floor(lengthM / stepM) }, (_, i) => ({
      segmentId: id,
      distM: (i + 0.5) * stepM,
      side: i % 2 ? (1 as const) : (-1 as const),
    })),
  );
const place = (
  grounds: readonly RoadPlace[] | undefined,
  extra: Partial<RoadsideEventInput> = {},
) =>
  roadsideEventSpots({
    seed: 7,
    seasonId: 'hoa-dao',
    ratePerKm: 1 / 12,
    defs,
    roads,
    isFree: () => true,
    ...(grounds && {
      wide: { groundsOf: (id: string) => (id === 'market' ? grounds : undefined), awayM },
    }),
    ...extra,
  });

describe('places that need a wide piece of ground', () => {
  it('stand on one of the listed pieces, the nearest that is far enough from every other place', () => {
    const grounds = every(1700);
    let moved = 0;
    for (const seed of seeds) {
      const before = place(undefined, { seed });
      const after = place(grounds, { seed });
      // The same events on the same roads in the same order.
      expect(after.map(({ eventId, segmentId }) => [eventId, segmentId])).toEqual(
        before.map(({ eventId, segmentId }) => [eventId, segmentId]),
      );
      for (const [i, spot] of after.entries()) {
        const drawn = before[i]!;
        if (spot.eventId === 'corn') {
          expect(spot).toEqual(drawn);
          continue;
        }
        expect(grounds).toContainEqual({
          segmentId: spot.segmentId,
          distM: spot.distM,
          side: spot.side,
        });
        const shiftM = Math.abs(spot.distM - drawn.distM);
        expect(shiftM).toBeLessThanOrEqual(OPEN_GROUND_REACH_M);
        if (shiftM > 850) moved++;
      }
    }
    // Now and then the nearest piece lies next to somebody else's place.
    expect(moved).toBeLessThan(20);
  });

  it('are never close to another place, however dense the trip', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.integer({ min: 60, max: 4000 }),
        fc.double({ min: 0.05, max: 1, noNaN: true }),
        (seed, stepM, ratePerKm) => {
          const spots = place(every(stepM), { seed, ratePerKm });
          expect(new Set(spots.map(({ id }) => id)).size).toBe(spots.length);
          for (const a of spots)
            for (const b of spots)
              if (a !== b) expect(awayM(a, b)).toBeGreaterThanOrEqual(PLACES_APART_M);
        },
      ),
      { numRuns: 60 },
    );
  });

  it('are dropped without a piece in reach, and nobody else moves for it', () => {
    for (const seed of seeds.slice(0, 40)) {
      const small = place(undefined, { seed }).filter(({ eventId }) => eventId === 'corn');
      expect(place([], { seed })).toEqual(small);
      const far = every(1700).filter(({ segmentId }) => segmentId === 'loop');
      const spots = place(far, { seed });
      expect(spots.filter(({ eventId }) => eventId === 'corn')).toEqual(small);
      for (const { eventId, segmentId } of spots)
        if (eventId === 'market') expect(segmentId).toBe('loop');
    }
  });
});

describe('a piece of open ground', () => {
  // Due north along x = 100, rising by a tenth.
  const points = [
    { x: 100, y: 0, elevM: 500, distM: 0 },
    { x: 100, y: 1000, elevM: 600, distM: 1000 },
  ];
  const right: Omit<OpenGround, 'segmentId'> = { distM: 400, side: 1, outM: 8, turnDeg: 0 };

  it('lies beside its road and looks at it, on either side', () => {
    const east = groundFrame(points, right);
    expect(east.x).toBeCloseTo(108, 6);
    expect(east.y).toBeCloseTo(400, 6);
    expect(east.roadM).toBeCloseTo(540, 6);
    // Somebody east of the road who looks at it has north on the right.
    const p = onGround(east, 20, 5);
    expect(p.x).toBeCloseTo(113, 6);
    expect(p.y).toBeCloseTo(420, 6);
    const q = onGround(groundFrame(points, { ...right, side: -1 }), 20, 5);
    expect(q.x).toBeCloseTo(87, 6);
    expect(q.y).toBeCloseTo(380, 6);
  });

  it('turns around the middle of its front edge', () => {
    const turned = groundFrame(points, { ...right, turnDeg: 90 });
    expect(onGround(turned, 0, 0)).toMatchObject({ x: turned.x, y: turned.y });
    // A quarter clockwise: from looking west to looking north.
    const p = onGround(turned, 0, 5);
    expect(p.x).toBeCloseTo(108, 6);
    expect(p.y).toBeCloseTo(395, 6);
  });

  it('comes from a file that fits its road network', () => {
    const network = { id: 'net', segments: [{ id: 'main', lengthM: 1000 }] } as never;
    const ground = { segmentId: 'main', ...right };
    const file = {
      schemaVersion: 1,
      networkId: 'net',
      generatedAt: '2026-12-29T00:00:00.000Z',
      grounds: { market: [ground], field: [], meadow: [] },
    };
    expect(parseOpenGroundFile(file, network).grounds.market).toEqual([ground]);
    expect(Object.keys(file.grounds)).toEqual([...GROUND_KINDS]);
    expect(() => parseOpenGroundFile({ ...file, networkId: 'other' }, network)).toThrow(/other/);
    for (const wrong of [{ distM: 1001 }, { segmentId: 'loop' }])
      expect(() =>
        parseOpenGroundFile(
          { ...file, grounds: { ...file.grounds, field: [{ ...ground, ...wrong }] } },
          network,
        ),
      ).toThrow(/beyond its road/);
    for (const wrong of [{ outM: 2 }, { side: 0 }, { extra: 1 }])
      expect(() =>
        parseOpenGroundFile(
          { ...file, grounds: { ...file.grounds, field: [{ ...ground, ...wrong }] } },
          network,
        ),
      ).toThrow();
  });
});
