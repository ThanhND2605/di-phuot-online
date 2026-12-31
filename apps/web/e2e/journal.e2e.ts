import { expect, test, type Page } from '@playwright/test';
import type { TripJournal } from '@phuot/shared';
import { haGiangNetwork } from '@phuot/content';
import { vi } from '../src/i18n/vi';

const main = haGiangNetwork.segments.find((s) => s.id === 'ha-giang')!;
const loop = haGiangNetwork.segments.find((s) => s.id === 'vong-du-gia')!;
const returnM = haGiangNetwork.junctions.flatMap((j) =>
  j.attachments.some((a) => a.segmentId === loop.id && a.distM === loop.lengthM)
    ? j.attachments.filter((a) => a.segmentId === main.id).map((a) => a.distM)
    : [],
)[0]!;
const leg = (fromM: number, toM: number, segmentId = main.id) => ({ segmentId, fromM, toM });
type Scenario = 'full' | 'partial' | 'partialFalls' | 'none' | 'cliff' | 'loop';
const journals: Record<Scenario, TripJournal | undefined> = {
  full: {
    legs: [leg(0, 165600)],
    falls: 2,
    worstFall: { kind: 'scrape', segmentId: main.id, distM: 112000 },
  },
  partial: { legs: [leg(82000, 165600)], falls: 0 },
  partialFalls: {
    legs: [leg(82000, 165600)],
    falls: 2,
    worstFall: { kind: 'heavy', segmentId: main.id, distM: 112000 },
  },
  none: undefined,
  cliff: {
    legs: [leg(0, 500)],
    falls: 2,
    worstFall: { kind: 'cliff', segmentId: main.id, distM: 450 },
  },
  loop: {
    legs: [leg(0, 165600), leg(0, Math.floor(loop.lengthM), loop.id), leg(Math.floor(returnM), 50)],
    falls: 0,
  },
};

async function finish(page: Page, scenario: Scenario, locale: 'vi' | 'en' = 'vi') {
  await page.addInitScript((lang) => localStorage.setItem('phuot.locale', lang), locale);
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.goto('/?km=0&hour=7&weather=clear&season=tam-giac-mach');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60000,
  });
  // Render schema-valid completed session snapshots. Ending rules are exercised by trip-finish/cliff.
  await page.evaluate(
    async ({ journal, kind, returnM, loopM, storePath, group }) => {
      const module: typeof import('../src/state/game-store') = await import(storePath);
      const state = module.useGameStore.getState()!;
      const session = state.session;
      session.stats = {
        startClockMin: 420,
        breakdowns: 1,
        playS: 3629,
        finished: true,
        ...(kind === 'cliff'
          ? {}
          : { finishKind: kind === 'loop' ? ('loop' as const) : ('bus' as const) }),
        ...(journal ? { journal } : {}),
      };
      session.state.clockMin = kind === 'cliff' ? 500 : kind === 'partialFalls' ? 14442 : 3400;
      session.state.odometerM =
        kind === 'cliff' ? 500 : kind === 'loop' ? 165600 + loopM + returnM - 50 : 165600;
      session.state.moneyVnd = 1250000;
      session.questLog = {
        active: [],
        doneIds: kind === 'full' ? ['letter-home', 'corn-for-chickens'] : [],
      };
      session.endedByCliff = kind === 'cliff';
      if (group) session.group = { code: 'JOURNAL', difficultyId: 'phuot', seed: session.seed };
      session.finished = true;
      module.useGameStore.setState({ ...state, session });
    },
    {
      journal: journals[scenario],
      kind: scenario,
      returnM: Math.floor(returnM),
      loopM: Math.floor(loop.lengthM),
      storePath: '/src/state/game-store.ts',
      group: locale === 'en',
    },
  );
  await expect(page.getByRole('dialog')).toBeVisible();
  return page.getByRole('dialog');
}

