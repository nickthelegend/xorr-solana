import { defineConfig } from 'vitest/config';

// Standalone read-only mainnet verification: no server warm-up and no loading secret files.
export default defineConfig({
  test: { environment: 'node', include: ['src/trade/**/*.test.ts'], fileParallelism: false },
});
