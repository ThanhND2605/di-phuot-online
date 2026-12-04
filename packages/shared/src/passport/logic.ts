import { stopAt } from '../poi/logic.ts';
import type { RouteStop, StopKind } from '../route/schema.ts';
import {
  parseStampKey,
  parsePendingStamp,
  parseConfirmedStamp,
  parsePassportCache,
  type ConfirmedStamp,
  type PassportCache,
  type PendingStamp,
  type StampKey,
} from './schema.ts';

export const PASSPORT_STOP_RADIUS_M = 200;
export type PassportCatalogEntry = StampKey & { name: string; kind: StopKind; distM: number };
export type PassportNetworkLike = {
  id: string;
  segments: readonly { id: string; stops: readonly RouteStop[] }[];
};

export function stampKeyId(key: StampKey): string {
  return `${key.networkId}/${key.segmentId}/${key.stopId}`;
}

function requireSlug(id: string): void {
  try {
    // Dùng cùng schema để giới hạn định danh content và cache không thể lệch nhau.
    parseStampKey({ networkId: id, segmentId: id, stopId: id });
  } catch {
    throw new RangeError(`Invalid passport id: ${id}`);
  }
}

export function buildPassportCatalog(network: PassportNetworkLike): PassportCatalogEntry[] {
  requireSlug(network.id);
  const catalog: PassportCatalogEntry[] = [];
  const seen = new Set<string>();
  for (const segment of network.segments) {
    requireSlug(segment.id);
    for (const stop of segment.stops) {
      requireSlug(stop.id);
      const entry: PassportCatalogEntry = {
        networkId: network.id,
        segmentId: segment.id,
        stopId: stop.id,
        name: stop.name,
        kind: stop.kind,
        distM: stop.distM,
      };
      const key = stampKeyId(entry);
      if (seen.has(key)) throw new RangeError(`Duplicate passport key: ${key}`);
      seen.add(key);
      catalog.push(entry);
    }
  }
  return catalog;
}

export function findArrivalStamp(
  catalog: readonly PassportCatalogEntry[],
  position: { segmentId: string; distM: number },
  seen: ReadonlySet<string>,
): PassportCatalogEntry | undefined {
  if (!Number.isFinite(position.distM)) throw new RangeError('distM must be finite');
  const nearest = stopAt(
    catalog.filter((entry) => entry.segmentId === position.segmentId),
    position.distM,
    PASSPORT_STOP_RADIUS_M,
  );
  // Lọc seen sau khi chọn gần nhất để không đóng dấu một điểm xa hơn đang bị che.
  return nearest === undefined || seen.has(stampKeyId(nearest)) ? undefined : { ...nearest };
}

export function addPendingStamp(cache: PassportCache, stamp: PendingStamp): PassportCache {
  const result = parsePassportCache(cache);
  const row = parsePendingStamp(stamp);
  const key = stampKeyId(row);
  if (![...result.confirmed, ...result.pending].some((item) => stampKeyId(item) === key)) {
    result.pending.push(row);
  }
  return result;
}

export function confirmStamps(
  cache: PassportCache,
  rows: readonly ConfirmedStamp[],
): PassportCache {
  const result = parsePassportCache(cache);
  const confirmed = new Map(result.confirmed.map((row) => [stampKeyId(row), row]));
  for (const input of rows) {
    const row = parseConfirmedStamp(input);
    // Hàng vừa đọc từ server là nguồn chuẩn, kể cả khi cache có thời gian khác.
    confirmed.set(stampKeyId(row), row);
  }
  result.confirmed = [...confirmed.values()];
  result.pending = result.pending.filter((row) => !confirmed.has(stampKeyId(row)));
  return result;
}

function mergeRows<T extends PendingStamp>(
  a: readonly T[],
  b: readonly T[],
  timestamp: (row: T) => string,
): T[] {
  const rows = new Map(a.map((row) => [stampKeyId(row), row]));
  for (const row of b) {
    const key = stampKeyId(row);
    const previous = rows.get(key);
    // Giữ nguyên cả hàng để không ghép createdAt của lần ghi khác vào visitedAt.
    if (previous === undefined || Date.parse(timestamp(row)) < Date.parse(timestamp(previous))) {
      rows.set(key, row);
    }
  }
  return [...rows.values()];
}

export function mergePassportCaches(a: PassportCache, b: PassportCache): PassportCache {
  if (a.userId !== b.userId)
    throw new RangeError('Cannot merge passport caches of different users');
  const left = parsePassportCache(a);
  const right = parsePassportCache(b);
  const confirmed = mergeRows(left.confirmed, right.confirmed, (row) => row.createdAt);
  const accepted = new Set(confirmed.map(stampKeyId));
  return {
    version: left.version,
    userId: left.userId,
    confirmed,
    pending: mergeRows(left.pending, right.pending, (row) => row.visitedAt).filter(
      (row) => !accepted.has(stampKeyId(row)),
    ),
  };
}

export function countPassport(
  catalog: readonly PassportCatalogEntry[],
  cache: PassportCache,
): { confirmed: number; pending: number; total: number } {
  const keys = new Set(catalog.map(stampKeyId));
  const confirmed = new Set(cache.confirmed.map(stampKeyId));
  const pending = new Set(cache.pending.map(stampKeyId));
  let confirmedCount = 0;
  let pendingCount = 0;
  for (const key of keys) {
    if (confirmed.has(key)) confirmedCount += 1;
    else if (pending.has(key)) pendingCount += 1;
  }
  return { confirmed: confirmedCount, pending: pendingCount, total: keys.size };
}
