import { expect, test, type Locator, type Page } from '@playwright/test';
import { en } from '../src/i18n/en';
import { vi } from '../src/i18n/vi';

const CALM = 'skipPrep=1&difficulty=relaxed&seed=1&hour=10&weather=clear';
/** Straight for 350 m, with no place to stop at and no guard rail. */
const OPEN_ROAD = `/?km=38.35&${CALM}`;
/** The start of the trip: a place to eat and a town to visit, both in reach. */
const TWO_PLACES = `/?km=0&${CALM}`;

const phone = (width: number, height: number) => ({
  viewport: { width, height },
  hasTouch: true,
  isMobile: true,
});
const SCREENS = [
  { name: 'sideways', touch: true, use: phone(844, 390) },
  { name: 'a small phone sideways', touch: true, use: phone(667, 375) },
  { name: 'upright', touch: true, use: phone(390, 844) },
  { name: 'a small phone upright', touch: true, use: phone(360, 640) },
  { name: 'computer', touch: false, use: { viewport: { width: 1280, height: 720 } } },
];

const hud = (page: Page) => page.locator('.hud');
const sign = (page: Page) => page.getByTestId('road-sign');
const pills = (page: Page) => page.locator('.hud-gauge-pill');
const visits = (page: Page) => page.locator('.poi-prompts button');
const gas = (page: Page) => page.getByRole('button', { name: vi['ride.touch.gas'], exact: true });
const brake = (page: Page) =>
  page.getByRole('button', { name: vi['ride.touch.brake'], exact: true });
const pad = (page: Page) => page.getByRole('slider', { name: vi['ride.touch.steer'], exact: true });
const ride = async (page: Page, key: string) =>
  Number(await page.locator('[data-world-ready]').getAttribute(`data-ride-${key}`));

/** Only there while the bike stands: the clock, the money, the levels and the map. */
const AT_REST = ['.hud-clock', '.hud-wallet', '.hud-gauge.fuelL', '.hud-gauge.hydration'];

async function open(page: Page, url: string) {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.goto(url);
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 90_000,
  });
  await expect(hud(page)).toHaveAttribute('data-rest', 'true');
}

async function middleOf(target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error('Nothing to press');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Real fingers: Playwright's own tap() knows only one, and lifts it right away. */
async function fingers(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const down = new Map<number, { x: number; y: number; id: number }>();
  const send = (type: 'touchStart' | 'touchMove') =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...down.values()] });
  return {
    async press(id: number, target: Locator) {
      down.set(id, { ...(await middleOf(target)), id });
      await send('touchStart');
    },
    async slide(id: number, dx: number) {
      const point = down.get(id);
      if (!point) throw new Error(`Finger ${id} is not down`);
      down.set(id, { ...point, x: point.x + dx });
      await send('touchMove');
    },
    async lift(id: number) {
      const point = down.get(id);
      if (!point) throw new Error(`Finger ${id} is not down`);
      down.delete(id);
      // Here the list names the fingers that leave, not the ones that stay.
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [point] });
    },
  };
}

/** Gives gas the way this screen offers it, and hands back how to let go. */
async function giveGas(page: Page, touch: boolean) {
  if (!touch) {
    await page.keyboard.down('KeyW');
    return () => page.keyboard.up('KeyW');
  }
  const hand = await fingers(page);
  await hand.press(1, gas(page));
  return () => hand.lift(1);
}

/** Every block that floats over the ride, the rider, and what must not touch. */
async function layout(page: Page) {
  return page.evaluate(() => {
    const parts = [
      '.hud-sign',
      '.hud-strip-road',
      '.hud-pinbar > .hud-pin',
      '.hud-hand > .hud-pin',
      '.hud-menu-toggle',
      '.hud-pill',
      '.hud-messages .hud-note',
      '.hud-status',
      '.hud-resources',
      '.hud-map',
      '.hud-map-open',
      '.hud-upcoming',
      '.hud-speed',
      '.touch-pad',
      '.touch-gas-button',
      '.touch-brake',
      '.poi-prompts button',
      '.hud-key-line',
      '.hud-debug',
      '.hud-credits',
    ].flatMap((selector) =>
      Array.from(document.querySelectorAll(selector))
        .filter((node) => node.checkVisibility({ visibilityProperty: true }))
        .map((node) => ({ selector, node, box: node.getBoundingClientRect() })),
    );
    // The camera makes the rider as large as the screen is high, which counts on a narrow one.
    const wide = Math.max(innerWidth * 0.1, innerWidth < innerHeight ? innerHeight * 0.125 : 0);
    const rider = {
      selector: 'the rider',
      node: undefined,
      box: new DOMRect((innerWidth - wide) / 2, innerHeight * 0.45, wide, innerHeight * 0.2),
    };
    const all = [...parts, rider];
    // One card on a phone: the map lies on the left part of the levels, and on its own button.
    const card = ['.hud-status', '.hud-resources', '.hud-map', '.hud-map-open'];
    return {
      overlaps: all.flatMap((a, index) =>
        all
          .slice(index + 1)
          .filter(
            (b) =>
              !(card.includes(a.selector) && card.includes(b.selector)) &&
              a.box.left < b.box.right - 1 &&
              a.box.right > b.box.left + 1 &&
              a.box.top < b.box.bottom - 1 &&
              a.box.bottom > b.box.top + 1,
          )
          .map((b) => `${a.selector} × ${b.selector}`),
      ),
      outside: parts
        .filter(
          ({ box }) =>
            box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight,
        )
        .map(({ selector }) => selector),
      small: parts
        .filter(
          ({ node, box }) =>
            (node.matches('button') || node.matches('.touch-pad')) &&
            (box.width < 44 || box.height < 44),
        )
        .map(({ selector }) => selector),
    };
  });
}
const clear = { overlaps: [], outside: [], small: [] };
/** Blocks change their size while a name or a font arrives; what counts is where they end up. */
const expectClear = (page: Page) =>
  expect.poll(() => layout(page), { timeout: 15_000 }).toEqual(clear);

