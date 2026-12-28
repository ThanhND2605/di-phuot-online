import { expect, test, type Locator, type Page } from '@playwright/test';
import { haGiangRoute } from '@phuot/content';
import { AUTOPILOT_STOP_WINDOW_M } from '@phuot/shared';
import { vi } from '../src/i18n/vi';
import { en } from '../src/i18n/en';
import { placeName } from '../src/i18n/place-name';
import { openPrep } from './open-prep';

const km = async (world: Locator) => Number(await world.getAttribute('data-ride-km'));

async function start(page: Page, query: string) {
  await page.goto(`/?${query}&weather=clear&hour=12&seed=2&skipPrep=1`);
  const world = page.locator('[data-ride-speed]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
  await expect(world).toHaveAttribute('data-autopilot', '0');
  return world;
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(240_000);
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
});

test('Phuot autopilot covers 0.2 km without W and the pedal cancels it', async ({ page }) => {
  const world = await start(page, 'km=0&difficulty=phuot');
  const initial = await km(world);
  await page.keyboard.press('KeyL');
  await expect(world).toHaveAttribute('data-autopilot', '1', { timeout: 15_000 });
  await expect(page.getByTestId('autopilot-label')).toHaveText(vi['hud.autopilot.label']);
  await page.screenshot({ path: 'screenshots/autopilot-label.png' });
  await expect
    .poll(async () => (await km(world)) - initial, { timeout: 180_000 })
    .toBeGreaterThanOrEqual(0.2);
  await page.keyboard.down('KeyW');
  try {
    await expect(world).toHaveAttribute('data-autopilot', '0', { timeout: 15_000 });
    await expect(world).toHaveAttribute('data-autopilot-reason', 'pedal');
    await expect(page.getByTestId('autopilot-label')).toBeHidden();
  } finally {
    await page.keyboard.up('KeyW');
  }
});

test('autopilot stops at a landmark and L continues beyond it', async ({ page }) => {
  const stop = haGiangRoute.stops.find((stop) => stop.id === 'doc-bac-sum');
  if (!stop) throw new Error('Missing Bac Sum stop');
  // toggleAutopilot skips a stop already within stopAt's 200 m interaction radius.
  const world = await start(page, `km=${(stop.distM - 300) / 1000}&difficulty=phuot`);
  await page.keyboard.press('KeyL');
  await expect(world).toHaveAttribute('data-autopilot', '1', { timeout: 15_000 });
  // Notice has a four-second lifetime; observe it before waiting for sampled ride telemetry.
  const notice = page.getByTestId('autopilot-notice');
  await expect(notice).toHaveText(
    vi['hud.autopilot.arrived'].replace('{stop}', placeName(stop, 'vi')),
    { timeout: 180_000 },
  );
  await page.screenshot({ path: 'screenshots/autopilot-arrived.png' });
  await expect(world).toHaveAttribute('data-autopilot', '0', { timeout: 15_000 });
  await expect(world).toHaveAttribute('data-autopilot-reason', 'stop');
  await expect(world).toHaveAttribute('data-ride-speed', '0', { timeout: 15_000 });
  const stopped = await km(world);
  expect(Math.abs(stopped * 1000 - stop.distM)).toBeLessThanOrEqual(AUTOPILOT_STOP_WINDOW_M);
  // Several telemetry reports must agree before resuming.
  await page.waitForTimeout(3100);
  expect(await km(world)).toBe(stopped);
  await expect(notice).toBeHidden({ timeout: 5000 });
  await page.keyboard.press('KeyL');
  await expect(world).toHaveAttribute('data-autopilot', '1', { timeout: 15_000 });
  await expect
    .poll(() => km(world), { timeout: 180_000 })
    .toBeGreaterThan(stop.distM / 1000 + 0.05);
});

for (const locale of ['vi', 'en'] as const) {
  test(`Real difficulty refuses autopilot (${locale})`, async ({ page }) => {
    if (locale === 'en') {
      await openPrep(page);
      await page.getByRole('button', { name: vi['locale.enLabel'], exact: true }).click();
    }
    const world = await start(page, 'km=0&difficulty=real');
    const initial = await km(world);
    await expect(
      page.getByText((locale === 'vi' ? vi : en)['hud.autopilot.controls'], { exact: true }),
    ).toBeHidden();
    await page.keyboard.press('KeyL');
    await expect(page.getByTestId('autopilot-notice')).toHaveText(
      (locale === 'vi' ? vi : en)['hud.autopilot.unavailableReal'],
    );
    await page.screenshot({ path: `screenshots/autopilot-real-${locale}.png` });
    await expect(page.getByTestId('autopilot-notice')).toBeHidden({ timeout: 10_000 });
    await expect(world).toHaveAttribute('data-autopilot', '0');
    await expect(world).toHaveAttribute('data-autopilot-reason', '');
    await expect(world).toHaveAttribute('data-ride-speed', '0');
    expect(await km(world)).toBe(initial);
  });
}
