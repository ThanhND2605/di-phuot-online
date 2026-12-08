import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../geo/projection.ts';
import {
  TERRAIN_GRID_SIZE,
  TERRAIN_GRID_STEP_M,
  TERRAIN_TILE_SIZE_M,
  sampleTileHeightM,
  tileOrigin,
  type TerrainTile,
  type TileCoord,
} from '../terrain/tiles.ts';
import {
  FOREST_PATCH_M,
  MAX_SPAWNS_PER_TILE,
  ROAD_CLEAR_M,
  SCENERY_CELL_M,
  forestDensity,
  placeScenery,
  type PlacementInput,
  type ScenerySpawn,
} from './placement.ts';

// h = 100 + slope*x: these slopes have exact decimetre increments at 16 m.
function makeTile(slope = 0, coord: TileCoord = { ix: 2, iy: -3 }): TerrainTile {
  const heightsDm = new Int16Array(TERRAIN_GRID_SIZE ** 2);
  for (let row = 0; row < TERRAIN_GRID_SIZE; row += 1) {
    for (let col = 0; col < TERRAIN_GRID_SIZE; col += 1) {
      heightsDm[row * TERRAIN_GRID_SIZE + col] = Math.round(
        (100 + slope * col * TERRAIN_GRID_STEP_M) * 10,
      );
    }
  }
  return { coord, heightsDm };
}

function inputFor(tile = makeTile(), seed = 1): PlacementInput {
  const origin = tileOrigin(tile.coord);
  return {
    tile,
    seed,
    road: [
      { x: origin.x, y: origin.y + TERRAIN_TILE_SIZE_M / 2 },
      { x: origin.x + TERRAIN_TILE_SIZE_M, y: origin.y + TERRAIN_TILE_SIZE_M / 2 },
    ],
    exclusions: [{ x: origin.x + 160, z: origin.y + 160, radiusM: 100 }],
  };
}

// Independent segment projection oracle; road fixtures have exactly two endpoints.
function nearestRoad(spawn: ScenerySpawn, road: readonly Vec2[]): Vec2 {
  const [a, b] = road;
  if (a === undefined || b === undefined) throw new Error('fixture requires a segment');
  const dx = b.x - a.x;
  const dz = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(1, ((spawn.x - a.x) * dx + (spawn.z - a.y) * dz) / (dx * dx + dz * dz)),
  );
  return { x: a.x + t * dx, y: a.y + t * dz };
}

function roadDistance(spawn: ScenerySpawn, road: readonly Vec2[]): number {
  const point = nearestRoad(spawn, road);
  return Math.hypot(spawn.x - point.x, spawn.z - point.y);
}

function expectInvariants(spawns: readonly ScenerySpawn[], input: PlacementInput): void {
  const origin = tileOrigin(input.tile.coord);
  for (const spawn of spawns) {
    expect(roadDistance(spawn, input.road)).toBeGreaterThanOrEqual(ROAD_CLEAR_M);
    for (const exclusion of input.exclusions ?? []) {
      expect(Math.hypot(spawn.x - exclusion.x, spawn.z - exclusion.z)).toBeGreaterThanOrEqual(
        exclusion.radiusM,
      );
    }
    expect(spawn.x).toBeGreaterThanOrEqual(origin.x);
    expect(spawn.x).toBeLessThanOrEqual(origin.x + TERRAIN_TILE_SIZE_M);
    expect(spawn.z).toBeGreaterThanOrEqual(origin.y);
    expect(spawn.z).toBeLessThanOrEqual(origin.y + TERRAIN_TILE_SIZE_M);
    const height = sampleTileHeightM(input.tile, { x: spawn.x - origin.x, y: spawn.z - origin.y });
    expect(Math.abs(spawn.y - height)).toBeLessThanOrEqual(1e-6);
    expect(spawn.scale).toBeGreaterThanOrEqual(0.7);
    expect(spawn.scale).toBeLessThanOrEqual(1.3);
    expect(spawn.rotY).toBeGreaterThanOrEqual(0);
    expect(spawn.rotY).toBeLessThan(2 * Math.PI);
  }
}

