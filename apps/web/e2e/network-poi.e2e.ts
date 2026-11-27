import { expect, test } from '@playwright/test';

test('flagpole stop sign loads on the Lung Cu branch', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?segment=lung-cu-cot-co&km=16&skipPrep=1&seed=1&weather=clear');
  const world = page.locator('[data-poi-markers]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await expect
    .poll(async () => Number(await world.getAttribute('data-poi-markers')))
    .toBeGreaterThan(0);
  await page.screenshot({ path: 'screenshots/t22d4b-branch.png' });
  expect(errors).toEqual([]);
});
