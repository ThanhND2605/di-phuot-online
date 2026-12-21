import { expect, test } from '@playwright/test';
import {
  haGiangNetwork,
  haGiangPois,
  poiBuildingCatalog,
  landmarks,
  branchLandmarks,
  haGiangGuardRails,
} from '@phuot/content';
import { createLocalProjection, placePoiBuildings } from '@phuot/shared';

const projection = createLocalProjection(haGiangNetwork.origin);
const placements = placePoiBuildings({
  network: haGiangNetwork,
  mainSegmentId: 'ha-giang',
  pois: haGiangPois.pois,
  catalog: poiBuildingCatalog,
  guardRails: haGiangGuardRails,
  keepOut: [...landmarks, ...branchLandmarks].map((l) => ({
    ...projection.toLocal(l),
    radiusM: l.exclusionM,
  })),
}).placed;
for (const model of ['fuel-station', 'food-stall']) {
  test(`${model}: real POI building and small sign`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    const p = placements.find(
      (p) => p.model === model && p.segmentId === 'ha-giang' && p.distM > 30,
    )!;
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`/?km=${(p.distM - 12) / 1000}&segment=${p.segmentId}`);
    const world = page.locator('[data-poi-buildings]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60000 });
    await expect
      .poll(async () => Number(await world.getAttribute('data-poi-buildings')), { timeout: 30000 })
      .toBeGreaterThan(0);
    await page.waitForTimeout(4000);
    await page.mouse.move(720, 350);
    await page.mouse.down();
    await page.mouse.move(720 + p.side * 105, 370, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(2000);
    await page.keyboard.press('p');
    await expect(world).toHaveAttribute('data-photo-mode', '1');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `screenshots/t32-${model}.png` });
    expect(errors).toEqual([]);
  });
}

for (const model of ['homestay', 'repair-shop']) {
  test(`${model}: real POI building and small sign`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    const p = placements.find(
      (p) => p.model === model && p.segmentId === 'ha-giang' && p.distM > 30,
    )!;
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `/?km=${(p.distM - 8) / 1000}&segment=${p.segmentId}&hour=10&weather=clear&seed=1`,
    );
    const world = page.locator('[data-poi-buildings]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60000 });
    await expect
      .poll(async () => Number(await world.getAttribute('data-poi-buildings')), { timeout: 30000 })
      .toBeGreaterThan(0);
    await expect(world).toHaveAttribute('data-scenery-pending', '0', { timeout: 60000 });
    await page.mouse.move(720, 350);
    await page.mouse.down();
    await page.mouse.move(720 + p.side * 105, 370, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    await page.keyboard.press('p');
    await expect(world).toHaveAttribute('data-photo-mode', '1');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `screenshots/t32-${model}.png` });
    expect(errors).toEqual([]);
  });
}
