import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths, so the build also works from a GitHub Pages sub-folder.
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
});
