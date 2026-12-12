import { expect, test } from '@playwright/test';
import { vi } from '../src/i18n/vi';

const minimalStyle = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f2f1dc' } }],
};

for (const nickname of ['Minh', '<b>x</b>']) {
  test(
    'group big map safely labels ' + nickname + ' and removes departing friends',
    async ({ page: a, context }) => {
      test.setTimeout(180_000);
      await context.route('https://tiles.openfreemap.org/**', (route) =>
        route.fulfill({ json: minimalStyle }),
      );
      const b = await context.newPage();
      // km normally skips preparation; keep it open so the host can enter the lobby.
      await a.goto('/?net=local&weather=clear&skipPrep=0');
      await b.goto('/?net=local');
      for (const page of [a, b]) {
        await page.getByRole('button', { name: vi['group.entry'] }).click();
      }
      await a.getByLabel(vi['group.nickname']).fill(nickname);
      await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
      const code = (await a.getByTestId('room-code').textContent())!;
      await b.getByLabel(vi['group.nickname']).fill('Lan');
      await b.getByLabel(vi['group.code'], { exact: true }).fill(code);
      await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
      await expect(a.getByTestId('member-count')).toHaveText('2/10 người');
      await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
      for (const page of [a, b]) {
        await expect(page.getByTestId('group-banner')).toContainText(code);
        for (let step = 0; step < 3; step++) {
          await page.getByRole('button', { name: vi['prep.next'] + ' →', exact: true }).click();
        }
        await page.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
        await expect(page.locator('.prep-screen')).toBeHidden();
        await expect(page.locator('[data-world-ready]')).toHaveAttribute(
          'data-world-ready',
          'true',
          {
            timeout: 30_000,
          },
        );
      }

      await b.locator('.hud-menu-toggle').click();
      await b.getByRole('button', { name: vi['hud.bigMap'] + ' N', exact: true }).click();
      const map = b.getByTestId('big-map');
      await expect(map).toHaveAttribute('data-big-map-status', 'ready', { timeout: 30_000 });
      await expect(map.locator('.big-map-friend-name')).toHaveText(nickname);
      const geometry = await b.evaluate(() => {
        const marker = document.querySelector('.big-map-friend')!;
        const box = marker.getBoundingClientRect();
        const surface = document.querySelector('.big-map-surface')!.getBoundingClientRect();
        const name = marker.querySelector('.big-map-friend-name')!.getBoundingClientRect();
        const canvas = document.querySelector('.big-map-canvas canvas')!.getBoundingClientRect();
        return {
          text: marker.textContent,
          markup: marker.querySelector('img,b') !== null,
          inside:
            box.width > 0 &&
            box.height > 0 &&
            box.left >= surface.left &&
            box.top >= surface.top &&
            name.right <= surface.right &&
            box.bottom <= surface.bottom &&
            canvas.width > 200 &&
            canvas.height > 200,
        };
      });
      expect(geometry).toEqual({ text: nickname, markup: false, inside: true });
      if (nickname === 'Minh') await b.screenshot({ path: 'screenshots/t28-bigmap-desktop.png' });
      await b.keyboard.press('Escape');
      await expect(b.locator('.hud-menu-toggle')).toBeFocused();
      await expect(b.locator('[data-world-ready]')).toHaveAttribute('data-friends', '1');
      if (nickname === 'Minh') await b.screenshot({ path: 'screenshots/t28-nametag.png' });
      await b.keyboard.press('KeyN');
      await expect(map).toHaveAttribute('data-big-map-status', 'ready', { timeout: 30_000 });
      await a.close();
      await expect(map.locator('.big-map-friend')).toHaveCount(0, { timeout: 15_000 });
    },
  );
}

