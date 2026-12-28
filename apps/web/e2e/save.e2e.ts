import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { timeOfDay } from '@phuot/shared';
import { vi } from '../src/i18n/vi';
import { enterPrep, openPrep } from './open-prep';

const saveKey = 'phuot-chibi:save:v1';
const button = (page: Page, key: keyof typeof vi) =>
  page.getByRole('button', {
    name: key === 'prep.next' || key === 'prep.start' ? `${vi[key]} →` : vi[key],
    exact: true,
  });

test.beforeEach(async ({ page }) => {
  test.setTimeout(90_000);
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await openPrep(page);
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 30_000,
  });
});

async function startDefaultTrip(page: Page) {
  for (let step = 0; step < 3; step++) await button(page, 'prep.next').click();
  await button(page, 'prep.start').click();
  await expect(page.locator('.prep-screen')).toBeHidden();
}

async function snapshot(page: Page) {
  return page.evaluate(async (path) => {
    const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
    const state = useGameStore.getState()!;
    return {
      km: state.km,
      fuel: state.sim.fuelL,
      clock: state.sim.clockMin,
      difficulty: state.difficultyId,
      tripId: state.session.tripId,
    };
  }, '/src/state/game-store.ts');
}

test('hidden tab saves a ride, reload offers focused resume and restores progress', async ({
  page,
}) => {
  await startDefaultTrip(page);
  await page.keyboard.down('ArrowUp');
  await expect.poll(async () => (await snapshot(page)).km).toBeGreaterThan(0.01);
  await page.waitForTimeout(2500);
  await page.keyboard.up('ArrowUp');
  // Pause the simulation so pagehide on reload saves the same state as the hidden event.
  await page.locator('.backpack-toggle').click();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const before = await snapshot(page);
  const saved = await page.evaluate((key) => localStorage.getItem(key), saveKey);
  expect(saved).not.toBeNull();
  const parsed: unknown = JSON.parse(saved!);
  expect(parsed).toMatchObject({
    bikeId: 'wave',
    realWeather: false,
    difficultyId: before.difficulty,
    sim: { fuelL: before.fuel, clockMin: before.clock },
    ride: { distM: before.km * 1000 },
  });
  await page.reload();
  await enterPrep(page);
  const card = page.getByTestId('resume-card');
  await expect(card).toBeVisible();
  await expect(button(page, 'prep.resume')).toBeFocused();
  await expect(card).toContainText(`${before.km.toFixed(1)} km`);
  const { day, hour, minute } = timeOfDay(before.clock);
  await expect(card).toContainText(
    `Ngày ${day + 1} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  );
  await expect(card).toContainText(vi[`prep.${before.difficulty}`]);
  // The VI/EN toggle now precedes the card, so step forward to its sibling and back.
  await page.keyboard.press('Tab');
  await expect(button(page, 'prep.newTrip')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(button(page, 'prep.resume')).toBeFocused();
  await page.screenshot({ path: 'screenshots/resume-card.png' });
  await button(page, 'prep.resume').click();
  await expect(card).toBeHidden();
  const after = await snapshot(page);
  expect(Math.abs(after.km - before.km)).toBeLessThan(0.005);
  expect(Math.abs(after.fuel - before.fuel)).toBeLessThan(0.01);
  expect(Math.abs(after.clock - before.clock)).toBeLessThan(1);
  expect(after.difficulty).toBe(before.difficulty);
  expect(after.tripId).toBe(before.tripId);
});

test('new trip requires confirmation, cancel preserves the save, confirm clears it', async ({
  page,
}) => {
  await startDefaultTrip(page);
  await page.reload();
  await enterPrep(page);
  await expect(page.getByTestId('resume-card')).toBeVisible();
  await button(page, 'prep.newTrip').click();
  await expect(page.getByTestId('resume-card')).toContainText(vi['prep.eraseTrip']);
  await expect(button(page, 'prep.confirmNew')).toBeFocused();
  await button(page, 'prep.cancelNew').click();
  await expect(button(page, 'prep.resume')).toBeFocused();
  expect(await page.evaluate((key) => localStorage.getItem(key), saveKey)).not.toBeNull();
  await button(page, 'prep.newTrip').click();
  await button(page, 'prep.confirmNew').click();
  await expect(page.getByTestId('resume-card')).toBeHidden();
  await expect(button(page, 'prep.next')).toBeVisible();
  await expect(page.getByRole('heading', { name: vi['prep.step1'], exact: true })).toBeFocused();
  expect(await page.evaluate((key) => localStorage.getItem(key), saveKey)).toBeNull();
});

test('malformed save enters normal preparation and leaves the stored value intact', async ({
  page,
}) => {
  await page.evaluate((key) => localStorage.setItem(key, '{broken'), saveKey);
  await page.reload();
  await enterPrep(page);
  await expect(button(page, 'prep.next')).toBeVisible();
  await expect(page.getByTestId('resume-card')).toBeHidden();
  expect(await page.evaluate((key) => localStorage.getItem(key), saveKey)).toBe('{broken');
});
