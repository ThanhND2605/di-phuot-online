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
  // Chuyến ngẫu nhiên có thể gặp sương ở Mã Pí Lèng, thẻ sự kiện sẽ chen vào giữa bài thử.
  await page.goto('/?skipPrep=0&seed=1&weather=clear');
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

/** Cảnh 3D chỉ dựng sau vài nhịp đồng hồ, mà đồng hồ trong test đang đứng. */
async function letSceneBuild(page: Page) {
  for (let tick = 0; tick < 6; tick++) await page.clock.fastForward(50);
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
  // Ảnh trống vẫn có đúng cỡ và vẫn lưu được, nên phải nhìn vào chính tấm ảnh.
  const colours = await photo.locator('img').evaluate((node) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 800;
    const context = canvas.getContext('2d')!;
    context.drawImage(node as HTMLImageElement, 0, 0);
    const seen = new Set<string>();
    for (let x = 100; x < 1200; x += 50)
      for (let y = 60; y < 600; y += 40)
        seen.add(
          Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3), (c) => c >> 4).join(),
        );
    return seen.size;
  });
  expect(colours).toBeGreaterThan(12);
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

test('a lost 3D context costs the picture but not the chance to try again', async ({ page }) => {
  await openMaPiLeng(page);
  await freezeClock(page);
  const dialog = page.getByRole('dialog');
  const play = page.getByRole('button', { name: playName });
  await play.click();
  await dialog.getByRole('button', { name: vi['minigame.start'] }).click();
  await letSceneBuild(page);
  // three ghi data-engine khi đã dựng xong; mất WebGL sớm hơn là một lỗi khác, có test riêng.
  await expect(page.locator('.minigame-scene canvas')).toHaveAttribute('data-engine', /three/);
  await page.locator('.minigame-scene canvas').evaluate((node) => {
    const gl = (node as HTMLCanvasElement).getContext('webgl2')!;
    gl.getExtension('WEBGL_lose_context')!.loseContext();
  });
  let down: string | undefined;
  await rowToTheEnd(page, {
    hold: async (side) => {
      down = side === 'left' ? 'ArrowLeft' : 'ArrowRight';
      await page.keyboard.down(down);
    },
    release: async () => {
      if (down) await page.keyboard.up(down);
    },
  });
  await expect(dialog).toContainText(vi['minigame.grade.good']);
  await expect(dialog).toContainText(vi['minigame.boat.noShot']);
  await expect(dialog).not.toContainText(vi['minigame.boat.reward']);
  await expect(page.getByTestId('boat-photo')).toHaveCount(0);
  await dialog.getByRole('button', { name: vi['minigame.continue'] }).click();
  await expect(play).toBeVisible();
});

test('a browser that refuses a second 3D context still lets the round be played', async ({
  page,
}) => {
  await openMaPiLeng(page);
  await freezeClock(page);
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: playName }).click();
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await dialog.getByRole('button', { name: vi['minigame.start'] }).click();
  await letSceneBuild(page);
  await expect(dialog).toContainText(vi['minigame.sceneMissing']);
  const guide = page.getByTestId('boat-guide');
  const side = await guide.getAttribute('data-side');
  await page.keyboard.down(side === 'left' ? 'ArrowLeft' : 'ArrowRight');
  for (let step = 0; step < 12 && (await guide.getAttribute('data-side')) === side; step++)
    await page.clock.fastForward(150);
  await expect(guide).not.toHaveAttribute('data-side', side!);
  // Trình duyệt, three và React đều báo lỗi này ra console; ngoài nó ra không được có lỗi nào khác.
  const errors = consoleErrors.get(page)!;
  expect(errors.length).toBeGreaterThan(0);
  expect(errors.filter((text) => !text.includes('WebGL'))).toEqual([]);
  consoleErrors.set(page, []);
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

test.describe('phone on its side', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the clock, the scene and the steering all fit without scrolling', async ({ page }) => {
    await openMaPiLeng(page);
    await page.setViewportSize({ width: 844, height: 390 });
    await freezeClock(page);
    await page.getByRole('button', { name: playName }).tap();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: vi['minigame.start'] }).tap();
    for (const part of [
      dialog.getByRole('button', { name: vi['minigame.skip'] }),
      dialog.locator('.minigame-timer'),
      page.locator('.minigame-scene'),
      page.getByTestId('boat-guide'),
      dialog.getByRole('button', { name: vi['minigame.boat.steerLeft'] }),
      dialog.getByRole('button', { name: vi['minigame.boat.steerRight'] }),
    ])
      await expect(part).toBeInViewport({ ratio: 1 });
    await letSceneBuild(page);
    await expect(page.locator('.minigame-scene canvas')).toHaveAttribute('data-engine', /three/);
    await letSceneBuild(page);
    await page.screenshot({ path: 'screenshots/t38-mg9-landscape.png' });
  });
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
