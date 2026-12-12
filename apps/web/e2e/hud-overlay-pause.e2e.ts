import { expect, test } from '@playwright/test';
import { vi } from '../src/i18n/vi';

for (const overlay of ['menu', 'map'] as const) {
  test(`${overlay} freezes a moving rider and cancels autopilot until driving resumes`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    await page.goto('/?km=0&difficulty=phuot&weather=clear&hour=12&seed=2&skipPrep=1');
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 60_000,
    });
    // Keep measurements and keyboard timing in one browser task on slow software WebGL.
    const result = await page.evaluate(async (overlay) => {
      const world = document.querySelector<HTMLElement>('[data-ride-speed]');
      if (!world) throw new Error('Missing world telemetry');
      const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
      const key = (code: string, up = false) =>
        window.dispatchEvent(new KeyboardEvent(up ? 'keyup' : 'keydown', { code, bubbles: true }));
      const until = async (predicate: () => boolean) => {
        const deadline = performance.now() + 25_000;
        while (!predicate()) {
          if (performance.now() > deadline)
            throw new Error('Telemetry did not reach expected state');
          await wait(100);
        }
      };
      const read = () => ({
        km: Number(world.dataset.rideKm),
        speed: Number(world.dataset.rideSpeed),
        fuel: world.dataset.simFuel,
        stamina: world.dataset.simStamina,
        clock: world.dataset.simClock,
      });
      key('KeyW');
      await until(() => Number(world.dataset.rideSpeed) > 5);
      key('KeyW', true);
      key('KeyL');
      await until(() => world.dataset.autopilot === '1');
      const moving = read();
      if (overlay === 'menu') {
        const button = document.querySelector<HTMLButtonElement>('.hud-menu-toggle');
        if (!button) throw new Error('Missing menu button');
        button.click();
      } else key('KeyN');
      await until(() => world.dataset.autopilot === '0' && Number(world.dataset.rideSpeed) === 0);
      const stopped = read();
      key('KeyL');
      await wait(2200);
      const held = read();
      const reason = world.dataset.autopilotReason;
      const autopilot = world.dataset.autopilot;
      key('Escape');
      await until(() => !document.querySelector('.hud-menu-dialog, .big-map'));
      key('KeyW');
      await until(
        () => Number(world.dataset.rideKm) > held.km && Number(world.dataset.rideSpeed) > 0,
      );
      key('KeyW', true);
      return { moving, stopped, held, reason, autopilot, resumed: read() };
    }, overlay);
    expect(result.moving.speed).toBeGreaterThan(0);
    expect(result.stopped.speed).toBe(0);
    expect(result.held).toEqual(result.stopped);
    expect(result.reason).toBe('paused');
    expect(result.autopilot).toBe('0');
    expect(result.resumed.km).toBeGreaterThan(result.held.km);
  });
}

test('menu releases its pause before launching driving actions', async ({ page }) => {
  test.setTimeout(120_000);
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.goto('/?km=0&difficulty=phuot&weather=clear&seed=2&skipPrep=1');
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
  for (const code of ['B', 'P', 'L', 'N']) {
    await page.locator('.hud-menu-toggle').click();
    const action = page
      .locator('.hud-menu-action')
      .filter({ has: page.locator('kbd', { hasText: new RegExp(`^${code}$`) }) });
    await expect(action).toBeEnabled();
    await action.click();
    await expect(page.locator('.hud-menu-dialog')).toHaveCount(0);
    if (code === 'L') {
      await expect(world).toHaveAttribute('data-autopilot', '1');
      await page.keyboard.press('KeyL');
      await expect(world).toHaveAttribute('data-autopilot', '0');
    } else {
      const panel =
        code === 'B'
          ? page.getByRole('dialog', { name: vi['prep.bag'] })
          : page.locator(code === 'P' ? '.photo-mode' : '.big-map');
      await expect(panel).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(panel).toHaveCount(0);
    }
  }
});

test('music shortcut stays behind the menu and big map overlays', async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.goto('/?km=0&difficulty=phuot&weather=clear&hour=12&seed=2&skipPrep=1');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });
  const musicEntry = page.locator('.music-entry');
  const musicDialog = page.getByRole('dialog', { name: vi['music.title'] });
  const menu = page.getByRole('dialog', { name: vi['hud.menu'] });

  await page.locator('.hud-menu-toggle').click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('KeyM');
  await expect(musicEntry).toHaveAttribute('aria-expanded', 'false');
  await expect(musicDialog).toHaveCount(0);
  expect(await menu.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  await page.keyboard.press('KeyN');
  const bigMap = page.getByTestId('big-map');
  await expect(bigMap).toBeVisible();
  await page.keyboard.press('KeyM');
  await expect(musicEntry).toHaveAttribute('aria-expanded', 'false');
  await expect(musicDialog).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(bigMap).toHaveCount(0);

  await page.keyboard.press('KeyM');
  await expect(musicDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(musicDialog).toBeHidden();
});
