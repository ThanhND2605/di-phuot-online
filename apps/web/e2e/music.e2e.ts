import { expect, test, type Route } from '@playwright/test';
import { vi } from '../src/i18n/vi';

for (const width of [1280, 390]) {
  test(`music library and persistent playback at ${width}px`, async ({ page }) => {
    // Paste steps now press each row's play button; CI at 1-2 FPS needs more than 180 s.
    test.setTimeout(300_000);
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
    await page.route('https://*.api.radio-browser.info/**', (route) => {
      const url = new URL(route.request().url());
      expect(url.searchParams.get('countrycode')).toBe('VN');
      expect(url.searchParams.get('is_https')).toBe('true');
      return route.fulfill({
        json: [
          {
            stationuuid: 'safe',
            name: 'VOV Việt Nam',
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
      });
    });
    await page.route('https://www.youtube.com/iframe_api', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `
        window.YT = { Player: class {
          constructor(element, options) {
            this.options = options;
            this.frame = document.createElement('iframe');
            this.frame.width = '200'; this.frame.height = '200';
            this.frame.title = 'YouTube';
            element.replaceWith(this.frame);
            setTimeout(() => { options.events.onReady(); }, 0);
          }
          playVideo() { this.options.events.onStateChange({ data: 1 }); }
          pauseVideo() { this.options.events.onStateChange({ data: 2 }); }
          nextVideo() {}
          previousVideo() {}
          setVolume() {}
          getVideoData() { return { title: 'Bài thử' }; }
          destroy() { this.frame.remove(); }
        }};
        window.onYouTubeIframeAPIReady();
      `,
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
    await expect(dialog.getByRole('tab')).toHaveCount(2);
    await expect(dialog.getByRole('button', { name: 'VOV Việt Nam' })).toBeVisible();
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
    await dialog.getByRole('button', { name: 'VOV Việt Nam' }).click();
    const playing = page.getByTestId('music-playing');
    await expect(playing).toContainText('VOV Việt Nam');
    await expect(
      playing.getByRole('button', { name: vi['music.pause'], exact: true }),
    ).toBeVisible();
    await expect(playing.getByRole('button')).toHaveCount(1);
    await search.fill('');
    await page.screenshot({ path: `screenshots/music-${width}-radio.png` });
    const failRadio = (route: Route) => route.fulfill({ status: 503, body: '' });
    await page.route('https://*.api.radio-browser.info/**', failRadio);
    await search.fill('unreachable');
    await search.press('Enter');
    await expect(dialog.getByRole('status')).toContainText(vi['music.network']);
    await page.unroute('https://*.api.radio-browser.info/**', failRadio);
    await dialog.getByRole('button', { name: vi['music.retry'], exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'VOV Việt Nam' })).toBeVisible();
    await playing.getByRole('button', { name: vi['music.pause'], exact: true }).click();
    await expect(
      playing.getByRole('button', { name: vi['music.play'], exact: true }),
    ).toBeVisible();
    await playing.getByRole('button', { name: vi['music.play'], exact: true }).click();
    await expect(playing.getByRole('slider', { name: vi['music.volume'] })).toBeVisible();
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

    await page.keyboard.press('KeyM');
    await dialog.getByRole('tab', { name: vi['music.youtube'], exact: true }).click();
    const link = dialog.getByRole('textbox', { name: vi['music.youtubeHint'] });
    const frame = page.locator('.youtube-frame');
    const queueRows = dialog.locator('.music-queue > li');
    const radioPlaying = await playing.textContent();
    await link.fill('https://www.youtube.com/watch?v=bad');
    await link.press('Enter');
    await expect(dialog.getByRole('alert')).toHaveText(vi['music.invalidLink']);
    await expect(frame).toBeHidden();
    await link.fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await link.press('Enter');
    await expect(queueRows).toHaveCount(1);
    await expect(queueRows.last()).toHaveAttribute('data-track-id', 'youtube:dQw4w9WgXcQ:');
    await expect(playing).toContainText(radioPlaying ?? 'VOV Việt Nam');
    await queueRows.last().locator('.music-song-play').click();
    await expect(frame).toBeVisible();
    await expect(playing).toContainText('Bài thử');
    await expect(playing.getByRole('button', { name: vi['music.next'] })).toHaveCount(0);
    const video = await frame.locator('iframe').boundingBox();
    expect(video!.width).toBeGreaterThanOrEqual(200);
    expect(video!.height).toBeGreaterThanOrEqual(200);
    const box = await frame.boundingBox();
    expect(width - box!.x - box!.width).toBeLessThanOrEqual(24);
    expect(box!.y).toBeLessThanOrEqual(140);
    for (const selector of ['.hud-clock', '.backpack-toggle', '.photo-entry', '.music-panel']) {
      const other = await page.locator(selector).boundingBox();
      expect(
        box!.x < other!.x + other!.width &&
          box!.x + box!.width > other!.x &&
          box!.y < other!.y + other!.height &&
          box!.y + box!.height > other!.y,
      ).toBe(false);
    }
    await page.screenshot({ path: `screenshots/music-${width}-youtube-open.png` });
    await dialog.getByRole('tab', { name: vi['music.youtube'], exact: true }).focus();
    await page.keyboard.press('KeyM');
    await expect(dialog).toBeHidden();
    await expect(frame).toBeVisible();
    await page.screenshot({ path: `screenshots/music-${width}-youtube-closed.png` });
    await frame.getByRole('button', { name: vi['music.stop'] }).click();
    await expect(frame).toBeHidden();
    await page.keyboard.press('KeyM');
    await dialog.getByRole('tab', { name: vi['music.youtube'], exact: true }).click();
    const current = queueRows.locator('[aria-current="true"]');
    const currentTrack =
      (await current.count()) > 0
        ? await current.locator('xpath=..').getAttribute('data-track-id')
        : null;
    const queueCount = await queueRows.count();
    await link.fill('https://www.youtube.com/playlist?list=PL1234567890');
    await link.press('Enter');
    await expect(queueRows).not.toHaveCount(queueCount);
    await expect(queueRows.last()).toHaveAttribute('data-track-id', 'youtube::PL1234567890');
    if (currentTrack === null) {
      await expect(frame).toBeHidden();
    } else {
      await expect(
        queueRows.locator(`[data-track-id="${currentTrack}"] [aria-current="true"]`),
      ).toBeVisible();
    }
    await queueRows.last().locator('.music-song-play').click();
    await expect(playing).toContainText('Bài thử');
    await expect(playing.getByRole('button', { name: vi['music.next'] })).toBeVisible();
    await dialog.getByRole('tab', { name: vi['music.radio'], exact: true }).click();
    await dialog.getByRole('button', { name: 'VOV Việt Nam' }).click();
    await expect(frame).toBeHidden();
    await expect(playing).toContainText('VOV Việt Nam');
  });
}

for (const width of [1280, 390]) {
  test(`YouTube playlist controls and search at ${width}px`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 720 });
    await page.route('https://www.youtube.com/iframe_api', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `
        window.YT = { Player: class {
          constructor(element, options) {
            this.options = options;
            this.videoId = options.videoId;
            this.frame = document.createElement('iframe');
            this.frame.width = '200'; this.frame.height = '200';
            this.frame.title = 'YouTube';
            element.replaceWith(this.frame);
            setTimeout(() => { options.events.onReady(); }, 0);
          }
          playVideo() { this.options.events.onStateChange({ data: 1 }); }
          loadVideoById(id) { this.videoId = id; this.options.events.onStateChange({ data: -1 }); this.playVideo(); }
          pauseVideo() { this.options.events.onStateChange({ data: 2 }); }
          nextVideo() {}
          previousVideo() {}
          setVolume() {}
          getVideoData() { return { title: 'Bài thử', video_id: this.videoId }; }
          destroy() { this.frame.remove(); }
        }};
        window.onYouTubeIframeAPIReady();
      `,
      }),
    );

    await page.route('https://*.api.radio-browser.info/**', (route) => route.fulfill({ json: [] }));
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    await page.goto('/?km=0&difficulty=real&weather=clear&hour=12&seed=2&skipPrep=1');
    await expect(page.locator('[data-ride-speed]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 60_000,
    });
    await page.keyboard.press('KeyM');
    const dialog = page.getByRole('dialog', { name: vi['music.title'] });
    await dialog.getByRole('tab', { name: vi['music.youtube'], exact: true }).click();
    const input = dialog.getByRole('textbox', { name: vi['music.youtubeHint'] });
    await input.fill('https://www.youtube.com/watch?v=bad');
    await input.press('Enter');
    await expect(dialog.getByRole('alert')).toHaveText(vi['music.invalidLink']);
    await expect(dialog.getByRole('status')).toHaveCount(0);
    await expect(dialog.locator('.music-queue > li')).toHaveCount(0);
    await input.fill('Nhạc đường xa');
    await input.press('Enter');
    await expect(dialog.getByRole('status')).toContainText(vi['music.searchDisabled']);
    await dialog.getByRole('button', { name: vi['music.clearResults'] }).click();
    const ids = ['dQw4w9WgXcQ', 'jNQXAC9IVRw', '9bZkp7q19f0'];
    const rows = dialog.locator('.music-queue > li');
    const playing = page.getByTestId('music-playing');
    for (const id of ids) {
      const active = rows.locator('[aria-current="true"]');
      const activeBefore =
        (await active.count()) > 0
          ? await active.locator('xpath=..').getAttribute('data-track-id')
          : null;
      await input.fill(`https://www.youtube.com/watch?v=${id}`);
      await input.press('Enter');
      await expect(rows.last()).toHaveAttribute('data-track-id', `youtube:${id}:`);
      if (activeBefore === null) {
        await expect(playing).toHaveCount(0);
      } else {
        await expect(
          dialog.locator(
            `.music-queue > li[data-track-id="${activeBefore}"] [aria-current="true"]`,
          ),
        ).toBeVisible();
      }
      await rows.last().locator('.music-song-play').click();
      await expect(
        dialog.getByRole('button', { name: vi['music.pause'], exact: true }),
      ).toBeVisible();
    }
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(2).locator('[aria-current="true"]')).toBeVisible();
    const order = () =>
      rows.evaluateAll((elements) =>
        elements.map((element) => element.getAttribute('data-track-id')),
      );
    const original = ids.map((id) => `youtube:${id}:`);
    await expect.poll(order).toEqual(original);
    await rows.nth(1).getByRole('button', { name: vi['music.moveUp'], exact: true }).click();
    await expect.poll(order).toEqual([original[1], original[0], original[2]]);
    const repeat = dialog.getByRole('button', { name: vi['music.repeat'], exact: true });
    await expect(repeat).toHaveAttribute('aria-pressed', 'false');
    await repeat.click();
    await expect(repeat).toHaveAttribute('aria-pressed', 'true');
    await repeat.click();
    await expect(repeat).toHaveAttribute('aria-pressed', 'false');
    await repeat.hover();
    await expect(repeat.getByRole('tooltip')).toBeVisible();
    await expect(repeat.getByRole('tooltip')).toHaveText(vi['music.repeat']);
    await dialog.getByRole('button', { name: vi['music.shuffle'], exact: true }).click();
    await expect(rows.first()).toHaveAttribute('data-track-id', original[2]!);
    const beforeDrag = await order();
    await rows.first().dragTo(rows.last());
    await expect.poll(order).toEqual([beforeDrag[1], beforeDrag[2], beforeDrag[0]]);
    await input.focus();
    await page.keyboard.press('Tab');
    const searchButton = dialog.getByRole('button', { name: vi['music.search'], exact: true });
    await expect(searchButton).toBeFocused();
    await expect(searchButton.getByRole('tooltip')).toBeVisible();
    await expect(searchButton.getByRole('tooltip')).toHaveText(vi['music.search']);
    await expect(
      rows.first().getByRole('button', { name: vi['music.moveUp'], exact: true }),
    ).toBeDisabled();
    await expect(
      rows.last().getByRole('button', { name: vi['music.moveDown'], exact: true }),
    ).toBeDisabled();
    await input.fill('');
    await input.focus();
    await page.screenshot({
      path: `screenshots/music-youtube-${width === 390 ? 'mobile' : 'desktop'}.png`,
    });
    await rows.nth(1).getByRole('button', { name: vi['music.remove'], exact: true }).click();
    await expect(rows).toHaveCount(2);
    const saved = await order();
    await page.reload();
    await expect(page.locator('[data-ride-speed]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 60_000,
    });
    await expect(page.locator('.youtube-frame')).toBeHidden();
    await expect(page.getByTestId('music-playing')).toHaveCount(0);
    await page.keyboard.press('KeyM');
    await dialog.getByRole('tab', { name: vi['music.youtube'], exact: true }).click();
    await expect.poll(order).toEqual(saved);
  });
}
