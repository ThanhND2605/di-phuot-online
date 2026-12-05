import { defineConfig } from '@playwright/test';

declare const process: { env: { CI?: string } };

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  forbidOnly: !!process.env.CI,
  // Shard by test, not by file, so heavy files (group rides) spread across CI shards.
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  // CI renders WebGL in software at 1-2 FPS, so UI updates and world loads need longer waits there.
  timeout: process.env.CI ? 60_000 : 30_000,
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  // CI also prints per-test lines so a timed-out shard still shows its slow tests in the log.
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:5173',
  },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium' },
    },
  ],
  webServer: {
    command: 'pnpm dev --port 5173 --strictPort',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    // Match CI and keep local runs off production Supabase keys from .env.local.
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' },
  },
});
