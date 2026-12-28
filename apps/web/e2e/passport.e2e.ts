import { expect as playwrightExpect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';
import { enterPrep, openPrep as openCleanPrep } from './open-prep';

const expect = playwrightExpect.configure({ timeout: 15_000 });
// Keep software-rendered WebGL affordable while exercising the same visible UI.
test.use({ viewport: { width: 800, height: 600 } });

const supabaseRoutes = ['**/auth/v1/**', '**/rest/v1/**', '**/realtime/v1/**'];
const button = (page: Page, key: keyof typeof vi) =>
  page.getByRole('button', {
    name: key === 'prep.next' || key === 'prep.start' ? `${vi[key]} →` : vi[key],
    exact: true,
  });

test.beforeEach(async ({ page }) => {
  // Multi-step forms must also finish when two CI workers render at ~2–3 FPS.
  test.setTimeout(180_000);
  // Install before navigation, even on machines configured for production Supabase.
  for (const pattern of supabaseRoutes) await page.route(pattern, (route) => route.abort());
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
});

async function openPrep(page: Page, url?: string) {
  // Link có tham số chơi thử vào thẳng màn chuẩn bị, chỉ "/" sạch mới đi qua lối vào chung.
  if (url) await page.goto(url);
  else await openCleanPrep(page);
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });
  await expect(button(page, 'prep.next')).toBeVisible();
}

