import { expect, test } from '@playwright/test';
import { haGiangRoute, quests } from '@phuot/content';
import { vi } from '../src/i18n/vi';
import { t, type MessageKey } from '../src/i18n';

test('quest confirmation cancels on Escape and does not survive switching to keepsakes', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const quest = quests.find((quest) => quest.id === 'thu-len-cao-nguyen')!;
  const stop = haGiangRoute.stops.find((stop) => stop.id === quest.giver.id)!;
  await page.goto(`/?km=${stop.distM / 1000}&weather=clear`);
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });
  await page.locator('.poi-prompts button').filter({ hasText: stop.name }).click();
  await page
    .getByRole('button', { name: new RegExp(t(`quest.${quest.id}.title` as MessageKey)) })
    .click();
  await page.getByRole('button', { name: vi['questUi.accept'], exact: true }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('KeyJ');
  const log = page.getByTestId('quest-log');
  const abandon = log.getByRole('button', { name: vi['questUi.abandon'], exact: true });
  await abandon.click();
  await expect(log.getByRole('button', { name: vi['questUi.cancel'], exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(log).toBeVisible();
  await expect(abandon).toBeFocused();
  await abandon.click();
  await log.getByRole('button', { name: vi['cabinet.title'], exact: true }).click();
  await expect(page.getByTestId('keepsake-cabinet')).toBeVisible();
  expect(await log.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await log.getByRole('button', { name: vi['questUi.log'], exact: true }).click();
  await expect(abandon).toBeVisible();
  await expect(log.getByRole('button', { name: vi['questUi.yes'], exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(log).toBeHidden();
});
