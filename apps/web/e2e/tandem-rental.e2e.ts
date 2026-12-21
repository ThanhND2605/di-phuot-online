import { expect, test, type Page, type BrowserContext } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';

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
  // Distinct clothes and helmets make driver/passenger identity visible in both views.
  await b.getByRole('button', { name: vi['character.title'], exact: true }).click();
  const picker = b.locator('#character-picker');
  await picker.getByRole('button', { name: vi['character.female'], exact: true }).click();
  await picker
    .getByRole('group', { name: vi['character.shirtColor'], exact: true })
    .getByRole('button', { name: vi['character.color.pink'], exact: true })
    .click();
  await picker
    .getByRole('group', { name: vi['character.helmetColor'], exact: true })
    .getByRole('button', { name: vi['character.color.sky'], exact: true })
    .click();
  await b.getByRole('button', { name: vi['character.close'] }).click();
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

test('rental, bus consent and swap presentation on both clients', async ({ page: a, context }) => {
  test.setTimeout(240000);
  const b = await pairedRide(a, context);
  for (const page of [a, b]) {
    await expect(page.getByTestId('tandem-swap-animation')).toBeHidden();
    await expect(page.getByTestId('tandem-rental-panel')).toBeHidden();
  }
  await expect(a.locator('[data-world-ready]')).toHaveAttribute('data-travel-pose', 'driver');
  await expect(b.locator('[data-world-ready]')).toHaveAttribute('data-travel-pose', 'passenger');
  await b.bringToFront();
  await b.mouse.move(500, 650);
  await b.mouse.down();
  await b.mouse.move(660, 650, { steps: 8 });
  await expect
    .poll(async () => Number(await b.locator('[data-world-ready]').getAttribute('data-look-yaw')), {
      timeout: 30000,
    })
    .toBeGreaterThan(0.7);
  await b.mouse.up();
  await b.getByRole('button', { name: vi['tandem.swap'], exact: true }).click();
  await a.getByRole('button', { name: vi['tandem.accept'] }).click();
  await expect(a.locator('[data-world-ready]')).toHaveAttribute('data-travel-pose', 'passenger');
  await expect(b.locator('[data-world-ready]')).toHaveAttribute('data-travel-pose', 'driver');
  await b.bringToFront();
  await expect(b.locator('[data-world-ready]')).toHaveAttribute('data-travel-pose', 'driver');
  // Capture the completed role exchange; slow renderers may miss the transient overlay.
  await b.screenshot({ path: 'screenshots/tandem-swap-cutscene.png' });
  await expect(a.getByTestId('tandem-swap-animation')).toBeHidden({ timeout: 6000 });
  await expect(b.getByTestId('tandem-swap-animation')).toBeHidden({ timeout: 6000 });
  await a.getByRole('button', { name: vi['tandem.dismount'], exact: true }).click();
  await a.getByRole('button', { name: vi['tandem.confirmDismount'] }).click();
  const panel = a.getByTestId('tandem-rental-panel');
  await a.bringToFront();
  await expect(a.locator('[data-world-ready]')).toHaveAttribute('data-travel-pose', 'walking');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Hà Giang');
  await expect(panel.getByRole('button', { name: vi['rental.rent'] })).toHaveCount(3);
  await a.screenshot({ path: 'screenshots/tandem-rental-panel.png' });
  await panel.getByRole('button', { name: vi['rental.bus'] }).click();
  await expect(a.getByRole('dialog')).toContainText(vi['rental.confirm']);
  await a.screenshot({ path: 'screenshots/tandem-rental-bus-confirm.png' });
  await a
    .getByRole('dialog')
    .getByRole('button', { name: vi['account.cancel'], exact: true })
    .click();
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: vi['rental.rent'] }).first().click();
  await expect(panel).toBeHidden();
  await expect(a.locator('[data-world-ready]')).toHaveAttribute('data-travel-pose', 'solo');
});

test('bus home ends only the stranded player trip', async ({ page: a, context }) => {
  test.setTimeout(240000);
  const b = await pairedRide(a, context);
  await b.getByRole('button', { name: vi['tandem.dismount'], exact: true }).click();
  await b.getByRole('button', { name: vi['tandem.confirmDismount'] }).click();
  await b
    .getByTestId('tandem-rental-panel')
    .getByRole('button', { name: vi['rental.bus'] })
    .click();
  await b.getByRole('dialog').getByRole('button', { name: vi['rental.bus'] }).click();
  await expect(
    b.getByRole('heading', { name: vi['summary.titleStranded'], exact: true }),
  ).toBeVisible();
  await expect(
    a.getByRole('heading', { name: vi['summary.titleStranded'], exact: true }),
  ).toBeHidden();
  await expect(a.getByTestId('tandem-rental-panel')).toBeHidden();
});
