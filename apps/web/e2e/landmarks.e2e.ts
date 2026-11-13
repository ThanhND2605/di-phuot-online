import { expect, test } from '@playwright/test';

// Start a little before each landmark (route km of its stop) so the chase camera faces it.
for (const landmark of [
  { id: 'cong-troi-quan-ba', km: 44.4, shot: 'cong-troi' },
  { id: 'nui-doi-co-tien', km: 48.5, shot: 'nui-doi' },
  { id: 'dinh-thu-ho-vuong', km: 128.75, shot: 'nha-vuong' },
  { id: 'ma-pi-leng', km: 154.05, shot: 'ma-pi-leng' },
]) {
  test(`shows the ${landmark.id} landmark on the ground`, async ({ page }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/?km=${landmark.km}&hour=10&weather=clear`);
    const world = page.locator('[data-ride-speed]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
    await expect
      .poll(async () => (await world.getAttribute('data-landmarks-visible'))?.split(',') ?? [], {
        timeout: 20_000,
      })
      .toContain(landmark.id);
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `screenshots/t11-landmark-${landmark.shot}.png` });
    expect(errors).toEqual([]);
  });
}
