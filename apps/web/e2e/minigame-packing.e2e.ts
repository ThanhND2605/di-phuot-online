import { expect, test, type Page } from '@playwright/test';
import { haGiangRoute } from '@phuot/content';
import { PACKING_BONUS_VND } from '@phuot/shared';
import { vi } from '../src/i18n/vi';
import { freezeClock } from './freeze-clock';
import { enterPrep, openPrep } from './open-prep';

const storePath = '/src/state/game-store.ts';
const stopOf = (id: string) => haGiangRoute.stops.find((stop) => stop.id === id)!;
const vnd = (value: number) =>
  `${new Intl.NumberFormat('vi-VN').format(value)} ${vi['poi.currency']}`;
const packName = new RegExp(vi['questUi.packing']);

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

async function startTrip(page: Page) {
  await openPrep(page);
  await worldReady(page);
  for (let step = 0; step < 3; step++)
    await page.getByRole('button', { name: `${vi['prep.next']} →`, exact: true }).click();
  await page.getByRole('button', { name: `${vi['prep.start']} →`, exact: true }).click();
  await expect(page.locator('.prep-screen')).toBeHidden();
}

/** Moves the live pose to a stop, then opens it through the visible prompt. */
async function openStop(page: Page, stopId: string) {
  const stop = stopOf(stopId);
  await page.evaluate(
    async ({ path, distM }) => {
      const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
      const { session } = useGameStore.getState()!;
      Object.assign(session.rideState, { distM, speedMps: 0 });
      session.setHudOverlay('quests', true);
      session.setHudOverlay('quests', false);
    },
    { path: storePath, distM: stop.distM },
  );
  await page.locator('.poi-prompts button').filter({ hasText: stop.name }).click();
  await expect(page.getByRole('dialog')).toContainText(stop.name);
}

const openOffer = (page: Page, questId: string) =>
  page.getByRole('button', { name: new RegExp(vi[`quest.${questId}.title` as keyof typeof vi]) });

const walletText = (page: Page) =>
  page.locator('.poi-menu p').filter({ hasText: vi['poi.wallet'] });
async function walletVnd(page: Page) {
  const text = (await walletText(page).innerText()).split(':')[1]!;
  return Number(text.replace(/\D/g, ''));
}

const stored = (page: Page, questId: string) =>
  page.evaluate((id) => {
    const raw = localStorage.getItem('phuot-chibi:save:v1') ?? 'null';
    return {
      accepted: raw.includes(id),
      bonus: /"packingBonusVnd":(\d+)/.exec(raw)?.[1],
      claims: (raw.match(/"gameId":"packing"/g) ?? []).length,
    };
  }, questId);

async function movePieceTo(page: Page, column: number) {
  const held = page.getByTestId('packing-held');
  for (let press = 0; press < 6; press++) {
    if (Number(await held.getAttribute('data-column')) === column) return;
    await page.keyboard.press('ArrowRight');
  }
  await expect(held).toHaveAttribute('data-column', String(column));
}

const books = 'chong-sach-vo';

/** Every piece must show its whole label: the kg is what the player balances by. */
async function expectNoClippedPieces(page: Page) {
  const pieces = page.locator('.packing-piece');
  expect(await pieces.count()).toBeGreaterThan(0);
  const clipped = await pieces.evaluateAll((nodes) =>
    nodes
      .filter(
        (node) => node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth,
      )
      .map((node) => node.textContent),
  );
  expect(clipped).toEqual([]);
  for (const piece of await pieces.all()) await expect(piece).toContainText(vi['questUi.kg']);
}

