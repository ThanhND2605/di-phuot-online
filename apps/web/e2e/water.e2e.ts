import { expect, test, type Page } from '@playwright/test';

async function park(page: Page, km: number) {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`/?km=${km}&hour=10&weather=clear`);
  const world = page.locator('[data-ride-speed]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await page.keyboard.down('ArrowDown');
  await expect
    .poll(async () => Number(await world.getAttribute('data-water-pieces')), {
      timeout: 30_000,
    })
    .toBeGreaterThanOrEqual(1);
  return { world, errors };
}

for (const view of [
  { km: 157.32, yawDeg: -72, suffix: '' },
  { km: 154.74, yawDeg: -49, suffix: '-2' },
]) {
  test(`Nho Quế below Mã Pí Lèng${view.suffix}`, async ({ page }) => {
    test.setTimeout(120_000);
    const { world, errors } = await park(page, view.km);
    const box = await page.locator('canvas[data-engine]').boundingBox();
    if (!box) throw new Error('canvas has no bounding box');
    const x = box.x + box.width / 2;
    const y = box.y + box.height * 0.35;
    await page.mouse.move(x, y);
    await page.mouse.down();
    // Aim at the midpoint of the river bearings; +120 px gives pitch 0.36 rad.
    const yawRad = (view.yawDeg * Math.PI) / 180;
    await page.mouse.move(x + yawRad / 0.006, y + 120, { steps: 10 });
    await page.mouse.up();
    const yaw = async () => Number(await world.getAttribute('data-look-yaw'));
    await expect.poll(yaw, { timeout: 20_000 }).toBeGreaterThanOrEqual(view.yawDeg - 3);
    await expect.poll(yaw, { timeout: 20_000 }).toBeLessThanOrEqual(view.yawDeg + 3);
    await page.waitForTimeout(4000);
    await page.screenshot({ path: `screenshots/t11-river-ma-pi-leng${view.suffix}.png` });
    await page.keyboard.up('ArrowDown');
    expect(errors).toEqual([]);
  });
}

for (const river of [
  { name: 'Miện', km: 3.95, shot: 'mien' },
  { name: 'Lô', km: 1.2, shot: 'lo' },
]) {
  test(`${river.name} beside the road`, async ({ page }) => {
    test.setTimeout(120_000);
    const { world, errors } = await park(page, river.km);
    const yaw = async () => Number(await world.getAttribute('data-look-yaw'));
    if (river.shot === 'mien') {
      await page.keyboard.down('KeyZ');
      await expect.poll(yaw, { timeout: 30_000 }).toBeLessThan(-60);
      await page.keyboard.up('KeyZ');
      await page.waitForTimeout(3000);
      await page.screenshot({ path: `screenshots/t11-river-${river.shot}-left.png` });
    }
    await page.keyboard.down('KeyC');
    await expect.poll(yaw, { timeout: 30_000 }).toBeGreaterThan(60);
    await page.keyboard.up('KeyC');
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `screenshots/t11-river-${river.shot}-right.png` });
    await page.keyboard.up('ArrowDown');
    expect(errors).toEqual([]);
  });
}
