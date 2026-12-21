import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';
import { bikes } from '@phuot/content';

test('lobby tandem invitation, decline, unpair and shared preparation', async ({
  page: a,
  context,
}) => {
  test.setTimeout(240000);
  await mkdir('screenshots', { recursive: true });
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const b = await context.newPage();
  for (const page of [a, b]) {
    await page.goto('/?net=local');
    await expect(page.getByText(vi['tandem.bike'], { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: vi['group.entry'] }).click();
  }
  await a.getByLabel(vi['group.nickname']).fill('Minh');
  await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
  const code = (await a.getByTestId('room-code').textContent())!;
  await b.getByLabel(vi['group.nickname']).fill('Lan');
  await b.getByLabel(vi['group.code'], { exact: true }).fill(code);
  await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
  await expect(a.locator('.group-members li')).toHaveCount(2);
  await a.getByRole('button', { name: vi['tandem.invite'] }).click();
  await a.getByRole('button', { name: vi['tandem.meFirst'] }).click();
  await expect(b.getByTestId('tandem-invitation')).toContainText('Minh');
  await b.getByTestId('tandem-invitation').scrollIntoViewIfNeeded();
  await b.screenshot({ path: 'screenshots/tandem-invitation.png' });
  await b.getByRole('button', { name: vi['tandem.decline'] }).click();
  await expect(a.getByRole('button', { name: vi['tandem.invite'] })).toBeVisible();
  await b.getByRole('button', { name: vi['tandem.invite'] }).click();
  await b.getByRole('button', { name: vi['tandem.youFirst'] }).click();
  await a.getByRole('button', { name: vi['tandem.accept'] }).click();
  for (const page of [a, b])
    await expect(page.getByTestId('tandem-paired')).toContainText('Minh lái trước');
  await a.getByRole('button', { name: vi['tandem.unpair'] }).click();
  for (const page of [a, b]) await expect(page.getByTestId('tandem-paired')).toHaveCount(0);
  await a.getByRole('button', { name: vi['tandem.invite'] }).click();
  await a.getByRole('button', { name: vi['tandem.meFirst'] }).click();
  await b.getByRole('button', { name: vi['tandem.accept'] }).click();
  await expect(a.getByTestId('tandem-paired')).toBeVisible();
  await a.getByTestId('tandem-paired').scrollIntoViewIfNeeded();
  await a.screenshot({ path: 'screenshots/tandem-paired.png' });
  await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const page of [a, b]) {
    await expect(page.getByTestId('group-banner')).toBeVisible();
    await page.getByRole('button', { name: vi['prep.next'] }).click();
    await expect(page.getByRole('button', { name: vi['tandem.unpair'] })).toHaveCount(0);
  }
  const bike = bikes.find((entry) => entry.id !== 'wave')!;
  await a
    .getByRole('button', { name: new RegExp(vi[`prep.${bike.id}` as keyof typeof vi]) })
    .click();
  const formatMoney = (amount: number) => `${amount.toLocaleString('vi-VN')} ${vi['poi.currency']}`;
  for (const [page, role] of [
    [a, 'driver'],
    [b, 'passenger'],
  ] as const) {
    await expect(page.getByTestId('tandem-bike')).toContainText(
      vi[`prep.${bike.id}` as keyof typeof vi],
    );
    await expect(page.getByTestId('tandem-bike')).toContainText(
      formatMoney(
        role === 'driver' ? Math.ceil(bike.rentalVnd / 2) : Math.floor(bike.rentalVnd / 2),
      ),
    );
    if (role === 'passenger') {
      await expect(page.locator('.prep-grid button')).toHaveCount(0);
      await expect(page.locator('.prep-maintenance')).toHaveCount(0);
    }
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.getByTestId('tandem-bike').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `screenshots/tandem-prep-${role}.png` });
    await page.getByRole('button', { name: vi['prep.next'] }).click();
    await page.getByRole('button', { name: vi['prep.next'] }).click();
    await expect(page.getByTestId('tandem-bike')).toContainText(formatMoney(bike.rentalVnd));
  }
});
