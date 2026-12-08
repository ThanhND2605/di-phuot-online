import { z } from 'zod';

// The shared package uses ES2022 types without DOM/Node ambient declarations.
// URLSearchParams is a standard runtime API in both the browser and Node.
declare const URLSearchParams: {
  new (init: Record<string, string>): {
    set(name: string, value: string): void;
    toString(): string;
  };
};

const HttpsUrlSchema = z.url({ protocol: /^https$/, hostname: /.+/ });
const trackFields = {
  id: z.string(),
  title: z.string(),
  artist: z.string().optional(),
};
const remoteUrls = {
  streamUrl: HttpsUrlSchema,
  pageUrl: HttpsUrlSchema.optional(),
  licenseUrl: HttpsUrlSchema.optional(),
};

export const MusicTrackSchema = z.discriminatedUnion('source', [
  z.object({ ...trackFields, source: z.literal('radio'), ...remoteUrls }),
  z
    .object({
      ...trackFields,
      source: z.literal('youtube'),
      videoId: z
        .string()
        .regex(/^[A-Za-z0-9_-]{11}$/)
        .optional(),
      playlistId: z
        .string()
        .regex(/^[A-Za-z0-9_-]{10,64}$/)
        .optional(),
    })
    .refine((track) => track.videoId !== undefined || track.playlistId !== undefined, {
      path: ['videoId'],
      message: 'videoId or playlistId is required',
    }),
]);
export type MusicTrack = z.infer<typeof MusicTrackSchema>;

function validateLimit(limit: number): void {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new RangeError('limit must be an integer between 1 and 50');
  }
}

export function radioSearchPath(query: string, limit = 20): string {
  validateLimit(limit);
  const params = new URLSearchParams({
    countrycode: 'VN',
    is_https: 'true',
    hidebroken: 'true',
    order: 'votes',
    reverse: 'true',
    limit: String(limit),
  });
  const search = query.trim();
  if (search) params.set('name', search);
  return `/json/stations/search?${params}`;
}

// Radio Browser: https://de1.api.radio-browser.info/#struct-station
const StationSchema = z.object({
  stationuuid: z.string().trim().min(1),
  name: z.string().trim().min(1),
  url_resolved: HttpsUrlSchema,
  homepage: z.string().optional(),
  lastcheckok: z.literal(1),
  codec: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.enum(['MP3', 'AAC', 'AAC+'])),
  votes: z.number().int(),
});

export function pickPlayableStations(
  raw: unknown,
  limit = 20,
): Extract<MusicTrack, { source: 'radio' }>[] {
  validateLimit(limit);
  const stations = z
    .array(z.unknown(), { error: 'Radio Browser response must be an array' })
    .parse(raw)
    .flatMap((item) => {
      const parsed = StationSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    })
    .sort((a, b) => b.votes - a.votes);
  const streams = new Set<string>();
  const names = new Set<string>();
  const tracks: Extract<MusicTrack, { source: 'radio' }>[] = [];
  for (const station of stations) {
    const nameKey = station.name.toLowerCase();
    if (streams.has(station.url_resolved) || names.has(nameKey)) continue;
    streams.add(station.url_resolved);
    names.add(nameKey);
    const page = HttpsUrlSchema.safeParse(station.homepage);
    tracks.push({
      id: station.stationuuid,
      source: 'radio',
      title: station.name,
      streamUrl: station.url_resolved,
      ...(page.success ? { pageUrl: page.data } : {}),
    });
    if (tracks.length === limit) break;
  }
  return tracks;
}
