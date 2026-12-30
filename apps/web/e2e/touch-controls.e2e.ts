import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { en } from '../src/i18n/en';
import { vi } from '../src/i18n/vi';
import { openPrep } from './open-prep';

const PHONE = { width: 844, height: 390 };
const SMALL_PHONE = { width: 667, height: 375 };
const onPhone = (viewport: { width: number; height: number }) => ({
  viewport,
  hasTouch: true,
  isMobile: true,
});
// An open stretch, so the driving tests do not end in a wall.
const CALM = 'difficulty=relaxed&skipPrep=1&seed=1&hour=10&weather=clear';
const OPEN_ROAD = `/?km=1&${CALM}`;
/** Straight for 350 m, with no place to stop at and no guard rail. */
const STRAIGHT_ROAD = `/?km=38.35&${CALM}`;
/**
 * A light hand on the pad. CI draws one or two frames a second, and between two of them a full
 * lock throws the bike off the road into a crash, which rightly lets go of every control.
 */
const LIGHT_PX = 25;

const world = (page: Page) => page.locator('[data-world-ready]');
const controls = (page: Page) => page.locator('.touch-controls');
const gas = (page: Page) => page.getByRole('button', { name: vi['ride.touch.gas'], exact: true });
const brake = (page: Page) =>
  page.getByRole('button', { name: vi['ride.touch.brake'], exact: true });
const pad = (page: Page) => page.getByRole('slider', { name: vi['ride.touch.steer'], exact: true });
const ride = async (page: Page, key: string) =>
  Number(await world(page).getAttribute(`data-ride-${key}`));

async function blankTiles(target: Page | BrowserContext) {
  await target.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
}
async function open(page: Page, url: string) {
  await blankTiles(page);
  await page.goto(url);
  await expect(world(page)).toHaveAttribute('data-world-ready', 'true', { timeout: 90_000 });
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
  /** Every finger named here lands in the same moment; the id is its place in the list, from 1. */
  const pressTogether = async (...targets: { x: number; y: number }[]) => {
    targets.forEach((point, index) => down.set(index + 1, { ...point, id: index + 1 }));
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [...down.values()],
    });
  };
  return {
    pressTogether,
    async press(id: number, target: Locator | { x: number; y: number }) {
      down.set(id, { ...('x' in target ? target : await middleOf(target)), id });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [...down.values()],
      });
    },
    async move(id: number, dx: number, dy = 0) {
      const point = down.get(id);
      if (!point) throw new Error(`Finger ${id} is not down`);
      down.set(id, { x: point.x + dx, y: point.y + dy, id });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [...down.values()],
      });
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

