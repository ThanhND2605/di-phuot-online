import { expect, test } from '@playwright/test';
import pois from '../../../packages/content/pois/ha-giang.json' with { type: 'json' };
import { upcomingPoi } from '@phuot/shared';
import { vi } from '../src/i18n/vi';

test('streamed roadside signs, upcoming name and city performance', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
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
  const world = page.locator('[data-poi-markers]');
  for (const km of [0, 1, 2, 40]) {
    await page.goto(`/?km=${km}`);
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
    await expect
      .poll(async () => Number(await world.getAttribute('data-poi-markers')))
      .toBeGreaterThan(0);
    await page.waitForTimeout(3000);
    const samples: number[] = [];
    for (let i = 0; i < 5; i++) {
      await page.waitForTimeout(1000);
      samples.push(Number(await page.getByTestId('fps').textContent()));
    }
    console.log(
      JSON.stringify({
        km,
        fps: samples,
        calls: await world.getAttribute('data-draw-calls'),
        markers: await world.getAttribute('data-poi-markers'),
      }),
    );
    if (km === 0 || km === 40)
      await page.screenshot({ path: `screenshots/t08-markers-${km === 0 ? 'city' : 'road'}.png` });
  }
  await page.goto('/?km=0');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await page.keyboard.down('ArrowUp');
  const upcoming = page.getByTestId('hud-upcoming');
  await expect(upcoming).toBeVisible({ timeout: 30_000 });
  await page.keyboard.up('ArrowUp');
  const km = Number(await page.getByTestId('km').textContent());
  // Loop POIs share chainage numbers with the main road; the rider is on the main road.
  const mainPois = pois.pois.filter((p) => !('segmentId' in p));
  const poi = upcomingPoi(mainPois, km * 1000);
  if (!poi) throw new Error('Expected a POI ahead of the moving rider');
  await expect(upcoming).toContainText(poi!.name || vi[`poi.${poi!.kind}` as keyof typeof vi]);
  await page.screenshot({ path: 'screenshots/t08-upcoming.png' });
  expect(errors).toEqual([]);
});
