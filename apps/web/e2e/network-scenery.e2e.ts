import { expect, test } from '@playwright/test';

test('scenery clears the Lung Cu branch road', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/?segment=lung-cu-cot-co&km=8&skipPrep=1&seed=1&weather=clear');
  const world = page.locator('[data-ride-speed]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await page.keyboard.down('ArrowDown');
  try {
    await expect(world).toHaveAttribute('data-scenery-pending', '0', { timeout: 60_000 });
    await expect
      .poll(async () => Number(await world.getAttribute('data-scenery-instances')), {
        timeout: 20_000,
      })
      .toBeGreaterThan(50);
    await page.screenshot({ path: 'screenshots/t22d4a-branch.png' });
  } finally {
    await page.keyboard.up('ArrowDown');
  }
  expect(errors).toEqual([]);
});
