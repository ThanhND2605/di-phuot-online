import { expect, test, type Page } from '@playwright/test';
import { mkdir, readFile, copyFile, writeFile } from 'node:fs/promises';
import { serializeFinishedTrips, type FinishedTrip, type PhotoMeta } from '@phuot/shared';
import { vi } from '../src/i18n/vi';
import { en } from '../src/i18n/en';

const directory = 'screenshots/t39-6-5';
const finishedAt = Date.parse('2026-12-31T10:00:00Z');
type Scenario = 'photo' | 'no-photo' | 'english' | 'short' | 'cliff';
function tripFor(scenario: Scenario): FinishedTrip {
  const short = scenario === 'short' || scenario === 'cliff';
  const distance = short ? (scenario === 'short' ? 100 : 500) : 165600;
  return {
    tripId: 'portrait-123456789',
    finishedAt,
    group: scenario === 'english',
    endedByCliff: short,
    stranded: false,
    titles: [],
    difficultyId: 'phuot',
    bikeId: 'wave',
    seasonId: 'tam-giac-mach',
    helpedQuestIds: short ? [] : ['letter-home', 'corn-for-chickens'],
    stats: {
      finished: true,
      ...(short ? {} : { finishKind: 'bus' as const }),
      startClockMin: 420,
      playS: 3700,
      breakdowns: 1,
      journal: {
        legs: [{ segmentId: 'ha-giang', fromM: 0, toM: distance }],
        falls: short ? 2 : 1,
        worstFall: {
          kind: short ? 'cliff' : 'scrape',
          segmentId: 'ha-giang',
          distM: short ? distance : 112000,
        },
      },
    },
    sim: { clockMin: short ? 430 : 3400, odometerM: distance, moneyVnd: 1250000 },
  };
}
async function seed(page: Page, scenario: Scenario = 'no-photo') {
  const trip = tripFor(scenario);
  await page.addInitScript(
    ({ raw, locale }) => {
      localStorage.setItem('phuot-chibi:trips:v1', raw);
      localStorage.setItem('phuot.locale', locale);
      const tracker = { created: [] as string[], revoked: [] as string[] };
      const create = URL.createObjectURL.bind(URL);
      const revoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = (blob) => {
        const url = create(blob);
        tracker.created.push(url);
        return url;
      };
      URL.revokeObjectURL = (url) => {
        tracker.revoked.push(url);
        revoke(url);
      };
      Object.assign(window, { portraitUrls: tracker });
    },
    { raw: serializeFinishedTrips([trip]), locale: scenario === 'english' ? 'en' : 'vi' },
  );
  await page.goto('/');
  if (scenario === 'photo') {
    await page.evaluate(
      async ({ finishedAt, tripId }) => {
        const request = indexedDB.open('phuot-chibi', 1);
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          request.onupgradeneeded = () =>
            request.result.createObjectStore('photos', { keyPath: 'id' });
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const canvas = document.createElement('canvas');
        canvas.width = 480;
        canvas.height = 300;
        const records = [];
        for (let i = 0; i < 3; i++) {
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = ['#af4030', '#2f9c8a', '#e9ac50'][i]!;
          ctx.fillRect(0, 0, 480, 300);
          ctx.fillStyle = '#fff0bd';
          ctx.beginPath();
          ctx.arc(365, 55, 25, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#365f59';
          ctx.beginPath();
          ctx.moveTo(0, 250);
          ctx.lineTo(120, 85);
          ctx.lineTo(260, 220);
          ctx.lineTo(390, 120);
          ctx.lineTo(480, 260);
          ctx.lineTo(480, 300);
          ctx.lineTo(0, 300);
          ctx.fill();
          ctx.strokeStyle = '#e9cba9';
          ctx.lineWidth = 20;
          ctx.beginPath();
          ctx.moveTo(190, 300);
          ctx.bezierCurveTo(310, 255, 160, 245, 260, 220);
          ctx.stroke();
          const blob = await new Promise<Blob>((resolve, reject) =>
            canvas.toBlob(
              (b) => (b ? resolve(b) : reject(new Error('Photo fixture failed'))),
              'image/png',
            ),
          );
          const id = `portrait-photo-${i}`;
          const meta: PhotoMeta = {
            id,
            tripId: i === 2 ? 'other-trip' : tripId,
            createdAt: finishedAt + i,
            clockMin: 420,
            distM: 1000,
            stopId: null,
            poseId: 'standing',
            filterId: 'none',
            frameId: 'none',
            width: 480,
            height: 300,
          };
          records.push({ id, meta, blob });
        }
        const tx = db.transaction('photos', 'readwrite');
        const done = new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        records.forEach((record) => tx.objectStore('photos').put(record));
        await done;
        db.close();
      },
      { finishedAt, tripId: trip.tripId },
    );
  }
  await page
    .getByRole('button', {
      name: scenario === 'english' ? en['journal.reopen'] : vi['journal.reopen'],
      exact: true,
    })
    .click();
  await expect(page.locator('.journal-dialog')).toBeVisible({ timeout: 60000 });
  return trip;
}
const modal = (page: Page) => page.locator('[data-journal-share]');
async function ready(page: Page) {
  await expect(modal(page).getByRole('img')).toBeVisible({ timeout: 30000 });
  await expect(modal(page).locator('button').first()).toHaveAttribute('aria-disabled', 'false', {
    timeout: 30000,
  });
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await mkdir(directory, { recursive: true });
});

