import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  ChatMessageSchema,
  normalizeChatText,
  appendChat,
  canSendChat,
  CHAT_RATE_WINDOW_MS,
  type ChatEntry,
} from '@phuot/shared';
import type { RoomStoreState, RoomSignalActions } from './room-store';

export type SignalRoomState = Pick<RoomStoreState, 'status' | 'userId' | 'room' | 'members'> &
  RoomSignalActions;
export type SignalRoomStore = Pick<StoreApi<SignalRoomState>, 'getState' | 'subscribe'>;
export type ChatSendResult = 'empty' | 'rateLimited' | 'sent' | 'failed';
export type ChatStoreEntry = ChatEntry & { failed?: boolean };
export interface ChatStoreState {
  messages: ChatStoreEntry[];
  unread: number;
  open: boolean;
  send(text: string): Promise<ChatSendResult>;
  setOpen(open: boolean): void;
  dispose(): void;
}

export function createChatStore(
  roomStore: SignalRoomStore,
  deps: { now(): number; randomUUID(): string },
): StoreApi<ChatStoreState> {
  let disposed = false;
  let generation = 0;
  let sentAt: number[] = [];
  const store = createStore<ChatStoreState>((set, get) => ({
    messages: [],
    unread: 0,
    open: false,
    setOpen: (open) => {
      if (!disposed && (get().open !== open || (open && get().unread !== 0))) {
        set({ open, ...(open ? { unread: 0 } : {}) });
      }
    },
    send: async (raw) => {
      const text = normalizeChatText(raw);
      if (text === null) return 'empty';
      if (disposed) return 'failed';
      const atMs = deps.now();
      if (!canSendChat(sentAt, atMs)) return 'rateLimited';
      const room = roomStore.getState();
      const member = room.members.find(({ userId }) => userId === room.userId);
      if (!member || (room.status !== 'lobby' && room.status !== 'started')) return 'failed';
      const message = { id: deps.randomUUID(), userId: member.userId, text };
      // Reserve the budget before awaiting transport so concurrent sends share the limit.
      sentAt = [...sentAt.filter((at) => at > atMs - CHAT_RATE_WINDOW_MS), atMs];
      const token = generation;
      set({
        messages: [
          ...appendChat(get().messages, {
            ...message,
            nickname: member.nickname,
            atMs,
            self: true,
          }),
        ],
      });
      let sent = false;
      try {
        sent = await room.sendSignal('chat', message);
      } catch {
        // Preserve the optimistic message so the caller can show a delivery failure.
      }
      if (!sent && !disposed && token === generation) {
        set({
          messages: get().messages.map((entry) =>
            entry.id === message.id ? { ...entry, failed: true } : entry,
          ),
        });
      }
      return sent ? 'sent' : 'failed';
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      generation++;
      offSignal();
      offRoom();
    },
  }));
  const offSignal = roomStore.getState().onSignal((kind, data) => {
    if (disposed || kind !== 'chat') return;
    const parsed = ChatMessageSchema.safeParse(data);
    if (!parsed.success) return;
    const room = roomStore.getState();
    if (room.status !== 'lobby' && room.status !== 'started') return;
    const member = room.members.find(({ userId }) => userId === parsed.data.userId);
    const state = store.getState();
    if (!member || state.messages.some(({ id }) => id === parsed.data.id)) return;
    const self = parsed.data.userId === room.userId;
    store.setState({
      messages: [
        ...appendChat(state.messages, {
          ...parsed.data,
          nickname: member.nickname,
          atMs: deps.now(),
          self,
        }),
      ],
      unread: state.unread + (!state.open && !self ? 1 : 0),
    });
  });
  const offRoom = roomStore.subscribe((room, previous) => {
    if (disposed) return;
    if (
      room.status === 'idle' ||
      room.room?.code !== previous.room?.code ||
      room.userId !== previous.userId
    ) {
      generation++;
      sentAt = [];
      const state = store.getState();
      if (state.messages.length || state.unread) store.setState({ messages: [], unread: 0 });
    }
  });
  return store;
}
