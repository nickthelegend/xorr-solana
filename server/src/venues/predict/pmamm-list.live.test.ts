import { describe, expect, it } from 'vitest';
import { markets } from './pmamm.js';

/*
 * pm-AMM's market list is one program scan served from its last result (2026-11-19), against the real mainnet RPC
 * (PMAMM_RPC, else the public endpoint). Before, every list request ran its own getProgramAccounts, and under the
 * 100-user load test the public RPC refused a share of them (docs/v2/LOAD-TEST-2026-11-19.md).
 *
 *   LIVE=1 npx vitest run src/venues/predict/pmamm-list.live.test.ts
 */
describe('pm-AMM market list', () => {
  it('scans once, then answers from that scan', async () => {
    const first = await markets({ includeClosed: true });
    const t0 = performance.now();
    const again = await Promise.all(Array.from({ length: 20 }, () => markets({ includeClosed: true })));
    const ms = performance.now() - t0;
    for (const list of again) expect(list.map((m) => m.market)).toEqual(first.map((m) => m.market));
    // Twenty list reads inside the fresh window are answered without a single RPC round trip.
    expect(ms).toBeLessThan(250);
  }, 120_000);
});
