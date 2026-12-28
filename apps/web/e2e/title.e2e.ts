import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import {
  createInitialState,
  initEventState,
  initTripStats,
  SAVE_VERSION,
  type GroupSave,
  type SaveGame,
} from '@phuot/shared';
import { en } from '../src/i18n/en';
import { vi } from '../src/i18n/vi';

const SAVE = 'phuot-chibi:save:v1';
const CHOICE = 'phuot-chibi:prep:v1';
const title = (page: Page) => page.getByTestId('title-screen');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const hour = (page: Page) => page.getByRole('slider', { name: vi['title.hour'] });
const riding = (page: Page) =>
  page.evaluate(async (path) => {
    const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
    const state = useGameStore.getState();
    return state && !state.preparing
      ? { tripId: state.session.tripId, clockMin: state.sim.clockMin }
      : null;
  }, '/src/state/game-store.ts');
const stored = (page: Page, key: string) =>
  page.evaluate((name): unknown => JSON.parse(localStorage.getItem(name) ?? 'null'), key);

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(120_000);
  await mkdir('screenshots', { recursive: true });
  // Chỉ cố định Date để mùa mặc định không đổi theo ngày chạy test; vòng vẽ vẫn chạy thật.
  await page.clock.setFixedTime(new Date('2026-12-04T12:00:00+07:00'));
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
});

test('one press leaves with the season and hour picked on the title screen', async ({ page }) => {
  await page.goto('/');
  await expect(title(page).getByRole('heading', { level: 1 })).toHaveText(vi['app.title']);
  await expect(button(page, vi['title.season.hoa-cai'])).toHaveAttribute('aria-pressed', 'true');
  await expect(hour(page)).toHaveValue('420');
  await expect(title(page)).toContainText('7:00');
  await button(page, vi['title.season.lua-chin']).click();
  await expect(button(page, vi['title.season.lua-chin'])).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, vi['title.season.hoa-cai'])).toHaveAttribute('aria-pressed', 'false');
  await hour(page).fill('1062');
  await expect(title(page)).toContainText('17:42');
  await expect(title(page)).toContainText(vi['title.mood.sunset']);
  await expect(hour(page)).toHaveAttribute('aria-valuetext', /17:42/);

  await button(page, vi['title.go']).click();
  await expect(title(page)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator('.prep-screen')).toHaveCount(0);
  await expect.poll(() => riding(page)).not.toBeNull();
  expect(await stored(page, SAVE)).toMatchObject({
    seasonId: 'lua-chin',
    difficultyId: 'relaxed',
    bikeId: 'wave',
    realWeather: false,
    inventory: { camera: 1, water: 2 },
    stats: { startClockMin: 1062 },
  });
  await page.keyboard.down('ArrowUp');
  await expect
    .poll(
      async () => Number(await page.locator('[data-ride-speed]').getAttribute('data-ride-speed')),
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0);
  await page.keyboard.up('ArrowUp');
});

test('the mountains show before the 3D world, and an early press is kept', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/src/world/World.tsx*', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/');
  await expect(title(page)).toBeVisible();
  await expect(page.getByTestId('game-canvas')).toHaveCount(0);
  await button(page, vi['title.go']).click();
  await expect(title(page).getByRole('status')).toContainText(vi['title.loading']);
  await expect(title(page)).toBeVisible();
  release();
  await expect(title(page)).toHaveCount(0, { timeout: 60_000 });
  expect(await riding(page)).not.toBeNull();
});

test('says so when the road cannot be loaded, instead of waiting for ever', async ({ page }) => {
  await page.route('**/terrain/ha-giang/index.json*', (route) => route.abort());
  await page.goto('/');
  await button(page, vi['title.go']).click();
  await expect(title(page).getByRole('alert')).toContainText(vi['title.failed'], {
    timeout: 60_000,
  });
  await page.unroute('**/terrain/ha-giang/index.json*');
  await button(page, vi['title.retry']).click();
  await expect(title(page).getByRole('alert')).toHaveCount(0, { timeout: 30_000 });
  await button(page, vi['title.go']).click();
  await expect(title(page)).toHaveCount(0, { timeout: 60_000 });
});

test('careful preparation keeps the season and hour, and the next visit repeats it', async ({
  page,
}) => {
  await page.goto('/');
  await button(page, vi['title.season.hoa-dao']).click();
  await hour(page).fill('960');
  await button(page, vi['title.prepare']).click();
  await expect(title(page)).toHaveCount(0);
  await expect(page.locator('.prep-screen')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('input[name="season"][value="hoa-dao"]')).toBeChecked();
  await page.getByRole('button', { name: new RegExp(vi['prep.realDesc']) }).click();
  const next = button(page, `${vi['prep.next']} →`);
  await next.click();
  await page.getByRole('button', { name: new RegExp(vi['prep.xr150']) }).click();
  await next.click();
  await button(page, `${vi['prep.add']} ${vi['prep.water']}`).click();
  await next.click();
  await button(page, `${vi['prep.start']} →`).click();
  await expect(page.locator('.prep-screen')).toHaveCount(0);
  expect(await stored(page, SAVE)).toMatchObject({
    seasonId: 'hoa-dao',
    difficultyId: 'real',
    stats: { startClockMin: 960 },
  });
  const choice = { difficultyId: 'real', bikeId: 'xr150', inventory: { water: 1 }, maintain: [] };
  expect(await stored(page, CHOICE)).toEqual(choice);

  await page.reload();
  await button(page, vi['prep.newTrip']).click();
  await button(page, vi['prep.confirmNew']).click();
  await expect(title(page)).toContainText(vi['prep.real']);
  await expect(title(page)).toContainText(vi['prep.xr150']);
  await button(page, vi['title.go']).click();
  await expect(title(page)).toHaveCount(0, { timeout: 60_000 });
  expect(await stored(page, SAVE)).toMatchObject({
    difficultyId: 'real',
    bikeId: 'xr150',
    inventory: { water: 1 },
  });
});

