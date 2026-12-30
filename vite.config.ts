import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // works from any folder on a static host
  build: { target: 'es2022', chunkSizeWarningLimit: 3500 },
});
