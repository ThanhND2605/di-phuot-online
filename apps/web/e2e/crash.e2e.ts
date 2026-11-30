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
  // Recovery ends on the first frame after 6 s; at ~2 FPS on CI that frame plus polling lands near 9 s.
  await expect(banner).toBeHidden({ timeout: 12_000 });
  expect(Date.now() - started).toBeGreaterThanOrEqual(5000);
  expect(Date.now() - started).toBeLessThan(12_000);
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

test('heavy fall is visible under the readable banner and fades back to normal', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.clock.install({ time: new Date('2030-01-01T00:00:00Z') });
  await start(page, 50);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const world = page.locator('[data-world-ready]');
  await page.clock.runFor(500);
  await expect
    .poll(async () => Number(await world.getAttribute('data-crash-fade')))
    .toBeGreaterThan(0);
  await expect(page.getByTestId('crash-banner')).toBeVisible();
  await page.screenshot({ path: 'screenshots/crash-fall.png' });
  await page.clock.resume();
  await expect(page.getByTestId('crash-banner')).toBeHidden({ timeout: 8500 });
  await expect(world).toHaveAttribute('data-crash-fade', '0');
});

test('light fall stays almost undimmed throughout recovery', async ({ page }) => {
  test.setTimeout(60_000);
  await start(page, 10);
  const world = page.locator('[data-world-ready]');
  for (let sample = 0; sample < 35; sample++) {
    const fade = Number(await world.getAttribute('data-crash-fade'));
    expect(fade).toBeGreaterThanOrEqual(0);
    expect(fade).toBeLessThanOrEqual(0.2);
    await page.waitForTimeout(100);
  }
  await expect(world).toHaveAttribute('data-crash-fade', '0');
});
