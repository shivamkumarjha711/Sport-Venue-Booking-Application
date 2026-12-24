import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['backend/tests/**/*.test.ts', 'frontend/tests/**/*.test.tsx'],
    testTimeout: 20_000,
    hookTimeout: 25_000,
  },
  oxc: { jsx: { runtime: 'automatic' } },
});
