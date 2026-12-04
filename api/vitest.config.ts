import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://r6:r6pass@localhost:5432/r6v2_test',
      STORAGE_DIR: './storage-test',
      APP_SECRET: 'test-secret-0123456789abcdef0123456789abcdef',
      PUBLIC_URL: 'http://localhost:3000',
    },
  },
})
