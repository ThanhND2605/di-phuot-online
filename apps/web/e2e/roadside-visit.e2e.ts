import { expect, test, type Page } from '@playwright/test';
import { haGiangNetwork, haGiangRoadsideEvents } from '@phuot/content';
import { AUTOPILOT_STOP_WINDOW_M, type RoadsideEventSpot, type SaveGame } from '@phuot/shared';
import { vi } from '../src/i18n/vi';
import { enterPrep, openPrep } from './open-prep';

// Events that come by themselves wait for the first five kilometres, so these stalls are nearer to
// the start of their road, and none of the rides here can be interrupted by one.
const TRIP = { seed: 38, seasonId: 'hoa-dao', difficultyId: 'relaxed' } as const;
const DIR = -1;
const corn = haGiangRoadsideEvents(TRIP).find(
  ({ eventId, segmentId }) => eventId === 'corn-seller' && segmentId === 'vong-du-gia',
)!;
const NAME = `${vi['poi.prompt']} ${vi['event.corn-seller.place']}`;
const button = (page: Page) => page.locator('.poi-prompts button', { hasText: NAME });
const card = (page: Page) =>
  page.getByRole('dialog', { name: vi['event.corn-seller.title'], exact: true });

async function quiet(page: Page) {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
}
const ready = (page: Page) =>
  expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 90_000,
  });

async function startBefore(page: Page, gapM: number) {
  await quiet(page);
  const query = new URLSearchParams({
    segment: corn.segmentId,
    km: String((corn.distM - gapM * DIR) / 1000),
    dir: String(DIR),
    seed: String(TRIP.seed),
    season: TRIP.seasonId,
    difficulty: TRIP.difficultyId,
    weather: 'clear',
    hour: '10',
  });
  await page.goto(`/?${query}`);
  await ready(page);
}

/** The ride right now; toGoM is negative once the bike has gone past the stall. */
async function ride(page: Page) {
  return page.evaluate(
    async ([path, spotM, dir]) => {
      const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
      const game = useGameStore.getState()!;
      return {
        toGoM: (spotM - game.km * 1000) * dir,
        speedKmh: game.speedKmh,
        eventId: game.event?.id,
        moneyVnd: game.sim.moneyVnd,
        focus: document.activeElement?.tagName,
      };
    },
    ['/src/state/game-store.ts', corn.distM, DIR] as const,
  );
}

/** Rides past the stall from here on, watching every change of the ride and every drawn frame. */
async function watch(page: Page) {
  await page.evaluate(async (path) => {
    const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
    const seen = { events: 0, slowestKmh: Infinity, fast: false, offers: [] as string[] };
    const boxes = new Set<string>();
    useGameStore.subscribe((game) => {
      if (!game) return;
      if (game.event) seen.events++;
      seen.fast ||= game.speedKmh > 30;
      if (seen.fast) seen.slowestKmh = Math.min(seen.slowestKmh, game.speedKmh);
      const offer = game.nearbyEvent?.spot.id ?? '';
      if (seen.offers.at(-1) !== offer) seen.offers.push(offer);
    });
    const look = () => {
      const box = document.querySelector('.poi-prompts button')?.getBoundingClientRect();
      if (box) boxes.add([box.left, box.top, box.width, box.height].map(Math.round).join());
      requestAnimationFrame(look);
    };
    look();
    Object.assign(window, { visitWatch: () => ({ ...seen, boxes: [...boxes] }) });
  }, '/src/state/game-store.ts');
  return () =>
    page.evaluate(() =>
      (
        window as unknown as {
          visitWatch(): {
            events: number;
            slowestKmh: number;
            fast: boolean;
            offers: string[];
            boxes: string[];
          };
        }
      ).visitWatch(),
    );
}

