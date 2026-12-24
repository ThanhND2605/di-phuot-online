import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';
import { freezeClock } from './freeze-clock';

const storePath = '/src/state/game-store.ts';
const world = (page: Page) => page.locator('[data-world-ready]');
const clockMin = async (page: Page) =>
  Number(await page.locator('[data-sim-money]').getAttribute('data-sim-clock-exact'));
const speed = async (page: Page) => Number(await world(page).getAttribute('data-ride-speed'));
const playName = new RegExp(vi['minigame.patch.play']);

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
  await page.goto('/?event=flat-tyre');
  await expect(world(page)).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await expect(page.getByRole('dialog')).toContainText(vi['event.flat-tyre.title']);
});
test.afterEach(async ({ page }) => {
  expect(consoleErrors.get(page)).toEqual([]);
  consoleErrors.delete(page);
});

/** The debug query only opens the event, so give the sim the real fault and the kits to mend it. */
async function puncture(page: Page, kits: number) {
  await page.evaluate(
    async ({ path, kits }) => {
      const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
      const { session } = useGameStore.getState()!;
      session.state.faults = ['flatTyre'];
      session.inventory = { ...session.inventory, 'patch-kit': kits };
      // Any HUD overlay toggle publishes the edited state.
      session.setHudOverlay('map', true);
      session.setHudOverlay('map', false);
    },
    { path: storePath, kits },
  );
}

async function trip(page: Page) {
  return page.evaluate(async (path) => {
    const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
    const { session } = useGameStore.getState()!;
    return {
      clockMin: session.state.clockMin,
      money: session.state.moneyVnd,
      faults: [...session.state.faults],
      kits: session.inventory['patch-kit'] ?? 0,
      event: session.event?.id ?? null,
    };
  }, storePath);
}

/** Holds the throttle across a few simulated frames of the paused clock. */
async function holdGas(page: Page) {
  await page.keyboard.down('KeyW');
  for (let step = 0; step < 4; step++) await page.clock.fastForward(250);
  await page.keyboard.up('KeyW');
}

/** The ride must neither move nor age while the game covers it. */
async function expectRideFrozen(page: Page) {
  const clock = await clockMin(page);
  await holdGas(page);
  expect(await speed(page)).toBe(0);
  expect(await clockMin(page)).toBe(clock);
}

/** Jumps the paused clock until the gauge itself reads the right pressure. */
async function pumpUntilRight(page: Page) {
  const pressure = page.getByTestId('patch-pressure');
  for (let step = 0; step < 16; step++) {
    if ((await pressure.getAttribute('data-pressure')) === 'ok') break;
    await page.clock.fastForward(250);
  }
  await expect(pressure).toHaveText(vi['minigame.patch.pressure.ok']);
}

async function expectFits(page: Page, dialog: Locator, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
  expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
    0,
  );
}

