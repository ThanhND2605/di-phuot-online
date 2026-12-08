import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  handleYouTubeSearch,
  type SearchAbortSignal,
  type YouTubeSearchDeps,
} from './youtube-search-handler.ts';
import { CACHE_TTL_MS, SearchReplySchema } from './youtube-search.ts';

declare const AbortSignal: { timeout(milliseconds: number): SearchAbortSignal };
declare const AbortController: {
  new (): { signal: SearchAbortSignal; abort(): void };
};

const now = new Date('2026-12-08T17:00:00Z');
const result = { videoId: 'dQw4w9WgXcQ', title: 'Song', channel: 'Artist' };
const google = {
  items: [
    {
      id: { kind: 'youtube#video', videoId: result.videoId },
      snippet: { title: 'Song', channelTitle: 'Artist' },
    },
  ],
};
function fixture() {
  const deps = {
    apiKey: 'secret',
    now: () => now,
    userId: 'user' as string | null,
    cache: {
      get: vi.fn<YouTubeSearchDeps['cache']['get']>().mockResolvedValue(null),
      put: vi.fn<YouTubeSearchDeps['cache']['put']>().mockResolvedValue(undefined),
    },
    usage: {
      consume: vi.fn<YouTubeSearchDeps['usage']['consume']>().mockResolvedValue(9),
      remaining: vi.fn<YouTubeSearchDeps['usage']['remaining']>().mockResolvedValue(4),
      refund: vi.fn<YouTubeSearchDeps['usage']['refund']>().mockResolvedValue(undefined),
    },
    fetchJson: vi
      .fn<YouTubeSearchDeps['fetchJson']>()
      .mockResolvedValue({ status: 200, body: google }),
  };
  const run = async (input: unknown = { query: '  SONG  ' }) => {
    const reply = await handleYouTubeSearch(input, deps);
    expect(SearchReplySchema.parse(reply)).toEqual(reply);
    return reply;
  };
  return { deps, run };
}

