import { expect, test, type Page } from '@playwright/test';
import { placeName } from '../src/i18n/place-name';
import { vi } from '../src/i18n/vi';
import { freezeClock } from './freeze-clock';
import { enterPrep } from './open-prep';

async function contentDetails(page: Page, action?: 'meal' | 'fuel' | 'rest') {
  return page.evaluate(async (action) => {
    const moduleUrl = '/@id/@phuot/content';
    const content = (await import(/* @vite-ignore */ moduleUrl)) as typeof import('@phuot/content');
    let fuel = content.haGiangPois.pois.find((poi) => poi.kind === 'fuel')!;
    if (action === 'fuel') {
      const sharedUrl = '/@id/@phuot/shared';
      const { nearestPoi } = (await import(
        /* @vite-ignore */ sharedUrl
      )) as typeof import('@phuot/shared');
      const mainPois = content.haGiangPois.pois.filter(
        (poi) => (poi.segmentId ?? content.haGiangRoute.id) === content.haGiangRoute.id,
      );
      // Tied distances expose only the POI with the smallest offset, as in poi.e2e.ts.
      const reachable = mainPois.find(
        (poi) => poi.kind === 'fuel' && nearestPoi(mainPois, poi.distM)?.id === poi.id,
      );
      if (!reachable) throw new Error('Missing selectable main-route fuel POI');
      fuel = reachable;
    }
    let foodSceneId: string | undefined;
    if (action === 'meal') {
      if (!('mealCutscenes' in content)) throw new Error('Missing content.mealCutscenes');
      const mapping = content.mealCutscenes;
      if (typeof mapping !== 'object' || mapping === null || !('com-pho' in mapping))
        throw new Error('Missing com-pho cutscene mapping');
      if (typeof mapping['com-pho'] !== 'string')
        throw new Error('Invalid com-pho cutscene mapping');
      foodSceneId = mapping['com-pho'];
    }
    return {
      towKey: content.cutscenes.find((scene) => scene.id === 'keo-xe')!.shots[0]!.subtitles[0]!.key,
      foodKey:
        foodSceneId === undefined
          ? ''
          : content.cutscenes.find((scene) => scene.id === foodSceneId)!.shots[0]!.subtitles[0]!
              .key,
      food: content.haGiangPois.pois.find((poi) => poi.kind === 'food')!,
      fuel,
      stop: content.haGiangRoute.stops.find((stop) => stop.id === 'ma-pi-leng')!,
      fuelPricePerL: content.economy.fuelPricePerL,
      scenicRestMinutes: content.economy.scenicRestMinutes,
      fuelKey:
        action !== 'fuel'
          ? ''
          : content.cutscenes.find((scene) => scene.id === 'do-xang')!.shots[0]!.subtitles[0]!.key,
      restKey:
        action !== 'rest'
          ? ''
          : content.cutscenes.find((scene) => scene.id === 'nghi-chan')!.shots[0]!.subtitles[0]!
              .key,
    };
  }, action);
}

function subtitle(key: string) {
  if (!Object.hasOwn(vi, key)) throw new Error(`Missing subtitle: ${key}`);
  return vi[key as keyof typeof vi];
}

async function prepareCliff(page: Page) {
  // Only cliff is allowed here: simulation override parameters deliberately disable saves.
  await page.goto('/?cliff=1');
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
  const details = await contentDetails(page);
  await page.getByRole('button', { name: new RegExp(vi['prep.phuot']) }).click();
  for (let step = 0; step < 3; step++)
    await page.getByRole('button', { name: vi['prep.next'] }).click();
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  await expect(page.getByTestId('rescue-overlay')).toBeVisible();
  return { world, details };
}

async function expectRoad(page: Page) {
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-ride-surface', 'road');
  expect(Math.abs(Number(await world.getAttribute('data-ride-lateral')))).toBeLessThanOrEqual(2.5);
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
});

// Capture both uncaught exceptions and browser console errors for every action flow.
const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const messages: string[] = [];
  errors.set(page, messages);
  page.on('console', (message) => {
    if (message.type() === 'error') messages.push(message.text());
  });
  page.on('pageerror', (error) => messages.push(error.message));
});
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

