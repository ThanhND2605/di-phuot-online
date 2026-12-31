import { expect, test, type Page } from '@playwright/test';
import {
  buildPassportCatalog,
  serializeFinishedTrips,
  type FinishedTrip,
  type PhotoMeta,
} from '@phuot/shared';
import { haGiangNetwork, questPeople } from '@phuot/content';
import { vi } from '../src/i18n/vi';
import { en } from '../src/i18n/en';

const TRIPS = 'phuot-chibi:trips:v1';
const SAVE = 'phuot-chibi:save:v1';
const UNBOUND = 'phuot-chibi:passport-unbound:v1';
const finishedAt = Date.parse('2026-12-31T10:00:00Z');
const catalog = buildPassportCatalog(haGiangNetwork);
const ids = questPeople.slice(0, 5).map((person) => person.questId);
const savedTrip = (tripId = 'right-latest', helpedQuestIds: string[] = []): FinishedTrip => ({
  tripId,
  finishedAt,
  group: false,
  endedByCliff: false,
  stranded: false,
  titles: [],
  difficultyId: 'phuot',
  bikeId: 'wave',
  seasonId: 'tam-giac-mach',
  helpedQuestIds,
  stats: {
    finished: true,
    finishKind: 'bus',
    startClockMin: 420,
    playS: 3629,
    breakdowns: 1,
    journal: { legs: [{ segmentId: 'ha-giang', fromM: 0, toM: 165600 }], falls: 0 },
  },
  sim: { clockMin: 3400, odometerM: 165600, moneyVnd: 1250000 },
});

test.beforeEach(async ({ page }) => {
  test.setTimeout(90000);
  await page.clock.setFixedTime(new Date(finishedAt + 60000));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
});

async function seed(
  page: Page,
  {
    people = 0,
    photos = 0,
    stamps = false,
    multiple = false,
    locale = 'vi',
  }: {
    people?: number;
    photos?: number;
    stamps?: boolean;
    multiple?: boolean;
    locale?: 'vi' | 'en';
  } = {},
) {
  await page.goto('/');
  await expect(page.getByTestId('title-screen')).toBeVisible();
  await expect(page.getByRole('button', { name: vi['journal.reopen'] })).toHaveCount(0);
  const latest = savedTrip('right-latest', ids.slice(0, people));
  const older = {
    ...savedTrip('right-older'),
    finishedAt: finishedAt - 86400000,
    sim: { clockMin: 500, odometerM: 500, moneyVnd: 0 },
    endedByCliff: true,
    stats: {
      finished: true,
      startClockMin: 420,
      playS: 100,
      breakdowns: 0,
      journal: { legs: [{ segmentId: 'ha-giang', fromM: 0, toM: 500 }], falls: 1 },
    },
  } satisfies FinishedTrip;
  await page.evaluate(
    async ({ trips, photos, pending, locale, finishedAt }) => {
      localStorage.setItem('phuot.locale', locale);
      localStorage.setItem('phuot-chibi:trips:v1', trips);
      if (pending.length)
        localStorage.setItem(
          'phuot-chibi:passport-unbound:v1',
          JSON.stringify({ version: 1, pending }),
        );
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
      const context = canvas.getContext('2d')!;
      const records = [];
      for (let i = 0; i < photos + 1; i++) {
        // Locally drawn fixture photos: no external image or remote album involved.
        context.fillStyle = i % 2 ? '#83bfd4' : '#b3a1bf';
        context.fillRect(0, 0, 480, 300);
        context.fillStyle = '#fff0bd';
        context.beginPath();
        context.arc(365, 55, 25, 0, 2 * Math.PI);
        context.fill();
        context.fillStyle = '#568a71';
        context.beginPath();
        context.moveTo(0, 270);
        context.lineTo(120, 85);
        context.lineTo(260, 220);
        context.lineTo(390, 120);
        context.lineTo(480, 260);
        context.lineTo(480, 300);
        context.lineTo(0, 300);
        context.fill();
        context.fillStyle = '#fff6e3';
        context.font = '22px sans-serif';
        context.fillText(`Memory ${i + 1}`, 20, 280);
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('Missing photo')))),
        );
        const id = `right-photo-${i}`;
        const meta = {
          id,
          tripId: i < photos ? 'right-latest' : 'right-older',
          createdAt: finishedAt - 1000 + i,
          clockMin: 348 + i,
          distM: (i + 1) * 1000,
          stopId: null,
          poseId: 'standing',
          filterId: 'none',
          frameId: 'polaroid',
          width: 480,
          height: 300,
        } satisfies PhotoMeta;
        records.push({ id, meta, blob });
      }
      const transaction = db.transaction('photos', 'readwrite');
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
      for (const record of records) transaction.objectStore('photos').put(record);
      await done;
      db.close();
    },
    {
      trips: serializeFinishedTrips(multiple ? [latest, older] : [latest]),
      photos,
      locale,
      finishedAt,
      pending: stamps
        ? catalog.slice(0, 8).map(({ networkId, segmentId, stopId }, i) => ({
            networkId,
            segmentId,
            stopId,
            visitedAt: new Date(finishedAt - 60000 + i * 1000).toISOString(),
          }))
        : [],
    },
  );
  await page.reload();
  return locale === 'vi' ? vi : en;
}

