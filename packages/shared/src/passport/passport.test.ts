import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ZodError } from 'zod';
import type { RouteStop } from '../route/schema.ts';
import {
  PASSPORT_CACHE_VERSION,
  PASSPORT_SLUG_MAX_LENGTH,
  parseStampKey,
  parsePendingStamp,
  parseConfirmedStamp,
  parsePassportCache,
  type StampKey,
  type PendingStamp,
  type ConfirmedStamp,
  type PassportCache,
} from './schema.ts';
import {
  PASSPORT_STOP_RADIUS_M,
  stampKeyId,
  buildPassportCatalog,
  findArrivalStamp,
  addPendingStamp,
  confirmStamps,
  mergePassportCaches,
  countPassport,
  type PassportCatalogEntry,
  type PassportNetworkLike,
} from './logic.ts';

const USER = '123e4567-e89b-42d3-a456-426614174000';
const EARLY = '2026-12-01T00:00:00Z';
const LATE = '2026-12-02T00:00:00.123Z';
const key: StampKey = { networkId: 'ha-giang', segmentId: 'main', stopId: 'start' };
const pending = (stopId = 'start', visitedAt = EARLY): PendingStamp => ({
  ...key,
  stopId,
  visitedAt,
});
const confirmed = (stopId = 'start', createdAt = EARLY, visitedAt = EARLY): ConfirmedStamp => ({
  ...pending(stopId, visitedAt),
  createdAt,
});
const cache = (p: PendingStamp[] = [], c: ConfirmedStamp[] = []): PassportCache => ({
  version: 1,
  userId: USER,
  confirmed: c,
  pending: p,
});
// Independent key oracle: properties must not inherit a bug in stampKeyId.
const id = (k: StampKey): string => `${k.networkId}/${k.segmentId}/${k.stopId}`;
const ids = (rows: readonly StampKey[]): string[] => rows.map(id).sort();
function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function stop(stopId: string, distM: number): RouteStop {
  return {
    id: stopId,
    name: `Stop ${stopId}`,
    kind: 'scenic',
    lat: 23,
    lon: 105,
    distM,
    offsetM: 0,
  };
}
function entry(stopId = 'start', distM = 1000, segmentId = 'main'): PassportCatalogEntry {
  return { ...key, stopId, segmentId, name: `Stop ${stopId}`, kind: 'scenic', distM };
}
function network(): PassportNetworkLike {
  return {
    id: 'ha-giang',
    segments: [
      { id: 'main', stops: [stop('start', 1000), stop('next', 1500)] },
      { id: 'empty', stops: [] },
      { id: 'branch', stops: [stop('start', 30)] },
    ],
  };
}

