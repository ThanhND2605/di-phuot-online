import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';

const seasons = ['hoa-dao', 'nuoc-do', 'he-lua-xanh', 'lua-chin', 'tam-giac-mach', 'hoa-cai'];
test.describe.configure({ mode: 'serial' });
const hashes = new Set<string>();
for (const season of seasons)
  test(`season landscape: ${season}`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(`/?km=30&seed=1&season=${season}&weather=clear&hour=10`);
    await page.keyboard.down('ArrowDown');
    if (season === 'hoa-dao') {
      const checks = await page.evaluate(async () => {
        const modelsUrl = '/src/world/scenery-models.ts';
        const contentUrl = '/@id/@phuot/content';
        const { createSceneryModel } = (await import(
          modelsUrl
        )) as typeof import('../src/world/scenery-models');
        const { seasons, seasonById } = (await import(
          contentUrl
        )) as typeof import('@phuot/content');
        const colors = (kind: 'karst' | 'spire' | 'house', id: (typeof seasons)[number]['id']) => {
          const model = createSceneryModel(kind, seasonById(id));
          const result = Array.from(model.geometry.getAttribute('color').array);
          model.geometry.dispose();
          model.material.dispose();
          return JSON.stringify(result);
        };
        const stable = ['karst', 'spire', 'house'] as const;
        const karstColorsStable = stable.every((kind) =>
          seasons.every((candidate) => colors(kind, candidate.id) === colors(kind, 'hoa-dao')),
        );
        const blossomOnlyTree = (
          ['karst', 'spire', 'house', 'corn', 'terrace', 'shrub'] as const
        ).every((kind) => {
          const model = createSceneryModel(kind, seasonById('hoa-dao'));
          const safe = !model.material.onBeforeCompile.toString().includes('blossom');
          model.geometry.dispose();
          model.material.dispose();
          return safe;
        });
        const tree = createSceneryModel('tree', seasonById('hoa-dao'));
        const mask = Array.from(tree.geometry.getAttribute('canopyMask').array);
        const treeMaskHasBoth = mask.includes(0) && mask.includes(1);
        tree.geometry.dispose();
        tree.material.dispose();
        return { karstColorsStable, blossomOnlyTree, treeMaskHasBoth };
      });
      expect(checks).toEqual({
        karstColorsStable: true,
        blossomOnlyTree: true,
        treeMaskHasBoth: true,
      });
    }

    const world = page.locator('[data-ride-speed]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 60000 });
    await expect(world).toHaveAttribute('data-season', season);
    await expect(world).toHaveAttribute('data-scenery-pending', '0', { timeout: 90000 });
    await expect(world).toHaveAttribute('data-flower-pending', '0', { timeout: 90000 });
    const flowers = Number(await world.getAttribute('data-flower-instances'));
    expect(flowers).toBeGreaterThanOrEqual(0);
    if (['hoa-cai', 'tam-giac-mach'].includes(season)) expect(flowers).toBeGreaterThan(0);
    else expect(flowers).toBe(0);
    const fps = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let frames = 0;
          const start = performance.now();
          const tick = () => {
            frames++;
            if (performance.now() - start >= 2000)
              resolve((frames * 1000) / (performance.now() - start));
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
    );
    const image = await page
      .locator('canvas[data-engine]')
      .screenshot({ path: `screenshots/t21-season-${season}.png` });
    hashes.add(createHash('sha256').update(image).digest('hex'));
    console.log(
      JSON.stringify({
        season,
        flowers,
        scenery: await world.getAttribute('data-scenery-instances'),
        fps,
      }),
    );
    expect(errors).toEqual([]);
  });
test('six landscape images differ', () => {
  expect(hashes.size).toBe(seasons.length);
});
