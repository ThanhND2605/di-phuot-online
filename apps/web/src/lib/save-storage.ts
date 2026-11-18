import { parseSave, serializeSave, type SaveGame } from '@phuot/shared';

export const SAVE_KEY = 'phuot-chibi:save:v1';

export function loadSave(): ReturnType<typeof parseSave> {
  try {
    return parseSave(typeof window === 'undefined' ? null : window.localStorage?.getItem(SAVE_KEY));
  } catch {
    // Storage access itself can be denied, even before getItem is called.
    return { ok: false, reason: 'empty' };
  }
}

export function writeSave(save: SaveGame): boolean {
  try {
    const storage = typeof window === 'undefined' ? undefined : window.localStorage;
    if (!storage) return false;
    storage.setItem(SAVE_KEY, serializeSave(save));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(): boolean {
  try {
    const storage = typeof window === 'undefined' ? undefined : window.localStorage;
    if (!storage) return false;
    storage.removeItem(SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}