test('desktop: neat packing earns the bonus, pays nothing now and survives a reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await startTrip(page);
  await openStop(page, 'yen-minh');
  await freezeClock(page);
  const before = await walletVnd(page);
  await openOffer(page, 'cuon-vo-cho-lop-hoc').click();
  await expect(
    page.getByText(vi['questUi.packingHint'].replace('{amount}', vnd(PACKING_BONUS_VND))),
  ).toBeVisible();
  await page.getByRole('button', { name: packName }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toHaveAccessibleName(vi['minigame.packing.title']);
  await dialog.getByRole('button', { name: vi['minigame.start'] }).click();

  const round = page.getByTestId('packing-round');
  const balance = page.getByTestId('packing-balance');
  await expect(round).toHaveText(
    vi['minigame.packing.round'].replace('{current}', '1').replace('{total}', '2'),
  );
  await expect(page.getByTestId('packing-held')).toContainText(
    vi[`cargo.${books}` as keyof typeof vi],
  );
  await expect(balance).toHaveAttribute('data-zone', 'none');
  // The two-wide stack sits centred when its left edge is on the second column.
  await movePieceTo(page, 1);
  await expect(page.getByTestId('packing-ghost')).toHaveAttribute('data-row', '0');
  await page.keyboard.press('Space');
  await expect(balance).toHaveAttribute('data-zone', 'balanced');
  await expect(balance).toContainText(vi['minigame.packing.balance.balanced']);
  await expect(page.getByTestId('packing-placed')).toContainText(
    vi[`cargo.${books}` as keyof typeof vi],
  );
  await expect(round).toHaveText(
    vi['minigame.packing.round'].replace('{current}', '2').replace('{total}', '2'),
  );
  await expectNoClippedPieces(page);
  await page.screenshot({ path: 'screenshots/t38-mg3-desktop-packing.png' });
  await page.keyboard.press('Space');

  const done = dialog.getByRole('button', { name: vi['minigame.continue'] });
  await expect(done).toBeFocused();
  await expect(dialog).toContainText(vi['minigame.grade.good']);
  await expect(dialog).toContainText(vi['minigame.packing.acceptedBonus']);
  await expect(dialog).toContainText(vnd(PACKING_BONUS_VND));
  await expect(dialog).not.toContainText(vi['minigame.packing.acceptedPlain']);
  await page.screenshot({ path: 'screenshots/t38-mg3-desktop-result.png' });
  await done.click();

  const menu = page.getByRole('dialog');
  await expect(menu).toHaveCount(1);
  await expect(menu).toBeFocused();
  await expect(menu).toContainText(stopOf('yen-minh').name);
  await expect(page.getByRole('button', { name: packName })).toHaveCount(0);
  expect(await walletVnd(page)).toBe(before);
  const saved = await stored(page, 'cuon-vo-cho-lop-hoc');
  expect(saved).toEqual({ accepted: true, bonus: String(PACKING_BONUS_VND), claims: 1 });

  await page.clock.resume();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  const log = page.getByTestId('quest-log');
  const reward = new RegExp(`${vi['questUi.reward']}: ${vnd(170_000).replace(/\./g, '\\.')}`);
  await page.keyboard.press('KeyJ');
  await expect(log).toContainText(reward);
  await expect(log).toContainText(
    vi['questUi.packingBonus'].replace('{amount}', vnd(PACKING_BONUS_VND)),
  );
  await page.screenshot({ path: 'screenshots/t38-mg3-desktop-questlog.png' });
  await page.keyboard.press('Escape');

  await page.reload();
  await enterPrep(page);
  await page.getByRole('button', { name: vi['prep.resume'], exact: true }).click();
  await expect(page.locator('.prep-screen')).toBeHidden();
  await worldReady(page);
  await page.keyboard.press('KeyJ');
  await expect(log).toContainText(reward);
});

test('desktop: the delivery pays the full fee plus the packing bonus', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await startTrip(page);
  await openStop(page, 'tp-ha-giang');
  await freezeClock(page);
  await openOffer(page, 'thu-len-cao-nguyen').click();
  await page.getByRole('button', { name: packName }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) }).check();
  await dialog.getByRole('button', { name: vi['minigame.start'] }).click();
  await movePieceTo(page, 1);
  await expect(page.getByTestId('packing-balance')).toHaveAttribute('data-zone', 'none');
  await page.keyboard.press('Space');
  await expect(dialog).toContainText(vi['minigame.grade.good']);
  await dialog.getByRole('button', { name: vi['minigame.continue'] }).click();
  expect((await stored(page, 'thu-len-cao-nguyen')).bonus).toBe(String(PACKING_BONUS_VND));

  await page.clock.resume();
  await page.keyboard.press('Escape');
  await openStop(page, 'cong-troi-quan-ba');
  const before = await walletVnd(page);
  await page.getByRole('button', { name: new RegExp(vi['questUi.talk']) }).click();
  await expect(walletText(page)).toContainText(vnd(before + 60_000 + PACKING_BONUS_VND));
});

