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
  // Slow frames need room for both the sync checks and distance-based braking steps.
  test.setTimeout(240_000);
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
  // Advance by distance, never by a rounded speed threshold. Short advances bound
  // braking distance even when input and telemetry each wait for a slow frame.
  while ((await gapM()) > 50) {
    const nextKm = (Math.round(Number(await b.getByTestId('km').textContent()) * 100) + 1) / 100;
    await b.keyboard.down('ArrowUp');
    try {
      await expect
        .poll(async () => Number(await b.getByTestId('km').textContent()), {
          timeout: 30_000,
          intervals: [100],
        })
        .toBeGreaterThanOrEqual(nextKm);
    } finally {
      await b.keyboard.up('ArrowUp');
    }
    await b.keyboard.down('ArrowDown');
    try {
      await expect
        .poll(async () => Number(await world(b).getAttribute('data-ride-speed')), {
          timeout: 30_000,
          intervals: [100],
        })
        .toBe(0);
    } finally {
      await b.keyboard.up('ArrowDown');
    }
  }
  await b.keyboard.down('ArrowDown');
  try {
    await expect
      .poll(async () => Number(await world(b).getAttribute('data-ride-speed')), {
        timeout: 30_000,
        intervals: [100],
      })
      .toBe(0);
    await expect(world(b)).toHaveAttribute('data-friends', '1');
    // Both distances are rounded to 10m; allow telemetry and braking headroom.
    await expect.poll(gapM).toBeGreaterThanOrEqual(5);
    await expect.poll(gapM).toBeLessThanOrEqual(60);
    await b.screenshot({ path: 'screenshots/group-ride-friend.png' });
  } finally {
    await b.keyboard.up('ArrowDown');
  }
  await a.close();
  await expect(world(b)).toHaveAttribute('data-friends', '0', { timeout: 8000 });
});
