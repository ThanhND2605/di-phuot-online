import { expect, test, type Page } from '@playwright/test';
import { HERD_KEEPSAKE_ID } from '@phuot/content';
import { vi } from '../src/i18n/vi';
import { freezeClock } from './freeze-clock';

const storePath = '/src/state/game-store.ts';
const playName = new RegExp(vi['minigame.herd.play']);
const world = (page: Page) => page.locator('[data-sim-money]');
const value = async (page: Page, key: string) =>
  Number(await world(page).getAttribute(`data-sim-${key}`));

const consoleErrors = new Map<Page, string[]>();
test.beforeEach(async ({ page }) => {
  // Hai cảnh WebGL phần mềm cùng lúc: CI cần dư thời gian cho cả ván.
  test.setTimeout(240_000);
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
  await page.goto('/?event=dan-de-qua-duong');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });
  await expect(page.getByRole('dialog')).toContainText(vi['event.dan-de-qua-duong.title']);
  await page.evaluate(async (path) => {
    const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
    const { session } = useGameStore.getState()!;
    Object.assign(session.state, { hydration: 40 });
    session.setHudOverlay('map', true);
    session.setHudOverlay('map', false);
  }, storePath);
});
test.afterEach(async ({ page }) => {
  expect(consoleErrors.get(page)).toEqual([]);
  consoleErrors.delete(page);
});

/** Chơi chỉ bằng dòng gợi ý mà người chơi nhìn thấy, không đọc trạng thái bên trong. */
async function herdAll(
  page: Page,
  hands: {
    hold(side: 'left' | 'right'): Promise<void>;
    release(): Promise<void>;
    honk(): Promise<void>;
  },
  onStep?: (step: number) => Promise<void>,
) {
  const guide = page.getByTestId('herd-guide');
  let holding: string | null = null;
  for (let step = 0; step < 400; step++) {
    await onStep?.(step);
    if (!(await guide.isVisible())) return;
    const { side, running } = await guide.evaluate((node) => ({
      ...(node as HTMLElement).dataset,
    }));
    if (side === 'left' || side === 'right') {
      if (holding !== side) {
        if (holding) await hands.release();
        await hands.hold(side);
        holding = side;
      }
    } else {
      if (holding) await hands.release();
      holding = null;
      if (side === 'ahead' && running === 'false') await hands.honk();
    }
    await page.clock.fastForward(150);
  }
  throw new Error('The herding round never ended');
}

test('desktop: keyboard herding earns a drink, then the card closes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await freezeClock(page);
  await page.getByRole('button', { name: playName }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName(vi['minigame.herd.title']);
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('group', { name: vi['minigame.herd.title'] })).toBeFocused();
  await expect(page.getByTestId('herd-score')).toContainText('0/8');

  const keys = { left: 'ArrowLeft', right: 'KeyD' } as const;
  let down: string | undefined;
  await herdAll(
    page,
    {
      hold: async (side) => {
        down = keys[side];
        await page.keyboard.down(down);
      },
      release: async () => {
        if (down) await page.keyboard.up(down);
      },
      honk: () => page.keyboard.press('Space'),
    },
    async (step) => {
      if (step === 8 || step === 24)
        await page.screenshot({ path: `screenshots/t38-mg6-desktop-${step}.png` });
    },
  );
  const done = dialog.getByRole('button', { name: vi['minigame.continue'] });
  await expect(done).toBeFocused();
  await expect(dialog).toContainText(vi['minigame.grade.good']);
  await expect(dialog).toContainText(vi['minigame.herd.reward']);
  expect(await value(page, 'hydration')).toBeGreaterThan(50);
  await page.screenshot({ path: 'screenshots/t38-mg6-desktop-result.png' });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the bell can be worn from the cabinet', async ({ page }) => {
  await page.evaluate(
    ({ id }) =>
      localStorage.setItem('phuot-chibi:keepsakes:v1', JSON.stringify({ version: 1, ids: [id] })),
    { id: HERD_KEEPSAKE_ID },
  );
  await page.getByRole('button', { name: vi['event.dan-de-qua-duong.cho'] }).click();
  await page.keyboard.press('KeyJ');
  await page.getByRole('button', { name: vi['cabinet.title'], exact: true }).click();
  const card = page.getByTestId(`cabinet-${HERD_KEEPSAKE_ID}`);
  await expect(card).toContainText(vi['minigame.herd.keepsake']);
  await card.getByRole('button').click();
  await expect(page.locator('[data-world-ready]')).toHaveAttribute(
    'data-keepsakes',
    HERD_KEEPSAKE_ID,
  );
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'screenshots/t38-mg6-desktop-cabinet.png' });
});

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('easy mode: holding a button steers, letting go stops, skipping just waits', async ({
    page,
  }) => {
    await freezeClock(page);
    const hydration = await value(page, 'hydration');
    await page.getByRole('button', { name: playName }).tap();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) }).tap();
    await dialog.getByRole('button', { name: vi['minigame.start'] }).tap();
    const right = dialog.getByRole('button', { name: vi['minigame.herd.steerRight'] });
    const left = dialog.getByRole('button', { name: vi['minigame.herd.steerLeft'] });
    const honk = dialog.getByRole('button', { name: vi['minigame.herd.honk'] });
    for (const part of [left, honk, right]) await expect(part).toBeInViewport({ ratio: 1 });
    // Giữ mãi một bên thì xe tới mép: mọi con dê còn lại phải nằm bên trái hoặc ngay trước xe.
    await right.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true });
    for (let step = 0; step < 16; step++) await page.clock.fastForward(150);
    await right.dispatchEvent('pointerup', { pointerId: 1, isPrimary: true });
    await expect(page.getByTestId('herd-guide')).not.toHaveAttribute('data-side', 'right');
    await honk.tap();
    await page.clock.fastForward(300);
    await page.screenshot({ path: 'screenshots/t38-mg6-mobile-playing.png' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await dialog.getByRole('button', { name: vi['minigame.skip'] }).tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await value(page, 'hydration')).toBeLessThanOrEqual(hydration);
  });
});
