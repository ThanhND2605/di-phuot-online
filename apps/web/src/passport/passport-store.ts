import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  addPendingStamp,
  confirmStamps,
  mergePassportCaches,
  stampKeyId,
  type ConfirmedStamp,
  type PendingStamp,
  type StampKey,
  type PassportCache,
} from '@phuot/shared';
import {
  PassportTransportError,
  type PassportFailureKind,
  type PassportTransport,
} from '../lib/passport-transport';
import { emptyPassportCache, passportStorageKeyKind } from '../lib/passport-storage';
import type {
  loadPassportCache,
  writePassportCache,
  loadUnboundStamps,
  addUnboundStamp,
  bindUnboundStamps,
  StorageFailure,
} from '../lib/passport-storage';

export const PASSPORT_RETRY_DELAYS_MS = [2000, 5000, 15000, 30000, 60000] as const;
export type PassportSyncStatus = 'idle' | 'syncing' | 'waiting' | 'error';
export type PassportErrorKind = PassportFailureKind | StorageFailure;
export interface PassportStorage {
  loadPassportCache: typeof loadPassportCache;
  writePassportCache: typeof writePassportCache;
  loadUnboundStamps: typeof loadUnboundStamps;
  addUnboundStamp: typeof addUnboundStamp;
  bindUnboundStamps: typeof bindUnboundStamps;
}
export interface PassportStoreDeps {
  storage: PassportStorage;
  transport: PassportTransport;
  now(): Date;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  isOnline(): boolean;
}
export interface PassportStoreState {
  userId: string | null;
  confirmed: ConfirmedStamp[];
  pending: PendingStamp[];
  unbound: PendingStamp[];
  status: PassportSyncStatus;
  error: PassportErrorKind | null;
  localSaveFailed: boolean;
  setUser(userId: string | null, options?: { bindUnbound?: boolean }): void;
  recordArrival(key: StampKey): void;
  sync(): Promise<void>;
  refresh(): Promise<void>;
  retry(): void;
  handleStorageKey(key: string | null): void;
  setOnline(online: boolean): void;
  dispose(): void;
}
export function createPassportStore(deps: PassportStoreDeps): StoreApi<PassportStoreState> {
  // Keep unsaved rows owned by their original user even across account switches.
  const retained = new Map<string, PassportCache>();
  let disposed = false;
  let generation = 0;
  let online = deps.isOnline();
  let timer: { handle: unknown } | undefined;
  let attempts = 0;
  let sending: Promise<void> | undefined;
  let refreshing: Promise<void> | undefined;
  // The nil owner is only used to reuse shared dedupe for the ownerless RAM queue.
  const unboundOwner = '00000000-0000-0000-0000-000000000000';
  // Account initialization can fail before setUser runs, so restore ownerless stamps here.
  const initialUnbound = deps.storage.loadUnboundStamps();

  return createStore<PassportStoreState>((set, get) => {
    const active = (token: number, userId: string | null) =>
      !disposed && token === generation && get().userId === userId;
    const cancelTimer = () => {
      if (timer !== undefined) deps.clearTimeout(timer.handle);
      timer = undefined;
    };
    const cache = (userId: string): PassportCache => ({
      ...emptyPassportCache(userId),
      confirmed: get().confirmed,
      pending: get().pending,
    });
    const show = (value: PassportCache) =>
      set({ confirmed: value.confirmed, pending: value.pending });
    const save = (value: PassportCache) => {
      // Storage merges other-tab arrivals; always keep RAM if persistence fails.
      show(value);
      const result = deps.storage.writePassportCache(value);
      if (result.ok) {
        show(mergePassportCaches(value, result.value));
        set({ localSaveFailed: false });
      } else {
        set({ localSaveFailed: true, error: result.reason });
      }
    };
    const failed = (error: unknown, token: number, userId: string) => {
      if (!active(token, userId)) return;
      const kind = error instanceof PassportTransportError ? error.kind : 'network';
      const transient = kind === 'network' || kind === 'rateLimited';
      set({ error: kind, status: transient || kind === 'auth' ? 'waiting' : 'error' });
      cancelTimer();
      if (!transient || !online) return;
      const delay =
        PASSPORT_RETRY_DELAYS_MS[Math.min(attempts++, PASSPORT_RETRY_DELAYS_MS.length - 1)];
      const scheduled = { handle: undefined as unknown };
      timer = scheduled;
      scheduled.handle = deps.setTimeout(() => {
        // Also reject callbacks already queued before cancellation in the same generation.
        if (!active(token, userId) || timer !== scheduled) return;
        timer = undefined;
        if (get().pending.length > 0) void get().sync();
        else void get().refresh();
      }, delay ?? 60000);
    };
    const sync = (): Promise<void> => {
      const userId = get().userId;
      if (disposed || userId === null) return Promise.resolve();
      if (sending !== undefined) return sending;
      if (timer !== undefined || get().error === 'auth' || get().status === 'error')
        return Promise.resolve();
      if (!online) {
        if (get().pending.length > 0) set({ status: 'waiting' });
        return Promise.resolve();
      }
      if (get().pending.length === 0) return Promise.resolve();
      const token = generation;
      const run = async () => {
        while (active(token, userId) && online && get().pending.length > 0) {
          const batch = get().pending;
          set({ status: 'syncing' });
          try {
            const rows = await deps.transport.sendStamps(userId, batch);
            if (!active(token, userId)) return;
            save(confirmStamps(cache(userId), rows));
            attempts = 0;
            set({ error: get().localSaveFailed ? get().error : null, status: 'idle' });
            // An incomplete canonical response must not create a tight resend loop.
            const remaining = new Set(get().pending.map(stampKeyId));
            if (batch.some((row) => remaining.has(stampKeyId(row)))) {
              failed(new PassportTransportError('network'), token, userId);
              return;
            }
          } catch (error) {
            failed(error, token, userId);
            return;
          }
        }
        if (active(token, userId) && get().pending.length > 0) set({ status: 'waiting' });
      };
      const operation = run().finally(() => {
        if (active(token, userId) && sending === operation) sending = undefined;
      });
      sending = operation;
      return operation;
    };
    const refresh = (): Promise<void> => {
      const userId = get().userId;
      if (disposed || userId === null || !online) return Promise.resolve();
      if (refreshing !== undefined) return refreshing;
      const token = generation;
      const run = async () => {
        try {
          const rows = await deps.transport.fetchStamps(userId);
          if (!active(token, userId)) return;
          save(confirmStamps(cache(userId), rows));
          attempts = 0;
          cancelTimer();
          set({
            error: get().localSaveFailed ? get().error : null,
            status: sending !== undefined ? 'syncing' : get().pending.length ? 'waiting' : 'idle',
          });
        } catch (error) {
          failed(error, token, userId);
        }
      };
      const operation = run().finally(() => {
        if (active(token, userId) && refreshing === operation) refreshing = undefined;
      });
      refreshing = operation;
      return operation;
    };
    const loadUnbound = () => {
      const result = deps.storage.loadUnboundStamps();
      if (result.ok) {
        set({
          unbound: mergePassportCaches(
            { ...emptyPassportCache(unboundOwner), pending: get().unbound },
            { ...emptyPassportCache(unboundOwner), pending: result.value },
          ).pending,
        });
      } else set({ error: result.reason });
    };
    return {
      userId: null,
      confirmed: [],
      pending: [],
      unbound: initialUnbound.ok ? initialUnbound.value : [],
      status: 'idle',
      error: initialUnbound.ok ? null : initialUnbound.reason,
      localSaveFailed: false,
      setUser: (userId, options) => {
        if (disposed) return;
        // Even selecting the same id invalidates earlier requests and retry callbacks.
        const previousUser = get().userId;
        if (previousUser !== null) retained.set(previousUser, cache(previousUser));
        const token = ++generation;
        cancelTimer();
        sending = undefined;
        refreshing = undefined;
        attempts = 0;
        set({
          userId,
          confirmed: [],
          pending: [],
          status: 'idle',
          error: null,
          localSaveFailed: false,
        });
        if (userId === null) {
          loadUnbound();
          return;
        }
        const loaded = deps.storage.loadPassportCache(userId);
        if (loaded.ok) show(loaded.value);
        else set({ error: loaded.reason });
        const remembered = retained.get(userId);
        if (remembered !== undefined) show(mergePassportCaches(cache(userId), remembered));
        if (options?.bindUnbound) {
          // Opt-in is supplied only by the newly-created guest flow, never sign-in.
          const bound = deps.storage.bindUnboundStamps(userId);
          if (bound.ok) {
            const owned = mergePassportCaches(cache(userId), bound.value.cache);
            const withRam = mergePassportCaches(owned, {
              ...emptyPassportCache(userId),
              pending: get().unbound,
            });
            // Unbound rows whose local write failed still belong to this opted-in guest.
            if (withRam.pending.length !== owned.pending.length) save(withRam);
            else show(owned);
            set({ unbound: [] });
          } else set({ error: bound.reason, localSaveFailed: true });
        }
        if (online) {
          void refresh().then(() => {
            if (active(token, userId)) void sync();
          });
        } else if (get().pending.length) set({ status: 'waiting' });
      },
      recordArrival: (key) => {
        if (disposed) return;
        const state = get();
        const userId = state.userId;
        const current =
          userId === null
            ? { ...emptyPassportCache(unboundOwner), pending: state.unbound }
            : cache(userId);
        const next = addPendingStamp(current, { ...key, visitedAt: deps.now().toISOString() });
        if (next.pending.length === current.pending.length) return;
        if (userId === null) {
          set({ unbound: next.pending });
          const stamp = next.pending[next.pending.length - 1];
          if (stamp === undefined) return;
          const result = deps.storage.addUnboundStamp(stamp);
          if (result.ok) {
            set({
              unbound: mergePassportCaches(next, {
                ...emptyPassportCache(unboundOwner),
                pending: result.value,
              }).pending,
              localSaveFailed: false,
            });
          } else set({ error: result.reason, localSaveFailed: true });
        } else {
          save(next);
          void sync();
        }
      },
      sync,
      refresh,
      retry: () => {
        if (disposed) return;
        cancelTimer();
        attempts = 0;
        set({ error: null, status: 'idle' });
        if (get().pending.length) void sync();
        else void refresh();
      },
      handleStorageKey: (key) => {
        if (disposed) return;
        const kind = passportStorageKeyKind(key);
        if (kind?.kind === 'unbound') {
          loadUnbound();
          return;
        }
        if (kind?.kind !== 'user' || kind.userId !== get().userId) return;
        const result = deps.storage.loadPassportCache(kind.userId);
        if (result.ok) {
          show(mergePassportCaches(cache(kind.userId), result.value));
          void sync();
        } else set({ error: result.reason });
      },
      setOnline: (value) => {
        if (disposed || online === value) return;
        online = value;
        cancelTimer();
        if (!online) {
          if (get().pending.length && sending === undefined) set({ status: 'waiting' });
        } else if (get().pending.length) void sync();
        else void refresh();
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        generation++;
        retained.clear();
        cancelTimer();
      },
    };
  });
}
