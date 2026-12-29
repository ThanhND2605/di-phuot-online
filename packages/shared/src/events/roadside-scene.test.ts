import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RIDE_ROAD_HALF_WIDTH_M, STEER_SHOULDER_M } from '../index.ts';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import { rectangle, roadGap } from '../poi/building-geometry.ts';
import { BIKE_RADIUS_M, obstacleDistanceM } from '../ride/obstacles.ts';
import type { Obstacle } from '../ride/obstacles.ts';
import {
  createScenePlacer,
  parseRoadsideScenes,
  SCENE_PERSON_RADIUS_M,
  SCENE_ROAD_GAP_M,
  SCENE_THINGS,
} from './roadside-scene.ts';
import type { PlacedScene, RoadsideScene, RoadsideSceneInput } from './roadside-scene.ts';
import type { RoadsideEventSpot } from './roadside.ts';
import type { EventDef } from './schema.ts';

const event = (id: string, roadside?: true): EventDef => ({
  id,
  trigger: { kind: 'random' },
  weight: 1,
  maxPerTrip: 1,
  ...(roadside ? { roadside } : {}),
  choices: [
    { id: 'stop', effects: [] },
    { id: 'pass', effects: [] },
  ],
});
const host = {
  rightM: 0,
  outM: 6.5,
  age: 'adult' as const,
  female: true,
  coat: '#d8447a',
  trousers: '#4a4f6b',
  hair: 'bun' as const,
  does: 'offer' as const,
};
const tea: RoadsideScene = {
  eventId: 'tea',
  people: [host, { ...host, rightM: 2.5 }],
  things: [
    { kind: 'stool', rightM: 1, outM: 5.8 },
    { kind: 'goods-stall', rightM: -2.4, outM: 6.6, turnDeg: 5 },
  ],
  smoke: { rightM: 1, outM: 6, fromM: 0.5, paint: '#ffffff', size: 1 },
};

const road = (
  id: string,
  at: (distM: number) => [number, number],
  lengthM = 400,
): NetworkSegment => ({
  id,
  name: id,
  stops: [],
  lengthM,
  points: Array.from({ length: lengthM / 5 + 1 }, (_, i) => {
    const [x, y] = at(i * 5);
    return { x, y, elevM: 100 + i * 0.25, distM: i * 5, lat: 0, lon: 0 };
  }),
});
const network = (...segments: NetworkSegment[]) =>
  ({ origin: { lat: 0, lon: 0 }, segments, junctions: [] }) as unknown as RoadNetwork;
const north = road('north', (distM) => [0, distM]);
const spot = (side: 1 | -1, distM = 200, segmentId = 'north'): RoadsideEventSpot => ({
  id: `${segmentId}-${distM}`,
  eventId: 'tea',
  segmentId,
  distM,
  side,
});
const set = (at: RoadsideEventSpot, rest: Partial<RoadsideSceneInput> = {}): PlacedScene =>
  createScenePlacer({
    network: network(north),
    scenes: [tea],
    obstacles: [],
    hasRail: () => false,
    ...rest,
  })(at);
const stone = (x: number, y: number, radiusM = 0.55): Obstacle => ({
  shape: 'circle',
  kind: 'rock',
  x,
  y,
  radiusM,
});
/** Corners of everything that stands in a scene. */
const footprints = ({ people, things }: PlacedScene) => [
  ...people.map((at) => rectangle(at, at.headingRad, SCENE_PERSON_RADIUS_M, SCENE_PERSON_RADIUS_M)),
  ...things.map((at) => {
    const { rightM, roadM } = SCENE_THINGS[at.thing.kind];
    return rectangle(at, at.headingRad, rightM, roadM);
  }),
];

describe('what a roadside scene is made of', () => {
  const events = [event('tea', true), event('goats')];

  it('keeps the scenes as written', () => {
    expect(parseRoadsideScenes([tea], events)).toEqual([tea]);
  });

  it('needs exactly one scene for every event that waits beside the road', () => {
    expect(() => parseRoadsideScenes([], events)).toThrow('Event without a scene: tea');
    expect(() => parseRoadsideScenes([tea, tea], events)).toThrow('Two scenes for one event: tea');
    expect(() => parseRoadsideScenes([tea, { ...tea, eventId: 'goats' }], events)).toThrow(
      'Scene without a roadside event: goats',
    );
  });

  it('refuses what would stand in the way of the bike, also when it is turned', () => {
    const with_ = (thing: object) => [{ ...tea, things: [thing] }];
    expect(SCENE_ROAD_GAP_M).toBeCloseTo(
      RIDE_ROAD_HALF_WIDTH_M + STEER_SHOULDER_M + BIKE_RADIUS_M,
      9,
    );
    expect(() => parseRoadsideScenes(with_({ kind: 'stool', rightM: 0, outM: 5 }), events)).toThrow(
      'Scene of tea reaches into the way of the bike',
    );
    const baskets = { kind: 'corn-baskets', rightM: 0, outM: 5.5 };
    expect(parseRoadsideScenes(with_(baskets), events)[0]!.things).toEqual([baskets]);
    expect(() => parseRoadsideScenes(with_({ ...baskets, turnDeg: 90 }), events)).toThrow(
      'reaches into the way',
    );
  });

  it('refuses unknown things, tools and colours', () => {
    for (const people of [
      [{ ...host, coat: 'red' }],
      [{ ...host, holds: 'sword' }],
      [{ ...host, tribe: 'x' }],
      [],
    ])
      expect(() => parseRoadsideScenes([{ ...tea, people }], events)).toThrow();
    expect(() =>
      parseRoadsideScenes([{ ...tea, things: [{ kind: 'castle', rightM: 0, outM: 7 }] }], events),
    ).toThrow();
  });
});

