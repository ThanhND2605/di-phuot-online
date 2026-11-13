import { expect, test } from '@playwright/test';
import { vi } from '../src/i18n/vi';

for (const sample of [
  { name: 'sky-noon', query: 'km=45&hour=12', day: 1, rain: 0, far: 1500 },
  { name: 'sky-sunset', query: 'km=45&hour=18&weather=clear', day: 0.65, rain: 0, far: 1500 },
  { name: 'sky-night', query: 'km=45&hour=22', day: 0, rain: 0, far: 1500 },
  { name: 'rain', query: 'km=45&weather=rain', rain: 2500, far: 900 },
  { name: 'fog-mapileng', query: 'km=150&weather=fog&hour=7', day: 1, rain: 0, far: 260 },
]) {
  test(`sky and weather: ${sample.name}`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(`/?${sample.query}`);
    const world = page.locator('[data-ride-speed]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
    await page.keyboard.down('ArrowDown');
    await expect(world).toHaveAttribute('data-rain-drops', String(sample.rain));
    await expect(world).toHaveAttribute('data-fog-far', String(sample.far));
    if (sample.day !== undefined)
      await expect
        .poll(async () => Number(await world.getAttribute('data-sky-day')))
        .toBeCloseTo(sample.day, 1);
    await expect(world).toHaveAttribute('data-scenery-pending', '0', { timeout: 60000 });
    if (sample.name === 'fog-mapileng') {
      await expect(page.getByText(vi['event.fog-ma-pi-leng.title'], { exact: true })).toBeVisible();
      await page
        .getByRole('button', { name: vi['event.fog-ma-pi-leng.continue'], exact: true })
        .click();
      await expect(world).toHaveAttribute('data-fog-far', '260');
    }
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `screenshots/t11-${sample.name}.png` });
    console.log(
      `${sample.name} FPS: ${await page.getByTestId('fps').textContent()}, draws: ${await world.getAttribute('data-draw-calls')}`,
    );
    expect(errors).toEqual([]);
  });
}
