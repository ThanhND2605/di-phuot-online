import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import {
  decodeTerrainPack,
  parseRoute,
  parseRoadNetwork,
  parseTerrainIndex,
  parseWaterFile,
  polylineLength,
  sampleTileHeightM,
  smoothRoutePoints,
  tileCoordAt,
  tileKey,
  tileOrigin,
  type HeightAt,
  type TerrainTile,
} from '@phuot/shared';
import { buildWater } from './build-water.ts';
import { fetchOverpass, parseOverpassWays, type OsmWay } from './overpass.ts';
import { HA_GIANG_WATER_CONFIG } from './water-config.ts';

const scriptsDir = resolve(import.meta.dirname, '..');
const cacheDir = join(scriptsDir, '.cache');
const log = (message: string): void => console.log(`[data:water] ${message}`);

async function writeCompleteFile(path: string, contents: string, format = false): Promise<void> {
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, contents, { flag: 'wx' });
    // Water JSON is checked by the repository formatter; format before publishing it.
    if (format)
      await promisify(execFile)(
        'pnpm',
        ['exec', 'prettier', '--write', '--parser', 'json', temporaryPath],
        { cwd: resolve(scriptsDir, '..') },
      );
    await rename(temporaryPath, path);
  } catch (error) {
    await unlink(temporaryPath).catch(() => {});
    throw error;
  }
}

function parseResponse(body: unknown): OsmWay[] {
  if (typeof body === 'object' && body !== null && 'remark' in body)
    throw new Error(`Overpass incomplete response: ${String(body.remark)}`);
  return parseOverpassWays(body, log);
}

async function loadWays(query: string, refresh: boolean): Promise<OsmWay[]> {
  const key = createHash('sha1').update(query).digest('hex').slice(0, 12);
  const cachePath = join(cacheDir, `overpass-water-${key}.json`);
  if (!refresh) {
    try {
      const body: unknown = JSON.parse(await readFile(cachePath, 'utf8'));
      const ways = parseResponse(body);
      log(`Using cached Overpass rivers: ${cachePath}`);
      return ways;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
        log(`Discarding invalid cache: ${String(error)}`);
    }
  }
  const ways = await fetchOverpass(query, parseResponse, { log });
  await mkdir(cacheDir, { recursive: true });
  await writeCompleteFile(
    cachePath,
    JSON.stringify({ elements: ways.map((way) => ({ type: 'way', ...way })) }),
  );
  return ways;
}

async function main(): Promise<void> {
  const unknownArgs = process.argv.slice(2).filter((argument) => argument !== '--refresh');
  if (unknownArgs.length) throw new Error(`Unknown argument: ${unknownArgs.join(', ')}`);
  const route = parseRoute(
    JSON.parse(
      await readFile(resolve(scriptsDir, '../packages/content/routes/ha-giang.json'), 'utf8'),
    ),
  );
  const network = parseRoadNetwork(
    JSON.parse(
      await readFile(resolve(scriptsDir, '../packages/content/networks/ha-giang.json'), 'utf8'),
    ),
  );
  const terrainDir = resolve(scriptsDir, '../packages/content/terrain/ha-giang');
  const index = parseTerrainIndex(
    JSON.parse(await readFile(join(terrainDir, 'index.json'), 'utf8')),
  );
  if (index.routeId !== route.id) throw new Error('Terrain routeId does not match route');
  const tiles = new Map<string, TerrainTile>();
  for (const block of index.blocks)
    for (const tile of decodeTerrainPack(await readFile(join(terrainDir, `${block}.bin`))))
      tiles.set(tileKey(tile.coord), tile);
  const heightAt: HeightAt = (point) => {
    const coord = tileCoordAt(point);
    const tile = tiles.get(tileKey(coord));
    if (tile === undefined) return undefined;
    const origin = tileOrigin(coord);
    return sampleTileHeightM(tile, { x: point.x - origin.x, y: point.y - origin.y });
  };
  const latitudes = route.points.map((point) => point.lat);
  const longitudes = route.points.map((point) => point.lon);
  const bbox = [
    Math.min(...latitudes) - 0.02,
    Math.min(...longitudes) - 0.02,
    Math.max(...latitudes) + 0.02,
    Math.max(...longitudes) + 0.02,
  ].join(',');
  const query = `[out:json][timeout:180];\nway["waterway"="river"](${bbox});\nout body geom;`;
  const ways = await loadWays(query, process.argv.includes('--refresh'));
  log(`${ways.length} OSM river ways; ${tiles.size} terrain tiles`);
  // Water ceilings must follow the smoothed road geometry rendered by the game.
  route.points = smoothRoutePoints(route.points);
  const extraRoads = network.segments
    .filter((segment) => segment.id !== route.id)
    .map((segment) => smoothRoutePoints(segment.points));
  const rivers = buildWater(ways, { ...route, extraRoads }, heightAt, HA_GIANG_WATER_CONFIG);
  const file = parseWaterFile({
    schemaVersion: 1,
    routeId: route.id,
    generatedAt: new Date().toISOString(),
    attribution: ['© OpenStreetMap contributors'],
    rivers,
  });
  log('OSM name | runs | km | level min/max m');
  for (const name of [...new Set(rivers.map((river) => river.name))].sort()) {
    const named = rivers.filter((river) => river.name === name);
    const levels = named.flatMap((river) => river.points.map((p) => p.levelM));
    log(
      `${name || '(unnamed)'} | ${named.length} | ${(named.reduce((sum, river) => sum + polylineLength(river.points), 0) / 1000).toFixed(3)} | ${Math.min(...levels).toFixed(1)}/${Math.max(...levels).toFixed(1)}`,
    );
  }
  const outputPath = resolve(scriptsDir, '../packages/content/water/ha-giang.json');
  await mkdir(resolve(outputPath, '..'), { recursive: true });
  await writeCompleteFile(outputPath, `${JSON.stringify(file, null, 2)}\n`, true);
  log(`Validated with parseWaterFile; wrote ${outputPath}`);
}

try {
  await main();
} catch (error) {
  console.error(`[data:water] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