describe('where a roadside scene stands', () => {
  it('faces the road from either side, with the same things to the right of the host', () => {
    for (const side of [1, -1] as const) {
      const scene = set(spot(side));
      const [first, second] = scene.people;
      expect(first!.x).toBeCloseTo(side * 6.5, 6);
      expect(first!.y).toBeCloseTo(200, 6);
      expect(first!.roadM).toBeCloseTo(110, 6);
      // Looking across the road: west from its right side, east from its left one.
      expect(Math.sin(first!.headingRad)).toBeCloseTo(-side, 6);
      expect(second!.y).toBeCloseTo(200 + side * 2.5, 6);
      expect(scene.distM).toBe(200);
      expect(scene.smoke!.x).toBeCloseTo(side * 6, 6);
    }
  });

  it('moves a few metres along the road when a kilometre stone stands right there', () => {
    for (const side of [1, -1] as const) {
      const obstacles = [stone(side * 5.3, 200)];
      const scene = set(spot(side), { obstacles });
      expect(scene.distM).not.toBe(200);
      expect(Math.abs(scene.distM - 200)).toBeLessThanOrEqual(12);
      expect(scene.people).toHaveLength(2);
      expect(scene.things).toHaveLength(2);
      for (const outline of footprints(scene))
        for (const corner of outline)
          expect(obstacleDistanceM(obstacles[0]!, corner.x, corner.y)).toBeGreaterThan(0.1);
      expect(set(spot(side), { obstacles })).toEqual(scene);
    }
  });

  it('leaves out what finds no room, but never the host', () => {
    // A wall of rocks as far as the scene may move.
    const obstacles = Array.from({ length: 60 }, (_, i) => stone(7, 170 + i, 1.4));
    const scene = set(spot(1), { obstacles });
    expect(scene.people.map(({ person }) => person)).toEqual([host]);
    expect(scene.things).toEqual([]);
    expect(scene.clear).toHaveLength(1);
  });

  it('prefers a stretch without a guard rail', () => {
    const scene = set(spot(1), { hasRail: (_id, distM) => distM > 201 });
    expect(scene.distM).toBeLessThan(200);
    expect(scene.distM).toBeGreaterThanOrEqual(188);
    expect(scene.people).toHaveLength(2);
  });

  it('never reaches the asphalt, however the road bends', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 14, max: 400 }),
        fc.constantFrom(1 as const, -1 as const),
        fc.constantFrom(1 as const, -1 as const),
        (radiusM, turn, side) => {
          // Three quarters of a circle at most, so that the road never meets itself.
          const lengthM = 5 * Math.floor(Math.min(400, radiusM * 4.5) / 5);
          const bend = road(
            'bend',
            (distM) => [
              turn * radiusM * (1 - Math.cos(distM / radiusM)),
              radiusM * Math.sin(distM / radiusM),
            ],
            lengthM,
          );
          const middleM = 10 * Math.round(lengthM / 20);
          const scene = set(spot(side, middleM, 'bend'), { network: network(bend) });
          for (const outline of footprints(scene))
            for (let i = 1; i < bend.points.length; i++) {
              const gapM = roadGap(outline, [bend.points[i - 1]!, bend.points[i]!]);
              expect(gapM).toBeGreaterThan(SCENE_ROAD_GAP_M - 1e-6);
            }
        },
      ),
      { numRuns: 60 },
    );
  });

  it('asks for free ground around everything it puts down', () => {
    const { clear, people, things } = set(spot(1));
    expect(clear).toHaveLength(people.length + things.length);
    for (const at of [...people, ...things])
      expect(clear.some((area) => area.x === at.x && area.y === at.y && area.radiusM > 0.6)).toBe(
        true,
      );
  });

  it('refuses a place without a scene or without a road', () => {
    expect(() => set({ ...spot(1), eventId: 'goats' })).toThrow('Nothing to show at north-200');
    expect(() => set(spot(1, 200, 'nowhere'))).toThrow('Nothing to show at nowhere-200');
  });
});
