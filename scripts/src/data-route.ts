import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Route } from '@phuot/shared';
import { buildRoute } from './build-route.ts';
import { buildRoadNetworkQuery, fetchOverpassWays, type OsmWay } from './overpass.ts';
import { buildRoadGraph, routeThroughWaypoints } from './road-graph.ts';
import { HA_GIANG_ROUTE_CONFIG as config } from './route-config.ts';
import { createElevationSampler, decodeTerrariumPng, fetchTerrariumTile } from './terrarium.ts';

const scriptsDir = resolve(import.meta.dirname, '..');
const cacheDir = join(scriptsDir, '.cache');
const outputPath = resolve(scriptsDir, '../packages/content/routes/ha-giang.json');
const log = (message: string): void => console.log(`[data:route] ${message}`);

// Keep each point on one line to make changes in a long route easy to review in git.
function serializeRoute(route: Route): string {
  const { points, ...rest } = route;
  const base = JSON.stringify(rest, null, 2);
  return `${base.slice(0, -2)},\n  "points": [\n${points.map((point) => `    ${JSON.stringify(point)}`).join(',\n')}\n  ]\n}\n`;
}

async function main(): Promise<void> {
  const unknownArgs = process.argv.slice(2).filter((argument) => argument !== '--refresh');
  if (unknownArgs.length > 0) throw new Error(`Unknown argument: ${unknownArgs.join(', ')}`);
  const query = buildRoadNetworkQuery(config.bbox);
  const key = createHash('sha1').update(query).digest('hex').slice(0, 12);
  const cachePath = join(cacheDir, `overpass-${key}.json`);
  let ways: OsmWay[];
  if (!process.argv.includes('--refresh')) {
    try {
      ways = JSON.parse(await readFile(cachePath, 'utf8')) as OsmWay[];
      log(`Using cached Overpass ways: ${cachePath}`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      ways = await fetchOverpassWays(query, { log });
      await mkdir(cacheDir, { recursive: true });
      await writeFile(cachePath, JSON.stringify(ways));
    }
  } else {
    ways = await fetchOverpassWays(query, { log });
    await mkdir(cacheDir, { recursive: true });
    await writeFile(cachePath, JSON.stringify(ways));
  }
  log(`${ways.length} OSM ways`);
  const graph = buildRoadGraph(ways, config);
  const routed = routeThroughWaypoints(graph, config.waypoints, {
    maxSnapM: config.maxWaypointSnapM,
  });
  const preferredPercent = (100 * routed.preferredLengthM) / routed.lengthM;
  log(`Road: ${(routed.lengthM / 1000).toFixed(1)} km; QL4C: ${preferredPercent.toFixed(1)}%`);
  if (preferredPercent < 85) log('WARNING: less than 85% of road length is on QL4C');

  const sampler = createElevationSampler({
    zoom: config.elevationZoom,
    loadTile: async (z, x, y) =>
      decodeTerrariumPng(
        await fetchTerrariumTile(z, x, y, { cacheDir: join(cacheDir, 'terrarium') }),
      ),
  });
  const route = await buildRoute({
    path: routed.path,
    config,
    sampleElevations: sampler.sample,
    generatedAt: new Date().toISOString(),
  });
  if (route.lengthM < 150_000 || route.lengthM > 190_000) {
    throw new Error(`Route length ${(route.lengthM / 1000).toFixed(1)} km is outside 150–190 km`);
  }
  await mkdir(resolve(outputPath, '..'), { recursive: true });
  await writeFile(outputPath, serializeRoute(route));
  const heights = route.points.map((point) => point.elevM);
  log(
    `Points: ${route.points.length} | Length: ${(route.lengthM / 1000).toFixed(1)} km | Elevation: ${Math.min(...heights).toFixed(1)}–${Math.max(...heights).toFixed(1)} m`,
  );
  for (const stop of route.stops) {
    log(
      `${stop.name.padEnd(23)} ${(stop.distM / 1000).toFixed(1).padStart(6)} km  ${stop.offsetM.toFixed(1).padStart(6)} m offset`,
    );
  }
  log(`Wrote ${outputPath}`);
}

try {
  await main();
} catch (error) {
  console.error(`[data:route] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
