import {
  addPendingStamp,
  mergePassportCaches,
  parsePassportCache,
  parsePendingStamp,
  stampKeyId,
  type PassportCache,
  type PendingStamp,
} from '@phuot/shared';

export const PASSPORT_KEY_PREFIX = 'phuot-chibi:passport:v1:';
export const PASSPORT_UNBOUND_KEY = 'phuot-chibi:passport-unbound:v1';
export type StorageFailure = 'unavailable' | 'corrupt' | 'write-failed';
export type StorageResult<T> = { ok: true; value: T } | { ok: false; reason: StorageFailure };

// Nil UUID is only an in-memory owner so unbound stamps can reuse shared cache logic.
const UNBOUND_OWNER = '00000000-0000-0000-0000-000000000000';

export function passportKey(userId: string): string {
  emptyPassportCache(userId);
  return `${PASSPORT_KEY_PREFIX}${userId}`;
}

export function emptyPassportCache(userId: string): PassportCache {
  try {
    // Reuse the shared UUID schema so storage keys cannot accept a different set of owners.
    return parsePassportCache({ version: 1, userId, confirmed: [], pending: [] });
  } catch {
    throw new RangeError('Invalid passport userId');
  }
}

function readStorage(key: string): StorageResult<{ storage: Storage; raw: string | null }> {
  try {
    // The getter itself can throw when browser storage access is denied.
    const storage = typeof window === 'undefined' ? undefined : window.localStorage;
    if (!storage) return { ok: false, reason: 'unavailable' };
    return { ok: true, value: { storage, raw: storage.getItem(key) } };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

function decodeCache(raw: string | null, userId: string): StorageResult<PassportCache> {
  try {
    const cache = raw === null ? emptyPassportCache(userId) : parsePassportCache(JSON.parse(raw));
    if (cache.userId !== userId) return { ok: false, reason: 'corrupt' };
    return { ok: true, value: cache };
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
}

export function loadPassportCache(userId: string): StorageResult<PassportCache> {
  const read = readStorage(passportKey(userId));
  if (!read.ok) return read;
  return decodeCache(read.value.raw, userId);
}

export function writePassportCache(cache: PassportCache): StorageResult<PassportCache> {
  const key = passportKey(cache.userId);
  const read = readStorage(key);
  if (!read.ok) return read;
  let merged: PassportCache;
  try {
    const incoming = parsePassportCache(cache);
    const previous = decodeCache(read.value.raw, cache.userId);
    merged = mergePassportCaches(
      previous.ok ? previous.value : emptyPassportCache(cache.userId),
      incoming,
    );
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
  try {
    read.value.storage.setItem(key, JSON.stringify(merged));
    return { ok: true, value: merged };
  } catch {
    return { ok: false, reason: 'write-failed' };
  }
}

function unboundCache(pending: PendingStamp[]): PassportCache {
  return { ...emptyPassportCache(UNBOUND_OWNER), pending };
}

function decodeUnbound(raw: string | null): StorageResult<PendingStamp[]> {
  if (raw === null) return { ok: true, value: [] };
  try {
    const data: unknown = JSON.parse(raw);
    if (
      typeof data !== 'object' ||
      data === null ||
      Array.isArray(data) ||
      Object.keys(data).length !== 2 ||
      !('version' in data) ||
      data.version !== 1 ||
      !('pending' in data)
    ) {
      return { ok: false, reason: 'corrupt' };
    }
    // Validate rows and duplicate keys with the same strict schema as user caches.
    const cache = parsePassportCache({
      ...emptyPassportCache(UNBOUND_OWNER),
      pending: data.pending,
    });
    return { ok: true, value: cache.pending };
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
}

export function loadUnboundStamps(): StorageResult<PendingStamp[]> {
  const read = readStorage(PASSPORT_UNBOUND_KEY);
  if (!read.ok) return read;
  return decodeUnbound(read.value.raw);
}

export function addUnboundStamp(stamp: PendingStamp): StorageResult<PendingStamp[]> {
  // Caller mistakes must surface as ZodError, independently of storage availability.
  const incoming = addPendingStamp(unboundCache([]), parsePendingStamp(stamp));
  const read = readStorage(PASSPORT_UNBOUND_KEY);
  if (!read.ok) return read;
  const previous = decodeUnbound(read.value.raw);
  const pending = mergePassportCaches(
    unboundCache(previous.ok ? previous.value : []),
    incoming,
  ).pending;
  try {
    read.value.storage.setItem(PASSPORT_UNBOUND_KEY, JSON.stringify({ version: 1, pending }));
    return { ok: true, value: pending };
  } catch {
    return { ok: false, reason: 'write-failed' };
  }
}

export function bindUnboundStamps(
  userId: string,
): StorageResult<{ cache: PassportCache; moved: number }> {
  const current = loadPassportCache(userId);
  if (!current.ok) return current;
  const unbound = loadUnboundStamps();
  if (!unbound.ok) return unbound;
  if (unbound.value.length === 0) {
    return { ok: true, value: { cache: current.value, moved: 0 } };
  }
  const incoming = { ...emptyPassportCache(userId), pending: unbound.value };
  const written = writePassportCache(mergePassportCaches(current.value, incoming));
  if (!written.ok) return written;

  // Reread only after the user cache is durable; another tab may have queued more stamps.
  const latest = readStorage(PASSPORT_UNBOUND_KEY);
  if (!latest.ok) return latest;
  const queue = decodeUnbound(latest.value.raw);
  if (!queue.ok) return queue;
  const transferred = new Set(unbound.value.map(stampKeyId));
  const remaining = queue.value.filter((stamp) => !transferred.has(stampKeyId(stamp)));
  try {
    if (remaining.length > 0) {
      latest.value.storage.setItem(
        PASSPORT_UNBOUND_KEY,
        JSON.stringify({ version: 1, pending: remaining }),
      );
    } else if (latest.value.raw !== null) {
      latest.value.storage.removeItem(PASSPORT_UNBOUND_KEY);
    }
  } catch {
    // Keep the durable cache: a retry can safely dedupe stamps whose cleanup failed.
    return { ok: false, reason: 'write-failed' };
  }
  const previousKeys = new Set(current.value.pending.map(stampKeyId));
  const moved = written.value.pending.filter(
    (stamp) => !previousKeys.has(stampKeyId(stamp)),
  ).length;
  return { ok: true, value: { cache: written.value, moved } };
}

export function passportStorageKeyKind(
  key: string | null,
): { kind: 'user'; userId: string } | { kind: 'unbound' } | null {
  if (key === PASSPORT_UNBOUND_KEY) return { kind: 'unbound' };
  if (key === null || !key.startsWith(PASSPORT_KEY_PREFIX)) return null;
  const userId = key.slice(PASSPORT_KEY_PREFIX.length);
  try {
    emptyPassportCache(userId);
    return { kind: 'user', userId };
  } catch {
    return null;
  }
}