async function openBook(page: Page, messages: typeof vi | typeof en = vi) {
  await page.getByRole('button', { name: messages['journal.reopen'] }).click();
  const dialog = page.getByRole('dialog');
  // The book comes with the part of the game that loads after the title screen.
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  await expect(
    dialog.getByRole('button', { name: messages['journal.close'], exact: true }),
  ).toBeFocused();
  return dialog;
}

async function captureRight(page: Page, name: string) {
  for (const [width, height] of [
    [1280, 720],
    [844, 390],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    if (width === 1280) {
      const scroll = await page
        .locator('.summary-backdrop')
        .evaluate((element) => ({ height: element.clientHeight, content: element.scrollHeight }));
      expect(scroll.content).toBeLessThanOrEqual(scroll.height);
      const right = page.locator('.journal-right');
      expect(await right.evaluate((element) => element.scrollHeight)).toBeLessThanOrEqual(
        await right.evaluate((element) => element.clientHeight),
      );
    } else await page.locator('.journal-right').scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    for (const button of await page.getByRole('dialog').getByRole('button').all()) {
      const box = await button.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: `screenshots/t39-6/right-${name}-${width}x${height}.png` });
  }
}

for (const count of [0, 1, 3, 5])
  test(`right page remembers ${count} people and ignores unknown quests`, async ({ page }) => {
    await seed(page, { people: count, photos: count === 3 ? 2 : 0, stamps: count === 3 });
    // Exercise a future quest ID separately from the visually empty/full fixtures.
    if (count === 1) {
      await page.evaluate(() => {
        const raw = JSON.parse(localStorage.getItem('phuot-chibi:trips:v1')!);
        raw.trips[0].helpedQuestIds.push('unrecognized-future-quest');
        localStorage.setItem('phuot-chibi:trips:v1', JSON.stringify(raw));
      });
      await page.reload();
    }
    const dialog = await openBook(page);
    await expect(dialog.locator('.journal-people-list > li')).toHaveCount(Math.min(count, 3));
    await expect(dialog.getByRole('img')).toHaveCount(count === 3 ? 2 : 0);
    if (!count) await expect(dialog).toContainText(vi['journal.noPeople']);
    if (count === 5) await expect(dialog).toContainText('và 2 người nữa');
    await expect(dialog).not.toContainText('unrecognized-future-quest');
    for (const quote of await dialog.locator('blockquote').all()) {
      expect(await quote.evaluate((element) => element.scrollHeight)).toBeLessThanOrEqual(
        await quote.evaluate((element) => element.clientHeight),
      );
    }
    if (count === 0) {
      await expect(dialog.locator('.journal-passport')).toHaveCount(0);
      await captureRight(page, 'empty');
    }
    if (count === 3) {
      await expect(dialog).toContainText('8 trong 11 dấu');
      await captureRight(page, 'full');
    }
  });

