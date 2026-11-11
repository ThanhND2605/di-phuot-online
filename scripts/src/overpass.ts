import type { LatLon } from '@phuot/shared';

export const DEFAULT_OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

export interface OsmWay {
  id: number;
  nodes: number[];
  geometry: LatLon[];
  tags: Record<string, string>;
}

interface Bbox {
  south: number;
  west: number;
  north: number;
  east: number;
}

interface FetchOptions {
  endpoints?: string[];
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  maxAttempts?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  log?: (msg: string) => void;
}

export function buildRoadNetworkQuery({ south, west, north, east }: Bbox): string {
  // Include connecting roads without ref=4C: OSM omits that tag on some QL4C sections.
  return `[out:json][timeout:180];
way["highway"~"^(trunk|primary|secondary|tertiary|.*_link|unclassified)$"](${south},${west},${north},${east});
out body geom;`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isLatLon(value: unknown): value is LatLon {
  return (
    isRecord(value) &&
    typeof value.lat === 'number' &&
    Number.isFinite(value.lat) &&
    typeof value.lon === 'number' &&
    Number.isFinite(value.lon)
  );
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((item) => typeof item === 'string');
}

function isOsmWay(value: unknown): value is OsmWay {
  if (!isRecord(value) || value.type !== 'way') return false;
  if (typeof value.id !== 'number' || !Number.isFinite(value.id)) return false;
  if (!Array.isArray(value.nodes) || !Array.isArray(value.geometry)) return false;
  if (value.nodes.length < 2 || value.nodes.length !== value.geometry.length) return false;
  return (
    value.nodes.every((node) => typeof node === 'number' && Number.isFinite(node)) &&
    value.geometry.every(isLatLon) &&
    isStringRecord(value.tags)
  );
}

export function parseOverpassWays(body: unknown, log?: (msg: string) => void): OsmWay[] {
  if (!isRecord(body) || !Array.isArray(body.elements)) {
    throw new Error('Overpass JSON has no elements array');
  }
  const ways: OsmWay[] = [];
  let skipped = 0;
  for (const element of body.elements) {
    if (isOsmWay(element)) ways.push(element);
    else skipped++;
  }
  if (skipped > 0) log?.(`Skipped ${skipped} invalid or non-way Overpass elements`);
  return ways;
}

export async function fetchOverpassWays(
  query: string,
  options: FetchOptions = {},
): Promise<OsmWay[]> {
  return fetchOverpass(query, (body) => parseOverpassWays(body, options.log), options);
}

export async function fetchOverpass<T>(
  query: string,
  parse: (body: unknown) => T,
  options: FetchOptions = {},
): Promise<T> {
  const endpoints = options.endpoints ?? DEFAULT_OVERPASS_ENDPOINTS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const maxAttempts = options.maxAttempts ?? 6;
  const baseDelayMs = options.baseDelayMs ?? 5000;
  // The server-side query limit is 180 seconds; allow time for transfer and decoding too.
  const timeoutMs = options.timeoutMs ?? 200_000;
  if (endpoints.length === 0) throw new Error('Overpass endpoints must not be empty');
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new Error('Overpass maxAttempts must be a positive integer');
  }
  if (!Number.isFinite(baseDelayMs) || baseDelayMs < 0) {
    throw new Error('Overpass baseDelayMs must be nonnegative');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error('Overpass timeoutMs must be positive');
  }

  const failures: string[] = [];
  for (let i = 0; i < maxAttempts; i++) {
    const endpoint = endpoints[i % endpoints.length];
    if (endpoint === undefined) throw new Error('Overpass endpoint missing');
    // Keep one deadline for both connection and response body consumption.
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'phuot-chibi-route-script/0.1',
        },
        body: new URLSearchParams({ data: query }).toString(),
        signal,
      });
      if (!response.ok) {
        const reason = `HTTP ${response.status} from ${endpoint}`;
        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
          throw new NonRetryableError(reason);
        }
        throw new Error(reason);
      }
      // Public instances sometimes return capacity messages as HTML with HTTP 200.
      return parse(await response.json());
    } catch (error) {
      if (error instanceof NonRetryableError) throw error;
      const reason = signal.aborted
        ? `timeout after ${timeoutMs}ms`
        : error instanceof Error
          ? error.message
          : String(error);
      failures.push(`Attempt ${i + 1} (${endpoint}): ${reason}`);
      options.log?.(failures[failures.length - 1] ?? reason);
      if (i + 1 < maxAttempts) await sleep(baseDelayMs * 2 ** i);
    }
  }
  throw new Error(`Overpass failed after ${maxAttempts} attempts: ${failures.join('; ')}`);
}

class NonRetryableError extends Error {}
