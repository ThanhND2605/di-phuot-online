import { expect, test } from '@playwright/test';
import { haGiangNetwork, stopLandmarks } from '@phuot/content';

for (const landmark of stopLandmarks) {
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
