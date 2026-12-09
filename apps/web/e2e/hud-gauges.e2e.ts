import { expect, test } from '@playwright/test';
import { vi } from '../src/i18n/vi';

for (const mobile of [false, true]) {
  test(`gauges ${mobile ? 'mobile' : 'desktop'}`, async ({ page }) => {
    test.setTimeout(90_000);
    const width = mobile ? 390 : 1440;
    const height = mobile ? 844 : 900;
    await page.setViewportSize({ width, height });
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    await page.goto('/?km=0');
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 30_000,
    });
    const gauges = page.locator('.hud-gauge');
    await expect(gauges).toHaveCount(4);
    for (const gauge of await gauges.all()) {
      await expect(gauge).toBeVisible();
      await gauge.focus();
      const readout = gauge.locator('[data-testid]');
      await expect(readout).toBeVisible();
      await expect(readout).toHaveText(
        (await gauge.getAttribute('class'))?.includes('fuelL') ? /^\d+\.\d{2}$/ : /^\d+\.\d$/,
      );
      await gauge.evaluate((element) => (element as HTMLElement).blur());
    }
    // One browser task keeps all rectangles in the same layout snapshot and avoids
    // hundreds of protocol round trips while the world renders slowly in headless.
    const geometry = await page.evaluate(() => {
      const selectors = [
        '.hud-speed-value',
        '.hud-map',
        '.hud-clock',
        '.backpack-toggle',
        '.photo-entry',
        '.music-entry',
        '.poi-prompts',
        '.hud-upcoming',
      ];
      const obstacles = selectors.flatMap((selector) =>
        Array.from(document.querySelectorAll(selector)).flatMap((element, index) => {
          const box = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          if (
            style.display === 'none' ||
            style.visibility === 'hidden' ||
            style.visibility === 'collapse' ||
            box.width <= 0 ||
            box.height <= 0
          )
            return [];
          return [{ name: `${selector}[${index}]`, box }];
        }),
      );
      const overlaps: { gauge: string; obstacle: string }[] = [];
      const outsideViewport: string[] = [];
      for (const element of document.querySelectorAll('.hud-gauge')) {
        const box = element.getBoundingClientRect();
        const name = element.getAttribute('aria-label') ?? element.className;
        if (
          box.width <= 0 ||
          box.height <= 0 ||
          box.left < 0 ||
          box.top < 0 ||
          box.right > innerWidth ||
          box.bottom > innerHeight
        )
          outsideViewport.push(name);
        for (const obstacle of obstacles) {
          if (
            box.left < obstacle.box.right &&
            box.right > obstacle.box.left &&
            box.top < obstacle.box.bottom &&
            box.bottom > obstacle.box.top
          )
            overlaps.push({ gauge: name, obstacle: obstacle.name });
        }
      }
      return { overlaps, outsideViewport };
    });
    expect(geometry.outsideViewport).toEqual([]);
    expect(geometry.overlaps).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({ path: `screenshots/t28-gauges-${mobile ? 'mobile' : 'desktop'}.png` });
    const fuel = page.getByRole('progressbar', { name: vi['hud.fuel'], exact: true });
    await expect(page.getByTestId('hud-fuelL')).toBeHidden();
    await fuel.hover();
    await expect(page.getByTestId('hud-fuelL')).toBeVisible();
    await expect(page.getByTestId('hud-fuelL')).toHaveText(/^\d+\.\d{2}$/);
    if (!mobile) await page.screenshot({ path: 'screenshots/t28-gauges-tooltip.png' });
    await page.mouse.move(width - 1, height - 1);
    await fuel.focus();
    await expect(page.getByTestId('hud-fuelL')).toBeVisible();
    await fuel.evaluate((element) => (element as HTMLElement).blur());
    const touch = await page.context().newCDPSession(page);
    const touchBox = await fuel.boundingBox();
    if (!touchBox) throw new Error('Missing touch target');
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: touchBox.x + touchBox.width / 2, y: touchBox.y + touchBox.height / 2 }],
    });
    await expect(page.getByTestId('hud-fuelL')).toBeHidden();
    await expect(page.getByTestId('hud-fuelL')).toBeVisible();
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
    await expect(page.getByTestId('hud-fuelL')).toBeHidden();
    await page.goto('/?km=0&fuel=0.3');
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 30_000,
    });
    await expect(fuel).toHaveAttribute('data-level', 'low');
    await expect(fuel).toHaveClass(/hud-danger/);
    await expect(fuel.locator('.gauge-fill')).toHaveCSS('animation-name', 'hud-pulse');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(fuel.locator('.gauge-fill')).toHaveCSS('animation-name', 'none');
    if (!mobile) await page.screenshot({ path: 'screenshots/t28-gauges-low.png' });
  });
}
