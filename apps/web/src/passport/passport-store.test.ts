import { describe, expect, it, vi } from 'vitest';
import {
  addPendingStamp,
  mergePassportCaches,
  stampKeyId,
  type ConfirmedStamp,
  type PassportCache,
  type PendingStamp,
  type StampKey,
} from '@phuot/shared';
import {
  emptyPassportCache,
  passportKey,
  PASSPORT_UNBOUND_KEY,
  type StorageFailure,
  type StorageResult,
} from '../lib/passport-storage';
import {
  PassportTransportError,
  type PassportFailureKind,
  type PassportTransport,
} from '../lib/passport-transport';
import {
  createPassportStore,
  PASSPORT_RETRY_DELAYS_MS,
  type PassportStorage,
} from './passport-store';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const NOW = '2026-12-04T03:00:00.000Z';
const key = (stopId = 'tp-ha-giang'): StampKey => ({
  networkId: 'ha-giang',
  segmentId: 'ha-giang',
  stopId,
});
const pending = (stopId?: string): PendingStamp => ({ ...key(stopId), visitedAt: NOW });
const confirmed = (stopId?: string): ConfirmedStamp => ({
  ...pending(stopId),
  createdAt: '2026-12-04T03:01:00.000Z',
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
// Drain only promise continuations; no wall-clock sleeps or global fake timers.
async function settle() {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}
function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Expected a queued operation');
  return value;
}
function memoryStorage() {
  const caches = new Map<string, PassportCache>();
  let unbound: PendingStamp[] = [];
  const faults: { load: StorageFailure | null; write: StorageFailure | null } = {
    load: null,
    write: null,
  };
  const loadPassportCache = vi.fn((id: string): StorageResult<PassportCache> =>
    faults.load
      ? { ok: false, reason: faults.load }
      : { ok: true, value: structuredClone(caches.get(id) ?? emptyPassportCache(id)) },
  );
  const writePassportCache = vi.fn((cache: PassportCache): StorageResult<PassportCache> => {
    if (faults.write) return { ok: false, reason: faults.write };
    const value = mergePassportCaches(
      caches.get(cache.userId) ?? emptyPassportCache(cache.userId),
      cache,
    );
    caches.set(cache.userId, structuredClone(value));
    return { ok: true, value };
  });
  const loadUnboundStamps = vi.fn((): StorageResult<PendingStamp[]> => ({
    ok: true,
    value: structuredClone(unbound),
  }));
  const addUnboundStamp = vi.fn((stamp: PendingStamp): StorageResult<PendingStamp[]> => {
    if (faults.write) return { ok: false, reason: faults.write };
    if (!unbound.some((row) => stampKeyId(row) === stampKeyId(stamp))) unbound.push(stamp);
    return { ok: true, value: structuredClone(unbound) };
  });
  const bindUnboundStamps = vi.fn(
    (id: string): ReturnType<PassportStorage['bindUnboundStamps']> => {
      let cache = caches.get(id) ?? emptyPassportCache(id);
      for (const stamp of unbound) cache = addPendingStamp(cache, stamp);
      const written = writePassportCache(cache);
      if (!written.ok) return written;
      const moved = unbound.length;
      unbound = [];
      return { ok: true, value: { cache: written.value, moved } };
    },
  );
  return {
    caches,
    faults,
    seedUnbound: (rows: PendingStamp[]) => {
      unbound = rows;
    },
    storage: {
      loadPassportCache,
      writePassportCache,
      loadUnboundStamps,
      addUnboundStamp,
      bindUnboundStamps,
    } satisfies PassportStorage,
  };
}
function harness(online = false, memory = memoryStorage()) {
  const sends: ReturnType<typeof deferred<ConfirmedStamp[]>>[] = [];
  const sendStamps = vi.fn<PassportTransport['sendStamps']>(() => {
    const request = deferred<ConfirmedStamp[]>();
    sends.push(request);
    return request.promise;
  });
  const fetchStamps = vi.fn<PassportTransport['fetchStamps']>().mockResolvedValue([]);
  const timers = new Map<unknown, { fn: () => void; ms: number }>();
  const setTimeout = vi.fn((fn: () => void, ms: number): unknown => {
    const handle = {};
    timers.set(handle, { fn, ms });
    return handle;
  });
  const clearTimeout = vi.fn((handle: unknown) => {
    timers.delete(handle);
  });
  const store = createPassportStore({
    storage: memory.storage,
    transport: { sendStamps, fetchStamps },
    now: () => new Date(NOW),
    isOnline: () => online,
    setTimeout,
    clearTimeout,
  });
  const fireTimer = () => {
    expect(timers.size).toBe(1);
    const [handle, timer] = required([...timers.entries()][0]);
    timers.delete(handle);
    timer.fn();
  };
  return {
    ...memory,
    store,
    sendStamps,
    fetchStamps,
    sends,
    timers,
    setTimeout,
    clearTimeout,
    fireTimer,
  };
}
async function active() {
  const h = harness(true);
  h.store.getState().setUser(A);
  await settle();
  return h;
}

describe('passport store acceptance', () => {
  it('loads only A cache, fetches server rows and sends remaining pending', async () => {
    const h = harness(true);
    h.caches.set(A, {
      ...emptyPassportCache(A),
      confirmed: [confirmed()],
      pending: [pending('yen-minh')],
    });
    h.fetchStamps.mockResolvedValue([confirmed()]);
    h.store.getState().setUser(A);
    expect(h.store.getState()).toMatchObject({
      userId: A,
      confirmed: [confirmed()],
      pending: [pending('yen-minh')],
    });
    await settle();
    expect(h.fetchStamps).toHaveBeenCalledWith(A);
    expect(h.sendStamps).toHaveBeenCalledExactlyOnceWith(A, [pending('yen-minh')]);
    required(h.sends[0]).resolve([confirmed(), confirmed('yen-minh')]);
    await settle();
    expect(h.store.getState().pending).toEqual([]);
  });
  it('recovers corrupt cache by refreshing canonical server data', async () => {
    const h = harness();
    h.faults.load = 'corrupt';
    h.store.getState().setUser(A);
    expect(h.store.getState()).toMatchObject({ error: 'corrupt', confirmed: [], pending: [] });
    h.store.getState().setOnline(true);
    await settle();
    h.fetchStamps.mockResolvedValue([confirmed()]);
    await h.store.getState().refresh();
    expect(h.store.getState().confirmed).toEqual([confirmed()]);
    expect(h.caches.get(A)?.confirmed).toEqual([confirmed()]);
  });
  it('clears A before reading B and never exposes A in B', () => {
    const h = harness();
    h.caches.set(A, { ...emptyPassportCache(A), confirmed: [confirmed()] });
    h.caches.set(B, { ...emptyPassportCache(B), pending: [pending('yen-minh')] });
    h.store.getState().setUser(A);
    h.storage.loadPassportCache.mockImplementationOnce((id) => {
      expect(id).toBe(B);
      expect(h.store.getState().confirmed).toEqual([]);
      expect(h.store.getState().pending).toEqual([]);
      return { ok: true, value: required(h.caches.get(B)) };
    });
    h.store.getState().setUser(B);
    expect(h.store.getState()).toMatchObject({
      userId: B,
      confirmed: [],
      pending: [pending('yen-minh')],
    });
  });
  it('records unbound with the injected ISO time without transport', async () => {
    const h = harness(true);
    h.store.getState().recordArrival(key());
    await settle();
    expect(h.storage.addUnboundStamp).toHaveBeenCalledExactlyOnceWith(pending());
    expect(h.store.getState().unbound).toEqual([pending()]);
    expect(h.sendStamps).not.toHaveBeenCalled();
    expect(h.fetchStamps).not.toHaveBeenCalled();
  });
  it('persists pending before sending all pending and accepts canonical timestamps', async () => {
    const h = await active();
    h.store.getState().setOnline(false);
    h.store.getState().recordArrival(key());
    h.store.getState().recordArrival(key('yen-minh'));
    const canonical = { ...confirmed(), visitedAt: '2026-12-03T00:00:00.000Z' };
    const response = deferred<ConfirmedStamp[]>();
    h.sendStamps.mockImplementation((id, stamps) => {
      expect(id).toBe(A);
      expect(h.caches.get(A)?.pending).toEqual(stamps);
      return response.promise;
    });
    h.store.getState().setOnline(true);
    await settle();
    expect(h.sendStamps).toHaveBeenCalledExactlyOnceWith(A, [pending(), pending('yen-minh')]);
    response.resolve([canonical, confirmed('yen-minh')]);
    await settle();
    expect(h.store.getState()).toMatchObject({
      confirmed: [canonical, confirmed('yen-minh')],
      pending: [],
      status: 'idle',
    });
    expect(h.caches.get(A)).toMatchObject({
      confirmed: [canonical, confirmed('yen-minh')],
      pending: [],
    });
  });
  it.each(['pending', 'confirmed', 'unbound'] as const)(
    'dedupes a key already in %s without a second write',
    (kind) => {
      const h = harness();
      if (kind === 'confirmed') {
        h.caches.set(A, { ...emptyPassportCache(A), confirmed: [confirmed()] });
      }
      if (kind !== 'unbound') h.store.getState().setUser(A);
      if (kind !== 'confirmed') h.store.getState().recordArrival(key());
      const writes = h.storage.writePassportCache.mock.calls.length;
      const adds = h.storage.addUnboundStamp.mock.calls.length;
      h.store.getState().recordArrival(key());
      expect(h.storage.writePassportCache).toHaveBeenCalledTimes(writes);
      expect(h.storage.addUnboundStamp).toHaveBeenCalledTimes(adds);
      expect(h.store.getState().pending).toEqual(kind === 'pending' ? [pending()] : []);
      if (kind === 'unbound') expect(h.store.getState().unbound).toEqual([pending()]);
    },
  );
  it('retains RAM pending on write failure, still sends, then clears the save warning', async () => {
    const h = await active();
    h.faults.write = 'write-failed';
    h.store.getState().recordArrival(key());
    expect(h.store.getState()).toMatchObject({ pending: [pending()], localSaveFailed: true });
    await settle();
    expect(h.sendStamps).toHaveBeenCalledWith(A, [pending()]);
    h.faults.write = null;
    required(h.sends[0]).resolve([confirmed()]);
    await settle();
    expect(h.store.getState()).toMatchObject({ pending: [], localSaveFailed: false });
    expect(h.caches.get(A)?.confirmed).toEqual([confirmed()]);
  });
  it('queues offline, survives reload, then sends on reconnect', async () => {
    const h = harness();
    h.store.getState().setUser(A);
    h.store.getState().recordArrival(key());
    await settle();
    expect(h.store.getState().status).toBe('waiting');
    expect(h.sendStamps).not.toHaveBeenCalled();
    h.store.getState().dispose();
    const reloaded = harness(false, h);
    reloaded.store.getState().setUser(A);
    expect(reloaded.store.getState().pending).toEqual([pending()]);
    reloaded.store.getState().setOnline(true);
    await settle();
    expect(reloaded.sendStamps).toHaveBeenCalledExactlyOnceWith(A, [pending()]);
  });
  it.each(['network', 'rateLimited'] as const)(
    'backs off %s at 2/5/15/30/60/60 seconds and resets after success',
    async (kind) => {
      const h = await active();
      expect(PASSPORT_RETRY_DELAYS_MS).toEqual([2000, 5000, 15000, 30000, 60000]);
      h.store.getState().recordArrival(key());
      await settle();
      for (const [index, ms] of [2000, 5000, 15000, 30000, 60000, 60000].entries()) {
        required(h.sends[index]).reject(new PassportTransportError(kind));
        await settle();
        expect(h.store.getState()).toMatchObject({
          status: 'waiting',
          error: kind,
          pending: [pending()],
        });
        expect(h.setTimeout).toHaveBeenLastCalledWith(expect.any(Function), ms);
        h.fireTimer();
        await settle();
      }
      required(h.sends[6]).resolve([confirmed()]);
      await settle();
      expect(h.store.getState()).toMatchObject({ status: 'idle', error: null, pending: [] });
      expect(h.timers.size).toBe(0);
      h.store.getState().recordArrival(key('yen-minh'));
      await settle();
      required(h.sends[7]).reject(new PassportTransportError(kind));
      await settle();
      expect(h.store.getState().error).toBe(kind);
      expect(h.setTimeout).toHaveBeenLastCalledWith(expect.any(Function), 2000);
    },
  );
  it.each(['retry', 'setUser'] as const)(
    'waits on auth without timer and resumes through %s',
    async (action) => {
      const h = await active();
      h.store.getState().recordArrival(key());
      await settle();
      required(h.sends[0]).reject(new PassportTransportError('auth'));
      await settle();
      expect(h.store.getState()).toMatchObject({
        status: 'waiting',
        error: 'auth',
        pending: [pending()],
      });
      expect(h.setTimeout).not.toHaveBeenCalled();
      if (action === 'retry') h.store.getState().retry();
      else h.store.getState().setUser(A);
      await settle();
      expect(h.sendStamps).toHaveBeenCalledTimes(2);
      expect(h.sendStamps).toHaveBeenLastCalledWith(A, [pending()]);
    },
  );
  it.each(['forbidden', 'invalid', 'userMismatch'] satisfies PassportFailureKind[])(
    'keeps pending for %s and allows exactly one manual retry',
    async (kind) => {
      const h = await active();
      h.store.getState().recordArrival(key());
      await settle();
      required(h.sends[0]).reject(new PassportTransportError(kind));
      await settle();
      expect(h.store.getState()).toMatchObject({
        status: 'error',
        error: kind,
        pending: [pending()],
      });
      expect(h.setTimeout).not.toHaveBeenCalled();
      h.store.getState().retry();
      await settle();
      expect(h.sendStamps).toHaveBeenCalledTimes(2);
      required(h.sends[1]).reject(new PassportTransportError(kind));
      await settle();
      expect(h.store.getState().error).toBe(kind);
      expect(h.sendStamps).toHaveBeenCalledTimes(2);
      expect(h.timers.size).toBe(0);
    },
  );
  it('serializes concurrent sync calls and sends new arrivals in the next batch', async () => {
    const h = await active();
    h.store.getState().recordArrival(key());
    const first = h.store.getState().sync();
    const second = h.store.getState().sync();
    h.store.getState().recordArrival(key('yen-minh'));
    await settle();
    expect(h.sendStamps).toHaveBeenCalledExactlyOnceWith(A, [pending()]);
    required(h.sends[0]).resolve([confirmed()]);
    await settle();
    expect(h.sendStamps).toHaveBeenCalledTimes(2);
    expect(h.sendStamps).toHaveBeenLastCalledWith(A, [pending('yen-minh')]);
    required(h.sends[1]).resolve([confirmed(), confirmed('yen-minh')]);
    await Promise.all([first, second]);
    await settle();
    expect(h.store.getState()).toMatchObject({
      pending: [],
      confirmed: [confirmed(), confirmed('yen-minh')],
    });
  });
  it('resends identical keys after a lost server response without duplicate confirmation', async () => {
    const h = await active();
    h.store.getState().recordArrival(key());
    await settle();
    required(h.sends[0]).reject(new PassportTransportError('network'));
    await settle();
    expect(h.store.getState().error).toBe('network');
    h.fireTimer();
    await settle();
    expect(h.sendStamps.mock.calls).toEqual([
      [A, [pending()]],
      [A, [pending()]],
    ]);
    required(h.sends[1]).resolve([confirmed()]);
    await settle();
    expect(h.store.getState()).toMatchObject({
      confirmed: [confirmed()],
      pending: [],
      status: 'idle',
    });
  });
  it.each(['resolve', 'reject'] as const)(
    'ignores late A send %s after switching to B',
    async (outcome) => {
      const h = await active();
      h.store.getState().recordArrival(key());
      await settle();
      h.caches.set(B, { ...emptyPassportCache(B), pending: [pending('meo-vac')] });
      h.store.getState().setUser(B);
      await settle();
      const before = h.store.getState();
      expect(before.status).toBe('syncing');
      if (outcome === 'resolve') required(h.sends[0]).resolve([confirmed()]);
      else required(h.sends[0]).reject(new PassportTransportError('forbidden'));
      await settle();
      expect(h.store.getState()).toEqual(before);
      expect(h.store.getState()).toMatchObject({
        userId: B,
        confirmed: [],
        pending: [pending('meo-vac')],
        status: 'syncing',
      });
      expect(h.caches.get(B)?.confirmed ?? []).toEqual([]);
      expect(h.sendStamps.mock.calls).toEqual([
        [A, [pending()]],
        [B, [pending('meo-vac')]],
      ]);
      expect(h.timers.size).toBe(0);
    },
  );
  it('cancels A retry timer when switching user and never sends A stamps as B', async () => {
    const h = await active();
    h.store.getState().recordArrival(key());
    await settle();
    required(h.sends[0]).reject(new PassportTransportError('network'));
    await settle();
    expect(h.store.getState().error).toBe('network');
    const [handle, timer] = required([...h.timers.entries()][0]);
    h.store.getState().setUser(B);
    await settle();
    expect(h.clearTimeout).toHaveBeenCalledWith(handle);
    expect(h.timers.size).toBe(0);
    timer.fn(); // Even an already queued callback must obey the user generation.
    await settle();
    expect(h.sendStamps.mock.calls).toEqual([[A, [pending()]]]);
  });
  it('binds unbound only with explicit opt-in', async () => {
    const h = harness();
    h.seedUnbound([pending()]);
    h.store.getState().handleStorageKey(PASSPORT_UNBOUND_KEY);
    h.store.getState().setUser(A, { bindUnbound: true });
    expect(h.storage.bindUnboundStamps).toHaveBeenCalledExactlyOnceWith(A);
    expect(h.store.getState()).toMatchObject({ pending: [pending()], unbound: [] });
    h.seedUnbound([pending('yen-minh')]);
    h.store.getState().handleStorageKey(PASSPORT_UNBOUND_KEY);
    h.store.getState().setUser(B);
    expect(h.storage.bindUnboundStamps).toHaveBeenCalledTimes(1);
    expect(h.store.getState()).toMatchObject({ pending: [], unbound: [pending('yen-minh')] });
    h.store.getState().recordArrival(key('meo-vac'));
    h.store.getState().setOnline(true);
    await settle();
    expect(h.sendStamps).toHaveBeenCalledExactlyOnceWith(B, [pending('meo-vac')]);
  });
  it('refresh merges existing cache with server rows and persists the union', async () => {
    const h = await active();
    h.store.getState().setOnline(false);
    h.store.getState().recordArrival(key());
    h.fetchStamps.mockResolvedValue([confirmed('yen-minh')]);
    h.store.getState().setOnline(true);
    await h.store.getState().refresh();
    expect(h.fetchStamps).toHaveBeenLastCalledWith(A);
    expect(h.store.getState()).toMatchObject({
      pending: [pending()],
      confirmed: [confirmed('yen-minh')],
    });
    expect(h.caches.get(A)).toMatchObject({
      pending: [pending()],
      confirmed: [confirmed('yen-minh')],
    });
  });
  it('refresh failure preserves existing stamps and reports the exact kind', async () => {
    const h = harness();
    h.caches.set(A, { ...emptyPassportCache(A), confirmed: [confirmed()] });
    h.store.getState().setUser(A);
    h.store.getState().setOnline(true);
    await settle();
    h.fetchStamps.mockRejectedValue(new PassportTransportError('network'));
    await h.store.getState().refresh();
    expect(h.store.getState()).toMatchObject({ error: 'network', confirmed: [confirmed()] });
  });
  it('merges same-user storage events with RAM and sends other-tab pending', async () => {
    const h = await active();
    h.store.getState().setOnline(false);
    h.store.getState().recordArrival(key());
    h.caches.set(A, { ...emptyPassportCache(A), pending: [pending('yen-minh')] });
    h.store.getState().handleStorageKey(passportKey(A));
    expect(h.store.getState().pending).toEqual(
      expect.arrayContaining([pending(), pending('yen-minh')]),
    );
    expect(h.store.getState().pending).toHaveLength(2);
    h.store.getState().setOnline(true);
    await settle();
    expect(h.sendStamps).toHaveBeenCalledWith(
      A,
      expect.arrayContaining([pending(), pending('yen-minh')]),
    );
    required(h.sends[0]).resolve([confirmed(), confirmed('yen-minh')]);
    await settle();
    h.caches.set(A, { ...required(h.caches.get(A)), pending: [pending('meo-vac')] });
    h.store.getState().handleStorageKey(passportKey(A));
    await settle();
    expect(h.sendStamps).toHaveBeenLastCalledWith(A, [pending('meo-vac')]);
  });
  it('ignores B and unrelated keys, reloads unbound separately', async () => {
    const h = await active();
    h.storage.loadPassportCache.mockClear();
    const before = h.store.getState();
    for (const storageKey of [passportKey(B), 'unknown-key', null])
      h.store.getState().handleStorageKey(storageKey);
    expect(h.storage.loadPassportCache).not.toHaveBeenCalled();
    expect(h.store.getState()).toEqual(before);
    h.seedUnbound([pending()]);
    h.store.getState().handleStorageKey(PASSPORT_UNBOUND_KEY);
    expect(h.store.getState().unbound).toEqual([pending()]);
    expect(h.sendStamps).not.toHaveBeenCalled();
  });
  it('ignores late refresh after user change', async () => {
    const h = await active();
    const response = deferred<ConfirmedStamp[]>();
    h.fetchStamps.mockImplementationOnce(() => response.promise);
    const refresh = h.store.getState().refresh();
    h.store.getState().setUser(B);
    await settle();
    const before = h.store.getState();
    response.resolve([confirmed()]);
    await refresh;
    expect(h.store.getState()).toEqual(before);
    expect(h.caches.get(B)?.confirmed ?? []).toEqual([]);
  });
  it('dispose cancels timers and suppresses all future listener updates', async () => {
    const h = await active();
    h.store.getState().recordArrival(key());
    await settle();
    required(h.sends[0]).reject(new PassportTransportError('network'));
    await settle();
    expect(h.store.getState().error).toBe('network');
    const [handle, timer] = required([...h.timers.entries()][0]);
    const listener = vi.fn();
    h.store.subscribe(listener);
    h.store.getState().dispose();
    listener.mockClear();
    const before = h.store.getState();
    expect(h.clearTimeout).toHaveBeenCalledWith(handle);
    expect(h.timers.size).toBe(0);
    timer.fn();
    h.store.getState().retry();
    h.store.getState().setOnline(true);
    await settle();
    expect(h.store.getState()).toEqual(before);
    expect(listener).not.toHaveBeenCalled();
    expect(h.sendStamps).toHaveBeenCalledTimes(1);
  });
  it('dispose ignores an in-flight send and refresh resolution', async () => {
    const h = await active();
    h.store.getState().recordArrival(key());
    await settle();
    const response = deferred<ConfirmedStamp[]>();
    h.fetchStamps.mockImplementationOnce(() => response.promise);
    const refresh = h.store.getState().refresh();
    const listener = vi.fn();
    h.store.subscribe(listener);
    h.store.getState().dispose();
    listener.mockClear();
    const before = h.store.getState();
    const writes = h.storage.writePassportCache.mock.calls.length;
    required(h.sends[0]).resolve([confirmed()]);
    response.resolve([confirmed('yen-minh')]);
    await refresh;
    await settle();
    expect(h.store.getState()).toEqual(before);
    expect(h.storage.writePassportCache).toHaveBeenCalledTimes(writes);
    expect(listener).not.toHaveBeenCalled();
  });
});
