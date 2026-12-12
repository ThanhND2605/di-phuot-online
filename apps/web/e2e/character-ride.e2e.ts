import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';
import { freezeClock } from './freeze-clock';

async function ready(page: Page) {
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 90_000,
  });
}
async function prepare(page: Page) {
  for (let step = 0; step < 3; step++) {
    await page.getByRole('button', { name: vi['prep.next'] }).click();
  }
}
async function vector(world: Locator, attribute: string): Promise<number[]> {
  const value = await world.getAttribute(attribute);
  if (value === null) throw new Error(`Missing ${attribute}`);
  return value.split(',').map(Number);
}

test('selected character rides, removes helmet for portraits, and appears in cutscenes', async ({
  page,
}) => {
  test.setTimeout(360_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await mkdir('screenshots', { recursive: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  // Install before the renderer starts so performance time never jumps backwards mid-ride.
  await page.clock.install();
  await page.goto('/?km=10&skipPrep=0&hour=10&weather=clear');
  await ready(page);
  await page.getByRole('button', { name: vi['character.title'], exact: true }).click();
  const picker = page.locator('#character-picker');
  for (const key of ['female', 'hair.twin-buns', 'helmet.adventure'] as const) {
    await picker.getByRole('button', { name: vi[`character.${key}`], exact: true }).click();
  }
  for (const [field, color] of [
    ['shirtColor', 'lavender'],
    ['pantsColor', 'mint'],
    ['helmetColor', 'lemon'],
  ] as const) {
    await picker
      .getByRole('group', { name: vi[`character.${field}`], exact: true })
      .getByRole('button', { name: vi[`character.color.${color}`], exact: true })
      .click();
  }
  await page.getByRole('button', { name: vi['character.close'] }).click();
  await prepare(page);
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  await expect(page.getByTestId('hud-speed')).toBeVisible({ timeout: 30_000 });
  const world = page.locator('[data-ride-km]');
  const km = Number(await world.getAttribute('data-ride-km'));
  await page.keyboard.down('KeyW');
  // Wait for published position, without a speed threshold that depends on rendering FPS.
  await expect
    .poll(async () => Number(await world.getAttribute('data-ride-km')), {
      timeout: 90_000,
    })
    .toBeGreaterThan(km);
  await page.keyboard.up('KeyW');
  await page.screenshot({ path: 'screenshots/character-ride.png' });
  await page.keyboard.press('KeyP');
  await expect(world).toHaveAttribute('data-photo-mode', '1', { timeout: 30_000 });
  await expect(world).toHaveAttribute('data-photo-rider', 'mounted');
  await page.keyboard.press('Digit2');
  await expect(world).toHaveAttribute('data-photo-rider', 'standing');
  // Walk the photo camera in front of the rider, then aim at the standing head/torso.
  const start = await vector(world, 'data-photo-camera');
  await page.keyboard.down('KeyW');
  await expect
    .poll(
      async () => {
        const current = await vector(world, 'data-photo-camera');
        return Math.hypot(current[0]! - start[0]!, current[2]! - start[2]!);
      },
      { timeout: 90_000 },
    )
    .toBeGreaterThan(10);
  await page.keyboard.up('KeyW');
  const camera = await vector(world, 'data-photo-camera');
  const anchor = await vector(world, 'data-photo-anchor');
  const heading = (Number(await world.getAttribute('data-ride-heading')) * Math.PI) / 180;
  const dx = anchor[0]! + 0.9 * Math.cos(heading) - camera[0]!;
  const dz = anchor[2]! + 0.9 * Math.sin(heading) - camera[2]!;
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.atan2(anchor[1]! + 1.3 - camera[1]!, Math.hypot(dx, dz));
  const currentYaw = Number(await world.getAttribute('data-photo-yaw'));
  const currentPitch = Number(await world.getAttribute('data-photo-pitch'));
  const delta = Math.atan2(Math.sin(yaw - currentYaw), Math.cos(yaw - currentYaw));
  const bounds = await page.locator('canvas[data-engine]').boundingBox();
  if (bounds === null) throw new Error('Missing world canvas');
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height * 0.6;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - delta / 0.006, y - (pitch - currentPitch) / 0.006, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () => Number(await world.getAttribute('data-photo-yaw')), {
      timeout: 30_000,
    })
    .toBeCloseTo(yaw, 1);
  await page.screenshot({ path: 'screenshots/character-photo-standing.png' });

  await page.goto('/?cutscene=ngo-nuong&skipPrep=0&hour=10&weather=clear');
  await ready(page);
  await prepare(page);
  await freezeClock(page);
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  await page.clock.runFor(100);
  await expect(page.getByTestId('cutscene-overlay')).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: 'screenshots/character-cutscene.png' });
  expect(errors).toEqual([]);
});
