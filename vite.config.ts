import { defineConfig } from 'vitest/config';
import { serviceWorkerPlugin } from './plugins/sw-build';

// base './' keeps asset paths relative, so the build works on any
// GitHub Pages URL (user.github.io/bus-trip-log/) without extra config.
export default defineConfig({
  base: './',
  plugins: [serviceWorkerPlugin()],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
  },
  build: { target: 'es2022' },
});
