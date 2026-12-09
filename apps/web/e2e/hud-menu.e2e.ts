import { expect, test } from '@playwright/test';
import { vi } from '../src/i18n/vi';
import { en } from '../src/i18n/en';

for (const mobile of [false, true]) {
  test(`HUD menu ${mobile ? 'mobile' : 'desktop'}`, async ({ page }) => {
    test.setTimeout(180_000);
    const suffix = mobile ? 'mobile' : 'desktop';
    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    await page.goto('/?km=0&weather=clear&skipPrep=1');
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 60_000,
    });
    const menu = page.locator('.hud-menu-toggle');
    await expect(menu).toBeVisible();
    await expect(page.locator('.backpack-toggle > span').first()).toHaveText('🎒');
    await expect(page.locator('.backpack-toggle kbd')).toHaveText('B');
    await expect(page.locator('.photo-entry kbd')).toHaveText('P');
    await menu.click();
    const dialog = page.getByRole('dialog');
    for (const name of [
      vi['prep.bag'],
      vi['hud.photo'],
      vi['hud.autopilotAction'],
      vi['hud.settings'],
    ]) {
      await expect(dialog.getByRole('button', { name, exact: false })).toBeVisible();
    }
    await page.screenshot({ path: `screenshots/t28-menu-${suffix}.png` });
    await dialog.getByRole('button', { name: vi['hud.settings'] }).click();
    await page.screenshot({ path: `screenshots/t28-settings-${suffix}.png` });
    await dialog.getByRole('checkbox', { name: vi['prep.bag'] }).uncheck();
    await expect(page.locator('.backpack-toggle')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await page.keyboard.press('KeyB');
    await expect(page.getByRole('dialog', { name: vi['prep.bag'] })).toBeVisible();
    await page.keyboard.press('KeyB');
    await expect(dialog).toHaveCount(0);
    await page.keyboard.press('KeyB');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await menu.click();
    await dialog.getByRole('button', { name: vi['prep.bag'], exact: false }).click();
    await expect(page.getByRole('dialog', { name: vi['prep.bag'] })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.reload();
    await expect(menu).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.backpack-toggle')).toHaveCount(0);
    await menu.click();
    await dialog.getByRole('button', { name: vi['hud.settings'] }).click();
    await dialog.getByRole('button', { name: vi['hud.resetPins'] }).click();
    await expect(page.locator('.backpack-toggle')).toBeVisible();
    await dialog.getByRole('checkbox', { name: vi['hud.autopilotAction'] }).check();
    await page.keyboard.press('Escape');
    await page.locator('.autopilot-entry').click();
    await expect(page.getByTestId('autopilot-label')).toBeVisible();
    await expect(page.locator('.autopilot-entry')).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: `screenshots/t28-pins-${suffix}.png` });
    const geometry = await page.evaluate(() => {
      const elements = Array.from(
        document.querySelectorAll(
          '.hud-pinbar .hud-pin, .hud-dashboard, .hud-map, .hud-clock, .poi-prompts, .hud-upcoming, .music-entry, .music-playing-compact',
        ),
      );
      const boxes = elements.flatMap((element) => {
        const box = element.getBoundingClientRect();
        return box.width && box.height && getComputedStyle(element).visibility !== 'hidden'
          ? [{ name: element.className, box }]
          : [];
      });
      return {
        outside: boxes
          .filter(({ box }) => box.left < 0 || box.right > innerWidth)
          .map(({ name }) => name),
        overlaps: boxes.flatMap((a, i) =>
          boxes
            .slice(i + 1)
            .filter(
              (b) =>
                a.box.left < b.box.right &&
                a.box.right > b.box.left &&
                a.box.top < b.box.bottom &&
                a.box.bottom > b.box.top,
            )
            .map((b) => [a.name, b.name]),
        ),
        small: boxes
          .filter(
            ({ name, box }) => name.includes('hud-pin') && (box.width < 44 || box.height < 44),
          )
          .map(({ name }) => name),
      };
    });
    expect(geometry).toEqual({ outside: [], overlaps: [], small: [] });
    await menu.click();
    await dialog.getByRole('button', { name: vi['hud.settings'] }).click();
    await dialog.getByLabel(vi['hud.language']).selectOption('en');
    await expect(dialog).toHaveAccessibleName(en['hud.settings']);
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await menu.click();
    await expect(dialog.getByRole('button', { name: en['hud.photo'] })).toBeVisible();
    await page.keyboard.press('KeyL');
    // T28 F1: opening the menu stops autopilot; captured L cannot enable it again.
    await expect(page.locator('.autopilot-entry')).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await menu.click();
    await dialog.getByRole('button', { name: en['hud.settings'] }).click();
    await dialog.getByRole('checkbox', { name: en['hud.photo'] }).uncheck();
    await page.keyboard.press('Escape');
    await expect(page.locator('.photo-entry')).toHaveCount(0);
    await page.keyboard.press('KeyP');
    await expect(page.locator('.photo-mode')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.photo-mode')).toHaveCount(0);
  });
}
