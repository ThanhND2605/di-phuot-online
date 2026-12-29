import {
  createRoadsideLife,
  LIFE_CHUNK_M,
  lifePoseAt,
  SCENE_PERSON_RADIUS_M,
  SCENE_ROAD_GAP_M,
  SCENE_THINGS,
  SEASON_IDS,
  STONE_RADIUS_M,
} from '@phuot/shared';
import type { PlacedScene, Vec2 } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import {
  eventDefs,
  haGiangLifeInput,
  haGiangNetwork,
  haGiangRoadside,
  haGiangRoadsideEvents,
  haGiangRoadsideScenes,
  roadsideScenes,
} from './index.ts';

const sites = { buildings: [], landmarks: [], signs: [] };
const { stones } = haGiangRoadside(sites);

/** Every place of many trips once; different trips often share one. */
const scenes = new Map<string, PlacedScene>();
for (const seasonId of SEASON_IDS)
  for (let seed = 1; seed <= 60; seed++)
    for (const difficultyId of ['phuot', 'real'] as const)
      for (const scene of haGiangRoadsideScenes(
        { seed: seed * 7919, seasonId, difficultyId },
        sites,
      ))
        scenes.set(`${scene.spot.eventId}/${scene.spot.id}/${scene.spot.side}`, scene);

const pieces = ({ people, things }: PlacedScene) => [
  ...people.map(({ x, y, headingRad }) => {
    const [right, road] = [SCENE_PERSON_RADIUS_M, SCENE_PERSON_RADIUS_M];
    return { x, y, headingRad, right, road, round: true };
  }),
  ...things.map(({ x, y, headingRad, thing }) => {
    const { rightM: right, roadM: road } = SCENE_THINGS[thing.kind];
    return { x, y, headingRad, right, road, round: false };
  }),
];
/** How far a point lies outside somebody or something; 0 inside. */
function outside(at: ReturnType<typeof pieces>[number], p: Vec2): number {
  const [dx, dy] = [p.x - at.x, p.y - at.y];
  if (at.round) return Math.max(0, Math.hypot(dx, dy) - at.right);
  const [sin, cos] = [Math.sin(at.headingRad), Math.cos(at.headingRad)];
  return Math.hypot(
    Math.max(0, Math.abs(dx * cos - dy * sin) - at.right),
    Math.max(0, Math.abs(dx * sin + dy * cos) - at.road),
  );
}
const CELL_M = 64;
const cellOf = (x: number, y: number) => `${Math.floor(x / CELL_M)}/${Math.floor(y / CELL_M)}`;
/** Every metre of every road, by the square it lies in: going over all roads per scene took 40 s on CI. */
const asphalt = new Map<string, Vec2[]>();
for (const { points } of haGiangNetwork.segments)
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const steps = Math.max(1, Math.ceil(b.distM - a.distM));
    for (let k = 0; k <= steps; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps };
      const cell = cellOf(p.x, p.y);
      const there = asphalt.get(cell);
      if (there) there.push(p);
      else asphalt.set(cell, [p]);
    }
  }
/** All road within one square of a place, so at least 64 m around it. */
const roadAround = ({ x, y }: Vec2) =>
  [-CELL_M, 0, CELL_M].flatMap((dx) =>
    [-CELL_M, 0, CELL_M].flatMap((dy) => asphalt.get(cellOf(x + dx, y + dy)) ?? []),
  );
const pointsOf = (segmentId: string) =>
  haGiangNetwork.segments.find(({ id }) => id === segmentId)!.points;

