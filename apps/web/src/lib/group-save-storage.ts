import { parseGroupSave, serializeGroupSave, type GroupSave } from '@phuot/shared';

export const GROUP_SAVE_KEY = 'phuot-chibi:group-save:v1';

export function loadGroupSave(): ReturnType<typeof parseGroupSave> {
  try {
    return parseGroupSave(
      typeof window === 'undefined' ? null : window.localStorage?.getItem(GROUP_SAVE_KEY),
    );
  } catch {
    // Even reading the localStorage getter can be denied by browser privacy settings.
    return { ok: false, reason: 'empty' };
  }
}

export function writeGroupSave(save: GroupSave): boolean {
  try {
    const storage = typeof window === 'undefined' ? undefined : window.localStorage;
    if (!storage) return false;
    storage.setItem(GROUP_SAVE_KEY, serializeGroupSave(save));
    return true;
  } catch {
    // Denied access or a full quota must not interrupt the ride or delete the previous save.
    return false;
  }
}

export function clearGroupSave(): boolean {
  try {
    const storage = typeof window === 'undefined' ? undefined : window.localStorage;
    if (!storage) return false;
    storage.removeItem(GROUP_SAVE_KEY);
    return true;
  } catch {
    // Storage may become unavailable between loading a trip and clearing its slot.
    return false;
  }
}
