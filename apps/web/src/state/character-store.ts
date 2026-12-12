import { create } from 'zustand';
import { DEFAULT_CHARACTER_LOOK, parseCharacterLook, type CharacterLook } from '@phuot/shared';

export const CHARACTER_STORAGE_KEY = 'phuot.character.v1';

function readLook(): CharacterLook {
  try {
    const stored = window.localStorage.getItem(CHARACTER_STORAGE_KEY);
    return (stored && parseCharacterLook(JSON.parse(stored))) || { ...DEFAULT_CHARACTER_LOOK };
  } catch {
    // Privacy settings and corrupt data must not prevent preparation from opening.
    return { ...DEFAULT_CHARACTER_LOOK };
  }
}

export const useCharacterStore = create<{
  look: CharacterLook;
  setLook(look: CharacterLook): void;
}>((set) => ({
  look: readLook(),
  setLook: (value) => {
    const look = parseCharacterLook(value) ?? { ...DEFAULT_CHARACTER_LOOK };
    try {
      window.localStorage.setItem(CHARACTER_STORAGE_KEY, JSON.stringify(look));
    } catch {
      // The current choice remains usable even when the browser cannot persist it.
    }
    set({ look });
  },
}));
