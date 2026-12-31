import { haGiangNetwork } from '@phuot/content';
import type { FinishedTrip } from '@phuot/shared';
import { t, type Locale, type MessageKey } from '../i18n';
import type { AlbumPhoto } from '../lib/album-db';
import {
  journalNumbers,
  journalView,
  type JournalPlace,
  type LabelBox,
  type Point,
} from './journal-view';
import { pictureFilename } from './share-file';

export const PICTURE_WIDTH = 1080;
export const PICTURE_HEIGHT = 1920;
export const PICTURE_CREDIT = '© OpenStreetMap contributors';
const stopKeys: Record<string, MessageKey> = {
  'tp-ha-giang': 'journal.haGiang',
  'cong-troi-quan-ba': 'journal.quanBa',
  'yen-minh': 'journal.yenMinh',
  'pho-co-dong-van': 'journal.dongVan',
  'ma-pi-leng': 'journal.maPiLeng',
  'meo-vac': 'journal.meoVac',
  'cot-co-lung-cu': 'journal.lungCu',
  'du-gia': 'journal.duGia',
};
const dayKeys: MessageKey[] = Array.from(
  { length: 10 },
  (_, i) => `journal.day${i + 1}` as MessageKey,
);

/** The same recorded facts and translation keys as the book's left page. */
export function pictureText(trip: FinishedTrip, locale: Locale) {
  const view = journalView(trip, haGiangNetwork);
  const tr = (key: MessageKey) => t(key, locale);
  const place = (p: JournalPlace | undefined): string =>
    !p
      ? tr('journal.onTheRoad')
      : p.stopId && stopKeys[p.stopId]
        ? tr(stopKeys[p.stopId]!)
        : (p.name ??
          tr('journal.atKm').replace(
            '{km}',
            (p.distM / 1000).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US', {
              maximumFractionDigits: 1,
            }),
          ));
  const { summary, falls } = view;
  const numbers = journalNumbers(
    summary.distanceKm,
    trip.helpedQuestIds.length,
    falls?.count ?? 0,
    locale,
  );
  return {
    title: tr('journal.tripName').replace(
      '{days}',
      view.days <= 10
        ? tr(dayKeys[view.days - 1]!)
        : tr('journal.dayNumber').replace('{n}', String(view.days)),
    ),
    season:
      (trip.seasonId ? tr(`season.${trip.seasonId}.name`) : tr('journal.seasonUnknown')) +
      (trip.group ? tr('journal.withFriends') : ''),
    note: [
      trip.endedByCliff ? tr('journal.pictureCliff') : '',
      view.coverage === 'partial'
        ? tr('journal.partial')
        : view.coverage === 'none'
          ? tr('journal.noJournal')
          : '',
    ]
      .filter(Boolean)
      .join(' '),
    metrics: [
      {
        value: numbers.distance,
        caption: tr(
          view.coverage === 'partial'
            ? 'journal.recordedRoute'
            : view.origin.stopId && view.origin.stopId === view.end?.stopId
              ? trip.stats.finishKind === 'loop'
                ? 'journal.fullCircle'
                : 'journal.around'
              : 'journal.route',
        )
          .replace('{from}', place(view.origin))
          .replace('{to}', place(view.end)),
      },
      {
        value: numbers.people,
        caption: tr(trip.helpedQuestIds.length ? 'journal.helped' : 'journal.helpedZero'),
      },
      {
        value: falls
          ? `${falls.atLeast ? tr('journal.atLeast') : ''}${numbers.falls}`
          : tr('journal.breakdowns').replace('{n}', String(summary.breakdowns)),
        caption: falls
          ? falls.worst
            ? tr('journal.worstFall')
                .replace('{place}', place(falls.worst))
                .replace('{kind}', tr(`journal.fall.${falls.worst.kind}`))
            : tr(falls.count ? 'journal.fallsGentle' : 'journal.fallsZero')
          : tr(summary.breakdowns ? 'journal.repairs' : 'journal.bikeWell'),
      },
    ],
    brand: 'Phượt Chibi',
    tagline: tr('journal.playBrowser'),
    view,
  };
}

