import { useCharacterStore } from '../state/character-store';
import { createGroupPhoto, type GroupPhoto, type PhotoSession } from './group-photo';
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
      store = createRoomStore(transport, Date.now, undefined, {
        getLook: () => useCharacterStore.getState().look,
      });
      // Preparation can finish after the room has already started.
      useCharacterStore.subscribe(({ look }) => {
        void store?.getState().setLook?.(look);
      });
      // Dispose even when World is unmounted and no caller polls the accessor.
      store.subscribe((state, previous) => {
        if (
          state.status !== previous.status &&
          (state.status === 'lobby' || state.status === 'started')
        ) {
          void state.setLook?.(useCharacterStore.getState().look);
        }
        if (state.status === 'idle' || state.room?.code !== syncRoom || state.userId !== syncUser) {
          sync?.dispose();
          sync = undefined;
        }
        if (
          state.status === 'idle' ||
          state.room?.code !== photoRoom ||
          state.userId !== photoUser
        ) {
          groupPhoto?.dispose();
          groupPhoto = undefined;
          photoSession = undefined;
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

let groupPhoto: GroupPhoto | undefined;
let photoSession: PhotoSession | undefined;
let photoRoom: string | undefined;
let photoUser: string | undefined;

export function getGroupPhoto(session: PhotoSession): GroupPhoto | undefined {
  const current = getRoomStore();
  const state = current?.getState();
  if (!current || state?.status !== 'started' || !state.userId || !state.room) return;
  // A remounted World must not leave the controller reading a disposed ride session.
  if (photoSession !== session) {
    groupPhoto?.dispose();
    groupPhoto = undefined;
  }
  if (!groupPhoto) {
    photoRoom = state.room.code;
    photoUser = state.userId;
    photoSession = session;
    groupPhoto = createGroupPhoto(current, session, {
      now: Date.now,
      randomUUID: () => crypto.randomUUID(),
      syncFriends: () => getGroupRideSync()?.friends() ?? [],
    });
  }
  return groupPhoto;
}

// HUD must reuse World's adapter; getGroupPhoto with another session would dispose it.
export function currentGroupPhoto():
  | Pick<GroupPhoto, 'getState' | 'open' | 'shoot' | 'cancel' | 'setReady' | 'poseLocked'>
  | undefined {
  return groupPhoto;
}
