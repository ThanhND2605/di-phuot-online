import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { buildPassportCatalog } from '@phuot/shared';
import { haGiangNetwork } from '@phuot/content';
import * as storage from '../lib/passport-storage';
import { createSupabaseAccountTransport, createSupabasePassportTransport } from '../lib/supabase';
import { AccountTransportError, type AccountSession } from '../lib/account-transport';
import { getRoomStore } from '../net/room-client';
import { useGameStore } from '../state/game-store';
import type { PassportSink } from '../ride/sim-session';
import { createPassportStore } from './passport-store';
import { createAccountStore } from './account-store';
import { createGuestRecovery, watchGuestRecovery } from './guest-recovery';

function createStores() {
  const passport = createPassportStore({
    storage,
    transport: createSupabasePassportTransport(),
    now: () => new Date(),
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (handle) => {
      if (typeof handle === 'number') window.clearTimeout(handle);
    },
    isOnline: () => navigator.onLine,
  });
  const transport = createSupabaseAccountTransport();
  let listener: ((session: AccountSession | null) => void) | undefined;
  let unsubscribe: (() => void) | undefined;
  const account = createAccountStore({
    transport: {
      ...transport,
      // Subscribe only after commit: StrictMode can discard a lazy initializer's result.
      onSessionChange: (callback) => {
        listener = callback;
        return () => {
          unsubscribe?.();
          unsubscribe = undefined;
          listener = undefined;
        };
      },
    },
    passport: { setUser: (userId, options) => passport.getState().setUser(userId, options) },
    canSwitchAccount: () => {
      const session = useGameStore.getState()?.session;
      const room = getRoomStore();
      // Recheck at the operation boundary; a rendered button may already be stale.
      return session?.preparing === true && (!room || room.getState().status === 'idle');
    },
  });
  const recover = createGuestRecovery({ account, passport, isOnline: () => navigator.onLine });
  let mounts = 0;
  let initialized = false;
  return {
    passport,
    account,
    recover,
    catalog: buildPassportCatalog(haGiangNetwork),
    mount() {
      mounts++;
      try {
        if (!unsubscribe && listener) unsubscribe = transport.onSessionChange(listener);
      } catch (error) {
        account.setState({
          error: error instanceof AccountTransportError ? error.kind : 'network',
        });
      }
      if (!initialized) {
        initialized = true;
        void account.getState().init();
      }
      return () => {
        unsubscribe?.();
        unsubscribe = undefined;
        mounts--;
        // React replays effects synchronously in StrictMode. Dispose only on a real unmount.
        queueMicrotask(() => {
          if (mounts !== 0) return;
          account.getState().dispose();
          passport.getState().dispose();
        });
      };
    },
  };
}

type PassportContextValue = Pick<
  ReturnType<typeof createStores>,
  'passport' | 'account' | 'catalog' | 'recover'
> & {
  sink: PassportSink;
};
const PassportContext = createContext<PassportContextValue | null>(null);

export function PassportProvider({ children }: { children: ReactNode }) {
  const [stores] = useState(createStores);
  const sink = useMemo<PassportSink>(
    () => ({ recordArrival: (key) => stores.passport.getState().recordArrival(key) }),
    [stores],
  );
  const value = useMemo(() => ({ ...stores, sink }), [stores, sink]);
  useEffect(() => {
    const unsubscribeRecovery = watchGuestRecovery(stores.account, stores.recover);
    const unmount = stores.mount();
    const online = () => {
      stores.passport.getState().setOnline(navigator.onLine);
      void stores.recover();
    };
    const storageChanged = (event: StorageEvent) =>
      stores.passport.getState().handleStorageKey(event.key);
    const visible = () => {
      if (document.visibilityState === 'visible') {
        void stores.passport.getState().refresh();
        void stores.recover();
      }
    };
    window.addEventListener('online', online);
    window.addEventListener('offline', online);
    window.addEventListener('storage', storageChanged);
    document.addEventListener('visibilitychange', visible);
    // Resample after commit in case connectivity changed during rendering.
    online();
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', online);
      window.removeEventListener('storage', storageChanged);
      document.removeEventListener('visibilitychange', visible);
      unsubscribeRecovery();
      unmount();
    };
  }, [stores]);
  return <PassportContext.Provider value={value}>{children}</PassportContext.Provider>;
}

export function usePassport() {
  const value = useContext(PassportContext);
  if (!value) throw new Error('usePassport requires PassportProvider');
  return value;
}
