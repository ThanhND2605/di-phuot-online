import { describe, expect, it } from 'vitest';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import { GROUND_SIZE, onGround } from './open-ground.ts';
import type { OpenGround } from './open-ground.ts';
import { parseRoadsideScenes } from './roadside-scene.ts';
import type { WideScene } from './roadside-scene.ts';
import type { EventDef } from './schema.ts';
import { createWideScenePlacer } from './wide-scene.ts';

const market: EventDef = {
  id: 'market',
  trigger: { kind: 'random' },
  weight: 1,
  maxPerTrip: 1,
  roadside: true,
  choices: [
    { id: 'stop', effects: [] },
    { id: 'pass', effects: [] },
  ],
};
const seller = {
  rightM: 0,
  outM: 3,
  age: 'adult' as const,
  female: true,
  coat: '#d8447a',
  trousers: '#4a4f6b',
  hair: 'bun' as const,
  does: 'offer' as const,
};
const fair: WideScene = {
  eventId: 'market',
  ground: 'market',
  people: [seller, { ...seller, rightM: 20, outM: 16, walkTo: { rightM: -20, outM: 16 } }],
  things: [{ kind: 'peach-stall', rightM: 25.9, outM: 22, turnDeg: 0 }],
  smoke: { rightM: 4, outM: 9, fromM: 1, paint: '#ffffff', size: 0.3, tallM: 6 },
};
const parse = (patch: Partial<WideScene>) => parseRoadsideScenes([{ ...fair, ...patch }], [market]);

const road = {
  id: 'north',
  name: 'north',
  stops: [],
  lengthM: 400,
  points: Array.from({ length: 81 }, (_, i) => ({
    x: 0,
    y: i * 5,
    elevM: 100 + i * 0.25,
    distM: i * 5,
    lat: 0,
    lon: 0,
  })),
} as NetworkSegment;
const network = { id: 'n', origin: { lat: 0, lon: 0 }, segments: [road], junctions: [] };
const ground: OpenGround = { segmentId: 'north', distM: 200, side: 1, outM: 8, turnDeg: 0 };
const place = createWideScenePlacer({
  network: network as unknown as RoadNetwork,
  scenes: [fair],
  groundsOf: (eventId) => (eventId === 'market' ? [{ ...ground, side: -1 }, ground] : undefined),
});
const spot = { id: 'north-200', eventId: 'market', segmentId: 'north', distM: 200 };

describe('wide scenes', () => {
  it('fill their ground, and nobody or nothing leaves it, not even walking', () => {
    expect(parse({})).toEqual([fair]);
    const { alongM, deepM } = GROUND_SIZE.market;
    for (const at of [
      { rightM: alongM / 2 - 0.2, outM: 9 },
      { rightM: 0, outM: deepM - 0.2 },
      { rightM: 0, outM: 0.2 },
    ]) {
      expect(() => parse({ people: [{ ...seller, ...at }] })).toThrow(/leaves its ground/);
      expect(() => parse({ people: [{ ...seller, walkTo: at }] })).toThrow(/leaves its ground/);
      expect(() => parse({ people: [{ ...seller, runTo: at }] })).toThrow(/leaves its ground/);
      expect(() => parse({ things: [{ kind: 'pot-stall', ...at }] })).toThrow(/leaves its ground/);
    }
    // Turned by a right angle a stall needs its length the other way round.
    const long = { kind: 'pot-stall' as const, rightM: 0, outM: 1.4 };
    expect(() => parse({ things: [long] })).not.toThrow();
    expect(() => parse({ things: [{ ...long, turnDeg: 90 }] })).toThrow(/leaves its ground/);
  });

  it('stand on the side they were given, all looking at the road', () => {
    const right = place({ ...spot, side: 1 });
    const left = place({ ...spot, side: -1 });
    // Whoever stops for it waits at the road, not at the far end of the field.
    expect([right.x, right.y]).toEqual([expect.closeTo(4.9, 6), expect.closeTo(200, 6)]);
    expect(right.people[0]).toMatchObject({ x: expect.closeTo(11, 6), roadM: 110 });
    expect(left.people[0]).toMatchObject({ x: expect.closeTo(-11, 6), roadM: 110 });
    // Seen from the scene, right is towards the start of the road on one side and away on the other.
    expect(right.people[1]!.y).toBeCloseTo(220, 6);
    expect(left.people[1]!.y).toBeCloseTo(180, 6);
    expect(Math.sin(right.ground!.headingRad)).toBeCloseTo(-1, 6);
    expect(Math.sin(left.ground!.headingRad)).toBeCloseTo(1, 6);
    expect(right.people).toHaveLength(fair.people.length);
    expect(right.things).toHaveLength(fair.things.length);
  });

  it('keep all of their ground clear, and the view of it from the road', () => {
    const { ground: frame, clear, view, reachM, ...at } = place({ ...spot, side: 1 });
    const { alongM, deepM } = GROUND_SIZE.market;
    const covered = (circles: typeof clear, x: number, y: number) =>
      circles.some((circle) => Math.hypot(circle.x - x, circle.y - y) <= circle.radiusM);
    for (let right = -alongM / 2; right <= alongM / 2; right += 2)
      for (let inM = 1; inM <= deepM; inM += 1) {
        const { x, y } = onGround(frame!, right, inM);
        expect(covered(clear, x, y), `${right}, ${inM}`).toBe(true);
        expect(covered(view, x, y), `${right}, ${inM}`).toBe(true);
      }
    // A tree next to the front corner would hide the first lanes from everybody who comes.
    const corner = onGround(frame!, alongM / 2 + 8, 8);
    expect(covered(clear, corner.x, corner.y)).toBe(false);
    expect(covered(view, corner.x, corner.y)).toBe(true);
    for (const { x, y, radiusM } of [...clear, ...view])
      expect(Math.hypot(x - at.x, y - at.y) + radiusM).toBeLessThanOrEqual(reachM + 1e-9);
  });

  it('refuse a place that is not on the list', () => {
    expect(() => place({ ...spot, side: 1, distM: 260 })).toThrow(/Nothing to show/);
    expect(() => place({ ...spot, side: 1, eventId: 'tea' })).toThrow(/Nothing to show/);
  });
});
