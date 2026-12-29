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
  await expect(title(page)).toHaveCount(0, { timeout: 60_000 });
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

/** Chuyến đang dở thật, do game tự ghi, để các ca dưới sửa đúng một chỗ rồi thử. */
async function leaveTrip(page: Page) {
  await page.goto('/');
  await button(page, vi['title.go']).click();
  await expect(title(page)).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(() => riding(page)).not.toBeNull();
  // Rời trang trước khi sửa bản lưu, nếu không lần lưu lúc đóng trang sẽ ghi đè chỗ vừa sửa.
  await page.goto('/?characters=1');
  return (await stored(page, SAVE)) as SaveGame;
}
const keep = (page: Page, raw: string) =>
  page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [SAVE, raw]);
const raw = (page: Page) => page.evaluate((key) => localStorage.getItem(key), SAVE);

test('a double press on "new trip" does not erase the trip', async ({ page }) => {
  const save = await leaveTrip(page);
  await page.goto('/');
  await button(page, vi['prep.newTrip']).dblclick();
  await page.waitForTimeout(300);
  expect(await stored(page, SAVE)).toMatchObject({ tripId: save.tripId });
  await page.reload();
  // Giữ phím Enter cũng sinh ra nhiều lần bấm liên tiếp.
  await button(page, vi['prep.newTrip']).focus();
  for (let press = 0; press < 5; press++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  expect(await stored(page, SAVE)).toMatchObject({ tripId: save.tripId });
});

for (const [name, spoil] of [
  [
    'a bike the game no longer has',
    (save: SaveGame) => JSON.stringify({ ...save, bikeId: 'gone' }),
  ],
  ['a newer version of the game', (save: SaveGame) => JSON.stringify({ ...save, version: 99 })],
  ['a field this version does not know', (save: SaveGame) => JSON.stringify({ ...save, later: 1 })],
  ['a damaged file', () => '{broken'],
] as const)
  test(`a trip that cannot be opened is not replaced without asking: ${name}`, async ({ page }) => {
    const spoiled = spoil(await leaveTrip(page));
    await keep(page, spoiled);
    await page.goto('/');
    const resume = button(page, vi['title.resume']);
    if (await resume.isEnabled({ timeout: 1000 }).catch(() => false)) await resume.dblclick();
    await expect(title(page).getByRole('alert')).toContainText(vi['prep.resumeUnavailable'], {
      timeout: 60_000,
    });
    await expect(button(page, vi['title.go'])).toHaveCount(0);
    expect(await raw(page)).toBe(spoiled);
    await button(page, vi['prep.newTrip']).click();
    expect(await raw(page)).toBe(spoiled);
    await button(page, vi['prep.confirmNew']).click();
    expect(await raw(page)).toBeNull();
    await expect(title(page).getByRole('alert')).toHaveCount(0);
    await button(page, vi['title.go']).click();
    await expect(title(page)).toHaveCount(0, { timeout: 60_000 });
  });

test('a trip begun in another tab is offered, not overwritten', async ({ context, page }) => {
  const save = await leaveTrip(page);
  await page.evaluate((key) => localStorage.removeItem(key), SAVE);
  await page.goto('/');
  await expect(button(page, vi['title.go'])).toBeVisible();
  // Ghi trong chính tab này không phát sự kiện storage: lúc bấm phải tự đọc lại.
  await keep(page, JSON.stringify(save));
  await button(page, vi['title.go']).click();
  await expect(button(page, vi['title.resume'])).toBeVisible({ timeout: 60_000 });
  expect(await stored(page, SAVE)).toMatchObject({ tripId: save.tripId });
  // Tab khác chạy tiếp chuyến đó: màn mở đầu phải theo bản mới nhất.
  const other = await context.newPage();
  await other.route('**/blank', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>blank</p>' }),
  );
  await other.goto('/blank');
  await keep(other, JSON.stringify({ ...save, ride: { ...save.ride, distM: 45_600 } }));
  await expect(title(page)).toContainText('45.6');
  await other.close();
  await button(page, vi['title.resume']).click();
  await expect(title(page)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('km')).toContainText('45.6');
});

test('the passport opened while the road loads is not closed by the earlier press', async ({
  page,
}) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/terrain/ha-giang/index.json*', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/');
  await button(page, vi['title.go']).click();
  await button(page, vi['title.passport']).click();
  const dialog = page.getByRole('dialog', { name: vi['passport.title'] });
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  release();
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });
  await page.waitForTimeout(500);
  await expect(dialog).toBeVisible();
  expect(await riding(page)).toBeNull();
  await button(page, vi['passport.close']).click();
  await expect(title(page)).toBeVisible();
});

