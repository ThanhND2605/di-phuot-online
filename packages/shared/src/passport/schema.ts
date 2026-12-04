export const PASSPORT_SLUG_MAX_LENGTH = 64;
export const PASSPORT_CACHE_VERSION = 1;

export type StampKey = { networkId: string; segmentId: string; stopId: string };
export type PendingStamp = StampKey & { visitedAt: string };
export type ConfirmedStamp = PendingStamp & { createdAt: string };
export type PassportCache = {
  version: 1;
  userId: string;
  confirmed: ConfirmedStamp[];
  pending: PendingStamp[];
};

export function parseStampKey(data: unknown): StampKey {
  void data;
  throw new Error('not implemented');
}
export function parsePendingStamp(data: unknown): PendingStamp {
  void data;
  throw new Error('not implemented');
}
export function parseConfirmedStamp(data: unknown): ConfirmedStamp {
  void data;
  throw new Error('not implemented');
}
export function parsePassportCache(data: unknown): PassportCache {
  void data;
  throw new Error('not implemented');
}
