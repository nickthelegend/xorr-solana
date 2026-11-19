import { describe, expect, it } from 'vitest';
import { markets } from './world.js';

/*
 * World's market list answers from its last ranking and remembers each outcome token's name (2026-11-19), against the
 * real mainnet RPC (WORLD_RPC, else the public endpoint). Under the 100-user load test the per-request ranking and
 * metadata reads held `/predict/markets` for seconds (docs/v2/LOAD-TEST-2026-11-19.md).
 *
 *   LIVE=1 npx vitest run src/venues/predict/world-list.live.test.ts
 */
describe('World market list', () => {
  it('ranks once, then answers a page without an RPC round trip', async () => {
    const first = await markets({ start: 0, end: 10 });
    expect(first.data.length).toBeGreaterThan(0);
    const t0 = performance.now();
    const again = await Promise.all(Array.from({ length: 10 }, () => markets({ start: 0, end: 10 })));
    const ms = performance.now() - t0;
    for (const page of again) expect(page.data.map((m) => [m.market, m.title])).toEqual(first.data.map((m) => [m.market, m.title]));
    // markets() still resolves the RPC connection (cached 60 s in perps/shared.ts) but reads no accounts.
    expect(ms).toBeLessThan(500);
  }, 180_000);
});