async function startTrip(page: Page) {
  for (let step = 0; step < 3; step++) await button(page, 'prep.next').click();
  await button(page, 'prep.start').click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

async function openPassport(page: Page) {
  await button(page, 'passport.title').click();
  const passport = page.getByRole('dialog', { name: vi['passport.title'], exact: true });
  await expect(passport).toBeVisible();
  await expect(passport.getByRole('link', { name: 'Quên mật khẩu' })).toHaveCount(0);
  return passport;
}

async function expectDepartureStamp(passport: Locator) {
  const stamps = passport.getByRole('list', { name: vi['passport.stamps'], exact: true });
  const entries = stamps.getByRole('listitem');
  const total = await entries.count();
  expect(total).toBeGreaterThan(1);
  const departure = entries.filter({
    has: passport.page().getByRole('heading', { name: 'TP Hà Giang', exact: true }),
  });
  await expect(departure).toHaveCount(1);
  await expect(departure.getByText(vi['passport.local'])).toBeVisible();
  await expect(stamps.getByText(vi['passport.local'])).toHaveCount(1);
  await expect(stamps.getByText(vi['passport.unvisited'])).toHaveCount(total - 1);
  const totals = passport.getByRole('status');
  await expect(totals).toContainText(vi['passport.localCount'].replace('{count}', '1'));
  await expect(totals).toContainText(
    vi['passport.savedCount'].replace('{count}', '0').replace('{total}', String(total)),
  );
  await expect(totals).toContainText(vi['passport.pendingCount'].replace('{count}', '0'));
}

test('real departure stamp survives two reloads and confirmed new trip', async ({ page }) => {
  await openPrep(page);
  await startTrip(page);
  await page.reload();
  await enterPrep(page);
  await expectDepartureStamp(await openPassport(page));
  await page.reload();
  await enterPrep(page);
  await expectDepartureStamp(await openPassport(page));
  await button(page, 'passport.close').click();
  await button(page, 'prep.newTrip').click();
  await expect(page.getByTestId('resume-card')).toContainText(vi['prep.eraseTrip']);
  await button(page, 'prep.confirmNew').click();
  await expect(page.getByTestId('resume-card')).toBeHidden();
  await expect(button(page, 'prep.next')).toBeVisible();
  await expectDepartureStamp(await openPassport(page));
});

test('dev URL through preparation never persists a departure stamp', async ({ page }) => {
  // Playwright supplies a fresh context: do not clear storage again on reload.
  await openPrep(page, '/?seed=1&skipPrep=0');
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await startTrip(page);
  // Navigate without query parameters so the new instance reads the real passport cache.
  await openPrep(page);
  await expect(page).toHaveURL('/');
  const passport = await openPassport(page);
  const stamps = passport.getByRole('list', { name: vi['passport.stamps'], exact: true });
  const total = await stamps.getByRole('listitem').count();
  expect(total).toBeGreaterThan(1);
  await expect(stamps.getByText(vi['passport.unvisited'])).toHaveCount(total);
  await expect(stamps.getByText(vi['passport.local'])).toHaveCount(0);
  await expect(passport.getByRole('status')).toContainText(
    vi['passport.savedCount'].replace('{count}', '0').replace('{total}', String(total)),
  );
  await expect(passport.getByRole('status')).toContainText(
    vi['passport.pendingCount'].replace('{count}', '0'),
  );
  await expect(passport.getByText(/^Chỉ lưu trên máy này /)).toHaveCount(0);
});

test('Escape restores opener focus and upgrade validation sends no Supabase requests', async ({
  page,
}) => {
  let supabaseRequests = 0;
  page.on('request', (request) => {
    if (/\/(auth|rest|realtime)\/v1\//.test(request.url())) supabaseRequests++;
  });
  await openPrep(page);
  const passport = await openPassport(page);
  await page.keyboard.press('Escape');
  await expect(passport).toBeHidden();
  await expect(button(page, 'passport.title')).toBeFocused();
  await openPassport(page);
  await button(page, 'account.upgrade').click();
  const form = passport.getByRole('form', { name: vi['account.upgrade'], exact: true });
  const email = form.getByLabel(vi['account.email'], { exact: true });
  const password = form.getByLabel(vi['account.password'], { exact: true });
  const repeat = form.getByLabel(vi['account.repeatPassword'], { exact: true });
  const submit = form.getByRole('button', { name: vi['account.upgrade'], exact: true });
  const before = supabaseRequests;

  await email.fill('invalid-email');
  await password.fill('passport-test');
  await repeat.fill('passport-test');
  await submit.click();
  await expect(form.getByRole('alert')).toHaveText(vi['account.error.invalidEmail']);
  expect(supabaseRequests).toBe(before);

  await email.fill('passport-e2e@example.invalid');
  await password.fill('short');
  await repeat.fill('short');
  await submit.click();
  await expect(form.getByRole('alert')).toHaveText(vi['account.error.weakPassword']);
  expect(supabaseRequests).toBe(before);

  await password.fill('passport-test');
  await repeat.fill('different-password');
  await submit.click();
  await expect(form.getByRole('alert')).toHaveText(vi['account.passwordMismatch']);
  expect(supabaseRequests).toBe(before);
  await expect(submit).toBeEnabled();
  await expect(passport.getByRole('link', { name: 'Quên mật khẩu' })).toHaveCount(0);
});

test('valid upgrade and sign-in settle with an alert and an enabled submit offline', async ({
  page,
}) => {
  await openPrep(page);
  const passport = await openPassport(page);
  for (const mode of ['account.upgrade', 'account.signIn'] as const) {
    await button(page, mode).click();
    const form = passport.getByRole('form', { name: vi[mode], exact: true });
    await form
      .getByLabel(vi['account.email'], { exact: true })
      .fill('passport-e2e@example.invalid');
    await form.getByLabel(vi['account.password'], { exact: true }).fill('passport-test');
    if (mode === 'account.upgrade') {
      await form.getByLabel(vi['account.repeatPassword'], { exact: true }).fill('passport-test');
    }
    await form.getByRole('button', { name: vi[mode], exact: true }).click();
    // noSession, unconfigured and blocked network are all valid outcomes of this flow.
    await expect(form.getByRole('alert')).toBeVisible({ timeout: 15_000 });
    await expect(form.getByRole('button', { name: vi[mode], exact: true })).toBeEnabled({
      timeout: 15_000,
    });
    await expect(form.getByRole('button', { name: vi['account.busy'], exact: true })).toHaveCount(
      0,
    );
    await expect(passport.getByRole('link', { name: 'Quên mật khẩu' })).toHaveCount(0);
    await form.getByRole('button', { name: vi['account.cancel'], exact: true }).click();
  }
});

test('guest passport has no set-password button', async ({ page }) => {
  await openPrep(page);
  const passport = await openPassport(page);
  await expect(passport.getByText(vi['account.guest'], { exact: true })).toBeVisible();
  await expect(
    passport.getByRole('button', { name: vi['account.setPassword'], exact: true }),
  ).toHaveCount(0);
});
