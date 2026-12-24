import { expect, test, type Page } from '@playwright/test';
import { BOAT_PLACE_ID, economy, haGiangRoute } from '@phuot/content';
import { vi } from '../src/i18n/vi';
import { freezeClock } from './freeze-clock';

const storePath = '/src/state/game-store.ts';
const place = haGiangRoute.stops.find((stop) => stop.id === BOAT_PLACE_ID)!;
const playName = new RegExp(vi['minigame.boat.play']);

const consoleErrors = new Map<Page, string[]>();
test.beforeEach(async ({ page }) => {
  test.setTimeout(300_000);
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

const session = (page: Page) =>
  page.evaluate(async (path) => {
    const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
    const { state } = useGameStore.getState()!.session;
    return { moneyVnd: state.moneyVnd, clockMin: state.clockMin };
  }, storePath);

async function openMaPiLeng(page: Page, moneyVnd?: number) {
  await page.goto('/');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });
  for (let step = 0; step < 3; step++)
    await page.getByRole('button', { name: `${vi['prep.next']} →`, exact: true }).click();
  await page.getByRole('button', { name: `${vi['prep.start']} →`, exact: true }).click();
  await expect(page.locator('.prep-screen')).toBeHidden();
  await page.evaluate(
    async ({ path, distM, moneyVnd }) => {
      const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
      const { session } = useGameStore.getState()!;
      Object.assign(session.rideState, { distM, speedMps: 0 });
      if (moneyVnd !== undefined) Object.assign(session.state, { moneyVnd });
      session.setHudOverlay('quests', true);
      session.setHudOverlay('quests', false);
    },
    { path: storePath, distM: place.distM, moneyVnd },
  );
  await page.locator('.poi-prompts button').filter({ hasText: place.name }).click();
  await expect(page.getByRole('dialog')).toContainText(place.name);
}

/** Lái chỉ theo dòng gợi ý khe nước ở bên nào. */
async function rowToTheEnd(
  page: Page,
  hands: { hold(side: 'left' | 'right'): Promise<void>; release(): Promise<void> },
  onStep?: (step: number) => Promise<void>,
) {
  const guide = page.getByTestId('boat-guide');
  let holding: string | null = null;
  for (let step = 0; step < 500; step++) {
    await onStep?.(step);
    if (!(await guide.isVisible())) return;
    const side = await guide.getAttribute('data-side');
    const wanted = side === 'left' || side === 'right' ? side : null;
    if (wanted !== holding) {
      if (holding) await hands.release();
      if (wanted) await hands.hold(wanted);
      holding = wanted;
    }
    await page.clock.fastForward(150);
  }
  throw new Error('The boat round never ended');
}

test('desktop: a clean run pays one fare and puts one souvenir photo in the album', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openMaPiLeng(page);
  await freezeClock(page);
  const before = await session(page);
  const dialog = page.getByRole('dialog');
  const play = page.getByRole('button', { name: playName });
  const keys = { left: 'KeyA', right: 'ArrowRight' } as const;
  let down: string | undefined;
  const hands = {
    hold: async (side: 'left' | 'right') => {
      down = keys[side];
      await page.keyboard.down(down);
    },
    release: async () => {
      if (down) await page.keyboard.up(down);
    },
  };
  await play.click();
  await expect(dialog).toHaveAccessibleName(vi['minigame.boat.title']);
  await page.keyboard.press('Enter');
  await rowToTheEnd(page, hands, async (step) => {
    if (step === 20 || step === 120)
      await page.screenshot({ path: `screenshots/t38-mg9-desktop-${step}.png` });
  });
  await expect(dialog).toContainText(vi['minigame.grade.good']);
  await expect(dialog).toContainText(vi['minigame.boat.reward']);
  const photo = page.getByTestId('boat-photo');
  await expect(photo).toHaveAttribute('data-album', 'saved', { timeout: 30_000 });
  const size = await photo.locator('img').evaluate(async (node) => {
    const image = node as HTMLImageElement;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  });
  expect(size).toEqual([1280, 800]);
  await page.screenshot({ path: 'screenshots/t38-mg9-desktop-result.png' });
  await photo.locator('img').screenshot({ path: 'screenshots/t38-mg9-photo.png' });
  const after = await session(page);
  expect(after.moneyVnd).toBe(before.moneyVnd - economy.nhoQueBoatVnd);
  expect(after.clockMin - before.clockMin).toBeCloseTo(180, 5);

  await dialog.getByRole('button', { name: vi['minigame.continue'] }).click();
  await expect(play).toBeFocused();
  await page.keyboard.press('Escape');
  await page.clock.resume();
  await page.keyboard.press('KeyP');
  await expect(page.getByTestId('photo-count')).toHaveText('1');
});

test('skipping is a plain boat trip, and an empty wallet hides the game', async ({ page }) => {
  await openMaPiLeng(page, economy.nhoQueBoatVnd);
  const play = page.getByRole('button', { name: playName });
  await play.click();
  await page.getByRole('dialog').getByRole('button', { name: vi['minigame.skip'] }).click();
  await expect(page.locator('.poi-toast')).toContainText(vi['poi.boat']);
  expect((await session(page)).moneyVnd).toBe(0);
  await expect(play).toHaveCount(0);
});

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('easy mode: the hold buttons fit the screen and steer the boat', async ({ page }) => {
    await openMaPiLeng(page);
    await freezeClock(page);
    await page.getByRole('button', { name: playName }).tap();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) }).tap();
    await dialog.getByRole('button', { name: vi['minigame.start'] }).tap();
    const button = {
      left: dialog.getByRole('button', { name: vi['minigame.boat.steerLeft'] }),
      right: dialog.getByRole('button', { name: vi['minigame.boat.steerRight'] }),
    };
    for (const part of [button.left, button.right]) await expect(part).toBeInViewport({ ratio: 1 });
    const guide = page.getByTestId('boat-guide');
    const side = await guide.getAttribute('data-side');
    if (side !== 'left' && side !== 'right') throw new Error(`Unexpected first gap: ${side}`);
    await button[side].dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true });
    for (let step = 0; step < 12 && (await guide.getAttribute('data-side')) === side; step++)
      await page.clock.fastForward(150);
    await button[side].dispatchEvent('pointerup', { pointerId: 1, isPrimary: true });
    await expect(guide).toHaveAttribute('data-side', 'center');
    await page.screenshot({ path: 'screenshots/t38-mg9-mobile-playing.png' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
  });
});
