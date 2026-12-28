import { expect, test, type Page } from '@playwright/test';
import { haGiangRoute, WEAVE_KEEPSAKE_ID, WEAVE_PLACE_ID } from '@phuot/content';
import { vi } from '../src/i18n/vi';
import { freezeClock } from './freeze-clock';
import { enterPrep, openPrep } from './open-prep';

const storePath = '/src/state/game-store.ts';
const place = haGiangRoute.stops.find((stop) => stop.id === WEAVE_PLACE_ID)!;
const playName = new RegExp(vi['minigame.weave.play']);
const symbolName = (digit: string) =>
  new RegExp(vi[`minigame.weave.pattern.${digit as '1' | '2' | '3'}`]);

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
  // The 2.5 s preview is timed by hand, so the clock must be installable before the app reads it.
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
async function openQuanBaMenu(page: Page) {
  await openPrep(page);
  await worldReady(page);
  for (let step = 0; step < 3; step++)
    await page.getByRole('button', { name: `${vi['prep.next']} →`, exact: true }).click();
  await page.getByRole('button', { name: `${vi['prep.start']} →`, exact: true }).click();
  await expect(page.locator('.prep-screen')).toBeHidden();
  // Only the pose is moved; the menu is opened through its own prompt button.
  await page.evaluate(
    async ({ path, distM }) => {
      const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
      const { session } = useGameStore.getState()!;
      Object.assign(session.rideState, { distM, speedMps: 0 });
      session.setHudOverlay('quests', true);
      session.setHudOverlay('quests', false);
    },
    { path: storePath, distM: place.distM },
  );
  await page.locator('.poi-prompts button').filter({ hasText: place.name }).click();
  await expect(page.getByRole('button', { name: playName })).toBeVisible();
}

/** What the browser actually stores: owned keepsakes and the saved trip. */
const stored = (page: Page) =>
  page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('phuot-chibi:save:v1') ?? 'null');
    const cabinet = JSON.parse(localStorage.getItem('phuot-chibi:keepsakes:v1') ?? 'null');
    return {
      keepsakes: (cabinet?.ids ?? []) as string[],
      distM: save?.ride.distM as number | undefined,
      weaveClaims: ((save?.sim.miniGameClaims ?? save?.miniGameClaims ?? []) as unknown[]).filter(
        (claim) => JSON.stringify(claim).includes('weave'),
      ).length,
    };
  });

/** Memorises the digits on screen, waits until they are gone, then repeats them. */
async function playRound(page: Page, length: number, press: (digit: string) => Promise<void>) {
  const step = page.getByTestId('weave-step');
  await expect(step).toHaveAttribute('data-phase', 'preview');
  const cells = step.getByRole('listitem');
  await expect(cells).toHaveCount(length);
  const pattern = await cells.locator('strong').allTextContents();
  expect(pattern).toHaveLength(length);
  for (let tick = 0; tick < 12 && (await step.getAttribute('data-phase')) !== 'input'; tick++)
    await page.clock.fastForward(500);
  await expect(step).toHaveAttribute('data-phase', 'input');
  await expect(cells.locator('strong')).toHaveCount(0);
  for (const digit of pattern) await press(digit);
}

