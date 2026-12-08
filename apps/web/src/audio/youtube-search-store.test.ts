import { describe, expect, it, vi } from 'vitest';
import type { SearchReply, YouTubeSearchResult } from '@phuot/shared';
import { createSupabaseYouTubeSearchTransport } from '../lib/supabase';
import type { YouTubeSearchTransport } from '../lib/youtube-search-transport';
import { RoomTransportError } from '../net/room-transport';
import { YouTubeSearchStore, youtubeSearch } from './youtube-search-store';

vi.mock('../lib/supabase', () => ({ createSupabaseYouTubeSearchTransport: vi.fn() }));

function deferred() {
  let resolve!: (reply: SearchReply) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<SearchReply>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

const song: YouTubeSearchResult = {
  videoId: 'dQw4w9WgXcQ',
  title: 'Bài hát',
  channel: 'Channel',
  thumbnailUrl: 'https://example.com/thumbnail.jpg',
};

function ok(cached = false, remaining = 9): SearchReply {
  return { status: 'ok', results: [{ ...song }], cached, remaining };
}

function setup() {
  const search = vi.fn<YouTubeSearchTransport['search']>();
  const factory = vi.fn(() => ({ search }));
  const store = new YouTubeSearchStore(factory);
  return { store, search, factory };
}

describe('YouTubeSearchStore', () => {
  it('imports and constructs lazily with a stable frozen idle snapshot', () => {
    const { store, factory } = setup();
    const snapshot = store.getSnapshot();
    expect(snapshot).toEqual({
      status: 'idle',
      query: '',
      results: [],
      cached: false,
      remaining: null,
    });
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.results)).toBe(true);
    expect(store.getSnapshot()).toBe(snapshot);
    expect(youtubeSearch.getSnapshot()).toEqual(snapshot);
    expect(factory).not.toHaveBeenCalled();
    expect(createSupabaseYouTubeSearchTransport).not.toHaveBeenCalled();
  });

  it.each(['', '   ', 'x'.repeat(101)])(
    'rejects invalid query %j without transport',
    async (text) => {
      const { store, search, factory } = setup();
      await store.search(text);
      expect(store.getSnapshot()).toMatchObject({
        status: 'error',
        query: text,
        reason: 'badQuery',
      });
      expect(factory).not.toHaveBeenCalled();
      expect(search).not.toHaveBeenCalled();
    },
  );

  it.each([false, true])(
    'normalizes query and publishes immutable success (cached=%s)',
    async (cached) => {
      const { store, search, factory } = setup();
      const reply = ok(cached, cached ? 10 : 9);
      const pending = deferred();
      search.mockReturnValueOnce(pending.promise).mockResolvedValue(reply);
      const task = store.search('  BA\u0300I   Hát  ');
      expect(store.getSnapshot()).toEqual({
        status: 'loading',
        query: 'bài hát',
        results: [],
        cached: false,
        remaining: null,
      });
      expect(search).toHaveBeenCalledWith('bài hát', expect.any(AbortSignal));
      pending.resolve(reply);
      await task;
      const snapshot = store.getSnapshot();
      expect(snapshot).toEqual({ ...reply, query: 'bài hát' });
      expect(Object.isFrozen(snapshot)).toBe(true);
      expect(Object.isFrozen(snapshot.results)).toBe(true);
      expect(Object.isFrozen(snapshot.results[0])).toBe(true);
      if (reply.status !== 'ok') throw new Error('Expected successful fixture');
      reply.results.push({ ...song, title: 'Another' });
      const first = reply.results[0];
      if (first === undefined) throw new Error('Expected first result');
      first.title = 'Mutated';
      expect(snapshot.results).toEqual([song]);
      await store.search('second');
      expect(factory).toHaveBeenCalledTimes(1);
    },
  );

  it('clears old results and cached flag while loading, retaining known remaining', async () => {
    const { store, search } = setup();
    search.mockResolvedValueOnce(ok(true, 7));
    await store.search('old');
    const pending = deferred();
    search.mockReturnValueOnce(pending.promise);
    const task = store.search('new');
    expect(store.getSnapshot()).toEqual({
      status: 'loading',
      query: 'new',
      results: [],
      cached: false,
      remaining: 7,
    });
    pending.resolve({ status: 'ok', results: [], cached: false, remaining: 6 });
    await task;
    expect(store.getSnapshot()).toEqual({
      status: 'ok',
      query: 'new',
      results: [],
      cached: false,
      remaining: 6,
    });
  });

  it.each([
    'quota',
    'rateLimited',
    'badQuery',
    'upstream',
    'unauthorized',
    'notConfigured',
  ] as const)(
    'preserves reply error %s and only sets remaining to zero for rateLimited',
    async (reason) => {
      const { store, search } = setup();
      search.mockResolvedValueOnce(ok(false, 4)).mockResolvedValueOnce({ status: 'error', reason });
      await store.search('old');
      await store.search('new');
      expect(store.getSnapshot()).toEqual({
        status: 'error',
        query: 'new',
        results: [],
        cached: false,
        remaining: reason === 'rateLimited' ? 0 : 4,
        reason,
      });
    },
  );

  it.each([
    [new RoomTransportError('unconfigured'), 'unconfigured'],
    [new Error('youtube-search timeout'), 'timeout'],
    [new DOMException('Expired', 'TimeoutError'), 'timeout'],
    [new TypeError('Failed to fetch'), 'network'],
    [new DOMException('External abort', 'AbortError'), 'network'],
    ['unknown failure', 'network'],
  ] as const)('maps thrown %s to %s', async (error, reason) => {
    const { store, search } = setup();
    search.mockRejectedValueOnce(error);
    await store.search('song');
    expect(store.getSnapshot()).toMatchObject({ status: 'error', reason });
  });

  it('handles factory errors and retries lazy construction', async () => {
    const search = vi.fn<YouTubeSearchTransport['search']>().mockResolvedValue(ok());
    const factory = vi
      .fn<() => YouTubeSearchTransport>()
      .mockImplementationOnce(() => {
        throw new RoomTransportError('unconfigured');
      })
      .mockReturnValue({ search });
    const store = new YouTubeSearchStore(factory);
    await store.search('song');
    expect(store.getSnapshot().reason).toBe('unconfigured');
    await store.search('song');
    expect(store.getSnapshot().status).toBe('ok');
    expect(store.getSnapshot().reason).toBeUndefined();
  });

  it.each(['reply', 'error', 'abort'] as const)(
    'ignores late old %s when newer search wins',
    async (kind) => {
      const { store, search } = setup();
      const old = deferred();
      const newer = deferred();
      search.mockReturnValueOnce(old.promise).mockReturnValueOnce(newer.promise);
      const firstTask = store.search('first');
      const secondTask = store.search('second');
      const signal = search.mock.calls[0]?.[1];
      if (signal === undefined) throw new Error('Expected first request signal');
      expect(signal.aborted).toBe(true);
      newer.resolve(ok(true, 8));
      await secondTask;
      const snapshot = store.getSnapshot();
      if (kind === 'reply') old.resolve(ok(false, 9));
      else
        old.reject(
          kind === 'abort' ? new DOMException('Aborted', 'AbortError') : new Error('Late'),
        );
      await firstTask;
      expect(store.getSnapshot()).toBe(snapshot);
      expect(snapshot).toEqual({ ...ok(true, 8), query: 'second' });
    },
  );

  it('invalid input cancels and invalidates a pending valid search', async () => {
    const { store, search } = setup();
    const pending = deferred();
    search.mockReturnValueOnce(pending.promise);
    const task = store.search('song');
    await store.search('   ');
    const signal = search.mock.calls[0]?.[1];
    if (signal === undefined) throw new Error('Expected request signal');
    expect(signal.aborted).toBe(true);
    pending.resolve(ok());
    await task;
    expect(store.getSnapshot()).toMatchObject({ status: 'error', reason: 'badQuery' });
  });

  it('clear aborts, returns to idle, retains remaining and ignores late completion', async () => {
    const { store, search } = setup();
    const pending = deferred();
    search.mockResolvedValueOnce(ok(false, 3)).mockReturnValueOnce(pending.promise);
    await store.search('old');
    const task = store.search('new');
    store.clear();
    const snapshot = store.getSnapshot();
    expect(snapshot).toEqual({
      status: 'idle',
      query: '',
      results: [],
      cached: false,
      remaining: 3,
    });
    const signal = search.mock.calls[1]?.[1];
    if (signal === undefined) throw new Error('Expected request signal');
    expect(signal.aborted).toBe(true);
    pending.reject(new DOMException('Aborted', 'AbortError'));
    await task;
    expect(store.getSnapshot()).toBe(snapshot);
    store.clear();
    expect(store.getSnapshot()).toBe(snapshot);
  });

  it('notifies exactly on changes and stops after unsubscribe', async () => {
    const { store, search } = setup();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.clear();
    expect(listener).toHaveBeenCalledTimes(0);
    await store.search(' ');
    const snapshot = store.getSnapshot();
    await store.search(' ');
    expect(store.getSnapshot()).toBe(snapshot);
    expect(listener).toHaveBeenCalledTimes(1);
    search.mockResolvedValueOnce(ok());
    await store.search('song');
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    store.clear();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('does not notify for identical loading snapshots while still replacing requests', async () => {
    const { store, search } = setup();
    const old = deferred();
    search.mockReturnValueOnce(old.promise).mockResolvedValueOnce(ok());
    const listener = vi.fn();
    store.subscribe(listener);
    const first = store.search('song');
    const snapshot = store.getSnapshot();
    const second = store.search('song');
    expect(store.getSnapshot()).toBe(snapshot);
    expect(listener).toHaveBeenCalledTimes(1);
    await second;
    old.resolve(ok());
    await first;
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('dispose aborts, removes listeners and makes subsequent operations inert', async () => {
    const { store, search } = setup();
    const pending = deferred();
    search.mockReturnValueOnce(pending.promise);
    const listener = vi.fn();
    store.subscribe(listener);
    const task = store.search('song');
    const snapshot = store.getSnapshot();
    store.dispose();
    const signal = search.mock.calls[0]?.[1];
    if (signal === undefined) throw new Error('Expected request signal');
    expect(signal.aborted).toBe(true);
    pending.resolve(ok());
    await task;
    store.dispose();
    store.subscribe(listener);
    store.clear();
    await store.search('other');
    expect(store.getSnapshot()).toBe(snapshot);
    expect(search).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('allows a loading listener to clear before starting transport', async () => {
    const { store, factory } = setup();
    store.subscribe(() => {
      if (store.getSnapshot().status === 'loading') store.clear();
    });
    await store.search('song');
    expect(store.getSnapshot().status).toBe('idle');
    expect(factory).not.toHaveBeenCalled();
  });
});
