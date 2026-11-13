import { expect, test } from '@playwright/test';
import { parseRoute } from '@phuot/shared';
import routeJson from '../../../packages/content/routes/ha-giang.json' with { type: 'json' };

const route = parseRoute(routeJson);
// Search the 5 km approaches around the two named mountain landmarks.
const mountainStops = route.stops.filter((stop) => ['doc-bac-sum', 'ma-pi-leng'].includes(stop.id));
const corners = route.points.flatMap((point, i, points) => {
  const before = points[i - 1];
  const after = points[i + 1];
  if (
    !before ||
    !after ||
    !mountainStops.some((stop) => Math.abs(point.distM - stop.distM) <= 5000)
  )
    return [];
  const incoming = Math.atan2(point.x - before.x, point.y - before.y);
  const outgoing = Math.atan2(after.x - point.x, after.y - point.y);
  const turnDeg =
    (Math.abs(Math.atan2(Math.sin(outgoing - incoming), Math.cos(outgoing - incoming))) * 180) /
    Math.PI;
  return [{ km: point.distM / 1000, turnDeg }];
});
const hairpin = corners.sort((a, b) => b.turnDeg - a.turnDeg)[0];

test('renders a rounded mountain hairpin with a finite continuous ride heading', async ({
  page,
}) => {
  test.setTimeout(60_000);
  if (!hairpin) throw new Error('No mountain corner found');
  expect(hairpin.turnDeg).toBeGreaterThanOrEqual(60);
  await page.goto(`/?km=${hairpin.km - 0.05}&hour=12&weather=clear`);
  const world = page.locator('[data-ride-heading]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  await expect(world).toHaveAttribute('data-ride-heading', /^-?\d+\.\d$/);
  const heading = await world.getAttribute('data-ride-heading');
  expect(heading).not.toBeNull();
  expect(Number.isFinite(Number(heading))).toBe(true);
  await page.screenshot({ path: 'screenshots/smooth-road-hairpin.png' });

  await page.goto(`/?fly=1&km=${hairpin.km}&hour=12`);
  await expect(page.locator('[data-world-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('Space');
  await page.screenshot({ path: 'screenshots/smooth-road-fly.png' });
  console.log(`Mountain hairpin: km ${hairpin.km}, ${hairpin.turnDeg.toFixed(1)} degrees`);
});
