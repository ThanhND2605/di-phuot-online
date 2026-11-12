import { expect, test } from '@playwright/test';

for (const location of [
  { km: 0, name: 'start' },
  { km: 45, name: 'quanba' },
  { km: 110, name: 'thamma' },
]) {
  test(`scenery follows terrain at ${location.name}`, async ({ page }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/?km=${location.km}&seed=19`);
    const world = page.locator('[data-ride-speed]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
    await expect
      .poll(async () => Number(await world.getAttribute('data-scenery-instances')), {
        timeout: 20_000,
      })
      .toBeGreaterThan(50);
    await page.waitForTimeout(5000);
    await page.screenshot({ path: `screenshots/t11-scenery-${location.name}.png` });
    expect(errors).toEqual([]);
  });
}
