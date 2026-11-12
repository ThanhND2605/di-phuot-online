import { expect, test } from '@playwright/test';

test('look-around turns the view with keys and pointer drag while parked', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?km=154.05&hour=10&weather=clear');
  const world = page.locator('[data-ride-speed]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  const yaw = async () => Number(await world.getAttribute('data-look-yaw'));
  expect(await yaw()).toBe(0);
  // Brake so the bike stays parked: the view only returns behind the bike while moving.
  await page.keyboard.down('ArrowDown');
  await page.keyboard.down('KeyC');
  await expect.poll(yaw, { timeout: 20_000 }).toBeGreaterThan(20);
  await page.keyboard.up('KeyC');
  const right = await yaw();
  await page.screenshot({ path: 'screenshots/t11-look-right.png' });

  // Drag left and down: the gorge is on the left at Mã Pí Lèng.
  const box = await page.locator('canvas[data-engine]').boundingBox();
  if (!box) throw new Error('canvas has no bounding box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.35;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 400, y + 150, { steps: 10 });
  await page.mouse.up();
  await expect.poll(yaw, { timeout: 20_000 }).toBeLessThan(right - 100);
  await page.waitForTimeout(3000);
  // Parked: the view must not drift back on its own.
  expect(await yaw()).toBeLessThan(right - 100);
  await page.screenshot({ path: 'screenshots/t11-look-gorge.png' });
  await page.keyboard.up('ArrowDown');
  expect(errors).toEqual([]);
});
