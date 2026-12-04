import { afterEach, expect, it, vi } from 'vitest';
import { stampKeyId, type PassportCache, type PendingStamp } from '@phuot/shared';
import {
  PASSPORT_KEY_PREFIX,
  PASSPORT_UNBOUND_KEY,
  addUnboundStamp,
  bindUnboundStamps,
  emptyPassportCache,
  loadPassportCache,
  loadUnboundStamps,
  passportKey,
  passportStorageKeyKind,
  writePassportCache,
} from './passport-storage';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
// Literal keys keep storage assertions independent of passportKey's implementation.
const KEY_A = `phuot-chibi:passport:v1:${A}`;
const KEY_B = `phuot-chibi:passport:v1:${B}`;
const UNBOUND = 'phuot-chibi:passport-unbound:v1';
const X: PendingStamp = {
  networkId: 'ha-giang',
  segmentId: 'ha-giang',
  stopId: 'tp-ha-giang',
  visitedAt: '2026-12-01T01:00:00Z',
};
const Y: PendingStamp = {
  networkId: 'ha-giang',
  segmentId: 'lung-cu-cot-co',
  stopId: 'cot-co-lung-cu',
  visitedAt: '2026-12-02T01:00:00Z',
};
const Z: PendingStamp = {
  networkId: 'ha-giang',
  segmentId: 'vong-du-gia',
  stopId: 'du-gia',
  visitedAt: '2026-12-03T01:00:00Z',
};
const CONFIRMED_X = { ...X, createdAt: '2026-12-01T02:00:00Z' };
function cache(userId = A, pending: PendingStamp[] = []): PassportCache {
  return { version: 1, userId, confirmed: [], pending };
}
function unbound(pending: PendingStamp[]): string {
  return JSON.stringify({ version: 1, pending });
}
function storage(initial: Record<string, string> = {}) {
  const entries = new Map(Object.entries(initial));
  const local = {
    getItem: vi.fn((key: string) => entries.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      entries.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      entries.delete(key);
    }),
  };
  vi.stubGlobal('window', { localStorage: local });
  return { entries, local };
}
function stored(entries: Map<string, string>, key: string): unknown {
  const value = entries.get(key);
  if (value === undefined) throw new Error(`Missing storage entry: ${key}`);
  return JSON.parse(value) as unknown;
}
afterEach(() => vi.unstubAllGlobals());

const operations = [
  { name: 'loadPassportCache', run: () => loadPassportCache(A) },
  { name: 'writePassportCache', run: () => writePassportCache(cache()) },
  { name: 'loadUnboundStamps', run: () => loadUnboundStamps() },
  { name: 'addUnboundStamp', run: () => addUnboundStamp(X) },
  { name: 'bindUnboundStamps', run: () => bindUnboundStamps(A) },
];
const missingStorage = [
  { name: 'missing window', install: () => vi.stubGlobal('window', undefined) },
  { name: 'missing localStorage', install: () => vi.stubGlobal('window', {}) },
  {
    name: 'denied getter',
    install: () =>
      vi.stubGlobal('window', {
        get localStorage() {
          throw new DOMException('Denied', 'SecurityError');
        },
      }),
  },
];
for (const scenario of missingStorage) {
  it.each(operations)(`${scenario.name}: $name returns unavailable without throwing`, ({ run }) => {
    scenario.install();
    expect(run()).toEqual({ ok: false, reason: 'unavailable' });
  });
}
it.each(operations)('getItem denied: $name returns unavailable', ({ run }) => {
  const { local } = storage();
  local.getItem.mockImplementation(() => {
    throw new DOMException('Denied', 'SecurityError');
  });
  expect(run()).toEqual({ ok: false, reason: 'unavailable' });
});

