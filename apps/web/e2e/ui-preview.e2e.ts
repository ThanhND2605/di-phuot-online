import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/en';
import { vi } from '../src/i18n/vi';

const page$ = (page: Page) => page.locator('.ui-preview');
const LIVE = 'button:not(:disabled), input:not(:disabled)';

async function open(page: Page) {
  await page.goto('/?ui=1');
  await expect(page.getByRole('heading', { level: 1, name: vi['uiPreview.title'] })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 844, height: 390 },
  { width: 390, height: 844 },
])
  test(`everything fits at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.setViewportSize(viewport);
    await open(page);
    // Trang xem thử tải riêng, không kéo theo màn mở đầu hay phần 3D.
    await expect(page.getByTestId('title-screen')).toHaveCount(0);
    await expect(page.locator('canvas')).toHaveCount(0);
    // Ảnh chụp cả trang vẫn đẹp dù trang bị khoá cuộn, nên phải cuộn thử thật.
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.mouse.wheel(0, 800);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(400);
    await page.evaluate(() => window.scrollTo(0, 0));
    for (const messages of [vi, en]) {
      if (messages === en) await page.getByRole('button', { name: vi['locale.enLabel'] }).click();
      await expect(
        page.getByRole('heading', { level: 1, name: messages['uiPreview.title'] }),
      ).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
      const wrong = await page$(page)
        .locator('button, input')
        .evaluateAll((controls) =>
          controls.flatMap((control) => {
            const box = control.getBoundingClientRect();
            const name = control.textContent || control.id;
            const problems = [];
            if (box.height < 44 || box.width < 44) problems.push(`${name}: too small to touch`);
            if (box.left < 0 || box.right > innerWidth) problems.push(`${name}: outside the page`);
            if (
              control.scrollWidth > control.clientWidth + 1 ||
              control.scrollHeight > control.clientHeight + 1
            )
              problems.push(`${name}: label breaks out`);
            return problems;
          }),
        );
      expect(wrong).toEqual([]);
      if (messages === vi)
        await page.screenshot({
          path: `screenshots/t39-1-ui-${viewport.width}x${viewport.height}.png`,
          fullPage: true,
        });
    }
    expect(errors).toEqual([]);
  });

test('every icon has a drawing that stays inside its box', async ({ page }) => {
  await open(page);
  const icons = page.locator('.ui-preview-icons .ui-icon');
  const report = await icons.evaluateAll((all) =>
    all.map((svg) => {
      const edges = [...svg.querySelectorAll('path')].map((path) => {
        const box = path.getBBox();
        const half = path.getAttribute('stroke')
          ? Number(path.getAttribute('stroke-width')) / 2
          : 0;
        return [box.x - half, box.y - half, box.x + box.width + half, box.y + box.height + half];
      });
      const low = Math.min(...edges.flatMap(([x, y]) => [x!, y!]));
      const high = Math.max(...edges.flatMap(([, , x, y]) => [x!, y!]));
      const name = svg.closest('li')!.querySelector('small')!.textContent;
      return { name, low, high, hidden: svg.getAttribute('aria-hidden') === 'true' };
    }),
  );
  // Mỗi hình hiện ở hai cỡ, trên hai nền.
  expect(new Set(report.map(({ name }) => name)).size * 4).toBe(report.length);
  expect(report.length).toBeGreaterThan(200);
  expect(report.filter(({ low, high }) => !(low >= -15 && high <= 15))).toEqual([]);
  expect(report.filter(({ low, high }) => high - low < 16)).toEqual([]);
  const camera = page.getByRole('img', { name: 'camera', exact: true });
  await expect(camera).toHaveCount(2);
});

test('the Tab key reaches every control and shows where it is', async ({ page }) => {
  // Viền hiện dần trong 0,14 giây; đo ngay sau phím Tab thì phải bỏ đoạn đó.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const expected = await page$(page)
    .locator(LIVE)
    .evaluateAll((controls) => {
      const live = controls.filter((control) => !control.closest('[inert]'));
      live.forEach((control, index) => control.setAttribute('data-stop', String(index)));
      return live.length;
    });
  expect(expected).toBeGreaterThan(30);
  for (let index = 0; index < expected; index++) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const element = document.activeElement!;
      const { outlineStyle, outlineWidth, boxShadow } = getComputedStyle(element);
      return { stop: element.getAttribute('data-stop'), outlineStyle, outlineWidth, boxShadow };
    });
    expect(focused).toMatchObject({
      stop: String(index),
      outlineStyle: 'solid',
      outlineWidth: '3px',
    });
    // Vòng chàm quanh nét kem: thiếu nó thì viền kem chìm trên nền kem.
    expect(focused.boxShadow).toContain('rgb(31, 43, 91)');
  }
});

test('the still pictures of each state match the real buttons', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const rows = page.locator('[data-row]');
  expect(await rows.count()).toBe(13);
  const look = (selector: string, row: ReturnType<Page['locator']>) =>
    row.locator(selector).evaluate((element) => {
      const style = getComputedStyle(element);
      return [
        style.backgroundColor,
        style.transform,
        style.boxShadow,
        style.outline,
        style.outlineOffset,
      ];
    });
  for (const row of await rows.all()) {
    const real = row.locator('.ui-button').first();
    const own = '.ui-button >> nth=0';
    const name = await real.textContent();
    await real.scrollIntoViewIfNeeded();
    const rest = await look(own, row);
    await real.hover();
    const hovered = await look(own, row);
    expect(hovered, `${name} hover`).toEqual(await look('.look-hover', row));
    expect(hovered, `${name} reacts to the pointer`).not.toEqual(rest);
    await page.mouse.down();
    const pressed = await look(own, row);
    const still = await look('.look-pressed', row);
    // Nền lúc nhấn vẫn là nền lúc rê chuột vì con trỏ còn ở đó.
    expect(pressed.slice(1, 3), `${name} pressed`).toEqual(still.slice(1, 3));
    await page.mouse.up();
    await page.mouse.move(0, 0);
    await page.keyboard.press('Shift');
    await real.focus();
    expect(await look(own, row), `${name} focus`).toEqual(await look('.look-focus', row));
    await real.evaluate((element) => (element as HTMLElement).blur());
  }
});

test('all text is easy to read on what is behind it', async ({ page }) => {
  await open(page);
  const result = await page$(page).evaluate((root) => {
    const parse = (color: string) => color.match(/[\d.]+/g)!.map(Number);
    const luminance = (color: number[]) => {
      const [r, g, b] = color.slice(0, 3).map((value) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      }) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const weak: string[] = [];
    let checked = 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent!.trim();
      const parent = walker.currentNode.parentElement!;
      // Cột cây số có nền chuyển màu; hai màu của nó đã nằm trong bảng của contrast.test.ts.
      if (!text || parent.closest('.ui-km-stone')) continue;
      let behind: Element | null = parent;
      while (behind && parse(getComputedStyle(behind).backgroundColor)[3] === 0)
        behind = behind.parentElement;
      const pair = [
        luminance(parse(getComputedStyle(parent).color)),
        luminance(parse(getComputedStyle(behind!).backgroundColor)),
      ].sort((a, b) => b - a) as [number, number];
      const ratio = (pair[0] + 0.05) / (pair[1] + 0.05);
      checked++;
      if (ratio < 4.5) weak.push(`${text}: ${ratio.toFixed(2)}`);
    }
    return { checked, weak };
  });
  expect(result.checked).toBeGreaterThan(300);
  expect(result.weak).toEqual([]);
});

test('the field and the sliders work and say what they are', async ({ page }) => {
  await open(page);
  const name = page.getByLabel(vi['uiPreview.field.name'], { exact: true }).first();
  await expect(name).toHaveAccessibleDescription(vi['uiPreview.field.hint']);
  await name.fill('Mỵ Ngưỡng');
  await expect(name).toHaveValue('Mỵ Ngưỡng');
  const broken = page
    .getByLabel(`${vi['uiPreview.field.name']} · ${vi['uiPreview.state.error']}`)
    .first();
  await expect(broken).toHaveAttribute('aria-invalid', 'true');
  await expect(broken).toHaveAccessibleDescription(
    `${vi['uiPreview.field.hint']} ${vi['uiPreview.field.error']}`,
  );

  const hour = page.getByRole('slider', { name: vi['uiPreview.slider.hour'] }).first();
  await expect(hour).toHaveAttribute('aria-valuetext', '6:12');
  await hour.focus();
  await page.keyboard.press('ArrowRight');
  await expect(hour).toHaveAttribute('aria-valuetext', '6:18');
  await page.keyboard.press('End');
  await expect(hour).toHaveAttribute('aria-valuetext', '21:00');
  await page.keyboard.press('Home');
  await expect(hour).toHaveAttribute('aria-valuetext', '5:00');
});