for (const mobile of [false, true]) {
  test(
    'big map keyboard, pins, focus and layout ' + (mobile ? 'mobile' : 'desktop'),
    async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(
        mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      );
      await page.route('https://tiles.openfreemap.org/**', (route) =>
        route.fulfill({ json: minimalStyle }),
      );
      await page.goto('/?km=0&weather=clear&skipPrep=1');
      await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
        timeout: 60_000,
      });
      const map = page.getByTestId('big-map');
      await expect(page.locator('.map-entry')).toHaveCount(0);
      await page.keyboard.press('KeyN');
      await expect(map).toHaveAttribute('data-big-map-status', 'ready', { timeout: 30_000 });
      await page.keyboard.press('KeyN');
      await expect(map).toHaveCount(0);
      await page.locator('.hud-menu-toggle').click();
      await page.getByRole('button', { name: vi['hud.settings'] }).click();
      await page.getByRole('checkbox', { name: vi['hud.bigMap'] }).check();
      await page.keyboard.press('Escape');
      await expect(page.locator('.map-entry kbd')).toHaveText('N');
      await page.reload();
      await expect(page.locator('.map-entry')).toBeVisible({ timeout: 60_000 });
      await page.locator('.map-entry').click();
      await expect(map).toHaveAttribute('data-big-map-status', 'ready', { timeout: 30_000 });
      const geometry = await page.evaluate(() => {
        const dialog = document.querySelector('[data-testid="big-map"]')!;
        const box = dialog.getBoundingClientRect();
        const close = dialog.querySelector('.big-map-close')!.getBoundingClientRect();
        return {
          width: box.width,
          height: box.height,
          x: box.x,
          y: box.y,
          closeWidth: close.width,
          closeHeight: close.height,
          overflow: document.documentElement.scrollWidth > innerWidth,
          focused: dialog.contains(document.activeElement),
        };
      });
      expect(geometry.closeWidth).toBeGreaterThanOrEqual(44);
      expect(geometry.closeHeight).toBeGreaterThanOrEqual(44);
      expect(geometry.overflow).toBe(false);
      expect(geometry.focused).toBe(true);
      if (mobile) {
        expect(geometry).toMatchObject({ width: 390, height: 844, x: 0, y: 0 });
        await page.screenshot({ path: 'screenshots/t28-bigmap-mobile.png' });
      }
      await page.keyboard.press('Shift+Tab');
      await expect
        .poll(() =>
          page.evaluate(() =>
            document.querySelector('[data-testid="big-map"]')?.contains(document.activeElement),
          ),
        )
        .toBe(true);
      await page.keyboard.press('Escape');
      await expect(page.locator('.map-entry')).toBeFocused();
      await expect(page.getByTestId('minimap-slot')).toHaveAttribute(
        'data-minimap-status',
        'ready',
      );
      // A new resize requests map resources after the big map releases its own protocol.
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      await page.keyboard.press('KeyN');
      await expect(map).toHaveAttribute('data-big-map-status', 'ready', { timeout: 30_000 });
      await map.getByRole('button', { name: vi['poi.close'] }).click();
      await expect(map).toHaveCount(0);
    },
  );
}

test('big map network failure retains dialog, credits and close', async ({ page }) => {
  test.setTimeout(90_000);
  await page.route('https://tiles.openfreemap.org/**', (route) => route.abort());
  await page.goto('/?km=0&skipPrep=1');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });
  await page.keyboard.press('KeyN');
  const map = page.getByTestId('big-map');
  await expect(map).toHaveAttribute('data-big-map-status', 'error', { timeout: 30_000 });
  await expect(map.getByRole('status')).toHaveText(vi['hud.mapError']);
  await expect(map.locator('ul')).toHaveCount(1);
  await expect(map.locator('footer')).toHaveText('© OpenStreetMap contributors');
  await map.getByRole('button', { name: vi['poi.close'] }).click();
  await expect(map).toHaveCount(0);
});

const rasterStyle = {
  ...minimalStyle,
  sources: {
    raster: {
      type: 'raster',
      tiles: ['https://tiles.openfreemap.org/big-map-tiles/{z}/{x}/{y}.png'],
      tileSize: 128,
    },
  },
  layers: [...minimalStyle.layers, { id: 'raster', type: 'raster', source: 'raster' }],
};
const rasterTile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP49PHOfwAJVwO/+/1FOwAAAABJRU5ErkJggg==',
  'base64',
);

