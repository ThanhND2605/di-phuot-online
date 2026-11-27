import { expect, test } from '@playwright/test';

for (const scenario of [
  { name: 'branch', query: 'segment=lung-cu-cot-co&km=8', dir: 1 },
  { name: 'reverse', query: 'km=20&dir=-1', dir: -1 },
]) {
  test(`network ride ${scenario.name} loads and moves`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(`/?${scenario.query}&skipPrep=1&seed=1&weather=clear`);
    const world = page.locator('[data-ride-speed]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
    const start = Number(await page.getByTestId('km').textContent());
    await page.keyboard.down('ArrowUp');
    try {
      await expect
        .poll(
          async () => (Number(await page.getByTestId('km').textContent()) - start) * scenario.dir,
          { timeout: 40_000 },
        )
        .toBeGreaterThan(0.1);
      await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
      await page.screenshot({ path: `screenshots/t22d3-${scenario.name}.png` });
    } finally {
      await page.keyboard.up('ArrowUp');
    }
    expect(errors).toEqual([]);
  });
}
