import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';

async function verifyReadouts(page: Page) {
  for (const id of ['hud-fuelL', 'hud-stamina', 'hud-clock', 'hud-speed']) {
    if (id === 'hud-fuelL' || id === 'hud-stamina') {
      await page.locator(id === 'hud-fuelL' ? '.hud-gauge.fuelL' : '.hud-gauge.stamina').focus();
    }
    await expect(page.getByTestId(id)).toBeVisible();
  }
  // Read both sides in one browser task so a simulation publication cannot split the snapshot.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const world = document.querySelector<HTMLElement>('[data-ride-speed]')!;
        const read = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.textContent;
        const clock = Number(world.dataset.simClock) % 1440;
        const time = `${String(Math.floor(clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}`;
        return (
          read('hud-fuelL') === world.dataset.simFuel &&
          read('hud-stamina') === world.dataset.simStamina &&
          read('hud-clock') === time &&
          Math.abs(Number(read('hud-speed')) - Number(world.dataset.rideSpeed)) <= 5
        );
      }),
    )
    .toBe(true);
  const slot = await page.getByTestId('minimap-slot').boundingBox();
  expect(slot?.width).toBeGreaterThan(0);
  expect(slot?.height).toBeGreaterThan(0);
}

for (const scenario of ['day', 'low-fuel', 'out-of-fuel', 'mobile'] as const) {
  test(`HUD ${scenario}`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    if (scenario === 'mobile') await page.setViewportSize({ width: 390, height: 844 });
    const fuel =
      scenario === 'low-fuel' ? '&fuel=0.3' : scenario === 'out-of-fuel' ? '&fuel=0.005' : '';
    await page.goto(`/?km=0${fuel}`);
    const world = page.locator('[data-ride-speed]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
    await verifyReadouts(page);
    if (scenario === 'day' || scenario === 'out-of-fuel') {
      await page.keyboard.down('ArrowUp');
      if (scenario === 'out-of-fuel') {
        await expect(world).toHaveAttribute('data-sim-max-speed', '4', { timeout: 50_000 });
        await expect(page.getByText(vi['hud.outOfFuel'], { exact: true })).toBeVisible();
        await expect(page.getByTestId('hud-fuelL')).toHaveText('0.00');
      } else {
        await expect
          .poll(async () => Number(await page.getByTestId('hud-speed').textContent()), {
            timeout: 30_000,
          })
          .toBeGreaterThan(20);
      }
      await page.keyboard.up('ArrowUp');
      // Levels, clock and map only show while the bike stands.
      await page.keyboard.down('ArrowDown');
      await expect(page.locator('.hud')).toHaveAttribute('data-rest', 'true', { timeout: 60_000 });
      await page.keyboard.up('ArrowDown');
    }
    if (scenario === 'low-fuel') {
      await expect(page.getByTestId('hud-fuelL')).toHaveText('0.30');
      await expect(page.getByRole('progressbar', { name: vi['hud.fuel'] })).toHaveAttribute(
        'aria-valuenow',
        '0.3',
      );
      await expect(page.locator('.fuelL')).toHaveClass(/hud-danger/);
    }
    await verifyReadouts(page);
    if (scenario === 'mobile') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      );
      for (const selector of ['.hud-speed', '.hud-resources', '.hud-clock', '.hud-map']) {
        const box = await page.locator(selector).boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(390);
      }
    }
    await page.screenshot({ path: `screenshots/t07-hud-${scenario}.png` });
    expect(errors).toEqual([]);
  });
}