it('exports the exact storage constants', () => {
  expect(PASSPORT_KEY_PREFIX).toBe('phuot-chibi:passport:v1:');
  expect(PASSPORT_UNBOUND_KEY).toBe(UNBOUND);
});
it.each([A, B])('builds the key and empty cache for %s', (userId) => {
  expect(passportKey(userId)).toBe(`phuot-chibi:passport:v1:${userId}`);
  expect(emptyPassportCache(userId)).toEqual(cache(userId));
});
it.each(['', 'not-a-uuid', '11111111-1111-4111-8111-11111111111z'])(
  'rejects invalid userId %s',
  (userId) => {
    expect(() => passportKey(userId)).toThrowError(RangeError);
    expect(() => emptyPassportCache(userId)).toThrowError(RangeError);
  },
);
it.each([A, B])('loads a missing cache as empty for %s', (userId) => {
  storage();
  expect(loadPassportCache(userId)).toEqual({ ok: true, value: cache(userId) });
});
const corruptCaches = [
  { name: 'broken JSON', raw: '{broken' },
  {
    name: 'invalid schema',
    raw: JSON.stringify({ version: 1, userId: A, confirmed: [], pending: [{}] }),
  },
  { name: 'version 2', raw: JSON.stringify({ ...cache(), version: 2 }) },
  { name: 'wrong owner', raw: JSON.stringify(cache(B, [Y])) },
  { name: 'extra field', raw: JSON.stringify({ ...cache(), extra: true }) },
];
it.each(corruptCaches)('load reports corrupt for $name without overwriting it', ({ raw }) => {
  const { entries, local } = storage({ [KEY_A]: raw });
  expect(loadPassportCache(A)).toEqual({ ok: false, reason: 'corrupt' });
  expect(entries.get(KEY_A)).toBe(raw);
  expect(local.setItem).not.toHaveBeenCalled();
  expect(local.removeItem).not.toHaveBeenCalled();
});
it('writes and loads the complete cache under the exact user key', () => {
  const { entries, local } = storage();
  const input = { ...cache(A, [Y]), confirmed: [CONFIRMED_X] };
  expect(writePassportCache(input)).toEqual({ ok: true, value: input });
  expect(local.setItem).toHaveBeenCalledWith(KEY_A, expect.any(String));
  expect(stored(entries, KEY_A)).toEqual(input);
  expect(loadPassportCache(A)).toEqual({ ok: true, value: input });
});
it('returns write-failed for quota without changing the existing cache', () => {
  const raw = JSON.stringify(cache(A, [X]));
  const { entries, local } = storage({ [KEY_A]: raw });
  local.setItem.mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  expect(writePassportCache(cache(A, [Y]))).toEqual({ ok: false, reason: 'write-failed' });
  expect(entries.get(KEY_A)).toBe(raw);
});
it('merges another tab pending before writing and preserves the input object', () => {
  const { entries } = storage({ [KEY_A]: JSON.stringify(cache(A, [X])) });
  const input = cache(A, [Y]);
  const before = structuredClone(input);
  Object.freeze(input.pending[0]);
  Object.freeze(input.pending);
  Object.freeze(input.confirmed);
  Object.freeze(input);
  const result = writePassportCache(input);
  expect(result).toEqual({
    ok: true,
    value: { ...cache(), pending: expect.arrayContaining([X, Y]) },
  });
  expect(stored(entries, KEY_A)).toEqual({ ...cache(), pending: expect.arrayContaining([X, Y]) });
  const saved = loadPassportCache(A);
  if (!saved.ok) throw new Error(`Unexpected storage failure: ${saved.reason}`);
  expect(saved.value.pending).toHaveLength(2);
  expect(input).toEqual(before);
});
it.each(['stored', 'incoming'] as const)(
  'confirmed on %s side removes pending on either side',
  (side) => {
    const confirmed = { ...cache(A, [X]), confirmed: [CONFIRMED_X] };
    const pending = cache(A, [X, Y]);
    const { entries } = storage({
      [KEY_A]: JSON.stringify(side === 'stored' ? confirmed : pending),
    });
    const expected = { ...cache(A, [Y]), confirmed: [CONFIRMED_X] };
    expect(writePassportCache(side === 'stored' ? pending : confirmed)).toEqual({
      ok: true,
      value: expected,
    });
    expect(stored(entries, KEY_A)).toEqual(expected);
  },
);
it.each(corruptCaches)('write replaces old $name with a valid incoming cache', ({ raw }) => {
  const { entries } = storage({ [KEY_A]: raw });
  const incoming = cache(A, [X]);
  expect(writePassportCache(incoming)).toEqual({ ok: true, value: incoming });
  expect(stored(entries, KEY_A)).toEqual(incoming);
});
it('keeps both users isolated across writes and loads', () => {
  const { entries } = storage();
  expect(writePassportCache(cache(B, [Y]))).toEqual({ ok: true, value: cache(B, [Y]) });
  const bRaw = entries.get(KEY_B);
  expect(writePassportCache(cache(A, [X]))).toEqual({ ok: true, value: cache(A, [X]) });
  expect(entries.get(KEY_B)).toBe(bRaw);
  const aRaw = entries.get(KEY_A);
  expect(writePassportCache(cache(B, [Y, Z]))).toEqual({ ok: true, value: cache(B, [Y, Z]) });
  expect(entries.get(KEY_A)).toBe(aRaw);
  expect(loadPassportCache(A)).toEqual({ ok: true, value: cache(A, [X]) });
  expect(loadPassportCache(B)).toEqual({ ok: true, value: cache(B, [Y, Z]) });
});

