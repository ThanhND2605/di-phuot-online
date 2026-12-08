import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Heavy geometry/route tests take 5–6 s on CI's parallel runners; 5 s default flakes.
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['src/sim/**/*.ts'],
      exclude: ['src/sim/**/*.test.ts'],
      reporter: ['text-summary'],
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 90,
        statements: 90,
      },
    },
  },
});
