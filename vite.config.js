import { defineConfig } from 'vite';
// One JS bundle, no code-splitting: the claude.ai artifact build inlines a single script,
// so any extra chunk would 404 there and stop the game from starting.
export default defineConfig({
  base: './',
  build: { target: 'es2020', chunkSizeWarningLimit: 1500, rollupOptions: { output: { inlineDynamicImports: true } } },
  server: { host: true },
});
