import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';
import type * as Content from '@phuot/content';
import { openPrep } from './open-prep';
const next = (page: Page) => page.getByRole('button', { name: vi['prep.next'] }).click();
const add = (page: Page, id: string) =>
  page.getByTestId(`item-${id}`).getByRole('button', { name: /^Thêm/ }).click();
async function start(page: Page) {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await openPrep(page);
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 30000,
  });
}
test('preparation pauses riding, budgets correctly, starts and uses backpack', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await start(page);
  const world = page.locator('[data-sim-money]');
  const clock = await world.getAttribute('data-sim-clock');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyW');
  await expect(world).toHaveAttribute('data-ride-speed', '0');
  await expect(world).toHaveAttribute('data-sim-clock', clock!);
  await page.screenshot({ path: 'screenshots/t09-step1.png' });
  await next(page);
  await page.getByRole('checkbox').first().check();
  await page.locator('.prep-body').evaluate((element) => {
    element.scrollTop = 0;
  });
  await page.screenshot({ path: 'screenshots/t09-step2.png' });
  await next(page);
  await add(page, 'raincoat');
  await add(page, 'water');
  await add(page, 'water');
  await page.locator('.prep-body').evaluate((element) => {
    element.scrollTop = 0;
  });
  await page.screenshot({ path: 'screenshots/t09-step3.png' });
  await next(page);
  const expected = await page.evaluate(
    async (path) => {
      const c: typeof Content = await import(path);
      return (
        c.difficulties.phuot.startMoneyVnd -
        c.bikes.find((b) => b.id === 'wave')!.rentalVnd -
        c.maintenanceVnd.tyre -
        c.items.find((i) => i.id === 'raincoat')!.priceVnd -
        2 * c.items.find((i) => i.id === 'water')!.priceVnd
      );
    },
    `/@fs${decodeURIComponent(new URL('../../../packages/content/src/index.ts', import.meta.url).pathname)}`,
  );
  await expect(page.getByTestId('prep-remaining')).toHaveText(
    `${new Intl.NumberFormat('vi-VN').format(expected)} ${vi['poi.currency']}`,
  );
  await page.screenshot({ path: 'screenshots/t09-step4.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'screenshots/t09-mobile.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  await expect(world).toHaveAttribute('data-sim-money', String(expected));
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => Number(await world.getAttribute('data-ride-speed')))
    .toBeGreaterThan(0);
  await expect
    .poll(async () => Number(await world.getAttribute('data-sim-hydration')))
    .toBeLessThan(100);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Tab');
  const bag = page.getByRole('dialog');
  await expect(bag).toBeVisible();
  const hydration = Number(await world.getAttribute('data-sim-hydration'));
  const frozen = await world.getAttribute('data-sim-clock');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1000);
  await page.keyboard.up('KeyW');
  await expect(world).toHaveAttribute('data-sim-clock', frozen!);
  await page
    .getByTestId('bag-water')
    .getByRole('button', { name: vi['prep.use'], exact: true })
    .click();
  expect(Number(await world.getAttribute('data-sim-hydration'))).toBe(
    Math.min(100, hydration + 40),
  );
  await expect(page.getByTestId('bag-water').locator('output')).toHaveText('1');
  await page.screenshot({ path: 'screenshots/t09-backpack.png' });
  // Tab moves focus inside the open backpack (keyboard access); Escape closes it.
  await page.keyboard.press('Escape');
  await expect(bag).toBeHidden();
  await page.getByRole('button', { name: vi['prep.bag'], exact: false }).click();
  await expect(bag).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bag).toBeHidden();
});
test('expensive setup is blocked and weight limit gives a reason', async ({ page }) => {
  // ~20 clicks at ~0.7 s each while the 3D scene renders headless (~16 FPS); the default 30 s
  // leaves no margin when CI runs two workers in parallel (measured the same on main).
  test.setTimeout(90000);
  await start(page);
  await page.getByRole('button', { name: /^Thật/ }).click();
  await next(page);
  await page.getByRole('button', { name: /XR150/ }).click();
  for (const checkbox of await page.getByRole('checkbox').all()) await checkbox.check();
  await next(page);
  await add(page, 'warm-jacket');
  await add(page, 'power-bank');
  await next(page);
  await expect(page.getByRole('alert')).toHaveText(vi['prep.insufficientFunds']);
  await expect(page.getByRole('button', { name: vi['prep.start'] })).toBeDisabled();
  await page.getByRole('button', { name: vi['prep.back'], exact: true }).click();
  for (const [id, count] of [
    ['water', 4],
    ['fuel-can', 3],
    ['tool-kit', 2],
    ['camera', 1],
  ] as const) {
    for (let i = 0; i < count; i++) await add(page, id);
  }
  await add(page, 'patch-kit');
  await expect(page.getByRole('status').filter({ hasText: vi['prep.overWeight'] })).toBeVisible();
  await expect(page.getByTestId('item-patch-kit').locator('output')).toHaveText('0');
});
test('km query bypasses preparation with rental deducted', async ({ page }) => {
  await page.goto('/?km=0');
  await expect(page.locator('[data-sim-money]')).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.keyboard.down('KeyW');
  await expect
    .poll(
      async () => Number(await page.locator('[data-ride-speed]').getAttribute('data-ride-speed')),
      { timeout: 30000 },
    )
    .toBeGreaterThan(0);
  await page.keyboard.up('KeyW');
});