// Check the error class, so a generic stub exception never satisfies rejection tests.
describe('passport schema', () => {
  it('publishes the agreed constants', () => {
    expect(PASSPORT_SLUG_MAX_LENGTH).toBe(64);
    expect(PASSPORT_CACHE_VERSION).toBe(1);
    expect(PASSPORT_STOP_RADIUS_M).toBe(200);
  });
  for (const field of ['networkId', 'segmentId', 'stopId'] as const) {
    it.each(['a', '0', 'ha-giang-123', 'a'.repeat(64)])(`accepts valid ${field}: %s`, (slug) => {
      const input = { ...key, [field]: slug };
      expect(parseStampKey(input)).toEqual(input);
    });
    it.each(['', 'a'.repeat(65), 'Ha-giang', 'ha giang', '-ha', 'ha-', 'ha--giang', 'hà-giang'])(
      `rejects invalid ${field}: %s`,
      (slug) => {
        expect(() => parseStampKey({ ...key, [field]: slug })).toThrow(ZodError);
      },
    );
  }
  const parsers: {
    name: string;
    parse: (data: unknown) => unknown;
    valid: Record<string, unknown>;
  }[] = [
    { name: 'key', parse: parseStampKey, valid: { ...key } },
    { name: 'pending', parse: parsePendingStamp, valid: { ...pending() } },
    { name: 'confirmed', parse: parseConfirmedStamp, valid: { ...confirmed() } },
    {
      name: 'cache',
      parse: parsePassportCache,
      valid: { ...cache([pending()], [confirmed('other')]) },
    },
  ];
  for (const { name, parse, valid } of parsers) {
    it(`${name} accepts a complete strict object`, () => expect(parse(valid)).toEqual(valid));
    it(`${name} rejects extra keys`, () =>
      expect(() => parse({ ...valid, extra: true })).toThrow(ZodError));
    it.each(Object.keys(valid))(`${name} rejects missing %s`, (field) => {
      const input = { ...valid };
      delete input[field];
      expect(() => parse(input)).toThrow(ZodError);
    });
    it.each([null, [], 'invalid', 1])(`${name} rejects non-object %j`, (input) => {
      expect(() => parse(input)).toThrow(ZodError);
    });
  }
  for (const field of ['visitedAt', 'createdAt'] as const) {
    it.each([EARLY, LATE])(`accepts UTC ${field} %s`, (date) => {
      const input = { ...confirmed(), [field]: date };
      expect(parseConfirmedStamp(input)).toEqual(input);
      if (field === 'visitedAt')
        expect(parsePendingStamp({ ...pending(), visitedAt: date })).toEqual({
          ...pending(),
          visitedAt: date,
        });
    });
    it.each([
      'not-a-date',
      '2026-12-01T07:00:00+07:00',
      '',
      '2026-12-01T00:00:00',
      '2026-02-30T00:00:00Z',
    ])(`rejects invalid ${field} %s`, (date) => {
      expect(() => parseConfirmedStamp({ ...confirmed(), [field]: date })).toThrow(ZodError);
      if (field === 'visitedAt')
        expect(() => parsePendingStamp({ ...pending(), visitedAt: date })).toThrow(ZodError);
    });
  }
  it.each([2, 0, '1'])('rejects cache version %s', (version) => {
    expect(() => parsePassportCache({ ...cache(), version })).toThrow(ZodError);
  });
  it.each(['', 'user-1', '123e4567-e89b-42d3-a456-42661417400g'])(
    'rejects non-UUID user %s',
    (userId) => {
      expect(() => parsePassportCache({ ...cache(), userId })).toThrow(ZodError);
    },
  );
  it('rejects duplicate pending keys even when timestamps differ', () => {
    expect(() => parsePassportCache(cache([pending(), pending('start', LATE)]))).toThrow(ZodError);
  });
  it('rejects duplicate confirmed keys even when timestamps differ', () => {
    expect(() => parsePassportCache(cache([], [confirmed(), confirmed('start', LATE)]))).toThrow(
      ZodError,
    );
  });
  it('allows overlap across pending/confirmed and same stop on different segments', () => {
    const input = cache([pending(), { ...pending(), segmentId: 'branch' }], [confirmed()]);
    expect(parsePassportCache(input)).toEqual(input);
  });
  it('rejects invalid nested cache rows and unknown nested keys', () => {
    for (const input of [
      { ...cache(), pending: [{ ...pending(), stopId: 'INVALID' }] },
      { ...cache(), confirmed: [{ ...confirmed(), createdAt: 'bad' }] },
      { ...cache(), pending: [{ ...pending(), extra: true }] },
      { ...cache(), confirmed: [{ ...confirmed(), extra: true }] },
    ])
      expect(() => parsePassportCache(input)).toThrow(ZodError);
  });
  it('returns fresh objects and nested arrays/rows safe from caller mutations', () => {
    const input = cache([pending()], [confirmed('other')]);
    const result = parsePassportCache(input);
    expect(result).toEqual(input);
    expect(result).not.toBe(input);
    expect(result.pending).not.toBe(input.pending);
    expect(result.confirmed).not.toBe(input.confirmed);
    expect(result.pending[0]).not.toBe(input.pending[0]);
    expect(result.confirmed[0]).not.toBe(input.confirmed[0]);
    input.pending[0]!.visitedAt = LATE;
    input.confirmed[0]!.createdAt = LATE;
    expect(result).toEqual(cache([pending()], [confirmed('other')]));
    for (const { parse, valid } of parsers) expect(parse(valid)).not.toBe(valid);
  });
});

