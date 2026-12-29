import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';

test('group entry, shared lobby, departure and presence', async ({ page: a, context }) => {
  test.setTimeout(90000);
  await mkdir('screenshots', { recursive: true });
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const b = await context.newPage();
  for (const page of [a, b]) {
    await page.goto('/?net=local');
    await page.getByRole('button', { name: vi['group.entry'] }).click();
    await expect(page.getByLabel(vi['group.nickname'])).toBeVisible();
  }
  await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
  await expect(a.getByRole('alert')).toHaveText(vi['group.error.invalidNickname']);
  await a.getByLabel(vi['group.nickname']).fill('Minh');
  await a.getByRole('button', { name: vi['prep.real'], exact: true }).click();
  await a.screenshot({ path: 'screenshots/lobby-entry.png' });
  await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
  const code = (await a.getByTestId('room-code').textContent())!;
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  await expect(a.locator('.group-members li').first()).toContainText('Minh');
  await expect(a.locator('.group-members li').first()).toContainText(vi['group.host']);
  await expect(a.locator('.group-members li').first()).toContainText(vi['group.you']);
  await b.getByLabel(vi['group.nickname']).fill('Lan');
  await b
    .getByLabel(vi['group.code'], { exact: true })
    .fill(code === 'ZZZZZZ' ? 'YYYYYY' : 'ZZZZZZ');
  await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
  await expect(b.getByRole('alert')).toHaveText(vi['group.error.notFound']);
  await b.getByLabel(vi['group.code'], { exact: true }).fill(code.toLowerCase());
  await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
  for (const page of [a, b]) {
    await expect(page.getByTestId('member-count')).toHaveText('2/10 người');
    await expect(page.locator('.group-members li')).toHaveCount(2);
    await expect(page.locator('.group-members li').nth(0)).toContainText(vi['group.host']);
    await expect(page.locator('.group-members li').nth(1)).not.toContainText(vi['group.host']);
    await expect(page.locator('.group-members li').nth(0)).toContainText('Minh');
    await expect(page.locator('.group-members li').nth(1)).toContainText('Lan');
  }
  await expect(b.getByRole('button', { name: vi['group.start'], exact: true })).toHaveCount(0);
  await a.screenshot({ path: 'screenshots/lobby-room-desktop.png' });
  await b.setViewportSize({ width: 375, height: 812 });
  await b.screenshot({ path: 'screenshots/lobby-room-mobile.png' });
  expect(await b.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const page of [a, b]) {
    await expect(page.getByTestId('group-banner')).toContainText(code);
    const real = page
      .getByRole('button', { name: new RegExp(vi['prep.real']) })
      .filter({ has: page.locator('strong') });
    await expect(real).toBeDisabled();
    await expect(real).toHaveAttribute('aria-pressed', 'true');
  }
  await a.screenshot({ path: 'screenshots/group-prep.png' });
  await b.getByRole('button', { name: vi['group.leave'], exact: true }).click();
  await expect(a.getByTestId('group-banner')).toContainText('1 người', { timeout: 6000 });
});
