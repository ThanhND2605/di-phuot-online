import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';

const minimalStyle = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f2f1dc' } }],
};

test('group lag and distant friend dot disappear when the leader leaves', async ({
  page: a,
  context,
}) => {
  test.setTimeout(120_000);
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: minimalStyle }),
  );
  const b = await context.newPage();
  // km normally skips preparation; keep it open so the host can enter the lobby.
  await a.goto('/?net=local&km=3&skipPrep=0');
  await b.goto('/?net=local');
  for (const page of [a, b]) {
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
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 30_000,
    });
  }
  // Guard the existing URL behavior before testing the HUD; never compensate in production code.
  await expect
    .poll(async () => Number(await a.getByTestId('km').textContent()))
    .toBeGreaterThanOrEqual(3);
  await expect.poll(async () => Number(await b.getByTestId('km').textContent())).toBeLessThan(1);
  await expect(b.getByTestId('group-lag')).toContainText('Bạn đang tụt lại 3,0 km so với đoàn', {
    timeout: 15_000,
  });
  await expect(a.getByTestId('group-lag')).toContainText('Lan đang tụt lại 3,0 km');
  await expect(b.getByTestId('group-lag')).toHaveAttribute('role', 'status');
  await expect(b.getByTestId('group-lag')).toHaveAttribute('aria-live', 'polite');
  const map = b.getByTestId('minimap-slot');
  await expect(map).toHaveAttribute('data-minimap-status', 'ready', { timeout: 30_000 });
  await expect(map).toHaveAttribute('data-friend-dots', '1');
  const friend = map.locator('.hud-map-friend[title="Minh"]');
  await expect(friend).toBeVisible();
  const dotBox = (await friend.boundingBox())!;
  const mapBox = (await map.boundingBox())!;
  expect(dotBox.x).toBeGreaterThanOrEqual(mapBox.x);
  expect(dotBox.x + dotBox.width).toBeLessThanOrEqual(mapBox.x + mapBox.width);
  expect(dotBox.y).toBeGreaterThanOrEqual(mapBox.y);
  expect(dotBox.y + dotBox.height).toBeLessThanOrEqual(mapBox.y + mapBox.height);
  // Far friends remain on the map even when their world model is culled.
  await expect(b.locator('[data-world-ready]')).toHaveAttribute('data-friends', '0');
  await mkdir('screenshots', { recursive: true });
  await b.screenshot({ path: 'screenshots/group-hud-lag.png' });
  await a.close();
  await expect(map).toHaveAttribute('data-friend-dots', '0', { timeout: 10_000 });
  await expect(b.getByTestId('group-lag')).toHaveCount(0);
  await expect(friend).toHaveCount(0);
});

test('solo ride has no group warning or friend dots', async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: minimalStyle }),
  );
  await page.goto('/?km=0');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('group-lag')).toHaveCount(0);
  await expect(page.getByTestId('minimap-slot')).toHaveAttribute('data-friend-dots', '0');
});
