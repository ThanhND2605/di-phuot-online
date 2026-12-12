import { expect, test } from '@playwright/test';
import { vi } from '../src/i18n/vi';
import { freezeClock } from './freeze-clock';

const scenes = [
  { id: 'do-xang', key: 'refueling', duration: 6 },
  { id: 'an-com-pho', key: 'ricePho', duration: 6 },
  { id: 'an-thang-co', key: 'thangCo', duration: 6 },
  { id: 'an-chao-au-tau', key: 'auTau', duration: 6 },
  { id: 'uong-tra', key: 'tea', duration: 6 },
  { id: 'ngo-nuong', key: 'cornGrill', duration: 6 },
  { id: 'so-cuu', key: 'firstAid', duration: 6 },
  { id: 'keo-xe', key: 'rescue', duration: 5 },
  { id: 'sua-xe', key: 'repair', duration: 6 },
  { id: 'ngu-homestay', key: 'homestay', duration: 7 },
  { id: 'ngu-homestay-cham-soc', key: 'homestayCare', duration: 7 },
] as const;

for (const { id, key, duration } of scenes) {
  test(`${id}: subtitles, staged pictures and automatic completion`, async ({ page }) => {
    // runFor renders every frame; a seven-second timeline can take minutes at ~2 FPS on CI.
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    await page.clock.install();
    // Finish loading before starting the timeline, so slow world setup cannot consume line 1.
    await page.goto(`/?cutscene=${id}&skipPrep=0&hour=10&weather=clear`);
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 30_000,
    });
    for (let step = 0; step < 3; step++)
      await page.getByRole('button', { name: vi['prep.next'] }).click();
    await freezeClock(page);
    const started = await page.evaluate(() => performance.now());
    await page.getByRole('button', { name: vi['prep.start'] }).click();
    await page.clock.runFor(100);
    const overlay = page.getByTestId('cutscene-overlay');
    await expect(overlay).toBeVisible();
    await expect(overlay.getByText(vi[`cutscene.${key}.line1`], { exact: true })).toBeVisible();
    // Step real frames with the clock paused: slow screenshots cannot consume the next subtitle.
    if (['refueling', 'ricePho', 'thangCo', 'auTau', 'tea'].includes(key)) {
      await page.clock.runFor(700);
      await page.screenshot({ path: `screenshots/t30-${id}-start.png` });
      await page.clock.fastForward(3700);
      await page.clock.runFor(32);
      await expect(overlay.getByText(vi[`cutscene.${key}.line2`], { exact: true })).toBeVisible();
      await page.screenshot({ path: `screenshots/t30-${id}-end.png` });
    } else if (key === 'homestay' || key === 'homestayCare') {
      await page.screenshot({ path: `screenshots/cutscene-${id}.png` });
      await page.clock.runFor(2200);
      await expect(overlay.getByText(vi[`cutscene.${key}.line2`], { exact: true })).toBeVisible();
      await page.clock.runFor(600);
      await page.screenshot({ path: `screenshots/cutscene-${id}-night.png` });
      await page.clock.runFor(2400);
      await expect(overlay.getByText(vi[`cutscene.${key}.line3`], { exact: true })).toBeVisible();
      await page.screenshot({ path: `screenshots/cutscene-${id}-dawn.png` });
    } else {
      // Capture within the scene, after its opening pose has had time to read.
      await page.clock.resume();
      await page.waitForTimeout(duration * 300);
      await freezeClock(page);
      await expect(overlay).toBeVisible();
      await page.screenshot({ path: `screenshots/cutscene-${id}.png` });
    }
    // Timestamp removal in the page: exclude frozen spans and slow Node polling/IPC after completion.
    // Register before resuming, and keep the visibility assertion to bound automatic completion.
    const completion = await overlay.evaluateHandle(
      (element, start) => ({
        elapsed: new Promise<number>((resolve) => {
          const observer = new MutationObserver(() => {
            if (element.isConnected) return;
            observer.disconnect();
            resolve(performance.now() - start);
          });
          observer.observe(document.body, { childList: true, subtree: true });
        }),
      }),
      started,
    );
    await page.clock.resume();
    await expect(overlay).toBeHidden({ timeout: duration * 1000 + 2500 });
    const elapsed = await completion.evaluate((result) => result.elapsed);
    await completion.dispose();
    expect(elapsed).toBeGreaterThanOrEqual((duration - 1) * 1000);
    expect(elapsed).toBeLessThan(duration * 1000 + 2500);
    expect(errors).toEqual([]);
  });
}
