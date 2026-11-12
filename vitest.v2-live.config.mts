import { defineConfig } from 'vitest/config';
import path from 'node:path';

/** Solana v2 mainnet reads and unsigned simulation only. No env files or legacy send suites. */
export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'server/src/trade/pipeline.live.test.ts',
      'server/src/venues/perps/perps.live.test.ts',
      'server/src/venues/perps/all-venues.live.test.ts',
      'server/src/venues/predict/predict.live.test.ts',
      'server/src/venues/predict/xorr.live.test.ts',
      'server/src/venues/memes/memes.live.test.ts',
      'src/pad/desk.live.test.ts',
    ],
    fileParallelism: false,
  },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
});
