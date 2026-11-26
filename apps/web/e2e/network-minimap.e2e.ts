import { expect, test } from '@playwright/test';
import { createLocalProjection, parseRoadNetwork, sampleRouteAt } from '@phuot/shared';
import networkJson from '../../../packages/content/networks/ha-giang.json' with { type: 'json' };

const haGiangNetwork = parseRoadNetwork(networkJson);

test('network mini-map draws all segments and follows a branch rider', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  // A deterministic basemap still exercises the real MapLibre source, lines and markers.
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {},
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#f2f1dc' } },
        ],
      },
    }),
  );
  await page.goto(
    '/?segment=lung-cu-cot-co&km=1&dir=-1&difficulty=relaxed&skipPrep=1&seed=1&weather=clear',
  );
  const world = page.locator('[data-ride-speed]');
  const slot = page.getByTestId('minimap-slot');
  const map = slot.locator('[data-minimap-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await expect(map).toHaveAttribute('data-minimap-ready', 'true', { timeout: 30_000 });
  await expect(map).toHaveAttribute(
    'data-minimap-segments',
    haGiangNetwork.segments.map((s) => s.id).join(','),
  );
  await expect(map).toHaveAttribute('data-minimap-segment', 'lung-cu-cot-co');
  await expect(slot.locator('.hud-map-player')).toBeVisible();
  await expect(slot.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
  const segment = haGiangNetwork.segments.find((s) => s.id === 'lung-cu-cot-co')!;
  const projection = createLocalProjection(haGiangNetwork.origin);
  const start = Number(await page.getByTestId('km').textContent());
  await page.keyboard.down('ArrowUp');
  try {
    await expect
      .poll(async () => Number(await page.getByTestId('km').textContent()), { timeout: 40_000 })
      .toBeLessThan(start - 0.1);
    await expect
      .poll(async () => {
        const expected = projection.toLatLon(
          sampleRouteAt(segment.points, Number(await page.getByTestId('km').textContent()) * 1000),
        );
        return Math.hypot(
          Number(await map.getAttribute('data-minimap-lng')) - expected.lon,
          Number(await map.getAttribute('data-minimap-lat')) - expected.lat,
        );
      })
      .toBeLessThan(0.0002);
    const fps: number[] = [];
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(1000);
      fps.push(Number(await page.getByTestId('fps').textContent()));
    }
    expect(fps.every((value) => Number.isFinite(value) && value > 0)).toBe(true);
    const measurement = {
      samples: fps,
      mean: fps.reduce((a, b) => a + b, 0) / fps.length,
      min: Math.min(...fps),
      max: Math.max(...fps),
    };
    console.log('Branch FPS:', JSON.stringify(measurement));
    await testInfo.attach('branch-fps', {
      body: JSON.stringify(measurement),
      contentType: 'application/json',
    });
    await page.screenshot({ path: '../../screenshots/network-minimap.png' });
  } finally {
    await page.keyboard.up('ArrowUp');
  }
  expect(errors).toEqual([]);
});