describe('scenes beside the real roads', () => {
  it('shows from afar what every card tells, and dresses nobody twice the same', () => {
    expect(roadsideScenes.map(({ eventId }) => eventId).sort()).toEqual(
      eventDefs
        .filter(({ roadside }) => roadside)
        .map(({ id }) => id)
        .sort(),
    );
    const smoking = roadsideScenes.filter(({ smoke }) => smoke).map(({ eventId }) => eventId);
    expect(smoking).toEqual([
      'corn-seller',
      'tea-invite',
      'cho-tet',
      'mua-gat',
      'banh-tam-giac-mach',
    ]);
    // Without a fire something else has to tower over the road.
    for (const { eventId, smoke, things } of roadsideScenes)
      if (!smoke)
        expect(Math.max(...things.map(({ heightM = 0 }) => heightM)), eventId).toBeGreaterThan(8);
    const coats = roadsideScenes.flatMap(({ people }) =>
      people.map(({ coat, does }) => coat + does),
    );
    expect(new Set(coats).size).toBe(coats.length);
  });

  it('never puts anything on a kilometre stone or in front of one', () => {
    expect(scenes.size).toBeGreaterThan(1000);
    expect(stones.length).toBeGreaterThan(300);
    let beside = 0;
    for (const scene of scenes.values()) {
      const near = stones.filter(({ x, y }) => Math.hypot(x - scene.x, y - scene.y) < 40);
      if (near.length) beside++;
      for (const at of pieces(scene))
        for (const stone of near)
          expect(outside(at, stone), scene.spot.id).toBeGreaterThan(STONE_RADIUS_M);
    }
    // Places lie on round distances, exactly where the stones do.
    expect(beside).toBeGreaterThan(40);
  });

  it('keeps the way of the bike free on every road and stays at its place', () => {
    for (const scene of scenes.values()) {
      expect(Math.abs(scene.distM - scene.spot.distM), scene.spot.id).toBeLessThanOrEqual(12);
      const near = roadAround(scene);
      // Its own road at least, or the check below would look at nothing.
      expect(near.length, scene.spot.id).toBeGreaterThan(60);
      for (const at of pieces(scene))
        for (const p of near)
          if (outside(at, p) < SCENE_ROAD_GAP_M - 1e-6)
            expect.fail(`${scene.spot.eventId} at ${scene.spot.id} reaches the road`);
    }
  });

  it('finds room for whole scenes nearly everywhere, and for every host', () => {
    let whole = 0;
    for (const { spot, people, things } of scenes.values()) {
      const wanted = roadsideScenes.find(({ eventId }) => eventId === spot.eventId)!;
      expect(people[0]!.person).toBe(wanted.people[0]);
      if (people.length === wanted.people.length && things.length === wanted.things.length) whole++;
    }
    expect(whole / scenes.size).toBeGreaterThan(0.98);
  });

  it('gives everybody on the same trip the same scenes, and another season other ones', () => {
    const trip = { seed: 12, seasonId: 'lua-chin', difficultyId: 'phuot' } as const;
    const found = haGiangRoadsideScenes(trip, sites);
    expect(haGiangRoadsideScenes({ ...trip }, sites)).toBe(found);
    expect(found.map(({ spot }) => spot)).toEqual(haGiangRoadsideEvents(trip));
    // Sites of another client are another object with the same content.
    expect(haGiangRoadsideScenes(trip, { ...sites })).toEqual(found);
    const eventsIn = (seasonId: (typeof SEASON_IDS)[number]) =>
      new Set(
        [...Array(30).keys()].flatMap((seed) =>
          haGiangRoadsideScenes({ ...trip, seed, seasonId }, sites).map(({ spot }) => spot.eventId),
        ),
      );
    const always = ['corn-seller', 'photo-kids', 'tea-invite'];
    expect([...eventsIn('lua-chin')].sort()).toEqual([
      'corn-seller',
      'mua-gat',
      'photo-kids',
      'tea-invite',
    ]);
    expect([...eventsIn('hoa-dao')].sort()).toEqual(['cho-tet', ...always]);
    expect([...eventsIn('nuoc-do')].sort()).toEqual(always);
  });

  it('keeps passers-by and their animals out of the scenes', () => {
    const bodiesInside = (withScenes: boolean): number => {
      let inside = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const seasonId = SEASON_IDS[seed % SEASON_IDS.length]!;
        const found = haGiangRoadsideScenes({ seed, seasonId, difficultyId: 'real' }, sites);
        const life = createRoadsideLife(haGiangLifeInput(seed, sites, withScenes ? found : []));
        for (const { spot, clear } of found) {
          const chunk = Math.floor(spot.distM / LIFE_CHUNK_M);
          for (const spawn of [-1, 0, 1].flatMap((step) =>
            life.chunk(spot.segmentId, chunk + step),
          ))
            for (let timeS = 0; timeS < 24; timeS += 2) {
              const at = lifePoseAt(pointsOf(spot.segmentId), spawn, timeS);
              if (clear.some(({ x, y, radiusM }) => Math.hypot(x - at.x, y - at.y) < radiusM))
                inside++;
            }
        }
      }
      return inside;
    };
    expect(bodiesInside(false)).toBeGreaterThan(50);
    expect(bodiesInside(true)).toBe(0);
  });
});
