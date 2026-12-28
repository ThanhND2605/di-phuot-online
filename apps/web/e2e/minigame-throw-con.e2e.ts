import { expect, test, type Page } from '@playwright/test';
import { haGiangNetwork, THROW_CON_KEEPSAKE_ID, THROW_CON_PLACE_ID } from '@phuot/content';
import type { SeasonId } from '@phuot/shared';
import { vi } from '../src/i18n/vi';
import { freezeClock } from './freeze-clock';
import { enterPrep, openPrep } from './open-prep';

const storePath = '/src/state/game-store.ts';
// Du Già lies on the loop, so the pose needs the segment as well as the distance.
const segment = haGiangNetwork.segments.find((entry) =>
  entry.stops.some((stop) => stop.id === THROW_CON_PLACE_ID),
)!;
const place = segment.stops.find((stop) => stop.id === THROW_CON_PLACE_ID)!;
const playName = new RegExp(vi['minigame.throwCon.play']);

const consoleErrors = new Map<Page, string[]>();
test.beforeEach(async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  consoleErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.clock.install();
});
test.afterEach(async ({ page }) => {
  expect(consoleErrors.get(page)).toEqual([]);
  consoleErrors.delete(page);
});

const worldReady = (page: Page) =>
  expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });

/** A normal persisted trip: debug queries would disable the keepsake cabinet. */
async function openDuGiaMenu(page: Page, season?: SeasonId) {
  await openPrep(page);
  await worldReady(page);
  if (season) await page.locator(`input[name="season"][value="${season}"]`).check();
  for (let step = 0; step < 3; step++)
    await page.getByRole('button', { name: `${vi['prep.next']} →`, exact: true }).click();
  await page.getByRole('button', { name: `${vi['prep.start']} →`, exact: true }).click();
  await expect(page.locator('.prep-screen')).toBeHidden();
  await page.evaluate(
    async ({ path, segmentId, distM }) => {
      const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
      const { session } = useGameStore.getState()!;
      Object.assign(session.rideState, { segmentId, distM, speedMps: 0 });
      session.setHudOverlay('quests', true);
      session.setHudOverlay('quests', false);
    },
    { path: storePath, segmentId: segment.id, distM: place.distM },
  );
  await page.locator('.poi-prompts button').filter({ hasText: place.name }).click();
  await expect(page.getByRole('dialog')).toContainText(place.name);
}

const stored = (page: Page) =>
  page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('phuot-chibi:save:v1') ?? 'null');
    const cabinet = JSON.parse(localStorage.getItem('phuot-chibi:keepsakes:v1') ?? 'null');
    return {
      keepsakes: (cabinet?.ids ?? []) as string[],
      distM: save?.ride.distM as number | undefined,
      claims: ((save?.sim.miniGameClaims ?? save?.miniGameClaims ?? []) as unknown[]).filter(
        (claim) => JSON.stringify(claim).includes('throw-con'),
      ).length,
    };
  });

/** Reads only the zone labels the player sees: nothing is derived from the game's seed. */
async function throwOnce(page: Page, act: (name: 'left' | 'right' | 'lock') => Promise<void>) {
  const angle = page.getByTestId('throw-con-angle');
  for (let press = 0; press < 30; press++) {
    const zone = await angle.getAttribute('data-zone');
    if (zone === 'center') break;
    await act(zone === 'left' ? 'right' : 'left');
  }
  await expect(angle).toHaveText(vi['minigame.throwCon.angle.center']);
  await act('lock');
  const status = page.getByTestId('throw-con-status');
  await expect(status).toHaveAttribute('data-phase', 'power');
  const power = page.getByTestId('throw-con-power');
  for (let tick = 0; tick < 80; tick++) {
    if ((await power.getAttribute('data-zone')) === 'medium') break;
    await page.clock.runFor(40);
  }
  // The frame shows the power of up to one frame ago, so stay well inside the zone.
  await page.clock.runFor(40);
  await expect(power).toHaveText(vi['minigame.throwCon.power.medium']);
}

