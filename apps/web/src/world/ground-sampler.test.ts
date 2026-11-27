import { afterEach, describe, expect, it, vi } from 'vitest';
import * as shared from '@phuot/shared';
import type { NetworkRoadCarveOptions, TerrainTile } from '@phuot/shared';
import { createGroundSampler } from './ground-sampler';
import { TERRAIN_CARVE } from './terrain-config';

function tile(ix = 0, iy = 0): TerrainTile {
  return {
    coord: { ix, iy },
    heightsDm: Int16Array.from(
      { length: 33 * 33 },
      (_, i) => 1000 + (ix * 32 + (i % 33)) * 2 + (iy * 32 + Math.floor(i / 33)) * 3,
    ),
  };
}
const carve = (): NetworkRoadCarveOptions => ({
  ...TERRAIN_CARVE,
  polylines: [
    [
      { x: -100, y: 200, elevM: 105, distM: 0 },
      { x: 1200, y: 200, elevM: 110, distM: 1300 },
    ],
  ],
});

afterEach(() => vi.restoreAllMocks());

describe('ground sampler', () => {
  it('preserves the raw bilinear terrain beyond the carve corridor', () => {
    const source = tile();
    const sampler = createGroundSampler(() => source, carve());
    expect(sampler.groundElevM(140.3, 280.7, 0)).toBeCloseTo(
      shared.sampleTileHeightM(source, { x: 140.3, y: 280.7 }),
      6,
    );
  });

  it('uses the same carved height as the mesh worker, on and beside the road', () => {
    const source = tile();
    const options = carve();
    const carver = shared.createTerrainCarver(shared.tileOrigin(source.coord), options);
    const sampler = createGroundSampler(() => source, options);
    for (const y of [200, 204.4, 206.4, 214, 230]) {
      const raw = shared.sampleTileHeightM(source, { x: 145.5, y });
      expect(sampler.groundElevM(145.5, y, 0)).toBeCloseTo(carver.height(145.5, y, raw), 6);
    }
  });

  it('returns a finite fallback while a tile is missing', () => {
    const sampler = createGroundSampler(() => undefined, carve());
    expect(sampler.groundElevM(2, 3, 123.45)).toBe(123.45);
    for (const fallback of [NaN, Infinity, -Infinity]) {
      expect(Number.isFinite(sampler.groundElevM(2, 3, fallback))).toBe(true);
    }
  });

  it('agrees on shared boundaries regardless of which mesh is loaded', () => {
    for (const y of [200, 213.5, 280.7]) {
      const west = tile();
      const east = tile(1);
      const a = createGroundSampler((key) => (key === '0:0' ? west : undefined), carve());
      const b = createGroundSampler((key) => (key === '1:0' ? east : undefined), carve());
      expect(Math.abs(a.groundElevM(512, y, 0) - b.groundElevM(512, y, 0))).toBeLessThanOrEqual(
        0.05,
      );
    }
  });

  it('reuses real carvers, evicts missing tiles, and rebuilds replacements', () => {
    const spy = vi.spyOn(shared, 'createTerrainCarver');
    const tiles = new Map([
      ['0:0', tile()],
      ['1:0', tile(1)],
    ]);
    const sampler = createGroundSampler((key) => tiles.get(key), carve());
    for (let i = 0; i < 20; i++) sampler.groundElevM(100 + i, 200, 0);
    expect(spy).toHaveBeenCalledTimes(1);
    sampler.groundElevM(600, 200, 0);
    expect(spy).toHaveBeenCalledTimes(2);
    const original = tiles.get('0:0')!;
    tiles.delete('0:0');
    expect(sampler.groundElevM(100, 200, 999)).toBe(999);
    tiles.set('0:0', original);
    sampler.groundElevM(100, 200, 0);
    expect(spy).toHaveBeenCalledTimes(3);
    tiles.set('0:0', tile());
    sampler.groundElevM(100, 200, 0);
    expect(spy).toHaveBeenCalledTimes(4);
  });
});
