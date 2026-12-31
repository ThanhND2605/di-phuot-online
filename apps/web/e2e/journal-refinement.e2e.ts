import { expect, test } from '@playwright/test';
import { serializeFinishedTrips, type FinishedTrip } from '@phuot/shared';
import { vi } from '../src/i18n/vi';
import { en } from '../src/i18n/en';

for (const locale of ['vi', 'en'] as const) {
  test(`page and PNG share localized numbers and actual glyph spacing in ${locale}`, async ({
    page,
  }) => {
    test.setTimeout(90000);
    const trip: FinishedTrip = {
      tripId: 'refined-type',
      finishedAt: Date.parse('2026-12-31T10:00:00Z'),
      group: false,
      endedByCliff: false,
      stranded: false,
      titles: [],
      difficultyId: 'phuot',
      bikeId: 'wave',
      seasonId: 'tam-giac-mach',
      helpedQuestIds: ['letter-home'],
      stats: {
        finished: true,
        finishKind: 'bus',
        startClockMin: 420,
        playS: 3700,
        breakdowns: 0,
        journal: { legs: [{ segmentId: 'ha-giang', fromM: 0, toM: 165600 }], falls: 1 },
      },
      sim: { clockMin: 3400, odometerM: 165600, moneyVnd: 0 },
    };
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.addInitScript(
      ({ raw, locale }) => {
        localStorage.setItem('phuot-chibi:trips:v1', raw);
        localStorage.setItem('phuot.locale', locale);
      },
      { raw: serializeFinishedTrips([trip]), locale },
    );
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    await page.goto('/');
    await page
      .getByRole('button', { name: (locale === 'vi' ? vi : en)['journal.reopen'], exact: true })
      .click();
    await expect(page.locator('.journal-dialog')).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId('summary-distance')).toHaveText(
      locale === 'vi' ? '165,6 km' : '165.6 km',
    );
    await expect(page.locator('.journal-numbers')).toContainText(
      locale === 'vi' ? '1 người' : '1 person',
    );
    await expect(page.getByTestId('journal-falls')).toContainText(
      locale === 'vi' ? '1 lần ngã' : '1 fall',
    );
    const result = await page.evaluate(
      async ({ trip, locale, path }) => {
        const module: typeof import('../src/journal/share-picture') = await import(path);
        // Rendering first loads the same fonts the exported PNG uses.
        const picture = await module.renderSharePicture(trip, locale);
        const fonts = getComputedStyle(document.documentElement);
        const canvas = document.createElement('canvas');
        canvas.width = 1080;
        canvas.height = 1920;
        const ctx = canvas.getContext('2d')!;
        const url = URL.createObjectURL(picture.file);
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
          ctx.drawImage(image, 0, 0);
        } finally {
          URL.revokeObjectURL(url);
        }
        const sun = Array.from({ length: 36 }, (_, i) => {
          const angle = (i * Math.PI) / 18;
          return Array.from(
            ctx.getImageData(
              Math.round(560 + 70 * Math.cos(angle)),
              Math.round(330 + 70 * Math.sin(angle)),
              1,
              1,
            ).data,
          );
        });
        const foreground = Array.from(ctx.getImageData(283, 710, 1, 1).data);
        ctx.textBaseline = 'alphabetic';
        const font = (size: number, display: boolean) =>
          `${display ? 800 : 700} ${size}px ${fonts.getPropertyValue(display ? '--ui-font-display' : '--ui-font-body')}`;
        const text = module.pictureText({ ...trip, endedByCliff: true }, locale);
        text.metrics = text.metrics.map((m) => ({
          ...m,
          caption:
            locale === 'vi'
              ? 'Ánh sáng dịu dàng, mình vẫn dừng chân ngắm đường'
              : 'Gentle mountain light, we paused to enjoy the road',
        }));
        const layout = module.pictureLayout(
          text,
          (line, size, display) => {
            ctx.font = font(size, display);
            return ctx.measureText(line).width;
          },
          (line, size, display) => {
            ctx.font = font(size, display);
            const m = ctx.measureText(line);
            return { ascent: m.actualBoundingBoxAscent, descent: m.actualBoundingBoxDescent };
          },
        );
        return { layout, text, sun, foreground };
      },
      { trip, locale, path: '/src/journal/share-picture.ts' },
    );
    const boxes = result.layout.texts;
    for (const pixel of result.sun) expect(pixel).toEqual([255, 240, 190, 255]);
    expect(result.foreground).toEqual([216, 138, 174, 255]);
    expect(boxes[0]!.inkBounds.y - 804).toBeGreaterThanOrEqual(48);
    for (const index of [4, 6, 8]) expect(boxes[index]!.lines).toHaveLength(2);
    for (const index of [4, 6])
      expect(
        boxes[index + 1]!.inkBounds.y - boxes[index]!.inkBounds.y - boxes[index]!.inkBounds.height,
      ).toBeGreaterThanOrEqual(24);
    expect(boxes.at(-2)!.align).toBe('right');
    expect(boxes.at(-2)!.x + boxes.at(-2)!.width).toBe(1008);
    expect(result.text.metrics[0]!.value).toBe(locale === 'vi' ? '165,6 km' : '165.6 km');
  });
}
