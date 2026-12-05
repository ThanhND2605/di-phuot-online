import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type * as Content from '@phuot/content';

async function ready(page: Page, query = '?km=0&weather=clear') {
  await page.goto(`/${query}`);
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  return world;
}
async function vector(world: Locator, key: string) {
  return (await world.getAttribute(key))!.split(',').map(Number);
}
async function cameraValid(world: Locator) {
  const camera = await vector(world, 'data-photo-camera');
  const anchor = await vector(world, 'data-photo-anchor');
  const ground = Number(await world.getAttribute('data-photo-ground'));
  expect(camera.every(Number.isFinite)).toBe(true);
  expect(Math.hypot(camera[0]! - anchor[0]!, camera[2]! - anchor[2]!)).toBeLessThanOrEqual(
    25.000001,
  );
  expect(camera[1]!).toBeGreaterThanOrEqual(ground + 0.8 - 0.000001);
}

test('photo freezes riding, flies within terrain limits, poses and resumes', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const world = await ready(page);
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => Number(await world.getAttribute('data-ride-speed')), { timeout: 30_000 })
    .toBeGreaterThan(5);
  await page.keyboard.press('KeyP');
  await page.keyboard.up('KeyW');
  await expect(world).toHaveAttribute('data-photo-mode', '1');
  await page.waitForTimeout(1100);
  const km = await page.getByTestId('km').textContent();
  const clock = await world.getAttribute('data-sim-clock-exact');
  const speed = await world.getAttribute('data-ride-speed');
  const start = await world.getAttribute('data-photo-camera');
  for (const key of ['KeyW', 'KeyD', 'KeyE']) await page.keyboard.down(key);
  await page.waitForTimeout(2200);
  await expect.poll(() => world.getAttribute('data-photo-camera')).not.toBe(start);
  await expect(page.getByTestId('km')).toHaveText(km!);
  await expect(world).toHaveAttribute('data-sim-clock-exact', clock!);
  await expect(world).toHaveAttribute('data-ride-speed', speed!);
  await cameraValid(world);
  // Outcome-based waiting also exercises the radius clamp on slow software renderers.
  await expect
    .poll(
      async () => {
        await cameraValid(world);
        const c = await vector(world, 'data-photo-camera');
        const a = await vector(world, 'data-photo-anchor');
        return Math.hypot(c[0]! - a[0]!, c[2]! - a[2]!);
      },
      { timeout: 40_000 },
    )
    .toBeGreaterThan(24.9);
  for (const key of ['KeyW', 'KeyD', 'KeyE']) await page.keyboard.up(key);
  await page.keyboard.down('KeyQ');
  await expect
    .poll(
      async () => {
        await cameraValid(world);
        const c = await vector(world, 'data-photo-camera');
        return c[1]! - Number(await world.getAttribute('data-photo-ground'));
      },
      { timeout: 40_000 },
    )
    .toBeLessThan(0.81);
  await page.keyboard.up('KeyQ');
  const canvas = page.locator('canvas[data-engine]');
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Missing canvas');
  const beforeDrag = await canvas.screenshot();
  await page.mouse.move(bounds.x + 100, bounds.y + 100);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 240, bounds.y + 130, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  expect((await canvas.screenshot()).equals(beforeDrag)).toBe(false);
  await page.keyboard.press('Digit2');
  await expect(world).toHaveAttribute('data-photo-pose', 'vay-tay');
  await expect(world).toHaveAttribute('data-photo-rider', 'standing');
  expect((await vector(world, 'data-photo-rider-offset'))[0]).toBeCloseTo(0.9);
  await page.keyboard.press('KeyP');
  await expect(world).toHaveAttribute('data-photo-mode', '0');
  await page.keyboard.press('KeyP');
  await expect(world).toHaveAttribute('data-photo-mode', '1');
  for (const [key, pose] of [
    ['Digit3', 'chu-v'],
    ['Digit4', 'dang-tay'],
    ['Digit1', 'ngoi-xe'],
  ]) {
    await page.keyboard.press(key!);
    await expect(world).toHaveAttribute('data-photo-pose', pose!);
  }
  await page.keyboard.press('Escape');
  await expect(world).toHaveAttribute('data-photo-mode', '0');
  await expect(world).toHaveAttribute('data-photo-pose', 'ngoi-xe');
  await expect(world).toHaveAttribute('data-photo-rider', 'mounted');
  expect((await vector(world, 'data-photo-rider-offset'))[0]).toBe(0);
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => Number(await page.getByTestId('km').textContent()), { timeout: 30_000 })
    .toBeGreaterThan(Number(km));
  await page.keyboard.up('KeyW');
  expect(errors).toEqual([]);
});

