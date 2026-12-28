import { expect, test, type Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';

const prompts = (page: Page) => page.locator('.poi-prompts button');

async function ride(page: Page, query = '') {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.goto(`/?km=0${query}`);
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 90_000,
  });
  await expect(prompts(page).first()).toBeVisible({ timeout: 30_000 });
}

/** Bật một đài giả: thẻ "đang phát" là thứ chiếm chỗ nhiều nhất cạnh hàng nút tròn. */
async function mockRadio(page: Page) {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () => Promise.resolve();
    HTMLMediaElement.prototype.pause = () => {};
    HTMLMediaElement.prototype.load = () => {};
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      get: () => '',
      set: () => {},
      configurable: true,
    });
  });
  await page.route('https://*.api.radio-browser.info/**', (route) =>
    route.fulfill({
      json: [
        {
          stationuuid: 'radio',
          name: 'VOV Giao thông Hà Nội',
          url_resolved: 'https://stream.test/live',
          lastcheckok: 1,
          codec: 'MP3',
          votes: 10,
        },
      ],
    }),
  );
}
async function playRadio(page: Page) {
  await page.locator('.music-entry').tap();
  const dialog = page.getByRole('dialog', { name: vi['music.title'] });
  await dialog.getByRole('button', { name: 'VOV Giao thông Hà Nội' }).tap();
  await expect(page.getByTestId('music-playing')).toContainText('VOV');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('.music-playing-compact')).toBeVisible();
}
/** Những cặp đang đè lên nhau trong các khối nổi quanh người lái, và khối che đầu người lái. */
async function collisions(page: Page) {
  return page.evaluate(() => {
    const boxes = [
      '.music-playing-compact',
      '.group-photo-entry',
      '.hud-credits',
      '.poi-prompts button',
      '.hud-pinbar > .hud-pin',
      '.hud-upcoming',
      '.hud-clock',
    ].flatMap((selector) =>
      Array.from(document.querySelectorAll(selector))
        .filter((node) => node.checkVisibility())
        .map((node) => ({ selector, box: node.getBoundingClientRect() })),
    );
    const head = {
      selector: 'head',
      box: new DOMRect(innerWidth * 0.45, innerHeight * 0.45, innerWidth * 0.1, innerHeight * 0.2),
    };
    const all = [...boxes, head];
    return all.flatMap((a, index) =>
      all
        .slice(index + 1)
        .filter(
          (b) =>
            a.box.left < b.box.right - 1 &&
            a.box.right > b.box.left + 1 &&
            a.box.top < b.box.bottom - 1 &&
            a.box.bottom > b.box.top + 1,
        )
        .map((b) => `${a.selector} × ${b.selector}`),
    );
  });
}

/** Các nút ghé phải nằm trọn ở mép dưới, đủ to để chạm và không đè lên thứ khác. */
async function layout(page: Page) {
  return page.evaluate(() => {
    const seen = (selector: string) =>
      Array.from(document.querySelectorAll(selector)).filter((node) => node.checkVisibility());
    const buttons = seen('.poi-prompts button').map((node) => node.getBoundingClientRect());
    const others = seen(
      '.hud-speed, .hud-gauge, [data-testid="hud-money"], .hud-map, .hud-clock, .hud-pinbar, .hud-upcoming, .hud-footer > *',
    );
    // Máy quay luôn đặt người lái ở giữa theo chiều ngang, đầu cao hơn 60% màn hình.
    const head = {
      left: innerWidth * 0.45,
      right: innerWidth * 0.55,
      top: innerHeight * 0.45,
      bottom: innerHeight * 0.6,
    };
    const hits = (a: DOMRect, b: { left: number; right: number; top: number; bottom: number }) =>
      a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    return {
      covered: others
        .filter((node) => buttons.some((button) => hits(button, node.getBoundingClientRect())))
        .map((node) => node.className),
      onHead: [
        ...buttons,
        ...seen('.hud-upcoming, .hud-pinbar, .hud-gauge').map((node) =>
          node.getBoundingClientRect(),
        ),
      ].filter((box) => hits(box, head)).length,
      outside: buttons.filter(
        (box) => box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight,
      ).length,
      small: buttons.filter((box) => box.width < 44 || box.height < 44).length,
      cut: seen('.poi-prompt-text').filter((node) => node.scrollHeight > node.clientHeight + 1)
        .length,
    };
  });
}
const clear = { covered: [], onHead: 0, outside: 0, small: 0, cut: 0 };

