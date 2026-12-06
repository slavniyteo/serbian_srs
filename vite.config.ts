import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

// Relative base: the same build works on https://<user>.github.io/<repo>/
// regardless of the repository name. Routing is hash-based, so no SPA fallback is needed.
export default defineConfig({
  base: './',
  plugins: [preact()],
  build: {
    target: 'es2020',
    sourcemap: true,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/**/*.test.ts'],
  },
});