for (const screen of ['preparing', 'backpack', 'menu', 'event']) {
  test(`photo cannot enter during ${screen}`, async ({ page }) => {
    test.setTimeout(60_000);
    let world = await ready(
      page,
      screen === 'preparing' ? '?skipPrep=0' : screen === 'event' ? '?event=corn-seller' : '?km=0',
    );
    if (screen === 'backpack') {
      await page.locator('.backpack-toggle').click();
      await expect(page.getByRole('dialog')).toBeVisible();
    }
    if (screen === 'menu') {
      const km = await page.evaluate(
        async (path) => {
          const c: typeof Content = await import(path);
          return c.haGiangRoute.stops[0]!.distM / 1000;
        },
        `/@fs${decodeURIComponent(new URL('../../../packages/content/src/index.ts', import.meta.url).pathname)}`,
      );
      world = await ready(page, `?km=${km}&weather=clear`);
      await page.keyboard.press('KeyE');
      await expect(page.getByRole('dialog')).toBeVisible();
    }
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(500);
    await expect(world).toHaveAttribute('data-photo-mode', '0');
  });
}

test('photo shortcuts ignore focused editable controls', async ({ page }) => {
  const world = await ready(page);
  for (const tag of ['input', 'textarea', 'select']) {
    await page.evaluate((name) => {
      const element = document.createElement(name);
      element.id = 'photo-focus-check';
      document.body.append(element);
      element.focus();
    }, tag);
    await page.keyboard.press('KeyP');
    await expect(world).toHaveAttribute('data-photo-mode', '0');
    await page.locator('#photo-focus-check').evaluate((element) => element.remove());
  }
});

