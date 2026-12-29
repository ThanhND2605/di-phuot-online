import { readFileSync } from 'node:fs';
import { haGiangNetwork, haGiangOpenGround, roadsideScenes } from '@phuot/content';
import {
  createTerrainCarver,
  decodeTerrainPack,
  GROUND_KINDS,
  GROUND_SIZE,
  groundFrame,
  onGround,
  parseTerrainIndex,
  sampleRouteAt,
  sampleTileHeightM,
  TERRAIN_CARVE,
  tileCoordAt,
  tileKey,
  tileOrigin,
} from '@phuot/shared';
import type { GroundKind, TerrainTile, Vec2 } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import { RiceTerraces } from './roadside-rice-terraces';
import { HeightGrid } from './roadside-scene-ground';

const TERRAIN = new URL('../../../../packages/content/terrain/ha-giang/', import.meta.url);
const { blocks } = parseTerrainIndex(
  JSON.parse(readFileSync(new URL('index.json', TERRAIN), 'utf8')),
);
const tiles = new Map<string, TerrainTile>();
for (const block of blocks)
  for (const tile of decodeTerrainPack(readFileSync(new URL(`${block}.bin`, TERRAIN))))
    tiles.set(tileKey(tile.coord), tile);
const carve = {
  polylines: haGiangNetwork.segments.map(({ points }) => points),
  ...TERRAIN_CARVE,
};
const carvers = new Map<string, ReturnType<typeof createTerrainCarver>>();
/** Height of the ground after the road has been cut into it, worked out without the generator. */
function heightM({ x, y }: Vec2): number {
  const coord = tileCoordAt({ x, y });
  const key = tileKey(coord);
  const tile = tiles.get(key);
  if (!tile) throw new Error(`No terrain at ${x}, ${y}`);
  const origin = tileOrigin(coord);
  let carver = carvers.get(key);
  if (!carver) carvers.set(key, (carver = createTerrainCarver(origin, carve)));
  return carver.height(x, y, sampleTileHeightM(tile, { x: x - origin.x, y: y - origin.y }));
}

const COLUMNS = 8;
const ROWS = 5;
/** Heights above the road all over a piece of ground. */
function heightsOf(
  kind: GroundKind,
  ground: (typeof haGiangOpenGround.grounds)[GroundKind][number],
) {
  const { points } = haGiangNetwork.segments.find(({ id }) => id === ground.segmentId)!;
  const frame = groundFrame(points, ground);
  const { alongM, deepM } = GROUND_SIZE[kind];
  return Array.from({ length: COLUMNS + 1 }, (_, i) =>
    Array.from(
      { length: ROWS + 1 },
      (_, j) =>
        heightM(onGround(frame, (i / COLUMNS - 0.5) * alongM, (j / ROWS) * deepM)) - frame.roadM,
    ),
  );
}
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** What a scene of each kind can be built on: stalls on low walls, rice on terraces, grass. */
const GENTLE: Record<GroundKind, { along: number; away: number; steep: number; range: number }> = {
  market: { along: 0.095, away: 0.21, steep: 0.31, range: 11.5 },
  field: { along: 0.105, away: 0.35, steep: 0.45, range: 20.5 },
  meadow: { along: 0.165, away: 0.27, steep: 0.33, range: 22.5 },
};
/** The places are shared out, so that no single test keeps a slow machine busy for long. */
const SHARES = 3;

describe('open ground on the real terrain', () => {
  for (const kind of GROUND_KINDS)
    it.each(Array.from({ length: SHARES }, (_, share) => share))(
      `is gentle enough for a ${kind}, part %i`,
      (share) => {
        const { alongM, deepM } = GROUND_SIZE[kind];
        const limits = GENTLE[kind];
        const places = haGiangOpenGround.grounds[kind].filter((_, i) => i % SHARES === share);
        expect(places.length).toBeGreaterThan(25);
        for (const ground of places) {
          const label = `${ground.segmentId}@${ground.distM}`;
          const heights = heightsOf(kind, ground);
          const along = heights
            .slice(1)
            .flatMap((line, i) => line.map((h, j) => ((h - heights[i]![j]!) * COLUMNS) / alongM));
          const away = heights.flatMap((line) =>
            line.slice(1).map((h, j) => ((h - line[j]!) * ROWS) / deepM),
          );
          expect(Math.abs(mean(along)), label).toBeLessThan(limits.along);
          expect(Math.abs(mean(away)), label).toBeLessThan(limits.away);
          const steep = [...along, ...away].map(Math.abs).sort((a, b) => a - b);
          expect(steep[Math.floor(steep.length * 0.88)], label).toBeLessThan(limits.steep);
          const all = heights.flat();
          expect(Math.max(...all) - Math.min(...all), label).toBeLessThan(limits.range);
          // The front edge meets the verge: nobody climbs or jumps down to the first stall.
          if (kind !== 'meadow')
            expect(Math.abs(mean(heights.map((line) => line[0]!))), label).toBeLessThan(2.6);
        }
      },
    );
});

