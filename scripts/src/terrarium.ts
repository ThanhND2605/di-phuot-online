import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LatLon } from '@phuot/shared';
import { PNG } from 'pngjs';

export const TERRARIUM_URL_TEMPLATE =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const TILE_SIZE = 256;
const MAX_MERCATOR_LAT = 85.0511;

export interface TerrariumTile {
  width: number;
  height: number;
  elevations: Float32Array;
}

export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

export function lonLatToTilePixel(
  p: LatLon,
  zoom: number,
): { tileX: number; tileY: number; px: number; py: number } {
  if (!Number.isInteger(zoom) || zoom < 0 || zoom > 15) {
    throw new RangeError('Terrarium zoom must be an integer from 0 to 15');
  }
  if (!Number.isFinite(p.lat) || Math.abs(p.lat) > MAX_MERCATOR_LAT) {
    throw new RangeError('Latitude is outside the supported Web Mercator range');
  }
  if (!Number.isFinite(p.lon)) throw new RangeError('Longitude must be finite');

  const tilesPerAxis = 2 ** zoom;
  // Wrap longitude so +180 and -180 refer to the same tile, including at zoom zero.
  const wrappedLon = ((((p.lon + 180) % 360) + 360) % 360) - 180;
  const worldX = ((wrappedLon + 180) / 360) * tilesPerAxis * TILE_SIZE;
  const latRadians = (p.lat * Math.PI) / 180;
  const worldY = ((1 - Math.asinh(Math.tan(latRadians)) / Math.PI) / 2) * tilesPerAxis * TILE_SIZE;
  const tileX = Math.floor(worldX / TILE_SIZE);
  const tileY = Math.floor(worldY / TILE_SIZE);
  return {
    tileX,
    tileY,
    px: worldX - tileX * TILE_SIZE,
    py: worldY - tileY * TILE_SIZE,
  };
}

export function decodeTerrariumPng(buffer: Buffer): TerrariumTile {
  const png = PNG.sync.read(buffer);
  const elevations = new Float32Array(png.width * png.height);
  for (let i = 0; i < elevations.length; i++) {
    const offset = i * 4;
    elevations[i] = decodeTerrarium(
      png.data[offset]!,
      png.data[offset + 1]!,
      png.data[offset + 2]!,
    );
  }
  return { width: png.width, height: png.height, elevations };
}

export interface FetchTerrariumTileOptions {
  cacheDir: string;
  fetchImpl?: typeof fetch;
  maxAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  log?: (msg: string) => void;
}

function validateTile(buffer: Buffer): void {
  const tile = decodeTerrariumPng(buffer);
  if (tile.width !== TILE_SIZE || tile.height !== TILE_SIZE) {
    throw new Error(`Terrarium tile must be ${TILE_SIZE}x${TILE_SIZE}`);
  }
}

class NonRetryableTileError extends Error {}