test('desktop: repeat the patterns, earn the scarf once and keep it after reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openQuanBaMenu(page);
  await freezeClock(page);
  const play = page.getByRole('button', { name: playName });
  const dialog = page.getByRole('dialog');
  const done = dialog.getByRole('button', { name: vi['minigame.continue'] });

  async function winRound(screenshot: boolean) {
    await play.click();
    await expect(dialog).toHaveCount(1);
    await expect(dialog).toHaveAccessibleName(vi['minigame.weave.title']);
    await dialog.getByRole('button', { name: vi['minigame.start'] }).click();
    for (const length of [3, 4, 5]) {
      if (length === 5 && screenshot) {
        await expect(page.getByTestId('weave-step')).toHaveAttribute('data-phase', 'preview');
        await page.screenshot({ path: 'screenshots/t38-mg8-desktop-preview.png' });
      }
      await playRound(page, length, (digit) => page.keyboard.press(`Digit${digit}`));
    }
    await expect(done).toBeFocused();
    await expect(dialog).toHaveCount(1);
    await expect(dialog).toContainText(vi['minigame.grade.good']);
  }

  await winRound(true);
  await expect(dialog).toContainText(vi['minigame.weave.reward']);
  await page.screenshot({ path: 'screenshots/t38-mg8-desktop-result.png' });
  await done.click();
  await expect(dialog).toHaveCount(1);
  await expect(play).toBeFocused();
  const first = await stored(page);
  expect(first.keepsakes).toEqual([WEAVE_KEEPSAKE_ID]);
  expect(first.weaveClaims).toBe(1);

  await winRound(false);
  await expect(dialog).toContainText(vi['minigame.weave.noReward']);
  await expect(dialog).not.toContainText(vi['minigame.weave.reward']);
  await done.click();
  const second = await stored(page);
  expect(second.keepsakes).toEqual([WEAVE_KEEPSAKE_ID]);
  expect(second.weaveClaims).toBe(1);

  // Reloading with a paused clock would stall the page.
  await page.clock.resume();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  const openCabinet = async () => {
    await page.keyboard.press('KeyJ');
    await page.getByRole('button', { name: vi['cabinet.title'], exact: true }).click();
  };
  await openCabinet();
  const card = page.getByTestId(`cabinet-${WEAVE_KEEPSAKE_ID}`);
  const toggle = card.getByRole('button');
  const worn = page.locator('[data-world-ready]');
  await expect(card).toContainText(vi['minigame.weave.scarf']);
  // A newly earned scarf is put on automatically.
  await expect(worn).toHaveAttribute('data-keepsakes', WEAVE_KEEPSAKE_ID);
  await expect(toggle).toHaveText(vi['cabinet.takeOff']);
  await toggle.click();
  await expect(worn).toHaveAttribute('data-keepsakes', '');
  await expect(toggle).toHaveText(vi['cabinet.wear']);
  await toggle.click();
  await expect(worn).toHaveAttribute('data-keepsakes', WEAVE_KEEPSAKE_ID);
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'screenshots/t38-mg8-desktop-cabinet.png' });

  await page.reload();
  await enterPrep(page);
  await page.getByRole('button', { name: vi['prep.resume'], exact: true }).click();
  await expect(page.locator('.prep-screen')).toBeHidden();
  await worldReady(page);
  await expect(worn).toHaveAttribute('data-keepsakes', WEAVE_KEEPSAKE_ID);
  await openCabinet();
  await expect(toggle).toHaveText(vi['cabinet.takeOff']);
  expect((await stored(page)).keepsakes).toEqual([WEAVE_KEEPSAKE_ID]);
});

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('easy mode: watch, tap, fit the screen and skip without claiming', async ({ page }) => {
    await openQuanBaMenu(page);
    await freezeClock(page);
    const play = page.getByRole('button', { name: playName });
    await play.tap();
    const dialog = page.getByRole('dialog');
    const easy = dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) });
    await easy.tap();
    await expect(easy).toBeChecked();
    await dialog.getByRole('button', { name: vi['minigame.start'] }).tap();
    const tap = (digit: string) => dialog.getByRole('button', { name: symbolName(digit) }).tap();
    await playRound(page, 3, tap);
    await playRound(page, 4, tap);

    // The five-symbol round is the widest layout.
    const step = page.getByTestId('weave-step');
    await expect(step).toHaveAttribute('data-phase', 'preview');
    const parts = [
      dialog.getByRole('button', { name: vi['minigame.skip'] }),
      ...(await step.getByRole('listitem').all()),
      ...['1', '2', '3'].map((digit) => dialog.getByRole('button', { name: symbolName(digit) })),
    ];
    expect(parts).toHaveLength(9);
    for (const part of parts) await expect(part).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    );
    await page.screenshot({ path: 'screenshots/t38-mg8-mobile-preview.png' });

    await dialog.getByRole('button', { name: vi['minigame.skip'] }).tap();
    await expect(dialog).toHaveCount(1);
    await expect(dialog).not.toHaveAccessibleName(vi['minigame.weave.title']);
    await expect(play).toBeFocused();

    // Skipping does not save by itself; reloading writes a fresh save to inspect.
    await page.clock.resume();
    await page.reload();
    await enterPrep(page);
    await expect(page.getByRole('button', { name: vi['prep.resume'], exact: true })).toBeVisible();
    const after = await stored(page);
    expect(after.distM).toBeCloseTo(place.distM, 0);
    expect(after.weaveClaims).toBe(0);
    expect(after.keepsakes).not.toContain(WEAVE_KEEPSAKE_ID);
  });
});