/** Every hillside of the list with its terraces, and everything that is put on them. */
function hillsideOf(ground: (typeof haGiangOpenGround.grounds)['field'][number]) {
  const { points } = haGiangNetwork.segments.find(({ id }) => id === ground.segmentId)!;
  const frame = groundFrame(points, ground);
  const groundM = (x: number, z: number) => heightM(onGround(frame, x, z)) - frame.roadM;
  const { alongM, deepM } = GROUND_SIZE.field;
  const grid = new HeightGrid(alongM / 2 + 2, -3, deepM + 2);
  for (const step of grid.fill(groundM)) expect(step).toBeUndefined();
  const terraces = RiceTerraces.on(grid);
  if (!terraces) return undefined;
  const harvest = roadsideScenes.find(({ eventId }) => eventId === 'mua-gat')!;
  const { people, things } = terraces.arrange(harvest.things, harvest.people);
  const { treadM } = terraces;
  const isLevel = (x: number, z: number, roomM: number) =>
    [-roomM, roomM].every((dx) =>
      [-roomM, roomM].every((dz) => treadM(x + dx, z + dz) === treadM(x, z)),
    );
  /** How many people the camera behind a rider sees who looks straight ahead. */
  const inView = (dir: 1 | -1, awayM: number): number => {
    const bike = sampleRouteAt(points, ground.distM - dir * awayM);
    const headingRad = bike.headingRad + (dir < 0 ? Math.PI : 0);
    const eye = {
      x: bike.x - 7.5 * Math.sin(headingRad),
      y: bike.y - 7.5 * Math.cos(headingRad),
      heightM: bike.elevM + 3.2 - frame.roadM,
    };
    const [sin, cos] = [Math.sin(frame.headingRad), Math.cos(frame.headingRad)];
    const topM = (x: number, y: number) => {
      const [dx, dy] = [x - frame.x, y - frame.y];
      const [right, away] = [dx * cos - dy * sin, -(dx * sin + dy * cos)];
      const isField = Math.abs(right) < alongM / 2 - 2 && away > 0.5 && away < deepM - 1;
      return isField ? treadM(right, away) : heightM({ x, y }) - frame.roadM;
    };
    return people.filter(({ rightM, outM }) => {
      const at = onGround(frame, rightM, outM);
      const chestM = treadM(rightM, outM) + 1.1;
      const [dx, dy] = [at.x - eye.x, at.y - eye.y];
      const offRad = Math.atan2(dx, dy) - headingRad;
      if (Math.cos(offRad) < Math.cos(Math.PI / 4)) return false;
      const steps = Math.ceil(Math.hypot(dx, dy));
      return Array.from({ length: steps - 2 }, (_, i) => (i + 1) / steps).every(
        (t) => topM(eye.x + dx * t, eye.y + dy * t) < mix(eye.heightM, chestM, t),
      );
    }).length;
  };
  return { terraces, people, things, groundM, isLevel, inView };
}
const mix = (from: number, to: number, t: number) => from + (to - from) * t;

describe('rice terraces on the real hillsides', () => {
  const { field } = haGiangOpenGround.grounds;
  it.each(Array.from({ length: SHARES }, (_, share) => share))(
    'have everybody on a tread of their own size and in view of the road, part %i',
    (share) => {
      let hillsides = 0;
      for (const [i, ground] of field.entries()) {
        const made = i % SHARES === share && hillsideOf(ground);
        if (!made) continue;
        hillsides++;
        const label = `${ground.segmentId}@${ground.distM}`;
        const { terraces, people, things, groundM, isLevel, inView } = made;
        const { treadM, stepM } = terraces;
        expect(stepM, label).toBeLessThan(1.5);
        for (let x = -39; x <= 39; x += 3)
          for (let z = 1.5; z < 37; z += 2.5) {
            const aboveM = treadM(x, z) - groundM(x, z);
            expect(aboveM, `${label} at ${x}, ${z}`).toBeGreaterThan(-0.02);
            expect(aboveM, `${label} at ${x}, ${z}`).toBeLessThan(stepM + 0.8);
          }
        const mat = things.find(({ kind }) => kind === 'thresh-mat')!;
        for (const { rightM, outM, walkTo, does } of people) {
          const ways = walkTo ? [0, 0.25, 0.5, 0.75, 1] : [0];
          for (const t of ways) {
            const x = mix(rightM, walkTo?.rightM ?? rightM, t);
            const z = mix(outM, walkTo?.outM ?? outM, t);
            expect(isLevel(x, z, 0.2), `${label}: ${does} at ${x}, ${z}`).toBe(true);
            expect(treadM(x, z), `${label}: ${does}`).toBe(treadM(rightM, outM));
          }
          if (does === 'thresh')
            expect(treadM(rightM, outM), label).toBe(treadM(mat.rightM, mat.outM));
        }
        for (const { kind, rightM, outM } of things)
          expect(isLevel(rightM, outM, 0.4), `${label}: ${kind}`).toBe(true);
        for (const dir of [1, -1] as const) {
          const seen = Math.max(...[60, 45, 30].map((awayM) => inView(dir, awayM)));
          expect(seen, `${label} riding ${dir}`).toBeGreaterThanOrEqual(6);
        }
      }
      expect(hillsides).toBeGreaterThan(10);
    },
  );
});
