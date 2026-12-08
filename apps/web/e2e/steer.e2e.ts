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
  test.setTimeout(300_000);
  // Assist follows the reverse tangent after the pivot, even when slow frames
  // overshoot the heading threshold. Pivoting at rest is independent of assist.
  const world = await start(page, 'km=1&difficulty=relaxed');
  await page.keyboard.down('KeyS');
  await expect.poll(() => value(world, 'speed')).toBe(0);
  await expect(world).toHaveAttribute('data-ride-dir', '1');
  const heading = await value(world, 'heading-rad');
  await page.keyboard.down('KeyA');
  try {
    await expect
      .poll(async () => Math.abs(angle((await value(world, 'heading-rad')) - heading)), {
        timeout: 40_000,
        intervals: [100],
      })
      .toBeGreaterThan(1);
    await page.screenshot({ path: 'screenshots/steer-uturn.png' });
    await expect
      .poll(async () => Math.abs(angle((await value(world, 'heading-rad')) - heading)), {
        timeout: 40_000,
        intervals: [100],
      })
      .toBeGreaterThan(2.9);
  } finally {
    await page.keyboard.up('KeyA');
  }
  await expect(world).toHaveAttribute('data-ride-dir', '-1');
  const before = await value(world, 'km');
  // Capture both distance checkpoints in the page. At 1 FPS, round trips
  // between separate polls can let the bike travel many extra metres.
  const checkpoints = await world.evaluateHandle((el, before) => {
    const readRide = () => ({
      km: Number(el.getAttribute('data-ride-km')),
      lateral: Number(el.getAttribute('data-ride-lateral')),
      dir: Number(el.getAttribute('data-ride-dir')),
    });
    type Ride = ReturnType<typeof readRide>;
    const progress = new Promise<{ middle: Ride; after: Ride; maxLateral: number }>(
      (resolve, reject) => {
        let middle: Ride | undefined;
        let maxLateral = 0;
        const sample = () => {
          const ride = readRide();
          maxLateral = Math.max(maxLateral, Math.abs(ride.lateral));
          if (!middle) {
            if (ride.km < before - 0.01) middle = ride;
          } else if (ride.km < middle.km - 0.01) {
            observer.disconnect();
            window.clearTimeout(timeout);
            resolve({ middle, after: ride, maxLateral });
          }
        };
        const observer = new MutationObserver(sample);
        const timeout = window.setTimeout(() => {
          observer.disconnect();
          reject(new Error('Did not ride back through two successive 10 m checkpoints'));
        }, 60_000);
        observer.observe(el, { attributes: true, attributeFilter: ['data-ride-km'] });
        sample();
      },
    );
    return { progress };
  }, before);
  await page.keyboard.up('KeyS');
  await page.keyboard.down('KeyW');
  try {
    const progress = await checkpoints.evaluate((state) => state.progress);
    expect(progress.middle.km).toBeLessThan(before - 0.01);
    expect(progress.after.km).toBeLessThan(progress.middle.km - 0.01);
    expect(progress.middle.dir).toBe(-1);
    expect(progress.after.dir).toBe(-1);
    expect(progress.maxLateral).toBeLessThanOrEqual(TERRAIN_CARVE.halfWidthM);
  } finally {
    await page.keyboard.up('KeyW');
    await checkpoints.dispose();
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
