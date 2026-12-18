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

test('tandem 3D roles, remote walker and support ride', async ({ page: a, context }) => {
  test.setTimeout(240000);
  const errors: string[] = [];
  context.on('weberror', (error) => {
    errors.push(error.error().message);
  });
  const b = await pairedRide(a, context);
  const world = (page: Page) => page.locator('[data-world-ready]');
  await expect(world(a)).toHaveAttribute('data-travel-pose', 'driver');
  await expect(world(b)).toHaveAttribute('data-travel-pose', 'passenger');
  await expect(world(b)).toHaveAttribute('data-friends', '0');
  // Leave the rental origin so the taxi has a visible route to travel.
  await a.keyboard.press('KeyL');
  await expect
    .poll(async () => Number(await world(a).getAttribute('data-ride-km')), {
      timeout: 30000,
    })
    .toBeGreaterThan(0.15);
  await a.keyboard.down('ArrowDown');
  await expect
    .poll(async () => Number(await world(a).getAttribute('data-ride-speed')), {
      timeout: 20000,
    })
    .toBe(0);
  await a.keyboard.up('ArrowDown');
  for (const page of [a, b]) {
    await page.mouse.move(500, 650);
    await page.mouse.down();
    await page.mouse.move(660, 650, { steps: 8 });
    await expect
      .poll(async () => Number(await world(page).getAttribute('data-look-yaw')), {
        timeout: 30000,
      })
      .toBeGreaterThan(0.7);
    await page.mouse.up();
  }
  await a.screenshot({ path: 'screenshots/tandem-3d-driver.png' });
  await b.screenshot({ path: 'screenshots/tandem-3d-passenger.png' });
  await b.getByRole('button', { name: vi['tandem.dismount'], exact: true }).click();
  await b.getByRole('button', { name: vi['tandem.confirmDismount'] }).click();
  await expect(world(b)).toHaveAttribute('data-travel-pose', 'walking');
  await expect(world(a)).toHaveAttribute('data-travel-pose', 'solo');
  const dismountKm = Number(await world(b).getAttribute('data-ride-km'));
  await b.keyboard.down('ArrowUp');
  await expect
    .poll(async () => Number(await world(b).getAttribute('data-ride-km')), {
      timeout: 30000,
    })
    .toBeGreaterThan(dismountKm + 0.005);
  await b.keyboard.up('ArrowUp');
  await b.screenshot({ path: 'screenshots/tandem-3d-walker.png' });
  await expect(world(a)).toHaveAttribute('data-friend-activities', /walking/);
  // Face along the road again: the remote walker is now ahead of the parked bike.
  await a.mouse.move(660, 650);
  await a.mouse.down();
  await a.mouse.move(500, 650, { steps: 8 });
  await expect
    .poll(async () => Math.abs(Number(await world(a).getAttribute('data-look-yaw'))), {
      timeout: 10000,
    })
    .toBeLessThan(0.2);
  await a.mouse.up();
  await expect(world(a)).toHaveAttribute('data-friends', '1');
  await a.screenshot({ path: 'screenshots/tandem-3d-remote.png' });
  await b.getByRole('button', { name: vi['tandem.support'] }).click();
  await expect(b.getByTestId('tandem-hud')).toContainText(vi['tandem.status.waiting-support']);
  await expect(world(b)).toHaveAttribute('data-travel-pose', 'waiting-support', { timeout: 30000 });
  expect(errors).toEqual([]);
  await b.getByRole('button', { name: vi['tandem.skipWait'], exact: true }).click();
  await expect(world(b)).toHaveAttribute('data-travel-pose', 'support-ride');
  // Hold a side view while the taxi moves so both the NPC and passenger remain visible.
  await b.mouse.move(500, 650);
  await b.mouse.down();
  await b.mouse.move(660, 650, { steps: 8 });
  await expect
    .poll(async () => Number(await world(b).getAttribute('data-look-yaw')), {
      timeout: 10000,
    })
    .toBeGreaterThan(0.7);
  await b.screenshot({ path: 'screenshots/tandem-3d-taxi.png' });
  await b.mouse.up();
  expect(errors).toEqual([]);
});