test('desktop: three centred throws earn the ball once and keep it after reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDuGiaMenu(page, 'hoa-dao');
  await freezeClock(page);
  const play = page.getByRole('button', { name: playName });
  const dialog = page.getByRole('dialog');
  const done = dialog.getByRole('button', { name: vi['minigame.continue'] });
  const keys = { left: 'ArrowLeft', right: 'ArrowRight', lock: 'Space' } as const;

  async function winRound(screenshot: boolean) {
    await play.click();
    await expect(dialog).toHaveCount(1);
    await expect(dialog).toHaveAccessibleName(vi['minigame.throwCon.title']);
    await dialog.getByRole('button', { name: vi['minigame.start'] }).click();
    for (let index = 0; index < 3; index++) {
      await expect(dialog).toContainText(
        vi['minigame.throwCon.round']
          .replace('{current}', String(index + 1))
          .replace('{total}', '3'),
      );
      const angle = page.getByTestId('throw-con-angle');
      if (screenshot && index === 0) {
        await expect(angle).not.toHaveText(vi['minigame.throwCon.angle.center']);
        await page.screenshot({ path: 'screenshots/t38-mg7-desktop-aim.png' });
      }
      await throwOnce(page, (name) => page.keyboard.press(keys[name]));
      if (screenshot && index === 0)
        await page.screenshot({ path: 'screenshots/t38-mg7-desktop-power.png' });
      await page.keyboard.press('Space');
      if (index < 2) await expect(dialog).toContainText(vi['minigame.throwCon.hit']);
    }
    await expect(done).toBeFocused();
    await expect(dialog).toContainText(vi['minigame.grade.good']);
  }

  await winRound(true);
  await expect(dialog).toContainText(vi['minigame.throwCon.reward']);
  await done.click();
  await expect(dialog).toHaveCount(1);
  await expect(play).toBeFocused();
  const first = await stored(page);
  expect(first.keepsakes).toEqual([THROW_CON_KEEPSAKE_ID]);
  expect(first.claims).toBe(1);

  await winRound(false);
  await expect(dialog).toContainText(vi['minigame.throwCon.noReward']);
  await expect(dialog).not.toContainText(vi['minigame.throwCon.reward']);
  await done.click();
  const second = await stored(page);
  expect(second.keepsakes).toEqual([THROW_CON_KEEPSAKE_ID]);
  expect(second.claims).toBe(1);

  await page.clock.resume();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  const openCabinet = async () => {
    await page.keyboard.press('KeyJ');
    await page.getByRole('button', { name: vi['cabinet.title'], exact: true }).click();
  };
  await openCabinet();
  const card = page.getByTestId(`cabinet-${THROW_CON_KEEPSAKE_ID}`);
  const toggle = card.getByRole('button');
  const worn = page.locator('[data-world-ready]');
  await expect(card).toContainText(vi['minigame.throwCon.keepsake']);
  await expect(worn).toHaveAttribute('data-keepsakes', THROW_CON_KEEPSAKE_ID);
  await toggle.click();
  await expect(worn).toHaveAttribute('data-keepsakes', '');
  await toggle.click();
  await expect(worn).toHaveAttribute('data-keepsakes', THROW_CON_KEEPSAKE_ID);
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'screenshots/t38-mg7-desktop-cabinet.png' });

  await page.reload();
  await enterPrep(page);
  await page.getByRole('button', { name: vi['prep.resume'], exact: true }).click();
  await expect(page.locator('.prep-screen')).toBeHidden();
  await worldReady(page);
  await expect(worn).toHaveAttribute('data-keepsakes', THROW_CON_KEEPSAKE_ID);
  await openCabinet();
  await expect(toggle).toHaveText(vi['cabinet.takeOff']);
  expect((await stored(page)).keepsakes).toEqual([THROW_CON_KEEPSAKE_ID]);
});

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('easy mode: tap the buttons, fit the screen and skip without claiming', async ({ page }) => {
    await openDuGiaMenu(page, 'hoa-dao');
    await freezeClock(page);
    const play = page.getByRole('button', { name: playName });
    await play.tap();
    const dialog = page.getByRole('dialog');
    const easy = dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) });
    await easy.tap();
    await expect(easy).toBeChecked();
    await dialog.getByRole('button', { name: vi['minigame.start'] }).tap();
    const button = (name: 'left' | 'right' | 'lock') =>
      dialog.getByRole('button', {
        name: vi[`minigame.throwCon.${name === 'lock' ? 'lock' : name}`],
        exact: true,
      });
    const tap = async (name: 'left' | 'right' | 'lock') => button(name).tap();
    await throwOnce(page, tap);

    // The power phase has the longest layout: tall pole, meter and the throw button.
    const parts = [
      dialog.getByRole('button', { name: vi['minigame.skip'] }),
      button('left'),
      button('right'),
      dialog.getByRole('button', { name: vi['minigame.throwCon.throw'], exact: true }),
      page.getByTestId('throw-con-power-zone'),
    ];
    for (const part of parts) await expect(part).toBeInViewport({ ratio: 1 });
    for (const name of ['left', 'right'] as const)
      expect((await button(name).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    );
    await page.screenshot({ path: 'screenshots/t38-mg7-mobile-power.png' });

    await dialog.getByRole('button', { name: vi['minigame.skip'] }).tap();
    await expect(dialog).toHaveCount(1);
    await expect(dialog).not.toHaveAccessibleName(vi['minigame.throwCon.title']);
    await expect(play).toBeFocused();

    await page.clock.resume();
    await page.reload();
    await enterPrep(page);
    await expect(page.getByRole('button', { name: vi['prep.resume'], exact: true })).toBeVisible();
    const after = await stored(page);
    expect(after.claims).toBe(0);
    expect(after.keepsakes).not.toContain(THROW_CON_KEEPSAKE_ID);
  });
});

test('another season: Du Già offers no ball throwing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDuGiaMenu(page, 'hoa-cai');
  await expect(page.getByRole('button', { name: vi['poi.rest'], exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: playName })).toHaveCount(0);
});
