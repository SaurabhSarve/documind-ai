import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 30000,
    include: ['src/**/*.test.ts', '../../tests/**/*.test.ts'],
    exclude: ['../../tests/live-integration.test.ts', '**/node_modules/**', '**/dist/**'],
  },
});
