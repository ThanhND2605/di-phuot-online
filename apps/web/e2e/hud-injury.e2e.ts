import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';

async function start(page: Page) {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.goto('/?crash=50');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 30_000,
  });
  await page.getByRole('button', { name: new RegExp(vi['prep.relaxed']) }).click();
  const next = () => page.getByRole('button', { name: vi['prep.next'] }).click();
  await next();
  await next();
  await page.getByTestId('item-first-aid').getByRole('button', { name: /^Thêm/ }).click();
  await next();
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  await expect(page.getByTestId('crash-banner')).toBeVisible();
}

test('injured stamina uses a scale of 100 and first aid removes its cap marker', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await start(page);
  await expect(page.getByTestId('crash-banner')).toHaveText(vi['hud.crash.heavy']);
  await expect(page.getByTestId('crash-banner')).toBeHidden({ timeout: 15_000 });
  const stamina = page.getByRole('progressbar', { name: vi['hud.stamina'], exact: true });
  await expect(stamina).toHaveAttribute('aria-valuemax', '100');
  await expect(stamina.getByTestId('hud-stamina-cap')).toBeVisible();
  // One browser task avoids comparing measurements and readouts from different HUD publications.
  await expect
    .poll(
      () =>
        page.evaluate((label) => {
          const track = Array.from(
            document.querySelectorAll<HTMLElement>('[role="progressbar"]'),
          ).find((element) => element.getAttribute('aria-label') === label);
          const value = Number(document.querySelector('[data-testid="hud-stamina"]')?.textContent);
          if (!track || !Number.isFinite(value)) return false;
          return (
            value > 0 &&
            value <= 70 &&
            Math.abs(Number(track.getAttribute('aria-valuenow')) - value) <= 0.05 &&
            Math.abs(Number(track.dataset.fillPercent) - value) <= 0.5 &&
            Math.abs(Number(track.dataset.capPercent) - 70) <= 0.5
          );
        }, vi['hud.stamina']),
      { timeout: 15_000 },
    )
    .toBe(true);
  await page.screenshot({ path: 'screenshots/hud-injury.png' });
  await page.getByRole('button', { name: vi['prep.bag'], exact: false }).click();
  await page.getByTestId('bag-first-aid').getByRole('button', { name: vi['prep.use'] }).click();
  await expect(page.getByTestId('hud-injury')).toBeHidden();
  await expect(stamina.getByTestId('hud-stamina-cap')).toHaveCount(0);
  expect(errors).toEqual([]);
});