for (const scenario of ['photo', 'no-photo', 'english', 'short', 'cliff'] as const) {
  test(`local PNG ${scenario}: exact bytes, size, responsive preview`, async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false }),
    );
    await seed(page, scenario);
    const labels = scenario === 'english' ? en : vi;
    const trigger = page.getByRole('button', { name: labels['journal.savePortrait'], exact: true });
    await expect(
      page.getByRole('button', { name: labels['journal.sendFriend'], exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: labels['journal.close'], exact: true }),
    ).toBeFocused();
    await trigger.click();
    await ready(page);
    const save = modal(page).getByRole('button', {
      name: labels['journal.saveDevice'],
      exact: true,
    });
    await expect(save).toBeFocused();
    const preview = await modal(page)
      .getByRole('img')
      .evaluate(async (img: HTMLImageElement) => {
        const bytes = Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer()));
        const canvas = document.createElement('canvas');
        canvas.width = 1080;
        canvas.height = 1920;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        return {
          bytes,
          pixel: Array.from(ctx.getImageData(100, 100, 1, 1).data),
          width: img.naturalWidth,
          height: img.naturalHeight,
        };
      });
    expect([preview.width, preview.height]).toEqual([1080, 1920]);
    if (scenario === 'photo') expect(preview.pixel).toEqual([47, 156, 138, 255]);
    let downloads = 0;
    page.on('download', () => downloads++);
    const downloaded = page.waitForEvent('download');
    await save.dblclick();
    const file = await downloaded;
    expect(file.suggestedFilename()).toMatch(/^phuot-chibi-[a-zA-Z0-9-]+\.png$/);
    const path = `${directory}/${scenario}.png`;
    await file.saveAs(path);
    const bytes = await readFile(path);
    expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(bytes.readUInt32BE(16)).toBe(1080);
    expect(bytes.readUInt32BE(20)).toBe(1920);
    expect([...bytes]).toEqual(preview.bytes);
    expect(downloads).toBe(1);
    if (scenario === 'photo' || scenario === 'no-photo') {
      for (const [width, height] of [
        [1280, 720],
        [844, 390],
        [390, 844],
      ]) {
        await page.setViewportSize({ width: width!, height: height! });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        for (const button of await modal(page).getByRole('button').all()) {
          const box = await button.boundingBox();
          expect(box!.width).toBeGreaterThanOrEqual(44);
          expect(box!.height).toBeGreaterThanOrEqual(44);
          await expect(button).toBeInViewport();
          const contrast = await button.evaluate((element) => {
            const style = getComputedStyle(element);
            const light = (color: string) =>
              (color.match(/[\d.]+/g) ?? [])
                .slice(0, 3)
                .map(Number)
                .map((v) => {
                  const c = v / 255;
                  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
                })
                .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
            const a = light(style.color);
            const b = light(style.backgroundColor);
            return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          });
          expect(contrast).toBeGreaterThanOrEqual(4.5);
        }
        const image = await modal(page).getByRole('img').boundingBox();
        const buttons = await modal(page).locator('.journal-share-actions').boundingBox();
        if (width === 390) expect(buttons!.y).toBeGreaterThanOrEqual(image!.y + image!.height);
        await page.screenshot({ path: `${directory}/${scenario}-${width}x${height}.png` });
      }
    } else await page.screenshot({ path: `${directory}/${scenario}-1280x720.png` });
    await page.keyboard.press('Escape');
    await expect(modal(page)).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await page.getByRole('button', { name: labels['journal.close'], exact: true }).click();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const state = (
            window as unknown as { portraitUrls: { created: string[]; revoked: string[] } }
          ).portraitUrls;
          return state.created.filter((url) => !state.revoked.includes(url));
        }),
      )
      .toEqual([]);
  });
}

