import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';

const base = [
  'sticker-km-0',
  'sticker-cot-co',
  'moc-khoa-qua-con',
  'vong-tay-chi-mau',
  'khan-tho-cam',
];
for (const head of ['non-la', 'hoa-cai-mu']) {
  test(`keepsakes gallery ${head}`, async ({ page }) => {
    await mkdir('screenshots', { recursive: true });
    await page.addInitScript(
      (ids) => {
        for (const key of ['keepsakes', 'worn'])
          localStorage.setItem(`phuot-chibi:${key}:v1`, JSON.stringify({ version: 1, ids }));
      },
      [...base, head],
    );
    await page.setViewportSize({ width: 1240, height: 1100 });
    for (const view of ['rear', 'front']) {
      await page.goto(`/?characters=1&view=${view}`);
      await expect(page.locator('[data-character][data-ready="true"]')).toHaveCount(19);
      await page
        .getByTestId('character-gallery')
        .screenshot({ path: `screenshots/keepsakes-${head}-${view}.png` });
    }
    await page
      .getByTestId('female-twin-buns-standing')
      .screenshot({ path: `screenshots/keepsakes-${head}-standing.png` });
  });
}

test('worn items are visible in the ride and received by friends', async ({ page: a, context }) => {
  test.setTimeout(300_000);
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const ids = [...base, 'non-la'];
  await a.addInitScript((ids) => {
    for (const key of ['keepsakes', 'worn'])
      localStorage.setItem(`phuot-chibi:${key}:v1`, JSON.stringify({ version: 1, ids }));
  }, ids);
  const b = await context.newPage();
  await a.goto('/?net=local&km=0.02&skipPrep=0&weather=clear');
  await b.goto('/?net=local&skipPrep=0&weather=clear');
  for (const page of [a, b]) await page.getByRole('button', { name: vi['group.entry'] }).click();
  await a.getByLabel(vi['group.nickname']).fill('Minh');
  await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
  const code = await a.getByTestId('room-code').innerText();
  const userId = await a.evaluate(() => sessionStorage.getItem('phuot-chibi:local-user'));
  await b.getByLabel(vi['group.nickname']).fill('Lan');
  await b.getByLabel(vi['group.code'], { exact: true }).fill(code);
  await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
  await expect(a.getByTestId('member-count')).toHaveText('2/10 người', { timeout: 60_000 });
  await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const page of [a, b]) {
    await expect(page.getByTestId('group-banner')).toContainText(code, { timeout: 60_000 });
    for (let step = 0; step < 3; step++)
      await page.getByRole('button', { name: vi['prep.next'] + ' →', exact: true }).click();
    await page.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 60_000,
    });
  }
  await expect(a.locator('[data-world-ready]')).toHaveAttribute('data-keepsakes', ids.join(' '));
  await expect
    .poll(
      async () =>
        JSON.parse(
          (await b.locator('[data-world-ready]').getAttribute('data-friend-keepsakes')) ?? '[]',
        ),
      { timeout: 60_000 },
    )
    .toContainEqual({ userId, keepsakes: ids });
  await b.screenshot({ path: 'screenshots/keepsakes-group.png' });
});