const seeds = Array.from({ length: 32 }, (_, seed) => seed);
function aggregate(slope: number): ScenerySpawn[] {
  return seeds.flatMap((seed) => placeScenery(inputFor(makeTile(slope), seed)));
}

describe('placeScenery acceptance', () => {
  it('repeats identical arrays for the same input and changes them for another seed', () => {
    const input = inputFor();
    const first = placeScenery(input);
    expect(first.length).toBeGreaterThan(0);
    expect(placeScenery(inputFor())).toEqual(first);
    expect(placeScenery({ ...input, seed: 2 })).not.toEqual(first);
    expect(SCENERY_CELL_M).toBe(16);
    expect(ROAD_CLEAR_M).toBe(14);
    expect(MAX_SPAWNS_PER_TILE).toBe(640);
    expect(FOREST_PATCH_M).toBe(128);
  });

  it('gives each tile the same result in A/B and B/A load order', () => {
    const a = inputFor(makeTile(0, { ix: -2, iy: 3 }));
    const b = inputFor(makeTile(0.4, { ix: -1, iy: 3 }));
    const firstA = placeScenery(a);
    const firstB = placeScenery(b);
    const secondB = placeScenery(b);
    const secondA = placeScenery(a);
    expect(secondA).toEqual(firstA);
    expect(secondB).toEqual(firstB);
    expect(firstA.length).toBeGreaterThan(0);
    expect(firstB.length).toBeGreaterThan(0);
  });

  it.each([0, 0.4, 1.2])(
    'obeys road, 100 m exclusion, bounds, height and transform limits at slope %s',
    (slope) => {
      for (const seed of seeds) {
        const input = inputFor(makeTile(slope), seed);
        const spawns = placeScenery(input);
        expectInvariants(spawns, input);
        expect(spawns.length).toBeLessThanOrEqual(MAX_SPAWNS_PER_TILE);
      }
    },
    // Several seeds per slope take ~5–6 s on CI with coverage; same budget style as the property test below.
    30_000,
  );

  it('produces houses and corn on flat terrain; every house is 15–70 m from the road on slope <0.3', () => {
    const flat = aggregate(0);
    expect(flat.some((spawn) => spawn.kind === 'house')).toBe(true);
    expect(flat.some((spawn) => spawn.kind === 'corn')).toBe(true);
    for (const slope of [0, 0.15, 0.3, 0.4, 0.7, 1.2]) {
      const input = inputFor(makeTile(slope));
      for (const spawn of aggregate(slope)) {
        if (spawn.kind !== 'house') continue;
        expect(slope).toBeLessThan(0.3);
        expect(roadDistance(spawn, input.road)).toBeGreaterThanOrEqual(15);
        expect(roadDistance(spawn, input.road)).toBeLessThanOrEqual(70);
      }
    }
  });

  it('never places terraces on flat terrain', () => {
    const spawns = aggregate(0);
    expect(spawns.length).toBeGreaterThan(0);
    expect(spawns.filter((spawn) => spawn.kind === 'terrace')).toEqual([]);
  });

  it('places only karst on slope 1.2 and produces some karst', () => {
    const spawns = aggregate(1.2);
    expect(spawns.length).toBeGreaterThan(0);
    expect([...new Set(spawns.map((spawn) => spawn.kind))]).toEqual(['karst']);
  });

  it('produces terraces at slope 0.4 and restricts all terraces to slopes [0.15,0.7]', () => {
    expect(aggregate(0.4).some((spawn) => spawn.kind === 'terrace')).toBe(true);
    for (const slope of [0, 0.1, 0.15, 0.4, 0.7, 0.8, 1.2]) {
      for (const spawn of aggregate(slope)) {
        if (spawn.kind !== 'terrace') continue;
        expect(slope).toBeGreaterThanOrEqual(0.15);
        expect(slope).toBeLessThanOrEqual(0.7);
      }
    }
  });

  it('faces houses toward the nearest road point within 0.2 rad, with front (sin rotY, cos rotY)', () => {
    const input = inputFor();
    const houses = aggregate(0).filter((spawn) => spawn.kind === 'house');
    expect(houses.length).toBeGreaterThan(0);
    for (const house of houses) {
      const nearest = nearestRoad(house, input.road);
      const dx = nearest.x - house.x;
      const dz = nearest.y - house.z;
      const dot = (Math.sin(house.rotY) * dx + Math.cos(house.rotY) * dz) / Math.hypot(dx, dz);
      expect(Math.acos(Math.max(-1, Math.min(1, dot)))).toBeLessThanOrEqual(0.2 + 1e-9);
    }
  });

  it('preserves invariants 3–4 for arbitrary uint32 seeds, tile coordinates and representative slopes', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.record({ ix: fc.integer({ min: -10, max: 10 }), iy: fc.integer({ min: -10, max: 10 }) }),
        fc.constantFrom(0, 0.15, 0.4, 0.7, 1.2),
        (seed, coord, slope) => {
          const input = inputFor(makeTile(slope, coord), seed);
          const spawns = placeScenery(input);
          expectInvariants(spawns, input);
          expect(spawns.length).toBeLessThanOrEqual(MAX_SPAWNS_PER_TILE);
        },
      ),
      { numRuns: 100 },
    );
    // 16 m cells give four times the spawns to check per run; under coverage this needs
    // more than Vitest's default 5 s.
  }, 60_000);
});

