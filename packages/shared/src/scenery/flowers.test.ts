import { describe, expect, it } from 'vitest';
import { placeFlowers, placeScenery, ROAD_CLEAR_M, TERRAIN_GRID_SIZE } from '@phuot/shared';
import type { PlacementInput } from '@phuot/shared';

const input = (seed = 1): PlacementInput => ({
  seed,
  tile: { coord: { ix: 2, iy: -3 }, heightsDm: new Int16Array(TERRAIN_GRID_SIZE ** 2).fill(1000) },
  road: [
    { x: 1024, y: -1280 },
    { x: 1536, y: -1280 },
  ],
});
const field = { colors: ['#ff99cc', '#ffee44'], coverage: 1 };
describe('seasonal flower placement', () => {
  it('is deterministic, uses an independent seed and grows monotonically with coverage', () => {
    const full = placeFlowers(input(), field);
    expect(full.length).toBeGreaterThan(0);
    expect(placeFlowers(input(), field)).toEqual(full);
    expect(placeFlowers(input(19), field)).not.toEqual(full);
    const sparse = placeFlowers(input(), { ...field, coverage: 0.2 });
    expect(sparse.length).toBeLessThan(full.length);
    for (const patch of sparse) expect(full).toContainEqual(patch);
  });
  it('has no patches without a field or at zero coverage', () => {
    expect(placeFlowers(input())).toEqual([]);
    expect(placeFlowers(input(), { ...field, coverage: 0 })).toEqual([]);
  });
  it('clears roads, branches, exclusions and existing scenery footprints', () => {
    const fixture = input();
    fixture.roads = [
      [
        { x: 1280, y: -1536 },
        { x: 1280, y: -1024 },
      ],
    ];
    fixture.exclusions = [{ x: 1100, z: -1100, radiusM: 30 }];
    for (const patch of placeFlowers(fixture, field)) {
      expect(Math.abs(patch.z + 1280)).toBeGreaterThanOrEqual(ROAD_CLEAR_M + patch.radius);
      expect(Math.abs(patch.x - 1280)).toBeGreaterThanOrEqual(ROAD_CLEAR_M + patch.radius);
      expect(Math.hypot(patch.x - 1100, patch.z + 1100)).toBeGreaterThanOrEqual(34);
      for (const spawn of placeScenery(fixture))
        expect(Math.hypot(patch.x - spawn.x, patch.z - spawn.z)).toBeGreaterThanOrEqual(16);
    }
  });
  it('preserves complete original placement including order and floating point values', () => {
    // Baseline của placement nguyên bản: hash toàn bộ JSON, giữ cả thứ tự và số thực.
    for (const [seed, ix, iy, expected] of [
      [1, 2, -3, 4037996760],
      [19, 0, 0, 4240633898],
      [42, -2, 3, 2460307647],
    ] as const) {
      const fixture = input(seed);
      fixture.tile.coord = { ix, iy };
      fixture.road = [
        { x: ix * 512, y: iy * 512 + 256 },
        { x: ix * 512 + 512, y: iy * 512 + 256 },
      ];
      let hash = 2166136261;
      for (const char of JSON.stringify(placeScenery(fixture)))
        hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
      expect(hash >>> 0).toBe(expected);
    }
  });
});
