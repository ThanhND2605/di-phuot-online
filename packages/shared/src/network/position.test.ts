import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { RoadNetwork, NetworkSegment } from './schema.ts';
import {
  advance,
  junctionAhead,
  junctionExits,
  networkDistanceM,
  uTurn,
  type Dir,
  type NetPos,
  type JunctionExit,
} from './position.ts';

function segment(id: string, x: number, y: number, dx: number, dy: number): NetworkSegment {
  const lengthM = Math.hypot(dx, dy);
  const count = Math.ceil(lengthM / 10);
  return {
    id,
    name: id,
    lengthM,
    points: Array.from({ length: count + 1 }, (_, i) => ({
      lat: (y + (dy * i) / count) / 111_320,
      lon: (x + (dx * i) / count) / 111_320,
      x: x + (dx * i) / count,
      y: y + (dy * i) / count,
      elevM: 100,
      distM: (lengthM * i) / count,
    })),
    stops: [],
  };
}

function fixture(): RoadNetwork {
  return {
    schemaVersion: 1,
    id: 'test-network',
    name: 'Synthetic network',
    attribution: ['Synthetic test data'],
    generatedAt: '2026-01-01T00:00:00Z',
    origin: { lat: 0, lon: 0 },
    segments: [
      segment('main', 0, 0, 1000, 0),
      segment('north', 300, 0, 0, 400),
      segment('south', 600, 0, 0, -200),
    ],
    junctions: [
      {
        id: 'north-turn',
        attachments: [
          { segmentId: 'main', distM: 300 },
          { segmentId: 'north', distM: 0 },
        ],
      },
      {
        id: 'south-turn',
        attachments: [
          { segmentId: 'main', distM: 600 },
          { segmentId: 'south', distM: 0 },
        ],
      },
    ],
  };
}

// Two 250 m branches from main (300,0)/(600,0) meet at (450,200).
// A shared 100 m dead end starts at that three-way junction.
function loopFixture(): RoadNetwork {
  const net = fixture();
  net.segments = [
    segment('main', 0, 0, 1000, 0),
    segment('west-branch', 300, 0, 150, 200),
    segment('east-branch', 600, 0, -150, 200),
    segment('shared-tip', 450, 200, 0, 100),
  ];
  net.junctions = [
    {
      id: 'west-turn',
      attachments: [
        { segmentId: 'main', distM: 300 },
        { segmentId: 'west-branch', distM: 0 },
      ],
    },
    {
      id: 'east-turn',
      attachments: [
        { segmentId: 'main', distM: 600 },
        { segmentId: 'east-branch', distM: 0 },
      ],
    },
    {
      id: 'merge',
      attachments: [
        { segmentId: 'west-branch', distM: 250 },
        { segmentId: 'east-branch', distM: 250 },
        { segmentId: 'shared-tip', distM: 0 },
      ],
    },
  ];
  return net;
}

function pos(segmentId: string, distM: number, dir: Dir = 1): NetPos {
  return { segmentId, distM, dir };
}

function exitKeys(exits: JunctionExit[]): string[] {
  return exits.map((exit) => `${exit.segmentId}:${exit.dir}`).sort();
}

function expectPosition(actual: NetPos, expected: NetPos): void {
  expect(actual.segmentId).toBe(expected.segmentId);
  expect(actual.distM).toBeCloseTo(expected.distM, 8);
  expect(actual.dir).toBe(expected.dir);
}