/** Everything drawn in the HUD that touches the button, and whether the button is all there. */
async function layout(page: Page) {
  return page.evaluate((name) => {
    const button = Array.from(document.querySelectorAll('.poi-prompts button')).find((node) =>
      node.textContent?.includes(name),
    );
    if (!button) return 'no button';
    const box = button.getBoundingClientRect();
    // The mark of an active button hangs over its corner.
    const spareM = button.getAttribute('aria-pressed') === 'true' ? 9 : 0;
    const draws = (node: Element) => {
      const style = getComputedStyle(node);
      return (
        node instanceof HTMLCanvasElement ||
        node instanceof SVGElement ||
        style.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
        style.backgroundImage !== 'none' ||
        Array.from(node.childNodes).some(
          (child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
        )
      );
    };
    const covers = Array.from(document.querySelectorAll('.hud *')).filter((node) => {
      if (node.contains(button) || button.contains(node)) return false;
      if (!node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
      const other = node.getBoundingClientRect();
      return (
        other.width > 0 &&
        other.left < box.right + spareM - 1 &&
        other.right > box.left + 1 &&
        other.top < box.bottom - 1 &&
        other.bottom > box.top - spareM + 1 &&
        draws(node)
      );
    });
    const text = button.querySelector('.poi-prompt-text')!;
    return {
      covers: covers.map((node) => node.outerHTML.slice(0, 120)),
      inside: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
      big: box.width >= 44 && box.height >= 44,
      cut: text.scrollHeight > text.clientHeight + 1,
    };
  }, NAME);
}
const clear = { covers: [], inside: true, big: true, cut: false };
const picture = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/t39-10-visit/${name}.png` });

test.beforeEach(() => {
  test.setTimeout(240_000);
});

const pressed = (page: Page, on: boolean) =>
  expect(button(page)).toHaveAttribute('aria-pressed', String(on));

/** The card is open and the bike stands at the stall. */
async function arrive(page: Page) {
  await expect(card(page)).toBeVisible({ timeout: 90_000 });
  const there = await ride(page);
  expect(there.eventId).toBe('corn-seller');
  expect(there.speedKmh).toBe(0);
  expect(Math.abs(there.toGoM)).toBeLessThanOrEqual(AUTOPILOT_STOP_WINDOW_M);
  await expect(button(page)).toHaveCount(0);
  return there;
}
/** Says no, and rides on with the keys that belong to the bike again. */
async function rideOn(page: Page, moneyVnd: number) {
  await card(page).getByRole('button', { name: vi['event.corn-seller.pass'] }).click();
  await expect(card(page)).toBeHidden();
  // The road slopes here, so the bike would roll away while the test is looking.
  await page.keyboard.down('KeyS');
  // Still there for somebody who thinks again.
  await expect(button(page)).toBeVisible();
  const after = await ride(page);
  expect(after.moneyVnd).toBe(moneyVnd);
  expect(after.focus).toBe('BODY');
  await page.keyboard.up('KeyS');
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => (await ride(page)).toGoM, { timeout: 60_000, intervals: [300] })
    .toBeLessThan(-60);
  expect((await ride(page)).speedKmh).toBeGreaterThan(15);
  await expect(card(page)).toBeHidden();
}

for (const [width, height, touch] of [
  [1280, 720, false],
  [844, 390, true],
  [390, 844, true],
] as const)
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test('riding past with the gas held never stops the bike', async ({ page }) => {
      await startBefore(page, 420);
      const watched = await watch(page);
      await page.keyboard.down('KeyW');
      await expect(button(page)).toBeVisible({ timeout: 60_000 });
      expect(await layout(page)).toEqual(clear);
      await picture(page, `${width}x${height}-riding`);
      await expect
        .poll(async () => (await ride(page)).toGoM, { timeout: 120_000, intervals: [300] })
        .toBeLessThan(-100);
      const seen = await watched();
      expect(seen.events).toBe(0);
      expect(seen.fast).toBe(true);
      expect(seen.slowestKmh).toBeGreaterThan(20);
      // The button came and went, and stood still in between.
      expect(seen.offers).toEqual(['', corn.id, '']);
      expect(seen.boxes).toHaveLength(1);
      await expect(button(page)).toHaveCount(0);
      await expect(card(page)).toBeHidden();
    });

    // From a standstill, so the button cannot slip away from a slow computer.
    test('pressing the button brings the bike to the stall', async ({ page }) => {
      await startBefore(page, 130);
      await expect(button(page)).toBeVisible({ timeout: 30_000 });
      await pressed(page, false);
      const box = await button(page).boundingBox();
      if (touch) await button(page).tap();
      else await button(page).click();
      await pressed(page, true);
      // The next Space or Enter must not press it again.
      expect((await ride(page)).focus).toBe('BODY');
      expect(await button(page).boundingBox()).toEqual(box);
      expect(await layout(page)).toEqual(clear);
      await picture(page, `${width}x${height}-on-the-way`);
      const { moneyVnd } = await arrive(page);
      await rideOn(page, moneyVnd);
    });
  });

test('the E key stops a fast bike at the stall though the gas is still held', async ({ page }) => {
  await startBefore(page, 420);
  await page.keyboard.down('KeyW');
  await expect(button(page)).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press('KeyE');
  await pressed(page, true);
  await expect(button(page)).toHaveAttribute('aria-keyshortcuts', 'E');
  await expect(button(page).locator('kbd')).toBeVisible();
  await picture(page, '1280x720-riding-on-the-way');
  const { moneyVnd } = await arrive(page);
  await page.keyboard.up('KeyW');
  await rideOn(page, moneyVnd);
});

test('a second press on the way lets the bike ride on', async ({ page }) => {
  await startBefore(page, 420);
  await page.keyboard.down('KeyW');
  await expect(button(page)).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press('KeyE');
  await pressed(page, true);
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await ride(page)).toGoM, { timeout: 60_000, intervals: [300] })
    .toBeLessThan(-60);
  expect((await ride(page)).eventId).toBeUndefined();
});

test('what was bought is gone for the rest of the trip, also after a reload', async ({ page }) => {
  await quiet(page);
  await openPrep(page);
  for (const key of ['prep.next', 'prep.next', 'prep.next', 'prep.start'] as const)
    await page.getByRole('button', { name: `${vi[key]} →`, exact: true }).click();
  await expect(page.locator('.prep-screen')).toBeHidden();

  const resume = async () => {
    await page.reload();
    await enterPrep(page);
    await page.getByRole('button', { name: vi['prep.resume'], exact: true }).click();
    await expect(page.locator('.prep-screen')).toBeHidden();
    // The road slopes at the stall, so without the brake the bike would roll away from it.
    await page.keyboard.down('KeyS');
    await ready(page);
  };
  // The ride writes its save when the page goes away, so it is edited from the title screen.
  await page.reload();
  await expect(page.getByRole('button', { name: vi['title.prepare'], exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await page.evaluate(
    ([trip, spot, dir]) => {
      const key = 'phuot-chibi:save:v1';
      const save = JSON.parse(localStorage.getItem(key)!) as SaveGame;
      const { segmentId, distM } = spot;
      Object.assign(save, trip);
      Object.assign(save.ride, { segmentId, distM, dir, lateralM: 1.4, odometerM: 0 });
      localStorage.setItem(key, JSON.stringify(save));
    },
    [TRIP, corn, DIR] as [typeof TRIP, RoadsideEventSpot, number],
  );
  await resume();
  await expect(button(page)).toBeVisible({ timeout: 30_000 });
  const { moneyVnd } = await ride(page);
  await page.keyboard.press('KeyE');
  await card(page).getByRole('button', { name: vi['event.corn-seller.buy'], exact: true }).click();
  await expect(card(page)).toBeHidden();
  await page.keyboard.up('KeyS');
  await page.keyboard.down('KeyS');
  expect((await ride(page)).moneyVnd).toBe(moneyVnd - 20_000);
  await expect(button(page)).toHaveCount(0);
  await page.keyboard.press('KeyE');
  await expect(card(page)).toBeHidden();
  await page.keyboard.up('KeyS');

  await resume();
  const later = await ride(page);
  // Close enough for the button of a place that is not used up.
  expect(Math.abs(later.toGoM)).toBeLessThan(16);
  expect(later.moneyVnd).toBe(moneyVnd - 20_000);
  await expect(button(page)).toHaveCount(0);
});

test('the stalls of this file are where they are expected', () => {
  const road = haGiangNetwork.segments.find(({ id }) => id === corn.segmentId)!;
  expect(corn.distM).toBeGreaterThan(400);
  expect(corn.distM).toBeLessThan(Math.min(4500, road.lengthM - 450));
});