for (const [name, width, height, touch] of [
  ['desktop', 1280, 720, false],
  ['old monitor', 1024, 768, false],
  ['tablet upright', 768, 1024, true],
  ['narrow window', 390, 844, false],
  ['phone on its side', 844, 390, true],
  ['small phone on its side', 667, 375, true],
  ['phone upright', 390, 844, true],
  ['small phone upright', 360, 640, true],
] as const) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test('visit buttons sit at the bottom edge and open the place', async ({ page }) => {
      test.setTimeout(150_000);
      await ride(page);
      await expect(prompts(page)).toHaveCount(2);
      expect(await layout(page)).toEqual(clear);
      await expect(page.locator('.hud-credits > span')).toBeInViewport({ ratio: 1 });
      const file = `screenshots/t39-0-visit-${width}x${height}${touch ? '-touch' : ''}.png`;
      await page.screenshot({ path: file });

      // Chỉ nơi phím E mở mới mang dấu phím; trên máy cảm ứng thì không có dấu nào.
      const keyed = page.locator('.poi-prompts button[aria-keyshortcuts="E"]');
      await expect(keyed).toHaveCount(1);
      await expect(page.locator('.poi-prompts kbd')).toHaveCount(1);
      const place = (await keyed.locator('.poi-prompt-text').innerText())
        .replace(vi['poi.prompt'], '')
        .trim();
      const title = page.getByRole('dialog').locator('#poi-title');
      if (touch) {
        await expect(page.locator('.poi-prompts kbd')).toBeHidden();
        await prompts(page).last().tap();
        await expect(title).toHaveText('TP Hà Giang');
        await page.getByRole('button', { name: vi['poi.close'], exact: true }).tap();
        await keyed.tap();
      } else {
        await expect(page.locator('.poi-prompts kbd')).toBeVisible();
        await page.keyboard.press('KeyE');
      }
      await expect(title).toHaveText(place);
    });

    test('a third button for fuel still leaves everything readable', async ({ page }) => {
      test.setTimeout(150_000);
      await ride(page, '&fuel=0');
      await expect(prompts(page)).toHaveCount(3);
      await page.screenshot({
        path: `screenshots/t39-0-fuel-${width}x${height}${touch ? '-touch' : ''}.png`,
      });
      expect(await layout(page)).toEqual(clear);
    });
  });
}

