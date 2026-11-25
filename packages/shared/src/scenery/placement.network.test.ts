import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../geo/projection.ts';
import { TERRAIN_GRID_SIZE, tileOrigin, type TerrainTile } from '../terrain/tiles.ts';
import { placeScenery, ROAD_CLEAR_M, type PlacementInput, type ScenerySpawn } from './placement.ts';

// Keep this input usable against the old API so the tests expose behavioural failures first.
type NetworkInput = PlacementInput & { roads?: readonly (readonly Vec2[])[] };
const place = (input: NetworkInput) => placeScenery(input);
const tile: TerrainTile = {
  coord: { ix: 0, iy: 0 },
  heightsDm: new Int16Array(TERRAIN_GRID_SIZE ** 2).fill(1000),
};
const a = [
  { x: 0, y: 64 },
  { x: 512, y: 64 },
];
const b = [
  { x: 0, y: 448 },
  { x: 512, y: 448 },
];
function nearest(spawn: ScenerySpawn, road: readonly Vec2[]) {
  const start = road[0]!;
  const end = road[1]!;
  const dx = end.x - start.x;
  const dz = end.y - start.y;
  const t = Math.max(
    0,
    Math.min(1, ((spawn.x - start.x) * dx + (spawn.z - start.y) * dz) / (dx * dx + dz * dz)),
  );
  const x = start.x + t * dx;
  const z = start.y + t * dz;
  return { x, z, distance: Math.hypot(spawn.x - x, spawn.z - z) };
}

describe('network scenery placement', () => {
  it('preserves every spawn and RNG draw for a single polyline through either API', () => {
    fc.assert(
      fc.property(
        fc.record({ ix: fc.integer({ min: -20, max: 20 }), iy: fc.integer({ min: -20, max: 20 }) }),
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.array(
          fc.record({
            x: fc.integer({ min: -600, max: 1112 }),
            y: fc.integer({ min: -600, max: 1112 }),
          }),
          { minLength: 0, maxLength: 30 },
        ),
        (coord, seed, local) => {
          const origin = tileOrigin(coord);
          const road = local.map((p) => ({ x: origin.x + p.x, y: origin.y + p.y }));
          const input = { tile: { ...tile, coord }, seed, road };
          const expected = place(input);
          expect(place({ ...input, road: [], roads: [road] })).toEqual(expected);
          expect(place({ ...input, roads: [] })).toEqual(expected);
        },
      ),
      { numRuns: 75, seed: 224 },
    );
  });

  it('clears both disconnected polylines, including the union with legacy road', () => {
    for (let seed = 0; seed < 12; seed++) {
      for (const input of [
        { road: a, roads: [b] },
        { road: [], roads: [a, b] },
      ]) {
        const spawns = place({ tile, seed, ...input });
        expect(spawns.length).toBeGreaterThan(0);
        for (const spawn of spawns)
          for (const road of [a, b])
            expect(nearest(spawn, road).distance).toBeGreaterThanOrEqual(ROAD_CLEAR_M);
      }
    }
  });

  it('allows dense scenery at the midpoint of the connector that concatenation invents', () => {
    const first = [
      { x: 0, y: 80 },
      { x: 80, y: 80 },
    ];
    const second = [
      { x: 432, y: 432 },
      { x: 512, y: 432 },
    ];
    const connector = [first[1]!, second[0]!];
    let nearMidpoint = 0;
    for (let seed = 0; seed < 12; seed++) {
      const joined = place({ tile, seed, road: [...first, ...second] });
      expect(joined.length).toBeGreaterThan(0);
      expect(joined.every((spawn) => nearest(spawn, connector).distance >= ROAD_CLEAR_M)).toBe(
        true,
      );
      const separate = place({ tile, seed, road: [], roads: [first, second] });
      nearMidpoint += separate.filter(
        (spawn) =>
          Math.hypot(spawn.x - 256, spawn.z - 256) < 60 &&
          nearest(spawn, connector).distance < ROAD_CLEAR_M,
      ).length;
    }
    expect(nearMidpoint).toBeGreaterThan(0);
  });

  it('faces houses toward the nearest polyline, including the second one', () => {
    let secondRoadHouses = 0;
    for (let seed = 0; seed < 12; seed++) {
      for (const house of place({ tile, seed, road: a, roads: [b] })) {
        if (house.kind !== 'house') continue;
        const pa = nearest(house, a);
        const pb = nearest(house, b);
        const p = pa.distance <= pb.distance ? pa : pb;
        if (p === pb) secondRoadHouses++;
        const dot =
          (Math.sin(house.rotY) * (p.x - house.x) + Math.cos(house.rotY) * (p.z - house.z)) /
          p.distance;
        expect(Math.acos(Math.max(-1, Math.min(1, dot)))).toBeLessThanOrEqual(0.2 + 1e-9);
      }
    }
    expect(secondRoadHouses).toBeGreaterThan(0);
  });
});
