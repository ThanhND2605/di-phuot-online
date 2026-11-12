import { expect, test } from '@playwright/test';

for (const location of [
  { km: 0, name: 'start' },
  { km: 45, name: 'quanba' },
  { km: 110, name: 'thamma' },
  { km: 45, name: 'quanba-side', fly: true },
]) {
  test(`scenery follows terrain at ${location.name}`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/?km=${location.km}&seed=19${'fly' in location ? '&fly=1&speed=0' : ''}`);
    const world = page.locator('[data-ride-speed]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
    if (!('fly' in location)) await page.keyboard.down('ArrowDown');
    await expect(world).toHaveAttribute('data-scenery-pending', '0', { timeout: 60000 });
    await expect
      .poll(async () => Number(await world.getAttribute('data-scenery-instances')), {
        timeout: 20_000,
      })
      .toBeGreaterThan(50);
    await page.waitForTimeout(1000);
    const counts = await world.evaluate((element) =>
      Object.fromEntries(
        ['karst', 'terrace', 'tree', 'corn', 'house'].map((kind) => [
          kind,
          Number(element.getAttribute(`data-scenery-${kind}`)),
        ]),
      ),
    );
    console.log(JSON.stringify({ location: location.name, instances: counts }));
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBeGreaterThan(50);
    await page.screenshot({ path: `screenshots/t11-scenery-${location.name}.png` });
    expect(errors).toEqual([]);
  });
}
