import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  decodeTerrainPack,
  encodeTerrainPack,
  parseRoadNetwork,
  parseTerrainIndex,
  sampleTileHeightM,
  TERRAIN_GRID_SIZE,
  TERRAIN_TILE_SIZE_M,
  tileCoordAt,
  tileKey,
  tileOrigin,
  type TerrainTile,
} from '@phuot/shared';
import { buildTerrainBlocks } from './build-terrain.ts';
import { createElevationSampler, decodeTerrariumPng, fetchTerrariumTile } from './terrarium.ts';

const scriptsDir = resolve(import.meta.dirname, '..');
const outputDir = resolve(scriptsDir, '../packages/content/terrain/ha-giang');
const log = (message: string): void => console.log(`[data:terrain] ${message}`);

async function writeCompleteFile(path: string, contents: string | Uint8Array): Promise<void> {
  // Rename complete files so an interrupted write cannot leave a truncated pack or index.
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, contents, { flag: 'wx' });
    await rename(temporaryPath, path);
  } catch (error) {
    await unlink(temporaryPath).catch(() => {});
    throw error;
  }
}

async function main(): Promise<void> {
  const started = performance.now();
  if (process.argv.length > 2)
    throw new Error(`Unknown arguments: ${process.argv.slice(2).join(', ')}`);
  const networkData: unknown = JSON.parse(
    await readFile(resolve(scriptsDir, '../packages/content/networks/ha-giang.json'), 'utf8'),
  );
  const network = parseRoadNetwork(networkData);
  const route = network.segments.find((segment) => segment.id === 'ha-giang');
  if (route === undefined) throw new Error('Missing main road ha-giang');
  const radiusM = 1000;
  const sampler = createElevationSampler({
    zoom: 13,
    loadTile: async (z, x, y) =>
      decodeTerrariumPng(
        await fetchTerrariumTile(z, x, y, {
          cacheDir: join(scriptsDir, '.cache/terrarium'),
          log,
        }),
      ),
  });
  log(`Building terrain for ${route.id}, radius ${radiusM} m`);
  const blocks = await buildTerrainBlocks({
    points: route.points,
    origin: network.origin,
    extraPolylines: network.segments
      .filter((segment) => segment.id !== route.id)
      .map((segment) => segment.points),
    radiusM,
    sampleElevations: sampler.sample,
  });
  const index = parseTerrainIndex({
    schemaVersion: 1,
    routeId: route.id,
    tileSizeM: TERRAIN_TILE_SIZE_M,
    gridSize: TERRAIN_GRID_SIZE,
    radiusM,
    attribution: ['Elevation: AWS Terrain Tiles (Mapzen Terrarium)'],
    blocks: blocks.map((block) => block.key),
  });
  await mkdir(outputDir, { recursive: true });
  let totalBytes = 0;
  const tiles = new Map<string, TerrainTile>();
  let minHeightM = Infinity;
  let maxHeightM = -Infinity;
  for (const block of blocks) {
    const path = join(outputDir, `${block.key}.bin`);
    const bytes = encodeTerrainPack(block.tiles);
    await writeCompleteFile(path, bytes);
    const written = await readFile(path);
    if (!written.equals(bytes)) throw new Error(`Terrain pack readback differs: ${block.key}`);
    // Use decoded disk data for statistics and cross-checks to exercise the consumer path.
    for (const tile of decodeTerrainPack(written)) {
      tiles.set(tileKey(tile.coord), tile);
      for (const heightDm of tile.heightsDm) {
        minHeightM = Math.min(minHeightM, heightDm / 10);
        maxHeightM = Math.max(maxHeightM, heightDm / 10);
      }
    }
    totalBytes += written.byteLength;
  }
  await writeCompleteFile(join(outputDir, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
  const expectedFiles = new Set(index.blocks.map((key) => `${key}.bin`));
  for (const entry of await readdir(outputDir, { withFileTypes: true })) {
    // Remove orphan blocks when the corridor radius changes, only inside this output directory.
    if (entry.isFile() && /^b_.*\.bin$/.test(entry.name) && !expectedFiles.has(entry.name)) {
      await unlink(join(outputDir, entry.name));
    }
  }

  let totalDeviationM = 0;
  let maxDeviationM = 0;
  for (const point of route.points) {
    const coord = tileCoordAt(point);
    const tile = tiles.get(tileKey(coord));
    if (tile === undefined) throw new Error(`Missing route terrain tile ${tileKey(coord)}`);
    const origin = tileOrigin(coord);
    const terrainM = sampleTileHeightM(tile, { x: point.x - origin.x, y: point.y - origin.y });
    // Absolute deviations keep opposite slopes from cancelling in the mean.
    const deviationM = Math.abs(terrainM - point.elevM);
    totalDeviationM += deviationM;
    maxDeviationM = Math.max(maxDeviationM, deviationM);
  }
  log(
    `Tiles: ${tiles.size} | Blocks: ${blocks.length} | Bytes: ${totalBytes} | Elevation: ${minHeightM.toFixed(1)}–${maxHeightM.toFixed(1)} m`,
  );
  log(
    `Route/terrain absolute deviation: mean ${(totalDeviationM / route.points.length).toFixed(3)} m | max ${maxDeviationM.toFixed(3)} m | Points: ${route.points.length}`,
  );
  log(`Elapsed: ${((performance.now() - started) / 1000).toFixed(2)} s | Wrote ${outputDir}`);
}

try {
  await main();
} catch (error) {
  console.error(`[data:terrain] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
