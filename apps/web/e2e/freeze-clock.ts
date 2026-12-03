import type { Page } from '@playwright/test';

// Wall-clock timelines (cutscenes, rescue, crash recovery) outlast multi-step checks at ~2 FPS on CI.
// A busy page can pass a near pause target before pauseAt lands, so retry with a fresh target
// instead of jumping far ahead and eating into the timeline being checked.
export async function freezeClock(page: Page) {
  for (let attempt = 1; ; attempt++) {
    const target = await page.evaluate(() => Date.now() + 300);
    try {
      await page.clock.pauseAt(target);
      return;
    } catch (error) {
      if (attempt >= 10 || !String(error).includes('Cannot fast-forward to the past')) throw error;
    }
  }
}
