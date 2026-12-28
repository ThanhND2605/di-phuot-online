import { parsePrepChoice, type PrepChoice } from '@phuot/shared';

export const PREP_CHOICE_KEY = 'phuot-chibi:prep:v1';

export function loadPrepChoice(): PrepChoice | null {
  try {
    const raw =
      typeof window === 'undefined' ? null : window.localStorage?.getItem(PREP_CHOICE_KEY);
    return raw ? parsePrepChoice(JSON.parse(raw)) : null;
  } catch {
    // Storage access itself can be denied, and what it holds may not be JSON.
    return null;
  }
}

export function savePrepChoice(choice: PrepChoice): boolean {
  try {
    const storage = typeof window === 'undefined' ? undefined : window.localStorage;
    if (!storage) return false;
    storage.setItem(PREP_CHOICE_KEY, JSON.stringify(choice));
    return true;
  } catch {
    return false;
  }
}