test.describe('driving with two thumbs', () => {
  test.use(onPhone(PHONE));

  test('the gas speeds up, letting go slows down and the brake stops', async ({ page }) => {
    test.setTimeout(180_000);
    await open(page, OPEN_ROAD);
    const hand = await fingers(page);
    await hand.press(1, gas(page));
    await expect(gas(page)).toHaveAttribute('data-held', 'true');
    await expect.poll(() => ride(page, 'speed'), { timeout: 40_000 }).toBeGreaterThan(25);
    await expect(page.locator('.touch-ring-speed')).toHaveAttribute(
      'stroke-dasharray',
      /^[1-9]\d* /,
    );
    await page.screenshot({ path: 'screenshots/t39-3-2-gas-844x390.png' });
    // Off the button, but never lifted: the thumb keeps its gas.
    await hand.move(1, -120, -90);
    await expect(gas(page)).toHaveAttribute('data-held', 'true');
    await hand.lift(1);
    await expect(gas(page)).toHaveAttribute('data-held', 'false');
    // The speed on the page is a little late, so wait for the top before measuring the fall.
    let top = 0;
    await expect
      .poll(
        async () => {
          const now = await ride(page, 'speed');
          top = Math.max(top, now);
          return top - now;
        },
        { timeout: 40_000 },
      )
      .toBeGreaterThan(5);
    await hand.press(1, brake(page));
    await expect(brake(page)).toHaveAttribute('data-held', 'true');
    await expect.poll(() => ride(page, 'speed'), { timeout: 20_000 }).toBe(0);
    await hand.lift(1);
    await expect(brake(page)).toHaveAttribute('data-held', 'false');
  });

  // One side per ride: a bike that has already left the road one way cannot show the other.
  for (const [name, side, reading] of [
    ['left', -1, /^-[1-9]\d$/],
    ['right', 1, /^[1-9]\d$/],
  ] as const) {
    test(`one thumb steers to the ${name} while the other keeps the gas`, async ({ page }) => {
      test.setTimeout(180_000);
      await open(page, STRAIGHT_ROAD);
      const hand = await fingers(page);
      const start = await ride(page, 'lateral');
      const thumb = await middleOf(pad(page));
      // From standstill: on a slow page every extra step here is seconds of gas before the check.
      await hand.press(1, gas(page));
      await hand.press(2, { x: thumb.x + side * LIGHT_PX, y: thumb.y });
      await expect(pad(page)).toHaveAttribute('aria-valuenow', reading);
      // Metres right of the middle line, so the pad is not measured against itself.
      await expect
        .poll(async () => ((await ride(page, 'lateral')) - start) * side, {
          timeout: 30_000,
          intervals: [50],
        })
        .toBeGreaterThan(0.3);
      await expect(gas(page)).toHaveAttribute('data-held', 'true');

      await hand.lift(2);
      await expect(pad(page)).toHaveAttribute('aria-valuenow', '0');
      await expect(pad(page)).toHaveAttribute('data-held', 'false');
      await expect(gas(page)).toHaveAttribute('data-held', 'true');
      await hand.lift(1);
      await expect(gas(page)).toHaveAttribute('data-held', 'false');
    });
  }

  test('the knob stays under the thumb and a touch at the end of the pad grabs it', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await open(page, OPEN_ROAD);
    const hand = await fingers(page);
    const middle = async (target: Locator) => {
      const box = (await target.boundingBox())!;
      return box.x + box.width / 2;
    };
    const box = (await pad(page).boundingBox())!;
    const knob = page.locator('.touch-knob');
    const y = box.y + box.height / 2;
    await hand.press(1, { x: box.x + 10, y });
    await expect(pad(page)).toHaveAttribute('aria-valuenow', '-100');
    await hand.move(1, box.width / 2 + 10);
    // 20 px right of the middle: no transition may hold the knob back under a thumb.
    expect(await middle(knob)).toBeCloseTo(box.x + box.width / 2 + 20, 0);
    await hand.lift(1);
    await expect.poll(() => middle(knob)).toBeCloseTo(box.x + box.width / 2, 0);
  });

  test('a menu opened with the gas held stops the bike for good', async ({ page }) => {
    test.setTimeout(180_000);
    await open(page, OPEN_ROAD);
    const hand = await fingers(page);
    await hand.press(1, gas(page));
    await expect.poll(() => ride(page, 'speed'), { timeout: 40_000 }).toBeGreaterThan(10);
    // A third finger is on another button while the menu opens: lifting it must press nothing.
    await hand.press(3, page.locator('.music-entry'));
    await hand.press(2, page.locator('.hud-menu-toggle'));
    await expect(gas(page)).toHaveAttribute('data-held', 'true');
    await expect(page.locator('.hud-menu-dialog')).toHaveCount(0);
    await hand.lift(2);
    await expect(page.locator('.hud-menu-dialog')).toBeVisible();
    await expect(controls(page)).toHaveCount(0);
    await hand.lift(3);
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect.poll(() => ride(page, 'speed'), { timeout: 20_000 }).toBe(0);
    const km = await ride(page, 'km');
    await page.keyboard.press('Escape');
    await expect(gas(page)).toHaveAttribute('data-held', 'false');
    // The same finger is still on the glass and even moves: it has to press again to drive.
    await hand.move(1, 4);
    await page.waitForTimeout(3000);
    expect(await ride(page, 'speed')).toBe(0);
    expect(await ride(page, 'km')).toBeCloseTo(km, 3);
    await hand.lift(1);
    await hand.press(1, gas(page));
    await expect.poll(() => ride(page, 'speed'), { timeout: 40_000 }).toBeGreaterThan(5);
    await hand.lift(1);
  });

  test('a second finger honks and waves once each while the gas stays on', async ({ page }) => {
    test.setTimeout(180_000);
    await open(page, OPEN_ROAD);
    // What the buttons get (clicks) and what they do with it (the pressed look of a sent signal).
    await page.evaluate(() => {
      const acts: string[] = [];
      Object.assign(window, { acts });
      const name = (node: Element) => (node.matches('.horn-entry') ? 'horn' : 'wave');
      document.addEventListener('click', (event) => {
        const button = event.target instanceof Element && event.target.closest('button');
        acts.push(button ? `click ${name(button)}` : 'click elsewhere');
      });
      new MutationObserver((changes) => {
        for (const { target, oldValue } of changes)
          if (
            target instanceof Element &&
            target.matches('.signal-pressed') &&
            !oldValue?.includes('signal-pressed')
          )
            acts.push(`sent ${name(target)}`);
      }).observe(document.body, {
        subtree: true,
        attributeFilter: ['class'],
        attributeOldValue: true,
      });
    });
    const acts = () => page.evaluate(() => (window as unknown as { acts: string[] }).acts);
    const horn = page.locator('.horn-entry');
    const wave = page.locator('.wave-entry');
    const hand = await fingers(page);
    await hand.press(1, gas(page));
    await expect.poll(() => ride(page, 'speed'), { timeout: 40_000 }).toBeGreaterThan(5);

    await hand.press(2, horn);
    await hand.lift(2);
    await expect.poll(acts).toEqual(['click horn', 'sent horn']);
    await hand.press(2, wave);
    await hand.lift(2);
    await expect.poll(acts).toEqual(['click horn', 'sent horn', 'click wave', 'sent wave']);
    // Slid off the button: nothing, as with one finger.
    await hand.press(2, horn);
    await hand.move(2, 0, 90);
    await hand.lift(2);
    // The thumb comes back on the gas while another finger is still on the horn.
    await hand.lift(1);
    await hand.press(2, horn);
    await hand.press(1, gas(page));
    await hand.lift(2);
    await expect
      .poll(async () => (await acts()).slice(4), { timeout: 10_000 })
      .toEqual(['click horn', 'sent horn']);
    await expect(gas(page)).toHaveAttribute('data-held', 'true');
    const speed = await ride(page, 'speed');
    await expect.poll(() => ride(page, 'speed'), { timeout: 40_000 }).toBeGreaterThan(speed);
    await hand.lift(1);
    expect(await acts()).toHaveLength(6);
  });

  test('a second finger opens whatever a normal tap opens, and that lets go of the gas', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await open(page, `/?km=0&${CALM}`);
    await expect(page.locator('.poi-prompts button')).toHaveCount(2, { timeout: 30_000 });
    const hand = await fingers(page);
    for (const button of [
      page.locator('.backpack-toggle'),
      page.locator('.music-entry'),
      page.locator('.poi-prompts button').first(),
    ]) {
      // The brake, so the bike stays beside the places to visit.
      await hand.press(1, brake(page));
      await expect(brake(page)).toHaveAttribute('data-held', 'true');
      await hand.press(2, button);
      await hand.lift(2);
      await expect(page.getByRole('dialog')).toHaveCount(1);
      await expect(controls(page)).toHaveCount(0);
      await hand.lift(1);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(brake(page)).toHaveAttribute('data-held', 'false');
    }
    await hand.press(1, gas(page));
    await hand.press(2, page.locator('.photo-entry'));
    await hand.lift(2);
    await expect(page.locator('.photo-mode')).toBeVisible();
    await expect(controls(page)).toHaveCount(0);
    await hand.lift(1);
  });

  for (const [side, dx] of [
    ['right', 80],
    ['left', -80],
  ] as const) {
    test(`full gas and full ${side} from the very start is no dead end`, async ({ page }) => {
      test.setTimeout(180_000);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await open(page, `/?km=0&${CALM}`);
      const heading = await ride(page, 'heading');
      const hand = await fingers(page);
      const middle = await middleOf(pad(page));
      const end = { x: middle.x + dx, y: middle.y };
      // In one moment: with the gas a little earlier the bike gets as far as the first house.
      await hand.pressTogether(await middleOf(gas(page)), end);
      const speed = () => ride(page, 'speed');
      await expect.poll(speed, { timeout: 40_000, intervals: [50] }).toBeGreaterThan(3);
      // The bike turns round on the spot and meets the place where the road begins.
      await expect.poll(speed, { timeout: 40_000 }).toBe(0);
      await page.waitForTimeout(2000);
      expect(errors).toEqual([]);
      expect(await ride(page, 'km')).toBe(0);

      // Off the gas a standing bike turns, and once it looks up the road again it rides on.
      await hand.lift(1);
      await expect
        .poll(
          async () => {
            const turned = ((await ride(page, 'heading')) - heading) * Math.sign(dx);
            const left = ((((turned + 180) % 360) + 360) % 360) - 180;
            return left > -60 && left < 20;
          },
          { timeout: 60_000, intervals: [50] },
        )
        .toBe(true);
      await hand.lift(2);
      await hand.press(1, gas(page));
      await expect.poll(() => ride(page, 'km'), { timeout: 40_000 }).toBeGreaterThan(0.001);
      expect(errors).toEqual([]);
      await hand.lift(1);
    });
  }

  test('a call or another tab lets go of everything, and the buttons show it', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, OPEN_ROAD);
    const hand = await fingers(page);
    await hand.press(1, gas(page));
    await hand.press(2, pad(page));
    await hand.move(2, 60);
    await expect(pad(page)).toHaveAttribute('aria-valuenow', '100');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(gas(page)).toHaveAttribute('data-held', 'false');
    await expect(pad(page)).toHaveAttribute('data-held', 'false');
    await expect(pad(page)).toHaveAttribute('aria-valuenow', '0');
    await hand.move(2, -90);
    await expect(pad(page)).toHaveAttribute('aria-valuenow', '0');
  });

  test('turning the phone upright lets go of the gas', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, OPEN_ROAD);
    const hand = await fingers(page);
    await hand.press(1, gas(page));
    await expect.poll(() => ride(page, 'speed'), { timeout: 40_000 }).toBeGreaterThan(5);
    await page.setViewportSize({ width: PHONE.height, height: PHONE.width });
    // The finger is still down where the gas was, on a screen that has just changed.
    await expect(gas(page)).toHaveAttribute('data-held', 'false');
    await page.setViewportSize(PHONE);
    await expect(gas(page)).toHaveAttribute('data-held', 'false');
  });

  test('a second finger still looks around while the gas is held', async ({ page }) => {
    test.setTimeout(180_000);
    await open(page, OPEN_ROAD);
    const hand = await fingers(page);
    await hand.press(1, gas(page));
    await expect.poll(() => ride(page, 'speed'), { timeout: 40_000 }).toBeGreaterThan(5);
    await hand.press(2, { x: PHONE.width * 0.42, y: PHONE.height * 0.55 });
    for (let step = 0; step < 8; step++) await hand.move(2, 15);
    // Read with the finger still down: a moving bike turns the view back soon after.
    await expect
      .poll(async () => Number(await world(page).getAttribute('data-look-yaw')), {
        timeout: 20_000,
      })
      .toBeGreaterThan(20);
    await expect(gas(page)).toHaveAttribute('data-held', 'true');
    await page.screenshot({ path: 'screenshots/t39-3-2-look-844x390.png' });
    await hand.lift(2);
    await expect(gas(page)).toHaveAttribute('data-held', 'true');
    await hand.lift(1);
  });

  test('photo mode and the preparation screen have no driving buttons', async ({ page }) => {
    test.setTimeout(180_000);
    await open(page, OPEN_ROAD);
    await expect(controls(page)).toBeVisible();
    await page.locator('.photo-entry').tap();
    await expect(page.locator('.photo-mode')).toBeVisible();
    await expect(controls(page)).toHaveCount(0);
    await page.getByRole('button', { name: vi['photo.exit'], exact: true }).tap();
    await expect(controls(page)).toBeVisible();
    // The music library covers the screen without stopping the ride.
    await page.locator('.music-entry').tap();
    await expect(page.getByRole('dialog', { name: vi['music.title'] })).toBeVisible();
    await expect(controls(page)).toHaveCount(0);

    await openPrep(page);
    await expect(page.locator('.prep-screen')).toBeVisible();
    await expect(controls(page)).toHaveCount(0);
  });
});

