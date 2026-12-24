import { expect, test, type Page } from '@playwright/test';
import { POUND_CAKE_PLACE_IDS } from '@phuot/content';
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
} from './rhythm-helpers';

const placeId = POUND_CAKE_PLACE_IDS[0]!;
const playName = new RegExp(vi['minigame.poundCake.play']);
const storePath = '/src/state/game-store.ts';

test.beforeEach(async ({ page }) => {
  slowCase();
  watchErrors(page);
});
test.afterEach(({ page }) => expectNoErrors(page));

const dryFood = (page: Page) =>
  page.evaluate(async (path) => {
    const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
    return useGameStore.getState()!.session.inventory['dry-food'] ?? 0;
  }, storePath);

test('desktop: a won round packs one dry food, shown in the backpack', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await beginSolo(page, 'hoa-dao');
  await freezeClock(page);
  await openPlace(page, placeId);
  const before = await dryFood(page);
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: playName }).click();
  await expect(dialog).toHaveAccessibleName(vi['minigame.poundCake.title']);
  await dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) }).check();
  await dialog.getByRole('button', { name: vi['minigame.start'] }).click();

  expect(await playRound(page, { game: 'poundCake' })).toBe(20);
  const done = dialog.getByRole('button', { name: vi['minigame.continue'] });
  await expect(done).toBeFocused();
  await expect(dialog).toContainText(vi['minigame.grade.good']);
  // Nếu balo mặc định đã đầy thì kết quả là "ăn luôn": đó là điều cần báo chứ không được lách.
  await expect(dialog).toContainText(vi['minigame.poundCake.packed']);
  expect(await dryFood(page)).toBe(before + 1);
  await done.click();

  await page.clock.resume();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press('KeyB');
  await expect(page.getByTestId('bag-dry-food').locator('output')).toHaveText(String(before + 1));
});

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('390 px: the single pound button fits, is easy to tap and can be skipped', async ({
    page,
  }) => {
    await beginSolo(page, 'hoa-dao');
    await freezeClock(page);
    await openPlace(page, placeId);
    const before = await dryFood(page);
    const dialog = page.getByRole('dialog');
    await page.getByRole('button', { name: playName }).tap();
    const easy = dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) });
    await easy.tap();
    await dialog.getByRole('button', { name: vi['minigame.start'] }).tap();
    await expect(page.locator('.rhythm-button')).toHaveCount(1);
    const hitsBefore = (await verdicts(page)).hit;
    expect(await playRound(page, { game: 'poundCake', touch: true, presses: 3 })).toBe(3);
    await expect.poll(async () => (await verdicts(page)).hit).toBeGreaterThan(hitsBefore);
    await expectFitsPhone(page);
    await dialog.getByRole('button', { name: vi['minigame.skip'] }).tap();
    await expect(dialog).not.toHaveAccessibleName(vi['minigame.poundCake.title']);
    expect(await dryFood(page)).toBe(before);
  });
});