test('seven photos page newest first, enlarge, release URLs and survive reloading', async ({
  page,
}) => {
  await seed(page, { people: 5, photos: 7, stamps: true });
  await page.evaluate(() => {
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
    Object.assign(window, { journalUrls: tracker });
  });
  const dialog = await openBook(page);
  const images = dialog.getByRole('img');
  await expect(images).toHaveCount(2);
  await expect(images.first()).toHaveAttribute('alt', 'Kỷ niệm tại km 7');
  await expect(dialog.locator('.summary-memory').first()).toContainText('5:54');
  await expect(dialog).toContainText('1–2 trong 7');
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: vi['journal.replay'] })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Kỷ niệm tại km 7' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog.locator('[aria-expanded="true"]')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(dialog.locator('[aria-expanded="true"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog.locator('[aria-expanded="true"]')).toHaveCount(0);
  for (const range of ['3–4 trong 7', '5–6 trong 7', '7–7 trong 7']) {
    await dialog.getByRole('button', { name: vi['journal.nextPhotos'] }).click();
    await expect(dialog).toContainText(range);
  }
  await expect(dialog.getByRole('button', { name: vi['journal.nextPhotos'] })).toBeDisabled();
  await expect(images).toHaveCount(1);
  await expect(images.first()).toHaveAttribute('alt', 'Kỷ niệm tại km 1');
  await dialog.getByRole('button', { name: vi['journal.previousPhotos'] }).click();
  await expect(dialog).toContainText('5–6 trong 7');
  await dialog.getByRole('button', { name: vi['journal.previousPhotos'] }).click();
  await dialog.getByRole('button', { name: vi['journal.previousPhotos'] }).click();
  await captureRight(page, 'many');
  await dialog.getByRole('button', { name: vi['journal.close'], exact: true }).click();
  const urls = await page.evaluate(
    () => Reflect.get(window, 'journalUrls') as { created: string[]; revoked: string[] },
  );
  expect(urls.created.length).toBeGreaterThan(2);
  expect(urls.revoked.sort()).toEqual(urls.created.sort());
  await page.reload();
  await openBook(page);
  await expect(page.getByRole('img').first()).toHaveAttribute('alt', 'Kỷ niệm tại km 7');
  await expect
    .poll(() =>
      page
        .getByRole('img')
        .first()
        .evaluate((element: HTMLImageElement) => element.naturalWidth),
    )
    .toBeGreaterThan(0);
});

