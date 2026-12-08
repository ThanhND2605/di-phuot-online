import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSupabaseYouTubeSearchTransport, type SupabaseYouTubeSearchClient } from './supabase';

function fakeClient(
  data: unknown = { status: 'ok', results: [], cached: false, remaining: 9 },
  error: unknown = null,
) {
  return {
    auth: {
      getSession: vi
        .fn()
        .mockResolvedValue({ data: { session: { user: { id: 'guest-1' } } }, error: null }),
      signInAnonymously: vi
        .fn()
        .mockResolvedValue({ data: { user: { id: 'guest-1' } }, error: null }),
    },
    functions: {
      invoke: vi.fn().mockResolvedValue({ data, error }),
    },
  } satisfies SupabaseYouTubeSearchClient;
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('YouTube search transport', () => {
  it('does not invoke Supabase when configuration is missing', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    const reply = await createSupabaseYouTubeSearchTransport().search('song');
    expect(reply).toEqual({ status: 'error', reason: 'notConfigured' });
  });

  it('sends the trimmed query to the expected function and returns the validated reply', async () => {
    const client = fakeClient({ status: 'error', reason: 'quota' });
    const reply = await createSupabaseYouTubeSearchTransport(client).search('  bài hát  ');
    expect(reply).toEqual({ status: 'error', reason: 'quota' });
    expect(client.functions.invoke).toHaveBeenCalledWith('youtube-search', {
      body: { query: 'bài hát' },
      signal: expect.any(AbortSignal),
    });
  });

  it('creates an anonymous session when no session exists', async () => {
    const client = fakeClient();
    client.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    const reply = await createSupabaseYouTubeSearchTransport(client).search('song');
    expect(reply).toEqual({ status: 'ok', results: [], cached: false, remaining: 9 });
    expect(client.auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  it('returns unauthorized when anonymous sign-in fails', async () => {
    const client = fakeClient();
    client.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    client.auth.signInAnonymously.mockResolvedValue({
      data: { user: null },
      error: { message: 'denied' },
    });
    expect(await createSupabaseYouTubeSearchTransport(client).search('song')).toEqual({
      status: 'error',
      reason: 'unauthorized',
    });
    expect(client.functions.invoke).not.toHaveBeenCalled();
  });

  it.each(['', '   '])('rejects blank query %j before invoking', async (query) => {
    const client = fakeClient();
    expect(await createSupabaseYouTubeSearchTransport(client).search(query)).toEqual({
      status: 'error',
      reason: 'badQuery',
    });
    expect(client.functions.invoke).not.toHaveBeenCalled();
  });

  it('maps malformed replies and invocation errors to upstream', async () => {
    const malformed = fakeClient({ status: 'ok', results: 'bad', cached: false, remaining: 9 });
    expect(await createSupabaseYouTubeSearchTransport(malformed).search('song')).toEqual({
      status: 'error',
      reason: 'upstream',
    });
    const failed = fakeClient(undefined, new Error('HTTP failed'));
    expect(await createSupabaseYouTubeSearchTransport(failed).search('song')).toEqual({
      status: 'error',
      reason: 'upstream',
    });
  });

  it('maps request timeout to upstream and caller abort to AbortError', async () => {
    vi.useFakeTimers();
    const client = fakeClient();
    client.functions.invoke.mockImplementation(() => new Promise(() => {}));
    const timed = createSupabaseYouTubeSearchTransport(client).search('song');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await timed).toEqual({ status: 'error', reason: 'upstream' });

    const controller = new AbortController();
    const aborted = createSupabaseYouTubeSearchTransport(client).search('song', controller.signal);
    controller.abort();
    let caught: unknown;
    try {
      await aborted;
    } catch (error) {
      caught = error;
    }
    if (!(caught instanceof DOMException)) throw new Error('Expected DOMException');
    expect(caught.name).toBe('AbortError');
  });
});