describe('passport catalog and arrivals', () => {
  it('formats composite keys and distinguishes segments', () => {
    expect(stampKeyId(key)).toBe('ha-giang/main/start');
    expect(stampKeyId({ ...key, segmentId: 'branch' })).toBe('ha-giang/branch/start');
  });
  it('flattens in segment/stop order, skips empty segments and preserves metadata/input', () => {
    const input = freeze(network());
    const before = JSON.stringify(input);
    expect(buildPassportCatalog(input)).toEqual([
      entry(),
      entry('next', 1500),
      entry('start', 30, 'branch'),
    ]);
    expect(JSON.stringify(input)).toBe(before);
  });
  for (const field of ['network', 'segment', 'stop'] as const) {
    it.each(['Bad-id', 'a'.repeat(65)])(
      `rejects bad ${field} id %s with its id in RangeError`,
      (badId) => {
        const input = network();
        const invalid: PassportNetworkLike =
          field === 'network'
            ? { ...input, id: badId }
            : {
                ...input,
                segments: [
                  {
                    id: field === 'segment' ? badId : 'main',
                    stops: [stop(field === 'stop' ? badId : 'start', 0)],
                  },
                ],
              };
        expect(() => buildPassportCatalog(invalid)).toThrow(RangeError);
        expect(() => buildPassportCatalog(invalid)).toThrow(badId);
      },
    );
  }
  it('rejects a duplicate composite key', () => {
    expect(() =>
      buildPassportCatalog({
        id: 'ha-giang',
        segments: [{ id: 'main', stops: [stop('start', 0), stop('start', 100)] }],
      }),
    ).toThrow(RangeError);
  });
  it('accepts an empty catalog', () =>
    expect(buildPassportCatalog({ id: 'ha-giang', segments: [] })).toEqual([]));
  it.each([0, -200, 200])('arrives at signed delta %s m', (delta) => {
    expect(
      findArrivalStamp([entry()], { segmentId: 'main', distM: 1000 + delta }, new Set()),
    ).toEqual(entry());
  });
  it.each([-200.001, 200.001])('does not arrive at signed delta %s m', (delta) => {
    expect(
      findArrivalStamp([entry()], { segmentId: 'main', distM: 1000 + delta }, new Set()),
    ).toBeUndefined();
  });
  it.each(['branch', 'missing'])('ignores stops on another segment: %s', (segmentId) => {
    expect(findArrivalStamp([entry()], { segmentId, distM: 1000 }, new Set())).toBeUndefined();
  });
  it('ignores a seen composite key', () => {
    expect(
      findArrivalStamp(
        [entry()],
        { segmentId: 'main', distM: 1000 },
        new Set(['ha-giang/main/start']),
      ),
    ).toBeUndefined();
  });
  it('does not confuse a seen key from another segment', () => {
    expect(
      findArrivalStamp(
        [entry()],
        { segmentId: 'main', distM: 1000 },
        new Set(['ha-giang/branch/start']),
      ),
    ).toEqual(entry());
  });
  it('selects the nearest stop even when it occurs later in the catalog', () => {
    expect(
      findArrivalStamp(
        [entry('far', 1100), entry('near', 1020)],
        { segmentId: 'main', distM: 1000 },
        new Set(),
      ),
    ).toEqual(entry('near', 1020));
  });
  it.each([NaN, Infinity, -Infinity])('rejects nonfinite position %s', (distM) => {
    expect(() => findArrivalStamp([entry()], { segmentId: 'main', distM }, new Set())).toThrow(
      RangeError,
    );
  });
  it('does not mutate catalog, position or seen', () => {
    const catalog = freeze([entry()]);
    const position = freeze({ segmentId: 'main', distM: 1000 });
    const seen = new Set(['ha-giang/branch/start']);
    const before = JSON.stringify(catalog);
    expect(findArrivalStamp(catalog, position, seen)).toEqual(entry());
    expect(JSON.stringify(catalog)).toBe(before);
    expect([...seen]).toEqual(['ha-giang/branch/start']);
    expect(position).toEqual({ segmentId: 'main', distM: 1000 });
  });
});

