import { parseKeepsakeCollection } from '@phuot/shared';
import type { StorageResult } from './passport-storage';

export const KEEPSAKES_KEY = 'phuot-chibi:keepsakes:v1';

function readStorage(): StorageResult<{ storage: Storage; raw: string | null }> {
  try {
    const storage = typeof window === 'undefined' ? undefined : window.localStorage;
    if (!storage) return { ok: false, reason: 'unavailable' };
    return { ok: true, value: { storage, raw: storage.getItem(KEEPSAKES_KEY) } };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

function decode(raw: string | null): StorageResult<string[]> {
  try {
    return {
      ok: true,
      value: raw === null ? [] : parseKeepsakeCollection(JSON.parse(raw)).ids,
    };
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
}

export function loadKeepsakes(): StorageResult<string[]> {
  const read = readStorage();
  return read.ok ? decode(read.value.raw) : read;
}

export function addKeepsakes(ids: readonly string[]): StorageResult<string[]> {
  const incoming = parseKeepsakeCollection({ version: 1, ids: [...new Set(ids)] });
  const read = readStorage();
  if (!read.ok) return read;
  const previous = decode(read.value.raw);
  const merged = [...new Set([...(previous.ok ? previous.value : []), ...incoming.ids])];
  try {
    read.value.storage.setItem(KEEPSAKES_KEY, JSON.stringify({ version: 1, ids: merged }));
    return { ok: true, value: merged };
  } catch {
    return { ok: false, reason: 'write-failed' };
  }
}
