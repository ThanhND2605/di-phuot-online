import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Real-route data tests take several seconds on CI's parallel runners; 5 s default flakes.
  test: { testTimeout: 30_000 },
});
