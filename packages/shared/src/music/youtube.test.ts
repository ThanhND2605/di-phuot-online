import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { parseYouTubeLink } from './youtube.ts';

const videoId = 'dQw4w9WgXcQ';
const playlistId = 'PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG';
const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;
const playlistIdPattern = /^[A-Za-z0-9_-]{10,64}$/;

const videoLinks = (id: string) => [
  `https://www.youtube.com/watch?v=${id}`,
  `http://youtube.com/watch?v=${id}`,
  `https://m.youtube.com/watch?v=${id}`,
  `https://music.youtube.com/watch?v=${id}`,
  `https://youtu.be/${id}`,
  `https://youtu.be/${id}?si=abc&t=42`,
  `https://www.youtube.com/shorts/${id}`,
  `https://www.youtube.com/embed/${id}`,
  `https://www.youtube.com/live/${id}`,
  `https://www.youtube-nocookie.com/embed/${id}`,
  `youtu.be/${id}`,
  `www.youtube.com/watch?v=${id}`,
  ` \t https://www.youtube.com/watch?v=${id} \n `,
  `https://www.youtube.com/watch?v=${id}&t=42s&feature=share`,
  `https://www.youtube.com/watch?t=42s&feature=share&v=${id}`,
  `https://WWW.YOUTUBE.COM/watch?v=${id}`,
];

describe('parseYouTubeLink', () => {
  it.each(videoLinks(videoId))('extracts only the video ID from %j', (link) => {
    expect(parseYouTubeLink(link)).toEqual({ videoId });
    expect(parseYouTubeLink(link)).toStrictEqual({ videoId });
  });

  it.each([
    `https://www.youtube.com/playlist?list=${playlistId}`,
    `https://music.youtube.com/playlist?list=${playlistId}`,
    `music.youtube.com/playlist?list=${playlistId}`,
  ])('extracts only the playlist ID from %j', (link) => {
    expect(parseYouTubeLink(link)).toEqual({ playlistId });
    expect(parseYouTubeLink(link)).toStrictEqual({ playlistId });
  });

  it.each([
    `https://www.youtube.com/watch?v=${videoId}&list=${playlistId}`,
    `https://youtu.be/${videoId}?list=${playlistId}`,
  ])('extracts both IDs from %j', (link) => {
    expect(parseYouTubeLink(link)).toEqual({ videoId, playlistId });
  });

  it('discards an automatic Mix playlist while preserving its video', () => {
    const link = `https://www.youtube.com/watch?v=${videoId}&list=RD${videoId}&start_radio=1`;
    expect(parseYouTubeLink(link)).toEqual({ videoId });
    expect(parseYouTubeLink(link)).toStrictEqual({ videoId });
  });

  it.each([
    '',
    '   ',
    videoId,
    `https://evil.com/watch?v=${videoId}`,
    `https://youtube.com.evil.com/watch?v=${videoId}`,
    `https://notyoutube.com/watch?v=${videoId}`,
    `https://evil.com/?u=https://youtu.be/${videoId}`,
    'javascript:alert(1)',
    'data:text/html,youtube.com',
    `ftp://youtube.com/watch?v=${videoId}`,
    'https://www.youtube.com/watch',
    `https://www.youtube.com/watch?v=${'a'.repeat(10)}`,
    `https://www.youtube.com/watch?v=${'a'.repeat(12)}`,
    'https://www.youtube.com/watch?v=abc%20def%20ghij',
    'https://www.youtube.com/watch?v=abc%20defghij',
    'https://www.youtube.com/watch?v=%3Cscript%3Eabc',
    'https://www.youtube.com/channel/UCxxxxxxxx',
    'https://www.youtube.com/@someone',
    'https://youtu.be/',
    'https://www.youtube.com/playlist?list=',
    `https://www.youtube.com/playlist?list=${'a'.repeat(9)}`,
    `https://www.youtube.com/playlist?list=${'a'.repeat(65)}`,
    'https://www.youtube.com/playlist?list=PLabc%20defgh',
    'https://www.youtube.com/playlist?list=%3Cscript%3Eab',
    `https://www.youtube.com/playlist?list=RD${videoId}`,
    'x'.repeat(2049),
    `https://www.youtube.com/watch?v=${videoId}&padding=${'x'.repeat(2049)}`,
  ])('returns null without throwing for invalid input %j', (input) => {
    expect(parseYouTubeLink(input)).toBeNull();
  });

  it('preserves every valid video ID in supported link forms (property)', () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
    const ids = fc
      .array(fc.constantFrom(...alphabet), { minLength: 11, maxLength: 11 })
      .map((characters) => characters.join(''));
    fc.assert(
      fc.property(ids, (id) => {
        for (const link of videoLinks(id)) {
          expect(parseYouTubeLink(link)).toEqual({ videoId: id });
          expect(parseYouTubeLink(link)).toStrictEqual({ videoId: id });
        }
      }),
    );
  });

  it.each([
    { name: 'arbitrary strings', input: fc.string() },
    { name: 'web URLs', input: fc.webUrl() },
  ])('never throws and returns only valid IDs for $name (property)', ({ input }) => {
    fc.assert(
      fc.property(input, (value) => {
        // Any exception fails the property, including malformed URL parsing errors.
        const result = parseYouTubeLink(value);
        if (result === null) return;
        const { videoId: video, playlistId: playlist } = result;
        if (video === undefined && playlist === undefined) {
          throw new Error('A parsed YouTube link must contain at least one ID');
        }
        if (video !== undefined) expect(video).toMatch(videoIdPattern);
        if (playlist !== undefined) {
          expect(playlist).toMatch(playlistIdPattern);
          expect(playlist.startsWith('RD')).toBe(false);
        }
      }),
    );
  });
});
