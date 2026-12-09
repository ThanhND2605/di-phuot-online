import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import routeJson from '../../../packages/content/routes/ha-giang.json' with { type: 'json' };
import poisJson from '../../../packages/content/pois/ha-giang.json' with { type: 'json' };
import { parseRoute, parsePoiFile, nearestPoi } from '@phuot/shared';
import type { economy as Economy } from '../../../packages/content/src/economy';
const haGiangRoute = parseRoute(routeJson);
const haGiangPois = parsePoiFile(poisJson);
import { vi } from '../src/i18n/vi';

const fuelPoi = haGiangPois.pois.find(
  (poi) => poi.kind === 'fuel' && nearestPoi(haGiangPois.pois, poi.distM)?.id === poi.id,
)!;
const foodPoi = haGiangPois.pois.find((poi) => poi.kind === 'food')!;
const stop = haGiangRoute.stops[0]!;
const next = haGiangRoute.stops[1]!;
const world = (page: Page) => page.locator('[data-sim-fuel]');
const value = async (page: Page, name: string) =>
  Number(await world(page).getAttribute(`data-sim-${name}`));
async function start(page: Page, distM: number, query = '') {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {},
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#f2f1dc' } },
        ],
      },
    }),
  );
  await page.goto(`/?km=${distM / 1000}&${query}`);
  await expect(world(page)).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  const economy = await page.evaluate(
    async (path) => {
      const content: { economy: typeof Economy } = await import(path);
      return content.economy;
    },
    `/@fs${decodeURIComponent(new URL('../../../packages/content/src/economy.ts', import.meta.url).pathname)}`,
  );
  return { errors, economy };
}
test('fuel prompt, E menu, frozen simulation, refuel, full tank and Escape', async ({ page }) => {
  test.setTimeout(90_000);
  const { errors, economy } = await start(page, fuelPoi.distM, 'fuel=1');
  await expect(
    page.getByRole('button', { name: new RegExp(vi['poi.prompt']) }).first(),
  ).toBeVisible();
  await page.screenshot({ path: 'screenshots/t08-prompt.png' });
  await page.keyboard.press('KeyE');
  const menu = page.getByRole('dialog');
  await expect(menu).toBeVisible();
  const before = await value(page, 'money');
  const clock = await value(page, 'clock');
  const km = await page.getByTestId('km').textContent();
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(1500);
  await page.keyboard.up('ArrowUp');
  expect(await value(page, 'clock')).toBe(clock);
  expect(await page.getByTestId('km').textContent()).toBe(km);
  await menu.getByRole('button', { name: vi['poi.oneLiter'] }).click();
  await expect(world(page)).toHaveAttribute('data-sim-fuel', '2.00');
  expect(await value(page, 'money')).toBe(before - economy.fuelPricePerL);
  await page.screenshot({ path: 'screenshots/t08-menu-fuel.png' });
  await menu.getByRole('button', { name: vi['poi.fill'] }).click();
  await expect(world(page)).toHaveAttribute('data-sim-fuel', '4.00');
  await menu.getByRole('button', { name: vi['poi.fill'] }).click();
  await expect(page.getByText(vi['poi.tankFull'], { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  expect(errors).toEqual([]);
});
test('food menu buys a meal and fits a touch screen', async ({ page }) => {
  const { errors, economy } = await start(page, foodPoi.distM);
  await page.keyboard.press('KeyE');
  const menu = page.getByRole('dialog');
  const before = await value(page, 'money');
  const mealButton = menu.getByRole('button', { name: new RegExp(vi['poi.com-pho']) });
  // HUD money uses vi-VN grouping (dots), followed by the currency label.
  const displayed = (await mealButton.locator('small').innerText()).trim();
  expect(displayed).toMatch(/^\d{1,3}(?:\.\d{3})*\s+đ$/);
  const price = Number(displayed.replace(/\D/g, ''));
  expect(price).toBeGreaterThan(0);
  expect(price % 5_000).toBe(0);
  await mealButton.click();
  expect(await value(page, 'money')).toBe(before - price);
  await expect(menu.getByText(vi['poi.specialty'])).toHaveCount(
    economy.meals.filter((meal) => meal.specialty).length,
  );
  await page.screenshot({ path: 'screenshots/t08-menu-food.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'screenshots/t08-mobile-menu.png' });
  const box = await menu.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  await menu.getByRole('button', { name: vi['poi.close'] }).click();
  await expect(menu).toBeHidden();
  expect(errors).toEqual([]);
});
test('main stop rests and fast travels to next stop', async ({ page }) => {
  const { errors, economy } = await start(page, stop.distM);
  await page.getByRole('button', { name: `${vi['poi.prompt']} ${stop.name}`, exact: true }).click();
  const menu = page.getByRole('dialog');
  const clock = await value(page, 'clock');
  await menu.getByRole('button', { name: new RegExp(vi['poi.rest']) }).click();
  expect(await value(page, 'clock')).toBe(clock + economy.scenicRestMinutes);
  await page.screenshot({ path: 'screenshots/t08-menu-stop.png' });
  await menu.getByRole('button', { name: `${vi['poi.travel']} ${next.name}` }).click();
  await expect(menu).toBeHidden();
  expect(Number(await page.getByTestId('km').textContent())).toBeCloseTo(next.distM / 1000, 2);
  expect(await value(page, 'clock')).toBeGreaterThan(clock + economy.scenicRestMinutes);
  expect(errors).toEqual([]);
});
test('real difficulty locks fast travel and low fuel gives a reason', async ({ page }) => {
  // Two full world loads: at the 1–2 FPS of CI software rendering they exceed the default 30 s.
  test.setTimeout(90_000);
  const { errors } = await start(page, stop.distM, 'difficulty=real');
  await page.getByRole('button', { name: `${vi['poi.prompt']} ${stop.name}`, exact: true }).click();
  await expect(
    page.getByRole('button', { name: `${vi['poi.travel']} ${next.name}` }),
  ).toBeDisabled();
  await expect(page.getByText(vi['poi.notAllowed'])).toBeVisible();
  await page.goto(`/?km=${stop.distM / 1000}&fuel=0`);
  await expect(world(page)).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await page.getByRole('button', { name: `${vi['poi.prompt']} ${stop.name}`, exact: true }).click();
  await page.getByRole('button', { name: `${vi['poi.travel']} ${next.name}` }).click();
  await expect(page.getByText(vi['poi.insufficientFuel'])).toBeVisible();
  expect(errors).toEqual([]);
});
test('fuel exhaustion offers rescue and adds one liter', async ({ page }) => {
  test.setTimeout(90_000);
  const { errors, economy } = await start(page, fuelPoi.distM, 'fuel=0.005');
  await page.keyboard.down('ArrowUp');
  const rescue = page.getByRole('button', { name: new RegExp(vi['poi.rescue']) });
  await expect(rescue).toBeVisible({ timeout: 50_000 });
  await page.keyboard.up('ArrowUp');
  const before = await value(page, 'money');
  await rescue.click();
  await expect(world(page)).toHaveAttribute('data-sim-fuel', '1.00');
  expect(await value(page, 'money')).toBe(before - economy.rescueFuelVnd);
  expect(errors).toEqual([]);
});