test('normal accept button still works and adds no bonus', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await startTrip(page);
  await openStop(page, 'yen-minh');
  await openOffer(page, 'cuon-vo-cho-lop-hoc').click();
  await page.getByRole('button', { name: vi['questUi.accept'], exact: true }).click();
  await expect(page.getByText(vi['questUi.accepted'])).toBeVisible();
  const saved = await stored(page, 'cuon-vo-cho-lop-hoc');
  expect(saved).toEqual({ accepted: true, bonus: undefined, claims: 0 });
  await page.keyboard.press('Escape');
  await page.keyboard.press('KeyJ');
  const log = page.getByTestId('quest-log');
  await expect(log).toContainText(vnd(160_000));
  await expect(log).not.toContainText(
    vi['questUi.packingBonus'].replace('{amount}', vnd(PACKING_BONUS_VND)),
  );
});

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('skipping still accepts the quest, without bonus, and fits the screen', async ({ page }) => {
    await startTrip(page);
    await openStop(page, 'yen-minh');
    await freezeClock(page);
    await openOffer(page, 'cuon-vo-cho-lop-hoc').tap();
    await page.getByRole('button', { name: packName }).tap();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) }).tap();
    await dialog.getByRole('button', { name: vi['minigame.start'] }).tap();
    const button = (name: 'left' | 'right' | 'rotate' | 'place') =>
      dialog.getByRole('button', { name: vi[`minigame.packing.${name}`], exact: true });
    await button('right').tap();
    await expect(page.getByTestId('packing-held')).toHaveAttribute('data-column', '1');
    await button('rotate').tap();
    await button('left').tap();
    await button('right').tap();
    await button('place').tap();
    await expect(page.getByTestId('packing-placed')).toHaveCount(1);
    await expectNoClippedPieces(page);
    await button('rotate').tap();
    await expect(page.getByTestId('packing-held')).toHaveAttribute('data-column', '0');
    await expectNoClippedPieces(page);
    await button('rotate').tap();

    const parts = [
      dialog.getByRole('button', { name: vi['minigame.skip'] }),
      button('left'),
      button('right'),
      button('rotate'),
      button('place'),
      page.getByTestId('packing-balance'),
      page.getByTestId('packing-held'),
    ];
    for (const part of parts) await expect(part).toBeInViewport({ ratio: 1 });
    for (const name of ['left', 'right', 'rotate', 'place'] as const)
      expect((await button(name).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    );
    await page.screenshot({ path: 'screenshots/t38-mg3-mobile-packing.png' });

    await dialog.getByRole('button', { name: vi['minigame.skip'] }).tap();
    const menu = page.getByRole('dialog');
    await expect(menu).not.toHaveAccessibleName(vi['minigame.packing.title']);
    await expect(menu).toBeFocused();
    await expect(page.getByText(vi['questUi.accepted'])).toBeVisible();
    const saved = await stored(page, 'cuon-vo-cho-lop-hoc');
    expect(saved).toEqual({ accepted: true, bonus: undefined, claims: 0 });
  });
});

test('desktop: a too-tall spot is warned about before placing and earns no bonus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await startTrip(page);
  await openStop(page, 'yen-minh');
  await freezeClock(page);
  await openOffer(page, 'cuon-vo-cho-lop-hoc').click();
  await page.getByRole('button', { name: packName }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: vi['minigame.start'] }).click();
  await movePieceTo(page, 1);
  await page.keyboard.press('Space');

  const warning = page.getByTestId('packing-warning');
  const held = page.getByTestId('packing-held');
  await expect(held).toHaveAttribute('data-lands', 'true');
  await expect(warning).toHaveCount(0);
  // The pencil box goes on top of the two-wide stack: 3 + 2 cells would pass the rack top.
  await page.keyboard.press('ArrowRight');
  await expect(held).toHaveAttribute('data-column', '1');
  await expect(held).toHaveAttribute('data-lands', 'false');
  await expect(warning).toHaveText(vi['minigame.packing.tooHigh']);
  await expect(page.getByTestId('packing-ghost')).toHaveCount(0);
  await expectNoClippedPieces(page);
  await page.screenshot({ path: 'screenshots/t38-mg3-desktop-toohigh.png' });
  // Moving to free space clears the warning again.
  await page.keyboard.press('ArrowLeft');
  await expect(warning).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(warning).toBeVisible();
  await page.keyboard.press('Space');

  await expect(dialog).toContainText(vi['minigame.grade.low']);
  await expect(dialog).toContainText(vi['minigame.packing.acceptedPlain']);
  await expect(dialog).not.toContainText(vi['minigame.packing.reward'].replace('{amount}', ''));
  await dialog.getByRole('button', { name: vi['minigame.continue'] }).click();
  await expect(page.getByRole('dialog')).toBeFocused();
  const saved = await stored(page, 'cuon-vo-cho-lop-hoc');
  expect(saved.accepted).toBe(true);
  expect(saved.bonus).toBeUndefined();
});

test('desktop: a hidden tab freezes the round clock', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await startTrip(page);
  await openStop(page, 'yen-minh');
  await freezeClock(page);
  await openOffer(page, 'cuon-vo-cho-lop-hoc').click();
  await page.getByRole('button', { name: packName }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: vi['minigame.start'] }).click();
  const timer = page.locator('.minigame-timer span');
  await page.clock.runFor(2500);
  const before = await timer.innerText();
  expect(before).not.toBe(vi['minigame.timeLeft'].replace('{seconds}', '40'));

  const setVisibility = (state: 'hidden' | 'visible') =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: () => value === 'hidden',
      });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await setVisibility('hidden');
  await page.clock.runFor(60_000);
  await setVisibility('visible');
  await page.clock.runFor(100);
  await expect(dialog).toHaveAccessibleName(vi['minigame.packing.title']);
  await expect(page.getByTestId('packing-held')).toBeVisible();
  await expect(timer).toHaveText(before);
});
