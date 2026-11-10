import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LatLon } from '@phuot/shared';
import { PNG } from 'pngjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createElevationSampler,
  decodeTerrarium,
  decodeTerrariumPng,
  fetchTerrariumTile,
  lonLatToTilePixel,
  TILE_SIZE,
} from './terrarium.ts';

function pointAtPixel(worldX: number, worldY: number, zoom: number): LatLon {
  const worldSize = 2 ** zoom * TILE_SIZE;
  return {
    lon: (worldX / worldSize) * 360 - 180,
    lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * worldY) / worldSize))) * 180) / Math.PI,
  };
}

function tileWithElevation(value: (x: number, y: number) => number) {
  const elevations = new Float32Array(TILE_SIZE * TILE_SIZE);
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      elevations[y * TILE_SIZE + x] = value(x, y);
    }
  }
  return { width: TILE_SIZE, height: TILE_SIZE, elevations };
}

describe('Terrarium decoding and coordinates', () => {
  it('decodes zero, the minimum, and a positive elevation', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    expect(decodeTerrarium(0, 0, 0)).toBe(-32768);
    expect(decodeTerrarium(133, 220, 128)).toBe(1500.5);
  });

  it('converts known coordinates to Web Mercator tile pixels', () => {
    expect(lonLatToTilePixel({ lat: 23.278, lon: 105.362 }, 12)).toMatchObject({
      tileX: 3246,
      tileY: 1775,
    });
    expect(lonLatToTilePixel({ lat: 0, lon: 0 }, 0)).toEqual({
      tileX: 0,
      tileY: 0,
      px: 128,
      py: 128,
    });
    expect(() => lonLatToTilePixel({ lat: 0, lon: 0 }, 16)).toThrow(RangeError);
    expect(() => lonLatToTilePixel({ lat: 0, lon: 0 }, 1.5)).toThrow(RangeError);
    expect(() => lonLatToTilePixel({ lat: 89, lon: 0 }, 12)).toThrow(RangeError);
  });

  it('decodes RGBA PNG pixels into row-major elevations', () => {
    const png = new PNG({ width: 2, height: 2 });
    const colors = [
      [128, 0, 0],
      [0, 0, 0],
      [133, 220, 128],
      [128, 1, 0],
    ];
    colors.forEach(([r = 0, g = 0, b = 0], i) => {
      png.data.set([r, g, b, 255], i * 4);
    });
    const tile = decodeTerrariumPng(PNG.sync.write(png));
    expect(tile.width).toBe(2);
    expect(tile.height).toBe(2);
    expect(Array.from(tile.elevations)).toEqual([0, -32768, 1500.5, 1]);
  });
});

describe('elevation sampler', () => {
  it('returns a constant for a flat tile', async () => {
    const loadTile = vi.fn(async () => tileWithElevation(() => 1234));
    const sampler = createElevationSampler({ zoom: 2, loadTile });
    expect(await sampler.sample([pointAtPixel(350.3, 350.7, 2)])).toEqual([1234]);
  });

  it('interpolates a linear slope between pixel centers', async () => {
    const loadTile = vi.fn(async () => tileWithElevation((x) => x * 10));
    const sampler = createElevationSampler({ zoom: 2, loadTile });
    const [elevation] = await sampler.sample([pointAtPixel(300.75, 300.5, 2)]);
    expect(elevation).toBeCloseTo(442.5, 8);
  });

  it('reads the tile on the right when interpolation crosses the boundary', async () => {
    const loadTile = vi.fn(async (_z: number, x: number) => tileWithElevation(() => x * 100));
    const sampler = createElevationSampler({ zoom: 2, loadTile });
    const [elevation] = await sampler.sample([pointAtPixel(511.75, 300.5, 2)]);
    expect(elevation).toBeCloseTo(125, 8);
    expect(loadTile.mock.calls.map(([, x]) => x).sort()).toEqual([1, 2]);
  });

  it('reads neighboring tiles across left and upper/lower boundaries', async () => {
    const loadTile = vi.fn(async (_z: number, x: number, y: number) =>
      tileWithElevation(() => x * 1000 + y * 100),
    );
    const sampler = createElevationSampler({ zoom: 2, loadTile });
    const [upperLeft, lowerLeft] = await sampler.sample([
      pointAtPixel(256.25, 256.25, 2),
      pointAtPixel(256.25, 511.75, 2),
    ]);
    expect(upperLeft).toBeCloseTo(825, 8);
    expect(lowerLeft).toBeCloseTo(875, 8);
    expect(loadTile.mock.calls.map(([, x, y]) => `${x}/${y}`).sort()).toEqual([
      '0/0',
      '0/1',
      '0/2',
      '1/0',
      '1/1',
      '1/2',
    ]);
  });

  it('shares each tile load across points and concurrent sample calls', async () => {
    const loadTile = vi.fn(async () => tileWithElevation(() => 10));
    const sampler = createElevationSampler({ zoom: 2, loadTile });
    const p = pointAtPixel(350.5, 350.5, 2);
    const results = await Promise.all([sampler.sample([p, p]), sampler.sample([p])]);
    expect(results).toEqual([[10, 10], [10]]);
    expect(loadTile).toHaveBeenCalledTimes(1);
  });
});

