import { expect, test, type Locator, type Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';
import { en } from '../src/i18n/en';

async function checkLayout(dialog: Locator) {
  const issues = await dialog.evaluate((root) => {
    const problems: string[] = [];
    const box = root.getBoundingClientRect();
    if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight)
      problems.push('dialog outside viewport');
    for (const element of root.querySelectorAll<HTMLElement>(
      'button, input, select, h2, legend, .ui-choice, .hud-menu-scroll',
    )) {
      const rect = element.getBoundingClientRect();
      const name = element.getAttribute('aria-label') || element.textContent || element.tagName;
      if (rect.left < box.left || rect.right > box.right) problems.push(`${name}: outside dialog`);
      if (element.scrollWidth > element.clientWidth + 1)
        problems.push(`${name}: horizontal overflow`);
      if (element.matches('button, input, select') && (rect.width < 44 || rect.height < 44))
        problems.push(`${name}: small touch target`);
    }
    return problems;
  });
  expect(issues).toEqual([]);
}

async function checkFocus(page: Page, dialog: Locator) {
  const controls = dialog.locator('button:not(:disabled), input, select');
  await controls.first().focus();
  await page.keyboard.press('Shift+Tab');
  await expect(controls.last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(controls.first()).toBeFocused();
}

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 844, height: 390 },
  { width: 390, height: 844 },
]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ hasTouch: viewport.width < 1280, isMobile: viewport.width < 1280 });
    test(`menu and settings v2 at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.route('https://tiles.openfreemap.org/**', (route) =>
        route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
      );
      await page.goto('/?km=0&difficulty=phuot&weather=clear&hour=12&seed=2&skipPrep=1');
      await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
        timeout: 60_000,
      });
      await page.evaluate(() => document.fonts.ready);
      const opener = page.locator('.hud-menu-toggle');
      const dialog = page.locator('.hud-menu-dialog');
      const size = `${viewport.width}x${viewport.height}`;
      await opener.click();
      for (const messages of [vi, en]) {
        const language = messages === vi ? 'vi' : 'en';
        await expect(dialog).toHaveAccessibleName(messages['hud.menu']);
        await checkLayout(dialog);
        await expect(dialog.locator('.hud-menu-action > .ui-icon')).toHaveCount(6);
        await page.screenshot({
          path:
            language === 'vi'
              ? `screenshots/t39-4-4/menu-${size}.png`
              : `screenshots/t39-4-4/menu-${size}-en.png`,
        });
        await checkFocus(page, dialog);
        await dialog.getByRole('button', { name: messages['hud.settings'] }).click();
        await expect(dialog).toHaveAccessibleName(messages['hud.settings']);
        await checkLayout(dialog);
        for (const name of ['hud.sound', 'hud.pins', 'hud.gauges', 'hud.language'] as const)
          await expect(
            dialog.getByRole('group', { name: messages[name], exact: true }),
          ).toHaveCount(1);
        await page.screenshot({
          path:
            language === 'vi'
              ? `screenshots/t39-4-4/settings-${size}.png`
              : `screenshots/t39-4-4/settings-${size}-en.png`,
        });
        await checkFocus(page, dialog);
        const headingBefore = await dialog.locator('.hud-menu-heading').boundingBox();
        await dialog.getByLabel(messages['hud.language'], { exact: true }).scrollIntoViewIfNeeded();
        await expect(
          dialog.getByRole('button', { name: messages['poi.close'], exact: true }),
        ).toBeInViewport();
        expect(await dialog.locator('.hud-menu-heading').boundingBox()).toEqual(headingBefore);
        await dialog.getByRole('button', { name: messages['hud.backToMenu'] }).click();
        await expect(dialog).toHaveAccessibleName(messages['hud.menu']);
        await expect(
          dialog.getByRole('button', { name: messages['poi.close'], exact: true }),
        ).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(opener).toBeFocused();
        await opener.click();
        await dialog.getByRole('button', { name: messages['hud.settings'] }).click();
        if (language === 'vi') {
          await dialog.getByLabel(messages['hud.language'], { exact: true }).selectOption('en');
          await dialog.getByRole('button', { name: en['hud.backToMenu'] }).click();
        } else {
          await dialog.getByRole('button', { name: messages['poi.close'], exact: true }).click();
          await expect(opener).toBeFocused();
        }
      }
    });
  });
}
