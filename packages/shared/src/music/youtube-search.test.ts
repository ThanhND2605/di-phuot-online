import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import {
  normalizeSearchQuery,
  youtubeSearchUrl,
  parseYouTubeSearch,
  SearchReplySchema,
  searchDayKey,
  DAILY_SEARCH_LIMIT,
  CACHE_TTL_MS,
  isCacheFresh,
} from './youtube-search.ts';

// Shared intentionally excludes DOM ambient declarations; URL exists in both target runtimes.
declare const URL: {
  new (url: string): {
    origin: string;
    pathname: string;
    hash: string;
    searchParams: Iterable<[string, string]> & {
      get(name: string): string | null;
      getAll(name: string): string[];
    };
  };
};

const videoId = 'dQw4w9WgXcQ';
const result = { videoId, title: 'Đi để trở về', channel: 'Music Channel' };
// search.list returns search resources: outer kind is NOT the resource type in id.kind.
// https://developers.google.com/youtube/v3/docs/search/list
// https://developers.google.com/youtube/v3/docs/search
const searchItem = {
  kind: 'youtube#searchResult',
  id: { kind: 'youtube#video', videoId },
  snippet: {
    title: result.title,
    channelTitle: result.channel,
    thumbnails: { default: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/default.jpg' } },
  },
};
const malformedVideoIds = ['', 'a'.repeat(10), 'a'.repeat(12), 'abc defghij', '<script>abc'];

function expectSchemaError(call: () => unknown, message: RegExp): void {
  expect(call).toThrow(ZodError);
  expect(call).toThrow(message);
}

describe('normalizeSearchQuery', () => {
  it('trims, collapses whitespace and lowercases Vietnamese', () => {
    expect(normalizeSearchQuery('  Đi Để   Trở VỀ ')).toBe('đi để trở về');
    expect(normalizeSearchQuery('\tĐi\nĐể\r\nTrở\u00a0VỀ\t')).toBe('đi để trở về');
  });
  it('normalizes decomposed and precomposed accents to NFC', () => {
    const query = 'Đi Để Trở VỀ';
    expect(normalizeSearchQuery(query.normalize('NFD'))).toBe('đi để trở về');
    expect(normalizeSearchQuery(query.normalize('NFC'))).toBe('đi để trở về');
  });
  it.each(['', ' ', '\t\n\r\u00a0'])('returns null for blank query %j', (query) => {
    expect(normalizeSearchQuery(query)).toBeNull();
  });
  it('accepts 100 normalized characters and rejects 101', () => {
    expect(normalizeSearchQuery(` ${'Ế'.repeat(100).normalize('NFD')} `)).toBe('ế'.repeat(100));
    expect(normalizeSearchQuery('a'.repeat(101))).toBeNull();
    expect(normalizeSearchQuery(`  ${'a'.repeat(100)}  `)).toBe('a'.repeat(100));
  });
});

describe('youtubeSearchUrl', () => {
  it('builds the requested HTTPS endpoint with all search filters and a trimmed key', () => {
    const url = new URL(youtubeSearchUrl(' \tserver-key\n', 'đi để trở về'));
    expect(url.origin).toBe('https://www.googleapis.com');
    expect(url.pathname).toBe('/youtube/v3/search');
    expect(url.hash).toBe('');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      maxResults: '10',
      q: 'đi để trở về',
      regionCode: 'VN',
      relevanceLanguage: 'vi',
      safeSearch: 'moderate',
      key: 'server-key',
    });
  });
  it.each([1, 25])('accepts inclusive maxResults boundary %i', (maxResults) => {
    const url = new URL(youtubeSearchUrl('key', 'song', maxResults));
    expect(url.searchParams.get('maxResults')).toBe(String(maxResults));
  });
  it.each(['', ' \t\n '])('rejects empty apiKey %j', (key) => {
    const call = () => youtubeSearchUrl(key, 'song');
    expect(call).toThrow(RangeError);
    expect(call).toThrow(/apiKey/);
  });
  it.each([0, -1, 26, 1.5, NaN, Infinity, -Infinity])(
    'rejects invalid maxResults %s',
    (maxResults) => {
      const call = () => youtubeSearchUrl('key', 'song', maxResults);
      expect(call).toThrow(RangeError);
      expect(call).toThrow(/maxResults/);
    },
  );
  it('round trips delimiters and prevents query/key parameter injection', () => {
    const query = 'Đi & key=evil # + ? &regionCode=US&maxResults=25';
    const key = 'key&safeSearch=none+#?';
    const url = new URL(youtubeSearchUrl(` ${key} `, query));
    expect(url.searchParams.getAll('q')).toEqual([query]);
    expect(url.searchParams.getAll('key')).toEqual([key]);
    expect(url.searchParams.getAll('regionCode')).toEqual(['VN']);
    expect(url.searchParams.getAll('maxResults')).toEqual(['10']);
    expect(url.searchParams.getAll('safeSearch')).toEqual(['moderate']);
    expect([...url.searchParams]).toHaveLength(9);
    expect(url.hash).toBe('');
  });
});

