import { expect, test, type Locator, type Page } from '@playwright/test';
import { parseRoadNetwork, routeHeadingAt } from '@phuot/shared';
import networkJson from '../../../packages/content/networks/ha-giang.json' with { type: 'json' };
import { TERRAIN_CARVE } from '../src/world/terrain-config';

const network = parseRoadNetwork(networkJson);
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const value = async (world: Locator, key: string) =>
  Number(await world.getAttribute(`data-ride-${key}`));

async function start(page: Page, query: string) {
  await page.goto(`/?${query}&skipPrep=1&seed=1&hour=10&weather=clear`);
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
  return world;
}

test('holds the main road with throttle and no steering for five seconds', async ({ page }) => {
  test.setTimeout(90_000);
  const world = await start(page, 'km=0&difficulty=relaxed');
  const initial = await value(world, 'km');
  await page.keyboard.down('KeyW');
  try {
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(500);
      expect(Math.abs(await value(world, 'lateral'))).toBeLessThanOrEqual(TERRAIN_CARVE.halfWidthM);
      await expect(world).toHaveAttribute('data-ride-segment', 'ha-giang');
    }
    expect(await value(world, 'km')).toBeGreaterThan(initial);
  } finally {
    await page.keyboard.up('KeyW');
  }
});

test('pivots left at rest then rides back down chainage', async ({ page }) => {
  test.setTimeout(120_000);
  const world = await start(page, 'km=1');
  await page.keyboard.down('KeyS');
  await expect.poll(() => value(world, 'speed')).toBe(0);
  await expect(world).toHaveAttribute('data-ride-dir', '1');
  const heading = await value(world, 'heading-rad');
  await page.keyboard.down('KeyA');
  try {
    await expect
      .poll(async () => Math.abs(angle((await value(world, 'heading-rad')) - heading)), {
        timeout: 40_000,
      })
      .toBeGreaterThan(1);
    await page.screenshot({ path: 'screenshots/steer-uturn.png' });
    await expect
      .poll(async () => Math.abs(angle((await value(world, 'heading-rad')) - heading)), {
        timeout: 40_000,
      })
      .toBeGreaterThan(2.9);
  } finally {
    await page.keyboard.up('KeyA');
  }
  await expect(world).toHaveAttribute('data-ride-dir', '-1');
  await page.keyboard.up('KeyS');
  const before = await value(world, 'km');
  await page.keyboard.down('KeyW');
  try {
    await expect.poll(() => value(world, 'km'), { timeout: 30_000 }).toBeLessThan(before - 0.01);
    const middle = await value(world, 'km');
    await expect.poll(() => value(world, 'km'), { timeout: 30_000 }).toBeLessThan(middle - 0.01);
  } finally {
    await page.keyboard.up('KeyW');
  }
});

test('steers from the Sa Phin approach into the Lung Cu flagpole branch', async ({ page }) => {
  test.setTimeout(120_000);
  const approach = network.segments.find((s) => s.id === 'lung-cu-sa-phin')!;
  const branch = network.segments.find((s) => s.id === 'lung-cu-cot-co')!;
  const world = await start(page, `segment=${approach.id}&km=${(approach.lengthM - 0.5) / 1000}`);
  await page.keyboard.down('KeyS');
  await expect.poll(() => value(world, 'speed')).toBe(0);
  const target = routeHeadingAt(branch.points, 0);
  const error = angle(target - (await value(world, 'heading-rad')));
  const key = error < 0 ? 'KeyA' : 'KeyD';
  await page.keyboard.down(key);
  try {
    await expect
      .poll(async () => Math.abs(angle(target - (await value(world, 'heading-rad')))), {
        timeout: 40_000,
        intervals: [100],
      })
      .toBeLessThan(0.15);
  } finally {
    await page.keyboard.up(key);
  }
  await page.keyboard.up('KeyS');
  await page.keyboard.down('KeyW');
  try {
    await expect(world).toHaveAttribute('data-ride-segment', branch.id, { timeout: 30_000 });
  } finally {
    await page.keyboard.up('KeyW');
  }
});
