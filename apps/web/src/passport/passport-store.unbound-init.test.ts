import { describe, expect, it, vi } from 'vitest';
import { stampKeyId, type PendingStamp } from '@phuot/shared';
import { emptyPassportCache, type StorageResult } from '../lib/passport-storage';
import type { PassportTransport } from '../lib/passport-transport';
import { createPassportStore, type PassportStorage } from './passport-store';

const A = '11111111-1111-4111-8111-111111111111';
const NOW = '2026-12-04T03:00:00.000Z';
const X: PendingStamp = {
  networkId: 'ha-giang',
  segmentId: 'ha-giang',
  stopId: 'tp-ha-giang',
  visitedAt: NOW,
};
const Y: PendingStamp = { ...X, stopId: 'yen-minh' };

function harness(corrupt = false) {
  // Seed persistent storage before creating the store, as on a page reload.
  let unbound = structuredClone([X]);
  const storage = {
    loadPassportCache: vi.fn<PassportStorage['loadPassportCache']>((id) => ({
      ok: true,
      value: emptyPassportCache(id),
    })),
    writePassportCache: vi.fn<PassportStorage['writePassportCache']>((cache) => ({
      ok: true,
      value: cache,
    })),
    loadUnboundStamps: vi.fn((): StorageResult<PendingStamp[]> =>
      corrupt
        ? { ok: false, reason: 'corrupt' }
        : { ok: true, value: structuredClone(unbound) },
    ),
    addUnboundStamp: vi.fn<PassportStorage['addUnboundStamp']>((stamp) => {
      if (!unbound.some((row) => stampKeyId(row) === stampKeyId(stamp))) unbound.push(stamp);
      return { ok: true, value: structuredClone(unbound) };
    }),
    bindUnboundStamps: vi.fn<PassportStorage['bindUnboundStamps']>((id) => {
      const cache = { ...emptyPassportCache(id), pending: structuredClone(unbound) };
      const moved = unbound.length;
      unbound = [];
      return { ok: true, value: { cache, moved } };
    }),
  } satisfies PassportStorage;
  const transport = {
    sendStamps: vi.fn<PassportTransport['sendStamps']>().mockResolvedValue([]),
    fetchStamps: vi.fn<PassportTransport['fetchStamps']>().mockResolvedValue([]),
  };
  const store = createPassportStore({
    storage,
    transport,
    now: () => new Date(NOW),
    isOnline: () => false,
    setTimeout: vi.fn(),
    clearTimeout: vi.fn(),
  });
  return { store, storage, transport };
}

describe('passport unbound initialization acceptance (T19)', () => {
  it('loads saved unbound stamps immediately without an account initialization callback', () => {
    const h = harness();
    expect(h.store.getState().unbound).toEqual([X]);
    expect(h.store.getState().userId).toBeNull();
    expect(h.transport.sendStamps).not.toHaveBeenCalled();
    expect(h.transport.fetchStamps).not.toHaveBeenCalled();
  });

  it('does not throw for corrupt storage and exposes the exact storage error', () => {
    // An unexpected throw fails the test; only the corrupt error code is accepted.
    const h = harness(true);
    expect(h.store.getState().unbound).toEqual([]);
    expect(h.store.getState().error).toBe('corrupt');
  });

  it('retains saved X when recording Y and avoids writing an existing X key', () => {
    const h = harness();
    h.store.getState().recordArrival(Y);
    expect(h.store.getState().userId).toBeNull();
    expect(h.store.getState().unbound).toHaveLength(2);
    expect(h.store.getState().unbound).toEqual(expect.arrayContaining([X, Y]));
    expect(h.storage.addUnboundStamp).toHaveBeenCalledExactlyOnceWith(Y);
    h.storage.addUnboundStamp.mockClear();
    h.store.getState().recordArrival(X);
    expect(h.storage.addUnboundStamp).not.toHaveBeenCalled();
    expect(h.store.getState().unbound).toHaveLength(2);
    expect(h.store.getState().unbound).toEqual(expect.arrayContaining([X, Y]));
  });

  it('preserves unbound X on sign-in without implicitly binding it to A', () => {
    const h = harness();
    h.store.getState().setUser(A);
    expect(h.store.getState().userId).toBe(A);
    expect(h.store.getState().unbound).toEqual([X]);
    expect(h.store.getState().pending).toEqual([]);
    expect(h.storage.bindUnboundStamps).not.toHaveBeenCalled();
  });
});