describe('scenery density and forest patches', () => {
  it('fills a gentle slope densely: at least 250 spawns per tile on average, never over the cap', () => {
    for (const slope of [0, 0.4]) {
      const counts = seeds.map((seed) => placeScenery(inputFor(makeTile(slope), seed)).length);
      expect(counts.reduce((a, b) => a + b, 0) / counts.length).toBeGreaterThanOrEqual(250);
      expect(Math.max(...counts)).toBeLessThanOrEqual(MAX_SPAWNS_PER_TILE);
    }
  });

  it('keeps forestDensity in [0,1], deterministic, seed-dependent and smooth over one metre', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.double({ min: -60_000, max: 60_000, noNaN: true }),
        fc.double({ min: -60_000, max: 60_000, noNaN: true }),
        (seed, x, z) => {
          const value = forestDensity(seed, x, z);
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(1);
          expect(forestDensity(seed, x, z)).toBe(value);
          expect(Math.abs(forestDensity(seed, x + 1, z) - value)).toBeLessThan(0.03);
          expect(Math.abs(forestDensity(seed, x, z + 1) - value)).toBeLessThan(0.03);
        },
      ),
      { numRuns: 300 },
    );
    const a = Array.from({ length: 50 }, (_, i) => forestDensity(1, i * 211, i * 97));
    const b = Array.from({ length: 50 }, (_, i) => forestDensity(2, i * 211, i * 97));
    expect(a).not.toEqual(b);
    expect(Math.min(...a)).toBeLessThan(0.3);
    expect(Math.max(...a)).toBeGreaterThan(0.7);
  });

  it('is continuous across a tile border: both tiles see the same mask at the shared edge', () => {
    const edge = tileOrigin({ ix: 3, iy: 0 }).x;
    for (let z = 0; z < TERRAIN_TILE_SIZE_M; z += 40) {
      expect(
        Math.abs(forestDensity(7, edge - 0.01, z) - forestDensity(7, edge + 0.01, z)),
      ).toBeLessThan(0.001);
    }
  });

  it('crowds trees into forest patches: far more per area where the mask is high than low', () => {
    let dense = 0;
    let open = 0;
    for (const seed of seeds) {
      for (const spawn of placeScenery(inputFor(makeTile(0), seed))) {
        if (spawn.kind !== 'tree') continue;
        const forest = forestDensity(seed, spawn.x, spawn.z);
        if (forest > 0.6) dense += 1;
        if (forest < 0.4) open += 1;
      }
    }
    expect(open).toBeGreaterThan(0);
    expect(dense).toBeGreaterThan(4 * open);
  });
});
