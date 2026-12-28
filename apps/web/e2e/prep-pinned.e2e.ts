import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/en';
import { vi } from '../src/i18n/vi';
import { enterPrep, openPrep } from './open-prep';

const saveKey = 'phuot-chibi:save:v1';
const next = (page: Page) =>
  page.getByRole('button', { name: `${vi['prep.next']} →`, exact: true });
const start = (page: Page) =>
  page.getByRole('button', { name: `${vi['prep.start']} →`, exact: true });

async function noMapTiles(page: Page) {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
}
/** Khoảng còn thấy được giữa tên bước và hàng nút ghim. */
async function roomForChoices(page: Page) {
  return page.evaluate(() => {
    const heading = document.querySelector('.prep-body h3')!.getBoundingClientRect();
    const footer = document.querySelector('.prep-scroll > footer')!.getBoundingClientRect();
    // Màn hình cao cuộn phần giữa nên tên bước có thể khuất trong khung dù vẫn nằm trong màn hình.
    const top = Math.max(
      ...['.prep-scroll', '.prep-screen'].map((selector) => {
        const box = document.querySelector(selector)!;
        return getComputedStyle(box).overflowY === 'auto' ? box.getBoundingClientRect().top : 0;
      }),
    );
    return { heading: heading.top >= top, height: Math.round(footer.top - heading.bottom) };
  });
}

for (const [width, height, touch] of [
  [1280, 720, false],
  [1366, 633, false],
  [1024, 600, false],
  [844, 390, true],
  [390, 844, true],
  [360, 640, true],
  [320, 568, true],
] as const) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test('the way forward is in sight at every preparation step without scrolling', async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await noMapTiles(page);
      await openPrep(page);
      for (let step = 0; step < 4; step++) {
        const forward = step < 3 ? next(page) : start(page);
        await expect(forward).toBeInViewport({ ratio: 1 });
        const room = await roomForChoices(page);
        expect(room.heading, `step ${step + 1} opens at its heading`).toBe(true);
        expect(room.height, `room for the choices of step ${step + 1}`).toBeGreaterThan(
          height < 400 ? 40 : 90,
        );
        await page.screenshot({ path: `screenshots/t39-0-prep-${width}-${step + 1}.png` });
        // Đi tiếp từ cuối danh sách: bước sau vẫn phải mở ra từ đầu.
        await page
          .locator('.prep-body')
          .locator('button, input, strong')
          .last()
          .scrollIntoViewIfNeeded();
        await expect(forward).toBeInViewport({ ratio: 1 });
        if (step < 3) await forward.click();
      }
      // Chữ tiếng Anh dài hơn: cả khung không được rộng hơn màn hình, chữ không tràn khỏi nút.
      for (const label of [vi['locale.enLabel'], en['locale.viLabel']]) {
        const wide = await page.evaluate(() => ({
          page: document.documentElement.scrollWidth - innerWidth,
          buttons: Array.from(document.querySelectorAll('.prep-screen button'))
            .filter((node) => node.checkVisibility() && node.scrollWidth > node.clientWidth)
            .map((node) => node.textContent),
        }));
        expect(wide).toEqual({ page: 0, buttons: [] });
        await page.getByRole('button', { name: label }).click();
      }
      await start(page).click();
      await expect(page.locator('.prep-screen')).toBeHidden();
    });
  });
}

for (const [width, height] of [
  [1280, 720],
  [390, 844],
] as const) {
  test(`a refused choice says why next to the pinned buttons at ${width}px`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    await noMapTiles(page);
    await openPrep(page);
    await page.getByRole('button', { name: new RegExp(`^${vi['prep.real']}`) }).click();
    await next(page).click();
    await page.getByRole('button', { name: new RegExp(vi['prep.xr150']) }).click();
    for (const box of await page.locator('.prep-maintenance input').all()) await box.check();
    await next(page).click();
    const add = (id: string) =>
      page
        .getByTestId(`item-${id}`)
        .getByRole('button', { name: new RegExp(`^${vi['prep.add']}`) });
    await add('warm-jacket').click();
    await add('raincoat').click();
    // Cái áo mưa thứ hai bị từ chối, trong khi danh sách đang cuộn ở đâu đó.
    await add('raincoat').click();
    const reason = page.locator('.prep-screen footer').getByRole('status');
    await expect(reason).toBeInViewport({ ratio: 1 });
    await expect(reason).toHaveText(vi['prep.maxCount']);
    await expect(next(page)).toBeInViewport({ ratio: 1 });
    await next(page).click();
    await expect(start(page)).toBeDisabled();
    const broke = page.locator('.prep-screen footer').getByRole('alert');
    await expect(broke).toBeInViewport({ ratio: 1 });
    await expect(broke).toHaveText(vi['prep.insufficientFunds']);
    await page.screenshot({ path: `screenshots/t39-0-prep-${width}-broke.png` });
  });
}

test('holding Enter on "new trip" does not run through the question that erases the trip', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await noMapTiles(page);
  await openPrep(page);
  for (let step = 0; step < 3; step++) await next(page).click();
  await start(page).click();
  await expect(page.locator('.prep-screen')).toBeHidden();
  await page.reload();
  await enterPrep(page);
  await page.getByRole('button', { name: vi['prep.newTrip'], exact: true }).focus();
  // Mỗi lần down khi phím chưa nhả là một lần lặp, như khi người chơi giữ phím.
  for (let press = 0; press < 5; press++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(page.getByText(vi['prep.eraseTrip'], { exact: true })).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), saveKey)).not.toBeNull();
  // Nhả ra rồi bấm lại thì vẫn xác nhận được bằng bàn phím.
  await page.keyboard.press('Enter');
  await expect(next(page)).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), saveKey)).toBeNull();
});
