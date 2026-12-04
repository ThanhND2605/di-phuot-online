import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  AccountTransportError,
  type AccountTransport,
  type AccountSession,
  type AccountErrorKind,
} from '../lib/account-transport';

export interface AccountStoreDeps {
  transport: AccountTransport;
  passport: { setUser(userId: string | null, options?: { bindUnbound?: boolean }): void };
  canSwitchAccount(): boolean;
}
export interface AccountStoreState {
  session: AccountSession | null;
  status: 'loading' | 'ready' | 'busy';
  error: AccountErrorKind | 'locked' | null;
  init(): Promise<void>;
  ensureGuest(): Promise<AccountSession | null>;
  upgrade(email: string, password: string): Promise<boolean>;
  setPassword(password: string): Promise<boolean>;
  signIn(email: string, password: string): Promise<boolean>;
  signOut(): Promise<boolean>;
  dispose(): void;
}
export function createAccountStore(deps: AccountStoreDeps): StoreApi<AccountStoreState> {
  let disposed = false;
  let generation = 0;
  const subscription = { unsubscribe: () => {} };
  let collectingEvents = false;
  let latestEvent: { session: AccountSession | null } | undefined;
  let initialization: Promise<void> | undefined;
  let guest: Promise<AccountSession | null> | undefined;

  const store = createStore<AccountStoreState>((set, get) => {
    const active = (token: number, userId: string | null) =>
      !disposed && token === generation && (get().session?.userId ?? null) === userId;
    const errorKind = (error: unknown): AccountErrorKind =>
      error instanceof AccountTransportError ? error.kind : 'network';
    const accept = (session: AccountSession | null, force = false, bind = false) => {
      const changed = (get().session?.userId ?? null) !== (session?.userId ?? null);
      if (changed) generation++;
      set({ session, status: 'ready', error: null });
      if (disposed) return;
      if (bind) deps.passport.setUser(session?.userId ?? null, { bindUnbound: true });
      else if (changed || force) deps.passport.setUser(session?.userId ?? null);
    };
    const beginEvents = () => {
      collectingEvents = true;
      latestEvent = undefined;
    };
    const finishEvents = (session: AccountSession | null) => {
      collectingEvents = false;
      const event = latestEvent;
      latestEvent = undefined;
      if (event !== undefined && event.session?.userId !== session?.userId) {
        accept(event.session);
        set({ error: 'userChanged' });
        return false;
      }
      return true;
    };
    const failOperation = (error: unknown) => {
      collectingEvents = false;
      const event = latestEvent;
      latestEvent = undefined;
      if (event !== undefined) accept(event.session);
      set({ status: 'ready', error: errorKind(error) });
    };
    const change = async (
      operation: () => Promise<AccountSession | null>,
      switchAccount: boolean,
      keepUser = false,
    ): Promise<boolean> => {
      if (disposed || get().status === 'busy') return false;
      if (switchAccount && !deps.canSwitchAccount()) {
        set({ error: 'locked' });
        return false;
      }
      const token = ++generation;
      const userId = get().session?.userId ?? null;
      set({ status: 'busy', error: null });
      beginEvents();
      try {
        // Credentials live only in this call's closure, never in observable state.
        const session = await operation();
        if (!active(token, userId)) return false;
        if (keepUser && session?.userId !== userId) throw new AccountTransportError('userChanged');
        if (!finishEvents(session)) return false;
        accept(session);
        return true;
      } catch (error) {
        if (active(token, userId)) failOperation(error);
        return false;
      }
    };
    return {
      session: null,
      status: 'loading',
      error: null,
      init: () => {
        if (disposed) return Promise.resolve();
        if (initialization !== undefined) return initialization;
        const token = generation;
        const userId = get().session?.userId ?? null;
        const run = async () => {
          try {
            const session = await deps.transport.currentSession();
            if (active(token, userId)) accept(session, true);
          } catch (error) {
            if (active(token, userId)) set({ status: 'ready', error: errorKind(error) });
          }
        };
        initialization = run();
        return initialization;
      },
      ensureGuest: () => {
        if (disposed) return Promise.resolve(null);
        if (get().session !== null) return Promise.resolve(get().session);
        if (guest !== undefined) return guest;
        if (get().status === 'busy') return Promise.resolve(null);
        const token = ++generation;
        const userId = get().session?.userId ?? null;
        set({ status: 'busy', error: null });
        beginEvents();
        const run = async (): Promise<AccountSession | null> => {
          try {
            const session = await deps.transport.ensureSession();
            if (!active(token, userId)) return null;
            if (!finishEvents(session)) return null;
            // An existing email session can be returned by the transport after a race.
            accept(session, true, session.isAnonymous);
            return session;
          } catch (error) {
            if (active(token, userId)) failOperation(error);
            return null;
          }
        };
        const operation = run().finally(() => {
          if (guest === operation) guest = undefined;
        });
        guest = operation;
        return operation;
      },
      upgrade: (email, password) =>
        change(() => deps.transport.upgrade(email, password), false, true),
      setPassword: (password) => change(() => deps.transport.setPassword(password), false, true),
      signIn: (email, password) => change(() => deps.transport.signIn(email, password), true),
      signOut: () =>
        change(async () => {
          await deps.transport.signOut();
          return null;
        }, true),
      dispose: () => {
        if (disposed) return;
        disposed = true;
        generation++;
        subscription.unsubscribe();
      },
    };
  });
  try {
    subscription.unsubscribe = deps.transport.onSessionChange((session) => {
      if (disposed) return;
      // SDK events may precede the method's response. Reconcile them together so
      // guest creation can bind once, and a later external account change wins.
      if (collectingEvents) {
        latestEvent = { session };
        return;
      }
      const previousId = store.getState().session?.userId ?? null;
      const nextId = session?.userId ?? null;
      if (previousId !== nextId) generation++;
      // Same-owner token refresh updates account details without restarting passport sync.
      store.setState({ session, status: 'ready', error: null });
      if (!disposed && previousId !== nextId) deps.passport.setUser(nextId);
    });
  } catch (error) {
    store.setState({ error: error instanceof AccountTransportError ? error.kind : 'network' });
  }
  return store;
}
