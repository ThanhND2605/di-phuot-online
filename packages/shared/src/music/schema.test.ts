import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ZodError } from 'zod';

// Minimal runtime URL surface; shared intentionally excludes DOM ambient types.
declare const URL: {
  new (
    url: string,
    base?: string,
  ): {
    origin: string;
    pathname: string;
    protocol: string;
    searchParams: Iterable<[string, string]> & {
      get(name: string): string | null;
      getAll(name: string): string[];
      has(name: string): boolean;
    };
  };
};
import { MusicTrackSchema, pickPlayableStations, radioSearchPath } from './schema.ts';

// Fields follow the station example at https://de1.api.radio-browser.info/.
const station = {
  stationuuid: '01234567-89ab-cdef-0123-456789abcdef',
  name: ' Best Radio ',
  url: 'http://www.example.com/test.pls',
  url_resolved: 'https://stream.example.com/mp3_128',
  homepage: 'https://www.example.com',
  votes: 10,
  codec: 'MP3',
  lastcheckok: 1,
};

const unsafeUrls = [
  'http://example.com/audio',
  'javascript:alert(1)',
  'data:audio/mp3;base64,AA',
  'bad',
];

const videoId = 'dQw4w9WgXcQ';
const playlistId = 'PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG';

describe('MusicTrackSchema', () => {
  it('accepts an HTTPS radio track with all URL fields', () => {
    const track = {
      id: 'radio',
      source: 'radio',
      title: 'Radio',
      streamUrl: 'https://a.test/stream',
      pageUrl: 'https://a.test/page',
      licenseUrl: 'https://a.test/license',
    };
    expect(MusicTrackSchema.parse(track)).toEqual(track);
  });

  it('requires HTTPS in all radio URL fields', () => {
    for (const field of ['streamUrl', 'pageUrl', 'licenseUrl']) {
      for (const url of unsafeUrls) {
        const parse = () =>
          MusicTrackSchema.parse({
            id: 'radio',
            source: 'radio',
            title: 'Radio',
            streamUrl: 'https://a.test/stream',
            [field]: url,
          });
        expect(parse).toThrow(ZodError);
        expect(parse).toThrow(new RegExp(field));
      }
    }
  });

  it.each([{ videoId }, { playlistId }, { videoId, playlistId }])(
    'accepts YouTube identifiers without adding undefined keys: %j',
    (ids) => {
      const track = { id: 'youtube', source: 'youtube', title: 'YouTube', ...ids };
      const parsed = MusicTrackSchema.parse(track);
      expect(parsed).toEqual(track);
      expect(parsed).toStrictEqual(track);
    },
  );

  it('rejects YouTube tracks without either identifier', () => {
    const parse = () =>
      MusicTrackSchema.parse({ id: 'youtube', source: 'youtube', title: 'YouTube' });
    expect(parse).toThrow(ZodError);
    expect(parse).toThrow(/videoId|playlistId/);
  });

  it.each(['a'.repeat(10), 'a'.repeat(12), 'abc def ghij', 'abc defghij', '<script>abc'])(
    'rejects malformed YouTube videoId %j even with a valid playlist',
    (invalidVideoId) => {
      const parse = () =>
        MusicTrackSchema.parse({
          id: 'youtube',
          source: 'youtube',
          title: 'YouTube',
          videoId: invalidVideoId,
          playlistId,
        });
      expect(parse).toThrow(ZodError);
      expect(parse).toThrow(/videoId/);
    },
  );

  it.each(['', 'a'.repeat(9), 'a'.repeat(65), 'PLabc defgh', '<script>ab'])(
    'rejects malformed YouTube playlistId %j even with a valid video',
    (invalidPlaylistId) => {
      const parse = () =>
        MusicTrackSchema.parse({
          id: 'youtube',
          source: 'youtube',
          title: 'YouTube',
          videoId,
          playlistId: invalidPlaylistId,
        });
      expect(parse).toThrow(ZodError);
      expect(parse).toThrow(/playlistId/);
    },
  );

  it.each([
    { id: 'old-jamendo', source: 'jamendo', title: 'Old track', streamUrl: 'https://a.test/old' },
    { id: 'old-file', source: 'file', title: 'Old track', streamUrl: 'blob:local' },
  ])('rejects retired source in persisted track %j', (track) => {
    const parse = () => MusicTrackSchema.parse(track);
    expect(parse).toThrow(ZodError);
    expect(parse).toThrow(/source/);
  });
});