for (const { name, touch, use } of SCREENS) {
  test.describe(`the ride on ${name}, ${use.viewport.width}x${use.viewport.height}`, () => {
    test.use(use);

    test('shows everything at rest and only the road once there is gas', async ({ page }) => {
      test.setTimeout(180_000);
      await open(page, OPEN_ROAD);
      for (const part of [...AT_REST, '.hud-map']) await expect(page.locator(part)).toBeVisible();
      await expect(page.getByTestId('hud-clock')).toHaveText(/^10:\d\d$/);
      await expect(sign(page)).toHaveText(/ \d+,\d km$/);
      await expect(page.getByTestId('height-strip')).toBeVisible();
      await expect(pills(page)).toHaveCount(0);
      await expect(page.locator('.hud-key-line')).toBeVisible({ visible: !touch });
      await expectClear(page);

      const letGo = await giveGas(page, touch);
      await expect(hud(page)).toHaveAttribute('data-rest', 'false', { timeout: 20_000 });
      for (const part of [...AT_REST, '.hud-map', '.hud-key-line', '.hud-debug'])
        await expect(page.locator(part)).toBeHidden();
      await expect(sign(page)).toBeVisible();
      await expect(page.getByTestId('height-strip')).toBeVisible();
      await expect(page.getByTestId('hud-speed')).toBeVisible();
      await expect(page.locator('.hud-credits > span')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.touch-controls')).toHaveCount(touch ? 1 : 0);
      await expect(page.locator('.hud-map-open')).toBeVisible({ visible: !touch });
      await expectClear(page);
      await letGo();
    });

    test('warns about a low tank beside the places to visit', async ({ page }) => {
      test.setTimeout(180_000);
      await open(page, `${TWO_PLACES}&fuel=0.6`);
      await expect(visits(page)).toHaveCount(2, { timeout: 30_000 });
      // Standing still, the levels themselves tell it.
      await expect(pills(page)).toBeHidden();
      await expect(page.locator('.hud-gauge.fuelL')).toHaveAttribute('data-level', 'low');
      await expect(page.locator('.poi-prompts button[data-main="true"]')).toHaveCount(1);
      for (const button of await visits(page).all())
        expect((await button.boundingBox())!.x).toBeGreaterThan(use.viewport.width * 0.5);
      await expectClear(page);

      const letGo = await giveGas(page, touch);
      await expect(pills(page)).toBeVisible({ timeout: 20_000 });
      await expect(pills(page)).toHaveText(/^Xăng còn 1\d%$/);
      await letGo();
      await expectClear(page);
    });
  });
}

test.describe('on a computer', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('moves the bike along the strip without drawing the heights again', async ({ page }) => {
    test.setTimeout(180_000);
    await open(page, OPEN_ROAD);
    const strip = page.getByTestId('height-strip');
    const along = () =>
      strip.evaluate((node) => Number((node as HTMLElement).style.getPropertyValue('--at')));
    const start = await along();
    expect(start).toBeGreaterThan(0);
    await strip.locator('.strip-land').evaluate((node) => {
      new MutationObserver(() => node.setAttribute('data-drawn-again', '')).observe(node, {
        attributeFilter: ['d'],
      });
    });
    await page.keyboard.down('KeyW');
    await expect.poll(along, { timeout: 40_000 }).toBeGreaterThan(start);
    await page.keyboard.up('KeyW');
    await expect(strip.locator('.strip-land')).not.toHaveAttribute('data-drawn-again');
  });

  test('opens the big map with the button and with N while riding', async ({ page }) => {
    test.setTimeout(180_000);
    await open(page, OPEN_ROAD);
    const map = page.getByRole('dialog', { name: vi['hud.bigMap'] });
    await page.keyboard.down('KeyW');
    await expect(hud(page)).toHaveAttribute('data-rest', 'false', { timeout: 20_000 });
    await page.keyboard.up('KeyW');
    await page.getByRole('button', { name: `${vi['hud.bigMap']} (N)`, exact: true }).click();
    await expect(map).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(map).toBeHidden();
    await page.keyboard.press('KeyN');
    await expect(map).toBeVisible();
  });

  test('keeps all the gauges when the setting asks for them', async ({ page }) => {
    test.setTimeout(240_000);
    // What another version or a broken disk left behind counts as "off".
    await page.addInitScript(() => {
      if (localStorage.getItem('phuot.hudGauges') === null)
        localStorage.setItem('phuot.hudGauges', '{"v":1,"always":"yes"');
    });
    await open(page, `${OPEN_ROAD}&fuel=0.6`);
    await expect(hud(page)).not.toHaveAttribute('data-gauges');
    await page.getByRole('button', { name: vi['hud.menu'], exact: true }).click();
    await page.getByRole('button', { name: vi['hud.settings'] }).click();
    const box = page.getByRole('checkbox', { name: vi['hud.gaugesAlways'] });
    await expect(box).not.toBeChecked();
    await box.check();
    await page.keyboard.press('Escape');

    await page.reload();
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 90_000,
    });
    await page.keyboard.down('KeyW');
    await expect(hud(page)).toHaveAttribute('data-rest', 'false', { timeout: 20_000 });
    await expect(page.locator('.hud-clock')).toBeHidden();
    for (const gauge of await page.locator('.hud-gauge').all()) await expect(gauge).toBeVisible();
    await expect(pills(page)).toBeHidden();
    await expectClear(page);
    await page.keyboard.up('KeyW');
  });

  test('writes names, numbers and keys in English too', async ({ page }) => {
    test.setTimeout(150_000);
    await page.addInitScript(() => localStorage.setItem('phuot.locale', 'en'));
    await open(page, OPEN_ROAD);
    await expect(sign(page)).toHaveText(/ \d+\.\d km$/);
    await expect(page.locator('.hud-key-line')).toContainText(en['ride.controls']);
    await expect(page.locator('.hud-key-line kbd').first()).toHaveText('W');
    await expectClear(page);
  });
});

