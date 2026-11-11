import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import routeJson from '../../../packages/content/routes/ha-giang.json' with { type: 'json' };
import { createLocalProjection, parseRoute, sampleRouteAt } from '@phuot/shared';
import { vi } from '../src/i18n/vi';

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

const haGiangRoute = parseRoute(routeJson);

const minimalStyle = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f2f1dc' } }],
};

test('mini-map loads route and nine stops, then follows ride distance', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = collectErrors(page);
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: minimalStyle }),
  );
  await page.goto('/?km=0');
  const slot = page.getByTestId('minimap-slot');
  const telemetry = slot.locator('[data-minimap-ready]');
  await expect(telemetry).toHaveAttribute('data-minimap-ready', 'true', { timeout: 30_000 });
  const canvas = slot.locator('canvas.maplibregl-canvas');
  await expect(canvas).toBeVisible();
  await expect(slot.locator('.hud-map-player')).toBeVisible();
  const bounds = await slot.boundingBox();
  const canvasBounds = await canvas.boundingBox();
  expect(canvasBounds!.width).toBeCloseTo(bounds!.width - 6, 0);
  expect(canvasBounds!.height).toBeCloseTo(bounds!.height - 6, 0);
  await expect(telemetry).toHaveAttribute('data-minimap-stops', '9');
  const initial = await telemetry.getAttribute('data-minimap-lng');
  await expect(page.locator('[data-ride-speed]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 30_000,
  });
  await page.keyboard.down('ArrowUp');
  try {
    await expect
      .poll(async () => Number(await page.getByTestId('hud-speed').textContent()), {
        timeout: 30_000,
      })
      .toBeGreaterThan(20);
    await expect(telemetry).not.toHaveAttribute('data-minimap-lng', initial!);
    // Check the published dot against the same route and current simulation distance.
    const projection = createLocalProjection(haGiangRoute.origin);
    await expect
      .poll(async () => {
        const snapshot = await page.evaluate(() => {
          const map = document.querySelector<HTMLElement>('[data-minimap-lng]')!;
          return {
            lng: Number(map.dataset.minimapLng),
            lat: Number(map.dataset.minimapLat),
            km: Number(document.querySelector('[data-testid="km"]')?.textContent),
          };
        });
        const expected = projection.toLatLon(
          sampleRouteAt(haGiangRoute.points, snapshot.km * 1000),
        );
        return Math.hypot(snapshot.lng - expected.lon, snapshot.lat - expected.lat);
      })
      .toBeLessThan(0.0002);
  } finally {
    await page.keyboard.up('ArrowUp');
  }
  await page.screenshot({ path: 'screenshots/t07-minimap.png' });
  expect(errors).toEqual([]);
});

test('mini-map style failure keeps the placeholder without console errors', async ({ page }) => {
  const errors = collectErrors(page);
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ status: 503, contentType: 'text/plain', body: 'Service unavailable' }),
  );
  await page.goto('/?km=0');
  const slot = page.getByTestId('minimap-slot');
  await expect(slot).toHaveAttribute('data-minimap-status', 'error', { timeout: 30_000 });
  await expect(slot.locator('.hud-map-placeholder')).toContainText(vi['hud.mapError']);
  await expect(slot.locator('canvas')).toBeHidden();
  expect(errors).toEqual([]);
});
