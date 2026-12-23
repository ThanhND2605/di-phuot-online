import { create } from 'zustand';
interface KeepsakeState {
  owned: string[];
  worn: string[];
  wear(id: string): void;
  takeOff(id: string): void;
  earned(ids: readonly string[]): void;
  refresh(): void;
}
function unimplemented(): never {
  throw new Error('not implemented');
}
export const useKeepsakeStore = create<KeepsakeState>(() => ({
  owned: [],
  worn: [],
  wear: unimplemented,
  takeOff: unimplemented,
  earned: unimplemented,
  refresh: unimplemented,
}));