describe('4–13. advance and junction exits', () => {
  it.each([1, -1] as const)('4. moves 75 m without junctions in direction %s', (dir) => {
    const result = advance(fixture(), pos('main', 150, dir), 75);
    expectPosition(result.pos, pos('main', 150 + dir * 75, dir));
    expect(result.travelledM).toBe(75);
    expect(result.blocked).toBe(false);
    expect(result.crossedJunctionIds).toEqual([]);
  });

  it('4. zero movement preserves position and reports zero travelled distance', () => {
    expect(advance(fixture(), pos('main', 150), 0)).toEqual({
      pos: pos('main', 150),
      travelledM: 0,
      crossedJunctionIds: [],
      blocked: false,
    });
  });

  it('5. defaults to straight through the interior main attachment', () => {
    const result = advance(fixture(), pos('main', 250), 100);
    expectPosition(result.pos, pos('main', 350));
    expect(result.travelledM).toBe(100);
    expect(result.blocked).toBe(false);
    expect(result.crossedJunctionIds).toEqual(['north-turn']);
  });

  it('6. turns north and preserves the 75 m remaining after the junction', () => {
    const result = advance(fixture(), pos('main', 250), 125, (exits) =>
      exits.find((e) => e.segmentId === 'north'),
    );
    expectPosition(result.pos, pos('north', 75));
    expect(result.travelledM).toBe(125);
    expect(result.blocked).toBe(false);
    expect(result.crossedJunctionIds).toEqual(['north-turn']);
  });

  it('7. exposes straight and left exits, omits the incoming reverse, and orders by angle', () => {
    const exits = junctionExits(fixture(), 'north-turn', pos('main', 300));
    expect(exitKeys(exits)).toEqual(['main:1', 'north:1']);
    expect(exits[0]).toEqual({
      junctionId: 'north-turn',
      segmentId: 'main',
      distM: 300,
      dir: 1,
      turn: 'straight',
      headingDeltaRad: 0,
    });
    const north = exits.find((e) => e.segmentId === 'north');
    expect(north?.turn).toBe('left');
    expect(north?.distM).toBe(0);
    expect(north?.headingDeltaRad).toBeCloseTo(Math.PI / 2, 8);
    expect(exits.map((e) => Math.abs(e.headingDeltaRad))).toEqual(
      [...exits.map((e) => Math.abs(e.headingDeltaRad))].sort((a, b) => a - b),
    );
  });

  it('7. classifies the south exit as a clockwise right turn', () => {
    const exits = junctionExits(fixture(), 'south-turn', pos('main', 600));
    expect(exitKeys(exits)).toEqual(['main:1', 'south:1']);
    const south = exits.find((e) => e.segmentId === 'south');
    expect(south?.turn).toBe('right');
    expect(south?.headingDeltaRad).toBeCloseTo(-Math.PI / 2, 8);
  });

  it.each([
    [29.9, 'straight'],
    [-29.9, 'straight'],
    [30.1, 'left'],
    [-30.1, 'right'],
  ] as const)(
    '7. classifies a %s degree exit as %s around the strict 30 degree threshold',
    (degrees, turn) => {
      const net = fixture();
      const radians = (degrees * Math.PI) / 180;
      net.segments[1] = segment('north', 300, 0, 400 * Math.cos(radians), 400 * Math.sin(radians));
      const exit = junctionExits(net, 'north-turn', pos('main', 300)).find(
        (e) => e.segmentId === 'north',
      );
      expect(exit?.turn).toBe(turn);
      expect(exit?.headingDeltaRad).toBeCloseTo(radians, 8);
    },
  );

  it('8. arrives backwards from north and exposes both directions of main only', () => {
    const exits = junctionExits(fixture(), 'north-turn', pos('north', 0, -1));
    expect(exitKeys(exits)).toEqual(['main:-1', 'main:1']);
    expect(exits.map((e) => e.distM)).toEqual([300, 300]);
    const east = exits.find((e) => e.dir === 1);
    const west = exits.find((e) => e.dir === -1);
    expect(east?.turn).toBe('left');
    expect(east?.headingDeltaRad).toBeCloseTo(Math.PI / 2, 8);
    expect(west?.turn).toBe('right');
    expect(west?.headingDeltaRad).toBeCloseTo(-Math.PI / 2, 8);
  });

  it('8. can exit north backwards onto main in reverse and keep the remainder', () => {
    const result = advance(fixture(), pos('north', 20, -1), 70, (exits) =>
      exits.find((e) => e.segmentId === 'main' && e.dir === -1),
    );
    expectPosition(result.pos, pos('main', 250, -1));
    expect(result.travelledM).toBe(70);
    expect(result.blocked).toBe(false);
    expect(result.crossedJunctionIds).toEqual(['north-turn']);
  });

  it.each([
    [pos('north', 350), 100, pos('north', 400), 50],
    [pos('south', 180), 100, pos('south', 200), 20],
    [pos('main', 950), 100, pos('main', 1000), 50],
    [pos('main', 40, -1), 100, pos('main', 0, -1), 40],
  ] as const)('9. stops at a dead end from %j', (start, deltaM, end, travelledM) => {
    const result = advance(fixture(), start, deltaM);
    expectPosition(result.pos, end);
    expect(result.travelledM).toBe(travelledM);
    expect(result.travelledM).toBeLessThan(deltaM);
    expect(result.blocked).toBe(true);
    expect(result.crossedJunctionIds).toEqual([]);
  });

  it.each([
    [pos('main', 250), pos('main', 700), ['north-turn', 'south-turn']],
    [pos('main', 650, -1), pos('main', 200, -1), ['south-turn', 'north-turn']],
  ] as const)(
    '10. records two successive junctions in traversal order from %j',
    (start, end, ids) => {
      const result = advance(fixture(), start, 450);
      expectPosition(result.pos, end);
      expect(result.crossedJunctionIds).toEqual(ids);
      expect(result.travelledM).toBe(450);
      expect(result.blocked).toBe(false);
    },
  );

  it('11. does not trigger the starting junction again after landing at north distance zero', () => {
    const net = fixture();
    const first = advance(net, pos('main', 250), 50, (exits) =>
      exits.find((e) => e.segmentId === 'north'),
    );
    expectPosition(first.pos, pos('north', 0));
    expect(first.crossedJunctionIds).toEqual(['north-turn']);
    let calls = 0;
    const next = advance(net, first.pos, 25, () => {
      calls += 1;
      return undefined;
    });
    expectPosition(next.pos, pos('north', 25));
    expect(next.crossedJunctionIds).toEqual([]);
    expect(next.travelledM).toBe(25);
    expect(next.blocked).toBe(false);
    expect(calls).toBe(0);
  });

  it('11. leaves through a junction it stands on when the segment ends in the travel direction', () => {
    const result = advance(loopFixture(), pos('shared-tip', 0, -1), 30, (exits) =>
      exits.find((e) => e.segmentId === 'east-branch'),
    );
    expectPosition(result.pos, pos('east-branch', 220, -1));
    expect(result.crossedJunctionIds).toEqual(['merge']);
    expect(result.travelledM).toBe(30);
    expect(result.blocked).toBe(false);
  });

  it.each(['undefined', 'foreign-exit'] as const)(
    '12. falls back to exits[0] for chooser result %s',
    (choice) => {
      const net = fixture();
      const foreign = junctionExits(net, 'south-turn', pos('main', 600)).find(
        (e) => e.segmentId === 'south',
      );
      expect(foreign?.segmentId).toBe('south');
      let calls = 0;
      const result = advance(net, pos('main', 250), 100, (exits) => {
        calls += 1;
        expect(exits[0]?.segmentId).toBe('main');
        return choice === 'undefined' ? undefined : foreign;
      });
      expectPosition(result.pos, pos('main', 350));
      expect(result.travelledM).toBe(100);
      expect(result.blocked).toBe(false);
      expect(result.crossedJunctionIds).toEqual(['north-turn']);
      expect(calls).toBe(1);
    },
  );

  it.each([-1, NaN, Infinity, -Infinity])(
    '13. rejects invalid deltaM %s with RangeError',
    (deltaM) => {
      expect(() => advance(fixture(), pos('main', 100), deltaM)).toThrow(RangeError);
    },
  );

  it('13. rejects an unknown segment with Error', () => {
    expect(() => advance(fixture(), pos('missing', 0), 10)).toThrow(Error);
  });

  it.each([-0.01, 1000.01, NaN, Infinity])(
    '13. rejects invalid main distM %s with RangeError',
    (distM) => {
      expect(() => advance(fixture(), pos('main', distM), 10)).toThrow(RangeError);
    },
  );
});

