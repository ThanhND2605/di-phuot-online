import { expect, test } from '@playwright/test';
import { vi } from '../src/i18n/vi';
import { openPrep } from './open-prep';

for (const viewport of [
  { width: 844, height: 390 },
  { width: 667, height: 375 },
]) {
  test.describe(`phone on its side ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test('every preparation step can be tapped through to departure', async ({ page }) => {
      test.setTimeout(120_000);
      await page.route('https://tiles.openfreemap.org/**', (route) =>
        route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
      );
      await openPrep(page);
      await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
        timeout: 60_000,
      });
      const prep = page.locator('.prep-screen');
      const next = page.getByRole('button', { name: `${vi['prep.next']} →`, exact: true });
      const start = page.getByRole('button', { name: `${vi['prep.start']} →`, exact: true });
      await expect(next).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: `screenshots/prep-landscape-${viewport.width}.png` });
      // Hàng nút ghim ở đáy không được che mất lựa chọn cuối cùng của bước.
      await page.getByRole('radio').last().tap({ timeout: 10_000 });
      for (let step = 0; step < 3; step++) await next.tap({ timeout: 10_000 });
      await expect(start).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: `screenshots/prep-landscape-${viewport.width}-last.png` });
      // Các nút phụ nằm dưới cùng vẫn cuộn tới và bấm được.
      await page.getByRole('button', { name: vi['cabinet.title'] }).tap({ timeout: 10_000 });
      await page.keyboard.press('Escape');
      await start.tap({ timeout: 10_000 });
      await expect(prep).toBeHidden();
    });
  });
}
