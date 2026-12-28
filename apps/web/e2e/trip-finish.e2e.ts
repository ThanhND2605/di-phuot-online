import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  parseRoadNetwork,
  parseSave,
  RIDE_ROAD_HALF_WIDTH_M,
  routeHeadingAt,
  serializeSave,
  STEER_SHOULDER_M,
} from '@phuot/shared';
import { SAVE_KEY } from '../src/lib/save-storage';
import networkJson from '../../../packages/content/networks/ha-giang.json' with { type: 'json' };
import { vi } from '../src/i18n/vi';
import { enterPrep, openPrep } from './open-prep';

const network = parseRoadNetwork(networkJson);
const value = async (world: Locator, key: string) =>
  Number(await world.getAttribute(`data-ride-${key}`));
const angle = (radians: number) => Math.atan2(Math.sin(radians), Math.cos(radians));

async function observeRide(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  return errors;
}

async function start(page: Page, query: string, seed = 1, difficulty = 'phuot') {
  const errors = await observeRide(page);
  // Debug query params skip the prep screen, so the difficulty comes from the URL.
  await page.goto(`/?${query}&difficulty=${difficulty}&seed=${seed}&hour=10&weather=clear`);
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  return { world, errors };
}

async function arrive(page: Page) {
  const ride = await start(page, 'segment=ha-giang&km=165.5');
  await page.keyboard.down('KeyW');
  try {
    await expect(page.getByTestId('bus-choice')).toBeVisible({ timeout: 30_000 });
    await expect(ride.world).toHaveAttribute('data-ride-speed', '0');
  } finally {
    await page.keyboard.up('KeyW');
  }
  return ride;
}

