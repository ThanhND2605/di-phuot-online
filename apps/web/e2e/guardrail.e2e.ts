import { expect, test } from '@playwright/test';
import { vi } from '../src/i18n/vi';

test('stone walls and red white posts are visible along a real guard span', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  const { id, km, side } = await page.evaluate(async () => {
    const moduleUrl = '/@id/@phuot/content';
    const content = (await import(/* @vite-ignore */ moduleUrl)) as typeof import('@phuot/content');
    const segment = content.haGiangGuardRails.segments.find((entry) => entry.id === 'ha-giang')!;
    const span = segment.spans[0]!;
    return { id: segment.id, km: (span.fromM + span.toM) / 2000, side: span.side };
  });
  await page.goto(`/?segment=${id}&km=${km}&skipPrep=1&hour=10&weather=clear`);
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
  await expect
    .poll(async () => Number(await world.getAttribute('data-guard-rails')))
    .toBeGreaterThan(0);
  await expect
    .poll(async () => Number(await world.getAttribute('data-guard-near')))
    .toBeGreaterThan(0);
  await page.waitForTimeout(2000);
  const box = await page.getByTestId('game-canvas').boundingBox();
  if (!box) throw new Error('Missing game canvas');
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.4;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + (side * Math.PI) / 3 / 0.006, y + 50, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(1500);
  await test.info().attach('guard-near', {
    body: (await world.getAttribute('data-guard-near')) ?? '',
    contentType: 'text/plain',
  });
  await page.screenshot({ path: 'screenshots/guardrail.png' });
  expect(errors).toEqual([]);
});

test('wall approach causes a real collision within three seconds of departure', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/?wall=1&skipPrep=0&hour=10&weather=clear');
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: new RegExp(vi['prep.phuot']) }).click();
  for (let step = 0; step < 3; step++)
    await page.getByRole('button', { name: vi['prep.next'] }).click();
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  await expect(page.getByTestId('crash-banner')).toBeVisible({ timeout: 3000 });
  await expect(page.getByTestId('rescue-overlay')).toBeHidden();
});
