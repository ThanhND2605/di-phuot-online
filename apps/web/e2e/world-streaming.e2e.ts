import { expect, test } from '@playwright/test';
import routeJson from '../../../packages/content/routes/ha-giang.json' with { type: 'json' };
import {
  blockCoordOf,
  blockKey,
  parseRoute,
  sampleRouteAt,
  tilesWithinRadius,
} from '@phuot/shared';
import { vi } from '../src/i18n/vi';

test('stops for a pending terrain block and resumes when it loads', async ({ page }) => {
  test.setTimeout(60_000);
  const haGiangRoute = parseRoute(routeJson);
  const startM = 109_500;
  const initialBlocks = new Set(
    tilesWithinRadius(sampleRouteAt(haGiangRoute.points, startM), 1800).map((coord) =>
      blockKey(blockCoordOf(coord)),
    ),
  );
  // Pick a block on the route beyond the initial prefetch window, not a side/behind block.
  let target: string | undefined;
  for (let distM = startM + 400; distM < startM + 8000; distM += 100) {
    const coord = tilesWithinRadius(sampleRouteAt(haGiangRoute.points, distM), 0)[0];
    if (!coord) continue;
    const key = blockKey(blockCoordOf(coord));
    if (!initialBlocks.has(key)) {
      target = key;
      break;
    }
  }
  if (target === undefined) throw new Error('No route block found beyond the prefetch window');
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let held = false;
  let armed = false;
  await page.route('**/*.bin*', async (route) => {
    if (
      armed &&
      route.request().resourceType() === 'fetch' &&
      new URL(route.request().url()).pathname.endsWith(`/${target}.bin`)
    ) {
      held = true;
      await gate;
    }
    await route.continue();
  });
  try {
    await page.goto(`/?fly=1&km=${startM / 1000}&speed=300`);
    await expect(page.locator('[data-world-ready="true"]')).toBeVisible({ timeout: 30_000 });
    armed = true;
    await expect.poll(() => held, { timeout: 25_000 }).toBe(true);
    const loading = page.getByRole('status').filter({ hasText: vi['world.loadingTerrain'] });
    await expect(loading).toBeVisible({ timeout: 25_000 });
    await expect(page.locator('[data-world-ready="false"]')).toBeVisible();
    const stoppedKm = await page.getByTestId('km').textContent();
    // Hold through multiple HUD reports (and at least three seconds of network delay).
    await page.waitForTimeout(3100);
    await expect(loading).toBeVisible();
    await expect(page.getByTestId('km')).toHaveText(stoppedKm ?? '');
    release();
    await expect(page.locator('[data-world-ready="true"]')).toBeVisible({ timeout: 20_000 });
    await expect
      .poll(async () => Number(await page.getByTestId('km').textContent()), { timeout: 15_000 })
      .toBeGreaterThan(Number(stoppedKm));
  } finally {
    release();
    await page.unrouteAll({ behavior: 'wait' });
  }
});

test('reports a failed block once and stops retrying after three attempts', async ({ page }) => {
  test.setTimeout(60_000);
  let failedUrl: string | undefined;
  let attempts = 0;
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text().startsWith('Terrain streaming failed'))
      errors.push(message.text());
  });
  await page.route('**/*.bin*', async (route) => {
    // Vite also serves URL import modules with a .bin pathname; only fail binary fetches.
    if (route.request().resourceType() !== 'fetch') {
      await route.continue();
      return;
    }
    const url = route.request().url();
    failedUrl ??= url;
    if (url === failedUrl) {
      attempts++;
      await route.fulfill({ status: 503, body: 'Temporary terrain failure' });
    } else {
      await route.continue();
    }
  });
  await page.goto('/?fly=1&km=109.5&speed=300');
  await expect(page.getByRole('status')).toHaveText(vi['world.error'], { timeout: 30_000 });
  await expect.poll(() => attempts, { timeout: 15_000 }).toBe(3);
  const stoppedKm = await page.getByTestId('km').textContent();
  // Outlast the backoff so an unbounded retry loop or a latched ready flag is observable.
  await page.waitForTimeout(4100);
  expect(attempts).toBe(3);
  expect(errors).toHaveLength(1);
  await expect(page.getByRole('status')).toHaveText(vi['world.error']);
  await expect(page.locator('[data-world-ready="false"]')).toBeVisible();
  await expect(page.getByTestId('km')).toHaveText(stoppedKm ?? '');
});