test('cliff tow shares a compact rescue card, hides POI signs and can be skipped', async ({
  page,
}) => {
  await page.clock.install();
  const { world, details } = await prepareCliff(page);
  const scene = page.getByTestId('cutscene-overlay');
  await expect(scene).toBeVisible();
  await expect(scene).toContainText(subtitle(details.towKey));
  await freezeClock(page);
  await expect(world).toHaveAttribute('data-poi-markers-visible', '0');
  const card = await page.getByTestId('rescue-overlay').boundingBox();
  const captions = await page.locator('.cutscene-subtitles').boundingBox();
  if (!card || !captions) throw new Error('Missing rescue card or subtitles');
  const overlaps =
    card.x < captions.x + captions.width &&
    card.x + card.width > captions.x &&
    card.y < captions.y + captions.height &&
    card.y + card.height > captions.y;
  expect(overlaps).toBe(false);
  await page.screenshot({ path: 'screenshots/cliff-tow.png' });
  await page.keyboard.press('Space');
  await page.clock.resume();
  await expect(scene).toBeHidden({ timeout: 1000 });
  await expect(page.getByTestId('rescue-overlay')).toBeHidden({ timeout: 1000 });
  await expect(world).toHaveAttribute('data-poi-markers-visible', '1');
  await expectRoad(page);
});

test('reloading during rescue resumes on the road without another fall', async ({ page }) => {
  await prepareCliff(page);
  // Remove the debug trigger before reload, preserving the save and exercising pagehide.
  await page.evaluate(() => history.replaceState(null, '', '/'));
  await page.reload();
  await enterPrep(page);
  await expect(page.getByTestId('resume-card')).toBeVisible();
  const resume = page.getByRole('button', { name: vi['prep.resume'], exact: true });
  await expect(resume).toBeFocused();
  await resume.click();
  await expect(page.getByTestId('resume-card')).toBeHidden();
  await expectRoad(page);
  await expect(page.getByTestId('rescue-overlay')).toBeHidden();
  // Check throughout the recovery window, so a transient second rescue cannot be missed.
  const until = Date.now() + 3000;
  while (Date.now() < until) {
    await expectRoad(page);
    await expect(page.getByTestId('rescue-overlay')).toBeHidden();
    await page.waitForTimeout(100);
  }
});

test('buying com-pho plays its mapped cutscene after closing the menu and charges once', async ({
  page,
}) => {
  await page.clock.install();
  await page.goto('/');
  const details = await contentDetails(page, 'meal');
  await page.goto(`/?km=${details.food.distM / 1000}&skipPrep=1&hour=10&weather=clear`);
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
  await expect(
    page.getByRole('button', { name: new RegExp(vi['poi.prompt']) }).first(),
  ).toBeVisible();
  await page.keyboard.press('KeyE');
  const menu = page.getByRole('dialog');
  await expect(menu).toBeVisible();
  const before = Number(await world.getAttribute('data-sim-money'));
  const mealButton = menu.getByRole('button', { name: new RegExp(vi['poi.com-pho']) });
  // HUD money uses vi-VN grouping (dots), followed by the currency label.
  const displayed = (await mealButton.locator('small').innerText()).trim();
  expect(displayed).toMatch(/^\d{1,3}(?:\.\d{3})*\s+đ$/);
  const price = Number(displayed.replace(/\D/g, ''));
  expect(price).toBeGreaterThan(0);
  expect(price % 5_000).toBe(0);
  await mealButton.click();
  const expectedMoney = String(before - price);
  await expect(world).toHaveAttribute('data-sim-money', expectedMoney);
  await expect(page.getByTestId('cutscene-overlay')).toBeHidden();
  await freezeClock(page);
  await menu.getByRole('button', { name: vi['poi.close'] }).click();
  // Subtitles follow the frame loop; step a few frames inside the first line.
  await page.clock.runFor(100);
  const scene = page.getByTestId('cutscene-overlay');
  await expect(scene).toBeVisible();
  await expect(scene).toContainText(subtitle(details.foodKey));
  await expect(world).toHaveAttribute('data-poi-markers-visible', '0');
  await expect(world).toHaveAttribute('data-sim-money', expectedMoney);
  await page.keyboard.press('Space');
  await page.clock.resume();
  await expect(scene).toBeHidden({ timeout: 1000 });
  await expect(world).toHaveAttribute('data-poi-markers-visible', '1');
  await expect(world).toHaveAttribute('data-sim-money', expectedMoney);
});