test('big map canvas receives navigation while game shortcuts and driving stay isolated', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.route('https://tiles.openfreemap.org/styles/liberty', (route) =>
    route.fulfill({ json: rasterStyle }),
  );
  await page.route('https://tiles.openfreemap.org/big-map-tiles/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: rasterTile }),
  );
  await page.goto('/?km=0&weather=clear&skipPrep=1');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });
  await page.keyboard.press('KeyN');
  const map = page.getByTestId('big-map');
  await expect(map).toHaveAttribute('data-big-map-status', 'ready', { timeout: 30_000 });
  const canvas = map.locator('.maplibregl-canvas');
  await page.keyboard.press('Tab');
  await expect(canvas).toBeFocused();
  const snapshot = () =>
    page.evaluate(() => {
      const view = document.querySelector<HTMLElement>('.big-map-canvas')!;
      const world = document.querySelector<HTMLElement>('[data-ride-speed]')!;
      return {
        center: view.dataset.bigMapCenter,
        zoom: Number(view.dataset.bigMapZoom),
        ride: {
          km: world.dataset.rideKm,
          speed: world.dataset.rideSpeed,
          fuel: world.dataset.simFuel,
          clock: world.dataset.simClock,
          autopilot: world.dataset.autopilot,
        },
        panels: document.querySelectorAll('.photo-mode, .backpack-panel, .music-panel').length,
        dialogs: document.querySelectorAll('[role="dialog"]').length,
      };
    });
  const before = await snapshot();
  await page.keyboard.down('ArrowUp');
  try {
    await page.keyboard.press('ArrowRight');
    await expect
      .poll(async () => (await snapshot()).center, { timeout: 15_000 })
      .not.toBe(before.center);
    const panned = await snapshot();
    await page.keyboard.press('Shift+Equal');
    await expect
      .poll(async () => (await snapshot()).zoom, { timeout: 15_000 })
      .toBeGreaterThan(panned.zoom);
    for (const key of ['KeyB', 'KeyP', 'KeyM', 'KeyL', 'Enter']) await page.keyboard.press(key);
    const after = await snapshot();
    expect(after.ride).toEqual(before.ride);
    expect(after.panels).toBe(0);
    expect(after.dialogs).toBe(1);
    await expect(canvas).toBeFocused();
  } finally {
    await page.keyboard.up('ArrowUp');
  }
  await page.keyboard.press('Escape');
  await expect(map).toHaveCount(0);
  await page.keyboard.press('KeyN');
  await expect(map).toHaveAttribute('data-big-map-status', 'ready', { timeout: 30_000 });
  await canvas.focus();
  await page.keyboard.press('KeyN');
  await expect(map).toHaveCount(0);
});

test('big map reaches ready after a real raster tile fails before load', async ({ page }) => {
  test.setTimeout(120_000);
  let bigMapOpening = false;
  let failedTiles = 0;
  await page.route('https://tiles.openfreemap.org/styles/liberty', (route) =>
    route.fulfill({ json: rasterStyle }),
  );
  await page.route('https://tiles.openfreemap.org/big-map-tiles/**', (route) => {
    if (bigMapOpening && failedTiles === 0) {
      failedTiles++;
      return route.fulfill({ status: 500, contentType: 'text/plain', body: 'Tile unavailable' });
    }
    return route.fulfill({ contentType: 'image/png', body: rasterTile });
  });
  await page.goto('/?km=0&weather=clear&skipPrep=1');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });
  await expect(page.getByTestId('minimap-slot')).toHaveAttribute('data-minimap-status', 'ready', {
    timeout: 30_000,
  });
  bigMapOpening = true;
  await page.keyboard.press('KeyN');
  const map = page.getByTestId('big-map');
  await expect.poll(() => failedTiles, { timeout: 15_000 }).toBe(1);
  await expect(map).toHaveAttribute('data-big-map-status', 'ready', { timeout: 30_000 });
  await expect(map.locator('.hud-map-player')).toBeVisible();
  await expect(map.locator('.maplibregl-canvas')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(map).toHaveCount(0);
});
