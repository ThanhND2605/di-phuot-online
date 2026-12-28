import { expect, test, type Page } from '@playwright/test';
import { SHUTTLECOCK_PLACE_IDS } from '@phuot/content';
import { vi } from '../src/i18n/vi';
import { freezeClock } from './freeze-clock';
import {
  beginSolo,
  expectFitsPhone,
  expectNoErrors,
  openPlace,
  playRound,
  slowCase,
  verdicts,
  watchErrors,
  worldReady,
} from './rhythm-helpers';
import { enterPrep } from './open-prep';

const placeId = SHUTTLECOCK_PLACE_IDS[0]!;
const playName = new RegExp(vi['minigame.shuttlecock.play']);
const storePath = '/src/state/game-store.ts';

test.beforeEach(async ({ page }) => {
  slowCase();
  watchErrors(page);
});
test.afterEach(({ page }) => expectNoErrors(page));

const tripTitles = (page: Page) =>
  page.evaluate(async (path) => {
    const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
    return [...useGameStore.getState()!.session.tripTitles];
  }, storePath);

test('peach-blossom season: a won round earns the title, kept after reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await beginSolo(page, 'hoa-dao');
  await freezeClock(page);
  await openPlace(page, placeId);
  expect(await tripTitles(page)).toEqual([]);
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: playName }).click();
  await expect(dialog).toHaveAccessibleName(vi['minigame.shuttlecock.title']);
  await dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) }).check();
  await dialog.getByRole('button', { name: vi['minigame.start'] }).click();

  expect(await playRound(page, { game: 'shuttlecock' })).toBe(20);
  const done = dialog.getByRole('button', { name: vi['minigame.continue'] });
  await expect(done).toBeFocused();
  await expect(dialog).toContainText(vi['minigame.grade.good']);
  await expect(dialog).toContainText(
    vi['minigame.shuttlecock.reward'].replace('{title}', vi['minigame.shuttlecock.ace']),
  );
  expect(await tripTitles(page)).toEqual(['shuttlecock-ace']);
  await done.click();

  await page.clock.resume();
  await page.reload();
  await enterPrep(page);
  await page.getByRole('button', { name: vi['prep.resume'], exact: true }).click();
  await expect(page.locator('.prep-screen')).toBeHidden();
  await worldReady(page);
  expect(await tripTitles(page)).toEqual(['shuttlecock-ace']);
});

test('another season: the stop offers no shuttlecock round', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await beginSolo(page, 'hoa-cai');
  await openPlace(page, placeId);
  // Đợi menu có nút khác trước, để "không có nút" không đúng chỉ vì menu chưa vẽ xong.
  await expect(page.getByRole('button', { name: vi['poi.close'] })).toBeVisible();
  await expect(page.getByRole('button', { name: playName })).toHaveCount(0);
});

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('390 px: the three lane buttons fit, are easy to tap and can be skipped', async ({
    page,
  }) => {
    await beginSolo(page, 'hoa-dao');
    await freezeClock(page);
    await openPlace(page, placeId);
    const dialog = page.getByRole('dialog');
    await page.getByRole('button', { name: playName }).tap();
    const easy = dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) });
    await easy.tap();
    await dialog.getByRole('button', { name: vi['minigame.start'] }).tap();
    await expect(page.locator('.rhythm-button')).toHaveCount(3);
    const hitsBefore = (await verdicts(page)).hit;
    expect(await playRound(page, { game: 'shuttlecock', touch: true, presses: 3 })).toBe(3);
    await expect.poll(async () => (await verdicts(page)).hit).toBeGreaterThan(hitsBefore);
    await expectFitsPhone(page);
    await dialog.getByRole('button', { name: vi['minigame.skip'] }).tap();
    await expect(dialog).not.toHaveAccessibleName(vi['minigame.shuttlecock.title']);
    expect(await tripTitles(page)).toEqual([]);
  });
});
