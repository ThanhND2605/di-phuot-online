import type { StoreApi } from 'zustand/vanilla';
import type { ChatStoreState } from '../net/chat-store';

const focusInputs = new WeakMap<StoreApi<ChatStoreState>, Set<() => void>>();

export function registerChatFocus(store: StoreApi<ChatStoreState>, focus: () => void): () => void {
  const callbacks = focusInputs.get(store) ?? new Set<() => void>();
  callbacks.add(focus);
  focusInputs.set(store, callbacks);
  return () => {
    callbacks.delete(focus);
    if (!callbacks.size) focusInputs.delete(store);
  };
}

/** Focus mounted inputs too when chat was already open. */
export function openChat(store: StoreApi<ChatStoreState>): void {
  store.getState().setOpen(true);
  focusInputs.get(store)?.forEach((focus) => focus());
}
