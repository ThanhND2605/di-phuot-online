import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import { STANDING, standingSpots } from './standing.ts';
import type { StandingInput, StandingPerson, StandingSpot } from './standing.ts';

const segment = (
  id: string,
  corners: readonly (readonly [number, number])[],
  stepM = 25,
): NetworkSegment => {
  const points = [{ x: corners[0]![0], y: corners[0]![1], elevM: 100, distM: 0, lat: 0, lon: 0 }];
  let distM = 0;
  for (let i = 1; i < corners.length; i++) {
    const [ax, ay] = corners[i - 1]!;
    const [bx, by] = corners[i]!;
    const lengthM = Math.hypot(bx - ax, by - ay);
    const steps = Math.ceil(lengthM / stepM);
    for (let j = 1; j <= steps; j++)
      points.push({
        x: ax + ((bx - ax) * j) / steps,
        y: ay + ((by - ay) * j) / steps,
        elevM: 100,
        distM: distM + (lengthM * j) / steps,
        lat: 0,
        lon: 0,
      });
    distM += lengthM;
  }
  return { id, name: id, points, stops: [], lengthM: distM };
};
const network = (...segments: NetworkSegment[]) =>
  ({ origin: { lat: 0, lon: 0 }, segments, junctions: [] }) as unknown as RoadNetwork;

const north = (lengthM = 200, id = 'a', x = 0) =>
  segment(id, [
    [x, 0],
    [x, lengthM],
  ]);
const person = (id: string, stopM = 100, segmentId = 'a'): StandingPerson => ({
  id,
  segmentId,
  stopM,
});
const crowd = (count: number, stopM = 100) =>
  Array.from({ length: count }, (_, i) => person(`p${i}`, stopM));
const spots = (people: readonly StandingPerson[], rest: Partial<StandingInput> = {}) =>
  standingSpots({ network: network(north()), people, keepOut: [], hasRail: () => false, ...rest });
const places = (found: readonly StandingSpot[]) => found.map(({ side, distM }) => [side, distM]);

/** Headings are compared as vectors so that any way of wrapping the angle is accepted. */
const expectSpot = (
  spot: StandingSpot,
  at: readonly [number, number],
  looks: readonly [number, number],
  digits = 6,
) => {
  // On curves the centre line is smoothed, which the looser tolerance allows for.
  const tolerance = digits === 6 ? 1e-6 : 0.1;
  expect(Math.abs(spot.x - at[0])).toBeLessThan(tolerance);
  expect(Math.abs(spot.y - at[1])).toBeLessThan(tolerance);
  expect(Math.sin(spot.headingRad)).toBeCloseTo(looks[0], digits === 6 ? 6 : 2);
  expect(Math.cos(spot.headingRad)).toBeCloseTo(looks[1], digits === 6 ? 6 : 2);
};

