import { defineConfig } from 'vitest/config';
// No env-file loaders, server process, signing or broadcasting.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/venues/predict/**/*.test.ts', 'src/routes/predict*.test.ts'],
    fileParallelism: false,
  },
});