async function captureSizes(page: Page, scenario: Scenario) {
  const dialog = page.getByRole('dialog');
  for (const [width, height] of [
    [1280, 720],
    [844, 390],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    if (width < 901) {
      // Keep the first page in view after the initially focused footer has scrolled into view.
      await page.locator('.summary-backdrop').evaluate((el) => {
        el.scrollTop = 0;
      });
      const left = await page.locator('.journal-left').boundingBox();
      const right = await page.locator('.journal-right').boundingBox();
      expect(right!.y).toBeGreaterThanOrEqual(left!.y + left!.height - 1);
    } else {
      const scroll = await page
        .locator('.summary-backdrop')
        .evaluate((el) => ({ height: el.clientHeight, content: el.scrollHeight }));
      expect(scroll.content).toBeLessThanOrEqual(scroll.height);
      expect(await dialog.evaluate((el) => el.scrollTop)).toBe(0);
      const lastMetric = await dialog.locator('.journal-numbers > :last-child').boundingBox();
      const smallprint = await dialog.locator('.journal-smallprint').boundingBox();
      expect(lastMetric!.y + lastMetric!.height + 3).toBeLessThanOrEqual(smallprint!.y);
    }
    const labelBoxes = await dialog.locator('.journal-stop text').evaluateAll((labels) =>
      labels.map((label) => {
        const rect = label.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      }),
    );
    for (const [i, box] of labelBoxes.entries()) {
      for (const other of labelBoxes.slice(i + 1)) {
        expect(
          box.x < other.x + other.width &&
            box.x + box.width > other.x &&
            box.y < other.y + other.height &&
            box.y + box.height > other.y,
        ).toBe(false);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    for (const button of await dialog.getByRole('button').all()) {
      const box = await button.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: `screenshots/t39-6/${scenario}-vi-${width}x${height}.png` });
    if (width < 901) {
      await page
        .getByRole('button', { name: vi['summary.restart'], exact: true })
        .scrollIntoViewIfNeeded();
      await expect(
        page.getByRole('button', { name: vi['summary.restart'], exact: true }),
      ).toBeInViewport();
    }
  }
}

for (const scenario of ['full', 'partial', 'partialFalls', 'none', 'cliff', 'loop'] as const) {
  test(`journal ${scenario}: facts, accessible book, responsive pages`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 1280, height: 720 });
    const dialog = await finish(page, scenario);
    const restart = dialog.getByRole('button', { name: vi['summary.restart'], exact: true });
    await expect(restart).toBeFocused();
    await expect(dialog.getByRole('img')).toHaveCount(0);
    await expect(page.locator('#summary-title')).toHaveJSProperty('tagName', 'H2');
    await expect(dialog).toHaveAttribute('aria-describedby', 'summary-welcome');
    await expect(dialog.locator('.summary-empty')).toBeVisible();
    if (scenario === 'none' || scenario === 'partial') {
      await expect(page.getByTestId('journal-falls')).toHaveText(
        '1 lần hỏng xechiếc xe đã cùng mình vượt qua',
      );
      await expect(dialog).not.toContainText('0 lần ngã');
      await expect(dialog).not.toContainText(vi['journal.fallsZero']);
    }
    if (scenario === 'none') {
      await expect(dialog).toContainText(vi['journal.noJournal']);
      await expect(page.getByTestId('journal-profile')).toHaveCount(0);
      await expect(dialog.getByRole('button', { name: vi['journal.replay'] })).toHaveCount(0);
    } else {
      await expect(page.getByTestId('journal-profile')).toBeVisible();
      await page.keyboard.press('Tab');
      const replay = dialog.getByRole('button', { name: vi['journal.replay'] });
      await expect(replay).toBeFocused();
      await replay.click();
      await expect(dialog.locator('.journal-replay-path')).toHaveCount(
        journals[scenario]!.legs.length,
      );
      const duration = await dialog
        .locator('.journal-replay-path')
        .evaluateAll((paths) =>
          paths.reduce((sum, p) => sum + parseFloat(getComputedStyle(p).animationDuration), 0),
        );
      expect(duration).toBeCloseTo(3);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(dialog.locator('.journal-replay-path').first()).toHaveCSS(
        'animation-name',
        'none',
      );
      await replay.click();
      await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: vi['journal.savePortrait'] })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(restart).toBeFocused();
    }
    if (scenario === 'full') {
      await expect(page.getByTestId('summary-distance')).toHaveText('165,6 km');
      await expect(dialog).toContainText('Ba ngày trên cao nguyên đá');
      await expect(dialog).toContainText('2 người');
      await expect(dialog).toContainText('đau nhất ở km 112, trầy xước nhẹ');
    }
    if (scenario === 'partialFalls') {
      await expect(dialog).toContainText('11 ngày trên cao nguyên đá');
      await expect(page.getByTestId('journal-falls')).toContainText('Ít nhất 2 lần ngã');
      await expect(page.getByTestId('journal-falls')).toContainText('bị thương nặng');
    }
    if (scenario === 'cliff') {
      await expect(dialog).toHaveAccessibleName(vi['summary.cliffTitle']);
      await expect(dialog).toContainText(vi['summary.cliffReason']);
      await expect(dialog).not.toContainText(vi['summary.welcome']);
      await expect(dialog).toContainText('rơi xuống vực');
    }
    if (scenario === 'loop') {
      await expect(dialog).toHaveAccessibleName(vi['summary.titleLoop']);
      await expect(dialog).toContainText('0 lần ngã');
      const end = await dialog.locator('.journal-pin').getAttribute('transform');
      expect(end).toBeTruthy();
    }
    const before = await page.getByTestId('summary-distance').innerText();
    await page.keyboard.press('KeyW');
    await expect(page.getByTestId('summary-distance')).toHaveText(before);
    await captureSizes(page, scenario);
  });
}

test('English journal and group caption stay within the desktop pages', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const dialog = await finish(page, 'full', 'en');
  await expect(dialog).toContainText('Three days on the rocky plateau');
  await expect(dialog).toContainText('with a group of friends');
  await expect(dialog.getByRole('button', { name: 'Replay the ride' })).toBeVisible();
  await expect(page.getByTestId('summary-money')).toHaveText('1,250,000 VND');
  await expect(dialog.getByRole('img')).toHaveCount(0);
  await page.screenshot({ path: 'screenshots/t39-6/full-en-1280x720.png' });
});
