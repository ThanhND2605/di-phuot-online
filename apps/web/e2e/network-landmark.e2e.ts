import { expect, test } from '@playwright/test';

test('shows the Lung Cu summit flag beside the branch terminus', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/?segment=lung-cu-cot-co&km=15.6&skipPrep=1&seed=1&hour=10&weather=clear');
  const world = page.locator('[data-ride-speed]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await page.keyboard.down('ArrowDown');
  try {
    await expect
      .poll(async () => (await world.getAttribute('data-landmarks-visible'))?.split(',') ?? [], {
        timeout: 30_000,
      })
      .toContain('cot-co-lung-cu');
    await expect(world).toHaveAttribute('data-scenery-pending', '0', { timeout: 60_000 });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: 'screenshots/t22d4c-cot-co.png' });
  } finally {
    await page.keyboard.up('ArrowDown');
  }
  await page.goto('/?segment=lung-cu-cot-co&km=16.21&skipPrep=1&seed=1&hour=10&weather=clear');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await page.keyboard.down('ArrowDown');
  try {
    await expect
      .poll(async () => (await world.getAttribute('data-landmarks-visible')) ?? '', {
        timeout: 30_000,
      })
      .toContain('cot-co-lung-cu');
    await expect(world).toHaveAttribute('data-scenery-pending', '0', { timeout: 60_000 });
    await page.waitForTimeout(3000);
    const canvas = page.getByTestId('game-canvas');
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error('Missing world canvas');
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height * 0.65);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width / 2 - 60, bounds.y + bounds.height * 0.65 - 60, {
      steps: 10,
    });
    await page.mouse.up();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'screenshots/t22d4c-cot-co-near.png' });
  } finally {
    await page.keyboard.up('ArrowDown');
  }
  expect(errors).toEqual([]);
});
