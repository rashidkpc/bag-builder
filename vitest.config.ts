import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./src/testSetup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    // Packing tests rasterise and search layouts; CI runners are slower than
    // local machines, so keep a generous per-test budget.
    testTimeout: 30000,
    hookTimeout: 30000,
  },
})
