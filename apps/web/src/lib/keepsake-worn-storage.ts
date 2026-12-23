import { parseKeepsakeCollection } from '@phuot/shared';
import type { StorageResult } from './passport-storage';

export const WORN_KEEPSAKES_KEY = 'phuot-chibi:worn:v1';

function readStorage(): StorageResult<{ storage: Storage; raw: string | null }> {
  try {
    const storage = typeof window === 'undefined' ? undefined : window.localStorage;
    if (!storage) return { ok: false, reason: 'unavailable' };
    return { ok: true, value: { storage, raw: storage.getItem(WORN_KEEPSAKES_KEY) } };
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

export function loadWornKeepsakes(): StorageResult<string[]> {
  const read = readStorage();
  return read.ok ? decode(read.value.raw) : read;
}

export function saveWornKeepsakes(ids: readonly string[]): StorageResult<string[]> {
  const incoming = parseKeepsakeCollection({ version: 1, ids: [...ids] });
  const read = readStorage();
  if (!read.ok) return read;
  try {
    read.value.storage.setItem(WORN_KEEPSAKES_KEY, JSON.stringify(incoming));
    return { ok: true, value: incoming.ids };
  } catch {
    return { ok: false, reason: 'write-failed' };
  }
}
