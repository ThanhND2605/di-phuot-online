import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';
import { freezeClock } from './freeze-clock';

const storePath = '/src/state/game-store.ts';
const world = (page: Page) => page.locator('[data-sim-money]');
const value = async (page: Page, key: string) =>
  Number(await world(page).getAttribute(`data-sim-${key}`));
const speed = async (page: Page) =>
  Number(await page.locator('[data-ride-speed]').getAttribute('data-ride-speed'));
const playName = new RegExp(vi['minigame.corn.play']);
const buyName = new RegExp(`^${vi['event.corn-seller.buy']}`);

const consoleErrors = new Map<Page, string[]>();
test.beforeEach(async ({ page }) => {
  // One world load allows 30s; software WebGL needs the rest for the round on slow CI.
  test.setTimeout(90_000);
  const errors: string[] = [];
  consoleErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  // The round is timed by hand, so the clock must be installable before the app reads it.
  await page.clock.install();
  await page.goto('/?event=corn-seller');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 30_000,
  });
  await expect(page.getByRole('dialog')).toContainText(vi['event.corn-seller.title']);
});
test.afterEach(async ({ page }) => {
  expect(consoleErrors.get(page)).toEqual([]);
  consoleErrors.delete(page);
});

/** Spends the rider's supplies down so purchase effects are visible below the 100 cap. */
async function setRider(page: Page, patch: { moneyVnd?: number; satiety?: number }) {
  await page.evaluate(
    async ({ path, patch }) => {
      const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
      const { session } = useGameStore.getState()!;
      Object.assign(session.state, { stamina: 40 }, patch);
      // Any HUD overlay toggle publishes the edited state.
      session.setHudOverlay('map', true);
      session.setHudOverlay('map', false);
    },
    { path: storePath, patch },
  );
}

/** Jumps the paused clock in small steps until the game itself announces the next window. */
async function waitForTurn(page: Page) {
  const cue = page.getByTestId('corn-cue');
  for (let step = 0; step < 40; step++) {
    if ((await cue.getAttribute('data-phase')) === 'open') return;
    await page.clock.fastForward(500);
  }
  await expect(cue).toHaveAttribute('data-phase', 'open');
}

/** Holds the throttle across a few simulated frames of the paused clock. */
async function holdGas(page: Page) {
  await page.keyboard.down('KeyW');
  for (let step = 0; step < 4; step++) await page.clock.fastForward(250);
  await page.keyboard.up('KeyW');
}

/** The ride must neither move nor age while the game covers it. */
async function expectRideFrozen(page: Page) {
  const clock = await value(page, 'clock-exact');
  await holdGas(page);
  expect(await speed(page)).toBe(0);
  expect(await value(page, 'clock-exact')).toBe(clock);
}

async function expectOnScreen(...parts: Locator[]) {
  for (const part of parts) await expect(part).toBeInViewport({ ratio: 1 });
}

test('desktop: three keyboard turns earn the reward, pay once and resume the ride', async ({
  page,
}) => {
  await setRider(page, { satiety: 40 });
  await expect(world(page)).toHaveAttribute('data-sim-satiety', '40');
  const cash = await value(page, 'money');
  await freezeClock(page);
  await page.getByRole('button', { name: playName }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toHaveAccessibleName(vi['minigame.corn.title']);
  await expect(dialog.getByRole('button', { name: vi['minigame.start'] })).toBeFocused();
  await page.keyboard.press('Enter');
  const board = dialog.getByRole('group', { name: vi['minigame.corn.title'] });
  await expect(board).toBeFocused();

  await expectRideFrozen(page);

  for (let turn = 0; turn < 3; turn++) {
    await waitForTurn(page);
    if (turn === 1) await page.screenshot({ path: 'screenshots/t38-mg1-desktop-playing.png' });
    await page.keyboard.press('Space');
    await expect(page.getByTestId('corn-cue')).toContainText(vi['minigame.corn.hit']);
    await expect(board).toBeFocused();
  }
  const done = dialog.getByRole('button', { name: vi['minigame.continue'] });
  for (let step = 0; step < 20 && !(await done.isVisible()); step++)
    await page.clock.fastForward(1000);
  await expect(done).toBeFocused();
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toContainText(vi['minigame.grade.good']);
  await expect(dialog).toContainText(vi['minigame.corn.reward']);
  await page.screenshot({ path: 'screenshots/t38-mg1-desktop-result.png' });
  expect(await value(page, 'money')).toBe(cash - 20_000);
  // Bought corn gives 20 satiety; playing well adds 8 satiety and 5 stamina.
  expect(await value(page, 'satiety')).toBe(68);
  expect(await value(page, 'stamina')).toBe(45);
  // The event is gone once bought, so only the game itself still holds the ride here.
  await expectRideFrozen(page);

  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await value(page, 'money')).toBe(cash - 20_000);
  const resumed = await value(page, 'clock-exact');
  // Same helper, now expected to advance: otherwise the frozen checks above would prove nothing.
  await holdGas(page);
  expect(await value(page, 'clock-exact')).toBeGreaterThan(resumed);
  await page.clock.resume();
  await page.keyboard.down('KeyW');
  await expect.poll(() => speed(page), { timeout: 30_000 }).toBeGreaterThan(0);
  await page.keyboard.up('KeyW');
});

