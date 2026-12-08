import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'zod';
import { handleYouTubeSearch } from '../../../packages/shared/src/music/youtube-search-handler.ts';
import {
  SearchReplySchema,
  type SearchReply,
} from '../../../packages/shared/src/music/youtube-search.ts';

const cors = {
  // Public browser clients authenticate with a bearer token, never cookies.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const CacheRowSchema = z.object({
  results: z.unknown(),
  fetched_at: z.iso.datetime({ offset: true }),
});
const CountSchema = z.object({ count: z.number().int().nonnegative() });
const RemainingSchema = z.number().int().min(-1);
const InputSchema = z.object({ query: z.unknown() }).strict();

function reply(body: SearchReply, status = 200): Response {
  return new Response(JSON.stringify(SearchReplySchema.parse(body)), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply({ status: 'error', reason: 'badQuery' }, 405);
  let input: unknown;
  try {
    input = InputSchema.parse(await request.json());
  } catch {
    return reply({ status: 'error', reason: 'badQuery' }, 400);
  }
  try {
    const url = Deno.env.get('SUPABASE_URL') ?? '';
    const authorization = request.headers.get('Authorization');
    if (!authorization) return reply({ status: 'error', reason: 'unauthorized' });
    const auth = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    // getUser verifies the token with Auth, including anonymous authenticated users.
    const { data: identity, error: authError } = await auth.auth.getUser();
    if (authError || !identity.user) return reply({ status: 'error', reason: 'unauthorized' });
    const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const result = await handleYouTubeSearch(input, {
      apiKey: Deno.env.get('YOUTUBE_API_KEY'),
      now: () => new Date(),
      userId: identity.user.id,
      cache: {
        async get(query) {
          const { data, error } = await db
            .from('youtube_search_cache')
            .select('results, fetched_at')
            .eq('query', query)
            .maybeSingle();
          if (error) throw new Error('cache_read');
          if (data === null) return null;
          const row = CacheRowSchema.parse(data);
          return { results: row.results, fetchedAt: new Date(row.fetched_at) };
        },
        async put(query, results) {
          const { error } = await db
            .from('youtube_search_cache')
            .upsert({ query, results, fetched_at: new Date().toISOString() });
          if (error) throw new Error('cache_write');
        },
      },
      usage: {
        async consume(user, day, limit) {
          const { data, error } = await db.rpc('consume_youtube_search', {
            p_user: user,
            p_day: day,
            p_limit: limit,
          });
          if (error) throw new Error('usage_reserve');
          return RemainingSchema.max(limit - 1).parse(data);
        },
        async remaining(user, day, limit) {
          const { data, error } = await db
            .from('youtube_search_usage')
            .select('count')
            .eq('user_id', user)
            .eq('day', day)
            .maybeSingle();
          if (error) throw new Error('usage_read');
          return data === null ? limit : Math.max(0, limit - CountSchema.parse(data).count);
        },
        async refund(user, day) {
          const { error } = await db.rpc('refund_youtube_search', { p_user: user, p_day: day });
          if (error) throw new Error('usage_refund');
        },
      },
      async fetchJson(url, signal) {
        // Bridge shared's minimal signal type to the runtime's native fetch signal.
        const controller = new AbortController();
        const abort = () => controller.abort();
        signal.addEventListener('abort', abort, { once: true });
        try {
          signal.throwIfAborted();
          const response = await fetch(url, { signal: controller.signal });
          const body: unknown = await response.json();
          return { status: response.status, body };
        } finally {
          signal.removeEventListener('abort', abort);
        }
      },
    });
    return reply(result);
  } catch {
    return reply({ status: 'error', reason: 'upstream' });
  }
});
