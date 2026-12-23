import { useGameStore } from '../state/game-store';
import { createTandemStore } from './tandem-store';
import { tandemBridge, tandemCtx } from './tandem-runtime';
import { useKeepsakeStore } from '../state/keepsake-store';
import { useCharacterStore } from '../state/character-store';
import { createGroupPhoto, type GroupPhoto, type PhotoSession } from './group-photo';
import { GroupRideSync } from './group-ride-sync';
import { createChatStore } from './chat-store';
import { createHornClient } from './horn-client';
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
        getKeepsakes: () => useKeepsakeStore.getState().worn,
      });
      useKeepsakeStore.subscribe(({ worn }) => {
        void store?.getState().setKeepsakes?.(worn);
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
          void state.setKeepsakes?.(useKeepsakeStore.getState().worn);
        }
        if (
          state.status === 'idle' ||
          state.room?.code !== tandemRoom ||
          state.userId !== tandemUser
        ) {
          tandem?.getState().dispose();
          tandem = undefined;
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

let horn: ReturnType<typeof createHornClient> | undefined;
export function getHornClient(): ReturnType<typeof createHornClient> {
  horn ??= createHornClient(getRoomStore(), {
    now: Date.now,
    randomUUID: () => crypto.randomUUID(),
    hidden: () => document.hidden,
  });
  return horn;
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
    const paired = getTandemStore();
    sync = new GroupRideSync(
      current,
      state.userId,
      undefined,
      paired ? tandemBridge(paired) : undefined,
    );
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

// Room identity owns this singleton; lobby -> started preserves negotiated pairs.
let tandem: ReturnType<typeof createTandemStore> | undefined;
let tandemRoom: string | undefined;
let tandemUser: string | undefined;
export function getTandemStore(): ReturnType<typeof createTandemStore> | undefined {
  const state = getRoomStore()?.getState();
  if (
    !state ||
    (state.status !== 'lobby' && state.status !== 'started') ||
    !state.userId ||
    !state.room
  )
    return;
  if (!tandem) {
    tandemRoom = state.room.code;
    tandemUser = state.userId;
    tandem = createTandemStore({
      me: state.userId,
      room: state,
      now: Date.now,
      newId: () => crypto.randomUUID(),
      setInterval: (cb, ms) => {
        const timer = setInterval(cb, ms);
        return () => clearInterval(timer);
      },
      clearInterval: (cancel) => {
        if (typeof cancel === 'function') cancel();
      },
      getCtx: () => {
        const room = getRoomStore()?.getState();
        const sim = useGameStore.getState()?.session;
        const phase = room?.status === 'started' ? 'riding' : 'lobby';
        if (sim?.group?.code === room?.room?.code && sim) {
          const ctx = tandemCtx(sim, phase);
          // Identity travels only with an owned bike, preserving the legacy context helper.
          return { ...ctx, ...(ctx.share === null ? {} : { bikeId: sim.bikeId }) };
        }
        return { phase, speedMps: 0, busy: false, share: null, pos: null };
      },
    });
  }
  return tandem;
}
