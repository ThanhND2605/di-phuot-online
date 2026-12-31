import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FinishedTrip } from '@phuot/shared';
import { haGiangNetwork } from '@phuot/content';
import { journalView, type LabelBox } from './journal-view';
import {
  coverPhoto,
  fitPictureText,
  pictureLayout,
  pictureRoute,
  pictureText,
  renderSharePicture,
  wrapPictureText,
  PICTURE_CREDIT,
} from './share-picture';

const trip = (): FinishedTrip => ({
  tripId: 'share-unit',
  finishedAt: 1798711200000,
  group: true,
  endedByCliff: false,
  stranded: false,
  titles: [],
  difficultyId: 'phuot',
  bikeId: 'wave',
  seasonId: 'tam-giac-mach',
  helpedQuestIds: ['letter-home', 'corn-for-chickens'],
  stats: {
    finished: true,
    finishKind: 'bus',
    startClockMin: 420,
    playS: 3700,
    breakdowns: 2,
    journal: {
      legs: [{ segmentId: 'ha-giang', fromM: 0, toM: 165600 }],
      falls: 2,
      worstFall: { kind: 'scrape', segmentId: 'ha-giang', distM: 112000 },
    },
  },
  sim: { clockMin: 3400, odometerM: 165600, moneyVnd: 1250000 },
});
const measure = (text: string, size: number) => Array.from(text).length * size * 0.65;
const overlap = (a: LabelBox, b: LabelBox) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

describe('portrait layout and truthful book captions', () => {
  for (const locale of ['vi', 'en'] as const) {
    it.each(['full', 'no-photo', 'partial', 'cliff', 'loop', 'short', 'none', 'long-friends'])(
      '%s stays in its own frame in ' + locale,
      (scenario) => {
        const data = trip();
        if (scenario === 'partial') data.stats.journal!.legs[0]!.fromM = 82000;
        if (scenario === 'cliff' || scenario === 'short') {
          data.endedByCliff = true;
          delete data.stats.finishKind;
          data.sim.odometerM = scenario === 'short' ? 100 : 500;
          data.stats.journal!.legs[0]!.toM = data.sim.odometerM;
          data.stats.journal!.worstFall = {
            kind: 'cliff',
            segmentId: 'ha-giang',
            distM: data.sim.odometerM,
          };
        }
        if (scenario === 'loop') {
          data.stats.finishKind = 'loop';
          data.stats.journal!.legs.push({ segmentId: 'ha-giang', fromM: 165600, toM: 0 });
          data.sim.odometerM *= 2;
        }
        if (scenario === 'none') delete data.stats.journal;
        const text = pictureText(data, locale);
        if (scenario === 'long-friends')
          text.season += ' · ' + 'Alexandertheverylongname Nguyễn Thị Minh Hà '.repeat(30);
        const layout = pictureLayout(text, measure);
        const frames = [...layout.texts, layout.photo, layout.map];
        for (const [index, frame] of frames.entries()) {
          expect(frame.x).toBeGreaterThanOrEqual(0);
          expect(frame.y).toBeGreaterThanOrEqual(0);
          expect(frame.x + frame.width).toBeLessThanOrEqual(1080);
          expect(frame.y + frame.height).toBeLessThanOrEqual(1920);
          for (const other of frames.slice(index + 1)) expect(overlap(frame, other)).toBe(false);
        }
        for (const box of layout.texts) {
          expect(box.lines.length * box.lineHeight).toBeLessThanOrEqual(box.height);
          for (const line of box.lines)
            expect(measure(line, box.size)).toBeLessThanOrEqual(box.width);
        }
        expect(layout.texts.at(-1)!.lines.join(' ')).toBe(PICTURE_CREDIT);
        expect(layout.texts.at(-1)!.size).toBeGreaterThanOrEqual(22);
        for (const p of [
          ...layout.route.paths.flat(),
          ...layout.route.stops,
          ...(layout.route.end ? [layout.route.end] : []),
        ]) {
          expect(p.x).toBeGreaterThan(layout.map.x);
          expect(p.y).toBeGreaterThan(layout.map.y);
          expect(p.x).toBeLessThan(layout.map.x + layout.map.width);
          expect(p.y).toBeLessThan(layout.map.y + layout.map.height);
        }
        if (scenario === 'partial') {
          expect(text.metrics[2]!.value).toContain(locale === 'vi' ? 'Ít nhất' : 'At least');
          expect(text.note).toContain(locale === 'vi' ? 'một phần' : 'part');
        }
        if (scenario === 'cliff') {
          expect(text.note).toContain(locale === 'vi' ? 'vực' : 'cliff');
          expect(text.metrics[2]!.caption).toContain(locale === 'vi' ? 'vực' : 'cliff');
        }
        if (scenario === 'short')
          expect(text.metrics[0]!.value).toBe(locale === 'vi' ? '0,1 km' : '0.1 km');
        if (scenario === 'loop')
          expect(text.metrics[0]!.caption).toContain(
            locale === 'vi' ? 'trọn một vòng' : 'full circle',
          );
        if (scenario === 'none') {
          expect(layout.route.paths).toHaveLength(0);
          expect(layout.route.end).toBeUndefined();
          expect(text.metrics[2]!.value).not.toContain(locale === 'vi' ? 'ngã' : 'fall');
        }
      },
    );
  }
  it('preserves separate partial paths rather than drawing across a gap or an unvisited road', () => {
    const data = trip();
    data.stats.journal!.legs = [
      { segmentId: 'ha-giang', fromM: 0, toM: 500 },
      { segmentId: 'ha-giang', fromM: 82000, toM: 83000 },
    ];
    const view = journalView(data, haGiangNetwork);
    const route = pictureRoute(view, { x: 0, y: 0, width: 300, height: 400 });
    expect(route.paths).toHaveLength(view.ridden.length);
    expect(route.stops).toHaveLength(view.stops.filter((s) => s.visited).length);
    expect(route.paths).toHaveLength(2);
  });
  it('crops landscape and portrait sources centrally without changing aspect ratio', () => {
    for (const [width, height] of [
      [480, 300],
      [300, 700],
    ]) {
      const f = coverPhoto(width!, height!, { x: 0, y: 0, width: 1080, height: 750 });
      expect(f.sw / f.sh).toBeCloseTo(1080 / 750);
      expect(f.sx).toBeGreaterThanOrEqual(0);
      expect(f.sy).toBeGreaterThanOrEqual(0);
      expect(f.sw + 2 * f.sx).toBeCloseTo(width!);
      expect(f.sh + 2 * f.sy).toBeCloseTo(height!);
    }
    expect(() => coverPhoto(0, 10, { x: 0, y: 0, width: 10, height: 10 })).toThrow();
  });
  it('wraps words and unbroken names, then limits size and line count', () => {
    expect(wrapPictureText('Minh Hà', 40, 10, false, measure)).toEqual(['Minh', 'Hà']);
    const box = fitPictureText(
      'LongName'.repeat(100),
      { x: 0, y: 0, width: 200, height: 60 },
      40,
      22,
      false,
      '#fff',
      measure,
    );
    expect(box.size).toBe(22);
    expect(box.lines.at(-1)).toMatch(/…$/);
  });
});

