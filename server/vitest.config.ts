import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './tests/global-setup.ts',
    setupFiles: ['./tests/setup-env.ts'],
    // Integration tests share one test database, so files run one after another.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