test.describe('driving a phone held upright', () => {
  test.use(phone(390, 844));

  test('two thumbs drive, and turning the phone lets go of the gas', async ({ page }) => {
    test.setTimeout(240_000);
    await open(page, OPEN_ROAD);
    const hand = await fingers(page);
    await hand.press(1, gas(page));
    await expect(gas(page)).toHaveAttribute('data-held', 'true');
    // The second thumb lands while the first keeps the gas; a light hand, for a slow page.
    await hand.press(2, pad(page));
    await hand.slide(2, 25);
    await expect(pad(page)).toHaveAttribute('aria-valuenow', /^[1-9]\d$/);
    await expect(gas(page)).toHaveAttribute('data-held', 'true');
    await hand.lift(2);
    await expect(pad(page)).toHaveAttribute('aria-valuenow', '0');
    await expect.poll(() => ride(page, 'speed'), { timeout: 40_000 }).toBeGreaterThan(5);

    await page.setViewportSize({ width: 844, height: 390 });
    await expect(hud(page)).toHaveAttribute('data-layout', 'sideways');
    await expect(gas(page)).toHaveAttribute('data-held', 'false');
    await hand.lift(1);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(hud(page)).toHaveAttribute('data-layout', 'upright');

    await hand.press(1, brake(page));
    await expect(brake(page)).toHaveAttribute('data-held', 'true');
    // Standing for a moment brings everything back. The brake stays down: the road falls here, and
    // without it the bike rolls on by itself.
    await expect(hud(page)).toHaveAttribute('data-rest', 'true', { timeout: 60_000 });
    // The scene writes its numbers down only now and then, so this one may lag behind the cards.
    await expect.poll(() => ride(page, 'speed'), { timeout: 20_000 }).toBe(0);
    await expect(hud(page)).toHaveAttribute('data-rest', 'true');
    await expect(page.locator('.hud-clock')).toBeVisible();
    await hand.lift(1);
  });

  test('horn, hand and camera wait beside the left thumb', async ({ page }) => {
    test.setTimeout(150_000);
    await open(page, OPEN_ROAD);
    const thumb = await middleOf(pad(page));
    for (const button of ['.horn-entry', '.wave-entry', '.photo-entry']) {
      const place = await middleOf(page.locator(button));
      expect(Math.hypot(place.x - thumb.x, place.y - thumb.y), button).toBeLessThan(230);
    }
    await page.locator('.photo-entry').tap();
    await expect(page.locator('.photo-mode')).toBeVisible();
  });
});