afterEach(() => {
  vi.useRealTimers();
});
describe('handleYouTubeSearch', () => {
  it('requires a user before accessing dependencies', async () => {
    const { deps, run } = fixture();
    deps.userId = null;
    expect(await run()).toEqual({ status: 'error', reason: 'unauthorized' });
    expect(deps.cache.get).not.toHaveBeenCalled();
    expect(deps.usage.consume).not.toHaveBeenCalled();
  });
  it.each([
    null,
    {},
    { query: 1 },
    { query: '' },
    { query: ' '.repeat(3) },
    { query: 'x'.repeat(101) },
  ])('rejects invalid input %j', async (input) => {
    const { deps, run } = fixture();
    expect(await run(input)).toEqual({ status: 'error', reason: 'badQuery' });
    expect(deps.cache.get).not.toHaveBeenCalled();
    expect(deps.usage.consume).not.toHaveBeenCalled();
  });
  it('serves fresh cache without a key, reservation or Google request', async () => {
    const { deps, run } = fixture();
    deps.apiKey = '';
    deps.cache.get.mockResolvedValue({
      results: [result],
      fetchedAt: new Date(now.getTime() - CACHE_TTL_MS + 1),
    });
    expect(await run()).toEqual({ status: 'ok', results: [result], cached: true, remaining: 4 });
    expect(deps.cache.get).toHaveBeenCalledWith('song');
    expect(deps.usage.remaining).toHaveBeenCalledWith('user', '2026-12-09', 10);
    expect(deps.usage.consume).not.toHaveBeenCalled();
    expect(deps.fetchJson).not.toHaveBeenCalled();
    expect(deps.cache.put).not.toHaveBeenCalled();
    expect(deps.usage.refund).not.toHaveBeenCalled();
  });
  it.each([undefined, '', '   '])('does not reserve without key %j', async (key) => {
    const { deps, run } = fixture();
    const custom: YouTubeSearchDeps = { ...deps, apiKey: key };
    expect(await handleYouTubeSearch({ query: 'song' }, custom)).toEqual({
      status: 'error',
      reason: 'notConfigured',
    });
    expect(deps.usage.consume).not.toHaveBeenCalled();
    expect(await run()).toMatchObject({ status: 'ok' });
  });
  it('reserves and caches at the exact expiry boundary', async () => {
    const { deps, run } = fixture();
    deps.cache.get.mockResolvedValue({
      results: [],
      fetchedAt: new Date(now.getTime() - CACHE_TTL_MS),
    });
    expect(await run()).toEqual({ status: 'ok', results: [result], cached: false, remaining: 9 });
    expect(deps.usage.consume).toHaveBeenCalledWith('user', '2026-12-09', 10);
    expect(deps.cache.put).toHaveBeenCalledWith('song', [result]);
    const call = deps.fetchJson.mock.calls[0];
    if (call === undefined) throw new Error('missing Google call');
    expect(call[0]).toContain('q=song');
    expect(call[1].aborted).toBe(false);
    expect(deps.usage.refund).not.toHaveBeenCalled();
  });
  it('does not call Google when allowance is exhausted', async () => {
    const { deps, run } = fixture();
    deps.usage.consume.mockResolvedValue(-1);
    expect(await run()).toEqual({ status: 'error', reason: 'rateLimited' });
    expect(deps.fetchJson).not.toHaveBeenCalled();
    expect(deps.usage.refund).not.toHaveBeenCalled();
  });
  it.each(['quotaExceeded', 'dailyLimitExceeded'])('refunds quota error %s', async (reason) => {
    const { deps, run } = fixture();
    deps.fetchJson.mockResolvedValue({ status: 403, body: { error: { errors: [{ reason }] } } });
    expect(await run()).toEqual({ status: 'error', reason: 'quota' });
    expect(deps.usage.refund).toHaveBeenCalledExactlyOnceWith('user', '2026-12-09');
    expect(deps.cache.put).not.toHaveBeenCalled();
  });
  it.each([500, 503, 403, 400, 429])('refunds non-success status %s', async (status) => {
    const { deps, run } = fixture();
    deps.fetchJson.mockResolvedValue({ status, body: { error: 'provider detail' } });
    expect(await run()).toEqual({ status: 'error', reason: 'upstream' });
    expect(deps.usage.refund).toHaveBeenCalledExactlyOnceWith('user', '2026-12-09');
    expect(deps.cache.put).not.toHaveBeenCalled();
  });
  it.each(['network', 'parse', 'write'])('refunds %s failures', async (kind) => {
    const { deps, run } = fixture();
    if (kind === 'network') deps.fetchJson.mockRejectedValue(new Error('network'));
    if (kind === 'parse') deps.fetchJson.mockResolvedValue({ status: 200, body: {} });
    if (kind === 'write') deps.cache.put.mockRejectedValue(new Error('database'));
    if (kind === 'write') {
      expect(await run()).toEqual({ status: 'ok', results: [result], cached: false, remaining: 9 });
      expect(deps.usage.refund).not.toHaveBeenCalled();
    } else {
      expect(await run()).toEqual({ status: 'error', reason: 'upstream' });
      expect(deps.usage.refund).toHaveBeenCalledExactlyOnceWith('user', '2026-12-09');
    }
  });
  it('keeps a successful Google reservation when cache writes fail', async () => {
    const { deps, run } = fixture();
    deps.cache.put.mockRejectedValue(new Error('database'));
    expect(await run()).toEqual({ status: 'ok', results: [result], cached: false, remaining: 9 });
    expect(deps.usage.consume).toHaveBeenCalledTimes(1);
    expect(deps.fetchJson).toHaveBeenCalledTimes(1);
    expect(deps.usage.refund).not.toHaveBeenCalled();
  });
  it('limits Google to ten calls even when every cache write fails', async () => {
    const { deps, run } = fixture();
    let used = 0;
    deps.usage.consume.mockImplementation(async (_user, _day, limit) => {
      if (used >= limit) return -1;
      return limit - ++used;
    });
    deps.usage.refund.mockImplementation(async () => {
      used--;
    });
    deps.cache.put.mockRejectedValue(new Error('database'));
    const replies = [];
    for (let index = 0; index < 11; index++) replies.push(await run());
    expect(replies[10]).toEqual({ status: 'error', reason: 'rateLimited' });
    expect(replies.slice(0, 10)).toEqual(
      Array.from({ length: 10 }, (_, index) => ({
        status: 'ok',
        results: [result],
        cached: false,
        remaining: 9 - index,
      })),
    );
    expect(deps.usage.consume).toHaveBeenCalledTimes(11);
    expect(deps.fetchJson).toHaveBeenCalledTimes(10);
    expect(deps.usage.refund).not.toHaveBeenCalled();
    expect(used).toBe(10);
  });
  it('passes an abort signal with an eight second deadline', async () => {
    const { deps, run } = fixture();
    // Mock the platform clock so no real eight-second wait is needed.
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    deps.fetchJson.mockImplementation(async (_url, signal) => {
      controller.abort();
      signal.throwIfAborted();
      return { status: 200, body: google };
    });
    expect(await run()).toEqual({ status: 'error', reason: 'upstream' });
    expect(timeout).toHaveBeenCalledExactlyOnceWith(8000);
    expect(deps.usage.refund).toHaveBeenCalledTimes(1);
    timeout.mockRestore();
  });
  it('does not refund a failed reservation', async () => {
    const { deps, run } = fixture();
    deps.usage.consume.mockRejectedValue(new Error('database'));
    expect(await run()).toEqual({ status: 'error', reason: 'upstream' });
    expect(deps.fetchJson).not.toHaveBeenCalled();
    expect(deps.usage.refund).not.toHaveBeenCalled();
  });
  it('does not retry a failed quota refund', async () => {
    const { deps, run } = fixture();
    deps.fetchJson.mockResolvedValue({
      status: 403,
      body: { error: { errors: [{ reason: 'quotaExceeded' }] } },
    });
    deps.usage.refund.mockRejectedValue(new Error('database'));
    expect(await run()).toEqual({ status: 'error', reason: 'upstream' });
    expect(deps.usage.refund).toHaveBeenCalledExactlyOnceWith('user', '2026-12-09');
  });
  it('contains storage and refund failures in the public contract', async () => {
    const { deps, run } = fixture();
    deps.cache.get.mockRejectedValue(new Error('database'));
    expect(await run()).toEqual({ status: 'error', reason: 'upstream' });
    expect(deps.usage.refund).not.toHaveBeenCalled();
    deps.cache.get.mockResolvedValue(null);
    deps.fetchJson.mockRejectedValue(new Error('network'));
    deps.usage.refund.mockRejectedValue(new Error('refund'));
    expect(await run()).toEqual({ status: 'error', reason: 'upstream' });
    expect(deps.usage.refund).toHaveBeenCalledTimes(1);
  });
});
