import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parsePoiFile, parseRoute, POI_KINDS, type Route } from '@phuot/shared';
import { buildPois, type OverpassElement } from './build-poi.ts';
import { fetchOverpass } from './overpass.ts';
import { HA_GIANG_POI_SUPPLEMENTS } from './poi-config.ts';

const scriptsDir = resolve(import.meta.dirname, '..');
const cacheDir = join(scriptsDir, '.cache');
const log = (message: string): void => console.log(`[data:poi] ${message}`);

function parseElements(body: unknown): OverpassElement[] {
  if (
    typeof body !== 'object' ||
    body === null ||
    !('elements' in body) ||
    !Array.isArray(body.elements)
  ) {
    throw new Error('Overpass JSON has no elements array');
  }
  if ('remark' in body) throw new Error(`Overpass incomplete response: ${String(body.remark)}`);
  const elements: OverpassElement[] = [];
  for (const value of body.elements as unknown[]) {
    if (typeof value !== 'object' || value === null) throw new Error('Invalid Overpass element');
    if (
      !('type' in value) ||
      (value.type !== 'node' && value.type !== 'way') ||
      !('id' in value) ||
      typeof value.id !== 'number' ||
      !Number.isSafeInteger(value.id) ||
      value.id < 0 ||
      !('tags' in value) ||
      typeof value.tags !== 'object' ||
      value.tags === null
    ) {
      throw new Error('Invalid Overpass POI identity or tags');
    }
    const tags: Record<string, string> = {};
    for (const [key, tag] of Object.entries(value.tags)) {
      if (typeof tag !== 'string') throw new Error('Invalid Overpass tag');
      tags[key] = tag;
    }
    const position = value.type === 'node' ? value : 'center' in value ? value.center : undefined;
    if (
      typeof position !== 'object' ||
      position === null ||
      !('lat' in position) ||
      typeof position.lat !== 'number' ||
      !Number.isFinite(position.lat) ||
      Math.abs(position.lat) > 90 ||
      !('lon' in position) ||
      typeof position.lon !== 'number' ||
      !Number.isFinite(position.lon) ||
      Math.abs(position.lon) > 180
    ) {
      throw new Error('Invalid Overpass POI coordinates');
    }
    const coordinates = { lat: position.lat, lon: position.lon };
    elements.push(
      value.type === 'node'
        ? { type: 'node', id: value.id, tags, ...coordinates }
        : { type: 'way', id: value.id, tags, center: coordinates },
    );
  }
  return elements;
}

function buildQuery(route: Route): string {
  const latitudes = route.points.map((point) => point.lat);
  const longitudes = route.points.map((point) => point.lon);
  const bbox = [
    Math.min(...latitudes) - 0.01,
    Math.min(...longitudes) - 0.01,
    Math.max(...latitudes) + 0.01,
    Math.max(...longitudes) + 0.01,
  ].join(',');
  const filters = [
    '["amenity"="fuel"]',
    '["amenity"~"^(restaurant|cafe|fast_food)$"]',
    '["tourism"~"^(guest_house|hostel|hotel|motel)$"]',
    '["shop"~"^(motorcycle_repair|motorcycle)$"]',
    '["craft"="motorcycle_repair"]',
    '["service:vehicle:motorcycle"="yes"]',
  ];
  return `[out:json][timeout:180];\n(\n${filters.flatMap((filter) => ['node', 'way'].map((type) => `${type}${filter}(${bbox});`)).join('\n')}\n);\nout body center;`;
}

async function loadElements(query: string, refresh: boolean): Promise<OverpassElement[]> {
  const key = createHash('sha1').update(query).digest('hex').slice(0, 12);
  const cachePath = join(cacheDir, `overpass-poi-${key}.json`);
  if (!refresh) {
    try {
      const body: unknown = JSON.parse(await readFile(cachePath, 'utf8'));
      const elements = parseElements(body);
      log(`Using cached Overpass POIs: ${cachePath}`);
      return elements;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        log(`WARNING: discarding invalid Overpass cache: ${String(error)}`);
      }
    }
  }
  const elements = await fetchOverpass(query, parseElements, { log });
  await mkdir(cacheDir, { recursive: true });
  const temporaryPath = `${cachePath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, JSON.stringify({ elements }), { flag: 'wx' });
    await rename(temporaryPath, cachePath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => {});
    throw error;
  }
  return elements;
}

async function main(): Promise<void> {
  const unknownArgs = process.argv.slice(2).filter((argument) => argument !== '--refresh');
  if (unknownArgs.length) throw new Error(`Unknown argument: ${unknownArgs.join(', ')}`);
  const route = parseRoute(
    JSON.parse(
      await readFile(resolve(scriptsDir, '../packages/content/routes/ha-giang.json'), 'utf8'),
    ),
  );
  const elements = await loadElements(buildQuery(route), process.argv.includes('--refresh'));
  log(`${elements.length} OSM elements`);
  const before = buildPois(elements, route);
  const after = buildPois(elements, route, HA_GIANG_POI_SUPPLEMENTS);
  for (const kind of POI_KINDS) {
    log(
      `${kind}: ${after.pois.filter((poi) => poi.kind === kind).length} POIs | max gap km: ${before.gaps[kind].toFixed(2)} -> ${after.gaps[kind].toFixed(2)}`,
    );
    const limit = { fuel: 40, food: 30, repair: 50, lodging: Infinity }[kind];
    if (after.gaps[kind] > limit) log(`WARNING: ${kind} gap exceeds ${limit} km`);
  }
  for (const stop of route.stops.filter((stop) => stop.kind === 'overnight')) {
    const nearby = after.pois.filter(
      (poi) => poi.kind === 'lodging' && Math.abs(poi.distM - stop.distM) <= 1000,
    );
    log(`Lodging within 1 km of ${stop.name}: ${nearby.length}`);
    for (const poi of nearby)
      log(
        `${poi.osmId}: ${poi.name || '(unnamed)'} | km ${(poi.distM / 1000).toFixed(2)} | offset ${poi.offsetM.toFixed(1)} m`,
      );
    if (!nearby.length) log(`WARNING: no lodging near ${stop.name}`);
  }
  log(`Unnamed POIs: ${after.pois.filter((poi) => !poi.name.trim()).length}`);
  log(
    `Manual POIs retained: ${after.pois.filter((poi) => poi.osmId.startsWith('manual/')).length}`,
  );
  const file = parsePoiFile({
    schemaVersion: 1,
    routeId: route.id,
    generatedAt: new Date().toISOString(),
    attribution: ['© OpenStreetMap contributors'],
    pois: after.pois,
  });
  const outputPath = resolve(scriptsDir, '../packages/content/pois/ha-giang.json');
  await mkdir(resolve(outputPath, '..'), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(file, null, 2)}\n`);
  log(`Validated with parsePoiFile; wrote ${outputPath}`);
}

try {
  await main();
} catch (error) {
  console.error(`[data:poi] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
