import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { thirdPartyNotices } from './src/build/third-party-notices';

export default defineConfig({
  plugins: [react(), tailwindcss(), thirdPartyNotices()],
});