it('loads missing unbound as an empty list without writing', () => {
  const { local } = storage();
  expect(loadUnboundStamps()).toEqual({ ok: true, value: [] });
  expect(local.setItem).not.toHaveBeenCalled();
});
it('stores unbound in the versioned envelope and adds distinct keys', () => {
  const { entries } = storage();
  expect(addUnboundStamp(X)).toEqual({ ok: true, value: [X] });
  expect(stored(entries, UNBOUND)).toEqual({ version: 1, pending: [X] });
  expect(addUnboundStamp(Y)).toEqual({ ok: true, value: [X, Y] });
  expect(loadUnboundStamps()).toEqual({ ok: true, value: [X, Y] });
  expect(stored(entries, UNBOUND)).toEqual({ version: 1, pending: [X, Y] });
});
it.each(['earlier', 'later'] as const)(
  'duplicate stampKeyId keeps earlier visitedAt when incoming is %s',
  (order) => {
    const later = { ...X, visitedAt: '2026-12-03T01:00:00Z' };
    storage({ [UNBOUND]: unbound([order === 'earlier' ? later : X, Y]) });
    expect(stampKeyId(later)).toBe(stampKeyId(X));
    expect(addUnboundStamp(order === 'earlier' ? X : later)).toEqual({ ok: true, value: [X, Y] });
    expect(loadUnboundStamps()).toEqual({ ok: true, value: [X, Y] });
  },
);
const corruptUnbound = [
  '{broken',
  JSON.stringify([]),
  JSON.stringify({ version: 2, pending: [X] }),
  JSON.stringify({ version: 1, pending: [{ ...X, visitedAt: 'yesterday' }] }),
  JSON.stringify({ version: 1, pending: [X], extra: true }),
];
it.each(corruptUnbound)('reports corrupt unbound and lets add replace it: %s', (raw) => {
  const { entries } = storage({ [UNBOUND]: raw });
  expect(loadUnboundStamps()).toEqual({ ok: false, reason: 'corrupt' });
  expect(entries.get(UNBOUND)).toBe(raw);
  expect(addUnboundStamp(Y)).toEqual({ ok: true, value: [Y] });
  expect(stored(entries, UNBOUND)).toEqual({ version: 1, pending: [Y] });
});
it.each([
  { ...X, stopId: 'Invalid slug' },
  { ...X, visitedAt: 'yesterday' },
])('invalid stamp throws ZodError with invalid_format before writing: %j', (stamp) => {
  const { local } = storage();
  expect(() => addUnboundStamp(stamp)).toThrowError(
    expect.objectContaining({
      name: 'ZodError',
      issues: expect.arrayContaining([expect.objectContaining({ code: 'invalid_format' })]),
    }),
  );
  expect(local.setItem).not.toHaveBeenCalled();
  expect(local.removeItem).not.toHaveBeenCalled();
});
it('unbound quota failure leaves the original queue intact', () => {
  const raw = unbound([X]);
  const { entries, local } = storage({ [UNBOUND]: raw });
  local.setItem.mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  expect(addUnboundStamp(Y)).toEqual({ ok: false, reason: 'write-failed' });
  expect(entries.get(UNBOUND)).toBe(raw);
});

