import { expect, test, type Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';
import { en } from '../src/i18n/en';

async function geometry(page: Page) {
  // Take one snapshot: sequential layout queries are very slow under software rendering.
  const result = await page.evaluate(() => {
    const boxes = Array.from(
      document.querySelectorAll(
        '.hud-pinbar .hud-pin, .hud-dashboard, .hud-map, .hud-clock, .poi-prompts, .hud-upcoming, .music-playing-compact',
      ),
    ).flatMap((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width && rect.height && getComputedStyle(element).visibility !== 'hidden'
        ? [{ name: element.className, rect }]
        : [];
    });
    return {
      outside: boxes
        .filter(({ rect }) => rect.left < 0 || rect.right > innerWidth)
        .map(({ name }) => name),
      small: boxes
        .filter(
          ({ name, rect }) => name.includes('hud-pin') && (rect.width < 44 || rect.height < 44),
        )
        .map(({ name }) => name),
      overlaps: boxes.flatMap((a, index) =>
        boxes
          .slice(index + 1)
          .filter(
            (b) =>
              a.rect.left < b.rect.right &&
              a.rect.right > b.rect.left &&
              a.rect.top < b.rect.bottom &&
              a.rect.bottom > b.rect.top,
          )
          .map((b) => [a.name, b.name]),
      ),
    };
  });
  expect(result).toEqual({ outside: [], small: [], overlaps: [] });
}

async function settings(page: Page) {
  await page.locator('.hud-menu-toggle').click();
  await page.getByRole('button', { name: vi['hud.settings'] }).click();
  return page.locator('.hud-menu-dialog');
}

for (const mobile of [false, true]) {
  const suffix = mobile ? 'mobile' : 'desktop';
  const size = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  test(`media pins ${suffix}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(size);
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    await page.goto('/?km=0&weather=clear&skipPrep=1');
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 60_000,
    });
    const pin = page.locator('.music-entry');
    await expect(pin).toHaveAccessibleName(vi['music.entry']);
    await expect(pin.locator('kbd')).toHaveText('M');
    await expect(pin.locator('> span').first()).toHaveText('🎵');
    await expect(page.locator('.chat-toggle')).toHaveCount(0);
    await geometry(page);
    await page.screenshot({ path: `screenshots/t28-media-pins-${suffix}.png` });
    let dialog = await settings(page);
    await expect(dialog.getByRole('checkbox', { name: vi['chat.title'] })).toHaveCount(0);
    await dialog.getByRole('checkbox', { name: vi['hud.music'] }).uncheck();
    await expect(pin).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('KeyM');
    const library = page.getByRole('dialog', { name: vi['music.title'] });
    await expect(library).toBeVisible();
    await page.keyboard.press('KeyM');
    await expect(library).toHaveCount(0);
    await page.locator('.hud-menu-toggle').click();
    await page.locator('.hud-menu-action').filter({ hasText: vi['hud.music'] }).click();
    await expect(library).toBeVisible();
    await page.keyboard.press('Escape');
    await page.reload();
    await expect(page.locator('.hud-menu-toggle')).toBeVisible({ timeout: 60_000 });
    await expect(pin).toHaveCount(0);
    dialog = await settings(page);
    await dialog.getByLabel(vi['hud.language']).selectOption('en');
    await expect(dialog.getByRole('checkbox', { name: en['hud.music'] })).not.toBeChecked();
    await page.keyboard.press('Escape');
    await page.locator('.hud-menu-toggle').click();
    await expect(
      page.locator('.hud-menu-action').filter({ hasText: en['hud.music'] }),
    ).toBeVisible();
  });

  test(`group media menu ${suffix}`, async ({ page: a, context }) => {
    test.setTimeout(240_000);
    await context.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    const b = await context.newPage();
    for (const page of [a, b]) {
      await page.setViewportSize(size);
      page.setDefaultTimeout(30_000);
      await page.goto('/?net=local');
      await page.getByRole('button', { name: vi['group.entry'] }).click();
    }
    await a.getByLabel(vi['group.nickname']).fill('Minh');
    await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
    const code = await a.getByTestId('room-code').textContent();
    if (code === null) throw new Error('Room code missing');
    await b.getByLabel(vi['group.nickname']).fill('Lan');
    await b.getByLabel(vi['group.code'], { exact: true }).fill(code);
    await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
    await expect(a.getByTestId('member-count')).toHaveText('2/10 người');
    await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
    for (const page of [a, b]) {
      await expect(page.getByTestId('group-banner')).toContainText(code);
      for (let step = 0; step < 3; step++)
        await page.getByRole('button', { name: vi['prep.next'] + ' →', exact: true }).click();
      await page.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
      await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
        timeout: 60_000,
      });
      await expect(page.getByTestId('chat-toggle').locator('kbd')).toHaveText('Enter');
    }
    let dialog = await settings(b);
    await dialog.getByRole('checkbox', { name: vi['hud.autopilotAction'] }).check();
    await b.keyboard.press('Escape');
    await geometry(b);
    dialog = await settings(b);
    await dialog.getByRole('checkbox', { name: vi['chat.title'] }).uncheck();
    await b.keyboard.press('Escape');
    await expect(b.getByTestId('chat-toggle')).toHaveCount(0);
    await a.getByTestId('chat-toggle').click();
    await a.getByTestId('chat-input').fill('Chào cả nhóm');
    await a.getByTestId('chat-input').press('Enter');
    await expect(b.locator('.hud-menu-badge')).toHaveText('1');
    await expect(b.locator('.chat-toast')).toContainText('Chào cả nhóm');
    await b.locator('.hud-menu-toggle').click();
    await expect(
      b
        .locator('.hud-menu-action')
        .filter({ hasText: vi['chat.title'] })
        .locator('.hud-action-badge'),
    ).toHaveText('1');
    await b.screenshot({ path: `screenshots/t28-menu-group-${suffix}.png` });
    await b.keyboard.press('Escape');
    // Enter intentionally ignores focused buttons, so restore focus to the driving surface.
    await b.getByTestId('game-canvas').click({ position: { x: 180, y: 320 } });
    await b.keyboard.press('Enter');
    await expect(b.getByTestId('chat-input')).toBeFocused();
    await expect(b.locator('.hud-menu-badge')).toHaveCount(0);
    await expect(b.locator('.chat-message')).toHaveCount(1);
  });
}