describe('14–16. turning, lookahead and road distance', () => {
  it.each([1, -1] as const)(
    '14. uTurn flips direction %s, preserves location and is an involution',
    (dir) => {
      const original = pos('north', 123.5, dir);
      const turned = uTurn(original);
      expect(turned).toEqual(pos('north', 123.5, dir === 1 ? -1 : 1));
      expect(uTurn(turned)).toEqual(original);
      expect(original).toEqual(pos('north', 123.5, dir));
    },
  );

  it.each([
    [pos('main', 250), 500, 'north-turn', 50, pos('main', 300)],
    [pos('main', 650, -1), 500, 'south-turn', 50, pos('main', 600, -1)],
    [pos('main', 350), 250, 'south-turn', 250, pos('main', 600)],
    [pos('north', 80, -1), 80, 'north-turn', 80, pos('north', 0, -1)],
  ] as const)(
    '15. finds the nearest junction ahead from %j',
    (start, withinM, id, distanceM, arrival) => {
      const net = fixture();
      const ahead = junctionAhead(net, start, withinM);
      expect(ahead?.junctionId).toBe(id);
      expect(ahead?.distanceM).toBe(distanceM);
      expect(ahead?.exits).toEqual(junctionExits(net, id, arrival));
    },
  );

  it.each([
    [pos('main', 250), 49.99],
    [pos('main', 650, -1), 49.99],
    [pos('main', 350), 100],
    [pos('main', 250, -1), 1000],
    [pos('north', 80), 1000],
    [pos('main', 700), 1000],
  ] as const)('15. returns null for out-of-range or behind junctions from %j', (start, withinM) => {
    expect(junctionAhead(fixture(), start, withinM)).toBe(null);
  });

  it.each([
    [pos('main', 100), pos('main', 900), 800],
    [pos('north', 75), pos('main', 350), 125],
    [pos('north', 100), pos('south', 50), 450],
    [pos('north', 75), pos('north', 75), 0],
    [pos('main', 300), pos('north', 0), 0],
  ] as const)('16. computes road distance and symmetry for %j to %j', (a, b, expected) => {
    const net = fixture();
    expect(networkDistanceM(net, a, b)).toBeCloseTo(expected, 8);
    expect(networkDistanceM(net, b, a)).toBeCloseTo(expected, 8);
  });

  it.each([
    [pos('west-branch', 240), pos('main', 650), 310], // via merge and east: 10+250+50, versus 240+350=590
    [pos('shared-tip', 100), pos('main', 650), 400], // east: 100+250+50, versus west: 100+250+350
    [pos('west-branch', 10), pos('east-branch', 10), 320], // via main: 10+300+10, versus merge: 240+240
    [pos('main', 100), pos('main', 900), 800],
    [pos('shared-tip', 40), pos('shared-tip', 40), 0],
  ] as const)('16. selects the shorter path around a loop for %j to %j', (a, b, expected) => {
    const net = loopFixture();
    expect(networkDistanceM(net, a, b)).toBeCloseTo(expected, 8);
    expect(networkDistanceM(net, b, a)).toBeCloseTo(expected, 8);
  });
});