async function mockShare(page: Page, outcome: 'sent' | 'cancelled' | 'failed') {
  await page.addInitScript((outcome) => {
    const calls: { name: string; type: string; size: number; active: boolean; title?: string }[] =
      [];
    Object.assign(window, { portraitShares: calls });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: (data: ShareData) =>
        data.files?.length === 1 &&
        data.files[0]?.type === 'image/png' &&
        data.files[0].size > 1000,
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (data: ShareData) => {
        const file = data.files![0]!;
        calls.push({
          name: file.name,
          type: file.type,
          size: file.size,
          active: navigator.userActivation.isActive,
          title: data.title,
        });
        return outcome === 'sent'
          ? Promise.resolve()
          : Promise.reject(
              new DOMException(
                'Share outcome',
                outcome === 'cancelled' ? 'AbortError' : 'NotAllowedError',
              ),
            );
      },
    });
  }, outcome);
}
for (const outcome of ['sent', 'cancelled', 'failed'] as const) {
  test(`native file share ${outcome}, focus trap and book Tab order`, async ({ page }) => {
    await mockShare(page, outcome);
    await seed(page);
    const trigger = page.getByRole('button', { name: vi['journal.sendFriend'], exact: true });
    await expect(trigger).toBeVisible({ timeout: 30000 });
    const close = page.getByRole('button', { name: vi['journal.close'], exact: true });
    await expect(close).toBeFocused();
    expect(
      await page.locator('.summary-backdrop').evaluate((el) => el.scrollHeight <= el.clientHeight),
    ).toBe(true);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: vi['journal.replay'] })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: vi['journal.savePortrait'] })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await trigger.click();
    await ready(page);
    if (outcome === 'sent') await page.screenshot({ path: `${directory}/send-1280x720.png` });
    const send = modal(page).getByRole('button', { name: vi['journal.sendFriend'] });
    await expect(send).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(modal(page).getByRole('button', { name: vi['journal.close'] })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(send).toBeFocused();
    await send.click();
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { portraitShares: unknown[] }).portraitShares.length,
        ),
      )
      .toBe(1);
    const calls = await page.evaluate(
      () =>
        (
          window as unknown as {
            portraitShares: { active: boolean; type: string; title: string }[];
          }
        ).portraitShares,
    );
    expect(calls[0]).toMatchObject({ active: true, type: 'image/png', title: 'Phượt Chibi' });
    if (outcome === 'failed') {
      await expect(modal(page).getByRole('alert')).toContainText(vi['journal.shareError']);
      const download = page.waitForEvent('download');
      await modal(page).getByRole('button', { name: vi['journal.saveDevice'] }).click();
      await download;
    } else await expect(modal(page).getByRole('alert')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(page.locator('.journal-dialog')).toBeVisible();
  });
}

test('finished ride opens the same preview and Escape never restarts or drives', async ({
  page,
}) => {
  await page.goto('/?km=0&hour=7&weather=clear');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60000,
  });
  await page.evaluate(
    async ({ path, trip }) => {
      const module: typeof import('../src/state/game-store') = await import(path);
      const state = module.useGameStore.getState()!;
      state.session.stats = trip.stats;
      state.session.state.odometerM = trip.sim.odometerM;
      state.session.state.clockMin = trip.sim.clockMin;
      state.session.finished = true;
      module.useGameStore.setState({ ...state });
    },
    { path: '/src/state/game-store.ts', trip: tripFor('no-photo') },
  );
  await expect(
    page.getByRole('button', { name: vi['summary.restart'], exact: true }),
  ).toBeFocused();
  const trigger = page.getByRole('button', { name: vi['journal.savePortrait'] });
  await trigger.click();
  await ready(page);
  const before = await page.getByTestId('summary-distance').textContent();
  await page.keyboard.press('KeyW');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.getByTestId('summary-distance')).toHaveText(before!);
  await expect(page.locator('.journal-dialog')).toBeVisible();
});

