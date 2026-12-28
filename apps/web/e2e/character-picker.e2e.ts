import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';
import { en } from '../src/i18n/en';
import { enterPrep, openPrep } from './open-prep';

test('character choices persist, translate, and fit desktop and mobile', async ({ page }) => {
  test.setTimeout(180000);
  await mkdir('screenshots', { recursive: true });
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openPrep(page);
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60000,
  });
  await expect(page.locator('#character-picker canvas')).toHaveCount(0);
  const open = page.getByRole('button', { name: vi['character.title'], exact: true });
  await open.focus();
  await page.keyboard.press('Enter');
  const picker = page.locator('#character-picker');
  await expect(picker).toBeVisible({ timeout: 30000 });
  const female = picker.getByRole('button', { name: vi['character.female'], exact: true });
  await female.focus();
  await page.keyboard.press('Space');
  const hair = picker.getByRole('group', { name: vi['character.hair'], exact: true });
  await expect(hair.getByRole('button')).toHaveCount(4);
  await expect(hair.getByRole('button', { name: vi['character.hair.crew'] })).toHaveCount(0);
  await hair.getByRole('button', { name: vi['character.hair.twin-buns'] }).click();
  await picker.getByRole('button', { name: vi['character.helmet.adventure'] }).click();
  for (const [field, color] of [
    ['shirtColor', 'lavender'],
    ['pantsColor', 'mint'],
    ['helmetColor', 'lemon'],
  ] as const) {
    const group = picker.getByRole('group', { name: vi[`character.${field}`], exact: true });
    await expect(group.getByRole('button')).toHaveCount(8);
    await group.getByRole('button', { name: vi[`character.color.${color}`], exact: true }).click();
  }
  await page.reload();
  await enterPrep(page);
  await page.getByRole('button', { name: vi['character.title'], exact: true }).click();
  for (const key of ['female', 'hair.twin-buns', 'helmet.adventure'] as const) {
    await expect(
      picker.getByRole('button', { name: vi[`character.${key}`], exact: true }),
    ).toHaveAttribute('aria-pressed', 'true', { timeout: 30000 });
  }
  for (const [field, color] of [
    ['shirtColor', 'lavender'],
    ['pantsColor', 'mint'],
    ['helmetColor', 'lemon'],
  ] as const) {
    await expect(
      picker
        .getByRole('group', { name: vi[`character.${field}`], exact: true })
        .getByRole('button', { name: vi[`character.color.${color}`], exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
  }
  await page.getByRole('button', { name: vi['locale.enLabel'] }).click();
  await expect(picker.getByRole('heading', { name: en['character.title'] })).toBeVisible();
  await expect(
    picker.getByRole('button', { name: en['character.hair.twin-buns'] }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(picker.locator('canvas')).toBeVisible({ timeout: 30000 });
  await picker.evaluate((element) => {
    element.scrollTop = 0;
  });
  await page.screenshot({ path: 'screenshots/character-picker-desktop.png' });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.screenshot({ path: 'screenshots/character-picker-mobile.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const coral = picker
    .getByRole('group', { name: en['character.helmetColor'], exact: true })
    .getByRole('button', { name: en['character.color.coral'], exact: true });
  await coral.focus();
  await page.keyboard.press('Enter');
  await expect(coral).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: en['character.close'] }).click();
  await expect(picker).toHaveCount(0);
  await expect(page.locator('.prep-screen canvas')).toHaveCount(0);
});

test('character editing is available in a group lobby before departure', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/?net=local');
  await page.getByRole('button', { name: vi['group.entry'] }).click();
  await page.getByLabel(vi['group.nickname']).fill('Lan');
  await page.getByRole('button', { name: vi['group.create'], exact: true }).click();
  await expect(page.getByTestId('room-code')).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: vi['character.title'], exact: true }).click();
  await page.getByRole('button', { name: vi['character.female'], exact: true }).click();
  await page.getByRole('button', { name: vi['character.close'] }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await page.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (let step = 0; step < 3; step++) {
    await page.getByRole('button', { name: vi['prep.next'] }).click();
  }
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  await expect(page.getByRole('button', { name: vi['character.title'], exact: true })).toHaveCount(
    0,
  );
});
