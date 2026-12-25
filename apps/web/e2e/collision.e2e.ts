import { expect, test, type Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';

const ROAD = '/?skipPrep=1&weather=clear&seed=1&km=5.03&hour=8&difficulty=relaxed';
// Software rendering draws a few frames a second, so nothing here waits for a short moment.
const SLOW = { timeout: 120_000 };

test.beforeEach(async ({ page }) => {
  test.setTimeout(420_000);
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
});

const world = (page: Page) => page.locator('[data-world-ready]');
const number = async (page: Page, name: string) =>
  Number(await world(page).getAttribute(`data-${name}`));
async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(world(page)).toHaveAttribute('data-world-ready', 'true', SLOW);
}

test('running into a lorry is a fall, then both go on', async ({ page }) => {
  await open(page, `${ROAD}&ram=truck`);
  const banner = page.getByTestId('crash-banner');
  await expect(banner).toBeVisible(SLOW);
  await expect(banner).toHaveAttribute('data-hit', 'vehicle');
  await expect(banner).toContainText(vi['hud.crash.hit.vehicle']);
  await page.screenshot({ path: 'screenshots/t36-l4-e2e-fall.png' });
  await expect(banner).toBeHidden(SLOW);
  // Back on the own side of the road, at rest.
  await expect.poll(() => number(page, 'ride-lateral'), SLOW).toBeCloseTo(1.6, 1);
  await page.screenshot({ path: 'screenshots/t36-l4-e2e-up.png' });
  // The lorry leaves: it ends up behind the rider and far away.
  await expect.poll(() => number(page, 'traffic-nearest-m'), SLOW).toBeLessThan(-20);
  const km = await number(page, 'ride-km');
  await page.keyboard.down('KeyW');
  await expect.poll(() => number(page, 'ride-km'), SLOW).toBeGreaterThan(km + 0.02);
  await page.keyboard.up('KeyW');
  await expect(banner).toBeHidden();
});

test('autopilot waits for a herd with a notice and rides on', async ({ page }) => {
  await open(page, `${ROAD}&herd=1`);
  await expect(world(page)).toHaveAttribute('data-herd-phase', /waiting|crossing/, SLOW);
  await page.keyboard.press('KeyL');
  await expect(world(page)).toHaveAttribute('data-autopilot', '1', SLOW);
  await expect(world(page)).toHaveAttribute('data-autopilot-waiting', 'herd', SLOW);
  await expect(page.getByTestId('autopilot-waiting')).toHaveText(vi['hud.autopilot.waiting.herd']);
  await page.screenshot({ path: 'screenshots/t36-l4-e2e-waiting.png' });
  const km = await number(page, 'ride-km');
  await expect(world(page)).toHaveAttribute('data-herd-phase', 'done', SLOW);
  await expect.poll(() => number(page, 'ride-km'), SLOW).toBeGreaterThan(km + 0.05);
  await expect(world(page)).toHaveAttribute('data-autopilot', '1');
  await expect(page.getByTestId('crash-banner')).toBeHidden();
});

test('riding straight into a herd hurts nobody', async ({ page }) => {
  await open(page, `${ROAD}&herd=1`);
  await expect(world(page)).toHaveAttribute('data-herd-phase', 'crossing', SLOW);
  const km = await number(page, 'ride-km');
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => {
      expect(await page.getByTestId('crash-banner').count()).toBe(0);
      return number(page, 'ride-km');
    }, SLOW)
    .toBeGreaterThan(km + 0.09);
  await page.keyboard.up('KeyW');
  await page.screenshot({ path: 'screenshots/t36-l4-e2e-through.png' });
  await expect(world(page)).toHaveAttribute('data-herd-phase', /done|none/, SLOW);
});