export type TextMeasure = (text: string, size: number, display: boolean) => number;
export type TextInkMeasure = (
  text: string,
  size: number,
  display: boolean,
) => { ascent: number; descent: number };
const fallbackInk: TextInkMeasure = (_text, size) => ({
  ascent: size * 0.95,
  descent: size * 0.25,
});
export const PICTURE_METRIC_GAP = 24;
export const PICTURE_TITLE_GAP = 48;
export interface PictureTextBox extends LabelBox {
  lines: string[];
  size: number;
  lineHeight: number;
  display: boolean;
  color: string;
  align: 'left' | 'right';
  baselines: number[];
  inkBounds: LabelBox;
}

/** Word wrap also splits a single long name. No DOM or canvas is required. */
export function wrapPictureText(
  text: string,
  width: number,
  size: number,
  display: boolean,
  measure: TextMeasure,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    if (line && measure(`${line} ${word}`, size, display) <= width) {
      line += ` ${word}`;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const letter of Array.from(word)) {
      if (line && measure(line + letter, size, display) > width) {
        lines.push(line);
        line = '';
      }
      line += letter;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Fit using actual ink ascent/descent, including Vietnamese marks above and below letters. */
export function fitPictureText(
  text: string,
  box: LabelBox,
  size: number,
  floor: number,
  display: boolean,
  color: string,
  measure: TextMeasure,
  measureInk: TextInkMeasure = fallbackInk,
): PictureTextBox {
  const metrics = (lines: string[]) => lines.map((line) => measureInk(line, size, display));
  const leading = (lines: string[]) =>
    Math.max(size * 1.16, ...metrics(lines).map((m) => m.ascent + m.descent + 4));
  let lines = wrapPictureText(text, box.width, size, display, measure);
  while (size > floor && lines.length * leading(lines) > box.height) {
    size = Math.max(floor, size - 2);
    lines = wrapPictureText(text, box.width, size, display, measure);
  }
  const lineHeight = leading(lines);
  const capacity = Math.floor(box.height / lineHeight);
  if (lines.length > capacity) {
    lines = lines.slice(0, capacity);
    let last = lines.at(-1) ?? '';
    while (last && measure(`${last}…`, size, display) > box.width) last = last.slice(0, -1);
    if (lines.length) lines[lines.length - 1] = `${last}…`;
  }
  const ink = metrics(lines);
  const baselines = ink.map((m, i) => box.y + i * lineHeight + 2 + m.ascent);
  const top = lines.length ? box.y + 2 : box.y;
  const bottom = lines.length ? baselines.at(-1)! + ink.at(-1)!.descent : top;
  return {
    ...box,
    lines,
    size,
    lineHeight,
    display,
    color,
    align: 'left',
    baselines,
    inkBounds: {
      x: box.x,
      y: top,
      width: Math.max(0, ...lines.map((line) => measure(line, size, display))),
      height: bottom - top,
    },
  };
}

export function coverPhoto(width: number, height: number, frame: LabelBox) {
  if (width <= 0 || height <= 0) throw new RangeError('Invalid photo dimensions');
  const scale = Math.max(frame.width / width, frame.height / height);
  const sw = frame.width / scale;
  const sh = frame.height / scale;
  return { sx: (width - sw) / 2, sy: (height - sh) / 2, sw, sh, ...frame };
}

/** Fit only recorded paths, keeping every gap and the real ending. */
export function pictureRoute(view: ReturnType<typeof journalView>, frame: LabelBox) {
  const paths = view.ridden.map(({ d }) =>
    Array.from(d.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g), (m) => ({
      x: Number(m[1]),
      y: Number(m[2]),
    })),
  );
  const visited = view.stops.filter((s) => s.visited);
  const points = [
    ...paths.flat(),
    ...visited.map((s) => s.point),
    ...(paths.length && view.pin ? [view.pin] : []),
  ];
  if (!points.length) return { paths: [] as Point[][], stops: [] as Point[], end: undefined };
  const minX = Math.min(...points.map((p) => p.x));
  const maxX = Math.max(...points.map((p) => p.x));
  const minY = Math.min(...points.map((p) => p.y));
  const maxY = Math.max(...points.map((p) => p.y));
  const scale = Math.min(
    (frame.width - 44) / Math.max(1, maxX - minX),
    (frame.height - 44) / Math.max(1, maxY - minY),
  );
  const project = (p: Point) => ({
    x: frame.x + frame.width / 2 + (p.x - (minX + maxX) / 2) * scale,
    y: frame.y + frame.height / 2 + (p.y - (minY + maxY) / 2) * scale,
  });
  return {
    paths: paths.map((path) => path.map(project)),
    stops: visited.map((s) => project(s.point)),
    end: paths.length && view.pin ? project(view.pin) : undefined,
  };
}

export function pictureLayout(
  text: ReturnType<typeof pictureText>,
  measure: TextMeasure,
  measureInk: TextInkMeasure = fallbackInk,
) {
  const ink = '#fff6e3';
  const gold = '#ffc53d';
  const fit = (
    value: string,
    x: number,
    y: number,
    width: number,
    height: number,
    size: number,
    floor: number,
    display = false,
    color = ink,
  ) => {
    const fitted = fitPictureText(
      value,
      { x, y, width, height },
      size,
      floor,
      display,
      color,
      measure,
      measureInk,
    );
    return { ...fitted, height: fitted.lines.length * fitted.lineHeight };
  };
  const bottom = (box: LabelBox) => box.y + box.height;
  const photo = { x: 0, y: 0, width: 1080, height: 750 };
  const title = fit(text.title, 72, 804 + PICTURE_TITLE_GAP, 936, 216, 100, 72, true);
  const season = fit(text.season, 72, bottom(title) + 16, 936, 108, 46, 30, false, '#f6c6d6');
  const note = fit(text.note, 72, bottom(season) + 16, 936, 68, 28, 24);
  const start = bottom(note) + 24;
  const stack = (step: number) => {
    let y = start;
    return text.metrics.flatMap((metric) => {
      const valueSize = Math.max(36, 82 - step * 2);
      let captionSize = Math.max(26, 38 - step * 2);
      // One slightly smaller line reads better than a single word left on a second line.
      while (captionSize > 28 && measure(metric.caption, captionSize, false) > 536)
        captionSize -= 1;
      const value = fit(metric.value, 72, y, 536, 96, valueSize, 36, true, gold);
      const captionInk = measureInk(metric.caption, captionSize, false);
      const captionLeading = Math.max(
        captionSize * 1.16,
        captionInk.ascent + captionInk.descent + 4,
      );
      const caption = fit(
        metric.caption,
        72,
        // From the letters themselves: the caption belongs to the number right above it.
        bottom(value.inkBounds) + 14,
        536,
        captionLeading * 2,
        captionSize,
        26,
      );
      y = bottom(caption.inkBounds) + Math.max(PICTURE_METRIC_GAP, 44 - step * 2);
      return [value, caption];
    });
  };
  let metrics = stack(0);
  for (let step = 1; bottom(metrics.at(-1)!) > 1720 && step <= 23; step++) metrics = stack(step);
  const map = {
    x: 640,
    y: Math.max(1234, start),
    width: 368,
    height: 1720 - Math.max(1234, start),
  };
  const tagline = fit(text.tagline, 480, 1793, 528, 48, 36, 26);
  tagline.align = 'right';
  tagline.inkBounds.x = 1008 - tagline.inkBounds.width;
  const texts = [
    title,
    season,
    note,
    ...metrics,
    fit(text.brand, 72, 1778, 380, 66, 62, 44, true),
    tagline,
    fit(PICTURE_CREDIT, 72, 1860, 936, 38, 28, 22),
  ];
  return { photo, map, texts, route: pictureRoute(text.view, map) };
}

function fallbackScene(ctx: CanvasRenderingContext2D) {
  const sky = ctx.createLinearGradient(0, 0, 0, 750);
  sky.addColorStop(0, '#6f78be');
  sky.addColorStop(0.55, '#f2a3a8');
  sky.addColorStop(1, '#ffe0a3');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1080, 750);
  const shape = (color: string, draw: () => void) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    draw();
    ctx.fill();
  };
  shape('#b79cc4', () => {
    ctx.moveTo(0, 420);
    ctx.bezierCurveTo(40, 400, 70, 355, 105, 350);
    ctx.bezierCurveTo(165, 355, 210, 420, 290, 415);
    ctx.bezierCurveTo(365, 420, 405, 375, 440, 390);
    ctx.bezierCurveTo(510, 435, 565, 440, 625, 425);
    ctx.bezierCurveTo(685, 405, 710, 325, 745, 315);
    ctx.bezierCurveTo(785, 315, 840, 400, 890, 405);
    ctx.bezierCurveTo(960, 420, 995, 375, 1020, 375);
    ctx.bezierCurveTo(1040, 375, 1065, 400, 1080, 410);
    ctx.lineTo(1080, 750);
    ctx.lineTo(0, 750);
  });
  for (const [x, y, width] of [
    [105, 350, 235],
    [745, 315, 245],
    [1020, 375, 180],
  ] as const) {
    shape('#9c86b4', () => {
      ctx.moveTo(x, y);
      ctx.lineTo(x + 40, y + 30);
      ctx.lineTo(x + 15, y + 55);
      ctx.lineTo(x + 35, y + 80);
      ctx.lineTo(x + 5, y + 105);
      // Both lower corners sit behind the clouds, so the shadow never ends in a blunt edge.
      ctx.lineTo(x + 5, y + 170);
      ctx.lineTo(x + width, y + 170);
      ctx.bezierCurveTo(x + width * 0.6, y + 105, x + 70, y + 35, x, y);
    });
  }
  // The distant ridge stays below the entire sun, whose disc is never clipped.
  shape('#fff0be', () => ctx.arc(560, 330, 75, 0, Math.PI * 2));
  shape('#f9e8e2', () => {
    ctx.moveTo(0, 480);
    ctx.bezierCurveTo(60, 445, 110, 435, 170, 465);
    ctx.bezierCurveTo(220, 425, 310, 425, 380, 465);
    ctx.bezierCurveTo(460, 425, 535, 425, 600, 470);
    ctx.bezierCurveTo(680, 425, 755, 420, 820, 465);
    ctx.bezierCurveTo(890, 430, 960, 425, 1020, 470);
    ctx.bezierCurveTo(1040, 450, 1065, 445, 1080, 455);
    ctx.lineTo(1080, 750);
    ctx.lineTo(0, 750);
  });
  for (const [x, y, w, h, light, dark] of [
    [290, 360, 300, 260, '#4e8c5a', '#3c7350'],
    [520, 385, 300, 245, '#5b9a62', '#437c54'],
  ] as const) {
    shape(light, () => {
      ctx.moveTo(x, y + h);
      ctx.bezierCurveTo(x + 40, y + 60, x + 100, y, x + 150, y);
      ctx.bezierCurveTo(x + 205, y, x + 260, y + 70, x + w, y + h);
    });
    shape(dark, () => {
      ctx.moveTo(x + 150, y);
      ctx.bezierCurveTo(x + 205, y, x + 260, y + 70, x + w, y + h);
      ctx.lineTo(x + 170, y + h);
      ctx.bezierCurveTo(x + 190, y + 160, x + 190, y + 70, x + 150, y);
    });
  }
  shape('#fff7f0', () => {
    ctx.moveTo(0, 610);
    ctx.bezierCurveTo(85, 560, 130, 565, 180, 605);
    ctx.bezierCurveTo(275, 555, 345, 565, 410, 610);
    ctx.bezierCurveTo(490, 565, 565, 565, 650, 610);
    ctx.bezierCurveTo(720, 555, 800, 565, 870, 615);
    ctx.bezierCurveTo(945, 565, 1010, 575, 1080, 605);
    ctx.lineTo(1080, 750);
    ctx.lineTo(0, 750);
  });
  shape('#d88aae', () => {
    ctx.moveTo(0, 690);
    ctx.bezierCurveTo(280, 630, 500, 695, 710, 680);
    ctx.bezierCurveTo(890, 680, 990, 660, 1080, 655);
    ctx.lineTo(1080, 750);
    ctx.lineTo(0, 750);
  });
  // Rear view from the reference: helmet, green coat and yellow rucksack only.
  shape('#3fb6a2', () => {
    ctx.moveTo(154, 750);
    ctx.bezierCurveTo(145, 675, 154, 620, 175, 612);
    ctx.lineTo(225, 612);
    ctx.bezierCurveTo(246, 620, 255, 675, 246, 750);
  });
  shape('#f2b83b', () => ctx.roundRect(164, 621, 72, 88, 19));
  shape('#ff8f72', () => ctx.arc(200, 562, 57, 0, Math.PI * 2));
  ctx.fillStyle = '#fff6e3';
  ctx.fillRect(190, 505, 21, 114);
  // The foreground hill hides the lower body; there is no visible vehicle.
  shape('#d88aae', () => {
    ctx.moveTo(0, 746);
    ctx.bezierCurveTo(160, 731, 220, 739, 320, 747);
    ctx.lineTo(1080, 750);
    ctx.lineTo(0, 750);
  });
}

