import { expect, test, type Page } from '@playwright/test';

const ROAD = '/?skipPrep=1&weather=clear&seed=1&km=5.03&hour=8';
// Software rendering draws a few frames a second, so nothing here waits for a short moment.
const SLOW = { timeout: 120_000 };

test.beforeEach(async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
});

const world = (page: Page) => page.locator('[data-world-ready]');
const nearest = (page: Page) => world(page).getAttribute('data-traffic-nearest-m');
async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(world(page)).toHaveAttribute('data-world-ready', 'true', SLOW);
}

test('a lorry comes towards the rider and passes', async ({ page }) => {
  test.setTimeout(420_000);
  await open(page, `${ROAD}&traffic=truck`);
  await expect(world(page)).toHaveAttribute('data-traffic-kinds', /truck/, SLOW);
  await expect.poll(async () => Number(await nearest(page)), SLOW).toBeGreaterThan(0);
  await page.screenshot({ path: 'screenshots/traffic-ahead.png' });
  // The distance turns negative once the nearest vehicle is behind the rider.
  await expect.poll(async () => Number(await nearest(page)), SLOW).toBeLessThan(0);
  await page.screenshot({ path: 'screenshots/traffic-passed.png' });
});

test('vehicles turn up by themselves during a ride', async ({ page }) => {
  test.setTimeout(420_000);
  await open(page, ROAD);
  await page.keyboard.press('l');
  await expect
    .poll(async () => Number(await world(page).getAttribute('data-ride-speed')), SLOW)
    .toBeGreaterThan(0);
  await expect
    .poll(async () => Number(await world(page).getAttribute('data-traffic')), {
      timeout: 240_000,
    })
    .toBeGreaterThan(0);
  await expect(world(page)).toHaveAttribute('data-traffic-kinds', /motorbike|truck|coach/);
  await page.screenshot({ path: 'screenshots/traffic-ride.png' });
});

test('traffic stands still while the ride is paused for a photo', async ({ page }) => {
  test.setTimeout(420_000);
  await open(page, `${ROAD}&traffic=coach`);
  await expect(world(page)).toHaveAttribute('data-traffic-kinds', /coach/, SLOW);
  await page.keyboard.press('p');
  await expect(world(page)).toHaveAttribute('data-photo-mode', '1', SLOW);
  // The last report before the pause may still be on its way.
  await page.waitForTimeout(5000);
  const frozen = await nearest(page);
  expect(Number(frozen)).not.toBe(0);
  await page.waitForTimeout(6000);
  expect(await nearest(page)).toBe(frozen);
  await page.screenshot({ path: 'screenshots/traffic-paused.png' });
  await page.keyboard.press('p');
  await expect(world(page)).toHaveAttribute('data-photo-mode', '0', SLOW);
  await expect.poll(() => nearest(page), SLOW).not.toBe(frozen);
});
