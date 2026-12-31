import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { tripSummary } from '@phuot/shared';
import { money } from '../src/hud/StopMenu';
import { enterPrep } from './open-prep';

async function arrive(page: Page, photo: boolean) {
  await page.goto('/?km=165.5&hour=10&weather=clear');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 30_000,
  });
  if (photo) {
    await page.getByRole('button', { name: '📸 Chụp ảnh (P)', exact: true }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Chụp ảnh', exact: true }).click();
    await download;
    await expect(page.getByTestId('photo-count')).toHaveText('1');
    await page.getByRole('button', { name: 'Thoát', exact: true }).click();
  }
  await page.keyboard.down('ArrowUp');
  // Meo Vac first asks bus or Du Gia loop (T22F); the bus keeps the original arrival.
  await expect(page.getByTestId('bus-choice')).toBeVisible({ timeout: 60_000 });
  await page.keyboard.up('ArrowUp');
  await page.keyboard.press('Digit1');
  await expect(page.getByRole('dialog', { name: 'Về tới Mèo Vạc rồi!' })).toBeVisible();
}

test('arrival journal shows shared statistics, trip photos, focus and a fresh departure', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await arrive(page, true);
  const dialog = page.getByRole('dialog');
  const restart = dialog.getByRole('button', { name: 'Đi chuyến mới' });
  await expect(restart).toBeFocused();
  const state = await page.evaluate(async (path) => {
    const store: typeof import('../src/state/game-store') = await import(path);
    const session = store.useGameStore.getState()!.session;
    return { stats: session.stats, sim: session.state };
  }, '/src/state/game-store.ts');
  const expected = tripSummary(state.stats, state.sim);
  await expect(page.getByTestId('summary-distance')).toHaveText(
    `${expected.distanceKm.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`,
  );
  await expect(page.getByTestId('summary-game')).toHaveText(
    `${expected.days ? `${expected.days} ngày ` : ''}${expected.hours} giờ ${expected.minutes} phút`,
  );
  await expect(page.getByTestId('summary-play')).toHaveText(
    expected.playMinutes >= 60
      ? `${Math.floor(expected.playMinutes / 60)} giờ ${expected.playMinutes % 60} phút`
      : `${expected.playMinutes} phút`,
  );
  await expect(page.getByTestId('summary-breakdowns')).toHaveText(String(expected.breakdowns));
  await expect(page.getByTestId('summary-money')).toHaveText(money(expected.moneyVnd));
  for (const id of ['hud-speed', 'hud-clock', 'hud-fuelL'])
    await expect(page.getByTestId(id)).toBeHidden();
  await expect(dialog.getByRole('img')).toHaveCount(1);
  await expect
    .poll(() => dialog.getByRole('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  // The way back round goes through the whole book: the replay button first, the photo after it.
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Xem lại đường đi' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: /Kỷ niệm/ })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(restart).toBeFocused();
  expect(await dialog.evaluate((element) => element.scrollTop)).toBe(0);
  await page.screenshot({ path: 'screenshots/summary-desktop.png' });
  await dialog.getByRole('img').click();
  await expect(dialog.locator('[aria-expanded="true"]')).toHaveCount(1);
  await dialog.getByRole('img').click();
  await page.setViewportSize({ width: 375, height: 812 });
  await restart.focus();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.screenshot({ path: 'screenshots/summary-mobile.png' });
  await restart.click();
  await expect(page).toHaveURL(/\/$/);
  await enterPrep(page);
  await expect(page.locator('.prep-screen')).toBeVisible();
});

test('arrival without photos is a gentle empty journal', async ({ page }) => {
  test.setTimeout(90_000);
  await arrive(page, false);
  await expect(page.locator('.summary-empty')).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('img')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Xem lại đường đi' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Lưu thành ảnh dọc' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Đi chuyến mới' })).toBeFocused();
  await page.screenshot({ path: 'screenshots/summary-empty.png' });
});

test('starting over after a dev arrival preserves the real trip save', async ({ page }) => {
  test.setTimeout(90_000);
  // Seed storage once before navigation; do not reinsert it when restart reloads.
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('phuot-chibi:save:v1', 'keep-me'));
  await arrive(page, false);
  await page.getByRole('button', { name: 'Đi chuyến mới', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await enterPrep(page);
  await expect(page.locator('.prep-screen')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('phuot-chibi:save:v1'))).toBe('keep-me');
});
