import { defineConfig } from 'vitest/config';
// Mainnet reads and unsigned simulations only. No app/auth boot, server, or secret-file loaders.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/venues/memes/**/*.test.ts', 'src/routes/memes*.test.ts'],
    fileParallelism: false,
  },
});