test('the open group chat stays above the visit buttons', async ({ page }) => {
  test.setTimeout(180_000);
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.goto('/?net=local');
  await page.getByRole('button', { name: vi['group.entry'] }).click({ timeout: 60_000 });
  await page.getByLabel(vi['group.nickname']).fill('Minh');
  await page.getByRole('button', { name: vi['group.create'], exact: true }).click();
  await page.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const key of ['prep.next', 'prep.next', 'prep.next', 'prep.start'] as const)
    await page.getByRole('button', { name: `${vi[key]} →`, exact: true }).click();
  await expect(prompts(page).first()).toBeVisible({ timeout: 90_000 });
  await page.keyboard.press('Enter');
  const chat = page.locator('.chat-panel-hud .chat-window');
  await expect(chat).toBeVisible();
  for (const [width, height] of [
    [1280, 720],
    [1024, 768],
    [1280, 650],
    [844, 390],
    [390, 844],
    [390, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(
        async () => {
          const box = (await chat.boundingBox())!;
          const row = (await page.locator('.poi-prompts').boundingBox())!;
          return (
            box.x + box.width <= row.x || box.x >= row.x + row.width || box.y + box.height <= row.y
          );
        },
        { message: `${width}x${height}` },
      )
      .toBe(true);
    await page.screenshot({ path: `screenshots/t39-0-chat-${width}x${height}.png` });
  }
});

for (const [width, height] of [
  [844, 390],
  [667, 375],
] as const) {
  test.describe(`music on a phone held sideways ${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test('the playing card keeps clear of the rider, the buttons and the credits', async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await mockRadio(page);
      await ride(page);
      await playRadio(page);
      await page.screenshot({ path: `screenshots/t39-0-music-${width}x${height}.png` });
      expect(await collisions(page)).toEqual([]);
    });
  });
}

test.describe('a host on a phone held sideways', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('sees the first step from its start, the rider and the map credits', async ({ page }) => {
    test.setTimeout(240_000);
    await mockRadio(page);
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    await page.goto('/?net=local');
    await page.getByRole('button', { name: vi['group.entry'] }).click({ timeout: 60_000 });
    await page.getByLabel(vi['group.nickname']).fill('Minh');
    await page.getByRole('button', { name: vi['group.create'], exact: true }).click();
    // Nút xuất phát nằm cuối phòng chờ, nên lúc này khung đang cuộn xuống đáy.
    await page.getByRole('button', { name: vi['group.start'], exact: true }).click();
    await expect(page.locator('.prep-body h3')).toBeInViewport({ ratio: 1 });
    for (const key of ['prep.next', 'prep.next', 'prep.next', 'prep.start'] as const)
      await page.getByRole('button', { name: `${vi[key]} →`, exact: true }).click();
    await expect(prompts(page).first()).toBeVisible({ timeout: 90_000 });
    const photo = page.locator('.group-photo-entry');
    await expect(photo).toBeVisible();
    await page.screenshot({ path: 'screenshots/t39-0-host-844x390.png' });
    expect(await layout(page)).toEqual(clear);
    const credits = (await page.locator('.hud-credits').boundingBox())!;
    const button = (await photo.boundingBox())!;
    expect(button.y + button.height).toBeLessThanOrEqual(credits.y);
    await playRadio(page);
    await page.screenshot({ path: 'screenshots/t39-0-host-music-844x390.png' });
    expect(await collisions(page)).toEqual([]);
    await page.locator('.hud-pinbar').getByRole('button', { name: vi['chat.title'] }).tap();
    const chat = page.locator('.chat-panel-hud .chat-window');
    await expect(chat).toBeVisible();
    await page.screenshot({ path: 'screenshots/t39-0-host-chat-844x390.png' });
    const window = (await chat.boundingBox())!;
    const row = (await page.locator('.poi-prompts').boundingBox())!;
    expect(window.y + window.height).toBeLessThanOrEqual(row.y);
    // Đủ chỗ cho ô nhập và vài dòng, không bị ép dẹt.
    expect(window.height).toBeGreaterThan(180);
  });
});

test('the map credits stay on the trip summary of a phone', async ({ page }) => {
  test.setTimeout(180_000);
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?km=165.5&hour=10&weather=clear');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 90_000,
  });
  await page.keyboard.down('ArrowUp');
  await expect(page.getByTestId('bus-choice')).toBeVisible({ timeout: 90_000 });
  await page.keyboard.up('ArrowUp');
  await page.keyboard.press('Digit1');
  await expect(page.getByRole('dialog', { name: vi['summary.title'], exact: true })).toBeVisible();
  // Tới Mèo Vạc thì nút ghé vẫn còn trong trang, chỉ bị giấu đi.
  await expect(prompts(page).first()).toBeAttached();
  await expect(page.locator('.photo-attribution > span')).toBeVisible();
});

test.describe('key hints and debug numbers', () => {
  const hints = '.hud-keys, .hud-debug, .hud-pin kbd';

  test.describe('on a touch screen', () => {
    test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

    test('are gone from riding, the menu and photo mode', async ({ page }) => {
      test.setTimeout(150_000);
      await ride(page);
      expect(await page.locator(hints).count()).toBeGreaterThan(3);
      await expect(page.locator(hints).filter({ visible: true })).toHaveCount(0);
      await page.locator('.hud-menu-toggle').tap();
      await expect(page.locator('.hud-menu-action').first()).toBeVisible();
      await expect(page.locator('.hud-menu-action kbd').filter({ visible: true })).toHaveCount(0);
      await page.getByRole('button', { name: vi['poi.close'], exact: true }).tap();
      await page.locator('.photo-entry').tap();
      await expect(page.locator('.photo-mode')).toBeVisible();
      await expect(
        page.locator('.photo-mode :is(kbd, .hud-keys)').filter({ visible: true }),
      ).toHaveCount(0);
    });
  });

  test('stay on a computer', async ({ page }) => {
    test.setTimeout(150_000);
    await ride(page);
    for (const text of [vi['ride.controls'], vi['hud.autopilot.controls']])
      await expect(page.getByText(text, { exact: true })).toBeVisible();
    await expect(page.locator('.hud-debug')).toBeVisible();
    await expect(page.locator('.horn-entry kbd')).toBeVisible();
  });
});
