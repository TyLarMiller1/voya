import { defineConfig } from 'vite';

// Relative base: the build works at https://<user>.github.io/<repo>/ under any repo name.
export default defineConfig({
  base: './',
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 900 },
});