test('Meo Vac stops the bike and returning by bus finishes the trip', async ({ page }) => {
  test.setTimeout(90_000);
  const { errors } = await arrive(page);
  const choice = page.getByTestId('bus-choice');
  const bus = choice.getByRole('button', { name: vi['busChoice.bus'] });
  await expect(bus).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(choice).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(choice.getByRole('button').nth(1)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(bus).toBeFocused();
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.screenshot({ path: 'screenshots/bus-choice.png' });
  await bus.click();
  await expect(page.getByRole('dialog', { name: vi['summary.title'], exact: true })).toBeVisible();
  await expect(choice).toBeHidden();
  expect(errors).toEqual([]);
});

test('continuing enters Du Gia without reopening the decision', async ({ page }) => {
  test.setTimeout(90_000);
  const { world, errors } = await arrive(page);
  await page.keyboard.press('Digit2');
  await expect(page.getByTestId('bus-choice')).toBeHidden();
  await page.keyboard.down('KeyW');
  try {
    await expect(world).toHaveAttribute('data-ride-segment', 'vong-du-gia', { timeout: 30_000 });
    const initial = await value(world, 'km');
    await expect
      .poll(() => value(world, 'km'), { timeout: 15_000 })
      .toBeGreaterThan(initial + 0.01);
    await expect(page.getByTestId('bus-choice')).toBeHidden();
  } finally {
    await page.keyboard.up('KeyW');
  }
  expect(errors).toEqual([]);
});

test('a sharp turn at the QL34 junction joins Ha Giang City road westbound', async ({ page }) => {
  test.setTimeout(90_000);
  const loop = network.segments.find((segment) => segment.id === 'vong-du-gia')!;
  const main = network.segments.find((segment) => segment.id === 'ha-giang')!;
  const junction = network.junctions.find((candidate) =>
    candidate.attachments.some(
      (attachment) => attachment.segmentId === loop.id && attachment.distM === loop.lengthM,
    ),
  )!;
  const junctionMainM = junction.attachments.find(
    (attachment) => attachment.segmentId === main.id,
  )!.distM;
  const { world, errors } = await start(
    page,
    `segment=${loop.id}&km=${(loop.lengthM - 0.5) / 1000}&dir=1`,
    // Seed 1 rolls a flat tyre on this stretch; the random-event dialog is covered elsewhere.
    2,
    // Lane assist on Easy pulls the bike back onto the loop at this junction.
    'phuot',
  );
  await page.keyboard.down('KeyS');
  try {
    await expect.poll(() => value(world, 'speed')).toBe(0);
    const target = routeHeadingAt(main.points, junctionMainM) + Math.PI;
    const pivotDeadline = Date.now() + 40_000;
    // Short taps avoid skipping the narrow heading window while pivoting at the T junction.
    while (Math.abs(angle(target - (await value(world, 'heading-rad')))) >= 0.15) {
      expect(Date.now()).toBeLessThan(pivotDeadline);
      const error = angle(target - (await value(world, 'heading-rad')));
      const key = error < 0 ? 'KeyA' : 'KeyD';
      await page.keyboard.down(key);
      await page.waitForTimeout(50);
      await page.keyboard.up(key);
    }
  } finally {
    await page.keyboard.up('KeyS');
  }
  // Latch the first rendered westbound sample in the page. A CDP poll can be
  // serviced several frames later, after unassisted riding has reached the bend.
  const crossing = await world.evaluateHandle((element, segment) => {
    const entry = new Promise<{ km: number; lateral: number }>((resolve, reject) => {
      const sample = () => {
        if (
          element.getAttribute('data-ride-segment') !== segment ||
          element.getAttribute('data-ride-dir') !== '-1'
        )
          return;
        observer.disconnect();
        window.clearTimeout(timeout);
        resolve({
          km: Number(element.getAttribute('data-ride-km')),
          lateral: Number(element.getAttribute('data-ride-lateral')),
        });
      };
      const observer = new MutationObserver(sample);
      const timeout = window.setTimeout(() => {
        observer.disconnect();
        reject(new Error('Did not enter Ha Giang City road westbound'));
      }, 30_000);
      observer.observe(element, {
        attributes: true,
        attributeFilter: ['data-ride-segment', 'data-ride-dir', 'data-ride-km'],
      });
      sample();
    });
    return { entry };
  }, main.id);
  await page.keyboard.down('KeyW');
  try {
    const entry = await crossing.evaluate((state) => state.entry);
    expect(entry.km).toBeLessThan(junctionMainM / 1000);
    expect(Math.abs(entry.lateral)).toBeLessThanOrEqual(RIDE_ROAD_HALF_WIDTH_M + STEER_SHOULDER_M);
  } finally {
    await page.keyboard.up('KeyW');
    await crossing.dispose();
  }
  expect(errors).toEqual([]);
});

test('a rider back on the main road after the loop finishes in Ha Giang City', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await observeRide(page);
  await openPrep(page);
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  const prepButton = (key: 'prep.next' | 'prep.start') =>
    page.getByRole('button', { name: `${vi[key]} →`, exact: true });
  for (let step = 0; step < 3; step++) await prepButton('prep.next').click();
  await prepButton('prep.start').click();
  await expect(page.locator('.prep-screen')).toBeHidden();

  // startPrepared saves a real trip immediately. Keep its schema-valid sim, inventory,
  // event and trip state; only move the rider to the final approach after the loop.
  const raw = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
  const parsed = parseSave(raw);
  if (!parsed.ok) throw new Error(`Expected a real game save: ${parsed.reason}`);
  const save = serializeSave({
    ...parsed.save,
    ride: {
      ...parsed.save.ride,
      segmentId: 'ha-giang',
      dir: -1,
      distM: 60,
      lateralM: 0,
      loopVisited: true,
    },
  });
  // Install after pagehide's automatic save, before the next document reads storage.
  // The clean URL is essential: debug parameters bypass the resume flow.
  await page.addInitScript(({ key, save }) => localStorage.setItem(key, save), {
    key: SAVE_KEY,
    save,
  });
  await page.reload();
  await enterPrep(page);
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await expect(page.getByTestId('resume-card')).toBeVisible();
  await page.getByRole('button', { name: vi['prep.resume'], exact: true }).click();
  await expect(page.getByTestId('resume-card')).toBeHidden();
  await expect(world).toHaveAttribute('data-ride-segment', 'ha-giang');
  await expect(world).toHaveAttribute('data-ride-dir', '-1');
  await page.keyboard.down('KeyW');
  try {
    await expect(
      page.getByRole('dialog', { name: vi['summary.titleLoop'], exact: true }),
    ).toBeVisible({ timeout: 30_000 });
  } finally {
    await page.keyboard.up('KeyW');
  }
  await expect(page.getByTestId('bus-choice')).toBeHidden();
  await expect(world).toHaveAttribute('data-ride-speed', '0');
  await page.screenshot({ path: 'screenshots/loop-finish.png' });
  expect(errors).toEqual([]);
});
