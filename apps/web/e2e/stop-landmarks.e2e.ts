import { expect, test } from '@playwright/test';
import { haGiangNetwork, stopLandmarks, stopLandmarkSites } from '@phuot/content';
import { placeLandmarks } from '../src/world/LandmarkLayer';

const g3bIds = ['doc-bac-sum', 'doc-tham-ma', 'yen-minh'];

for (const landmark of stopLandmarks.filter((l) => !g3bIds.includes(l.id))) {
  test(`${landmark.id}: stop model on real terrain in photo mode`, async ({ page }) => {
    test.setTimeout(120_000);
    const segment = haGiangNetwork.segments.find((s) =>
      s.stops.some((stop) => stop.id === landmark.id),
    );
    const stop = segment?.stops.find((s) => s.id === landmark.id);
    if (segment === undefined || stop === undefined) throw new Error(`Missing stop ${landmark.id}`);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `/?segment=${segment.id}&km=${Math.max(0, stop.distM - 15) / 1000}&hour=10&weather=clear&seed=1&skipPrep=1`,
    );
    const world = page.locator('[data-landmarks-visible]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60000 });
    await expect
      .poll(async () => (await world.getAttribute('data-landmarks-visible'))?.split(',') ?? [], {
        timeout: 30000,
      })
      .toContain(landmark.id);
    await expect(world).toHaveAttribute('data-scenery-pending', '0', { timeout: 60000 });
    await page.mouse.move(720, 350);
    await page.mouse.down();
    await page.mouse.move(
      720 + (landmark.id === 'meo-vac' ? -155 : landmark.id === 'tp-ha-giang' ? 220 : 155),
      370,
      { steps: 8 },
    );
    await page.mouse.up();
    await page.keyboard.press('p');
    await expect(world).toHaveAttribute('data-photo-mode', '1');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `screenshots/t32-landmark-${landmark.id}.png` });
    expect(errors).toEqual([]);
  });
}

for (const landmark of stopLandmarks.filter((l) => g3bIds.includes(l.id))) {
  test(`${landmark.id}: stop model on real terrain in photo mode`, async ({ page }) => {
    test.setTimeout(120_000);
    const segment = haGiangNetwork.segments.find((s) =>
      s.stops.some((stop) => stop.id === landmark.id),
    );
    const stop = segment?.stops.find((s) => s.id === landmark.id);
    if (segment === undefined || stop === undefined) throw new Error(`Missing stop ${landmark.id}`);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // View the uphill shelf from the returning hairpin, where it is unobstructed.
    const cameraOffsetM =
      landmark.id === 'doc-tham-ma' ? 15 : (stopLandmarkSites[landmark.id]?.alongM ?? 0) - 15;
    await page.goto(
      `/?segment=${segment.id}&km=${Math.max(0, stop.distM + cameraOffsetM) / 1000}&hour=10&weather=clear&seed=1&skipPrep=1`,
    );
    const world = page.locator('[data-landmarks-visible]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60000 });
    await expect
      .poll(async () => (await world.getAttribute('data-landmarks-visible'))?.split(',') ?? [], {
        timeout: 30000,
      })
      .toContain(landmark.id);
    await expect(world).toHaveAttribute('data-scenery-pending', '0', { timeout: 60000 });
    await page.mouse.move(720, 350);
    await page.mouse.down();
    await page.mouse.move(720 + (landmark.id === 'yen-minh' ? 155 : -155), 370, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.press('p');
    await expect(world).toHaveAttribute('data-photo-mode', '1');
    if (landmark.id === 'doc-tham-ma') {
      // Aim at the compact shelf using the public photo camera telemetry; the
      // hairpin's changing heading makes a fixed riding-camera drag unreliable.
      const p = placeLandmarks(haGiangNetwork, [landmark])[0]!;
      const camera = (await world.getAttribute('data-photo-camera'))?.split(',').map(Number);
      const anchor = (await world.getAttribute('data-photo-anchor'))?.split(',').map(Number);
      if (camera === undefined || anchor === undefined) throw new Error('Missing photo telemetry');
      const dx = p.x - camera[0]!,
        dz = -p.y - camera[2]!;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(anchor[1]! + 6 - camera[1]!, Math.hypot(dx, dz));
      const currentYaw = Number(await world.getAttribute('data-photo-yaw'));
      const currentPitch = Number(await world.getAttribute('data-photo-pitch'));
      const delta = Math.atan2(Math.sin(yaw - currentYaw), Math.cos(yaw - currentYaw));
      await page.mouse.move(720, 350);
      await page.mouse.down();
      await page.mouse.move(720 - delta / 0.006, 350 - (pitch - currentPitch) / 0.006, {
        steps: 12,
      });
      await page.mouse.up();
    }
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `screenshots/t32-landmark-${landmark.id}.png` });
    expect(errors).toEqual([]);
  });
}
