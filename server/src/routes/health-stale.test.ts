/**
 * `/health` answers from the last finished probe while the next one runs (2026-11-19).
 *
 * Under the 100-user load test every phone that asked while a slow probe ran waited for it (p95 2.7–3.5 s, p50 3 ms).
 * With a 50 ms window: the first answer waits for its probe, an answer after the window comes back at once with the
 * previous `checkedAt`, and once the new probe lands the answers move to it. Real probes, as in health-cache.test.ts.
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
  it('serves the last finished probe at once, then the new one when it lands', async () => {
    process.env.HEALTH_CACHE_MS = '50';
    vi.resetModules();
    const { ops, resetHealthCache } = await import('./ops.js');
    resetHealthCache();
    const health = async (): Promise<Health> => (await (await ops.request('/health')).json()) as Health;

    const first = await health();
    await new Promise((r) => setTimeout(r, 80));
    const stale = await health();
    expect(stale.checkedAt).toBe(first.checkedAt);

    let fresh = stale;
    for (let i = 0; i < 150 && fresh.checkedAt === first.checkedAt; i++) {
      await new Promise((r) => setTimeout(r, 100));
      fresh = await health();
    }
    expect(Date.parse(fresh.checkedAt)).toBeGreaterThan(Date.parse(first.checkedAt));
  }, 40_000);
});