describe('passport cache operations', () => {
  it('adds a new pending stamp without changing input', () => {
    const input = freeze(cache([pending('other')]));
    const stamp = freeze(pending());
    expect(addPendingStamp(input, stamp)).toEqual(cache([pending('other'), pending()]));
    expect(input).toEqual(cache([pending('other')]));
    expect(stamp).toEqual(pending());
  });
  it.each(['pending', 'confirmed'] as const)(
    'dedupes against %s and keeps original visitedAt',
    (where) => {
      const input = freeze(where === 'pending' ? cache([pending()]) : cache([], [confirmed()]));
      expect(addPendingStamp(input, pending('start', LATE))).toEqual(input);
    },
  );
  it.each([
    { ...pending(), stopId: 'BAD' },
    { ...pending(), visitedAt: '' },
    { ...pending(), extra: true },
  ])('validates a new stamp %j', (stamp) => {
    expect(() => addPendingStamp(cache(), stamp)).toThrow(ZodError);
  });
  it('validates even a duplicate stamp before ignoring it', () => {
    expect(() => addPendingStamp(cache([pending()]), { ...pending(), visitedAt: 'bad' })).toThrow(
      ZodError,
    );
  });
  it('server rows replace confirmed values and remove only matching pending keys', () => {
    const input = freeze(
      cache(
        [pending(), pending('keep'), { ...pending(), segmentId: 'branch' }],
        [confirmed('start', EARLY), confirmed('old')],
      ),
    );
    const rows = freeze([confirmed('start', LATE, LATE), confirmed('new', LATE)]);
    const before = JSON.stringify(input);
    const result = confirmStamps(input, rows);
    expect(result.version).toBe(1);
    expect(result.userId).toBe(USER);
    expect(result.confirmed).toHaveLength(3);
    expect(result.confirmed).toEqual(
      expect.arrayContaining([
        confirmed('start', LATE, LATE),
        confirmed('old'),
        confirmed('new', LATE),
      ]),
    );
    expect(result.pending).toEqual([pending('keep'), { ...pending(), segmentId: 'branch' }]);
    expect(JSON.stringify(input)).toBe(before);
    expect(rows).toEqual([confirmed('start', LATE, LATE), confirmed('new', LATE)]);
  });
  it('confirming no rows preserves cache', () => {
    const input = freeze(cache([pending()], [confirmed('other')]));
    expect(confirmStamps(input, [])).toEqual(input);
  });
  it('rejects merging different users', () => {
    expect(() =>
      mergePassportCaches(cache(), { ...cache(), userId: '123e4567-e89b-42d3-a456-426614174001' }),
    ).toThrow(RangeError);
  });
  it('merges unions, resolves timestamps and removes confirmed pending keys without mutation', () => {
    const a = freeze(
      cache(
        [pending('p', LATE), pending('a'), pending('c')],
        [confirmed('c', LATE, EARLY), confirmed('tie', EARLY, LATE), confirmed('only-a')],
      ),
    );
    const b = freeze(
      cache(
        [pending('p', EARLY), pending('b'), pending('only-a')],
        [confirmed('c', EARLY, LATE), confirmed('tie', EARLY, EARLY), confirmed('only-b')],
      ),
    );
    const before = JSON.stringify([a, b]);
    const result = mergePassportCaches(a, b);
    expect(result.userId).toBe(USER);
    expect(result.version).toBe(1);
    expect(result.confirmed).toHaveLength(4);
    expect(result.confirmed).toEqual(
      expect.arrayContaining([
        confirmed('c', EARLY, LATE),
        confirmed('tie', EARLY, LATE),
        confirmed('only-a'),
        confirmed('only-b'),
      ]),
    );
    expect(result.pending).toHaveLength(3);
    expect(result.pending).toEqual(
      expect.arrayContaining([pending('p', EARLY), pending('a'), pending('b')]),
    );
    const reverse = mergePassportCaches(b, a);
    expect(reverse.confirmed.find((row) => row.stopId === 'tie')).toEqual(
      confirmed('tie', EARLY, EARLY),
    );
    expect(reverse.confirmed.find((row) => row.stopId === 'c')).toEqual(
      confirmed('c', EARLY, LATE),
    );
    expect(reverse.pending.find((row) => row.stopId === 'p')).toEqual(pending('p', EARLY));
    expect(JSON.stringify([a, b])).toBe(before);
  });
  it('compares timestamp instants across UTC formats with and without milliseconds', () => {
    const later = '2026-12-01T00:00:00.123Z';
    const a = freeze(cache([pending('queued', later)], [confirmed('accepted', later, later)]));
    const b = freeze(cache([pending('queued', EARLY)], [confirmed('accepted', EARLY, EARLY)]));
    const expected = cache([pending('queued', EARLY)], [confirmed('accepted', EARLY, EARLY)]);
    expect(mergePassportCaches(a, b)).toEqual(expected);
    expect(mergePassportCaches(b, a)).toEqual(expected);
  });
  it('counts catalog keys only, with confirmed taking precedence over pending', () => {
    const catalog = freeze([entry(), entry('next'), entry('third'), entry('start', 0, 'branch')]);
    const input = freeze(
      cache(
        [pending(), pending('next'), pending('unknown')],
        [confirmed(), confirmed('unknown'), { ...confirmed(), segmentId: 'branch' }],
      ),
    );
    expect(countPassport(catalog, input)).toEqual({ confirmed: 2, pending: 1, total: 4 });
    expect(countPassport([], input)).toEqual({ confirmed: 0, pending: 0, total: 0 });
    expect(countPassport(catalog, cache())).toEqual({ confirmed: 0, pending: 0, total: 4 });
  });
});

