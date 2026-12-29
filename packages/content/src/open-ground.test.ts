import {
  createRiverLookup,
  createWideScenePlacer,
  GROUND_KINDS,
  GROUND_SIZE,
  groundFrame,
  MEADOW_ROAD_GAP_M,
  obstacleDistanceM,
  onGround,
  PLACES_APART_M,
  sampleRouteAt,
} from '@phuot/shared';
import type { GroundKind, OpenGround, Vec2 } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import {
  eventDefs,
  groundsOf,
  haGiangLifeInput,
  haGiangNetwork,
  haGiangOpenGround,
  haGiangRoadsideEvents,
  haGiangWater,
  roadsideScenes,
} from './index.ts';
import { kiteMeadow } from './wide-scenes.ts';

const { grounds } = haGiangOpenGround;
const KIND_OF = { 'cho-tet': 'market', 'mua-gat': 'field', 'photo-kids': 'meadow' } as const;
const pointsOf = (segmentId: string) =>
  haGiangNetwork.segments.find(({ id }) => id === segmentId)!.points;

const CELL_M = 64;
const cellOf = (x: number, y: number) => `${Math.floor(x / CELL_M)}/${Math.floor(y / CELL_M)}`;
interface RoadPoint extends Vec2 {
  segmentId: string;
  distM: number;
}
/** Every second metre of every road, by the square it lies in. */
const asphalt = new Map<string, RoadPoint[]>();
for (const { id, points, lengthM } of haGiangNetwork.segments)
  for (let distM = 0; distM <= lengthM; distM += 2) {
    const { x, y } = sampleRouteAt(points, distM);
    const there = asphalt.get(cellOf(x, y));
    if (there) there.push({ x, y, segmentId: id, distM });
    else asphalt.set(cellOf(x, y), [{ x, y, segmentId: id, distM }]);
  }
const roadsAround = ({ x, y }: Vec2): RoadPoint[] =>
  [-CELL_M, 0, CELL_M].flatMap((dx) =>
    [-CELL_M, 0, CELL_M].flatMap((dy) => asphalt.get(cellOf(x + dx, y + dy)) ?? []),
  );
const nearestM = (at: Vec2, roads: readonly RoadPoint[]): number => {
  let best = Infinity;
  for (const { x, y } of roads) best = Math.min(best, Math.hypot(x - at.x, y - at.y));
  return best;
};
/** Points all over the ground, its corners and edges included. */
function pointsOn(kind: GroundKind, ground: OpenGround, stepM = 2): Vec2[] {
  const { alongM, deepM } = GROUND_SIZE[kind];
  const frame = groundFrame(pointsOf(ground.segmentId), ground);
  const [columns, rows] = [Math.ceil(alongM / stepM), Math.ceil(deepM / stepM)];
  return Array.from({ length: (columns + 1) * (rows + 1) }, (_, i) => {
    const [column, row] = [i % (columns + 1), Math.floor(i / (columns + 1))];
    return onGround(frame, (column / columns - 0.5) * alongM, (row / rows) * deepM);
  });
}
const name = ({ segmentId, distM, side }: OpenGround) => `${segmentId}@${distM}/${side}`;

describe('open ground beside the real roads', () => {
  it('is wide enough for a whole market, a whole field and a meadow', () => {
    expect(GROUND_SIZE.market.alongM).toBeGreaterThanOrEqual(50);
    expect(GROUND_SIZE.market.deepM).toBeGreaterThanOrEqual(20);
    expect(GROUND_SIZE.field.alongM).toBeGreaterThanOrEqual(80);
    expect(GROUND_SIZE.field.deepM).toBeGreaterThanOrEqual(35);
    // A place every few kilometres of the 303 km that most trips ride.
    for (const kind of GROUND_KINDS) expect(grounds[kind].length, kind).toBeGreaterThan(90);
  });

  it.each(GROUND_KINDS)(
    '%s: leaves its own road to the bike and every other road alone',
    (kind) => {
      const own = kind === 'meadow' ? MEADOW_ROAD_GAP_M : 5.8;
      for (const ground of grounds[kind]) {
        const { alongM, deepM } = GROUND_SIZE[kind];
        const frame = groundFrame(pointsOf(ground.segmentId), ground);
        const roads = roadsAround(onGround(frame, 0, deepM / 2));
        const others = roads.filter(
          ({ segmentId, distM }) =>
            segmentId !== ground.segmentId || Math.abs(distM - ground.distM) > alongM / 2 + 45,
        );
        for (const at of pointsOn(kind, ground, 4)) {
          expect(nearestM(at, roads), name(ground)).toBeGreaterThanOrEqual(own);
          expect(nearestM(at, others), name(ground)).toBeGreaterThanOrEqual(
            kind === 'meadow' ? own : 13,
          );
        }
      }
    },
  );

  it.each(GROUND_KINDS)('%s: is dry, and nobody has built or parked anything there', (kind) => {
    const riverM = createRiverLookup(haGiangWater.rivers, 40);
    const { obstacles } = haGiangLifeInput(1);
    expect(obstacles.length).toBeGreaterThan(600);
    for (const ground of grounds[kind]) {
      const points = pointsOn(kind, ground);
      const middle = points[Math.floor(points.length / 2)]!;
      const near = obstacles.filter(({ x, y }) => Math.hypot(x - middle.x, y - middle.y) < 120);
      for (const at of points) {
        expect(riverM(at.x, at.y) ?? 40, name(ground)).toBeGreaterThan(4);
        for (const obstacle of near)
          if (obstacleDistanceM(obstacle, at.x, at.y) < 0.4)
            expect.fail(
              `${kind} ${name(ground)} lies on something at ${obstacle.x}, ${obstacle.y}`,
            );
      }
    }
  });
});

