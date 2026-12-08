import { z } from 'zod';
import {
  DAILY_SEARCH_LIMIT,
  isCacheFresh,
  normalizeSearchQuery,
  parseYouTubeSearch,
  SearchReplySchema,
  searchDayKey,
  youtubeSearchUrl,
  type SearchReply,
  type YouTubeSearchResult,
} from './youtube-search.ts';

// Structural signal keeps shared independent of DOM ambient types in the game runtime.
export interface SearchAbortSignal {
  readonly aborted: boolean;
  throwIfAborted(): void;
  addEventListener(type: 'abort', listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}
declare const AbortSignal: { timeout(milliseconds: number): SearchAbortSignal };

export interface YouTubeSearchDeps {
  apiKey?: string;
  now(): Date;
  userId: string | null;
  cache: {
    get(query: string): Promise<{ results: unknown; fetchedAt: Date } | null>;
    put(query: string, results: YouTubeSearchResult[]): Promise<void>;
  };
  usage: {
    consume(user: string, day: string, limit: number): Promise<number>;
    remaining(user: string, day: string, limit: number): Promise<number>;
    refund(user: string, day: string): Promise<void>;
  };
  fetchJson(url: string, signal: SearchAbortSignal): Promise<{ status: number; body: unknown }>;
}

const InputSchema = z.object({ query: z.string() });
const QuotaSchema = z.object({
  error: z.object({ errors: z.array(z.object({ reason: z.string() })) }),
});
const ResultsSchema = SearchReplySchema.options[0].shape.results;

export async function handleYouTubeSearch(
  input: unknown,
  deps: YouTubeSearchDeps,
): Promise<SearchReply> {
  const error = (reason: Extract<SearchReply, { status: 'error' }>['reason']): SearchReply => ({
    status: 'error',
    reason,
  });
  if (deps.userId === null) return error('unauthorized');
  const parsed = InputSchema.safeParse(input);
  const query = parsed.success ? normalizeSearchQuery(parsed.data.query) : null;
  if (query === null) return error('badQuery');
  const user = deps.userId;
  const now = deps.now();
  // Keep the reservation's Vietnam day even if the upstream request crosses midnight.
  const day = searchDayKey(now);
  let reserved = false;
  try {
    const cached = await deps.cache.get(query);
    if (cached && isCacheFresh(cached.fetchedAt, now)) {
      return SearchReplySchema.parse({
        status: 'ok',
        results: ResultsSchema.parse(cached.results),
        cached: true,
        remaining: await deps.usage.remaining(user, day, DAILY_SEARCH_LIMIT),
      });
    }
    if (!deps.apiKey?.trim()) return error('notConfigured');
    const remaining = await deps.usage.consume(user, day, DAILY_SEARCH_LIMIT);
    if (remaining === -1) return error('rateLimited');
    reserved = true;
    const response = await deps.fetchJson(
      youtubeSearchUrl(deps.apiKey, query),
      AbortSignal.timeout(8000),
    );
    if (response.status === 403) {
      const quota = QuotaSchema.safeParse(response.body);
      if (
        quota.success &&
        quota.data.error.errors.some(({ reason }) =>
          ['quotaExceeded', 'dailyLimitExceeded'].includes(reason),
        )
      ) {
        reserved = false;
        await deps.usage.refund(user, day);
        return error('quota');
      }
    }
    if (response.status < 200 || response.status >= 300) throw new Error('upstream_status');
    const results = parseYouTubeSearch(response.body);
    reserved = false;
    try {
      await deps.cache.put(query, results);
    } catch {
      // Google already served this search: cache failure must neither refund its
      // allowance nor discard valid results, or repeated writes could bypass quota.
    }
    return SearchReplySchema.parse({ status: 'ok', results, cached: false, remaining });
  } catch {
    // Never expose provider responses, credentials, or database errors to the caller.
    if (reserved) {
      try {
        await deps.usage.refund(user, day);
      } catch {
        // A failed refund must still produce the public reply contract.
      }
    }
    return error('upstream');
  }
}