async function decodePhoto(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty journal photo');
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function renderSharePicture(
  trip: FinishedTrip,
  locale: Locale,
  photo?: AlbumPhoto,
): Promise<{ file: File; photoFallback: boolean }> {
  const fonts = getComputedStyle(document.documentElement);
  const body = fonts.getPropertyValue('--ui-font-body').trim() || 'sans-serif';
  const display = fonts.getPropertyValue('--ui-font-display').trim() || 'sans-serif';
  // Loading each face explicitly avoids fonts.ready resolving before a lazy face was requested.
  await Promise.allSettled([
    document.fonts.load(`800 100px ${display}`, 'Phượt Chibi'),
    document.fonts.load(`700 38px ${body}`, 'Phượt Chibi'),
  ]);
  await document.fonts.ready.catch(() => undefined);
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE_WIDTH;
  canvas.height = PICTURE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Journal canvas unavailable');
  const font = (size: number, isDisplay: boolean) =>
    `${isDisplay ? 800 : 700} ${size}px ${isDisplay ? display : body}`;
  const text = pictureText(trip, locale);
  ctx.textBaseline = 'alphabetic';
  const layout = pictureLayout(
    text,
    (line, size, isDisplay) => {
      ctx.font = font(size, isDisplay);
      return ctx.measureText(line).width;
    },
    (line, size, isDisplay) => {
      ctx.font = font(size, isDisplay);
      const measured = ctx.measureText(line);
      return Number.isFinite(measured.actualBoundingBoxAscent) &&
        Number.isFinite(measured.actualBoundingBoxDescent)
        ? {
            ascent: Math.max(0, measured.actualBoundingBoxAscent),
            descent: Math.max(0, measured.actualBoundingBoxDescent),
          }
        : fallbackInk(line, size, isDisplay);
    },
  );
  ctx.fillStyle = '#1f2b5b';
  ctx.fillRect(0, 0, 1080, 1920);
  let image: HTMLImageElement | undefined;
  let photoFallback = false;
  if (photo) {
    try {
      image = await decodePhoto(photo.blob);
    } catch {
      photoFallback = true;
    }
  }
  if (image) {
    const f = coverPhoto(image.naturalWidth, image.naturalHeight, layout.photo);
    ctx.drawImage(image, f.sx, f.sy, f.sw, f.sh, f.x, f.y, f.width, f.height);
  } else fallbackScene(ctx);
  ctx.fillStyle = '#d8447a';
  ctx.fillRect(0, 750, 1080, 54);
  for (let x = 0; x < 1080; x += 66) {
    ctx.fillStyle = x % 132 ? '#fff6e3' : '#ffc53d';
    ctx.beginPath();
    ctx.moveTo(x, 777);
    ctx.lineTo(x + 30, 756);
    ctx.lineTo(x + 60, 777);
    ctx.lineTo(x + 30, 798);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = x % 132 ? '#2f9c8a' : '#1f2b5b';
    ctx.beginPath();
    ctx.moveTo(x + 13, 777);
    ctx.lineTo(x + 30, 765);
    ctx.lineTo(x + 47, 777);
    ctx.lineTo(x + 30, 789);
    ctx.closePath();
    ctx.fill();
  }
  ctx.textBaseline = 'alphabetic';
  for (const box of layout.texts) {
    ctx.font = font(box.size, box.display);
    ctx.fillStyle = box.color;
    ctx.textAlign = box.align;
    box.lines.forEach((line, i) =>
      ctx.fillText(line, box.align === 'right' ? box.x + box.width : box.x, box.baselines[i]!),
    );
  }
  ctx.strokeStyle = '#687bb3';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(72, 1748);
  ctx.lineTo(1008, 1748);
  ctx.stroke();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const path of layout.route.paths) {
    ctx.beginPath();
    path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.strokeStyle = '#f6c6d6';
    ctx.lineWidth = 18;
    ctx.stroke();
    ctx.strokeStyle = '#d8447a';
    ctx.lineWidth = 10;
    ctx.stroke();
  }
  for (const p of layout.route.stops) {
    ctx.fillStyle = '#fff6e3';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 11, 0, 2 * Math.PI);
    ctx.fill();
  }
  if (layout.route.end) {
    const p = layout.route.end;
    ctx.fillStyle = '#ffc53d';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 19, 0, 2 * Math.PI);
    ctx.fill();
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error('Journal PNG encoding failed'))),
      'image/png',
    ),
  );
  return { file: new File([blob], pictureFilename(trip), { type: 'image/png' }), photoFallback };
}
