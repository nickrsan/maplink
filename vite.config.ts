import { defineConfig } from 'vitest/config';

/**
 * Vite configuration for MapLink.
 * Uses relative base path './' by default so the built static site works seamlessly
 * on GitHub Pages whether deployed to a custom domain or a repository subpath.
 */
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: true
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.ts']
  }
});
