import { useSyncExternalStore } from 'react';

// Menu and keyboard share visibility without coupling playback to pin preferences.
let open = false;
const listeners = new Set<() => void>();
export function setMusicOpen(value: boolean) {
  open = value;
  listeners.forEach((listener) => listener());
}
export function toggleMusicOpen() {
  setMusicOpen(!open);
}
const snapshot = () => open;
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function useMusicOpen() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
