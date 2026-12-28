import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type * as Content from '@phuot/content';
import { en } from '../src/i18n/en';
import { vi } from '../src/i18n/vi';
import { openPrep } from './open-prep';

const contentPath = `/@fs${decodeURIComponent(new URL('../../../packages/content/src/index.ts', import.meta.url).pathname)}`;
const world = (page: Page) => page.locator('[data-world-ready]');
async function ready(page: Page) {
  await expect(world(page)).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
}
async function openStop(page: Page, english: boolean) {
  const fog = page.getByRole('button', {
    name: (english ? en : vi)['event.fog-ma-pi-leng.lights'],
    exact: true,
  });
  const stop = page.getByRole('button', {
    name: `${(english ? en : vi)['poi.prompt']} ${english ? 'Ma Pi Leng Pass' : 'Đèo Mã Pí Lèng'}`,
    exact: true,
  });
  await expect(stop.or(fog).first()).toBeVisible({ timeout: 30_000 });
  if (await fog.isVisible()) await fog.click();
  await stop.click();
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText(
    english ? 'Ma Pi Leng Pass' : 'Đèo Mã Pí Lèng',
  );
}

test.beforeEach(async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
});

test('English preparation, stop menu and live sign locale persist back to Vietnamese', async ({
  page,
}) => {
  // Multiple world loads and preparation actions need margin with software rendering on CI.
  test.setTimeout(240_000);
  await page.goto('/');
  await ready(page);
  const km = await page.evaluate(async (path) => {
    const c: typeof Content = await import(path);
    return c.haGiangRoute.stops.find((stop) => stop.id === 'ma-pi-leng')!.distM / 1000;
  }, contentPath);
  await page.goto(`/?km=${km}&skipPrep=0`);
  await ready(page);
  await page.getByRole('button', { name: vi['locale.enLabel'], exact: true }).click();
  await expect(world(page)).toHaveAttribute('data-poi-sign-locale', 'en');
  // Exercise both directions without remounting the world or reloading the page.
  await page.getByRole('button', { name: en['locale.viLabel'], exact: true }).click();
  await expect(world(page)).toHaveAttribute('data-poi-sign-locale', 'vi');
  await page.getByRole('button', { name: vi['locale.enLabel'], exact: true }).click();
  await expect(world(page)).toHaveAttribute('data-poi-sign-locale', 'en');
  for (let step = 0; step < 3; step++) {
    await page.getByRole('button', { name: `${en['prep.next']} →`, exact: true }).click();
  }
  await page.getByRole('button', { name: `${en['prep.start']} →`, exact: true }).click();
  await openStop(page, true);
  await expect(page.getByRole('dialog')).not.toContainText('Mã Pí Lèng');
  await page.screenshot({ path: 'screenshots/t18b-en-stop-menu.png' });
  await page.getByRole('button', { name: en['poi.close'], exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  // The city start has an unobstructed shoulder sign, unlike the pass viewpoint.
  await page.goto('/?km=0&weather=clear&hour=12');
  await ready(page);
  await expect(world(page)).toHaveAttribute('data-poi-sign-locale', 'en');
  await expect
    .poll(async () => Number(await world(page).getAttribute('data-poi-markers')), {
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
  await page.screenshot({ path: 'screenshots/t18b-en-sign.png' });

  await page.goto(`/?km=${km}&skipPrep=0`);
  await ready(page);
  await page.getByRole('button', { name: en['locale.viLabel'], exact: true }).click();
  await expect(world(page)).toHaveAttribute('data-poi-sign-locale', 'vi');
  await page.goto(`/?km=${km}`);
  await page.reload();
  await ready(page);
  await expect(world(page)).toHaveAttribute('data-poi-sign-locale', 'vi');
  await openStop(page, false);
});

test('English upcoming HUD prefixes a real named food POI with Restaurant', async ({ page }) => {
  test.setTimeout(150_000);
  await openPrep(page);
  await ready(page);
  await page.getByRole('button', { name: vi['locale.enLabel'], exact: true }).click();
  const poi = await page.evaluate(async (path) => {
    const c: typeof Content = await import(path);
    const food = c.haGiangPois.pois.find(
      (poi) => poi.kind === 'food' && poi.name && !poi.segmentId && poi.distM > 10,
    );
    if (!food) throw new Error('Expected a named food POI on the main route');
    return { name: food.name, km: (food.distM - 1) / 1000 };
  }, contentPath);
  await page.goto(`/?km=${poi.km}`);
  await ready(page);
  await expect(world(page)).toHaveAttribute('data-poi-sign-locale', 'en');
  await expect(page.getByTestId('hud-upcoming')).toContainText(`Restaurant · ${poi.name}`);
  await expect(page.getByTestId('hud-upcoming')).toHaveText(/^🍜 Restaurant · /);
});

test('new PNG titles follow the current locale while existing album blobs stay unchanged', async ({
  page,
}) => {
  test.setTimeout(150_000);
  // Observe the actual text drawn into the PNG, rather than a separate DOM label.
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (/^(Ma Pi Leng Pass|Đèo Mã Pí Lèng) · km /.test(text)) {
        document.documentElement.dataset.photoTitle = text;
      }
      if (maxWidth === undefined) draw.call(this, text, x, y);
      else draw.call(this, text, x, y, maxWidth);
    };
  });
  await page.goto('/?km=0&weather=clear');
  await ready(page);
  const km = await page.evaluate(async (path) => {
    const c: typeof Content = await import(path);
    return c.haGiangRoute.stops.find((stop) => stop.id === 'ma-pi-leng')!.distM / 1000;
  }, contentPath);
  await page.goto(`/?km=${km}&weather=clear&hour=12`);
  await ready(page);
  await page.keyboard.press('KeyP');
  await expect(world(page)).toHaveAttribute('data-photo-mode', '1');
  await page.evaluate(async (path) => {
    const store: typeof import('../src/i18n/locale-store') = await import(path);
    store.setLocale('en');
  }, '/src/i18n/locale-store.ts');
  let download = page.waitForEvent('download');
  await page.getByRole('button', { name: en['photo.capture'], exact: true }).click();
  await download;
  await expect(page.locator('html')).toHaveAttribute(
    'data-photo-title',
    `Ma Pi Leng Pass · km ${Math.round(km * 10) / 10}`,
  );
  await expect(page.getByTestId('photo-count')).toHaveText('1');
  const originalPhoto = await page.evaluate(async (path) => {
    const store: typeof import('../src/photo/photo-service') = await import(path);
    const photo = store.usePhotoStore.getState().album[0]!;
    return { id: photo.meta.id, bytes: Array.from(new Uint8Array(await photo.blob.arrayBuffer())) };
  }, '/src/photo/photo-service.ts');
  await page.evaluate(async (path) => {
    const store: typeof import('../src/i18n/locale-store') = await import(path);
    store.setLocale('vi');
  }, '/src/i18n/locale-store.ts');
  download = page.waitForEvent('download');
  await page.getByRole('button', { name: vi['photo.capture'], exact: true }).click();
  await download;
  await expect(page.locator('html')).toHaveAttribute(
    'data-photo-title',
    `Đèo Mã Pí Lèng · km ${Math.round(km * 10) / 10}`,
  );
  await expect(page.getByTestId('photo-count')).toHaveText('2');
  const preserved = await page.evaluate(
    async ({ path, id }) => {
      const store: typeof import('../src/photo/photo-service') = await import(path);
      const photo = store.usePhotoStore.getState().album.find((entry) => entry.meta.id === id)!;
      return Array.from(new Uint8Array(await photo.blob.arrayBuffer()));
    },
    { path: '/src/photo/photo-service.ts', id: originalPhoto.id },
  );
  expect(preserved).toEqual(originalPhoto.bytes);
});

test('group lag switches both self and friend warnings and number formatting live', async ({
  page: host,
  context,
}) => {
  test.setTimeout(180_000);
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const guest = await context.newPage();
  // Use the real local room and a 3 km gap, as in group-hud.e2e.ts.
  await host.goto('/?net=local&km=3&skipPrep=0');
  await guest.goto('/?net=local');
  for (const page of [host, guest]) {
    await page.getByRole('button', { name: vi['group.entry'] }).click();
  }
  await host.getByLabel(vi['group.nickname']).fill('Minh');
  await host.getByRole('button', { name: vi['group.create'], exact: true }).click();
  const code = (await host.getByTestId('room-code').textContent())!;
  await guest.getByLabel(vi['group.nickname']).fill('Lan');
  await guest.getByLabel(vi['group.code'], { exact: true }).fill(code);
  await guest.getByRole('button', { name: vi['group.join'], exact: true }).click();
  await expect(host.getByTestId('member-count')).toHaveText('2/10 người');
  await host.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const page of [host, guest]) {
    await expect(page.getByTestId('group-banner')).toContainText(code);
    for (let step = 0; step < 3; step++) {
      await page.getByRole('button', { name: `${vi['prep.next']} →`, exact: true }).click();
    }
    await page.getByRole('button', { name: `${vi['prep.start']} →`, exact: true }).click();
    await ready(page);
  }
  await expect(guest.getByTestId('group-lag')).toHaveText('Bạn đang tụt lại 3,0 km so với đoàn');
  await expect(host.getByTestId('group-lag')).toHaveText('Lan đang tụt lại 3,0 km');
  for (const locale of ['en', 'vi'] as const) {
    for (const page of [host, guest]) {
      // Change the actual preference while the same mounted HUD and stationary ride remain active.
      await page.evaluate(
        async ({ path, locale }) => {
          const store: typeof import('../src/i18n/locale-store') = await import(path);
          store.setLocale(locale);
        },
        { path: '/src/i18n/locale-store.ts', locale },
      );
    }
    await expect(guest.getByTestId('group-lag')).toHaveText(
      locale === 'en' ? 'You are 3.0 km behind the group' : 'Bạn đang tụt lại 3,0 km so với đoàn',
    );
    await expect(host.getByTestId('group-lag')).toHaveText(
      locale === 'en' ? 'Lan is 3.0 km behind' : 'Lan đang tụt lại 3,0 km',
    );
  }
});
