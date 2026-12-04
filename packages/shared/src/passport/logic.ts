import type { RouteStop, StopKind } from '../route/schema.ts';
import type { ConfirmedStamp, PassportCache, PendingStamp, StampKey } from './schema.ts';

export const PASSPORT_STOP_RADIUS_M = 200;
export type PassportCatalogEntry = StampKey & { name: string; kind: StopKind; distM: number };
export type PassportNetworkLike = {
  id: string;
  segments: readonly { id: string; stops: readonly RouteStop[] }[];
};

export function stampKeyId(key: StampKey): string {
  void key;
  throw new Error('not implemented');
}
export function buildPassportCatalog(network: PassportNetworkLike): PassportCatalogEntry[] {
  void network;
  throw new Error('not implemented');
}
export function findArrivalStamp(
  catalog: readonly PassportCatalogEntry[],
  position: { segmentId: string; distM: number },
  seen: ReadonlySet<string>,
): PassportCatalogEntry | undefined {
  void catalog;
  void position;
  void seen;
  throw new Error('not implemented');
}
export function addPendingStamp(cache: PassportCache, stamp: PendingStamp): PassportCache {
  void cache;
  void stamp;
  throw new Error('not implemented');
}
export function confirmStamps(
  cache: PassportCache,
  rows: readonly ConfirmedStamp[],
): PassportCache {
  void cache;
  void rows;
  throw new Error('not implemented');
}
export function mergePassportCaches(a: PassportCache, b: PassportCache): PassportCache {
  void a;
  void b;
  throw new Error('not implemented');
}
export function countPassport(
  catalog: readonly PassportCatalogEntry[],
  cache: PassportCache,
): { confirmed: number; pending: number; total: number } {
  void catalog;
  void cache;
  throw new Error('not implemented');
}