it('bind writes the user cache before removing unbound and counts only newly pending stamps', () => {
  const initial = { ...cache(A, [Y]), confirmed: [CONFIRMED_X] };
  const expected = { ...initial, pending: [Y, Z] };
  const { entries, local } = storage({
    [KEY_A]: JSON.stringify(initial),
    [UNBOUND]: unbound([X, Y, Z]),
  });
  const remove = local.removeItem.getMockImplementation();
  if (remove === undefined) throw new Error('Missing remove implementation');
  local.removeItem.mockImplementation((key) => {
    expect(stored(entries, KEY_A)).toEqual(expected);
    remove(key);
  });
  expect(bindUnboundStamps(A)).toEqual({ ok: true, value: { cache: expected, moved: 1 } });
  expect(local.setItem).toHaveBeenCalledWith(KEY_A, expect.any(String));
  expect(local.removeItem).toHaveBeenCalledWith(UNBOUND);
  expect(local.setItem.mock.invocationCallOrder[0]).toBeLessThan(
    local.removeItem.mock.invocationCallOrder[0] ?? 0,
  );
  expect(entries.has(UNBOUND)).toBe(false);
});
it('bind creates a missing user cache and transfers every unbound stamp', () => {
  const { entries } = storage({ [UNBOUND]: unbound([X, Y]) });
  expect(bindUnboundStamps(A)).toEqual({ ok: true, value: { cache: cache(A, [X, Y]), moved: 2 } });
  expect(stored(entries, KEY_A)).toEqual(cache(A, [X, Y]));
  expect(entries.has(UNBOUND)).toBe(false);
});
it.each([undefined, unbound([])])('bind with no unbound writes nothing (%s)', (raw) => {
  const { local } = storage({
    [KEY_A]: JSON.stringify(cache(A, [Y])),
    ...(raw === undefined ? {} : { [UNBOUND]: raw }),
  });
  expect(bindUnboundStamps(A)).toEqual({ ok: true, value: { cache: cache(A, [Y]), moved: 0 } });
  expect(local.setItem).not.toHaveBeenCalled();
  expect(local.removeItem).not.toHaveBeenCalled();
});
it('failed user-cache write leaves unbound untouched and does not clean it up', () => {
  const raw = unbound([X, Y]);
  const original = JSON.stringify(cache(A, [Z]));
  const { entries, local } = storage({ [KEY_A]: original, [UNBOUND]: raw });
  local.setItem.mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  expect(bindUnboundStamps(A)).toEqual({ ok: false, reason: 'write-failed' });
  expect(entries.get(KEY_A)).toBe(original);
  expect(entries.get(UNBOUND)).toBe(raw);
  expect(local.removeItem).not.toHaveBeenCalled();
});
it('failed unbound removal after a durable cache write can be retried without duplicates', () => {
  const raw = unbound([X, Y]);
  const { entries, local } = storage({ [UNBOUND]: raw });
  local.removeItem.mockImplementationOnce(() => {
    throw new DOMException('Denied', 'SecurityError');
  });
  expect(bindUnboundStamps(A)).toEqual({ ok: false, reason: 'write-failed' });
  expect(stored(entries, KEY_A)).toEqual(cache(A, [X, Y]));
  expect(entries.get(UNBOUND)).toBe(raw);
  expect(bindUnboundStamps(A)).toEqual({ ok: true, value: { cache: cache(A, [X, Y]), moved: 0 } });
  expect(stored(entries, KEY_A)).toEqual(cache(A, [X, Y]));
  expect(entries.has(UNBOUND)).toBe(false);
});
it('bind removes only transferred keys if another stamp appears during the user-cache write', () => {
  const { entries, local } = storage({ [UNBOUND]: unbound([X]) });
  local.setItem.mockImplementation((key, value) => {
    entries.set(key, value);
    if (key === KEY_A) entries.set(UNBOUND, unbound([X, Y]));
  });
  expect(bindUnboundStamps(A)).toEqual({ ok: true, value: { cache: cache(A, [X]), moved: 1 } });
  expect(stored(entries, KEY_A)).toEqual(cache(A, [X]));
  expect(stored(entries, UNBOUND)).toEqual({ version: 1, pending: [Y] });
});
it('failed unbound rewrite preserves a concurrent stamp and retry completes safely', () => {
  const { entries, local } = storage({ [UNBOUND]: unbound([X]) });
  local.setItem.mockImplementation((key, value) => {
    if (key === UNBOUND) throw new DOMException('Full', 'QuotaExceededError');
    entries.set(key, value);
    if (key === KEY_A) entries.set(UNBOUND, unbound([X, Y]));
  });
  expect(bindUnboundStamps(A)).toEqual({ ok: false, reason: 'write-failed' });
  expect(stored(entries, KEY_A)).toEqual(cache(A, [X]));
  expect(stored(entries, UNBOUND)).toEqual({ version: 1, pending: [X, Y] });
  local.setItem.mockImplementation((key, value) => {
    entries.set(key, value);
  });
  expect(bindUnboundStamps(A)).toEqual({ ok: true, value: { cache: cache(A, [X, Y]), moved: 1 } });
  expect(stored(entries, KEY_A)).toEqual(cache(A, [X, Y]));
  expect(entries.has(UNBOUND)).toBe(false);
});
it.each(corruptUnbound)(
  'bind refuses corrupt unbound without touching the user cache: %s',
  (raw) => {
    const original = JSON.stringify(cache(A, [Y]));
    const { entries, local } = storage({ [KEY_A]: original, [UNBOUND]: raw });
    expect(bindUnboundStamps(A)).toEqual({ ok: false, reason: 'corrupt' });
    expect(entries.get(KEY_A)).toBe(original);
    expect(entries.get(UNBOUND)).toBe(raw);
    expect(local.setItem).not.toHaveBeenCalled();
    expect(local.removeItem).not.toHaveBeenCalled();
  },
);

