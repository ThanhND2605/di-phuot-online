import { expect, test } from '@playwright/test';

test('procedural character contact sheet', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1240, height: 1100 });
  await page.goto('/?characters=1');
  await expect(page.locator('[data-character][data-ready="true"]')).toHaveCount(19);
  await page
    .getByTestId('character-gallery')
    .screenshot({ path: 'screenshots/character-gallery.png' });
  for (const id of ['female-ponytail-mounted', 'female-twin-buns-standing', 'helmet-half']) {
    await page.getByTestId(id).screenshot({ path: `screenshots/character-${id}.png` });
  }
  expect(errors).toEqual([]);
});
