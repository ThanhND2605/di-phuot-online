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
      has(name: string): boolean;
    };
  };
};
import {
  JamendoError,
  MusicTrackSchema,
  RADIO_DEFAULT_TAG,
  jamendoSearchUrl,
  parseJamendoTracks,
  pickPlayableStations,
  radioSearchPath,
} from './schema.ts';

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
// Jamendo's tracks example, with an HTTPS CC URL to meet the local policy.
const jamendoTrack = {
  id: '1848357',
  name: 'mañana será tarde',
  artist_name: 'fankel',
  audio: 'https://prod-1.storage.jamendo.com/?trackid=1848357&format=mp31&from=app-devsite',
  license_ccurl: 'https://creativecommons.org/licenses/by-nc-nd/3.0/',
  shareurl: 'https://www.jamendo.com/track/1848357',
};
const response = (results: unknown) => ({
  headers: { status: 'success', code: 0, error_message: '', results_count: 1 },
  results,
});

const unsafeUrls = [
  'http://example.com/audio',
  'javascript:alert(1)',
  'data:audio/mp3;base64,AA',
  'bad',
];

describe('MusicTrackSchema', () => {
  it('accepts remote tracks and local blob URLs', () => {
    for (const source of ['radio', 'jamendo', 'file'] as const) {
      expect(
        MusicTrackSchema.parse({ id: '1', source, title: 'Music', streamUrl: 'https://a.test/1' }),
      ).toEqual({ id: '1', source, title: 'Music', streamUrl: 'https://a.test/1' });
    }
    expect(
      MusicTrackSchema.parse({
        id: 'local',
        source: 'file',
        title: 'Local',
        streamUrl: 'blob:local',
      }).source,
    ).toBe('file');
  });

  it.each(['radio', 'jamendo'] as const)('requires HTTPS in all %s URL fields', (source) => {
    for (const field of ['streamUrl', 'pageUrl', 'licenseUrl']) {
      for (const url of unsafeUrls) {
        expect(() =>
          MusicTrackSchema.parse({
            id: '1',
            source,
            title: 'Music',
            streamUrl: 'https://a.test/1',
            [field]: url,
          }),
        ).toThrow(ZodError);
      }
    }
  });
});

describe('search builders', () => {
  it.each(['', ' \t\n '])('uses lofi for blank queries %j', (query) => {
    const radio = new URL(radioSearchPath(query), 'https://de1.api.radio-browser.info');
    expect(radio.pathname).toBe('/json/stations/search');
    expect(Object.fromEntries(radio.searchParams)).toEqual({
      tag: RADIO_DEFAULT_TAG,
      hidebroken: 'true',
      order: 'votes',
      reverse: 'true',
      limit: '20',
    });
    const jamendo = new URL(jamendoSearchUrl(' public-id ', query));
    expect(jamendo.origin).toBe('https://api.jamendo.com');
    expect(jamendo.pathname).toBe('/v3.0/tracks/');
    expect(Object.fromEntries(jamendo.searchParams)).toEqual({
      client_id: 'public-id',
      format: 'json',
      limit: '20',
      audioformat: 'mp31',
      include: 'licenses',
      tags: 'lofi',
    });
  });

  it('round trips Vietnamese and query delimiters without parameter injection', () => {
    const query = 'Đà Lạt & mưa + nắng? #nhạc';
    const radio = new URL(radioSearchPath(` ${query} `, 50), 'https://example.com');
    const jamendo = new URL(jamendoSearchUrl('id+&', ` ${query} `, 1));
    expect(radio.searchParams.get('name')).toBe(query);
    expect(radio.searchParams.has('tag')).toBe(false);
    expect(radio.searchParams.get('limit')).toBe('50');
    expect(jamendo.searchParams.get('search')).toBe(query);
    expect(jamendo.searchParams.has('tags')).toBe(false);
    expect(jamendo.searchParams.get('client_id')).toBe('id+&');
    expect(jamendo.searchParams.get('limit')).toBe('1');
  });

  it.each([0, -1, 51, 1.5, NaN, Infinity, -Infinity])(
    'rejects invalid limit %s everywhere',
    (limit) => {
      const calls = [
        () => radioSearchPath('', limit),
        () => jamendoSearchUrl('id', '', limit),
        () => pickPlayableStations([], limit),
      ];
      for (const call of calls) {
        expect(call).toThrow(RangeError);
        expect(call).toThrow(/limit.*integer.*1.*50/);
      }
    },
  );

  it.each(['', ' \t '])('rejects blank client ID %j', (id) => {
    expect(() => jamendoSearchUrl(id, '')).toThrow(RangeError);
    expect(() => jamendoSearchUrl(id, '')).toThrow(/clientId.*empty/);
  });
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

describe('parseJamendoTracks', () => {
  it('maps documented fields and tolerates unknown API metadata', () => {
    expect(parseJamendoTracks(response([{ ...jamendoTrack, duration: 272 }]))).toEqual([
      {
        id: '1848357',
        source: 'jamendo',
        title: 'mañana será tarde',
        artist: 'fankel',
        streamUrl: jamendoTrack.audio,
        licenseUrl: jamendoTrack.license_ccurl,
        pageUrl: jamendoTrack.shareurl,
      },
    ]);
    expect(parseJamendoTracks(response([]))).toEqual([]);
    expect(
      parseJamendoTracks(
        response([{ id: '1', name: 'Song', artist_name: 'Artist', audio: 'https://a.test/song' }]),
      ),
    ).toEqual([
      {
        id: '1',
        source: 'jamendo',
        title: 'Song',
        artist: 'Artist',
        streamUrl: 'https://a.test/song',
      },
    ]);
  });

  it('skips bad rows including unsafe audio, license and page URLs', () => {
    const invalid = [
      null,
      [],
      1,
      {},
      { ...jamendoTrack, id: 1848357 },
      { ...jamendoTrack, name: ' ' },
      { ...jamendoTrack, artist_name: null },
    ];
    for (const field of ['audio', 'license_ccurl', 'shareurl']) {
      for (const url of unsafeUrls) invalid.push({ ...jamendoTrack, [field]: url });
    }
    expect(parseJamendoTracks(response([...invalid, jamendoTrack]))).toHaveLength(1);
  });

  it('throws the API error message before examining results', () => {
    const parse = () =>
      parseJamendoTracks({
        headers: { status: 'failed', error_message: 'Invalid client id' },
        results: null,
      });
    expect(parse).toThrow(JamendoError);
    expect(parse).toThrow(/Invalid client id/);
  });

  it.each([null, [], 'tracks', 1, {}, { headers: { status: 'success' } }, response({})])(
    'rejects malformed envelopes %j',
    (raw) => {
      expect(() => parseJamendoTracks(raw)).toThrow(ZodError);
      expect(() => parseJamendoTracks(raw)).toThrow(/Invalid input|Invalid option/);
    },
  );
});