test('reopened books flip trips, close with Escape and preserve a resumable save', async ({
  page,
}) => {
  await seed(page, { photos: 2, stamps: true, multiple: true });
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60000,
  });
  await page.getByRole('button', { name: vi['title.go'], exact: true }).click();
  await expect(page.getByTestId('title-screen')).toHaveCount(0, { timeout: 60000 });
  const progress = await page.evaluate(async (path) => {
    const module: typeof import('../src/state/game-store') = await import(path);
    const session = module.useGameStore.getState()!.session;
    session.rideState.distM = 500;
    session.rideState.odometerM = 500;
    session.state.odometerM = 500;
    const save = session.toSave();
    localStorage.setItem('phuot-chibi:save:v1', JSON.stringify(save));
    return { id: save.tripId, raw: localStorage.getItem('phuot-chibi:save:v1') };
  }, '/src/state/game-store.ts');
  await page.reload();
  await expect(page.getByRole('button', { name: vi['title.resume'], exact: true })).toBeVisible();
  const archive = await page.evaluate((key) => localStorage.getItem(key), TRIPS);
  const progressBeforeBook = await page.evaluate((key) => localStorage.getItem(key), SAVE);
  const dialog = await openBook(page);
  await expect(dialog.getByRole('button', { name: vi['summary.restart'] })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: vi['journal.ink'], exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('img').first()).toHaveAttribute('alt', 'Kỷ niệm tại km 2');
  await captureRight(page, 'reopened');
  await dialog.getByRole('button', { name: vi['journal.previousTrip'] }).click();
  await expect(page.getByTestId('summary-distance')).toHaveText('0,5 km');
  await expect(dialog.getByRole('img')).toHaveCount(1);
  await expect(dialog.getByRole('img')).toHaveAttribute('alt', 'Kỷ niệm tại km 3');
  await dialog.getByRole('button', { name: vi['journal.nextSavedTrip'] }).click();
  await expect(page.getByTestId('summary-distance')).toHaveText('165,6 km');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: vi['journal.reopen'] })).toBeFocused();
  expect(await page.evaluate((key) => localStorage.getItem(key), TRIPS)).toBe(archive);
  expect(await page.evaluate((key) => localStorage.getItem(key), SAVE)).toBe(progressBeforeBook);
  await page.getByRole('button', { name: vi['title.resume'], exact: true }).click();
  await expect(page.getByTestId('title-screen')).toHaveCount(0, { timeout: 60000 });
  expect(
    await page.evaluate(async (path) => {
      const module: typeof import('../src/state/game-store') = await import(path);
      return module.useGameStore.getState()!.session.tripId;
    }, '/src/state/game-store.ts'),
  ).toBe(progress.id);
  expect(
    await page.evaluate(async (path) => {
      const module: typeof import('../src/state/game-store') = await import(path);
      return module.useGameStore.getState()!.session.rideState.distM;
    }, '/src/state/game-store.ts'),
  ).toBeCloseTo(500, 0);
});

for (const method of ['mouse', 'Enter', 'Space', 'unpressed'] as const)
  test(`ink ritual with ${method} never changes saved stamps`, async ({ page }) => {
    await seed(page, { stamps: true, photos: 2, people: 3 });
    const before = await page.evaluate((key) => localStorage.getItem(key), UNBOUND);
    await page.getByRole('button', { name: vi['title.go'], exact: true }).click();
    await expect(page.getByTestId('title-screen')).toHaveCount(0, { timeout: 60000 });
    await page.evaluate(
      async ({ path, trip }) => {
        const module: typeof import('../src/state/game-store') = await import(path);
        const state = module.useGameStore.getState()!;
        state.session.tripId = trip.tripId;
        state.session.questLog = { active: [], doneIds: trip.helpedQuestIds };
        state.session.stats = trip.stats;
        state.session.state.clockMin = trip.sim.clockMin;
        state.session.state.odometerM = trip.sim.odometerM;
        state.session.finished = true;
        module.useGameStore.setState({ ...state });
      },
      { path: '/src/state/game-store.ts', trip: savedTrip('right-latest', ids.slice(0, 3)) },
    );
    const dialog = page.getByRole('dialog');
    const ink = dialog.getByRole('button', { name: vi['journal.ink'], exact: true });
    await expect(ink).toHaveAttribute('aria-pressed', 'false');
    if (method === 'mouse') await captureRight(page, 'finished');
    if (method !== 'unpressed') {
      if (method === 'mouse') await ink.click();
      else {
        await ink.focus();
        await page.keyboard.press(method);
      }
      await expect(ink).toHaveAttribute('aria-pressed', 'true');
      await expect(ink.locator('.stamp')).toHaveCSS('animation-name', 'journal-ink');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(ink.locator('.stamp')).toHaveCSS('animation-name', 'none');
    }
    expect(await page.evaluate((key) => localStorage.getItem(key), UNBOUND)).toBe(before);
    await page.reload();
    await openBook(page);
    await expect(page.getByRole('button', { name: vi['journal.ink'], exact: true })).toHaveCount(0);
    await expect(page.locator('.journal-stamps .stamp')).toHaveCount(5);
  });

