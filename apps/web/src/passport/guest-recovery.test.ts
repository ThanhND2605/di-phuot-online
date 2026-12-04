import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import {
  addPendingStamp,
  mergePassportCaches,
  stampKeyId,
  type ConfirmedStamp,
  type PassportCache,
  type PendingStamp,
} from '@phuot/shared';
import {
  AccountTransportError,
  type AccountSession,
  type AccountTransport,
} from '../lib/account-transport';
import { emptyPassportCache, type StorageResult } from '../lib/passport-storage';
import type { PassportTransport } from '../lib/passport-transport';
import { createAccountStore, type AccountStoreState } from './account-store';
import {
  createPassportStore,
  type PassportStorage,
  type PassportStoreState,
} from './passport-store';
import { createGuestRecovery, watchGuestRecovery } from './guest-recovery';

const GUEST: AccountSession = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: null,
  isAnonymous: true,
};
const EMAIL: AccountSession = {
  userId: '22222222-2222-4222-8222-222222222222',
  email: 'player@example.com',
  isAnonymous: false,
};
const X: PendingStamp = {
  networkId: 'ha-giang',
  segmentId: 'ha-giang',
  stopId: 'tp-ha-giang',
  visitedAt: '2026-12-04T03:00:00.000Z',
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function stubHarness() {
  const ensureGuest = vi.fn<AccountStoreState['ensureGuest']>().mockResolvedValue(GUEST);
  const account = createStore<Pick<AccountStoreState, 'session' | 'status' | 'ensureGuest'>>(
    () => ({ session: null, status: 'ready', ensureGuest }),
  );
  const passport = createStore<Pick<PassportStoreState, 'userId' | 'unbound'>>(() => ({
    userId: null,
    unbound: [X],
  }));
  const isOnline = vi.fn(() => true);
  const recover = createGuestRecovery({ account, passport, isOnline });
  return { account, passport, isOnline, ensureGuest, recover };
}

describe('guest recovery guards and single flight', () => {
  it.each(['offline', 'session', 'loading', 'busy', 'userId', 'empty'] as const)(
    'does not create a guest when blocked by %s',
    async (condition) => {
      const h = stubHarness();
      switch (condition) {
        case 'offline':
          h.isOnline.mockReturnValue(false);
          break;
        case 'session':
          h.account.setState({ session: EMAIL });
          break;
        case 'loading':
        case 'busy':
          h.account.setState({ status: condition });
          break;
        case 'userId':
          h.passport.setState({ userId: GUEST.userId });
          break;
        case 'empty':
          h.passport.setState({ unbound: [] });
          break;
      }
      expect(await h.recover()).toBe(false);
      expect(h.ensureGuest).not.toHaveBeenCalled();
    },
  );

  it('calls ensureGuest once and returns true when all conditions hold', async () => {
    const h = stubHarness();
    expect(await h.recover()).toBe(true);
    expect(h.ensureGuest).toHaveBeenCalledExactlyOnceWith();
  });

  it('shares the same promise even after ensureGuest marks the account busy', async () => {
    const h = stubHarness();
    const response = deferred<AccountSession | null>();
    h.ensureGuest.mockImplementation(() => {
      h.account.setState({ status: 'busy' });
      return response.promise;
    });
    const first = h.recover();
    const second = h.recover();
    expect(first).toBe(second);
    expect(h.ensureGuest).toHaveBeenCalledTimes(1);
    response.resolve(GUEST);
    expect(await Promise.all([first, second])).toEqual([true, true]);
  });

  it('swallows a network rejection and allows a later recovery attempt', async () => {
    const h = stubHarness();
    const response = deferred<AccountSession | null>();
    h.ensureGuest.mockReturnValueOnce(response.promise);
    const recovery = h.recover();
    const error = new AccountTransportError('network');
    response.reject(error);
    await expect(response.promise).rejects.toBeInstanceOf(AccountTransportError);
    await expect(response.promise).rejects.toHaveProperty('kind', 'network');
    await expect(recovery).resolves.toBe(false);
    expect(await h.recover()).toBe(true);
    expect(h.ensureGuest).toHaveBeenCalledTimes(2);
  });

  it('returns false for a null session and releases the shared promise', async () => {
    const h = stubHarness();
    h.ensureGuest.mockResolvedValueOnce(null);
    expect(await h.recover()).toBe(false);
    expect(h.ensureGuest).toHaveBeenCalledTimes(1);
    expect(await h.recover()).toBe(true);
    expect(h.ensureGuest).toHaveBeenCalledTimes(2);
  });
});

function memoryStorage() {
  const caches = new Map<string, PassportCache>();
  let unbound: PendingStamp[] = [X];
  const storage: PassportStorage = {
    loadPassportCache: (id) => ({
      ok: true,
      value: structuredClone(caches.get(id) ?? emptyPassportCache(id)),
    }),
    writePassportCache: (cache): StorageResult<PassportCache> => {
      const value = mergePassportCaches(
        caches.get(cache.userId) ?? emptyPassportCache(cache.userId),
        cache,
      );
      caches.set(cache.userId, structuredClone(value));
      return { ok: true, value };
    },
    loadUnboundStamps: () => ({ ok: true, value: structuredClone(unbound) }),
    addUnboundStamp: (stamp) => {
      if (!unbound.some((row) => stampKeyId(row) === stampKeyId(stamp))) unbound.push(stamp);
      return { ok: true, value: structuredClone(unbound) };
    },
    bindUnboundStamps: vi.fn((id): ReturnType<PassportStorage['bindUnboundStamps']> => {
      let cache = caches.get(id) ?? emptyPassportCache(id);
      for (const stamp of unbound) cache = addPendingStamp(cache, stamp);
      const written = storage.writePassportCache(cache);
      if (!written.ok) return written;
      const moved = unbound.length;
      unbound = [];
      return { ok: true, value: { cache: written.value, moved } };
    }),
  };
  return { storage, caches };
}

function integrationHarness(session: AccountSession) {
  const memory = memoryStorage();
  let online = false;
  const isOnline = () => online;
  const send = deferred<ConfirmedStamp[]>();
  const transport = {
    fetchStamps: vi.fn<PassportTransport['fetchStamps']>().mockResolvedValue([]),
    sendStamps: vi.fn<PassportTransport['sendStamps']>().mockReturnValue(send.promise),
  } satisfies PassportTransport;
  const passport = createPassportStore({
    storage: memory.storage,
    transport,
    now: () => new Date(X.visitedAt),
    isOnline,
    setTimeout: vi.fn(),
    clearTimeout: vi.fn(),
  });
  const accountTransport = {
    currentSession: vi
      .fn<AccountTransport['currentSession']>()
      .mockRejectedValue(new AccountTransportError('network')),
    ensureSession: vi.fn<AccountTransport['ensureSession']>().mockResolvedValue(session),
    upgrade: vi
      .fn<AccountTransport['upgrade']>()
      .mockRejectedValue(new AccountTransportError('unknown')),
    setPassword: vi
      .fn<AccountTransport['setPassword']>()
      .mockRejectedValue(new AccountTransportError('unknown')),
    signIn: vi
      .fn<AccountTransport['signIn']>()
      .mockRejectedValue(new AccountTransportError('unknown')),
    signOut: vi.fn<AccountTransport['signOut']>().mockResolvedValue(undefined),
    onSessionChange: vi.fn<AccountTransport['onSessionChange']>(() => () => {}),
  } satisfies AccountTransport;
  const account = createAccountStore({
    transport: accountTransport,
    passport: { setUser: (id, options) => passport.getState().setUser(id, options) },
    canSwitchAccount: () => true,
  });
  const recover = createGuestRecovery({ account, passport, isOnline });
  return {
    ...memory,
    passport,
    account,
    transport,
    accountTransport,
    send,
    recover,
    reconnect: () => {
      online = true;
      passport.getState().setOnline(true);
    },
    dispose: () => {
      account.getState().dispose();
      passport.getState().dispose();
    },
  };
}

// Drain the refresh -> sync continuations without timers or wall-clock sleeps.
async function settle() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

describe('guest recovery with account and passport stores', () => {
  it('recovers after network init failure, binds X to the new guest and sends it online', async () => {
    const h = integrationHarness(GUEST);
    try {
      await h.account.getState().init();
      expect(h.account.getState()).toMatchObject({
        session: null,
        status: 'ready',
        error: 'network',
      });
      expect(h.accountTransport.currentSession).toHaveBeenCalledTimes(1);
      expect(h.passport.getState()).toMatchObject({ userId: null, unbound: [X] });
      expect(await h.recover()).toBe(false);
      expect(h.accountTransport.ensureSession).not.toHaveBeenCalled();
      h.reconnect();
      expect(await h.recover()).toBe(true);
      expect(h.accountTransport.ensureSession).toHaveBeenCalledTimes(1);
      expect(h.account.getState().session).toEqual(GUEST);
      expect(h.passport.getState()).toMatchObject({
        userId: GUEST.userId,
        unbound: [],
        pending: [X],
      });
      expect(h.storage.bindUnboundStamps).toHaveBeenCalledExactlyOnceWith(GUEST.userId);
      expect(h.storage.loadUnboundStamps()).toEqual({ ok: true, value: [] });
      expect(h.caches.get(GUEST.userId)?.pending).toEqual([X]);
      await settle();
      expect(h.transport.sendStamps).toHaveBeenCalledExactlyOnceWith(GUEST.userId, [X]);
      const canonical = { ...X, createdAt: '2026-12-04T03:01:00.000Z' };
      h.send.resolve([canonical]);
      await settle();
      expect(h.passport.getState()).toMatchObject({ pending: [], confirmed: [canonical] });
    } finally {
      h.dispose();
    }
  });

  it('leaves X unbound when ensureSession returns an existing email session', async () => {
    const h = integrationHarness(EMAIL);
    try {
      await h.account.getState().init();
      expect(h.account.getState().error).toBe('network');
      h.reconnect();
      expect(await h.recover()).toBe(true);
      expect(h.accountTransport.ensureSession).toHaveBeenCalledTimes(1);
      expect(h.account.getState().session).toEqual(EMAIL);
      await settle();
      expect(h.passport.getState()).toMatchObject({
        userId: EMAIL.userId,
        unbound: [X],
        pending: [],
        confirmed: [],
      });
      expect(h.storage.bindUnboundStamps).not.toHaveBeenCalled();
      expect(h.storage.loadUnboundStamps()).toEqual({ ok: true, value: [X] });
      expect(h.caches.get(EMAIL.userId)?.pending).toEqual([]);
      expect(h.transport.sendStamps).not.toHaveBeenCalled();
    } finally {
      h.dispose();
    }
  });
});

describe('guest recovery ready watcher', () => {
  it.each([null, EMAIL])(
    'retries recovery after deferred init with session %s',
    async (session) => {
      const h = integrationHarness(GUEST);
      const current = deferred<AccountSession | null>();
      h.accountTransport.currentSession.mockReturnValue(current.promise);
      const unsubscribe = watchGuestRecovery(h.account, h.recover);
      try {
        h.reconnect();
        const init = h.account.getState().init();
        expect(await h.recover()).toBe(false);
        expect(h.accountTransport.ensureSession).not.toHaveBeenCalled();
        current.resolve(session);
        await init;
        await settle();
        if (session === null) {
          expect(h.accountTransport.ensureSession).toHaveBeenCalledTimes(1);
          expect(h.passport.getState()).toMatchObject({ userId: GUEST.userId, pending: [X] });
        } else {
          expect(h.accountTransport.ensureSession).not.toHaveBeenCalled();
          expect(h.account.getState().session).toEqual(EMAIL);
        }
      } finally {
        unsubscribe();
        h.dispose();
      }
    },
  );

  it('does not create a guest after busy when unbound is empty', async () => {
    const h = integrationHarness(GUEST);
    const unsubscribe = watchGuestRecovery(h.account, h.recover);
    try {
      h.reconnect();
      h.passport.setState({ unbound: [] });
      h.account.setState({ status: 'busy' });
      h.account.setState({ status: 'ready' });
      await settle();
      expect(h.accountTransport.ensureSession).not.toHaveBeenCalled();
    } finally {
      unsubscribe();
      h.dispose();
    }
  });

  it('does not recover after unsubscribe', () => {
    const h = stubHarness();
    const recover = vi.fn(h.recover);
    const unsubscribe = watchGuestRecovery(h.account, recover);
    h.account.setState({ status: 'busy' });
    unsubscribe();
    h.account.setState({ status: 'ready' });
    expect(recover).not.toHaveBeenCalled();
  });
});
