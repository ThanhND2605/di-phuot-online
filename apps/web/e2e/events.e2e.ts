import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type * as Content from '@phuot/content';
import { vi } from '../src/i18n/vi';
import { openPrep } from './open-prep';

const world = (page: Page) => page.locator('[data-sim-money]');
const value = async (page: Page, key: string) =>
  Number(await world(page).getAttribute(`data-sim-${key}`));
async function ready(page: Page, query: string) {
  if (query) await page.goto(`/${query}`);
  else await openPrep(page);
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 30000,
  });
}
async function prep(page: Page, raincoat = false) {
  const next = () => page.getByRole('button', { name: vi['prep.next'] }).click();
  await next();
  await next();
  if (raincoat)
    await page.getByTestId('item-raincoat').getByRole('button', { name: /^Thêm/ }).click();
  await next();
}
const consoleErrors = new Map<Page, string[]>();
test.afterEach(async ({ page }) => {
  expect(consoleErrors.get(page)).toEqual([]);
  consoleErrors.delete(page);
});
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  consoleErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    // Chromium reports the expected HTTP 503 at the network layer; application errors still fail.
    if (
      message.type() === 'error' &&
      !message
        .text()
        .startsWith('Failed to load resource: the server responded with a status of 503')
    )
      errors.push(message.text());
  });
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: {
        hourly: {
          time: Array.from(
            { length: 72 },
            (_, hour) =>
              `2026-11-${String(11 + Math.floor(hour / 24)).padStart(2, '0')}T${String(hour % 24).padStart(2, '0')}:00`,
          ),
          precipitation: Array.from({ length: 72 }, (_, hour) => (hour === 7 ? 1 : 0)),
          weather_code: Array.from({ length: 72 }, (_, hour) => (hour === 7 ? 61 : 0)),
        },
      },
    }),
  );
  test.info().annotations.push({
    type: 'network',
    description: 'Open-Meteo is intercepted; no live weather requests.',
  });
});
test('corn choice pays and feeds; modal pauses and traps focus on mobile', async ({ page }) => {
  await ready(page, '?event=corn-seller');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(vi['event.corn-seller.title']);
  const cash = await value(page, 'money');
  const satiety = await value(page, 'satiety');
  const clock = await world(page).getAttribute('data-sim-clock-exact');
  expect(clock).not.toBeNull();
  await page.keyboard.press('Escape');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW');
  await expect(world(page)).toHaveAttribute('data-sim-clock-exact', clock!);
  await expect(dialog).toBeVisible();
  await page.screenshot({ path: 'screenshots/t10-event.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'screenshots/t10-mobile-event.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button').last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button').first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  expect(await value(page, 'money')).toBe(cash - 20000);
  expect(await value(page, 'satiety')).toBeCloseTo(Math.min(100, satiety + 20), 0);
  const resumedClock = await value(page, 'clock-exact');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(3000);
  await page.keyboard.up('KeyW');
  expect(await value(page, 'clock-exact')).toBeGreaterThan(resumedClock);
});
test('flat tyre requires kit and mechanic charges 150000', async ({ page }) => {
  await ready(page, '?event=flat-tyre');
  const patch = page.getByRole('button', { name: /Tự vá săm/ });
  await expect(patch).toBeDisabled();
  await expect(patch).toContainText(`${vi['event.missingItem']} ${vi['prep.patch-kit']}`);
  await page.screenshot({ path: 'screenshots/t10-event-locked.png' });
  const cash = await value(page, 'money');
  await page.getByRole('button', { name: vi['event.flat-tyre.mechanic'] }).click();
  expect(await value(page, 'money')).toBe(cash - 150000);
});
test('raincoat packed during preparation unlocks rain choice', async ({ page }) => {
  await ready(page, '?event=rain-start&skipPrep=0');
  await prep(page, true);
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  await expect(page.getByRole('button', { name: vi['event.rain-start.raincoat'] })).toBeEnabled();
  await page.getByRole('button', { name: vi['event.rain-start.raincoat'] }).click();
});
test('boat at route stop spends money and advances three hours', async ({ page }) => {
  // Two world loads each allow 30s; leave time for menu actions and the screenshot on slow CI.
  test.setTimeout(90_000);
  await ready(page, '?km=0');
  const km = await page.evaluate(
    async (path) => {
      const c: typeof Content = await import(path);
      return c.haGiangRoute.stops.find((stop) => stop.id === 'ma-pi-leng')!.distM / 1000;
    },
    `/@fs${decodeURIComponent(new URL('../../../packages/content/src/index.ts', import.meta.url).pathname)}`,
  );
  await ready(page, `?km=${km}`);
  // A fog event can occur naturally at this stop; resolve it before opening the menu.
  const fog = page.getByRole('button', { name: vi['event.fog-ma-pi-leng.lights'] });
  const stop = page.getByRole('button', { name: new RegExp(`^${vi['poi.prompt']} .*Mã Pí Lèng`) });
  await expect(stop.or(fog).first()).toBeVisible();
  if (await fog.isVisible()) await fog.click();
  await stop.click();
  const cash = await value(page, 'money');
  const clock = await value(page, 'clock');
  await page.getByRole('button', { name: /Đi thuyền sông Nho Quế/ }).click();
  expect(await value(page, 'money')).toBe(cash - 150000);
  expect(await value(page, 'clock')).toBe(clock + 180);
  await page.screenshot({ path: 'screenshots/t10-boat.png' });
});
for (const failure of [false, true]) {
  test(`real weather ${failure ? 'falls back on 503' : 'shows rain at 07'}`, async ({ page }) => {
    if (failure)
      await page.route('https://api.open-meteo.com/**', (route) =>
        route.fulfill({ status: 503, body: 'Unavailable' }),
      );
    await ready(page, '');
    await prep(page);
    await page.getByRole('checkbox', { name: vi['weather.toggle'] }).check();
    await page.getByRole('button', { name: vi['prep.start'] }).click();
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: vi[failure ? 'weather.fallback' : 'weather.used'] }),
    ).toBeVisible();
    if (!failure) {
      await expect(world(page)).toHaveAttribute('data-weather', 'rain');
      await page.screenshot({ path: 'screenshots/t10-weather-rain.png' });
    }
    const rainChoice = page.getByRole('button', { name: vi['event.rain-start.ride'] });
    if (await rainChoice.isVisible()) await rainChoice.click();
    await page.keyboard.down('KeyW');
    await expect
      .poll(async () => Number(await world(page).getAttribute('data-ride-speed')), {
        timeout: 30000,
      })
      .toBeGreaterThan(0);
    await page.keyboard.up('KeyW');
  });
}
