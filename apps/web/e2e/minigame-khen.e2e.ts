import { expect, test, type Page } from '@playwright/test';
import { KHEN_HOMESTAY_IDS, KHEN_KEEPSAKE_ID, KHEN_STOP_ID } from '@phuot/content';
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

const playName = new RegExp(vi['minigame.khen.play']);
const storePath = '/src/state/game-store.ts';

test.beforeEach(async ({ page }) => {
  slowCase();
  watchErrors(page);
});
test.afterEach(({ page }) => expectNoErrors(page));

const stamina = async (page: Page) =>
  Number(await page.locator('[data-world-ready]').getAttribute('data-sim-stamina'));

/** Hạ thể lực xuống thấp để +10 không bị trần che mất. */
async function lowerStamina(page: Page, value: number) {
  await page.evaluate(
    async ({ path, value }) => {
      const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
      const { session } = useGameStore.getState()!;
      session.state = { ...session.state, stamina: value };
      session.setHudOverlay('quests', true);
      session.setHudOverlay('quests', false);
    },
    { path: storePath, value },
  );
  await expect.poll(() => stamina(page)).toBeCloseTo(value, 0);
}

const stored = (page: Page) =>
  page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('phuot-chibi:save:v1') ?? 'null');
    const cabinet = JSON.parse(localStorage.getItem('phuot-chibi:keepsakes:v1') ?? 'null');
    return {
      keepsakes: (cabinet?.ids ?? []) as string[],
      claims: ((save?.sim?.miniGameClaims ?? save?.miniGameClaims ?? []) as unknown[]).filter(
        (claim) => JSON.stringify(claim).includes('khen'),
      ).length,
    };
  });

test('desktop: a won round at Đồng Văn gives +10 stamina and the keepsake, kept after reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await beginSolo(page, 'hoa-dao');
  await freezeClock(page);
  await lowerStamina(page, 40);
  await openPlace(page, KHEN_STOP_ID);
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: playName }).click();
  await expect(dialog).toHaveAccessibleName(vi['minigame.khen.title']);
  await dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) }).check();
  await dialog.getByRole('button', { name: vi['minigame.start'] }).click();

  const pressed = await playRound(page, { game: 'khen' });
  expect(pressed).toBe(24);
  const done = dialog.getByRole('button', { name: vi['minigame.continue'] });
  await expect(done).toBeFocused();
  await expect(dialog).toContainText(vi['minigame.grade.good']);
  await expect(dialog).toContainText(vi['minigame.khen.reward']);
  await expect(dialog).toContainText(vi['minigame.khen.keepsake']);
  await expect.poll(() => stamina(page)).toBeCloseTo(50, 0);
  await done.click();
  const first = await stored(page);
  expect(first.keepsakes).toEqual([KHEN_KEEPSAKE_ID]);
  expect(first.claims).toBe(1);

  await page.clock.resume();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  const openCabinet = async () => {
    await page.keyboard.press('KeyJ');
    await page.getByRole('button', { name: vi['cabinet.title'], exact: true }).click();
  };
  await openCabinet();
  const card = page.getByTestId(`cabinet-${KHEN_KEEPSAKE_ID}`);
  await expect(card).toContainText(vi['minigame.khen.keepsake']);
  await expect(page.locator('[data-world-ready]')).toHaveAttribute(
    'data-keepsakes',
    KHEN_KEEPSAKE_ID,
  );

  await page.reload();
  await enterPrep(page);
  await page.getByRole('button', { name: vi['prep.resume'], exact: true }).click();
  await expect(page.locator('.prep-screen')).toBeHidden();
  await worldReady(page);
  await openCabinet();
  await expect(card).toContainText(vi['minigame.khen.keepsake']);
  expect((await stored(page)).keepsakes).toEqual([KHEN_KEEPSAKE_ID]);
});

test('homestay: the round opens there and skipping returns focus without a claim', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await beginSolo(page, 'hoa-cai');
  await freezeClock(page);
  expect(KHEN_HOMESTAY_IDS.length).toBeGreaterThan(0);
  await openPlace(page, KHEN_HOMESTAY_IDS[0]!);
  const dialog = page.getByRole('dialog');
  const play = page.getByRole('button', { name: playName });
  await play.click();
  await expect(dialog).toHaveAccessibleName(vi['minigame.khen.title']);
  await dialog.getByRole('button', { name: vi['minigame.start'] }).click();
  await expect(page.getByTestId('rhythm-status')).toBeVisible();
  await dialog.getByRole('button', { name: vi['minigame.skip'] }).click();
  await expect(dialog).not.toHaveAccessibleName(vi['minigame.khen.title']);
  await expect(play).toBeFocused();
  await page.clock.resume();
  const after = await stored(page);
  expect(after.claims).toBe(0);
  expect(after.keepsakes).toEqual([]);
});

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('390 px: the four pipes fit, are easy to tap and can be skipped', async ({ page }) => {
    await beginSolo(page, 'hoa-dao');
    await freezeClock(page);
    await openPlace(page, KHEN_STOP_ID);
    const dialog = page.getByRole('dialog');
    await page.getByRole('button', { name: playName }).tap();
    const easy = dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) });
    await easy.tap();
    await dialog.getByRole('button', { name: vi['minigame.start'] }).tap();
    await expect(page.locator('.rhythm-button')).toHaveCount(4);
    const hitsBefore = (await verdicts(page)).hit;
    expect(await playRound(page, { game: 'khen', touch: true, presses: 3 })).toBe(3);
    await expect.poll(async () => (await verdicts(page)).hit).toBeGreaterThan(hitsBefore);
    await expectFitsPhone(page);
    await dialog.getByRole('button', { name: vi['minigame.skip'] }).tap();
    await expect(dialog).not.toHaveAccessibleName(vi['minigame.khen.title']);
  });
});
