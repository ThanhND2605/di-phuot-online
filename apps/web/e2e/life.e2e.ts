import { expect, test, type Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';

const TOWN = '/?skipPrep=1&weather=clear&seed=1&km=143.098';
const SLOW = { timeout: 90_000 };

test.beforeEach(async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
});

const world = (page: Page) => page.locator('[data-world-ready]');
const number = async (page: Page, name: string) =>
  Number(await world(page).getAttribute(`data-life-${name}`));
async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(world(page)).toHaveAttribute('data-world-ready', 'true', SLOW);
}
async function crowd(page: Page) {
  await expect.poll(() => number(page, 'people'), SLOW).toBeGreaterThan(3);
}
/** The runner draws a few frames a second, so signal again until somebody has been seen waving. */
async function waveBack(page: Page, signal: () => Promise<void>) {
  await expect
    .poll(async () => {
      await signal();
      return number(page, 'waving');
    }, SLOW)
    .toBeGreaterThan(0);
}

test('people in town answer the horn, and one of them speaks', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, `${TOWN}&hour=7`);
  await crowd(page);
  expect(await number(page, 'animals')).toBeGreaterThan(0);
  expect(await number(page, 'waving')).toBe(0);
  await page.screenshot({ path: 'screenshots/life-town.png' });
  let greeting = '';
  await waveBack(page, async () => {
    await page.keyboard.press('h');
    greeting ||= (await world(page).getAttribute('data-life-greeting')) ?? '';
  });
  await expect
    .poll(async () => {
      greeting ||= (await world(page).getAttribute('data-life-greeting')) ?? '';
      return greeting;
    }, SLOW)
    .toMatch(/^(adult|child)\.\d+$/);
  expect(Object.keys(vi)).toContain(`life.greeting.${greeting}`);
  await page.screenshot({ path: 'screenshots/life-horn.png' });
});

test('people wave back to the V key and to the button', async ({ page }) => {
  test.setTimeout(300_000);
  await open(page, `${TOWN}&hour=7`);
  await crowd(page);
  await waveBack(page, () => page.keyboard.press('v'));
  await expect.poll(() => number(page, 'waving'), SLOW).toBe(0);
  const button = page.getByRole('button', { name: vi['hud.wave'] });
  await expect(button).toBeEnabled(SLOW);
  await waveBack(page, async () => {
    if (await button.isEnabled()) await button.click();
  });
});

test('the street is emptier at night', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, `${TOWN}&hour=7`);
  await crowd(page);
  const day = await number(page, 'people');
  await open(page, `${TOWN}&hour=23`);
  // The chunks have had as long to load as by day once the scenery around them is complete.
  await expect(world(page)).toHaveAttribute('data-scenery-pending', '0', SLOW);
  await page.waitForTimeout(3000);
  expect(await number(page, 'people')).toBeLessThan(day / 2);
  await page.screenshot({ path: 'screenshots/life-night.png' });
});

test('a herd crosses in front of a waiting rider', async ({ page }) => {
  test.setTimeout(300_000);
  await open(page, '/?skipPrep=1&weather=clear&seed=1&km=4.9&hour=8&herd=1');
  await expect(world(page)).toHaveAttribute('data-herd-phase', /crossing|done/, SLOW);
  await page.screenshot({ path: 'screenshots/life-herd.png' });
  await expect(world(page)).toHaveAttribute('data-herd-phase', 'done', { timeout: 180_000 });
});
