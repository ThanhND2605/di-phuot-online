import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const value = async (world: Locator, name: string) =>
  Number(await world.getAttribute(`data-${name}`));

async function start(page: Page, query: string) {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`/?km=0&${query}`);
  const world = page.locator('[data-ride-speed]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await expect(world).toHaveAttribute('data-sim-clock', '420');
  return { world, errors };
}

test('committed driving consumes fuel and advances the simulation clock', async ({ page }) => {
  test.setTimeout(90_000);
  const { world, errors } = await start(page, '');
  const fuel = await value(world, 'sim-fuel');
  const stamina = await value(world, 'sim-stamina');
  const clock = await value(world, 'sim-clock');
  const started = Date.now();
  await page.keyboard.down('ArrowUp');
  await expect
    .poll(async () => Date.now() - started >= 7000 && (await value(world, 'sim-fuel')) < fuel, {
      timeout: 40_000,
    })
    .toBe(true);
  expect(await value(world, 'sim-stamina')).toBeLessThanOrEqual(stamina);
  // The DOM clock exposes whole game minutes: one tick needs 20 committed real seconds.
  // Keep polling because MAX_STEP_S makes slow GPUs advance less than wall-clock time.
  await expect.poll(() => value(world, 'sim-clock'), { timeout: 40_000 }).toBeGreaterThan(clock);
  await page.keyboard.up('ArrowUp');
  expect(errors).toEqual([]);
});

test('empty fuel applies the walking speed limit', async ({ page }) => {
  test.setTimeout(90_000);
  const { world, errors } = await start(page, 'fuel=0.005');
  await page.keyboard.down('ArrowUp');
  await expect.poll(() => world.getAttribute('data-sim-max-speed'), { timeout: 50_000 }).toBe('4');
  await expect(world).toHaveAttribute('data-sim-fuel', '0.00');
  await expect.poll(() => value(world, 'ride-speed')).toBeLessThanOrEqual(4);
  await page.keyboard.up('ArrowUp');
  expect(errors).toEqual([]);
});

test('relaxed preserves starting fuel below its usual floor', async ({ page }) => {
  test.setTimeout(90_000);
  const { world, errors } = await start(page, 'difficulty=relaxed&fuel=0.005');
  const initialFuel = await world.getAttribute('data-sim-fuel');
  // 0.005 rounds to 0.01 in the two-decimal DOM snapshot; it must never be raised to 0.40.
  expect(initialFuel).toBe('0.01');
  await page.keyboard.down('ArrowUp');
  await expect
    .poll(async () => Number(await page.getByTestId('km').textContent()), { timeout: 50_000 })
    .toBeGreaterThanOrEqual(0.3);
  await expect(world).toHaveAttribute('data-sim-fuel', initialFuel ?? '');
  await expect(world).toHaveAttribute('data-sim-max-speed', 'inf');
  expect(await value(world, 'ride-speed')).toBeGreaterThan(4);
  await page.keyboard.up('ArrowUp');
  expect(errors).toEqual([]);
});
