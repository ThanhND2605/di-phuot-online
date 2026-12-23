import { expect, test, type Page } from '@playwright/test';
import { keepsakes } from '@phuot/content';
import { vi } from '../src/i18n/vi';

async function seed(page: Page, ids: string[]) {
  await page.addInitScript((ids) => {
    if (!localStorage.getItem('cabinet-seeded')) {
      localStorage.setItem('phuot-chibi:keepsakes:v1', JSON.stringify({ version: 1, ids }));
      localStorage.setItem('phuot-chibi:worn:v1', JSON.stringify({ version: 1, ids: [] }));
      localStorage.setItem('cabinet-seeded', '1');
    }
  }, ids);
}
const openPrep = async (page: Page) => {
  await page.goto('/?skipPrep=0&weather=clear');
  await page.getByRole('button', { name: vi['cabinet.title'], exact: true }).click();
  // Allow the WebGL preview to finish its first frame before visual evidence.
  await page.waitForTimeout(1000);
  return page.getByTestId('keepsake-cabinet');
};
test('empty cabinet and keyboard focus return', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await seed(page, []);
  const cabinet = await openPrep(page);
  await expect(cabinet.locator('article')).toHaveCount(9);
  await expect(cabinet).toContainText('0/9');
  await expect(cabinet.getByRole('button')).toHaveCount(0);
  await page.screenshot({ path: 'screenshots/keepsake-cabinet-empty.png' });
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: vi['questUi.close'], exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: vi['questUi.close'], exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: vi['cabinet.title'], exact: true })).toBeFocused();
});
test('wear, take off, persist and fit mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await seed(
    page,
    keepsakes.map((item) => item.id),
  );
  await openPrep(page);
  const flower = page.getByTestId('cabinet-hoa-cai-mu').getByRole('button');
  await flower.click();
  await expect(flower).toHaveText(vi['cabinet.takeOff']);
  await expect(flower).not.toHaveAttribute('aria-pressed');
  await page.locator('.cabinet-dialog').evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.screenshot({ path: 'screenshots/keepsake-cabinet-prep.png' });
  await page.reload();
  await page.getByRole('button', { name: vi['cabinet.title'], exact: true }).click();
  await expect(flower).toHaveText(vi['cabinet.takeOff']);
  await flower.click();
  await expect(flower).toHaveText(vi['cabinet.wear']);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.cabinet-dialog').evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.screenshot({ path: 'screenshots/keepsake-cabinet-mobile.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(
    await page.locator('.cabinet-dialog').evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
});
test('ride cabinet blocks driving, traps focus and updates the world immediately', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await seed(page, ['hoa-cai-mu', 'sticker-km-0']);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?km=0&weather=clear');
  const world = page.locator('[data-world-ready]');
  await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
  await page.keyboard.press('KeyJ');
  await page.getByRole('button', { name: vi['cabinet.title'], exact: true }).click();
  const flower = page.getByTestId('cabinet-hoa-cai-mu').getByRole('button');
  await flower.click();
  await expect(world).toHaveAttribute('data-keepsakes', 'hoa-cai-mu');
  const close = page.getByRole('button', { name: vi['questUi.close'], exact: true });
  await close.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(flower).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  const km = await page.getByTestId('km').textContent();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(400);
  await page.keyboard.up('KeyW');
  await expect(page.getByTestId('km')).toHaveText(km!);
  await expect(page.locator('canvas[data-engine]')).toHaveCount(1);
  await page.screenshot({ path: 'screenshots/keepsake-cabinet-ride.png' });
  await flower.click();
  await expect(world).toHaveAttribute('data-keepsakes', '');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('quest-log')).toBeHidden();
});
test('earned frames capture and remain in the album after ownership loss', async ({ page }) => {
  test.setTimeout(180_000);
  await seed(page, ['khung-hoang-hon', 'khung-anh-cu']);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?km=10&weather=clear');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });
  await page.keyboard.press('KeyP');
  for (const suffix of ['hoang-hon', 'anh-cu'] as const) {
    if (suffix === 'anh-cu')
      await page.getByRole('button', { name: '2 Vẫy tay', exact: true }).click();
    const id = `khung-${suffix}` as const;
    const button = page.getByRole('button', { name: vi[`keepsake.${id}`], exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: vi['photo.capture'], exact: true }).click();
    await (await download).saveAs(`screenshots/keepsake-frame-${suffix}.png`);
  }
  await expect(page.getByTestId('photo-count')).toHaveText('2');
  await page.evaluate(async (path) => {
    localStorage.removeItem('phuot-chibi:keepsakes:v1');
    const { useKeepsakeStore }: typeof import('../src/state/keepsake-store') = await import(path);
    useKeepsakeStore.getState().refresh();
  }, '/src/state/keepsake-store.ts');
  await expect(
    page.getByRole('button', { name: vi['keepsake.khung-anh-cu'], exact: true }),
  ).toBeHidden();
  await expect(
    page.getByRole('button', { name: vi['photo.khong-khung'], exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });
  await page.keyboard.press('KeyP');
  await page.getByRole('button', { name: 'Album 2', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('img')).toHaveCount(2);
});