test('an unreadable finished snapshot still restarts and keeps a real save during a trial', async ({
  page,
}) => {
  await page.goto('/?km=0&hour=7&weather=clear');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60000,
  });
  await page.evaluate(async (path) => {
    const module: typeof import('../src/state/game-store') = await import(path);
    const state = module.useGameStore.getState()!;
    state.session.stats.startClockMin = state.session.state.clockMin + 100;
    state.session.stats.finished = true;
    state.session.finished = true;
    localStorage.setItem('phuot-chibi:save:v1', 'real-save-kept');
    module.useGameStore.setState({ ...state });
  }, '/src/state/game-store.ts');
  const dialog = page.getByRole('dialog', { name: vi['journal.finished'] });
  await expect(dialog).toContainText(vi['summary.welcome']);
  const restart = dialog.getByRole('button', { name: vi['summary.restart'] });
  await expect(restart).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(restart).toBeFocused();
  await restart.click();
  await expect(page.getByTestId('title-screen')).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), SAVE)).toBe('real-save-kept');
});

test('English right page fits at 1280x720 with all sections and photo pagination', async ({
  page,
}) => {
  const messages = await seed(page, { people: 5, photos: 7, stamps: true, locale: 'en' });
  const dialog = await openBook(page, messages);
  await expect(dialog).toContainText('and 2 more');
  await expect(dialog).toContainText('8 of 11 stamps');
  await expect(dialog).toContainText('1–2 of 7');
  await captureRight(page, 'english');
});

test('the reopening link stays usable on phones beside an unfinished trip', async ({ page }) => {
  await seed(page, { photos: 2 });
  await page.getByRole('button', { name: vi['title.go'], exact: true }).click();
  await expect(page.getByTestId('title-screen')).toHaveCount(0, { timeout: 60000 });
  await page.reload();
  await expect(page.getByRole('button', { name: vi['title.resume'], exact: true })).toBeVisible();
  for (const [width, height] of [
    [844, 390],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    const link = page.getByRole('button', { name: vi['journal.reopen'] });
    const box = await link.boundingBox();
    const view = await page.locator('.title-view').boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(view!.y + view!.height);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: `screenshots/t39-6/right-title-${width}x${height}.png` });
    await link.click();
    await expect(page.getByRole('dialog').getByRole('img')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(link).toBeFocused();
  }
});

test('a full loop still fits while the handwriting and display fonts are unavailable', async ({
  page,
}) => {
  await page.route(/https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com)\//, (route) =>
    route.abort(),
  );
  await seed(page, { photos: 7, stamps: true });
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('phuot-chibi:trips:v1')!);
    raw.trips[0].stats.finishKind = 'loop';
    raw.trips[0].sim.odometerM = 303500;
    localStorage.setItem('phuot-chibi:trips:v1', JSON.stringify(raw));
  });
  await page.reload();
  const dialog = await openBook(page);
  await page.evaluate(() => document.fonts.ready);
  const last = await dialog.locator('.journal-numbers > :last-child').boundingBox();
  const smallprint = await dialog.locator('.journal-smallprint').boundingBox();
  expect(last!.y + last!.height + 3).toBeLessThanOrEqual(smallprint!.y);
  await captureRight(page, 'fallback-fonts');
});

test('trial URLs hide a passport already saved on this device', async ({ page }) => {
  await seed(page, { stamps: true });
  const before = await page.evaluate((key) => localStorage.getItem(key), UNBOUND);
  for (const query of ['km=0&hour=7&weather=clear', 'net=local']) {
    await page.goto(`/?${query}`);
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 60000,
    });
    await page.evaluate(
      async ({ path, trip }) => {
        const module: typeof import('../src/state/game-store') = await import(path);
        const state = module.useGameStore.getState()!;
        state.session.preparing = false;
        state.session.stats = trip.stats;
        state.session.state.clockMin = trip.sim.clockMin;
        state.session.state.odometerM = trip.sim.odometerM;
        state.session.finished = true;
        module.useGameStore.setState({ ...state, preparing: false });
      },
      { path: '/src/state/game-store.ts', trip: savedTrip() },
    );
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('.journal-passport')).toHaveCount(0);
    expect(await page.evaluate((key) => localStorage.getItem(key), UNBOUND)).toBe(before);
  }
});
