import { createRoomStore } from './room-store';
import { createLocalRoomTransport } from './room-transport';
import { createSupabaseRoomTransport, isSupabaseConfigured } from '../lib/supabase';

let selected = false;
let store: ReturnType<typeof createRoomStore> | undefined;
export function getRoomStore() {
  if (!selected) {
    selected = true;
    const transport =
      new URLSearchParams(window.location.search).get('net') === 'local'
        ? createLocalRoomTransport()
        : isSupabaseConfigured()
          ? createSupabaseRoomTransport()
          : undefined;
    if (transport) store = createRoomStore(transport);
  }
  return store;
}
export function groupAvailable() {
  return getRoomStore() !== undefined;
}