it.each([A, B])('recognizes a valid user storage key for %s', (userId) => {
  expect(passportStorageKeyKind(`phuot-chibi:passport:v1:${userId}`)).toEqual({
    kind: 'user',
    userId,
  });
});
it('recognizes the exact unbound key', () => {
  expect(passportStorageKeyKind(UNBOUND)).toEqual({ kind: 'unbound' });
});
it.each([
  null,
  'phuot-chibi:save:v1',
  'phuot-chibi:group-save:v1',
  'phuot-chibi:passport:v1:not-a-uuid',
  'phuot-chibi:passport:v1:',
  `${KEY_A}:extra`,
  `${UNBOUND}:extra`,
])('ignores unrelated or malformed storage key %s', (key) => {
  expect(passportStorageKeyKind(key)).toBeNull();
});
it('never reads, writes or removes either trip-save slot across the storage lifecycle', () => {
  const solo = 'phuot-chibi:save:v1';
  const group = 'phuot-chibi:group-save:v1';
  const { entries, local } = storage({ [solo]: 'solo sentinel', [group]: 'group sentinel' });
  expect(loadPassportCache(A)).toEqual({ ok: true, value: cache() });
  expect(writePassportCache(cache(B, [Z]))).toEqual({ ok: true, value: cache(B, [Z]) });
  expect(addUnboundStamp(X)).toEqual({ ok: true, value: [X] });
  expect(loadUnboundStamps()).toEqual({ ok: true, value: [X] });
  expect(bindUnboundStamps(A)).toEqual({ ok: true, value: { cache: cache(A, [X]), moved: 1 } });
  expect(loadPassportCache(A)).toEqual({ ok: true, value: cache(A, [X]) });
  for (const calls of [
    local.getItem.mock.calls,
    local.setItem.mock.calls,
    local.removeItem.mock.calls,
  ]) {
    for (const [key] of calls) {
      expect([KEY_A, KEY_B, UNBOUND]).toContain(key);
      expect(key).not.toBe(solo);
      expect(key).not.toBe(group);
    }
  }
  expect(entries.get(solo)).toBe('solo sentinel');
  expect(entries.get(group)).toBe('group sentinel');
});
