import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';

async function start(page: Page, impactKmh: number) {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.goto(`/?crash=${impactKmh}`);
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 30_000,
  });
  // Relaxed riding isolates recovery and treatment from mechanical fault dialogs.
  await page.getByRole('button', { name: new RegExp(vi['prep.relaxed']) }).click();
  const next = () => page.getByRole('button', { name: vi['prep.next'] }).click();
  await next();
  await next();
  await page.getByTestId('item-first-aid').getByRole('button', { name: /^Thêm/ }).click();
  await next();
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  await expect(page.getByTestId('crash-banner')).toBeVisible();
}

test('heavy crash pauses riding for six seconds, shows injury and first aid heals it', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await start(page, 50);
  const started = Date.now();
  const banner = page.getByTestId('crash-banner');
  await expect(banner).toHaveText(vi['hud.crash.heavy']);
  await expect(page.getByTestId('hud-injury')).toContainText(vi['hud.injury']);
  await expect(page.getByTestId('hud-injury')).toContainText(vi['hud.injuryHelp']);
  const world = page.locator('[data-sim-clock]');
  const clock = await world.getAttribute('data-sim-clock');
  const km = await page.getByTestId('km').textContent();
  await page.keyboard.down('KeyW');
  await page.screenshot({ path: 'screenshots/crash-hud.png' });
  await expect(world).toHaveAttribute('data-ride-speed', '0');
  await expect(world).toHaveAttribute('data-sim-clock', clock!);
  await expect(page.getByTestId('km')).toHaveText(km!);
  expect(Number(await world.getAttribute('data-sim-max-speed'))).toBeLessThanOrEqual(45);
  await expect(banner).toBeHidden({ timeout: 8500 });
  expect(Date.now() - started).toBeGreaterThanOrEqual(5000);
  expect(Date.now() - started).toBeLessThan(8500);
  await page.keyboard.up('KeyW');
  await expect(page.getByTestId('hud-injury')).toBeVisible();
  await expect(world).toHaveAttribute('data-ride-speed', '0');
  await page.getByRole('button', { name: vi['prep.bag'], exact: false }).click();
  await page.getByTestId('bag-first-aid').getByRole('button', { name: vi['prep.use'] }).click();
  await expect(page.getByTestId('hud-injury')).toBeHidden();
  expect(errors).toEqual([]);
});

test('light crash recovers after three seconds without injury', async ({ page }) => {
  test.setTimeout(60_000);
  await start(page, 10);
  const started = Date.now();
  await expect(page.getByTestId('crash-banner')).toHaveText(vi['hud.crash.light']);
  await expect(page.getByTestId('hud-injury')).toBeHidden();
  await expect(page.getByTestId('crash-banner')).toBeHidden({ timeout: 5500 });
  expect(Date.now() - started).toBeGreaterThanOrEqual(2000);
  await expect(page.getByTestId('hud-injury')).toBeHidden();
});