test('desktop: keyboard patch earns the faster repair and waits for Continue', async ({ page }) => {
  await puncture(page, 2);
  await freezeClock(page);
  const before = await trip(page);
  expect(before).toMatchObject({ faults: ['flatTyre'], kits: 2, event: 'flat-tyre' });

  await page.getByRole('button', { name: playName }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toHaveAccessibleName(vi['minigame.patch.title']);
  await expect(dialog.getByRole('button', { name: vi['minigame.start'] })).toBeFocused();
  await page.keyboard.press('Enter');
  const board = dialog.getByRole('group', { name: vi['minigame.patch.title'] });
  await expect(board).toBeFocused();
  await expectRideFrozen(page);

  const step = page.getByTestId('patch-step');
  await expect(step).toContainText(vi['minigame.patch.dipHint']);
  await page.keyboard.press('Space');
  await expect(step).toContainText(vi['minigame.patch.findHint']);
  // The player reads which zone bubbles; the test must not know the answer any other way.
  const bubbling = dialog.getByRole('button', { name: new RegExp(vi['minigame.patch.bubbles']) });
  await expect(bubbling).toHaveCount(1);
  const zone = (await bubbling.innerText()).trim().charAt(0);
  await page.keyboard.press(`Digit${zone}`);
  await expect(step).toContainText(vi['minigame.patch.glueHint']);
  await page.keyboard.press('Space');
  await expect(step).toContainText(vi['minigame.patch.pumpHint']);
  await page.keyboard.press('Space');
  await expect(step).toContainText(vi['minigame.patch.pumpingHint']);
  await pumpUntilRight(page);
  await expect(board).toBeFocused();
  await page.screenshot({ path: 'screenshots/t38-mg2-desktop-pumping.png' });

  await page.keyboard.down('Space');
  const done = dialog.getByRole('button', { name: vi['minigame.continue'] });
  await expect(done).toBeFocused();
  // Still holding: the auto-repeat and the release must not dismiss the result just shown.
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await expect(done).toBeFocused();
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toContainText(vi['minigame.grade.good']);
  await expect(dialog).toContainText(vi['minigame.patch.reward']);
  await page.screenshot({ path: 'screenshots/t38-mg2-desktop-result.png' });

  const after = await trip(page);
  expect(after.clockMin).toBeCloseTo(before.clockMin + 10, 6);
  expect(after).toMatchObject({ money: before.money, faults: [], kits: 1 });
  // The event is settled, so only the game itself still holds the ride here.
  expect(after.event).not.toBe('flat-tyre');
  await expectRideFrozen(page);

  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await trip(page)).kits).toBe(1);
  const resumed = await clockMin(page);
  // Same helper, now expected to advance: otherwise the frozen checks above would prove nothing.
  await holdGas(page);
  expect(await clockMin(page)).toBeGreaterThan(resumed);
  await page.clock.resume();
  await page.keyboard.down('KeyW');
  await expect.poll(() => speed(page), { timeout: 30_000 }).toBeGreaterThan(0);
  await page.keyboard.up('KeyW');
});

test.describe('touch', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test('easy mode: skipping after dipping is a normal patch that fits 360px', async ({ page }) => {
    await puncture(page, 2);
    await freezeClock(page);
    const before = await trip(page);
    await page.getByRole('button', { name: playName }).tap();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveCount(1);
    const skip = dialog.getByRole('button', { name: vi['minigame.skip'] });
    const easy = dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) });
    const start = dialog.getByRole('button', { name: vi['minigame.start'] });
    await easy.tap();
    await expect(easy).toBeChecked();
    for (const part of [skip, easy, start]) await expect(part).toBeInViewport({ ratio: 1 });
    await expectFits(page, dialog, 360);
    await page.screenshot({ path: 'screenshots/t38-mg2-mobile-intro.png' });

    await start.tap();
    const dip = dialog.getByRole('button', { name: vi['minigame.patch.dip'] });
    await dip.tap();
    await expect(page.getByTestId('patch-step')).toContainText(vi['minigame.patch.findHint']);
    const main = dialog.getByRole('button', { name: vi['minigame.patch.pickZone'] });
    const zones = dialog.getByRole('button', { name: /^[123] · / });
    await expect(zones).toHaveCount(3);
    for (const part of [skip, ...(await zones.all()), main])
      await expect(part).toBeInViewport({ ratio: 1 });
    await expectFits(page, dialog, 360);
    await page.screenshot({ path: 'screenshots/t38-mg2-mobile-find.png' });

    await skip.tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page.getByRole('status').filter({ hasText: vi['minigame.patch.skipped'] }),
    ).toBeVisible();
    const after = await trip(page);
    expect(after.clockMin).toBeCloseTo(before.clockMin + 20, 6);
    expect(after).toMatchObject({ money: before.money, faults: [], kits: 1 });
  });

  test('without a kit the game is not offered and walking still works', async ({ page }) => {
    await puncture(page, 1);
    // With a kit the offer shows, so its absence below is caused by the kit alone.
    await expect(page.getByRole('button', { name: playName })).toBeVisible();
    await puncture(page, 0);
    await expect(page.getByRole('button', { name: playName })).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: new RegExp(vi['event.flat-tyre.patch']) }),
    ).toBeDisabled();
    await expect(page.getByRole('button', { name: vi['event.flat-tyre.mechanic'] })).toBeEnabled();
    const before = await trip(page);
    await page.getByRole('button', { name: vi['event.flat-tyre.walk'] }).tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await trip(page)).toMatchObject({ money: before.money, faults: ['flatTyre'], kits: 0 });
  });
});
