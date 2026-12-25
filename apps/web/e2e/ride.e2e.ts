import { expect, test } from '@playwright/test';
import {
  blockCoordOf,
  blockKey,
  parseRoute,
  sampleRouteAt,
  tilesWithinRadius,
} from '@phuot/shared';
import routeJson from '../../../packages/content/routes/ha-giang.json' with { type: 'json' };
import { vi } from '../src/i18n/vi';

test('accelerates, leans with steering and brakes using the arrow keys', async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?km=0');
  const world = page.locator('[data-ride-speed]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await expect(page.getByText(vi['ride.controls'], { exact: true })).toBeVisible();
  const startKm = Number(await page.getByTestId('km').textContent());
  await page.keyboard.down('ArrowUp');
  // Simulated time is capped per frame (MAX_STEP_S), so slow CI GPUs cover less distance per
  // wall-clock second; wait for the outcome instead of a fixed duration.
  await expect
    .poll(async () => Number(await page.getByTestId('km').textContent()) - startKm, {
      timeout: 40_000,
    })
    .toBeGreaterThan(0.1);
  await expect
    .poll(async () => Number(await world.getAttribute('data-ride-speed')), { timeout: 20_000 })
    .toBeGreaterThan(20);
  const drivenKm = Number(await page.getByTestId('km').textContent()) - startKm;
  const speed = Number(await world.getAttribute('data-ride-speed'));
  await page.screenshot({ path: 'screenshots/t05-ride.png' });
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(1000);
  await expect(world).toHaveAttribute('data-world-ready', 'true');
  await page.screenshot({ path: 'screenshots/t05-lean.png' });
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('ArrowUp');
  await page.keyboard.down('ArrowDown');
  await expect
    .poll(async () => Number(await world.getAttribute('data-ride-speed')), { timeout: 5000 })
    .toBeLessThan(speed);
  await page.keyboard.up('ArrowDown');
  expect(errors).toEqual([]);
  expect(speed).toBeGreaterThan(20);
  expect(drivenKm).toBeGreaterThan(0.1);
});

test('rides from km 0 to km 10 and waits for missing terrain without losing speed', async ({
  page,
}) => {
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  const route = parseRoute(routeJson);
  const initialBlocks = new Set(
    tilesWithinRadius(sampleRouteAt(route.points, 0), 1800).map((coord) =>
      blockKey(blockCoordOf(coord)),
    ),
  );
  let target: string | undefined;
  for (let distM = 400; distM < 8000; distM += 100) {
    const coord = tilesWithinRadius(sampleRouteAt(route.points, distM), 0)[0];
    if (coord && !initialBlocks.has(blockKey(blockCoordOf(coord)))) {
      target = blockKey(blockCoordOf(coord));
      break;
    }
  }
  if (!target) throw new Error('No route block beyond the initial streaming window');
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let held = false;
  await page.route('**/*.bin*', async (request) => {
    if (
      request.request().resourceType() === 'fetch' &&
      new URL(request.request().url()).pathname.endsWith(`/${target}.bin`)
    ) {
      held = true;
      await gate;
    }
    await request.continue();
  });
  try {
    // Plain "/" opens the T09 preparation screen; ?km=0 starts riding at the same place.
    await page.goto('/?km=0&difficulty=relaxed');
    const world = page.locator('[data-ride-speed]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
    await expect(page.getByTestId('km')).toHaveText('0.00');
    await expect(world).toHaveAttribute('data-ride-speed', '0');
    await page.keyboard.down('KeyW');
    await expect.poll(() => held, { timeout: 120_000 }).toBe(true);
    await expect(world).toHaveAttribute('data-world-ready', 'false', { timeout: 60_000 });
    const stoppedKm = await page.getByTestId('km').textContent();
    const stoppedSpeed = await world.getAttribute('data-ride-speed');
    expect(Number(stoppedSpeed)).toBeGreaterThan(20);
    const nearestM = await world.getAttribute('data-traffic-nearest-m');
    // Hold over several reports: rendering and keyboard sampling must not advance a rejected step.
    await page.waitForTimeout(3100);
    await expect(page.getByTestId('km')).toHaveText(stoppedKm ?? '');
    await expect(world).toHaveAttribute('data-ride-speed', stoppedSpeed ?? '');
    await expect(world).toHaveAttribute('data-traffic-nearest-m', nearestM ?? '');
    await expect(world).toHaveAttribute('data-world-ready', 'false');
    release();
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
    await expect
      .poll(async () => Number(await page.getByTestId('km').textContent()), { timeout: 15_000 })
      .toBeGreaterThan(Number(stoppedKm));
    await expect
      .poll(
        async () => {
          // Running into a vehicle lets go of the throttle; a real keyboard repeats a held key.
          if ((await world.getAttribute('data-ride-speed')) === '0')
            await page.keyboard.down('KeyW');
          return Number(await page.getByTestId('km').textContent());
        },
        { timeout: 360_000, intervals: [1000] },
      )
      .toBeGreaterThanOrEqual(10);
    await page.keyboard.up('KeyW');
    expect(errors).toEqual([]);
  } finally {
    await page.keyboard.up('KeyW');
    release();
    await page.unrouteAll({ behavior: 'wait' });
  }
});
