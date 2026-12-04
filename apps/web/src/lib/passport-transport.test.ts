import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseConfirmedStamp, stampKeyId, type PendingStamp } from '@phuot/shared';
import { PassportTransportError, type PassportFailureKind } from './passport-transport';
import {
  createSupabasePassportTransport,
  mapPostgrestError,
  mapStampRow,
  type SupabasePassportClient,
  type PostgrestErrorLike,
} from './supabase';

const userId = '00000000-0000-4000-8000-000000000001';
const otherId = '00000000-0000-4000-8000-000000000002';
const pending: PendingStamp = {
  networkId: 'ha-giang',
  segmentId: 'ha-giang',
  stopId: 'tp-ha-giang',
  visitedAt: '2026-12-01T01:00:00.000Z',
};
const second: PendingStamp = { ...pending, segmentId: 'lung-cu-cot-co', stopId: 'cot-co-lung-cu' };
const row = {
  user_id: userId,
  network_id: pending.networkId,
  segment_id: pending.segmentId,
  stop_id: pending.stopId,
  visited_at: '2026-12-01T01:00:00+00:00',
  created_at: '2026-12-01T01:00:00.123456+00:00',
};
const secondRow = { ...row, segment_id: second.segmentId, stop_id: second.stopId };
const canonical = {
  ...pending,
  visitedAt: new Date(row.visited_at).toISOString(),
  createdAt: new Date(row.created_at).toISOString(),
};
function fakeClient() {
  return {
    auth: {
      getSession: vi
        .fn<SupabasePassportClient['auth']['getSession']>()
        .mockResolvedValue({ data: { session: { user: { id: userId } } }, error: null }),
    },
    insertStamps: vi
      .fn<SupabasePassportClient['insertStamps']>()
      .mockResolvedValue({ error: null, status: 201 }),
    selectStamps: vi
      .fn<SupabasePassportClient['selectStamps']>()
      .mockResolvedValue({ data: [row, secondRow], error: null, status: 200 }),
  } satisfies SupabasePassportClient;
}
async function passportFailure(work: () => unknown, kind: PassportFailureKind) {
  let caught: unknown;
  try {
    await work();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(PassportTransportError);
  expect(caught).toMatchObject({ kind });
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('passport writes and ownership', () => {
  it.each([otherId, null])(
    'rejects session owner %s before inserting stamps belonging to A',
    async (id) => {
      const client = fakeClient();
      client.auth.getSession.mockResolvedValue({
        data: { session: id === null ? null : { user: { id } } },
        error: null,
      });
      await passportFailure(
        () => createSupabasePassportTransport(client).sendStamps(userId, [pending]),
        'userMismatch',
      );
      expect(client.auth.getSession).toHaveBeenCalledTimes(1);
      expect(client.insertStamps).not.toHaveBeenCalled();
      expect(client.selectStamps).not.toHaveBeenCalled();
    },
  );
  it('checks session before explicit owner inserts, then reads the entire canonical passport', async () => {
    const client = fakeClient();
    client.insertStamps.mockImplementation(async () => {
      expect(client.auth.getSession).toHaveBeenCalledTimes(1);
      expect(client.selectStamps).not.toHaveBeenCalled();
      return { error: null, status: 201 };
    });
    client.selectStamps.mockImplementation(async () => {
      expect(client.insertStamps).toHaveBeenCalledTimes(1);
      return { data: [row, secondRow], error: null, status: 200 };
    });
    const input = Object.freeze([Object.freeze({ ...pending })]);
    const result = await createSupabasePassportTransport(client).sendStamps(userId, input);
    expect(client.insertStamps.mock.calls).toEqual([
      [
        [
          {
            user_id: userId,
            network_id: pending.networkId,
            segment_id: pending.segmentId,
            stop_id: pending.stopId,
            visited_at: pending.visitedAt,
          },
        ],
        { onConflict: 'user_id,network_id,segment_id,stop_id', ignoreDuplicates: true },
      ],
    ]);
    expect(client.selectStamps.mock.calls).toEqual([[userId]]);
    expect(result).toEqual([
      canonical,
      { ...canonical, segmentId: second.segmentId, stopId: second.stopId },
    ]);
    expect(result.map(stampKeyId)).toEqual([stampKeyId(pending), stampKeyId(second)]);
    expect(input).toEqual([pending]);
  });
  it.each([false, true])(
    'requires every sent key in the read-back (duplicate conflict: %s)',
    async (conflict) => {
      const client = fakeClient();
      if (conflict)
        client.insertStamps.mockResolvedValue({
          error: { message: 'duplicate', code: '23505' },
          status: 409,
        });
      client.selectStamps.mockResolvedValue({ data: [row], error: null, status: 200 });
      await passportFailure(
        () => createSupabasePassportTransport(client).sendStamps(userId, [pending, second]),
        'invalid',
      );
      expect(client.insertStamps).toHaveBeenCalledTimes(1);
      expect(client.selectStamps.mock.calls).toEqual([[userId]]);
    },
  );
  it('accepts 23505 only after reading back all sent keys, keeping server timestamps', async () => {
    const client = fakeClient();
    client.insertStamps.mockResolvedValue({
      error: { message: 'duplicate', code: '23505' },
      status: 409,
    });
    const result = await createSupabasePassportTransport(client).sendStamps(userId, [
      { ...pending, visitedAt: '2026-12-02T00:00:00.000Z' },
      second,
    ]);
    expect(result).toEqual([
      canonical,
      { ...canonical, segmentId: second.segmentId, stopId: second.stopId },
    ]);
    expect(client.insertStamps).toHaveBeenCalledTimes(1);
    expect(client.selectStamps.mock.calls).toEqual([[userId]]);
  });
  it('fetches without inserting when the pending list is empty', async () => {
    const client = fakeClient();
    expect(await createSupabasePassportTransport(client).sendStamps(userId, [])).toEqual([
      canonical,
      { ...canonical, segmentId: second.segmentId, stopId: second.stopId },
    ]);
    expect(client.insertStamps).not.toHaveBeenCalled();
    expect(client.selectStamps.mock.calls).toEqual([[userId]]);
  });
});

const dbErrors: [PostgrestErrorLike, number, PassportFailureKind][] = [
  [{ message: 'opaque', code: '42501' }, 403, 'forbidden'],
  [{ message: 'opaque', code: 'PGRST301' }, 403, 'auth'],
  [{ message: 'opaque' }, 401, 'auth'],
  [{ message: 'opaque' }, 429, 'rateLimited'],
  [{ message: 'opaque' }, 500, 'network'],
  [{ message: 'opaque' }, 503, 'network'],
  [{ message: 'opaque' }, 0, 'network'],
  [{ message: 'opaque', code: '23514' }, 400, 'invalid'],
  [{ message: 'opaque', code: '22P02' }, 400, 'invalid'],
  [{ message: 'opaque', code: '22007' }, 400, 'invalid'],
  [{ message: 'opaque', code: 'future_code' }, 400, 'invalid'],
];
describe('passport failures', () => {
  it.each(dbErrors)('maps %j at status %s to %s', (error, status, kind) => {
    expect(mapPostgrestError(error, status)).toBe(kind);
  });
  describe.each(['insert', 'select'] as const)('%s failure', (operation) => {
    it.each(dbErrors)('throws typed error for %j / %s', async (error, status, kind) => {
      const client = fakeClient();
      if (operation === 'insert') client.insertStamps.mockResolvedValue({ error, status });
      else client.selectStamps.mockResolvedValue({ data: null, error, status });
      const t = createSupabasePassportTransport(client);
      await passportFailure(
        () => (operation === 'insert' ? t.sendStamps(userId, [pending]) : t.fetchStamps(userId)),
        kind,
      );
      if (operation === 'insert') expect(client.selectStamps).not.toHaveBeenCalled();
    });
    it('maps rejected requests to network', async () => {
      const client = fakeClient();
      if (operation === 'insert') client.insertStamps.mockRejectedValue(new TypeError('offline'));
      else client.selectStamps.mockRejectedValue(new TypeError('offline'));
      const t = createSupabasePassportTransport(client);
      await passportFailure(
        () => (operation === 'insert' ? t.sendStamps(userId, [pending]) : t.fetchStamps(userId)),
        'network',
      );
    });
    it('times out a hanging request at 10 seconds', async () => {
      vi.useFakeTimers();
      const client = fakeClient();
      if (operation === 'insert')
        client.insertStamps.mockImplementation(() => new Promise(() => {}));
      else client.selectStamps.mockImplementation(() => new Promise(() => {}));
      const t = createSupabasePassportTransport(client);
      let settled = false;
      const check = passportFailure(
        () => (operation === 'insert' ? t.sendStamps(userId, [pending]) : t.fetchStamps(userId)),
        'network',
      ).then(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(9_999);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await check;
    });
  });
});

const malformedRows: unknown[] = [
  null,
  {},
  { ...row, network_id: undefined },
  { ...row, segment_id: undefined },
  { ...row, stop_id: undefined },
  { ...row, visited_at: undefined },
  { ...row, created_at: undefined },
  { ...row, stop_id: 'Bad_slug' },
  { ...row, network_id: '' },
  { ...row, segment_id: 'a'.repeat(65) },
  { ...row, visited_at: 'infinity' },
  { ...row, created_at: 'not-a-date' },
];
describe('passport row boundary', () => {
  it('maps snake_case and normalizes both PostgREST timestamp formats, ignoring user_id', () => {
    const mapped = mapStampRow({ ...row, user_id: otherId });
    expect(mapped).toEqual(canonical);
    expect(parseConfirmedStamp(mapped)).toEqual(canonical);
    expect(mapStampRow({ ...row, user_id: undefined })).toEqual(canonical);
  });
  it.each(malformedRows)('mapStampRow rejects malformed row %j', async (bad) => {
    await passportFailure(() => mapStampRow(bad), 'invalid');
  });
  it.each(malformedRows)(
    'fetchStamps rejects malformed row %j rather than silently dropping it',
    async (bad) => {
      const client = fakeClient();
      client.selectStamps.mockResolvedValue({ data: [row, bad], error: null, status: 200 });
      await passportFailure(
        () => createSupabasePassportTransport(client).fetchStamps(userId),
        'invalid',
      );
      expect(client.selectStamps.mock.calls).toEqual([[userId]]);
    },
  );
  it.each([null, {}, 'rows'])('fetchStamps rejects non-array data %j', async (data) => {
    const client = fakeClient();
    client.selectStamps.mockResolvedValue({ data, error: null, status: 200 });
    await passportFailure(
      () => createSupabasePassportTransport(client).fetchStamps(userId),
      'invalid',
    );
  });
  it('fetchStamps accepts an empty passport', async () => {
    const client = fakeClient();
    client.selectStamps.mockResolvedValue({ data: [], error: null, status: 200 });
    expect(await createSupabasePassportTransport(client).fetchStamps(userId)).toEqual([]);
    expect(client.selectStamps.mock.calls).toEqual([[userId]]);
    expect(client.insertStamps).not.toHaveBeenCalled();
  });
  it.each(['sendStamps', 'fetchStamps'] as const)(
    'missing configuration rejects %s',
    async (method) => {
      vi.stubEnv('VITE_SUPABASE_URL', '');
      vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
      await passportFailure(() => {
        const t = createSupabasePassportTransport();
        return method === 'sendStamps' ? t.sendStamps(userId, [pending]) : t.fetchStamps(userId);
      }, 'unconfigured');
    },
  );
});