// Small key space deliberately produces overlaps across caches and between queues.
const keyArb: fc.Arbitrary<StampKey> = fc.record({
  networkId: fc.constantFrom('ha-giang', 'other-network'),
  segmentId: fc.constantFrom('main', 'branch'),
  stopId: fc.integer({ min: 0, max: 7 }).map((n) => `stop-${n}`),
});
const timeArb = fc
  .integer({ min: 0, max: 1_000_000 })
  .map((n) => new Date(Date.UTC(2026, 0, 1) + n * 1000).toISOString());
const pendingArb: fc.Arbitrary<PendingStamp> = fc
  .tuple(keyArb, timeArb)
  .map(([k, visitedAt]) => ({ ...k, visitedAt }));
const confirmedArb: fc.Arbitrary<ConfirmedStamp> = fc
  .tuple(pendingArb, timeArb)
  .map(([row, createdAt]) => ({ ...row, createdAt }));
const cacheArb: fc.Arbitrary<PassportCache> = fc
  .tuple(
    fc.uniqueArray(pendingArb, { selector: id, maxLength: 20 }),
    fc.uniqueArray(confirmedArb, { selector: id, maxLength: 20 }),
  )
  .map(([p, c]) => cache(p, c));
const catalogArb = fc.uniqueArray(keyArb, { selector: id, maxLength: 20 }).map((keys) =>
  keys.map((k, i): PassportCatalogEntry => ({
    ...k,
    name: k.stopId,
    kind: 'scenic',
    distM: i * 1000,
  })),
);

describe('passport properties over valid caches (100 runs each)', () => {
  it('merge is commutative for confirmed/pending key sets', () => {
    fc.assert(
      fc.property(cacheArb, cacheArb, (a, b) => {
        const ab = mergePassportCaches(a, b);
        const ba = mergePassportCaches(b, a);
        expect(ids(ab.confirmed)).toEqual(ids(ba.confirmed));
        expect(ids(ab.pending)).toEqual(ids(ba.pending));
      }),
      { numRuns: 100 },
    );
  });
  it('merge never loses a pending key unless confirmed', () => {
    fc.assert(
      fc.property(cacheArb, cacheArb, (a, b) => {
        const result = mergePassportCaches(a, b);
        const remaining = new Set(ids(result.pending));
        const accepted = new Set(ids(result.confirmed));
        for (const row of [...a.pending, ...b.pending])
          expect(remaining.has(id(row)) || accepted.has(id(row))).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
  it('confirm never loses a pending key unless confirmed', () => {
    fc.assert(
      fc.property(
        cacheArb,
        fc.uniqueArray(confirmedArb, { selector: id, maxLength: 20 }),
        (input, rows) => {
          const result = confirmStamps(input, rows);
          const remaining = new Set(ids(result.pending));
          const accepted = new Set(ids(result.confirmed));
          for (const row of input.pending)
            expect(remaining.has(id(row)) || accepted.has(id(row))).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });
  it('adding the same pending stamp twice equals once', () => {
    fc.assert(
      fc.property(cacheArb, pendingArb, (input, stamp) => {
        const once = addPendingStamp(input, stamp);
        expect(addPendingStamp(once, stamp)).toEqual(once);
      }),
      { numRuns: 100 },
    );
  });
  it('counts stay within catalog bounds', () => {
    fc.assert(
      fc.property(cacheArb, catalogArb, (input, catalog) => {
        const result = countPassport(catalog, input);
        expect(result.total).toBe(catalog.length);
        expect(result.confirmed).toBeGreaterThanOrEqual(0);
        expect(result.pending).toBeGreaterThanOrEqual(0);
        expect(result.confirmed + result.pending).toBeLessThanOrEqual(result.total);
      }),
      { numRuns: 100 },
    );
  });
});
