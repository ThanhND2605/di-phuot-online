import { describe, expect, it } from 'vitest';
import type { FinishedTrip } from '@phuot/shared';
import { journalNumbers } from './journal-view';
import { pictureLayout, pictureText, type TextInkMeasure } from './share-picture';

const trip: FinishedTrip = {
  tripId: 'typography',
  finishedAt: 1798711200000,
  group: false,
  endedByCliff: true,
  stranded: false,
  titles: [],
  difficultyId: 'phuot',
  bikeId: 'wave',
  seasonId: 'tam-giac-mach',
  helpedQuestIds: [],
  stats: {
    finished: true,
    startClockMin: 420,
    playS: 100,
    breakdowns: 0,
    journal: {
      legs: [{ segmentId: 'ha-giang', fromM: 0, toM: 100 }],
      falls: 2,
      worstFall: { kind: 'cliff', segmentId: 'ha-giang', distM: 100 },
    },
  },
  sim: { clockMin: 430, odometerM: 100, moneyVnd: 0 },
};
const measure = (text: string, size: number) => Array.from(text).length * size * 0.65;
// Includes tall accents and marks below the baseline, beyond the nominal font size.
const ink: TextInkMeasure = (_text, size) => ({ ascent: size * 1.05, descent: size * 0.28 });

describe('journal number labels shared by the page and portrait', () => {
  for (const locale of ['vi', 'en'] as const) {
    it.each([0, 1, 2])(`formats %i with correct units and singulars in ${locale}`, (n) => {
      const numbers = journalNumbers(n, n, n, locale);
      expect(numbers.distance).toBe(`${n}${locale === 'vi' ? ',' : '.'}0 km`);
      expect(numbers.people).toBe(
        locale === 'vi' ? `${n} người` : `${n} ${n === 1 ? 'person' : 'people'}`,
      );
      expect(numbers.falls).toBe(
        locale === 'vi' ? `${n} lần ngã` : `${n} ${n === 1 ? 'fall' : 'falls'}`,
      );
      const data = {
        ...trip,
        helpedQuestIds: Array.from({ length: n }, (_, i) => `quest-${i}`),
        sim: { ...trip.sim, odometerM: n * 1000 },
        stats: {
          ...trip.stats,
          journal: { legs: [{ segmentId: 'ha-giang', fromM: 0, toM: n * 1000 }], falls: n },
        },
      };
      const picture = pictureText(data, locale);
      expect(picture.metrics[0]!.value).toBe(numbers.distance);
      expect(picture.metrics[1]!.value).toBe(numbers.people);
      expect(picture.metrics[2]!.value).toBe(numbers.falls);
    });
    it(`formats the same fractional distances in ${locale}`, () => {
      expect(journalNumbers(165.6, 1, 1, locale).distance).toBe(
        locale === 'vi' ? '165,6 km' : '165.6 km',
      );
      expect(pictureText(trip, locale).metrics[0]!.value).toBe(
        locale === 'vi' ? '0,1 km' : '0.1 km',
      );
    });
  }
});

describe('measured portrait typography', () => {
  for (const locale of ['vi', 'en'] as const) {
    it(`keeps 24 px between all three two-line captions and the next number in ${locale}, with a cliff note`, () => {
      const text = pictureText(trip, locale);
      expect(text.note).toBe(
        locale === 'vi' ? 'Chuyến đi kết thúc do rơi vực.' : 'The trip ended after a cliff fall.',
      );
      const caption =
        locale === 'vi'
          ? 'Ánh sáng dịu dàng, mình vẫn dừng chân ngắm đường'
          : 'Gentle mountain light, we paused to enjoy the road';
      text.metrics = text.metrics.map((metric) => ({ ...metric, caption }));
      const layout = pictureLayout(text, measure, ink);
      const title = layout.texts[0]!;
      expect(title.inkBounds.y - 804).toBeGreaterThanOrEqual(48);
      const note = layout.texts[2]!;
      const numbers = [layout.texts[3]!, layout.texts[5]!, layout.texts[7]!];
      const captions = [layout.texts[4]!, layout.texts[6]!, layout.texts[8]!];
      expect(
        numbers[0]!.inkBounds.y - note.inkBounds.y - note.inkBounds.height,
      ).toBeGreaterThanOrEqual(24);
      for (const [index, box] of captions.entries()) {
        expect(box.lines).toHaveLength(2);
        expect(box.lines.join(' ')).not.toContain('…');
        if (index < 2)
          expect(
            numbers[index + 1]!.inkBounds.y - box.inkBounds.y - box.inkBounds.height,
          ).toBeGreaterThanOrEqual(24);
      }
      for (const box of layout.texts) {
        expect(box.inkBounds.y).toBeGreaterThanOrEqual(box.y);
        expect(box.inkBounds.y + box.inkBounds.height).toBeLessThanOrEqual(box.y + box.height);
        expect(box.y + box.height).toBeLessThanOrEqual(1920);
      }
      expect(captions[2]!.y + captions[2]!.height).toBeLessThanOrEqual(1720);
      const tagline = layout.texts.at(-2)!;
      expect(tagline.align).toBe('right');
      expect(tagline.inkBounds.x + tagline.inkBounds.width).toBe(1008);
    });
  }
});