test('the picture is drawn once while the finished ride keeps reporting', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    Reflect.set(window, 'pictureDraws', 0);
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      if (this.width === 1080 && this.height === 1920)
        Reflect.set(window, 'pictureDraws', Number(Reflect.get(window, 'pictureDraws')) + 1);
      return original.apply(this, args);
    };
  });
  await page.goto('/?km=0&hour=7&weather=clear');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60000,
  });
  const path = '/src/state/game-store.ts';
  await page.evaluate(
    async ({ path, trip }) => {
      const module: typeof import('../src/state/game-store') = await import(path);
      const state = module.useGameStore.getState()!;
      state.session.stats = trip.stats;
      state.session.state.odometerM = trip.sim.odometerM;
      state.session.state.clockMin = trip.sim.clockMin;
      state.session.finished = true;
      module.useGameStore.setState({ ...state });
    },
    { path, trip: tripFor('no-photo') },
  );
  await page.getByRole('button', { name: vi['journal.savePortrait'] }).click();
  await ready(page);
  const draws = () => page.evaluate(() => Number(Reflect.get(window, 'pictureDraws')));
  const first = await draws();
  const lost = await page.evaluate(async () => {
    let gone = 0;
    const observer = new MutationObserver(() => {
      if (!document.querySelector('[data-journal-share] img')) gone += 1;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    // The world reports to the screen about once a second, also after the end.
    await new Promise((resolve) => setTimeout(resolve, 6000));
    observer.disconnect();
    return gone;
  });
  expect(lost).toBe(0);
  expect(await draws()).toBe(first);
  await expect(page.getByRole('button', { name: vi['journal.saveDevice'] })).toBeFocused();
});

for (const failure of ['context', 'encode'] as const) {
  test(`canvas ${failure} failure offers a working retry`, async ({ page }) => {
    await page.addInitScript((failure) => {
      const state = { fail: true };
      Object.assign(window, { portraitCanvas: state });
      const get = HTMLCanvasElement.prototype.getContext;
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        configurable: true,
        value: function (this: HTMLCanvasElement, ...args: Parameters<typeof get>) {
          return failure === 'context' && state.fail && this.width === 1080 && this.height === 1920
            ? null
            : get.apply(this, args);
        },
      });
      const encode = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
        if (failure === 'encode' && state.fail && this.width === 1080 && this.height === 1920)
          callback(null);
        else encode.call(this, callback, ...args);
      };
    }, failure);
    await seed(page);
    await page.getByRole('button', { name: vi['journal.savePortrait'] }).click();
    await expect(modal(page).getByRole('alert')).toContainText(vi['journal.pictureError']);
    await page.evaluate(() => {
      (window as unknown as { portraitCanvas: { fail: boolean } }).portraitCanvas.fail = false;
    });
    await modal(page).getByRole('button', { name: vi['journal.pictureRetry'] }).click();
    await ready(page);
  });
}

test('unreadable photo is reported with illustration and can be retried', async ({ page }) => {
  await page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode;
    const state = { fail: true };
    Object.assign(window, { portraitDecode: state });
    HTMLImageElement.prototype.decode = function () {
      if (state.fail) {
        return Promise.reject(new Error('Unreadable photo'));
      }
      return decode.call(this);
    };
  });
  await seed(page, 'photo');
  await page.getByRole('button', { name: vi['journal.savePortrait'] }).click();
  await ready(page);
  await expect(modal(page).getByRole('status')).toHaveText(vi['journal.photoFallback']);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const button of await modal(page).getByRole('button').all())
    await expect(button).toBeInViewport();
  await page.screenshot({ path: `${directory}/photo-fallback-390x844.png` });
  await page.evaluate(() => {
    (window as unknown as { portraitDecode: { fail: boolean } }).portraitDecode.fail = false;
  });
  await modal(page).getByRole('button', { name: vi['journal.pictureRetry'] }).click();
  await ready(page);
  await expect(modal(page).locator('#journal-share-status')).toBeEmpty();
});

test.afterAll(async () => {
  await copyFile('../../docs/ui-v2/nhat-ky-anh-doc.png', `${directory}/nhat-ky-anh-doc.png`);
  await writeFile(
    `${directory}/comparison.html`,
    '<!doctype html><meta charset="utf-8"><title>Journal portrait comparison</title><style>body{background:#101936;color:#fff;font:16px sans-serif}section{display:flex;gap:20px;flex-wrap:wrap}img{max-width:600px;max-height:720px;object-fit:contain}figure{margin:10px}</style><h1>Bản vẽ và ảnh xuất thực tế</h1><section><figure><figcaption>Bản vẽ</figcaption><img src="nhat-ky-anh-doc.png"></figure>' +
      ['photo', 'no-photo', 'english', 'short', 'cliff']
        .map((name) => `<figure><figcaption>${name}</figcaption><img src="${name}.png"></figure>`)
        .join('') +
      '</section>',
  );
});
