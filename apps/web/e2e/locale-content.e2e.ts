import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type * as Content from '@phuot/content';
import { en } from '../src/i18n/en';
import { vi } from '../src/i18n/vi';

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
  await page.goto('/');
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
