import { expect, test, type Locator, type Page } from '@playwright/test';
import { parseRoadNetwork, routeHeadingAt, sampleRouteAt } from '@phuot/shared';
import networkJson from '../../../packages/content/networks/ha-giang.json' with { type: 'json' };

const network = parseRoadNetwork(networkJson);
const angle = (value: number) => Math.atan2(Math.sin(value), Math.cos(value));
const value = async (world: Locator, key: string) =>
  Number(await world.getAttribute(`data-ride-${key}`));

async function cross(world: Locator, side: number, returning: boolean) {
  const segmentId = await world.getAttribute('data-ride-segment');
  const segment = network.segments.find((entry) => entry.id === segmentId)!;
  const startM = Math.floor((await value(world, 'km')) * 1000) - 300;
  const headings = Array.from({ length: 601 }, (_, i) =>
    routeHeadingAt(segment.points, startM + i),
  );
  // Keep feedback next to rendering: browser round trips can otherwise span several simulation frames.
  return world.evaluate(
    (element, config) =>
      new Promise<boolean>((resolve) => {
        const data = (element as HTMLElement).dataset;
        const pressed = new Set<string>();
        const started = performance.now();
        let braking = false;
        let stationarySince = started;
        let previousDist = Number(data.rideKm) * 1000;
        let previousLateral = Number(data.rideLateral);
        const input = (code: string, down: boolean) => {
          if (pressed.has(code) === down) return;
          if (down) pressed.add(code);
          else pressed.delete(code);
          window.dispatchEvent(
            new KeyboardEvent(down ? 'keydown' : 'keyup', {
              code,
              bubbles: true,
              cancelable: true,
            }),
          );
        };
        const finish = (result: boolean) => {
          for (const code of [...pressed]) input(code, false);
          resolve(result);
        };
        const frame = () => {
          const dist = Number(data.rideKm) * 1000;
          const lateral = Number(data.rideLateral);
          const canonical = lateral * Number(data.rideDir);
          const index = Math.max(
            0,
            Math.min(config.headings.length - 1, Math.round(dist - config.startM)),
          );
          const roadHeading = config.headings[index]!;
          const target =
            roadHeading +
            (config.returning ? -Math.atan(canonical / 12) : (config.side * Math.PI) / 2);
          const delta = target - Number(data.rideHeadingRad);
          const error = Math.atan2(Math.sin(delta), Math.cos(delta));
          if (config.returning ? data.rideSurface === 'road' : Math.abs(lateral) > 10)
            braking = true;
          input('KeyA', error < -0.06);
          input('KeyD', error > 0.06);
          input('KeyW', !braking);
          input('KeyS', braking);
          if (Math.hypot(dist - previousDist, lateral - previousLateral) > 0.001)
            stationarySince = performance.now();
          previousDist = dist;
          previousLateral = lateral;
          if (
            braking &&
            Number(data.rideSpeed) === 0 &&
            performance.now() - stationarySince > 250
          ) {
            const arrived = config.returning
              ? data.rideSurface === 'road'
              : data.rideSurface === 'offroad' && Math.abs(lateral) > 4.4;
            if (arrived) {
              finish(true);
              return;
            }
            braking = false;
          }
          if (performance.now() - started > 60_000) {
            finish(false);
            return;
          }
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }),
    { startM, headings, side, returning },
  );
}

async function face(page: Page, world: Locator, side: number, returning = false) {
  const segment = network.segments.find((entry) => entry.id === 'ha-giang')!;
  const target =
    routeHeadingAt(segment.points, (await value(world, 'km')) * 1000) +
    (returning ? side * 0.45 : (side * Math.PI) / 2);
  const error = angle(target - (await value(world, 'heading-rad')));
  const key = error > 0 ? 'KeyD' : 'KeyA';
  await page.keyboard.down('KeyS');
  await page.keyboard.down(key);
  try {
    await expect
      .poll(async () => Math.abs(angle(target - (await value(world, 'heading-rad')))), {
        timeout: 30_000,
        intervals: [100],
      })
      .toBeLessThan(0.12);
  } finally {
    await page.keyboard.up(key);
    await page.keyboard.up('KeyS');
  }
}

async function observeShoulder(page: Page, returning = false) {
  return page.evaluate(
    (returning) =>
      new Promise<{ maxJumpM: number; frames: number }>((resolve) => {
        const world = document.querySelector<HTMLElement>('[data-world-ready]')!;
        const started = performance.now();
        let previousElev = Number(world.dataset.rideElev);
        let previousLateral = Math.abs(Number(world.dataset.rideLateral));
        let maxJumpM = 0;
        let frames = 0;
        const sample = () => {
          const elev = Number(world.dataset.rideElev);
          const lateral = Math.abs(Number(world.dataset.rideLateral));
          if (
            Math.max(lateral, previousLateral) > 4.4 &&
            Math.min(lateral, previousLateral) < 6.4 &&
            Number(world.dataset.rideSpeed) <= 25
          ) {
            maxJumpM = Math.max(maxJumpM, Math.abs(elev - previousElev));
            frames++;
          }
          previousElev = elev;
          previousLateral = lateral;
          if (
            (returning ? world.dataset.rideSurface === 'road' : lateral > 8) ||
            performance.now() - started > 60_000
          )
            resolve({ maxJumpM, frames });
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }),
    returning,
  );
}

test('rides on carved terrain beyond the shoulder and returns to the road', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const world = page.locator('[data-world-ready]');
  let side = 1;
  let escaped = false;
  // Try the other bank if real terrain blocks the first direction.
  for (const candidate of [1, -1]) {
    side = candidate;
    await page.goto('/?km=0.2&skipPrep=1&seed=1&hour=10&weather=clear');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
    await face(page, world, side);
    const observation = observeShoulder(page);
    escaped = await cross(world, side, false);
    const transition = await observation;
    if (escaped) {
      expect(transition.frames).toBeGreaterThan(0);
      expect(transition.maxJumpM).toBeLessThanOrEqual(0.15);
    }
    if (escaped) break;
  }
  expect(escaped).toBe(true);
  await expect(world).toHaveAttribute('data-ride-surface', 'offroad');
  expect(Math.abs(await value(world, 'lateral'))).toBeGreaterThan(4.4);
  const elevM = await value(world, 'elev');
  expect(Number.isFinite(elevM)).toBe(true);
  const segment = network.segments.find((entry) => entry.id === 'ha-giang')!;
  const road = sampleRouteAt(segment.points, (await value(world, 'km')) * 1000);
  expect(Math.abs(elevM - road.elevM)).toBeLessThanOrEqual(30);
  await page.screenshot({ path: 'screenshots/offroad.png' });
  await face(page, world, -side, true);
  const returnObservation = observeShoulder(page, true);
  expect(await cross(world, -side, true)).toBe(true);
  const returnTransition = await returnObservation;
  expect(returnTransition.frames).toBeGreaterThan(0);
  expect(returnTransition.maxJumpM).toBeLessThanOrEqual(0.15);
  await expect(world).toHaveAttribute('data-ride-surface', 'road');
  expect(errors).toEqual([]);
});
