import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type { SeasonId } from '@phuot/shared';
import { vi } from '../src/i18n/vi';
import { openPrep } from './open-prep';

const season = (page: Page, id: SeasonId) => page.locator(`input[name="season"][value="${id}"]`);
const next = (page: Page) => page.getByRole('button', { name: vi['prep.next'] }).click();

async function receipt(page: Page) {
  for (let step = 0; step < 3; step++) await next(page);
}

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(90_000);
  // Chỉ cố định Date để vòng vẽ và timer của mô phỏng vẫn chạy bình thường.
  await page.clock.setFixedTime(new Date('2026-12-04T12:00:00+07:00'));
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
});

test('December defaults to mustard flowers and season cards fit desktop and mobile', async ({
  page,
}) => {
  await mkdir('screenshots', { recursive: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openPrep(page);
  await expect(season(page, 'hoa-cai')).toBeChecked();
  await expect(page.getByRole('radio')).toHaveCount(6);
  await page.locator('.season-picker').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'screenshots/t21-season-prep.png' });
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
    for (const card of await page.locator('.season-option').all()) {
      await card.scrollIntoViewIfNeeded();
      await expect(card).toBeInViewport();
      expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      );
    }
  }
  await page.locator('.season-option').first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'screenshots/t21-season-prep-mobile.png' });
});

test('another season disables and clears real weather and is persisted in the solo save', async ({
  page,
}) => {
  await openPrep(page);
  await receipt(page);
  const weather = page.getByRole('checkbox', { name: vi['weather.toggle'] });
  await expect(weather).toBeEnabled();
  await weather.check();
  await page.getByRole('button', { name: `1 · ${vi['prep.step1']}` }).click();
  await season(page, 'hoa-dao').check();
  await receipt(page);
  await expect(weather).toBeDisabled();
  await expect(weather).not.toBeChecked();
  await expect(page.getByText(vi['season.weatherHint'])).toBeVisible();
  // Quay lại mùa thật cũng không tự bật lại lựa chọn người chơi đã bỏ.
  await page.getByRole('button', { name: `1 · ${vi['prep.step1']}` }).click();
  await season(page, 'hoa-cai').check();
  await receipt(page);
  await expect(weather).toBeEnabled();
  await expect(weather).not.toBeChecked();
  await page.getByRole('button', { name: `1 · ${vi['prep.step1']}` }).click();
  await season(page, 'hoa-dao').check();
  await receipt(page);
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  await expect(page.locator('.prep-screen')).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('phuot-chibi:save:v1')))
    .not.toBeNull();
  const saved: unknown = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('phuot-chibi:save:v1') ?? 'null'),
  );
  expect(saved).toMatchObject({ seasonId: 'hoa-dao', realWeather: false });
});

test('local lobby shares the host season and locks it for both riders', async ({
  page,
  context,
}) => {
  await page.goto('/?net=local');
  await page.getByRole('button', { name: vi['group.entry'] }).click();
  await page.getByLabel(vi['group.nickname']).fill('Minh');
  await season(page, 'hoa-dao').check();
  await page.getByRole('button', { name: vi['group.create'], exact: true }).click();
  await expect(page.getByTestId('room-season')).toContainText(vi['season.hoa-dao.name']);
  const code = (await page.getByTestId('room-code').textContent())!;
  const member = await context.newPage();
  await member.clock.setFixedTime(new Date('2026-12-04T12:00:00+07:00'));
  await member.goto('/?net=local');
  await member.getByRole('button', { name: vi['group.entry'] }).click();
  await member.getByLabel(vi['group.nickname']).fill('Lan');
  await member.getByLabel(vi['group.code'], { exact: true }).fill(code);
  await member.getByRole('button', { name: vi['group.join'], exact: true }).click();
  await expect(member.getByTestId('room-season')).toContainText(vi['season.hoa-dao.name']);
  await expect(member.getByRole('radio')).toHaveCount(0);
  await expect(page.getByTestId('member-count')).toContainText('2/10');
  await page.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const rider of [page, member]) {
    await expect(rider.getByTestId('prep-room-season')).toContainText(vi['season.hoa-dao.name']);
    await expect(rider.getByRole('radio')).toHaveCount(0);
    await receipt(rider);
    await expect(rider.getByRole('checkbox', { name: vi['weather.toggle'] })).toBeDisabled();
  }
});
