import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { promisify } from 'node:util';
import {
  buildGuardRailSegments,
  createGroundSampler,
  decodeTerrainPack,
  parseGuardRailFile,
  parseRoadNetwork,
  parseTerrainIndex,
  RIDE_ROAD_HALF_WIDTH_M,
  smoothRoutePoints,
  TERRAIN_CARVE,
  TERRAIN_TILE_SIZE_M,
  tileKey,
  type TerrainTile,
} from '@phuot/shared';

const scriptsDir = resolve(import.meta.dirname, '..');
const log = (message: string): void => console.log(`[data:guardrails] ${message}`);

async function writeCompleteFile(path: string, contents: string): Promise<void> {
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, contents, { flag: 'wx' });
    // Format before renaming so readers only ever see a complete, formatted file.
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

async function main(): Promise<void> {
  const startedAt = performance.now();
  const unknownArgs = process.argv.slice(2);
  if (unknownArgs.length) throw new Error(`Unknown argument: ${unknownArgs.join(', ')}`);
  const network = parseRoadNetwork(
    JSON.parse(
      await readFile(resolve(scriptsDir, '../packages/content/networks/ha-giang.json'), 'utf8'),
    ),
  );
  // Match runtime geometry in packages/content/src/network.ts for carving and guard sampling.
  network.segments = network.segments.map((segment) => ({
    ...segment,
    points: smoothRoutePoints(segment.points),
  }));
  const terrainDir = resolve(scriptsDir, '../packages/content/terrain/ha-giang');
  const index = parseTerrainIndex(
    JSON.parse(await readFile(join(terrainDir, 'index.json'), 'utf8')),
  );
  const tiles = new Map<string, TerrainTile>();
  for (const block of index.blocks)
    for (const tile of decodeTerrainPack(await readFile(join(terrainDir, `${block}.bin`))))
      tiles.set(tileKey(tile.coord), tile);
  const sampler = createGroundSampler((key) => tiles.get(key), {
    polylines: network.segments.map((segment) => segment.points),
    ...TERRAIN_CARVE,
  });
  const ground = (x: number, y: number): number => {
    const coord = {
      ix: Math.floor(x / TERRAIN_TILE_SIZE_M),
      iy: Math.floor(y / TERRAIN_TILE_SIZE_M),
    };
    // A fallback height would manufacture cliffs where terrain data is missing.
    if (!tiles.has(tileKey(coord)))
      throw new Error(`Missing terrain tile ${tileKey(coord)} at (${x}, ${y})`);
    return sampler.groundElevM(x, y, 0);
  };
  const segments = buildGuardRailSegments(network.segments, ground, RIDE_ROAD_HALF_WIDTH_M);
  const file = parseGuardRailFile({
    schemaVersion: 1,
    networkId: network.id,
    generatedAt: new Date().toISOString(),
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    segments,
  });
  log(`${tiles.size} terrain tiles`);
  log('segment | side | spans | wall km | longest span fromM–toM (m)');
  for (const segment of network.segments) {
    for (const side of [-1, 1] as const) {
      const spans =
        file.segments
          .find((entry) => entry.id === segment.id)
          ?.spans.filter((span) => span.side === side) ?? [];
      const totalM = spans.reduce((sum, span) => sum + span.toM - span.fromM, 0);
      const longest = spans.reduce<(typeof spans)[number] | undefined>(
        (best, span) => (!best || span.toM - span.fromM > best.toM - best.fromM ? span : best),
        undefined,
      );
      log(
        `${segment.id} | ${side} | ${spans.length} | ${(totalM / 1000).toFixed(3)} | ${longest ? `${longest.fromM.toFixed(3)}–${longest.toM.toFixed(3)}` : 'none'}`,
      );
    }
  }
  const outputPath = resolve(scriptsDir, '../packages/content/guardrails/ha-giang.json');
  await mkdir(resolve(outputPath, '..'), { recursive: true });
  await writeCompleteFile(outputPath, `${JSON.stringify(file, null, 2)}\n`);
  log(`Validated with parseGuardRailFile; wrote ${outputPath}`);
  log(`Total runtime: ${((performance.now() - startedAt) / 1000).toFixed(3)} s`);
}

try {
  await main();
} catch (error) {
  console.error(`[data:guardrails] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