function positionArbitrary(net: RoadNetwork): fc.Arbitrary<NetPos> {
  return fc.integer({ min: 0, max: net.segments.length - 1 }).chain((index) => {
    const road = net.segments[index]!;
    return fc.record({
      segmentId: fc.constant(road.id),
      distM: fc.integer({ min: 0, max: road.lengthM * 10 }).map((tenths) => tenths / 10),
      dir: fc.constantFrom<Dir>(1, -1),
    });
  });
}

describe('17. fast-check network invariants', () => {
  it.each(['tree', 'loop'] as const)(
    '17. random advances preserve valid positions and distance accounting on %s',
    (kind) => {
      const net = kind === 'tree' ? fixture() : loopFixture();
      fc.assert(
        fc.property(
          positionArbitrary(net),
          fc.array(
            fc.record({
              deltaM: fc.integer({ min: 0, max: 3000 }).map((tenths) => tenths / 10),
              choices: fc.array(fc.nat({ max: 1000 }), { minLength: 1, maxLength: 8 }),
              turnAround: fc.boolean(),
            }),
            { minLength: 1, maxLength: 40 },
          ),
          (initial, steps) => {
            let current = initial;
            for (const step of steps) {
              if (step.turnAround) current = uTurn(current);
              let choiceIndex = 0;
              const result = advance(net, current, step.deltaM, (exits) => {
                const choice = step.choices[choiceIndex % step.choices.length]!;
                choiceIndex += 1;
                return exits[choice % exits.length];
              });
              const road = net.segments.find((s) => s.id === result.pos.segmentId);
              expect(road?.id).toBe(result.pos.segmentId);
              if (!road) throw new Error('Position must refer to an existing segment');
              expect(Number.isFinite(result.pos.distM)).toBe(true);
              expect(result.pos.distM).toBeGreaterThanOrEqual(0);
              expect(result.pos.distM).toBeLessThanOrEqual(road.lengthM);
              expect([1, -1].includes(result.pos.dir)).toBe(true);
              expect(result.travelledM).toBeGreaterThanOrEqual(0);
              expect(result.travelledM).toBeLessThanOrEqual(step.deltaM);
              if (!result.blocked) expect(result.travelledM).toBeCloseTo(step.deltaM, 8);
              current = result.pos;
            }
          },
        ),
        { numRuns: 100 },
      );
    },
  );

  it.each(['tree', 'loop'] as const)(
    '17. distances on %s are finite, nonnegative, symmetric and satisfy the triangle inequality',
    (kind) => {
      const net = kind === 'tree' ? fixture() : loopFixture();
      const arbitrary = positionArbitrary(net);
      fc.assert(
        fc.property(arbitrary, arbitrary, arbitrary, (a, b, c) => {
          const ab = networkDistanceM(net, a, b);
          const bc = networkDistanceM(net, b, c);
          const ac = networkDistanceM(net, a, c);
          for (const [start, end, distance] of [
            [a, b, ab],
            [b, c, bc],
            [a, c, ac],
          ] as const) {
            expect(Number.isFinite(distance)).toBe(true);
            expect(distance).toBeGreaterThanOrEqual(0);
            expect(distance).toBeCloseTo(networkDistanceM(net, end, start), 8);
            expect(networkDistanceM(net, start, start)).toBe(0);
          }
          expect(ac).toBeLessThanOrEqual(ab + bc + 1e-8);
          expect(ab).toBeLessThanOrEqual(ac + bc + 1e-8);
          expect(bc).toBeLessThanOrEqual(ab + ac + 1e-8);
        }),
        { numRuns: 200 },
      );
    },
  );
});
