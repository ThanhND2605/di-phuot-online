import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';

const world = (page: Page) => page.locator('[data-world-ready]');
async function friendKm(page: Page, id: string) {
  const value = await world(page).getAttribute('data-friend-km');
  const entry = value?.split(',').find((entry) => entry.startsWith(id + ':'));
  return entry ? Number(entry.slice(id.length + 1)) : -1;
}

test('two riders share motion, readable names and departure', async ({ page: a, context }) => {
  test.setTimeout(120_000);
  await mkdir('screenshots', { recursive: true });
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const b = await context.newPage();
  for (const page of [a, b]) {
    await page.goto('/?net=local');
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
  // Read the transport identity without importing a second Vite/HMR module instance.
  const id = (await a.evaluate(() => sessionStorage.getItem('phuot-chibi:local-user')))!;
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  await expect(world(b)).toHaveAttribute('data-friends', '1');
  const initial = await friendKm(b, id);
  await a.keyboard.down('ArrowUp');
  await expect.poll(() => friendKm(b, id), { timeout: 30_000 }).toBeGreaterThan(initial + 0.01);
  const moving = await friendKm(b, id);
  await expect.poll(() => friendKm(b, id), { timeout: 20_000 }).toBeGreaterThan(moving);
  await a.keyboard.up('ArrowUp');
  // On a downhill slope throttle release still coasts; brake to test a real stopped rider.
  await a.keyboard.down('ArrowDown');
  await expect
    .poll(async () => Number(await world(a).getAttribute('data-ride-speed')), {
      timeout: 20_000,
    })
    .toBe(0);
  await a.keyboard.up('ArrowDown');
  await b.waitForTimeout(2000);
  const stopped = await friendKm(b, id);
  const actual = Number(await a.getByTestId('km').textContent());
  expect(Math.abs(stopped - actual)).toBeLessThan(0.1);
  await b.waitForTimeout(2000);
  expect(await friendKm(b, id)).toBe(stopped);
  // Leave enough approach distance even when the earlier sync assertions finish quickly.
  await a.keyboard.down('ArrowUp');
  await expect
    .poll(() => friendKm(b, id), { timeout: 30_000, intervals: [100] })
    .toBeGreaterThanOrEqual(actual + 0.03);
  await a.keyboard.up('ArrowUp');
  await a.keyboard.down('ArrowDown');
  await expect
    .poll(async () => Number(await world(a).getAttribute('data-ride-speed')), {
      timeout: 20_000,
    })
    .toBe(0);
  await a.keyboard.up('ArrowDown');
  await expect.poll(() => friendKm(b, id)).toBe(Number(await a.getByTestId('km').textContent()));
  const gapM = async () =>
    Math.round(((await friendKm(b, id)) - Number(await b.getByTestId('km').textContent())) * 1000);
  // Short low-speed approaches leave braking room despite coarse telemetry and slow frames.
  while ((await gapM()) > 30) {
    const approachSpeed = (await gapM()) > 60 ? 8 : 1;
    await b.keyboard.down('ArrowUp');
    await expect
      .poll(async () => Number(await world(b).getAttribute('data-ride-speed')), {
        timeout: 20_000,
        intervals: [100],
      })
      .toBeGreaterThanOrEqual(approachSpeed);
    await b.keyboard.up('ArrowUp');
    await b.keyboard.down('ArrowDown');
    await expect
      .poll(async () => Number(await world(b).getAttribute('data-ride-speed')), {
        timeout: 20_000,
        intervals: [100],
      })
      .toBe(0);
    await b.keyboard.up('ArrowDown');
  }
  await expect
    .poll(async () => Number(await b.getByTestId('km').textContent()), {
      timeout: 30_000,
      intervals: [100],
    })
    .toBeGreaterThan(actual - 0.03);
  await expect(world(b)).toHaveAttribute('data-friends', '1');
  // Telemetry is rounded to 10m; a 20–30m reported gap leaves room for rounding error.
  await expect.poll(gapM).toBeGreaterThanOrEqual(20);
  await expect.poll(gapM).toBeLessThanOrEqual(30);
  await b.screenshot({ path: 'screenshots/group-ride-friend.png' });
  await a.close();
  await expect(world(b)).toHaveAttribute('data-friends', '0', { timeout: 8000 });
});