describe('radioSearchPath', () => {
  it.each(['', ' \t\n '])('searches only HTTPS Vietnamese stations for blank query %j', (query) => {
    const radio = new URL(radioSearchPath(query), 'https://de1.api.radio-browser.info');
    expect(radio.pathname).toBe('/json/stations/search');
    expect(Object.fromEntries(radio.searchParams)).toEqual({
      countrycode: 'VN',
      is_https: 'true',
      hidebroken: 'true',
      order: 'votes',
      reverse: 'true',
      limit: '20',
    });
  });

  it.each([50, 1])('trims and round trips Vietnamese and delimiters with limit %i', (limit) => {
    const query = 'VOV giao thông & nhạc + tin?#';
    const radio = new URL(radioSearchPath(` \t${query} \n`, limit), 'https://example.com');
    expect(radio.pathname).toBe('/json/stations/search');
    expect(Object.fromEntries(radio.searchParams)).toEqual({
      countrycode: 'VN',
      is_https: 'true',
      hidebroken: 'true',
      order: 'votes',
      reverse: 'true',
      limit: String(limit),
      name: query,
    });
  });

  it('does not allow query text to inject a different country', () => {
    const radio = new URL(radioSearchPath('x&countrycode=US'), 'https://example.com');
    expect(radio.searchParams.get('name')).toBe('x&countrycode=US');
    expect(radio.searchParams.get('countrycode')).toBe('VN');
    expect(radio.searchParams.getAll('countrycode')).toEqual(['VN']);
    expect(radio.searchParams.getAll('countrycode')).not.toContain('US');
    expect(radio.searchParams.get('is_https')).toBe('true');
    expect(radio.searchParams.has('tag')).toBe(false);
  });

  it.each([0, -1, 51, 1.5, NaN, Infinity, -Infinity])(
    'rejects invalid limit %s everywhere',
    (limit) => {
      for (const call of [
        () => radioSearchPath('', limit),
        () => pickPlayableStations([], limit),
      ]) {
        expect(call).toThrow(RangeError);
        expect(call).toThrow(/limit.*integer.*1.*50/);
      }
    },
  );
});

describe('pickPlayableStations', () => {
  it('maps resolved streams, trims titles, and accepts MP3/AAC/AAC+', () => {
    for (const codec of ['MP3', 'AAC', 'AAC+', ' aac+ ']) {
      expect(pickPlayableStations([{ ...station, codec }])).toEqual([
        {
          id: station.stationuuid,
          source: 'radio',
          title: 'Best Radio',
          streamUrl: station.url_resolved,
          pageUrl: station.homepage,
        },
      ]);
    }
  });

  it('sorts before deduplication and limiting, keeping the highest vote duplicate', () => {
    const rows = [
      { ...station, votes: 1 },
      { ...station, name: 'Second', url_resolved: 'https://a.test/2', votes: 8 },
      {
        ...station,
        stationuuid: 'winner',
        name: ' BEST RADIO ',
        url_resolved: 'https://a.test/3',
        votes: 20,
      },
      { ...station, name: 'Same stream', url_resolved: 'https://a.test/3', votes: 19 },
    ];
    expect(pickPlayableStations(rows).map((track) => track.title)).toEqual([
      'BEST RADIO',
      'Second',
    ]);
    expect(pickPlayableStations(rows, 1).map((track) => track.id)).toEqual(['winner']);
    expect(rows.map((row) => row.votes)).toEqual([1, 8, 20, 19]);
  });

  it('skips malformed rows and unplayable streams', () => {
    const invalid = [
      null,
      1,
      [],
      {},
      { ...station, name: '  ' },
      { ...station, votes: '10' },
      { ...station, lastcheckok: 0 },
      { ...station, lastcheckok: '1' },
      { ...station, codec: 'UNKNOWN' },
      { ...station, stationuuid: '' },
      ...unsafeUrls.map((url_resolved) => ({ ...station, url_resolved })),
    ];
    expect(pickPlayableStations([...invalid, station])).toHaveLength(1);
    expect(pickPlayableStations([])).toEqual([]);
    expect(pickPlayableStations([{ ...station, homepage: 'javascript:alert(1)' }])).toEqual([
      {
        id: station.stationuuid,
        source: 'radio',
        title: 'Best Radio',
        streamUrl: station.url_resolved,
      },
    ]);
  });

  it.each([null, {}, 'stations', 7])('rejects a non-array root %j', (raw) => {
    expect(() => pickPlayableStations(raw)).toThrow(ZodError);
    expect(() => pickPlayableStations(raw)).toThrow(/Radio Browser response must be an array/);
  });

  it('defaults to 20 and accepts inclusive limit boundaries', () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({
      ...station,
      name: `Radio ${i}`,
      url_resolved: `https://a.test/${i}`,
    }));
    expect(pickPlayableStations(rows)).toHaveLength(20);
    expect(pickPlayableStations(rows, 1)).toHaveLength(1);
    expect(pickPlayableStations(rows, 50)).toHaveLength(50);
  });

  it('always returns HTTPS, unique streams and names within the limit (property)', () => {
    const row = fc.record({
      stationuuid: fc.uuid(),
      name: fc.constantFrom('Lofi', ' lofi ', 'LOFI', 'Jazz', ' Chill ', ''),
      url_resolved: fc.constantFrom(
        'https://a.test/1',
        'https://a.test/2',
        'http://a.test/1',
        'javascript:alert(1)',
      ),
      votes: fc.integer(),
      codec: fc.constantFrom('MP3', 'AAC', 'AAC+', 'UNKNOWN'),
      lastcheckok: fc.integer({ min: 0, max: 1 }),
    });
    fc.assert(
      fc.property(
        fc.array(fc.oneof(row, fc.jsonValue()), { maxLength: 100 }),
        fc.integer({ min: 1, max: 50 }),
        (raw, limit) => {
          const tracks = pickPlayableStations(raw, limit);
          expect(tracks.length).toBeLessThanOrEqual(limit);
          expect(new Set(tracks.map((track) => track.streamUrl)).size).toBe(tracks.length);
          expect(new Set(tracks.map((track) => track.title.trim().toLowerCase())).size).toBe(
            tracks.length,
          );
          for (const track of tracks) {
            expect(new URL(track.streamUrl).protocol).toBe('https:');
            expect(MusicTrackSchema.parse(track)).toEqual(track);
          }
        },
      ),
    );
  });
});
