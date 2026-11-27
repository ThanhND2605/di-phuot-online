import { expect, test } from '@playwright/test';
import { vi } from '../src/i18n/vi';

const scenes = [
  { id: 'ngo-nuong', key: 'cornGrill', duration: 6 },
  { id: 'so-cuu', key: 'firstAid', duration: 6 },
  { id: 'keo-xe', key: 'rescue', duration: 5 },
  { id: 'sua-xe', key: 'repair', duration: 6 },
  { id: 'ngu-homestay', key: 'homestay', duration: 7 },
  { id: 'ngu-homestay-cham-soc', key: 'homestayCare', duration: 7 },
] as const;

for (const { id, key, duration } of scenes) {
  test(`${id}: subtitles, staged pictures and automatic completion`, async ({ page }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    await page.goto(`/?cutscene=${id}&skipPrep=1&hour=10&weather=clear`);
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 30_000,
    });
    const overlay = page.getByTestId('cutscene-overlay');
    await expect(overlay).toBeVisible();
    const started = Date.now();
    await expect(overlay.getByText(vi[`cutscene.${key}.line1`], { exact: true })).toBeVisible();
    if (key === 'homestay' || key === 'homestayCare') {
      await page.screenshot({ path: `screenshots/cutscene-${id}.png` });
      await expect(overlay.getByText(vi[`cutscene.${key}.line2`], { exact: true })).toBeVisible();
      await page.waitForTimeout(600);
      await page.screenshot({ path: `screenshots/cutscene-${id}-night.png` });
      await expect(overlay.getByText(vi[`cutscene.${key}.line3`], { exact: true })).toBeVisible();
      await page.screenshot({ path: `screenshots/cutscene-${id}-dawn.png` });
    } else {
      // Capture within the scene, after its opening pose has had time to read.
      await page.waitForTimeout(duration * 300);
      await expect(overlay).toBeVisible();
      await page.screenshot({ path: `screenshots/cutscene-${id}.png` });
    }
    await expect(overlay).toBeHidden({ timeout: duration * 1000 + 2500 });
    expect(Date.now() - started).toBeGreaterThanOrEqual((duration - 1) * 1000);
    expect(Date.now() - started).toBeLessThan(duration * 1000 + 2500);
    expect(errors).toEqual([]);
  });
}