describe('Terrarium tile download cache', () => {
  const validPng = PNG.sync.write(new PNG({ width: TILE_SIZE, height: TILE_SIZE }));
  const smallPng = PNG.sync.write(new PNG({ width: 2, height: 2 }));
  const tempDirs: string[] = [];
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function cacheDir(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'terrarium-test-'));
    tempDirs.push(dir);
    return dir;
  }

  it('downloads once, stores the bytes, then reads the cache', async () => {
    const dir = await cacheDir();
    const bytes = validPng;
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(bytes));
    expect(await fetchTerrariumTile(12, 3246, 1775, { cacheDir: dir, fetchImpl })).toEqual(bytes);
    expect(await readFile(join(dir, '12', '3246', '1775.png'))).toEqual(bytes);
    expect(await fetchTerrariumTile(12, 3246, 1775, { cacheDir: dir, fetchImpl })).toEqual(bytes);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[1]?.headers).toMatchObject({
      'User-Agent': 'phuot-chibi-route-script/0.1',
    });
  });

  it('retries 503 with exponential delay', async () => {
    const dir = await cacheDir();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(validPng));
    const sleep = vi.fn(async (ms: number) => {
      void ms;
    });
    expect(await fetchTerrariumTile(1, 1, 0, { cacheDir: dir, fetchImpl, sleep })).toEqual(
      validPng,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls).toEqual([[1000]]);
  });

  it('retries a network failure', async () => {
    const dir = await cacheDir();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response(validPng));
    const sleep = vi.fn(async (ms: number) => {
      void ms;
    });
    expect(await fetchTerrariumTile(1, 1, 0, { cacheDir: dir, fetchImpl, sleep })).toEqual(
      validPng,
    );
    expect(sleep.mock.calls).toEqual([[1000]]);
  });

  it('throws immediately on 404', async () => {
    const dir = await cacheDir();
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 404 }));
    const sleep = vi.fn(async (ms: number) => {
      void ms;
    });
    await expect(fetchTerrariumTile(1, 1, 0, { cacheDir: dir, fetchImpl, sleep })).rejects.toThrow(
      'HTTP 404',
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('retries invalid PNG bytes without caching them', async () => {
    const dir = await cacheDir();
    const path = join(dir, '1', '1', '0.png');
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(Buffer.from('not a PNG')))
      .mockResolvedValueOnce(new Response(validPng));
    const sleep = vi.fn(async () => {
      await expect(readFile(path)).rejects.toMatchObject({ code: 'ENOENT' });
    });
    expect(await fetchTerrariumTile(1, 1, 0, { cacheDir: dir, fetchImpl, sleep })).toEqual(
      validPng,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(await readFile(path)).toEqual(validPng);
  });

  it('rejects wrong-size PNGs without caching them', async () => {
    const dir = await cacheDir();
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => new Response(smallPng));
    await expect(
      fetchTerrariumTile(1, 1, 0, { cacheDir: dir, fetchImpl, sleep: async () => {} }),
    ).rejects.toThrow('256x256');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    await expect(readFile(join(dir, '1', '1', '0.png'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('removes a corrupt cached tile and downloads a valid replacement', async () => {
    const dir = await cacheDir();
    const path = join(dir, '1', '1', '0.png');
    await mkdir(join(dir, '1', '1'), { recursive: true });
    await writeFile(path, Buffer.from('broken'));
    const log = vi.fn();
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(validPng));
    expect(await fetchTerrariumTile(1, 1, 0, { cacheDir: dir, fetchImpl, log })).toEqual(validPng);
    expect(await readFile(path)).toEqual(validPng);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Discarded invalid'));
  });

  it('retries a stalled fetch after its deadline', async () => {
    const dir = await cacheDir();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(
        (_url, init) =>
          new Promise<Response>((_, reject) => {
            init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), {
              once: true,
            });
          }),
      )
      .mockResolvedValueOnce(new Response(validPng));
    const log = vi.fn();
    expect(
      await fetchTerrariumTile(1, 1, 0, {
        cacheDir: dir,
        fetchImpl,
        timeoutMs: 20,
        sleep: async () => {},
        log,
      }),
    ).toEqual(validPng);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('timeout after 20ms'));
  });
});
