import { expect, test, type Route } from '@playwright/test';
import { vi } from '../src/i18n/vi';

for (const width of [1280, 390]) {
  test(`music library and persistent playback at ${width}px`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 720 });
    await page.addInitScript(() => {
      HTMLMediaElement.prototype.play = function () {
        return Promise.resolve();
      };
      HTMLMediaElement.prototype.pause = function () {};
      // Prevent the browser from fetching/decoding fixture audio.
      HTMLMediaElement.prototype.load = function () {};
      Object.defineProperty(HTMLMediaElement.prototype, 'src', {
        get() {
          return '';
        },
        set() {},
        configurable: true,
      });
    });
    await page.route('https://*.api.radio-browser.info/**', (route) =>
      route.fulfill({
        json: [
          {
            stationuuid: 'safe',
            name: 'Mountain Lofi',
            url_resolved: 'https://stream.test/live',
            lastcheckok: 1,
            codec: 'MP3',
            votes: 10,
          },
          {
            stationuuid: 'unsafe',
            name: 'Unsafe Radio',
            url_resolved: 'http://stream.test/live',
            lastcheckok: 1,
            codec: 'MP3',
            votes: 10,
          },
        ],
      }),
    );
    await page.route('https://api.jamendo.com/**', (route) =>
      route.fulfill({
        json: {
          headers: { status: 'success', code: 0 },
          results: [],
        },
      }),
    );
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    await page.goto('/?km=0&difficulty=real&weather=clear&hour=12&seed=2&skipPrep=1');
    const world = page.locator('[data-ride-speed]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
    await page.keyboard.press('KeyM');
    const dialog = page.getByRole('dialog', { name: vi['music.title'] });
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await expect(dialog.getByRole('status')).toHaveText(vi['music.notConfigured']);
    await page.screenshot({ path: `screenshots/music-${width}-jamendo.png` });
    await page.getByRole('tab', { name: vi['music.radio'], exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Mountain Lofi' })).toBeVisible();
    await expect(dialog.getByText('Unsafe Radio')).toHaveCount(0);
    const search = dialog.getByRole('textbox');
    await search.focus();
    await page.keyboard.press('KeyM');
    await page.keyboard.type('wasd');
    const clock = await world.getAttribute('data-sim-clock-exact');
    await page.keyboard.down('KeyW');
    await expect
      .poll(() => world.getAttribute('data-sim-clock-exact'), { timeout: 15_000 })
      .not.toBe(clock);
    await expect.poll(async () => Number(await world.getAttribute('data-ride-speed'))).toBe(0);
    await page.keyboard.up('KeyW');
    await expect(dialog).toBeVisible();
    await expect(search).toHaveValue('mwasdw');
    await expect.poll(async () => Number(await world.getAttribute('data-ride-speed'))).toBe(0);
    await dialog.getByRole('button', { name: 'Mountain Lofi' }).click();
    const playing = page.getByTestId('music-playing');
    await expect(playing).toContainText('Mountain Lofi');
    await expect(
      playing.getByRole('button', { name: vi['music.pause'], exact: true }),
    ).toBeVisible();
    await expect(playing.getByRole('button', { name: vi['music.next'] })).toHaveCount(0);
    await search.fill('');
    await page.screenshot({ path: `screenshots/music-${width}-radio.png` });
    const failRadio = (route: Route) => route.fulfill({ status: 503, body: '' });
    await page.route('https://*.api.radio-browser.info/**', failRadio);
    await search.fill('unreachable');
    await search.press('Enter');
    await expect(dialog.getByRole('status')).toContainText(vi['music.network']);
    await page.unroute('https://*.api.radio-browser.info/**', failRadio);
    await dialog.getByRole('button', { name: vi['music.retry'], exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Mountain Lofi' })).toBeVisible();
    await playing.getByRole('button', { name: vi['music.pause'], exact: true }).click();
    await expect(
      playing.getByRole('button', { name: vi['music.play'], exact: true }),
    ).toBeVisible();
    await playing.getByRole('button', { name: vi['music.play'], exact: true }).click();
    await page.getByRole('tab', { name: vi['music.file'], exact: true }).click();
    await dialog.getByLabel(vi['music.choose']).setInputFiles({
      name: 'Mountain walk.wav',
      mimeType: 'audio/wav',
      buffer: Buffer.from(
        'RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x40\x1f\x00\x00\x40\x1f\x00\x00\x01\x00\x08\x00data\x00\x00\x00\x00',
        'binary',
      ),
    });
    await expect(playing).toContainText('Mountain walk.wav');
    await expect(playing.getByRole('slider', { name: vi['music.volume'] })).toBeVisible();
    await page.screenshot({ path: `screenshots/music-${width}-file.png` });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(
      playing.getByRole('button', { name: vi['music.pause'], exact: true }),
    ).toBeVisible();
    await expect(playing.getByRole('slider')).toHaveCount(0);
    const pill = await playing.boundingBox();
    const musicButton = await page
      .getByRole('button', { name: vi['music.entry'], exact: true })
      .boundingBox();
    expect(pill).not.toBeNull();
    expect(musicButton).not.toBeNull();
    console.info(`Music pill at ${width}px: ${JSON.stringify(pill)}`);
    expect(pill!.height).toBeLessThanOrEqual(64);
    expect(pill!.width).toBeLessThanOrEqual(300);
    // Keep the middle half of the riding view clear, including the bike.
    expect(pill!.x).toBeGreaterThanOrEqual(width * (width === 390 ? 0.65 : 0.75));
    expect(pill!.y).toBeGreaterThanOrEqual(musicButton!.y + musicButton!.height);
    expect(pill!.y - musicButton!.y - musicButton!.height).toBeLessThanOrEqual(12);
    await page.screenshot({ path: `screenshots/music-${width}-playing.png` });
    for (const selector of [
      '.hud-speed',
      '.hud-map',
      '.hud-credits',
      '.hud-resources',
      '.poi-prompts',
      '.hud-upcoming',
    ]) {
      const a = await playing.boundingBox();
      const b = await page.locator(selector).boundingBox();
      expect(
        a &&
          b &&
          a.x < b.x + b.width &&
          a.x + a.width > b.x &&
          a.y < b.y + b.height &&
          a.y + a.height > b.y,
      ).toBe(false);
    }
    await page.keyboard.press('KeyM');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('KeyM');
    await expect(dialog).toBeHidden();
    await page.keyboard.press('KeyP');
    await expect(world).toHaveAttribute('data-photo-mode', '1', { timeout: 15_000 });
    await expect(playing).toBeHidden();
    await page.keyboard.press('KeyM');
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: vi['photo.exit'], exact: true }).click();
    await expect(
      playing.getByRole('button', { name: vi['music.pause'], exact: true }),
    ).toBeVisible();
  });
}
