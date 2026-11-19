/**
 * `/health` answers from the last finished probe while the next one runs (2026-11-19).
 *
 * Under the 100-user load test every phone that asked while a slow probe ran waited for it (p95 2.7–3.5 s, p50 3 ms).
 * With a 50 ms window: the first answer waits for its probe, and an answer after the window comes back at once with the
 * previous `checkedAt` while the next probe runs. Real probes, as in health-cache.test.ts (which also covers a new probe
 * after a reset); how long a real probe takes depends on the network, so this test never waits for the second one.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';

type Health = { checkedAt: string };
const saved = process.env.HEALTH_CACHE_MS;
afterAll(() => {
  if (saved === undefined) delete process.env.HEALTH_CACHE_MS;
  else process.env.HEALTH_CACHE_MS = saved;
  vi.resetModules();
});

describe('/health past its window', () => {
  it('serves the last finished probe at once while the next one runs', async () => {
    process.env.HEALTH_CACHE_MS = '50';
    vi.resetModules();
    const { ops, resetHealthCache } = await import('./ops.js');
    resetHealthCache();
    const health = async (): Promise<Health> => (await (await ops.request('/health')).json()) as Health;

    const first = await health();
    await new Promise((r) => setTimeout(r, 80));
    // Past the window a new probe starts; this answer must not wait for it.
    const t0 = performance.now();
    const stale = await health();
    expect(performance.now() - t0).toBeLessThan(500);
    expect(stale.checkedAt).toBe(first.checkedAt);
  }, 120_000);
});
