import { expect, test, type Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';
import { freezeClock } from './freeze-clock';

async function prepare(page: Page, difficulty: 'phuot' | 'real' | 'relaxed', falls: string) {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.goto(`/?cliff=${falls}&difficulty=${difficulty}&skipPrep=0&hour=10&weather=clear`);
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: new RegExp(vi[`prep.${difficulty}`]) }).click();
  for (let step = 0; step < 3; step++)
    await page.getByRole('button', { name: vi['prep.next'] }).click();
  // Preparation applies the budget on departure; read its concrete preview before starting.
  const before = {
    money: Number((await page.getByTestId('prep-remaining').innerText()).replace(/\D/g, '')),
    clock: Number(await world.getAttribute('data-sim-clock-exact')),
  };
  return { world, before };
}

test('Phượt rescue costs 150 minutes and 400,000 VND and returns the injured rider to the road', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.install();
  const { world, before } = await prepare(page, 'phuot', '1');
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  const overlay = page.getByTestId('rescue-overlay');
  await expect(overlay).toBeVisible();
  const started = await page.evaluate(() => performance.now());
  await freezeClock(page);
  await expect(overlay).toContainText('2 giờ 30 phút');
  await expect(overlay).toContainText('400.000');
  await expect(overlay).toContainText(vi['hud.rescue']);
  await expect(overlay).toContainText(vi['hud.rescueInjury']);
  const money = await world.getAttribute('data-sim-money');
  const clock = await world.getAttribute('data-sim-clock-exact');
  expect(Number(money)).toBe(before.money - 400_000);
  expect(Number(clock)).toBeCloseTo(before.clock + 150, 1);
  await page.keyboard.down('KeyW');
  await page.clock.runFor(200);
  await page.screenshot({ path: 'screenshots/cliff-rescue.png' });
  await expect(world).toHaveAttribute('data-ride-speed', '0');
  await expect(world).toHaveAttribute('data-sim-money', money!);
  await expect(world).toHaveAttribute('data-sim-clock-exact', clock!);
  await page.keyboard.up('KeyW');
  await page.clock.resume();
  await expect(overlay).toBeHidden({ timeout: 15_000 });
  const elapsed = await page.evaluate((start) => performance.now() - start, started);
  expect(elapsed).toBeGreaterThanOrEqual(3000);
  expect(elapsed).toBeLessThan(6500);
  await expect(page.getByTestId('hud-injury')).toContainText(vi['hud.injurySevere']);
  await expect(world).toHaveAttribute('data-ride-surface', 'road');
  expect(Math.abs(Number(await world.getAttribute('data-ride-lateral')))).toBeLessThanOrEqual(2.5);
  expect(errors).toEqual([]);
});

test('Thật ends the trip after the second cliff fall while severely injured', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await prepare(page, 'real', '2');
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  await expect(page.getByTestId('rescue-overlay')).toBeVisible();
  await expect(page.getByRole('dialog', { name: vi['summary.cliffTitle'] })).toBeVisible({
    timeout: 13_000,
  });
  await expect(page.getByTestId('rescue-overlay')).toBeHidden();
  await expect(page.getByRole('dialog')).toContainText(vi['summary.cliffReason']);
  await expect(page.getByRole('dialog')).not.toContainText(vi['summary.welcome']);
  await expect(page.getByRole('button', { name: vi['summary.restart'] })).toBeFocused();
  await page.screenshot({ path: 'screenshots/cliff-trip-over.png' });
});

test('Dễ debug rescue uses the barrier rules without charging money or game time', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { world, before } = await prepare(page, 'relaxed', '1');
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  const overlay = page.getByTestId('rescue-overlay');
  await expect(overlay).toBeVisible();
  await expect(overlay).toContainText('0 giờ 0 phút');
  expect(Number(await world.getAttribute('data-sim-money'))).toBe(before.money);
  expect(Number(await world.getAttribute('data-sim-clock-exact'))).toBeCloseTo(before.clock, 1);
  await expect(overlay).toBeHidden({ timeout: 6500 });
  await expect(page.getByRole('dialog')).toBeHidden();
});

for (const value of ['0', '4', '-1', '1.5', 'oops']) {
  test(`ignores invalid cliff debug value ${value}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto(`/?cliff=${value}&skipPrep=1&hour=10&weather=clear`);
    const world = page.locator('[data-world-ready]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
    await expect(page.getByTestId('rescue-overlay')).toBeHidden();
    await expect(page.getByTestId('hud-injury')).toBeHidden();
    await expect(world).toHaveAttribute('data-cliff-warn', '0');
  });
}