test('a round left over from a replaced session neither buys nor returns', async ({ page }) => {
  const cash = await value(page, 'money');
  await freezeClock(page);
  await page.getByRole('button', { name: playName }).click();
  await page.getByRole('button', { name: vi['minigame.start'] }).click();
  await expect(page.getByTestId('corn-cue')).toBeVisible();
  const after = await page.evaluate(
    async ({ path, skip }) => {
      const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
      const { session } = useGameStore.getState()!;
      useGameStore.setState(null, true);
      // Same task as the replacement: React has not yet removed the old game.
      Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'))
        .find((button) => button.textContent === skip)!
        .click();
      return {
        published: useGameStore.getState() !== null,
        money: session.state.moneyVnd,
        event: session.event?.id,
      };
    },
    { path: storePath, skip: vi['minigame.skip'] },
  );
  expect(after).toEqual({ published: false, money: cash, event: 'corn-seller' });
});

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('easy mode: a tapped turn counts and skipping buys plain corn', async ({ page }) => {
    await setRider(page, { satiety: 40 });
    await expect(world(page)).toHaveAttribute('data-sim-satiety', '40');
    const cash = await value(page, 'money');
    await freezeClock(page);
    await page.getByRole('button', { name: playName }).tap();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveCount(1);
    const help = dialog.getByText(/20\.000/);
    const skip = dialog.getByRole('button', { name: vi['minigame.skip'] });
    const easy = dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) });
    const start = dialog.getByRole('button', { name: vi['minigame.start'] });
    await easy.tap();
    await expect(easy).toBeChecked();
    await expectOnScreen(help, skip, easy, start);
    await page.screenshot({ path: 'screenshots/t38-mg1-mobile-intro.png' });

    await start.tap();
    const turn = dialog.getByRole('button', { name: vi['minigame.corn.turn'] });
    await expectOnScreen(help, skip, turn);
    await waitForTurn(page);
    await turn.tap();
    await expect(page.getByTestId('corn-cue')).toContainText(vi['minigame.corn.hit']);
    await page.screenshot({ path: 'screenshots/t38-mg1-mobile-playing.png' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );

    await skip.tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await value(page, 'money')).toBe(cash - 20_000);
    expect(await value(page, 'satiety')).toBe(60);
    expect(await value(page, 'stamina')).toBe(40);
  });

  test('without enough money neither buying nor the game can be started', async ({ page }) => {
    await expect(page.getByRole('button', { name: playName })).toBeVisible();
    await setRider(page, { moneyVnd: 10_000 });
    const buy = page.getByRole('button', { name: buyName });
    await expect(buy).toBeDisabled();
    await expect(buy).toContainText(vi['poi.insufficientFunds']);
    await expect(page.getByRole('button', { name: playName })).toHaveCount(0);
    await page.screenshot({ path: 'screenshots/t38-mg1-mobile-no-money.png' });
    await page.getByRole('button', { name: vi['event.corn-seller.pass'] }).tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await value(page, 'money')).toBe(10_000);
  });
});