test('an unfinished trip is offered first and cannot be lost by accident', async ({ page }) => {
  await page.goto('/');
  await button(page, vi['title.go']).click();
  await expect(title(page)).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(() => riding(page)).not.toBeNull();
  const before = (await riding(page))!;

  await page.reload();
  await expect(button(page, vi['title.resume'])).toBeFocused();
  await expect(button(page, vi['title.go'])).toHaveCount(0);
  await expect(title(page)).toContainText('km');
  // Chuyến đã có mùa và giờ riêng nên không cho đổi ở đây.
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect(button(page, vi['title.season.lua-chin'])).toHaveCount(0);
  await page.screenshot({ path: 'screenshots/t39-title-resume.png' });

  await button(page, vi['prep.newTrip']).click();
  await expect(title(page)).toContainText(vi['prep.eraseTrip']);
  await button(page, vi['prep.cancelNew']).click();
  expect(await stored(page, SAVE)).toMatchObject({ tripId: before.tripId });
  await button(page, vi['title.resume']).click();
  await expect(title(page)).toHaveCount(0, { timeout: 60_000 });
  expect((await riding(page))?.tripId).toBe(before.tripId);

  await page.reload();
  await button(page, vi['prep.newTrip']).click();
  await button(page, vi['prep.confirmNew']).click();
  expect(await stored(page, SAVE)).toBeNull();
  await expect(button(page, vi['title.go'])).toBeFocused();
  await expect(hour(page)).toBeVisible();
});

test('friends: the lobby opens from the title screen and returns to it', async ({ page }) => {
  await page.goto('/?net=local&title=1');
  await button(page, vi['title.invite']).click();
  await expect(page.getByLabel(vi['group.nickname'])).toBeVisible({ timeout: 60_000 });
  await button(page, vi['group.back']).click();
  await expect(title(page)).toBeVisible();
  await expect(button(page, vi['title.invite'])).toBeFocused();
});

test('friends: without a server the button is off and says why', async ({ page }) => {
  await page.goto('/');
  await expect(button(page, vi['title.invite'])).toBeDisabled();
  await expect(title(page)).toContainText(vi['group.unavailable']);
});

test('friends: an unfinished group trip can be reached from the title screen', async ({ page }) => {
  const sim = createInitialState(
    {
      id: 'phuot',
      fuelMul: 1,
      staminaMul: 1,
      hungerMul: 1,
      wearMul: 1,
      failureMul: 1,
      fuelCanRunOut: true,
      failuresEnabled: true,
      fastTravel: true,
      startMoneyVnd: 2_000_000,
    },
    1,
    6,
  );
  const save: SaveGame = {
    version: SAVE_VERSION,
    savedAt: 1,
    tripId: 'group-trip',
    seed: 1,
    difficultyId: 'phuot',
    bikeId: 'wave',
    realWeather: false,
    sim,
    ride: { distM: 1234, lateralM: 0 },
    inventory: {},
    eventState: initEventState(1),
    pendingEventIds: [],
    stats: initTripStats(sim.clockMin),
  };
  const group: GroupSave = { version: 1, roomCode: 'ABC234', save };
  await page.addInitScript(
    (value) => localStorage.setItem('phuot-chibi:group-save:v1', value),
    JSON.stringify(group),
  );
  await page.goto('/?net=local&title=1');
  await button(page, vi['group.rejoinTitle'].replace('{code}', 'ABC234')).click();
  await expect(page.getByTestId('group-rejoin-card')).toBeVisible({ timeout: 60_000 });
});

test('the passport opens over the title screen and gives the focus back', async ({ page }) => {
  await page.goto('/');
  await button(page, vi['title.passport']).click();
  await expect(page.getByRole('dialog', { name: vi['passport.title'] })).toBeVisible({
    timeout: 60_000,
  });
  await button(page, vi['passport.close']).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button(page, vi['title.passport'])).toBeFocused();
});

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 844, height: 390 },
  { width: 667, height: 375 },
  { width: 390, height: 844 },
  { width: 360, height: 640 },
]) {
  test(`everything fits and can be touched at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(title(page)).toBeVisible();
    const size = `${viewport.width}x${viewport.height}`;
    for (const messages of [vi, en]) {
      const language = messages === vi ? 'vi' : 'en';
      await button(page, vi[`locale.${language}Label`])
        .or(button(page, en[`locale.${language}Label`]))
        .click();
      await expect(button(page, messages['title.go'])).toBeVisible();
      const controls = title(page).locator('button, input[type="range"]');
      expect(await controls.count()).toBeGreaterThanOrEqual(13);
      for (const control of await controls.all()) {
        const name = (await control.textContent()) || (await control.getAttribute('aria-label'));
        await expect(control, `${name}`).toBeInViewport({ ratio: 1 });
        const box = (await control.boundingBox())!;
        expect(box.height, `${name}`).toBeGreaterThanOrEqual(44);
        expect(box.width, `${name}`).toBeGreaterThanOrEqual(44);
        expect(
          await control.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
          `${name} is cut off`,
        ).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
      await page.screenshot({ path: `screenshots/t39-title-${size}-${language}.png` });
    }
  });
}