describe('standingSpots', () => {
  it('uses the published measures', () => {
    expect(STANDING).toEqual({ lateralM: 5.9, radiusM: 0.6, gapM: 2.4, reachM: 40 });
  });

  it('stands a person just ahead on the right, facing the road', () => {
    const [found, ...others] = spots([person('lan')]);
    expect(others).toEqual([]);
    expect(found).toMatchObject({ id: 'lan', segmentId: 'a', distM: 104, side: 1 });
    expectSpot(found!, [5.9, 104], [-1, 0]);

    const east = segment('a', [
      [0, 0],
      [200, 0],
    ]);
    const [turned] = spots([person('lan')], { network: network(east) });
    expect(turned).toMatchObject({ distM: 104, side: 1 });
    expectSpot(turned!, [104, -5.9], [0, 1]);
  });

  it('tries ahead right, ahead left, behind right, behind left, then further out', () => {
    const found = spots(crowd(8));
    expect(found.map((spot) => spot.id)).toEqual(crowd(8).map((one) => one.id));
    expect(places(found)).toEqual([
      [1, 104],
      [-1, 104],
      [1, 96],
      [-1, 96],
      [1, 107],
      [-1, 107],
      [1, 93],
      [-1, 93],
    ]);
    expectSpot(found[1]!, [-5.9, 104], [1, 0]);
  });

  it('keeps the gap between people of different stops', () => {
    expect(places(spots([person('p', 100), person('q', 102.3)]))[1]).toEqual([-1, 106.3]);
    expect(places(spots([person('p', 100), person('q', 102.5)]))[1]).toEqual([1, 106.5]);
  });

  it('stays at least a metre inside both ends of the road', () => {
    expect(places(spots(crowd(3, 0)))).toEqual([
      [1, 4],
      [-1, 4],
      [1, 7],
    ]);
    expect(places(spots(crowd(3, 200)))).toEqual([
      [1, 196],
      [-1, 196],
      [1, 193],
    ]);
    expect(places(spots([person('p', 195)]))).toEqual([[1, 199]]);
    expect(places(spots([person('p', 196)]))).toEqual([[1, 192]]);
    expect(places(spots(crowd(3, 5)))[2]).toEqual([1, 1]);
  });

  it('keeps its own radius clear of keep-out circles', () => {
    // The spot (5.9, 104) lies outside both circles; only the larger one touches the person.
    const circle = (radiusM: number) => ({ keepOut: [{ x: 7.9, y: 104, radiusM }] });
    expect(places(spots([person('p')], circle(1.5)))).toEqual([[-1, 104]]);
    expect(places(spots([person('p')], circle(1.3)))).toEqual([[1, 104]]);
  });

  it('avoids a guard rail at the spot and one metre to either side of it', () => {
    for (const railM of [103, 104, 105]) {
      const found = spots([person('p')], {
        hasRail: (id, distM, side) => id === 'a' && side === 1 && Math.abs(distM - railM) < 0.1,
      });
      expect(places(found)).toEqual([[-1, 104]]);
    }
    const leftRail = spots([person('p')], { hasRail: (_, __, side) => side === -1 });
    expect(places(leftRail)).toEqual([[1, 104]]);
  });

  it('does not stand close to another road', () => {
    const beside = (x: number) =>
      places(spots([person('p')], { network: network(north(), north(200, 'b', x)) }));
    expect(beside(10.9)).toEqual([[-1, 104]]);
    expect(beside(11.1)).toEqual([[1, 104]]);
  });

  it('does not stand close to the other leg of its own hairpin', () => {
    // The legs are only 10 m apart, so the inside of the hairpin has no room for anybody.
    const hairpin = network(
      segment('a', [
        [0, 0],
        [0, 200],
        [10, 200],
        [10, 0],
      ]),
    );
    const [up, down] = spots([person('up', 100), person('down', 310)], { network: hairpin });
    expect(up).toMatchObject({ distM: 104, side: -1 });
    expectSpot(up!, [-5.9, 104], [1, 0], 1);
    expect(down).toMatchObject({ distM: 314, side: -1 });
    expectSpot(down!, [15.9, 96], [-1, 0], 1);
  });

  it('measures along the road and turns with it after a bend', () => {
    const bend = network(
      segment('a', [
        [0, 0],
        [0, 200],
        [200, 200],
      ]),
    );
    const [found] = spots([person('p', 300)], { network: bend });
    expect(found).toMatchObject({ distM: 304, side: 1 });
    expectSpot(found!, [104, 194.1], [0, 1], 1);
  });

  it('looks as far as the reach and no further', () => {
    const long = network(north(400));
    const railed = (halfM: number): Partial<StandingInput> => ({
      network: long,
      hasRail: (_, distM) => Math.abs(distM - 200) <= halfM,
    });
    expect(places(spots([person('p', 200)], railed(38.5)))).toEqual([[1, 240]]);
    // 243 m would be free here, but it is beyond reach.
    expect(() => spots([person('ba-mai', 200)], railed(41.5))).toThrow(/ba-mai/);
  });

  it('names the person for whom nothing is free', () => {
    const attempt = () =>
      spots([person('first', 100), person('second', 100)], {
        // Only one place is left on the whole road.
        hasRail: (_, distM, side) => side === -1 || Math.abs(distM - 104) > 1.5,
      });
    expect(attempt).toThrow(Error);
    expect(attempt).toThrow(/second/);
  });

  it('refuses an unknown road', () => {
    expect(() => spots([person('p', 100, 'nowhere')])).toThrow(RangeError);
  });

  it('keeps input order, repeats itself and leaves the input alone', () => {
    const input: StandingInput = {
      network: network(north(), north(200, 'b', 100)),
      people: [person('z', 50, 'b'), person('a1', 150, 'a'), person('m', 50, 'b')],
      keepOut: [{ x: 5.9, y: 154, radiusM: 1 }],
      hasRail: () => false,
    };
    const snapshot = JSON.stringify(input);
    const first = standingSpots(input);
    expect(first.map(({ id, segmentId }) => [id, segmentId])).toEqual([
      ['z', 'b'],
      ['a1', 'a'],
      ['m', 'b'],
    ]);
    expect(standingSpots(input)).toEqual(first);
    expect(JSON.stringify(input)).toBe(snapshot);
  });

  it('has nobody to place without people', () => {
    expect(spots([])).toEqual([]);
  });

  it('holds its rules for any stops and circles on a straight road', () => {
    const lengthM = 1000;
    const road = network(north(lengthM));
    const along = fc.double({ min: 0, max: lengthM, noNaN: true });
    const circle = fc.record({
      x: fc.double({ min: -10, max: 10, noNaN: true }),
      y: along,
      radiusM: fc.double({ min: 0, max: 4, noNaN: true }),
    });
    let placed = 0;
    fc.assert(
      fc.property(
        fc.array(along, { minLength: 1, maxLength: 4 }),
        fc.array(circle, { maxLength: 3 }),
        (stops, keepOut) => {
          const people = stops.map((stopM, i) => person(`p${i}`, stopM));
          let found: StandingSpot[];
          try {
            found = spots(people, { network: road, keepOut });
          } catch (error) {
            // The only accepted failure is the documented one, which names a person.
            expect(error).toBeInstanceOf(Error);
            expect((error as Error).message).toMatch(/p[0-3]/);
            return;
          }
          placed += 1;
          expect(found.map((spot) => spot.id)).toEqual(people.map((one) => one.id));
          for (const [i, spot] of found.entries()) {
            expectSpot(spot, [spot.side * STANDING.lateralM, spot.distM], [-spot.side, 0]);
            expect(spot.distM).toBeGreaterThanOrEqual(1);
            expect(spot.distM).toBeLessThanOrEqual(lengthM - 1);
            expect(Math.abs(spot.distM - stops[i]!)).toBeLessThanOrEqual(STANDING.reachM + 1e-9);
            for (const { x, y, radiusM } of keepOut)
              expect(Math.hypot(spot.x - x, spot.y - y)).toBeGreaterThanOrEqual(
                radiusM + STANDING.radiusM - 1e-6,
              );
            for (const other of found.slice(0, i))
              expect(Math.hypot(spot.x - other.x, spot.y - other.y)).toBeGreaterThanOrEqual(
                STANDING.gapM - 1e-6,
              );
          }
        },
      ),
    );
    // Guards against an implementation that satisfies the property by always throwing.
    expect(placed).toBeGreaterThan(0);
  });
});