export async function fetchTerrariumTile(
  z: number,
  x: number,
  y: number,
  options: FetchTerrariumTileOptions,
): Promise<Buffer> {
  const maxAttempts = options.maxAttempts ?? 3;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new RangeError('maxAttempts must be a positive integer');
  }
  const timeoutMs = options.timeoutMs ?? 30_000;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new RangeError('timeoutMs must be positive');
  }
  const tilePath = join(options.cacheDir, String(z), String(x), `${y}.png`);
  try {
    const cached = await readFile(tilePath);
    try {
      validateTile(cached);
      return cached;
    } catch (error) {
      // A bad cached tile would otherwise fail on every subsequent route run.
      await unlink(tilePath).catch((unlinkError: unknown) => {
        if ((unlinkError as NodeJS.ErrnoException).code !== 'ENOENT') throw unlinkError;
      });
      options.log?.(`Discarded invalid Terrarium cache ${tilePath}: ${String(error)}`);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const url = TERRARIUM_URL_TEMPLATE.replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
  let buffer: Buffer | undefined;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    // The same signal bounds the fetch and body read for each attempt.
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const response = await fetchImpl(url, {
        headers: { 'User-Agent': 'phuot-chibi-route-script/0.1' },
        signal,
      });
      if (!response.ok) {
        const error = new Error(`Terrarium tile request failed: HTTP ${response.status}`);
        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
          throw new NonRetryableTileError(error.message);
        }
        throw error;
      }
      buffer = Buffer.from(await response.arrayBuffer());
      // Only complete 256x256 PNGs may enter the reusable cache.
      validateTile(buffer);
      break;
    } catch (error) {
      if (error instanceof NonRetryableTileError) throw error;
      const reason = signal.aborted ? `timeout after ${timeoutMs}ms` : String(error);
      options.log?.(`Terrarium attempt ${attempt + 1}: ${reason}`);
      if (attempt === maxAttempts - 1) throw new Error(`Terrarium tile request failed: ${reason}`);
      await sleep(1000 * 2 ** attempt);
    }
  }
  if (buffer === undefined) throw new Error('Terrarium tile request exhausted retries');

  await mkdir(join(options.cacheDir, String(z), String(x)), { recursive: true });
  // A unique temporary file keeps partial downloads out of the reusable cache.
  const temporaryPath = `${tilePath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, buffer, { flag: 'wx' });
    await rename(temporaryPath, tilePath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => {});
    throw error;
  }
  return buffer;
}

export function createElevationSampler(options: {
  zoom: number;
  loadTile: (z: number, x: number, y: number) => Promise<TerrariumTile>;
}): { sample(points: readonly LatLon[]): Promise<number[]> } {
  const zoom = options.zoom;
  if (!Number.isInteger(zoom) || zoom < 0 || zoom > 15) {
    throw new RangeError('Terrarium zoom must be an integer from 0 to 15');
  }
  const tilesPerAxis = 2 ** zoom;
  const tilePromises = new Map<string, Promise<TerrariumTile>>();

  function getTile(x: number, y: number): Promise<TerrariumTile> {
    const key = `${zoom}/${x}/${y}`;
    let promise = tilePromises.get(key);
    if (!promise) {
      promise = Promise.resolve().then(() => options.loadTile(zoom, x, y));
      tilePromises.set(key, promise);
      void promise.catch(() => tilePromises.delete(key));
    }
    return promise;
  }

  async function getPixel(globalX: number, globalY: number): Promise<number> {
    const worldPixels = tilesPerAxis * TILE_SIZE;
    const wrappedX = ((globalX % worldPixels) + worldPixels) % worldPixels;
    const clampedY = Math.max(0, Math.min(worldPixels - 1, globalY));
    const x = Math.floor(wrappedX / TILE_SIZE);
    const y = Math.floor(clampedY / TILE_SIZE);
    const tile = await getTile(x, y);
    if (tile.width !== TILE_SIZE || tile.height !== TILE_SIZE) {
      throw new Error(`Terrarium tile ${zoom}/${x}/${y} must be ${TILE_SIZE}x${TILE_SIZE}`);
    }
    const index = (clampedY % TILE_SIZE) * TILE_SIZE + (wrappedX % TILE_SIZE);
    const elevation = tile.elevations[index];
    if (elevation === undefined) throw new Error(`Missing elevation in tile ${zoom}/${x}/${y}`);
    return elevation;
  }

  return {
    async sample(points: readonly LatLon[]): Promise<number[]> {
      return Promise.all(
        points.map(async (point) => {
          const { tileX, tileY, px, py } = lonLatToTilePixel(point, zoom);
          // Pixel values live at their centers. Read neighboring tiles when the four
          // centers straddle an edge to avoid elevation steps at tile boundaries.
          const x = tileX * TILE_SIZE + px - 0.5;
          const y = tileY * TILE_SIZE + py - 0.5;
          const left = Math.floor(x);
          const top = Math.floor(y);
          const dx = x - left;
          const dy = y - top;
          const [v00, v10, v01, v11] = await Promise.all([
            getPixel(left, top),
            getPixel(left + 1, top),
            getPixel(left, top + 1),
            getPixel(left + 1, top + 1),
          ]);
          return (v00 * (1 - dx) + v10 * dx) * (1 - dy) + (v01 * (1 - dx) + v11 * dx) * dy;
        }),
      );
    },
  };
}
