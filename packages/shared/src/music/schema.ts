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
  z.object({ ...trackFields, source: z.literal('jamendo'), ...remoteUrls }),
  z.object({
    ...trackFields,
    source: z.literal('file'),
    streamUrl: z.string(),
    pageUrl: z.string().optional(),
    licenseUrl: z.string().optional(),
  }),
]);
export type MusicTrack = z.infer<typeof MusicTrackSchema>;

export const RADIO_DEFAULT_TAG = 'lofi';

function validateLimit(limit: number): void {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new RangeError('limit must be an integer between 1 and 50');
  }
}

export function radioSearchPath(query: string, limit = 20): string {
  validateLimit(limit);
  const params = new URLSearchParams({
    hidebroken: 'true',
    order: 'votes',
    reverse: 'true',
    limit: String(limit),
  });
  const search = query.trim();
  params.set(search ? 'name' : 'tag', search || RADIO_DEFAULT_TAG);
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

export function pickPlayableStations(raw: unknown, limit = 20): MusicTrack[] {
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
  const tracks: MusicTrack[] = [];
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

export function jamendoSearchUrl(clientId: string, query: string, limit = 20): string {
  validateLimit(limit);
  if (!clientId.trim()) throw new RangeError('Jamendo clientId must not be empty');
  const params = new URLSearchParams({
    client_id: clientId.trim(),
    format: 'json',
    limit: String(limit),
    audioformat: 'mp31',
    include: 'licenses',
  });
  const search = query.trim();
  params.set(search ? 'search' : 'tags', search || RADIO_DEFAULT_TAG);
  return `https://api.jamendo.com/v3.0/tracks/?${params}`;
}

export class JamendoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JamendoError';
  }
}

const JamendoEnvelopeSchema = z.object({
  headers: z.object({ status: z.string(), error_message: z.string() }),
  results: z.unknown(),
});

// https://developer.jamendo.com/v3.0/tracks: IDs are strings, audio is the stream.
const JamendoTrackSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  artist_name: z.string(),
  audio: HttpsUrlSchema,
  license_ccurl: HttpsUrlSchema.optional(),
  shareurl: HttpsUrlSchema.optional(),
});

export function parseJamendoTracks(raw: unknown): MusicTrack[] {
  const response = JamendoEnvelopeSchema.parse(raw);
  if (response.headers.status !== 'success') {
    throw new JamendoError(response.headers.error_message);
  }
  return z
    .array(z.unknown())
    .parse(response.results)
    .flatMap((item) => {
      const parsed = JamendoTrackSchema.safeParse(item);
      if (!parsed.success) return [];
      const track = parsed.data;
      return [
        {
          id: track.id,
          source: 'jamendo' as const,
          title: track.name,
          artist: track.artist_name,
          streamUrl: track.audio,
          ...(track.license_ccurl === undefined ? {} : { licenseUrl: track.license_ccurl }),
          ...(track.shareurl === undefined ? {} : { pageUrl: track.shareurl }),
        },
      ];
    });
}
