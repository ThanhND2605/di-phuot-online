import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

test.afterEach(async ({ page }, info) => {
  if (info.status === info.expectedStatus) return;
  const telemetry = await page
    .locator('[data-world-ready]')
    .evaluate((element) => JSON.stringify((element as HTMLElement).dataset));
  await info.attach('world-telemetry', { body: telemetry, contentType: 'application/json' });
});

async function depart(page: Page, query: string) {
  // Preparation otherwise randomizes scenery, making the debug target depend on the run.
  await page.goto(`/?${query}skipPrep=0&hour=10&weather=clear&seed=1`);
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: new RegExp(vi['prep.phuot']) }).click();
  for (let step = 0; step < 3; step++)
    await page.getByRole('button', { name: vi['prep.next'] }).click();
  // World readiness covers terrain; wait for scenery placement while still preparing.
  await expect(world).toHaveAttribute('data-scenery-pending', '0', { timeout: 60_000 });
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  return world;
}

test('tree approach crashes into a visible tree after departure', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const world = await depart(page, 'tree=1&');
  const banner = page.getByTestId('crash-banner');
  await expect(banner).toBeVisible({ timeout: 8000 });
  await expect(banner).toHaveAttribute('data-hit', 'tree');
  await expect(banner).toContainText(vi['hud.crash.hit.tree']);
  await expect(page.getByTestId('rescue-overlay')).toBeHidden();
  await test.info().attach('data-obstacles', {
    body: (await world.getAttribute('data-obstacles')) ?? '',
    contentType: 'text/plain',
  });
  await page.screenshot({ path: 'screenshots/tree-crash.png' });
  expect(errors).toEqual([]);
});

test('trees leave the road clear during five seconds of acceleration', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = collectErrors(page);
  const world = await depart(page, '');
  await expect
    .poll(async () => Number(await world.getAttribute('data-obstacles')))
    .toBeGreaterThan(0);
  await page.keyboard.down('ArrowUp');
  // Observe the entire drive so a brief collision banner cannot pass unnoticed.
  const until = Date.now() + 5000;
  while (Date.now() < until) {
    await expect(page.getByTestId('crash-banner')).toBeHidden();
    await page.waitForTimeout(100);
  }
  await page.keyboard.up('ArrowUp');
  await expect
    .poll(async () => Number(await world.getAttribute('data-ride-speed')))
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
