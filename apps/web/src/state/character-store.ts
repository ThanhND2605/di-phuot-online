import { create } from 'zustand';
import { DEFAULT_CHARACTER_LOOK, parseCharacterLook, type CharacterLook } from '@phuot/shared';

export const CHARACTER_STORAGE_KEY = 'phuot.character.v1';

function readLook(): { look: CharacterLook; hasLocalChoice: boolean } {
  try {
    const stored = window.localStorage.getItem(CHARACTER_STORAGE_KEY);
    const look = stored ? parseCharacterLook(JSON.parse(stored)) : null;
    return { look: look ?? { ...DEFAULT_CHARACTER_LOOK }, hasLocalChoice: Boolean(look) };
  } catch {
    // Privacy settings and corrupt data must not prevent preparation from opening.
    return { look: { ...DEFAULT_CHARACTER_LOOK }, hasLocalChoice: false };
  }
}

export const useCharacterStore = create<{
  look: CharacterLook;
  hasLocalChoice: boolean;
  setLook(look: CharacterLook): void;
}>((set) => ({
  ...readLook(),
  setLook: (value) => {
    const look = parseCharacterLook(value) ?? { ...DEFAULT_CHARACTER_LOOK };
    try {
      window.localStorage.setItem(CHARACTER_STORAGE_KEY, JSON.stringify(look));
    } catch {
      // The current choice remains usable even when the browser cannot persist it.
    }
    set({ look, hasLocalChoice: true });
  },
}));
