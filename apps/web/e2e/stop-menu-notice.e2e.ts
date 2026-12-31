import { expect, test } from '@playwright/test';
import { haGiangRoute, quests } from '@phuot/content';
import { t } from '../src/i18n';
import { vi } from '../src/i18n/vi';

const letter = quests.find((quest) => quest.id === 'thu-len-cao-nguyen')!;
const stopName = (id: string) => haGiangRoute.stops.find((stop) => stop.id === id)!.name;

test('the thank-you note inside the stop menu can be read', async ({ page }) => {
  test.setTimeout(120_000);
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.goto('/?km=0&hour=10&weather=clear&seed=2');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });
  const visit = (name: string) =>
    page.locator('.poi-prompts button').filter({ hasText: name }).click();
  await visit(stopName(letter.giver.id));
  await page.getByRole('button', { name: new RegExp(t('quest.thu-len-cao-nguyen.title')) }).click();
  await page.getByRole('button', { name: vi['questUi.accept'], exact: true }).click();
  await page.keyboard.press('Escape');
  const step = letter.steps[0]!;
  const place = step.type === 'deliver' ? step.to : step.at;
  await page.evaluate(
    async ({ path, distM }) => {
      const { useGameStore } = (await import(path)) as typeof import('../src/state/game-store');
      const { session } = useGameStore.getState()!;
      Object.assign(session.rideState, { distM, speedMps: 0 });
      session.setHudOverlay('quests', true);
      session.setHudOverlay('quests', false);
    },
    {
      path: '/src/state/game-store.ts',
      distM: haGiangRoute.stops.find((stop) => stop.id === place.id)!.distM,
    },
  );
  await visit(stopName(place.id));
  await page.getByRole('button', { name: new RegExp(vi['questUi.talk']) }).click();
  const notice = page.getByRole('dialog').getByTestId('quest-notice');
  await expect(notice).toContainText(t('quest.thu-len-cao-nguyen.thanks'));
  await page.screenshot({ path: 'screenshots/t39-5-1/quest-notice-1280x720.png' });
  const ratios = await notice.locator('p, button').evaluateAll((elements) => {
    const channels = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number);
    const light = (rgb: number[]) =>
      rgb.slice(0, 3).reduce((sum, value, index) => {
        const c = value / 255;
        const linear = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        return sum + linear * [0.2126, 0.7152, 0.0722][index]!;
      }, 0);
    return elements.map((element) => {
      let behind: Element | null = element;
      // The card is almost opaque: the first solid colour behind the words decides.
      while (behind && (channels(getComputedStyle(behind).backgroundColor)[3] ?? 1) < 0.9)
        behind = behind.parentElement;
      const back = light(channels(getComputedStyle(behind!).backgroundColor));
      const words = light(channels(getComputedStyle(element).color));
      return (Math.max(back, words) + 0.05) / (Math.min(back, words) + 0.05);
    });
  });
  expect(ratios.length).toBeGreaterThanOrEqual(4);
  expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
});