test('photo mode keeps Space and Enter activation on focused controls', async ({ page }) => {
  // World loading alone may use 30 s on CI; the full-size capture still has to render after it.
  test.setTimeout(90_000);
  const world = await ready(page);
  const downloads: string[] = [];
  page.on('download', (download) => downloads.push(download.suggestedFilename()));
  await page.getByRole('button', { name: '📸 Chụp ảnh (P)', exact: true }).click();
  await expect(world).toHaveAttribute('data-photo-mode', '1');

  const album = page.getByRole('button', { name: /^Album/ });
  await page.getByRole('button', { name: 'Chụp ảnh', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(album).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(downloads).toEqual([]);
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  const filter = page.getByRole('group', { name: 'Filter' }).getByRole('button').nth(1);
  await expect(filter).toBeVisible();
  await page.getByRole('group', { name: 'Dáng' }).getByRole('button').last().focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(filter).toBeFocused();
  await page.keyboard.press('Space');
  await expect(filter).toHaveAttribute('aria-pressed', 'true');
  expect(downloads).toEqual([]);

  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  const capture = page.waitForEvent('download');
  await page.keyboard.press('Space');
  expect((await capture).suggestedFilename()).toMatch(/^phuot-chibi-.+\.png$/);
});

test('front oblique portraits show all standing poses from content', async ({ page }) => {
  test.setTimeout(120_000);
  const world = await ready(page, '?km=10&weather=clear');
  await page.keyboard.press('KeyP');
  await expect(world).toHaveAttribute('data-photo-mode', '1');
  const poses = await page.evaluate(
    async (path) => {
      const content: typeof Content = await import(path);
      return content.photoOptions.poses;
    },
    `/@fs${decodeURIComponent(new URL('../../../packages/content/src/index.ts', import.meta.url).pathname)}`,
  );
  await expect(world).toHaveAttribute(
    'data-photo-pose',
    poses.find((pose) => pose.stance === 'mounted')!.id,
  );
  const start = await vector(world, 'data-photo-camera');
  await page.keyboard.down('KeyW');
  await expect
    .poll(
      async () => {
        const current = await vector(world, 'data-photo-camera');
        return Math.hypot(current[0]! - start[0]!, current[2]! - start[2]!);
      },
      { timeout: 40_000, intervals: [100] },
    )
    .toBeGreaterThan(10);
  await page.keyboard.up('KeyW');
  const sideways = await vector(world, 'data-photo-camera');
  await page.keyboard.down('KeyD');
  await expect
    .poll(
      async () => {
        const current = await vector(world, 'data-photo-camera');
        return Math.hypot(current[0]! - sideways[0]!, current[2]! - sideways[2]!);
      },
      { timeout: 20_000, intervals: [100] },
    )
    .toBeGreaterThan(2);
  await page.keyboard.up('KeyD');
  const camera = await vector(world, 'data-photo-camera');
  const anchor = await vector(world, 'data-photo-anchor');
  const heading = (Number(await world.getAttribute('data-ride-heading')) * Math.PI) / 180;
  const dx = anchor[0]! + 0.9 * Math.cos(heading) - camera[0]!;
  const dz = anchor[2]! + 0.9 * Math.sin(heading) - camera[2]!;
  const targetYaw = Math.atan2(-dx, -dz);
  const targetPitch = Math.atan2(anchor[1]! + 1.2 - camera[1]!, Math.hypot(dx, dz));
  const yaw = Number(await world.getAttribute('data-photo-yaw'));
  const pitch = Number(await world.getAttribute('data-photo-pitch'));
  const deltaYaw = Math.atan2(Math.sin(targetYaw - yaw), Math.cos(targetYaw - yaw));
  expect(Math.abs(deltaYaw)).toBeGreaterThan(2.3);
  const bounds = await page.locator('canvas[data-engine]').boundingBox();
  if (!bounds) throw new Error('Missing canvas');
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height * 0.65;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - deltaYaw / 0.006, y - (targetPitch - pitch) / 0.006, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () => Number(await world.getAttribute('data-photo-yaw')))
    .toBeCloseTo(targetYaw, 1);
  for (const [index, pose] of poses.entries()) {
    await page.keyboard.press(`Digit${index + 1}`);
    await expect(world).toHaveAttribute('data-photo-pose', pose.id);
    await expect(world).toHaveAttribute('data-photo-rider', pose.stance);
    if (pose.stance === 'standing') {
      await page.screenshot({ path: `screenshots/photo-pose-${pose.id}.png` });
    }
  }
  const selected = await world.getAttribute('data-photo-pose');
  await page.evaluate(async (path) => {
    const store: typeof import('../src/state/game-store') = await import(path);
    store.useGameStore.getState()!.session.setPhotoPose('unknown-pose');
  }, '/src/state/game-store.ts');
  await expect(world).toHaveAttribute('data-photo-pose', selected!);
  const writesWhileIdle = await world.evaluate(
    (element) =>
      new Promise<number>((resolve) => {
        let writes = 0;
        const observer = new MutationObserver((records) => {
          writes += records.filter((record) =>
            record.attributeName?.startsWith('data-photo-'),
          ).length;
        });
        observer.observe(element, { attributes: true });
        window.setTimeout(() => {
          observer.disconnect();
          resolve(writes);
        }, 600);
      }),
  );
  expect(writesWhileIdle).toBe(0);
});

test('photo UI captures, previews, persists and manages the album', async ({ page }) => {
  // Two world loads plus capture and album steps; CI software rendering runs at 1–2 FPS.
  test.setTimeout(240_000);
  const world = await ready(page, '?km=10&weather=clear');
  const canvas = page.locator('canvas[data-engine]');
  const originalFilter = await canvas.evaluate((element) => element.style.filter);
  await page.getByRole('button', { name: '📸 Chụp ảnh (P)', exact: true }).click();
  await expect(world).toHaveAttribute('data-photo-mode', '1');
  await expect(page.getByRole('heading', { name: 'Góc ảnh chuyến đi' })).toBeVisible();
  await expect(page.getByTestId('hud-speed')).toBeHidden();
  await expect(page.getByTestId('hud-clock')).toBeHidden();
  await page.getByRole('button', { name: '2 Vẫy tay' }).click();
  await expect(world).toHaveAttribute('data-photo-pose', 'vay-tay');
  await page.getByRole('button', { name: 'Nắng ấm', exact: true }).click();
  await expect
    .poll(() => canvas.evaluate((element) => element.style.filter))
    .toBe('sepia(0.25) saturate(1.25) brightness(1.05)');
  await page.getByRole('button', { name: 'Polaroid', exact: true }).click();
  await page.screenshot({ path: 'screenshots/photo-ui.png' });
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Chụp ảnh', exact: true }).click();
  expect((await downloading).suggestedFilename()).toMatch(/^phuot-chibi-.+-\d{8}-\d{4}\.png$/);
  await expect(page.getByTestId('photo-count')).toHaveText('1');
  await expect(page.getByRole('status').filter({ hasText: 'Đã lưu vào album' })).toBeVisible();
  await page.getByRole('button', { name: 'Album 1', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('img')).toHaveCount(1);
  await page.screenshot({ path: 'screenshots/photo-album.png' });
  await dialog.getByRole('img').click();
  await expect(dialog.locator('.photo-card-large')).toHaveCount(1);
  const redownload = page.waitForEvent('download');
  await dialog.getByRole('link', { name: 'Tải lại PNG' }).click();
  expect((await redownload).suggestedFilename()).toMatch(/\.png$/);
  const camera = await world.getAttribute('data-photo-camera');
  for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Digit3', 'KeyP'])
    await page.keyboard.press(key);
  await expect(world).toHaveAttribute('data-photo-camera', camera!);
  await expect(world).toHaveAttribute('data-photo-pose', 'vay-tay');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(world).toHaveAttribute('data-photo-mode', '1');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: 'screenshots/photo-ui-mobile.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.keyboard.press('Escape');
  await expect(world).toHaveAttribute('data-photo-mode', '0');
  await expect.poll(() => canvas.evaluate((element) => element.style.filter)).toBe(originalFilter);
  await page.reload();
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await page.getByRole('button', { name: '📸 Chụp ảnh (P)', exact: true }).click();
  await expect(page.getByTestId('photo-count')).toHaveText('1');
  await page.getByRole('button', { name: 'Album 1', exact: true }).click();
  await expect(dialog.getByRole('img')).toHaveCount(1);
  page.once('dialog', (confirmation) => confirmation.dismiss());
  await dialog.getByRole('button', { name: 'Xoá ảnh' }).click();
  await expect(dialog.getByRole('img')).toHaveCount(1);
  page.once('dialog', (confirmation) => confirmation.accept());
  await dialog.getByRole('button', { name: 'Xoá ảnh' }).click();
  await expect(dialog.getByRole('img')).toHaveCount(0);
  await expect(dialog).toContainText('Album còn trống');
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Đóng' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('photo-count')).toHaveText('0');
  await expect(world).toHaveAttribute('data-photo-mode', '1');
  await page.keyboard.press('Escape');
  await expect(world).toHaveAttribute('data-photo-mode', '0');
});