afterEach(() => vi.unstubAllGlobals());
function browserCanvas(context: object | null, encoded: Blob | null = new Blob(['png'])) {
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => context,
    toBlob: (callback: (blob: Blob | null) => void) => callback(encoded),
  };
  vi.stubGlobal('document', {
    documentElement: {},
    fonts: {
      load: vi.fn().mockRejectedValue(new Error('font unavailable')),
      ready: Promise.resolve(),
    },
    createElement: () => canvas,
  });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => 'sans-serif' }));
  return canvas;
}
function context() {
  const noop = () => undefined;
  return {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    textBaseline: '',
    lineCap: '',
    lineJoin: '',
    measureText: (text: string) => ({ width: text.length * 22 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    fillRect: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    closePath: noop,
    fillText: noop,
    drawImage: noop,
  };
}
it('reports unavailable canvas and PNG encoder failure', async () => {
  browserCanvas(null);
  await expect(renderSharePicture(trip(), 'vi')).rejects.toThrow('canvas');
  browserCanvas(context(), null);
  await expect(renderSharePicture(trip(), 'vi')).rejects.toThrow('encoding');
});
it('still exports 1080×1920 with fallback fonts and reports a corrupt photo', async () => {
  const canvas = browserCanvas(context());
  vi.stubGlobal(
    'Image',
    class {
      decode() {
        return Promise.reject(new Error('corrupt'));
      }
    },
  );
  const photo = { blob: new Blob(['broken']) } as import('../lib/album-db').AlbumPhoto;
  const result = await renderSharePicture(trip(), 'en', photo);
  expect(result.file.type).toBe('image/png');
  expect(result.photoFallback).toBe(true);
  expect(canvas.width).toBe(1080);
  expect(canvas.height).toBe(1920);
});