const placeWide = createWideScenePlacer({
  network: haGiangNetwork,
  scenes: roadsideScenes,
  groundsOf,
});
/** The children at every meadow of the list, whether or not some trip leads there. */
const meadows = grounds.meadow.map(({ segmentId, distM, side }) =>
  placeWide({ id: `${segmentId}-${distM}`, eventId: 'photo-kids', segmentId, distM, side }),
);

describe('wide scenes beside the real roads', () => {
  it('fill their ground: a market of three lanes, a field of eighty metres', () => {
    const extent = (eventId: string) => {
      const { people, things } = roadsideScenes.find((scene) => scene.eventId === eventId)!;
      const pieces = [...people, ...things];
      const along = pieces.map(({ rightM }) => rightM);
      const deep = pieces.map(({ outM }) => outM);
      return {
        alongM: Math.max(...along) - Math.min(...along),
        deepM: Math.max(...deep) - Math.min(...deep),
        people: people.length,
      };
    };
    const market = extent('cho-tet');
    expect(market.alongM).toBeGreaterThanOrEqual(50);
    expect(market.deepM).toBeGreaterThanOrEqual(17);
    expect(market.people).toBeGreaterThanOrEqual(20);
    expect(market.people).toBeLessThanOrEqual(30);
    const field = extent('mua-gat');
    expect(field.alongM).toBeGreaterThanOrEqual(70);
    expect(field.people).toBeGreaterThanOrEqual(8);
    expect(field.people).toBeLessThanOrEqual(12);
    const children = kiteMeadow.people;
    expect(children.length).toBeGreaterThanOrEqual(4);
    expect(children.length).toBeLessThanOrEqual(6);
    // Two of them at least have their hands free and run to meet whoever stops.
    expect(children.filter(({ runTo }) => runTo).length).toBeGreaterThanOrEqual(2);
    expect(new Set(children.map(({ age }) => age))).toEqual(new Set(['child']));
  });

  it('let the children play far from every road, also when they come running', () => {
    for (const { ground, people, spot } of meadows) {
      const roads = roadsAround(onGround(ground!, 0, 14));
      const middle = { x: 0, y: 0 };
      for (const { x, y, person } of people) {
        expect(nearestM({ x, y }, roads), spot.id).toBeGreaterThanOrEqual(MEADOW_ROAD_GAP_M);
        for (const to of [person.runTo, person.walkTo])
          if (to)
            expect(
              nearestM(onGround(ground!, to.rightM, to.outM), roads),
              spot.id,
            ).toBeGreaterThanOrEqual(MEADOW_ROAD_GAP_M);
        middle.x += x / people.length;
        middle.y += y / people.length;
      }
      const away = nearestM(middle, roads);
      expect(away, spot.id).toBeGreaterThanOrEqual(29.5);
      expect(away, spot.id).toBeLessThanOrEqual(70);
    }
  });

  it('are found for nearly every event that needs one, a kilometre from everything else', () => {
    const wide = new Set(Object.keys(KIND_OF));
    const roads = new Map(haGiangNetwork.segments.map(({ id, points }) => [id, points]));
    let [found, closest] = [0, Infinity];
    const met = new Map<string, number>();
    for (const seasonId of ['hoa-dao', 'lua-chin', 'nuoc-do'] as const)
      for (let seed = 1; seed <= 120; seed++) {
        const spots = haGiangRoadsideEvents({ seed, seasonId, difficultyId: 'phuot' });
        for (const spot of spots) {
          met.set(spot.eventId, (met.get(spot.eventId) ?? 0) + 1);
          if (!wide.has(spot.eventId)) continue;
          found++;
          const kind = KIND_OF[spot.eventId as keyof typeof KIND_OF];
          expect(
            grounds[kind].some(
              ({ segmentId, distM, side }) =>
                segmentId === spot.segmentId && distM === spot.distM && side === spot.side,
            ),
            spot.id,
          ).toBe(true);
          const at = sampleRouteAt(roads.get(spot.segmentId)!, spot.distM);
          for (const other of spots) {
            if (other === spot) continue;
            const there = sampleRouteAt(roads.get(other.segmentId)!, other.distM);
            closest = Math.min(closest, Math.hypot(at.x - there.x, at.y - there.y));
          }
        }
      }
    expect(found).toBeGreaterThan(200);
    expect(closest).toBeGreaterThanOrEqual(PLACES_APART_M);
    // The limit per trip and the seasons decide how often each event is met, not the ground.
    const most = (id: string) => eventDefs.find((def) => def.id === id)!.maxPerTrip!;
    expect(met.get('photo-kids')! / (360 * most('photo-kids'))).toBeGreaterThan(0.8);
  });
});
