/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { thirdPartyNotices } from './src/build/third-party-notices';

export default defineConfig({
  plugins: [react(), tailwindcss(), thirdPartyNotices()],
  // Heavy world/sync tests take 5–6 s on CI's parallel runners; 5 s default flakes.
  test: { testTimeout: 30_000 },
});
