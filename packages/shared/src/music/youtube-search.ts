import { z } from 'zod';
import { MusicTrackSchema } from './schema.ts';

// Both target runtimes provide URLSearchParams; shared needs no DOM ambient types.
declare const URLSearchParams: {
  new (init: Record<string, string>): { toString(): string };
};

const VideoIdSchema = MusicTrackSchema.options[1].shape.videoId.unwrap();
const HttpsUrlSchema = z.url({ protocol: /^https$/, hostname: /.+/ });
const SearchResultSchema = z.object({
  videoId: VideoIdSchema,
  title: z.string().trim().min(1),
  channel: z.string(),
  thumbnailUrl: HttpsUrlSchema.optional(),
});
export type YouTubeSearchResult = z.infer<typeof SearchResultSchema>;

export const SearchReplySchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ok'),
    results: z.array(SearchResultSchema),
    cached: z.boolean(),
    remaining: z.number().int().nonnegative(),
  }),
  z.object({
    status: z.literal('error'),
    reason: z.enum([
      'quota',
      'rateLimited',
      'badQuery',
      'upstream',
      'unauthorized',
      'notConfigured',
    ]),
  }),
]);
export type SearchReply = z.infer<typeof SearchReplySchema>;

export const DAILY_SEARCH_LIMIT = 10;
export const CACHE_TTL_MS = 7 * 24 * 3600 * 1000;

export function normalizeSearchQuery(query: string): string | null {
  // NFC makes equivalent Vietnamese accents share a cache key and length limit.
  const normalized = query.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  return normalized.length > 0 && normalized.length <= 100 ? normalized : null;
}

export function youtubeSearchUrl(apiKey: string, query: string, maxResults = 10): string {
  const key = apiKey.trim();
  if (!key) throw new RangeError('apiKey must not be empty');
  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 25) {
    throw new RangeError('maxResults must be an integer between 1 and 25');
  }
  // Encoding each parameter prevents query text or credentials from adding filters.
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true',
    maxResults: String(maxResults),
    q: query,
    regionCode: 'VN',
    relevanceLanguage: 'vi',
    safeSearch: 'moderate',
    key,
  });
  return `https://www.googleapis.com/youtube/v3/search?${params}`;
}

const namedEntities: Readonly<Record<string, string>> = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: '\u00a0',
};

function decodeEntities(text: string): string {
  // A single replacement pass preserves escaped entities such as &amp;amp;.
  return text.replace(/&(#(?:[xX][\da-fA-F]+|\d+)|[a-zA-Z]+);/g, (entity: string, code: string) => {
    if (!code.startsWith('#')) return namedEntities[code] ?? entity;
    const hex = code[1]?.toLowerCase() === 'x';
    const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
    // Invalid Unicode scalar values must not throw while parsing an upstream row.
    if (point <= 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return entity;
    return String.fromCodePoint(point);
  });
}

const GoogleItemSchema = z.object({
  id: z.object({ kind: z.literal('youtube#video'), videoId: VideoIdSchema }),
  snippet: z.object({
    title: z.string().transform(decodeEntities).pipe(z.string().trim().min(1)),
    channelTitle: z.string().transform(decodeEntities),
    thumbnails: z.unknown().optional(),
  }),
});
const ThumbnailsSchema = z.object({
  default: z.unknown().optional(),
  medium: z.unknown().optional(),
});
const ThumbnailSchema = z.object({ url: HttpsUrlSchema });
const GoogleResponseSchema = z.object({ items: z.array(z.unknown()) });

export function parseYouTubeSearch(raw: unknown): YouTubeSearchResult[] {
  const response = GoogleResponseSchema.parse(raw);
  return response.items.flatMap((item) => {
    const parsed = GoogleItemSchema.safeParse(item);
    if (!parsed.success) return [];
    const { id, snippet } = parsed.data;
    const result: YouTubeSearchResult = {
      videoId: id.videoId,
      title: snippet.title,
      channel: snippet.channelTitle,
    };
    // Thumbnail failures are cosmetic and must not discard a playable video.
    const thumbnails = ThumbnailsSchema.safeParse(snippet.thumbnails);
    if (thumbnails.success) {
      for (const candidate of [thumbnails.data.default, thumbnails.data.medium]) {
        const thumbnail = ThumbnailSchema.safeParse(candidate);
        if (thumbnail.success) {
          result.thumbnailUrl = thumbnail.data.url;
          break;
        }
      }
    }
    return [result];
  });
}

export function searchDayKey(date: Date): string {
  // Vietnam uses UTC+7 without daylight saving; shift a copy to avoid host timezone state.
  return new Date(date.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

export function isCacheFresh(fetchedAt: Date, now: Date): boolean {
  const age = now.getTime() - fetchedAt.getTime();
  // Allow a small clock difference between the cache writer and reader.
  return age >= -5 * 60 * 1000 && age < CACHE_TTL_MS;
}
