import { allKeepsakes } from '@phuot/content';
import { reconcileWorn, wearKeepsake, takeOffKeepsake, autoWearKeepsakes } from '@phuot/shared';
import { loadKeepsakes } from '../lib/keepsake-storage';
import { loadWornKeepsakes, saveWornKeepsakes } from '../lib/keepsake-worn-storage';
import { create } from 'zustand';
interface KeepsakeState {
  owned: string[];
  worn: string[];
  wear(id: string): void;
  takeOff(id: string): void;
  earned(ids: readonly string[]): void;
  refresh(): void;
}
function readOwned(): string[] {
  const result = loadKeepsakes();
  return result.ok ? result.value : [];
}
function readState() {
  const owned = readOwned();
  const result = loadWornKeepsakes();
  return { owned, worn: reconcileWorn(result.ok ? result.value : [], owned, allKeepsakes) };
}
export const useKeepsakeStore = create<KeepsakeState>((set, get) => {
  const select = (worn: string[]) => {
    saveWornKeepsakes(worn);
    // Storage failure must not discard the rider's current choice.
    set({ worn });
  };
  return {
    ...readState(),
    wear: (id) => {
      if (get().owned.includes(id)) select(wearKeepsake(get().worn, id, allKeepsakes));
    },
    takeOff: (id) => select(takeOffKeepsake(get().worn, id)),
    earned: (ids) => {
      const owned = readOwned();
      set({ owned });
      select(
        autoWearKeepsakes(
          reconcileWorn(get().worn, owned, allKeepsakes),
          ids.filter((id) => owned.includes(id)),
          allKeepsakes,
        ),
      );
    },
    refresh: () => set(readState()),
  };
});
