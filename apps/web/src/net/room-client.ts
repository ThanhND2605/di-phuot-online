import { GroupRideSync } from './group-ride-sync';
import { createChatStore } from './chat-store';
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
    if (transport) {
      store = createRoomStore(transport);
      // Dispose even when World is unmounted and no caller polls the accessor.
      store.subscribe((state) => {
        if (state.status === 'idle' || state.room?.code !== syncRoom || state.userId !== syncUser) {
          sync?.dispose();
          sync = undefined;
        }
      });
    }
  }
  return store;
}
export function groupAvailable() {
  return getRoomStore() !== undefined;
}

let chat: ReturnType<typeof createChatStore> | undefined;

export function getChatStore(): ReturnType<typeof createChatStore> | undefined {
  const current = getRoomStore();
  // The chat store clears its history on room changes and keeps its own subscriptions.
  if (current && !chat) {
    chat = createChatStore(current, {
      now: Date.now,
      randomUUID: () => crypto.randomUUID(),
    });
  }
  return chat;
}

let sync: GroupRideSync | undefined;
let syncRoom: string | undefined;
let syncUser: string | undefined;

export function getGroupRideSync(): GroupRideSync | undefined {
  const current = getRoomStore();
  const state = current?.getState();
  if (!current || state?.status !== 'started' || !state.userId || !state.room) return;
  if (!sync) {
    syncRoom = state.room.code;
    syncUser = state.userId;
    sync = new GroupRideSync(current, state.userId);
  }
  return sync;
}
