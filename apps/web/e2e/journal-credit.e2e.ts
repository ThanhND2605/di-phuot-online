import { expect, test, type Page } from '@playwright/test';
import { serializeFinishedTrips, type FinishedTrip } from '@phuot/shared';
import { vi } from '../src/i18n/vi';

const trip: FinishedTrip = {
  tripId: 'credit-trip',
  finishedAt: Date.parse('2026-12-31T10:00:00Z'),
  group: false,
  endedByCliff: false,
  stranded: false,
  titles: [],
  difficultyId: 'phuot',
  bikeId: 'wave',
  seasonId: 'tam-giac-mach',
  helpedQuestIds: [],
  stats: {
    finished: true,
    finishKind: 'bus',
    startClockMin: 420,
    playS: 3629,
    breakdowns: 1,
    journal: { legs: [{ segmentId: 'ha-giang', fromM: 0, toM: 165600 }], falls: 0 },
  },
  sim: { clockMin: 3400, odometerM: 165600, moneyVnd: 1250000 },
} as unknown as FinishedTrip;

/** The page draws OpenStreetMap roads, so its credit must really be on screen, not under the book. */
async function creditOnScreen(page: Page) {
  const credit = page.getByText(vi['world.attribution'], { exact: true }).locator('visible=true');
  await expect
    .poll(() =>
      credit.evaluateAll((elements) =>
        elements.some((element) => {
          // The ride screen lets clicks through its credit; hit testing would skip it.
          (element as HTMLElement).style.pointerEvents = 'auto';
          const box = element.getBoundingClientRect();
          const top = document.elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2)[0];
          return (
            Boolean(top && (top === element || element.contains(top) || top.contains(element))) &&
            box.bottom <= innerHeight &&
            box.right <= innerWidth
          );
        }),
      ),
    )
    .toBe(true);
}

test.beforeEach(async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
});

test('the map credit stays on the journal right after a trip', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: vi['title.go'], exact: true }).click();
  await expect(page.getByTestId('title-screen')).toHaveCount(0, { timeout: 60_000 });
  await page.evaluate(
    async ({ path, trip }) => {
      const module = (await import(path)) as typeof import('../src/state/game-store');
      const state = module.useGameStore.getState()!;
      state.session.stats = trip.stats;
      state.session.state.clockMin = trip.sim.clockMin;
      state.session.state.odometerM = trip.sim.odometerM;
      state.session.finished = true;
      module.useGameStore.setState({ ...state });
    },
    { path: '/src/state/game-store.ts', trip },
  );
  await expect(page.getByRole('dialog')).toBeVisible();
  await creditOnScreen(page);
  await page.screenshot({ path: 'screenshots/t39-6/credit-finished-1280x720.png' });
});

test('the map credit stays on a journal opened from the title', async ({ page }) => {
  await page.addInitScript(
    ([key, raw]) => localStorage.setItem(key!, raw!),
    ['phuot-chibi:trips:v1', serializeFinishedTrips([trip])],
  );
  await page.goto('/');
  await page.getByRole('button', { name: vi['journal.reopen'], exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 60_000 });
  await creditOnScreen(page);
  await page.screenshot({ path: 'screenshots/t39-6/credit-reopened-1280x720.png' });
});