describe('parseYouTubeSearch', () => {
  it('maps search.list fields, not the outer kind, without changing the response', () => {
    const raw = { kind: 'youtube#searchListResponse', items: [searchItem] };
    const before = JSON.stringify(raw);
    Object.freeze(searchItem.id);
    Object.freeze(searchItem.snippet.thumbnails.default);
    Object.freeze(searchItem.snippet.thumbnails);
    Object.freeze(searchItem.snippet);
    Object.freeze(searchItem);
    Object.freeze(raw.items);
    Object.freeze(raw);
    expect(parseYouTubeSearch(raw)).toStrictEqual([
      { ...result, thumbnailUrl: searchItem.snippet.thumbnails.default.url },
    ]);
    expect(JSON.stringify(raw)).toBe(before);
  });
  it.each(['default', 'medium'])('accepts an HTTPS thumbnail from %s', (size) => {
    const thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/${size}.jpg`;
    expect(
      parseYouTubeSearch({
        items: [
          {
            ...searchItem,
            snippet: { ...searchItem.snippet, thumbnails: { [size]: { url: thumbnailUrl } } },
          },
        ],
      }),
    ).toStrictEqual([{ ...result, thumbnailUrl }]);
  });
  it('decodes HTML entities in title and channel exactly once', () => {
    expect(
      parseYouTubeSearch({
        items: [
          {
            ...searchItem,
            snippet: {
              title: 'Rock &amp; Roll &#39;90 &amp;amp;',
              channelTitle: '&quot;A&quot; &amp; B &#39;C&#39; &lt;Live&gt;',
            },
          },
        ],
      }),
    ).toStrictEqual([
      {
        videoId,
        title: "Rock & Roll '90 &amp;",
        channel: '"A" & B \'C\' <Live>',
      },
    ]);
  });
  it('retains valid rows in source order and skips malformed, nonvideo or empty-title rows', () => {
    const validSecond = {
      ...searchItem,
      id: { kind: 'youtube#video', videoId: 'abcdefgh_-0' },
      snippet: { title: 'Second', channelTitle: 'Second channel' },
    };
    const invalid = [
      null,
      1,
      [],
      {},
      { ...searchItem, id: { kind: 'youtube#video' } },
      ...malformedVideoIds.map((invalidId) => ({
        ...searchItem,
        id: { kind: 'youtube#video', videoId: invalidId },
      })),
      { ...searchItem, id: { kind: 'youtube#channel', videoId } },
      { ...searchItem, id: { kind: 'youtube#playlist', videoId } },
      { ...searchItem, snippet: { ...searchItem.snippet, title: '' } },
      { ...searchItem, snippet: { ...searchItem.snippet, title: ' \t ' } },
      { ...searchItem, snippet: { channelTitle: 'Missing title' } },
    ];
    expect(parseYouTubeSearch({ items: [searchItem, ...invalid, validSecond] })).toStrictEqual([
      { ...result, thumbnailUrl: searchItem.snippet.thumbnails.default.url },
      { videoId: 'abcdefgh_-0', title: 'Second', channel: 'Second channel' },
    ]);
  });
  it.each([
    'http://i.ytimg.com/default.jpg',
    'javascript:alert(1)',
    'data:image/png;base64,AA',
    'bad',
    '',
  ])('omits unsafe thumbnail %j without dropping the video', (url) => {
    expect(
      parseYouTubeSearch({
        items: [
          { ...searchItem, snippet: { ...searchItem.snippet, thumbnails: { default: { url } } } },
        ],
      }),
    ).toStrictEqual([result]);
  });
  it('allows a valid result with no thumbnails', () => {
    expect(
      parseYouTubeSearch({
        items: [{ ...searchItem, snippet: { title: result.title, channelTitle: result.channel } }],
      }),
    ).toStrictEqual([result]);
    expect(parseYouTubeSearch({ items: [] })).toEqual([]);
  });
  it.each([
    null,
    undefined,
    [],
    'response',
    1,
    {},
    { items: null },
    { items: {} },
    { items: 'videos' },
  ])('rejects a response without an items array: %j', (raw) => {
    expectSchemaError(() => parseYouTubeSearch(raw), /items|object/i);
  });
});

describe('SearchReplySchema', () => {
  it.each([false, true])(
    'accepts an ok reply with cached=%s and optional HTTPS thumbnail',
    (cached) => {
      const reply = {
        status: 'ok',
        results: [result, { ...result, thumbnailUrl: 'https://i.ytimg.com/default.jpg' }],
        cached,
        remaining: 9,
      };
      expect(SearchReplySchema.parse(reply)).toStrictEqual(reply);
    },
  );
  it('accepts an empty result set and remaining=0', () => {
    const reply = { status: 'ok', results: [], cached: false, remaining: 0 };
    expect(SearchReplySchema.parse(reply)).toEqual(reply);
  });
  it.each(['quota', 'rateLimited', 'badQuery', 'upstream', 'unauthorized', 'notConfigured'])(
    'accepts error reason %s',
    (reason) => {
      const reply = { status: 'error', reason };
      expect(SearchReplySchema.parse(reply)).toEqual(reply);
    },
  );
  it('rejects an unknown error reason', () => {
    expectSchemaError(
      () => SearchReplySchema.parse({ status: 'error', reason: 'unknown' }),
      /reason/,
    );
  });
  it.each([-1, 0.5, NaN, Infinity, '1'])('rejects invalid remaining %s', (remaining) => {
    expectSchemaError(
      () => SearchReplySchema.parse({ status: 'ok', results: [], cached: false, remaining }),
      /remaining/,
    );
  });
  it.each(malformedVideoIds)('rejects result with invalid videoId %j', (invalidId) => {
    expectSchemaError(
      () =>
        SearchReplySchema.parse({
          status: 'ok',
          results: [{ ...result, videoId: invalidId }],
          cached: false,
          remaining: 1,
        }),
      /videoId/,
    );
  });
  it.each(['http://i.ytimg.com/default.jpg', 'javascript:alert(1)'])(
    'rejects an unsafe result thumbnail %j',
    (thumbnailUrl) => {
      expectSchemaError(
        () =>
          SearchReplySchema.parse({
            status: 'ok',
            results: [{ ...result, thumbnailUrl }],
            cached: true,
            remaining: 0,
          }),
        /thumbnailUrl/,
      );
    },
  );
  it.each([
    { value: { status: 'ok', results: [], remaining: 1 }, field: /cached/ },
    { value: { status: 'ok', results: [], cached: 'true', remaining: 1 }, field: /cached/ },
    { value: { status: 'ok', results: [], cached: true }, field: /remaining/ },
    { value: { status: 'ok', cached: true, remaining: 1 }, field: /results/ },
    { value: { status: 'ok', results: {}, cached: true, remaining: 1 }, field: /results/ },
    { value: { status: 'error' }, field: /reason/ },
    { value: { status: 'other' }, field: /status/ },
  ])('rejects incomplete or mistyped reply $value', ({ value, field }) => {
    expectSchemaError(() => SearchReplySchema.parse(value), field);
  });
});

describe('searchDayKey', () => {
  it.each([
    ['2026-12-07T16:59:59Z', '2026-12-07'],
    ['2026-12-07T17:00:00Z', '2026-12-08'],
    ['2026-12-31T17:00:00Z', '2027-01-01'],
    ['2026-01-31T17:00:00Z', '2026-02-01'],
    ['2026-06-01T17:00:00Z', '2026-06-02'],
  ])('uses the Vietnamese calendar day for %s', (timestamp, expected) => {
    const date = new Date(timestamp);
    const before = date.getTime();
    expect(searchDayKey(date)).toBe(expected);
    expect(date.getTime()).toBe(before);
  });
});

describe('search limits / cache freshness', () => {
  it('sets 10 searches per day and a seven-day TTL', () => {
    expect(DAILY_SEARCH_LIMIT).toBe(10);
    expect(CACHE_TTL_MS).toBe(7 * 24 * 3600 * 1000);
    expect(CACHE_TTL_MS).toBe(604800000);
  });
  const nowMs = Date.parse('2026-12-08T12:00:00Z');
  it.each([
    { age: 0, fresh: true },
    { age: 1, fresh: true },
    { age: 604800000 - 1, fresh: true },
    { age: 604800000, fresh: false },
    { age: 604800000 + 1, fresh: false },
    { age: 8 * 24 * 3600 * 1000, fresh: false },
    { age: -1, fresh: true },
    { age: -5 * 60 * 1000, fresh: true },
    { age: -(5 * 60 * 1000 + 1), fresh: false },
  ])('returns $fresh for cache age $age ms including clock skew', ({ age, fresh }) => {
    const now = new Date(nowMs);
    const fetchedAt = new Date(nowMs - age);
    expect(isCacheFresh(fetchedAt, now)).toBe(fresh);
    expect(now.getTime()).toBe(nowMs);
    expect(fetchedAt.getTime()).toBe(nowMs - age);
  });
});