for (const [name, use, count] of [
  ['a computer', { viewport: { width: 1280, height: 720 } }, 0],
  ['a low window on a computer', { viewport: PHONE }, 0],
  ['a phone held upright', onPhone({ width: 390, height: 844 }), 1],
] as const) {
  test.describe(`on ${name}`, () => {
    test.use(use);

    test(count ? 'there are driving buttons' : 'there are no driving buttons', async ({ page }) => {
      test.setTimeout(120_000);
      await open(page, OPEN_ROAD);
      await expect(page.locator('.hud-menu-toggle')).toBeVisible();
      await expect(controls(page)).toHaveCount(count);
      await expect(page.locator('.hud-map')).toBeVisible();
    });
  });
}

/** Everything that floats over the ride, the rider in the middle, and what must not touch. */
async function layout(page: Page) {
  return page.evaluate(() => {
    const parts = [
      '.touch-pad',
      '.touch-gas-button',
      '.touch-brake',
      '.hud-speed',
      '.hud-gauge',
      '.hud-dashboard-details',
      '.hud-map',
      '.hud-clock',
      '.hud-pinbar > .hud-pin',
      '.music-playing-compact',
      '.youtube-frame',
      '.group-photo-entry',
      '.tandem-panel',
      '.chat-window',
      '.hud-upcoming',
      '.hud-alerts > *',
      '.poi-prompts button',
      '.hud-credits',
      '.hud-credits-toggle',
    ].flatMap((selector) =>
      Array.from(document.querySelectorAll(selector))
        .filter((node) => node.checkVisibility())
        .map((node) => ({ selector, node, box: node.getBoundingClientRect() })),
    );
    const rider = {
      selector: 'rider',
      node: undefined,
      box: new DOMRect(innerWidth * 0.45, innerHeight * 0.45, innerWidth * 0.1, innerHeight * 0.4),
    };
    const all = [...parts, rider];
    const inside = (a?: Element, b?: Element) => Boolean(a && b && a.contains(b));
    return {
      overlaps: all.flatMap((a, index) =>
        all
          .slice(index + 1)
          .filter(
            (b) =>
              !inside(a.node, b.node) &&
              !inside(b.node, a.node) &&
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
          ({ selector, box }) =>
            /touch-|hud-pin$|prompts/.test(selector) && (box.width < 44 || box.height < 44),
        )
        .map(({ selector }) => selector),
      cut: Array.from(document.querySelectorAll('.poi-prompt-text'))
        .filter((node) => node.checkVisibility() && node.scrollHeight > node.clientHeight + 1)
        .map((node) => node.textContent),
    };
  });
}
const clear = { overlaps: [], outside: [], small: [], cut: [] };

async function checkScreen(page: Page, name: string, size: { width: number; height: number }) {
  await expect(page.locator('.hud-credits > span')).toHaveText(vi['world.attribution']);
  await expect(page.locator('.hud-credits > span')).toBeInViewport({ ratio: 1 });
  await page.screenshot({
    path: `screenshots/t39-3-2-${name}-${size.width}x${size.height}.png`,
  });
  expect(await layout(page), name).toEqual(clear);
}

/** One radio station and a stand-in for the YouTube player, both silent. */
async function mockMusic(page: Page) {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () => Promise.resolve();
    HTMLMediaElement.prototype.pause = () => {};
    HTMLMediaElement.prototype.load = () => {};
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      get: () => '',
      set: () => {},
      configurable: true,
    });
  });
  await page.route('https://*.api.radio-browser.info/**', (route) =>
    route.fulfill({
      json: [
        {
          stationuuid: 'radio',
          name: 'VOV Giao thông Hà Nội',
          url_resolved: 'https://stream.test/live',
          lastcheckok: 1,
          codec: 'MP3',
          votes: 10,
        },
      ],
    }),
  );
  await page.route('https://www.youtube.com/iframe_api', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
        window.YT = { Player: class {
          constructor(element, options) {
            this.options = options;
            this.frame = document.createElement('iframe');
            element.replaceWith(this.frame);
            setTimeout(() => options.events.onReady(), 0);
          }
          playVideo() { this.options.events.onStateChange({ data: 1 }); }
          pauseVideo() { this.options.events.onStateChange({ data: 2 }); }
          setVolume() {}
          getVideoData() { return { title: 'Bài thử' }; }
          destroy() { this.frame.remove(); }
        }};
        window.onYouTubeIframeAPIReady();
      `,
    }),
  );
}
async function playRadio(page: Page, words: { 'music.title': string } = vi) {
  await page.locator('.music-entry').tap();
  const library = page.getByRole('dialog', { name: words['music.title'] });
  await library.getByRole('button', { name: 'VOV Giao thông Hà Nội' }).tap();
  await expect(page.getByTestId('music-playing')).toContainText('VOV');
  await page.keyboard.press('Escape');
  await expect(library).toBeHidden();
  await expect(page.locator('.music-playing-compact')).toBeVisible();
}

for (const size of [PHONE, SMALL_PHONE]) {
  test.describe(`the screen at ${size.width}x${size.height}`, () => {
    test.use(onPhone(size));

    test('leaves both thumbs, the rider and the credits free, also with music', async ({
      page,
    }) => {
      test.setTimeout(240_000);
      await mockMusic(page);
      await open(page, '/?km=0');
      await expect(page.locator('.poi-prompts button')).toHaveCount(2, { timeout: 30_000 });
      await expect(controls(page)).toBeVisible();
      await checkScreen(page, 'plain', size);
      await page.locator('.hud-credits-toggle').tap();
      await expect(page.locator('.hud-credits-popover')).toBeVisible();
      await page.keyboard.press('Escape');
      await playRadio(page);
      await checkScreen(page, 'music', size);

      // The video is the biggest thing on the screen, and its size is not ours to choose.
      await page.locator('.music-entry').tap();
      const library = page.getByRole('dialog', { name: vi['music.title'] });
      await library.getByRole('tab', { name: vi['music.youtube'], exact: true }).tap();
      const link = library.getByRole('textbox', { name: vi['music.youtubeHint'] });
      await link.fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      await link.press('Enter');
      await library.locator('.music-queue .music-song-play').tap();
      await expect(page.locator('.youtube-frame')).toBeVisible();
      await page.screenshot({
        path: `screenshots/t39-3-2-video-library-${size.width}x${size.height}.png`,
      });
      await page.keyboard.press('Escape');
      await expect(controls(page)).toBeVisible();
      await checkScreen(page, 'video', size);
    });

    test('keeps the button for an empty tank readable', async ({ page }) => {
      test.setTimeout(150_000);
      await open(page, '/?km=0&fuel=0');
      await expect(page.locator('.poi-prompts button')).toHaveCount(3, { timeout: 30_000 });
      await expect(page.locator('.hud-alerts > *')).toBeVisible();
      await checkScreen(page, 'fuel', size);
    });

    for (const [locale, words] of [
      ['vi', vi],
      ['en', en],
    ] as const) {
      test(`fits a pair on one bike with music and the group chat (${locale})`, async ({
        page: driver,
        context,
      }) => {
        test.setTimeout(300_000);
        await blankTiles(context);
        await context.addInitScript((value) => localStorage.setItem('phuot.locale', value), locale);
        const passenger = await context.newPage();
        for (const page of [driver, passenger]) {
          await mockMusic(page);
          await page.goto('/?net=local');
          await page.getByRole('button', { name: words['group.entry'] }).tap({ timeout: 60_000 });
        }
        await driver.getByLabel(words['group.nickname']).fill('Minh');
        await driver.getByRole('button', { name: words['group.create'], exact: true }).tap();
        const code = (await driver.getByTestId('room-code').textContent())!;
        await passenger.getByLabel(words['group.nickname']).fill('Lan');
        await passenger.getByLabel(words['group.code'], { exact: true }).fill(code);
        await passenger.getByRole('button', { name: words['group.join'], exact: true }).tap();
        await driver.getByRole('button', { name: words['tandem.invite'] }).tap();
        await driver.getByRole('button', { name: words['tandem.meFirst'] }).tap();
        await passenger.getByRole('button', { name: words['tandem.accept'] }).tap();
        await driver.getByRole('button', { name: words['group.start'], exact: true }).tap();
        for (const page of [driver, passenger]) {
          for (let step = 0; step < 3; step++)
            await page.getByRole('button', { name: words['prep.next'] }).tap();
          await page.getByRole('button', { name: words['prep.start'] }).tap();
          await expect(world(page)).toHaveAttribute('data-world-ready', 'true', {
            timeout: 90_000,
          });
          await expect(page.getByTestId('tandem-hud')).toBeVisible({ timeout: 30_000 });
          await expect(page.locator('.poi-prompts button')).toHaveCount(2, { timeout: 30_000 });
        }
        await expect(controls(passenger)).toHaveCount(0);
        await checkScreen(passenger, `passenger-${locale}`, size);
        // Getting off must not hide below the edge of the panel.
        expect(
          await passenger
            .locator('.tandem-panel')
            .evaluate((node) => node.scrollHeight - node.clientHeight),
        ).toBeLessThanOrEqual(1);

        await expect(controls(driver)).toBeVisible();
        await expect(driver.locator('.group-photo-entry')).toBeVisible();
        await checkScreen(driver, `host-${locale}`, size);
        await playRadio(driver, words);
        await driver.locator('.hud-pinbar').getByTestId('chat-toggle').tap();
        const chat = driver.locator('.chat-window');
        await expect(chat).toBeVisible();
        await checkScreen(driver, `host-chat-music-${locale}`, size);
        // Everything in the chat fits: nothing to scroll before you can type.
        expect(
          await chat.evaluate((node) => node.scrollHeight - node.clientHeight),
        ).toBeLessThanOrEqual(1);
      });
    }
  });
}
