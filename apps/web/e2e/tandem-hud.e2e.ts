import { expect, test, type Page, type BrowserContext } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';
import { iconShapes } from '../src/ui/icon-shapes';

async function pairedRide(a: Page, context: BrowserContext) {
  await mkdir('screenshots', { recursive: true });
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const b = await context.newPage();
  for (const page of [a, b]) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/?net=local');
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
  await b.getByRole('button', { name: vi['tandem.accept'] }).click();
  await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const page of [a, b]) {
    for (let step = 0; step < 3; step++)
      await page.getByRole('button', { name: vi['prep.next'] }).click();
    await page.getByRole('button', { name: vi['prep.start'] }).click();
    await expect(page.locator('.prep-screen')).toBeHidden();
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 30000,
    });
  }
  return b;
}

test('tandem HUD: directions, consent, dismount and pickup', async ({ page: a, context }) => {
  test.setTimeout(240000);
  const b = await pairedRide(a, context);
  await expect(b.getByTestId('tandem-hud')).toContainText('Ngồi sau Minh');
  await expect(b.locator('.hud-footer')).not.toContainText(vi['ride.controls']);
  await b.screenshot({ path: 'screenshots/tandem-hud-passenger.png' });
  await b.getByRole('button', { name: vi['tandem.dir.left'], exact: true }).click();
  await expect(a.getByTestId('tandem-arrow').locator('svg path').first()).toHaveAttribute(
    'd',
    iconShapes['turn-left'][0]!.d,
  );
  await expect(a.getByTestId('tandem-arrow')).toBeHidden({ timeout: 5000 });
  await b.getByRole('button', { name: vi['tandem.emote.heart'] }).click();
  await expect(a.getByTestId('tandem-emote').locator('svg path').first()).toHaveAttribute(
    'd',
    iconShapes.heart[0]!.d,
  );
  await expect(a.getByTestId('tandem-emote')).toBeHidden({ timeout: 5000 });
  await b.getByRole('button', { name: vi['tandem.swap'], exact: true }).click();
  await expect(a.getByTestId('tandem-request')).toContainText('Lan');
  await a.screenshot({ path: 'screenshots/tandem-hud-swap-request.png' });
  await a.getByRole('button', { name: vi['tandem.decline'] }).click();
  await expect(b.getByTestId('tandem-hud')).toContainText(vi['tandem.declined']);
  await b.getByRole('button', { name: vi['tandem.swap'], exact: true }).click();
  await a.getByRole('button', { name: vi['tandem.accept'] }).click();
  await expect(a.getByTestId('tandem-hud')).toContainText('Ngồi sau Lan');
  await a.getByRole('button', { name: vi['tandem.dismount'], exact: true }).click();
  await expect(a.getByRole('dialog')).toContainText(vi['tandem.confirm']);
  await a.screenshot({ path: 'screenshots/tandem-hud-dismount-confirm.png' });
  await a.getByRole('button', { name: vi['account.cancel'], exact: true }).click();
  await expect(a.getByTestId('tandem-hud')).toContainText('Ngồi sau Lan');
  await a.getByRole('button', { name: vi['tandem.dismount'], exact: true }).click();
  await a.getByRole('button', { name: vi['tandem.confirmDismount'] }).click();
  await expect(a.getByTestId('tandem-hud')).toContainText(vi['tandem.status.walking']);
  await a.screenshot({ path: 'screenshots/tandem-hud-walker.png' });
  await b.getByRole('button', { name: vi['tandem.pickup'].replace('{name}', 'Minh') }).click();
  await expect(a.getByTestId('tandem-request')).toContainText('Lan');
  await a.getByRole('button', { name: vi['tandem.accept'] }).click();
  await expect(a.getByTestId('tandem-hud')).toContainText('Ngồi sau Lan');
  await a.getByRole('button', { name: vi['tandem.dismount'], exact: true }).click();
  await a.getByRole('button', { name: vi['tandem.confirmDismount'] }).click();
  await a.getByRole('button', { name: vi['tandem.support'] }).click();
  await expect(a.getByTestId('tandem-hud')).toContainText(vi['tandem.status.waiting-support']);
  await expect(a.getByTestId('tandem-hud')).toContainText('Giá');
});

// Isolate the fixed screenshot clock from the real-time network/timeout assertions above.
test('tandem driver arrow screenshot', async ({ page: a, context }) => {
  test.setTimeout(240000);
  const b = await pairedRide(a, context);
  await a.clock.setFixedTime(new Date());
  await b.getByRole('button', { name: vi['tandem.dir.left'], exact: true }).click();
  await expect(a.getByTestId('tandem-arrow').locator('svg path').first()).toHaveAttribute(
    'd',
    iconShapes['turn-left'][0]!.d,
  );
  await a.screenshot({ path: 'screenshots/tandem-hud-driver-arrow.png' });
});
