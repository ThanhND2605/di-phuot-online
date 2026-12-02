import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';

async function start(page: Page) {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.goto('/?cutscene=nghi-chan');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 30_000,
  });
  const world = page.locator('[data-sim-clock]');
  const clock = await world.getAttribute('data-sim-clock');
  const km = await page.getByTestId('km').textContent();
  for (let step = 0; step < 3; step++)
    await page.getByRole('button', { name: vi['prep.next'] }).click();
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  await expect(page.getByTestId('cutscene-overlay')).toBeVisible();
  return { world, clock, km };
}

test('letterbox, Vietnamese subtitles, skip button and frozen ride', async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.install();
  const { world, clock, km } = await start(page);
  await page.keyboard.down('KeyW');
  await expect(page.getByTestId('hud-speed')).toBeHidden();
  await expect(page.getByText(vi['cutscene.restStop.line1'], { exact: true })).toBeVisible();
  // The six second timeline runs on wall time and ~3 FPS CI outlasts the steps below; freeze it.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await expect(world).toHaveAttribute('data-sim-clock', clock!);
  await expect(page.getByTestId('km')).toHaveText(km!);
  await expect(world).toHaveAttribute('data-ride-speed', '0');
  await page.screenshot({ path: 'screenshots/cutscene-rest.png' });
  const skip = page.getByRole('button', { name: vi['cutscene.skip'], exact: true });
  await page.mouse.click(20, 20);
  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  await skip.click();
  await page.keyboard.up('KeyW');
  await page.clock.resume();
  await expect(page.getByTestId('cutscene-overlay')).toBeHidden();
  await expect(page.getByTestId('hud-speed')).toBeVisible();
  await expect(page.getByTestId('km')).toHaveText(km!);
  await expect(world).toHaveAttribute('data-sim-clock', clock!);
  expect(errors).toEqual([]);
});

test('automatically finishes after the six second timeline', async ({ page }) => {
  test.setTimeout(60_000);
  await start(page);
  const started = Date.now();
  await expect(page.getByTestId('cutscene-overlay')).toBeHidden({ timeout: 10_000 });
  expect(Date.now() - started).toBeGreaterThanOrEqual(5000);
  await expect(page.getByTestId('hud-speed')).toBeVisible();
});

for (const key of ['Escape', 'Space']) {
  test(`${key} skips, while focused text input keeps its keys`, async ({ page }) => {
    test.setTimeout(60_000);
    await start(page);
    // Chat inputs use standard input focus; exercise the same focus guard without a room.
    await page.evaluate(() => {
      const input = document.createElement('input');
      input.id = 'cutscene-focus-check';
      document.body.append(input);
      input.focus();
    });
    await page.keyboard.press(key);
    await expect(page.getByTestId('cutscene-overlay')).toBeVisible();
    await page.locator('#cutscene-focus-check').evaluate((input) => input.remove());
    await page.keyboard.press(key);
    await expect(page.getByTestId('cutscene-overlay')).toBeHidden();
    await expect(page.getByTestId('hud-speed')).toBeVisible();
  });
}
