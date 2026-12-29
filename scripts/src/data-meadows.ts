import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { promisify } from 'node:util';
import {
  closedStretches,
  createGuardRailLookup,
  createRiverLookup,
  decodeTerrainPack,
  GROUND_KINDS,
  isClosed,
  parseGuardRailFile,
  parseOpenGroundFile,
  parsePoiFile,
  parseRoadNetwork,
  parseTerrainIndex,
  parseWaterFile,
  smoothRoutePoints,
  TERRAIN_CARVE,
  tileKey,
  type TerrainTile,
} from '@phuot/shared';
import { buildMeadows } from './build-meadows.ts';
import { createDrawnGround } from './drawn-ground.ts';

const contentDir = resolve(import.meta.dirname, '../../packages/content');
const log = (message: string): void => console.log(`[data:meadows] ${message}`);
const readJson = async (path: string): Promise<unknown> =>
  JSON.parse(await readFile(join(contentDir, path), 'utf8'));

async function writeCompleteFile(path: string, contents: string): Promise<void> {
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, contents, { flag: 'wx' });
    // Format before renaming so readers only ever see a complete, formatted file.
    await promisify(execFile)(
      'pnpm',
      ['exec', 'prettier', '--write', '--parser', 'json', temporaryPath],
      { cwd: resolve(contentDir, '../..') },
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
  const network = parseRoadNetwork(await readJson('networks/ha-giang.json'));
  // Match runtime geometry in packages/content/src/network.ts for carving and placing.
  network.segments = network.segments.map((segment) => ({
    ...segment,
    points: smoothRoutePoints(segment.points),
  }));
  const pois = parsePoiFile(await readJson('pois/ha-giang.json'));
  const guardRails = parseGuardRailFile(await readJson('guardrails/ha-giang.json'));
  const water = parseWaterFile(await readJson('water/ha-giang.json'));
  const terrainDir = join(contentDir, 'terrain/ha-giang');
  const index = parseTerrainIndex(await readJson('terrain/ha-giang/index.json'));
  const tiles = new Map<string, TerrainTile>();
  for (const block of index.blocks)
    for (const tile of decodeTerrainPack(await readFile(join(terrainDir, `${block}.bin`))))
      tiles.set(tileKey(tile.coord), tile);

  const closed = closedStretches({
    network,
    pois: pois.pois,
    mainSegmentId: pois.routeId,
    guardRails,
    railClearM: 6,
  });
  const hasRail = createGuardRailLookup(guardRails);
  const grounds = buildMeadows({
    segments: network.segments,
    groundM: createDrawnGround(tiles, {
      polylines: network.segments.map(({ points }) => points),
      ...TERRAIN_CARVE,
    }),
    riverM: createRiverLookup(water.rivers, 40),
    // A rail stands above a drop, so none may stand anywhere in front of a wide scene.
    isClosed: (id, distM, side) =>
      isClosed(closed.get(id), distM, side) ||
      [-15, -10, -5, 0, 5, 10, 15].some((m) => hasRail(id, distM + m, side)),
  });
  const file = parseOpenGroundFile(
    { schemaVersion: 1, networkId: network.id, generatedAt: new Date().toISOString(), grounds },
    network,
  );
  log('kind | road | places | longest way without one (km)');
  for (const kind of GROUND_KINDS)
    for (const { id, lengthM } of network.segments) {
      const at = file.grounds[kind]
        .filter(({ segmentId }) => segmentId === id)
        .map(({ distM }) => distM);
      const ends = [0, ...at, lengthM];
      const longest = Math.max(...ends.slice(1).map((end, i) => end - ends[i]!));
      log(`${kind} | ${id} | ${at.length} | ${(longest / 1000).toFixed(1)}`);
    }
  const outputPath = join(contentDir, 'meadows/ha-giang.json');
  await mkdir(resolve(outputPath, '..'), { recursive: true });
  // One place per line: people read the differences of this file.
  const { grounds: found, ...head } = file;
  const lists = GROUND_KINDS.map(
    (kind) =>
      `${JSON.stringify(kind)}: [${found[kind].map((place) => `\n${JSON.stringify(place)}`).join(',')}]`,
  );
  await writeCompleteFile(
    outputPath,
    `${JSON.stringify(head, null, 2).slice(0, -2)},\n"grounds": {\n${lists.join(',\n')}\n}\n}\n`,
  );
  log(`Validated with parseOpenGroundFile; wrote ${outputPath}`);
  log(`Total runtime: ${((performance.now() - startedAt) / 1000).toFixed(3)} s`);
}

try {
  await main();
} catch (error) {
  console.error(`[data:meadows] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
