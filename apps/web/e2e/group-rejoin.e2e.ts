import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type { GroupSave } from '@phuot/shared';
import { vi } from '../src/i18n/vi';

const saveKey = 'phuot-chibi:group-save:v1';
const world = (page: Page) => page.locator('[data-world-ready]');
async function readSave(page: Page): Promise<GroupSave | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, saveKey);
}
async function friendKm(page: Page, id: string) {
  const value = await world(page).getAttribute('data-friend-km');
  const entry = value?.split(',').find((entry) => entry.startsWith(id + ':'));
  return entry ? Number(entry.slice(id.length + 1)) : -1;
}

test('reload restores group progress and presence; expired room can be discarded', async ({
  page: a,
  context,
}) => {
  test.setTimeout(150_000);
  await mkdir('screenshots', { recursive: true });
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const b = await context.newPage();
  for (const page of [a, b]) {
    await page.goto('/?net=local');
    await expect(page.getByTestId('group-rejoin-card')).toHaveCount(0);
    await page.getByRole('button', { name: vi['group.entry'] }).click();
  }
  await a.getByLabel(vi['group.nickname']).fill('Minh');
  await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
  const code = (await a.getByTestId('room-code').textContent())!;
  await b.getByLabel(vi['group.nickname']).fill('Lan');
  await b.getByLabel(vi['group.code'], { exact: true }).fill(code);
  await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
  await expect(a.getByTestId('member-count')).toHaveText('2/10 người');
  await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const page of [a, b]) {
    await expect(page.getByTestId('group-banner')).toContainText(code);
    for (let step = 0; step < 3; step++) {
      await page.getByRole('button', { name: vi['prep.next'] + ' →', exact: true }).click();
    }
    await page.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
    await expect(page.locator('.prep-screen')).toBeHidden();
    await expect(world(page)).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  }
  const id = (await a.evaluate(() => sessionStorage.getItem('phuot-chibi:local-user')))!;
  await a.keyboard.down('ArrowUp');
  await expect.poll(() => friendKm(b, id), { timeout: 30_000 }).toBeGreaterThan(0.03);
  await a.keyboard.up('ArrowUp');
  await a.keyboard.down('ArrowDown');
  await expect.poll(async () => Number(await world(a).getAttribute('data-ride-speed'))).toBe(0);
  await a.keyboard.up('ArrowDown');
  // Pausing and hiding records a stable snapshot using the production save lifecycle.
  await a.locator('.backpack-toggle').click();
  await a.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const km = Number(await a.getByTestId('km').textContent());
  await expect.poll(async () => (await readSave(a))?.save.ride.distM).toBeGreaterThan(30);
  const saved = (await readSave(a))!;
  expect(Math.abs(saved.save.ride.distM / 1000 - km)).toBeLessThan(0.011);
  await a.reload();
  const card = a.getByTestId('group-rejoin-card');
  // The card renders only after the reloaded world finishes loading, which can exceed 5 s on CI.
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card).toContainText(code);
  await expect(card).toContainText(`km ${(saved.save.ride.distM / 1000).toFixed(1)}`);
  await expect(card.getByLabel(vi['group.nickname'])).toHaveValue('Lan');
  await card.getByLabel(vi['group.nickname']).fill('Minh');
  await expect(
    card.getByRole('button', { name: vi['group.rejoin'], exact: true }),
  ).toBeInViewport();
  await expect(
    card.getByRole('button', { name: vi['group.discard'], exact: true }),
  ).toBeInViewport();
  await a.screenshot({ path: 'screenshots/group-rejoin-card.png' });
  await card.getByRole('button', { name: vi['group.rejoin'], exact: true }).click();
  await expect(a.locator('.prep-screen')).toBeHidden();
  const restored = Number(await a.getByTestId('km').textContent());
  expect(Math.abs(restored - saved.save.ride.distM / 1000)).toBeLessThan(0.015);
  await expect(world(b)).toHaveAttribute('data-friends', '1');
  await expect.poll(async () => Math.abs((await friendKm(b, id)) - restored)).toBeLessThan(0.02);
  // Tabs share localStorage, so B's own group saves would race with the fixture below.
  await b.close();

  // Edit while preparing so the live session's pagehide save cannot overwrite the fixture.
  await a.reload();
  await expect(card).toBeVisible({ timeout: 30_000 });
  const missingCode = code === 'ZZZZZZ' ? 'YYYYYY' : 'ZZZZZZ';
  await a.evaluate(
    ({ key, missingCode }) => {
      const saved: GroupSave = JSON.parse(localStorage.getItem(key)!);
      saved.roomCode = missingCode;
      localStorage.setItem(key, JSON.stringify(saved));
    },
    { key: saveKey, missingCode },
  );
  const soloBefore = await a.evaluate(() => localStorage.getItem('phuot-chibi:save:v1'));
  await a.reload();
  await expect(card).toContainText(missingCode, { timeout: 30_000 });
  await card.getByRole('button', { name: vi['group.rejoin'], exact: true }).click();
  await expect(card.getByRole('alert')).toHaveText(vi['group.rejoinNotFound']);
  await card.getByRole('button', { name: vi['group.discard'], exact: true }).click();
  await expect(card).toHaveCount(0);
  expect(await readSave(a)).toBeNull();
  expect(await a.evaluate(() => localStorage.getItem('phuot-chibi:save:v1'))).toBe(soloBefore);
  await a.reload();
  await expect(card).toHaveCount(0);
});

test('without a group save preparation still starts a solo ride', async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.goto('/?net=local');
  expect(await readSave(page)).toBeNull();
  await expect(page.getByTestId('group-rejoin-card')).toHaveCount(0);
  for (let step = 0; step < 3; step++) {
    await page.getByRole('button', { name: vi['prep.next'] + ' →', exact: true }).click();
  }
  await page.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
  await expect(page.locator('.prep-screen')).toBeHidden();
  await expect(world(page)).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await expect(world(page)).toHaveAttribute('data-friends', '0');
});