test('refueling at a fuel POI plays a skippable cutscene and charges only for fuel', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.clock.install();
  await page.goto('/');
  const details = await contentDetails(page, 'fuel');
  await page.goto(`/?km=${details.fuel.distM / 1000}&fuel=1&skipPrep=1&hour=10&weather=clear`);
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
  const prompt = page.getByRole('button', {
    name: `${vi['poi.prompt']} ${placeName(details.fuel, 'vi')}`,
    exact: true,
  });
  await expect(prompt).toBeVisible({ timeout: 60_000 });
  await prompt.click();
  const menu = page.getByRole('dialog');
  await expect(menu).toBeVisible({ timeout: 60_000 });
  const before = Number(await world.getAttribute('data-sim-money'));
  await menu.getByRole('button', { name: vi['poi.oneLiter'], exact: true }).click();
  const expectedMoney = String(before - details.fuelPricePerL);
  await expect(world).toHaveAttribute('data-sim-money', expectedMoney, { timeout: 60_000 });
  await expect(world).toHaveAttribute('data-sim-fuel', '2.00', { timeout: 60_000 });
  await expect(page.getByTestId('cutscene-overlay')).toBeHidden();
  await freezeClock(page);
  await menu.getByRole('button', { name: vi['poi.close'] }).click();
  await page.clock.runFor(100);
  const scene = page.getByTestId('cutscene-overlay');
  await expect(scene).toBeVisible({ timeout: 60_000 });
  await expect(scene).toContainText(subtitle(details.fuelKey), { timeout: 60_000 });
  await expect(world).toHaveAttribute('data-poi-markers-visible', '0');
  await expect(world).toHaveAttribute('data-sim-money', expectedMoney);
  await page.keyboard.press('Space');
  await page.clock.resume();
  await expect(scene).toBeHidden({ timeout: 60_000 });
  await expect(world).toHaveAttribute('data-poi-markers-visible', '1', { timeout: 60_000 });
  await expect(world).toHaveAttribute('data-sim-money', expectedMoney);
});

test('resting at a scenic route stop plays the rest cutscene', async ({ page }) => {
  test.setTimeout(180_000);
  await page.clock.install();
  await page.goto('/');
  const details = await contentDetails(page, 'rest');
  await page.goto(`/?km=${details.stop.distM / 1000}&skipPrep=1&hour=10&weather=clear`);
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
  const prompt = page.getByRole('button', {
    name: `${vi['poi.prompt']} ${placeName(details.stop, 'vi')}`,
    exact: true,
  });
  await expect(prompt).toBeVisible({ timeout: 60_000 });
  await prompt.click();
  const menu = page.getByRole('dialog');
  await expect(menu).toBeVisible({ timeout: 60_000 });
  await freezeClock(page);
  const beforeClock = Number(await world.getAttribute('data-sim-clock'));
  await menu.getByRole('button', { name: new RegExp(vi['poi.rest']) }).click();
  await expect(world).toHaveAttribute(
    'data-sim-clock',
    String(beforeClock + details.scenicRestMinutes),
    { timeout: 60_000 },
  );
  await expect(page.getByTestId('cutscene-overlay')).toBeHidden();
  await menu.getByRole('button', { name: vi['poi.close'] }).click();
  await page.clock.runFor(100);
  const scene = page.getByTestId('cutscene-overlay');
  await expect(scene).toBeVisible({ timeout: 60_000 });
  await expect(scene).toContainText(subtitle(details.restKey), { timeout: 60_000 });
  await page.keyboard.press('Space');
  await page.clock.resume();
  await expect(scene).toBeHidden({ timeout: 60_000 });
});
