import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseRoadNetwork, parseRoute, type RoadNetwork, type Route } from '@phuot/shared';
import { assembleNetwork } from './build-network.ts';
import { buildRoute } from './build-route.ts';
import { NETWORK_BRANCH_CONFIGS, NETWORK_BBOX, NETWORK_JUNCTION_IDS } from './network-config.ts';
import {
  buildRoadNetworkQuery,
  fetchOverpassWays,
  parseOverpassWays,
  type OsmWay,
} from './overpass.ts';
import { buildRoadGraph, routeThroughWaypoints } from './road-graph.ts';
import { createElevationSampler, decodeTerrariumPng, fetchTerrariumTile } from './terrarium.ts';

const scriptsDir = resolve(import.meta.dirname, '..');
const cacheDir = join(scriptsDir, '.cache');
const outputPath = resolve(scriptsDir, '../packages/content/networks/ha-giang.json');
const log = (message: string): void => console.log(`[data:network] ${message}`);

// Point-per-line output keeps generated geometry reviewable without expanding every coordinate.
function serializeNetwork(network: RoadNetwork): string {
  const { segments, ...rest } = network;
  const base = JSON.stringify(rest, null, 2);
  const entries = segments.map(({ points, ...segment }) => {
    const header = JSON.stringify(segment, null, 2)
      .split('\n')
      .map((line) => `    ${line}`)
      .join('\n');
    return `${header.slice(0, -6)},\n      "points": [\n${points.map((point) => `        ${JSON.stringify(point)}`).join(',\n')}\n      ]\n    }`;
  });
  return `${base.slice(0, -2)},\n  "segments": [\n${entries.join(',\n')}\n  ]\n}\n`;
}
async function readCachedWays(cachePath: string): Promise<OsmWay[] | undefined> {
  let contents: string;
  try {
    contents = await readFile(cachePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  try {
    const parsed: unknown = JSON.parse(contents);
    if (!Array.isArray(parsed)) throw new Error('expected an array');
    // Older cache entries may omit `type`; keep an existing value for the way guard to reject.
    const elements = parsed.map((entry: unknown) =>
      typeof entry === 'object' && entry !== null && !Array.isArray(entry)
        ? { type: 'way', ...entry }
        : entry,
    );
    const ways = parseOverpassWays({ elements });
    if (ways.length === 0 || ways.length !== parsed.length) {
      throw new Error('empty or invalid ways');
    }
    log(`Using cached Overpass ways: ${cachePath}`);
    return ways;
  } catch (error) {
    log(`WARNING: discarding invalid Overpass cache ${cachePath}: ${String(error)}`);
    return undefined;
  }
}

async function loadWays(query: string, cachePath: string, refresh: boolean): Promise<OsmWay[]> {
  if (!refresh) {
    const cached = await readCachedWays(cachePath);
    if (cached) return cached;
  }
  const ways = await fetchOverpassWays(query, { log });
  await mkdir(cacheDir, { recursive: true });
  // Rename only after a complete write so a failed run cannot poison the next one.
  const temporaryPath = `${cachePath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, JSON.stringify(ways), { flag: 'wx' });
    await rename(temporaryPath, cachePath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => {});
    throw error;
  }
  return ways;
}

async function main(): Promise<void> {
  const unknownArgs = process.argv.slice(2).filter((argument) => argument !== '--refresh');
  if (unknownArgs.length > 0) throw new Error(`Unknown argument: ${unknownArgs.join(', ')}`);
  const mainRoute = parseRoute(
    JSON.parse(
      await readFile(resolve(scriptsDir, '../packages/content/routes/ha-giang.json'), 'utf8'),
    ),
  );
  const query = buildRoadNetworkQuery(NETWORK_BBOX);
  const key = createHash('sha1').update(query).digest('hex').slice(0, 12);
  const ways = await loadWays(
    query,
    join(cacheDir, `overpass-${key}.json`),
    process.argv.includes('--refresh'),
  );
  // Unpaved shortcuts can be shorter than the surveyed main approach from Sà Phìn.
  const roads = ways.filter(
    (way) =>
      !/^(unpaved|gravel|dirt|ground|earth|sand|mud)$/.test(way.tags.surface ?? '') &&
      way.tags.access !== 'private' &&
      way.tags.access !== 'no',
  );
  log(`${ways.length} OSM ways; ${roads.length} usable roads`);
  const sampler = createElevationSampler({
    zoom: NETWORK_BRANCH_CONFIGS[0]!.elevationZoom,
    loadTile: async (z, x, y) =>
      decodeTerrariumPng(
        await fetchTerrariumTile(z, x, y, { cacheDir: join(cacheDir, 'terrarium') }),
      ),
  });
  const generatedAt = new Date().toISOString();
  const branches: Route[] = [];
  for (const config of NETWORK_BRANCH_CONFIGS) {
    const graph = buildRoadGraph(roads, config);
    const routed = routeThroughWaypoints(graph, config.waypoints, {
      maxSnapM: config.maxWaypointSnapM,
    });
    const branch = await buildRoute({
      path: routed.path,
      config,
      origin: mainRoute.origin,
      sampleElevations: sampler.sample,
      generatedAt,
    });
    branches.push(branch);
    log(`${branch.id}: ${branch.lengthM} m; ${branch.points.length} points`);
    for (const stop of branch.stops) log(`${stop.id}: ${stop.distM} m; offset ${stop.offsetM} m`);
  }
  const network = parseRoadNetwork(
    assembleNetwork({
      id: 'ha-giang',
      name: 'Hà Giang — mạng đường Lũng Cú và vòng Du Già',
      attribution: mainRoute.attribution,
      generatedAt,
      main: mainRoute,
      branches,
      junctionIds: NETWORK_JUNCTION_IDS,
    }),
  );
  let maxSnapM = 0;
  for (const branch of branches) {
    const segment = network.segments.find((entry) => entry.id === branch.id)!;
    for (const index of [0, branch.points.length - 1]) {
      const before = branch.points[index]!;
      const after = segment.points[index]!;
      maxSnapM = Math.max(maxSnapM, Math.hypot(before.x - after.x, before.y - after.y));
    }
  }
  for (const junction of network.junctions)
    log(`${junction.id}: ${JSON.stringify(junction.attachments)}`);
  log(`Maximum endpoint snap: ${maxSnapM.toFixed(3)} m`);
  const contents = serializeNetwork(network);
  // Validate the serialized document before atomically replacing a previously good artifact.
  parseRoadNetwork(JSON.parse(contents));
  await mkdir(resolve(outputPath, '..'), { recursive: true });
  const temporaryPath = `${outputPath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, contents, { flag: 'wx' });
    await rename(temporaryPath, outputPath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => {});
    throw error;
  }
  log(`Wrote ${outputPath} (${Buffer.byteLength(contents)} bytes)`);
}

try {
  await main();
} catch (error) {
  console.error(`[data:network] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
