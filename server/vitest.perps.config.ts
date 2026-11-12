import { defineConfig } from 'vitest/config';

// Standalone mainnet reads and simulation. Does not import app/auth or load any secret files.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/venues/perps/**/*.test.ts', 'src/routes/perps*.test.ts'],
    fileParallelism: false,
  },
});
