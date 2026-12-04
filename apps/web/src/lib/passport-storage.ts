import type { PassportCache, PendingStamp } from '@phuot/shared';

export const PASSPORT_KEY_PREFIX = 'phuot-chibi:passport:v1:';
export const PASSPORT_UNBOUND_KEY = 'phuot-chibi:passport-unbound:v1';
export type StorageFailure = 'unavailable' | 'corrupt' | 'write-failed';
export type StorageResult<T> = { ok: true; value: T } | { ok: false; reason: StorageFailure };

export function passportKey(userId: string): string {
  void userId;
  throw new Error('not implemented');
}
export function emptyPassportCache(userId: string): PassportCache {
  void userId;
  throw new Error('not implemented');
}
export function loadPassportCache(userId: string): StorageResult<PassportCache> {
  void userId;
  throw new Error('not implemented');
}
export function writePassportCache(cache: PassportCache): StorageResult<PassportCache> {
  void cache;
  throw new Error('not implemented');
}
export function loadUnboundStamps(): StorageResult<PendingStamp[]> {
  throw new Error('not implemented');
}
export function addUnboundStamp(stamp: PendingStamp): StorageResult<PendingStamp[]> {
  void stamp;
  throw new Error('not implemented');
}
export function bindUnboundStamps(
  userId: string,
): StorageResult<{ cache: PassportCache; moved: number }> {
  void userId;
  throw new Error('not implemented');
}
export function passportStorageKeyKind(
  key: string | null,
): { kind: 'user'; userId: string } | { kind: 'unbound' } | null {
  void key;
  throw new Error('not implemented');
}
