import { expect, test } from '@playwright/test';

for (const location of [
  { km: 154, name: 'ma-pi-leng' },
  { km: 109.5, name: 'tham-ma' },
]) {
  test(`streams the route at ${location.name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      // WebGL warnings from headless Chromium are not application errors.
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    const start = Date.now();
    await page.goto(`/?fly=1&km=${location.km}`);
    await expect(page.locator('[data-world-ready="true"]')).toBeVisible({ timeout: 30_000 });
    console.log(`${location.name} world-ready: ${Date.now() - start} ms`);
    await expect(page.getByTestId('fps')).toHaveText(/^[1-9]\d*$/);
    expect(Number(await page.getByTestId('km').textContent())).toBeCloseTo(location.km, 0);
    await page.keyboard.press('Space');
    await page.screenshot({ path: `screenshots/t04e-${location.name}.png` });
    expect(errors).toEqual([]);
  });
}