test('a browser without WebGL gets a message and a working retry, not a frozen screen', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof original>
    ) {
      return String(args[0]).startsWith('webgl') ? null : original.apply(this, args);
    } as typeof original;
  });
  await page.goto('/');
  await expect(title(page).getByRole('alert')).toBeVisible({ timeout: 60_000 });
  const passport = button(page, vi['title.passport']);
  if (await passport.isEnabled()) await passport.click();
  await expect(button(page, vi['title.retry'])).toBeEnabled();
  await Promise.all([
    page.waitForEvent('framenavigated'),
    button(page, vi['title.retry']).click({ timeout: 5_000 }),
  ]);
});

test('riding shortcuts sleep under the title screen', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });
  await expect(button(page, vi['title.go'])).toBeFocused();
  for (const key of ['m', 'b', 'l', 'h', 'v', 'j', 'n', 'p', 't', 'e'])
    await page.keyboard.press(key);
  await page.keyboard.press('Tab');
  await expect(button(page, vi['title.go'])).not.toBeFocused();
  expect(await title(page).evaluate((element) => element.contains(document.activeElement))).toBe(
    true,
  );
  await expect(page.locator('.music-panel')).toHaveCount(0);
  await button(page, vi['title.go']).click();
  await expect(title(page)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator('.music-panel')).toHaveCount(0);
});

test('friends: a room opened from the title rides at the common hour and season', async ({
  page,
}) => {
  await page.goto('/?net=local&title=1');
  await hour(page).fill('1062');
  await button(page, vi['title.invite']).click();
  await page.getByLabel(vi['group.nickname']).fill('Minh', { timeout: 60_000 });
  await page.locator('input[name="season"][value="lua-chin"]').check();
  await button(page, vi['group.create']).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await button(page, vi['group.start']).click();
  await expect(page.getByTestId('prep-room-season')).toContainText(vi['season.lua-chin.name']);
  await expect(title(page)).toHaveCount(0);
  for (let step = 0; step < 3; step++) await button(page, `${vi['prep.next']} →`).click();
  await button(page, `${vi['prep.start']} →`).click();
  await expect.poll(async () => (await riding(page))?.clockMin ?? -1).toBeGreaterThanOrEqual(420);
  expect((await riding(page))!.clockMin).toBeLessThan(480);
  // Chuyến nhóm không được đổi lựa chọn dùng cho nút "Lên đường" một mình.
  expect(await stored(page, CHOICE)).toBeNull();
});

test('a playtest link leaves the last choice alone', async ({ page }) => {
  await page.goto('/?segment=lung-cu-cot-co');
  await expect(page.locator('.prep-screen')).toBeVisible({ timeout: 60_000 });
  for (let step = 0; step < 3; step++) await button(page, `${vi['prep.next']} →`).click();
  await button(page, `${vi['prep.start']} →`).click();
  await expect.poll(() => riding(page)).not.toBeNull();
  expect(await stored(page, CHOICE)).toBeNull();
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
  // Nút chỉ biết có máy chủ hay không sau khi phần game tải xong.
  await expect(button(page, vi['title.invite'])).toBeDisabled({ timeout: 60_000 });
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
  { width: 320, height: 568 },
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

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 960, height: 540 },
  { width: 844, height: 390 },
  { width: 667, height: 375 },
  { width: 360, height: 640 },
  { width: 320, height: 568 },
])
  test(`an unfinished trip fits too at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await leaveTrip(page);
    await page.setViewportSize(viewport);
    await page.goto('/');
    for (const step of ['resume', 'confirm']) {
      if (step === 'confirm') await button(page, vi['prep.newTrip']).click();
      for (const control of await title(page).locator('button').all()) {
        const name = (await control.textContent()) ?? '';
        await expect(control, `${step}: ${name}`).toBeInViewport({ ratio: 1 });
        const box = (await control.boundingBox())!;
        // Nút phải bấm được ở chính giữa, không bị nút hay chữ khác đè lên.
        expect(
          await control.evaluate(
            (element, [x, y]) => element.contains(document.elementFromPoint(x!, y!)),
            [box.x + box.width / 2, box.y + box.height / 2],
          ),
          `${step}: ${name} is covered`,
        ).toBe(true);
        expect(box.height, `${step}: ${name}`).toBeGreaterThanOrEqual(44);
      }
      await page.screenshot({
        path: `screenshots/t39-title-${step}-${viewport.width}x${viewport.height}.png`,
      });
    }
  });
