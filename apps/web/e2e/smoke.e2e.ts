import { expect, test } from '@playwright/test';
import { vi } from '../src/i18n/vi';

const title = vi['app.title'];

test('shows the title and a sized 3D canvas', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle(title);
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();

  const canvas = page.getByTestId('game-canvas').locator('canvas');
  await expect(canvas).toBeVisible();
  const bounds = await canvas.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds?.width).toBeGreaterThan(0);
  expect(bounds?.height).toBeGreaterThan(0);
});

test('does not log browser errors after the canvas appears', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    // Headless Chromium can warn about WebGL; warnings are not application errors.
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.getByTestId('game-canvas').locator('canvas')).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );

  expect(errors).toEqual([]);
});
