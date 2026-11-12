/**
 * `/health` probes its dependencies at most once per `HEALTH_CACHE_MS` per process (2026-11-13).
 *
 * The app asks every 30 s from every open phone, and each probe costs two RPC calls; uncached, the beta's own health
 * checks would have spent the RPC plan. Whatever the probes find (this runs with or without a reachable chain), the
 * point here is how many times they run: every answer inside the window carries the same `checkedAt` and the very
 * same per-dependency timings, concurrent callers included, and a reset probes again.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { ops, resetHealthCache } from './ops.js';

type Health = { checkedAt: string; dependencies: { name: string; ms: number; detail: string }[] };

async function health(): Promise<Health> {
  const res = await ops.request('/health');
  return (await res.json()) as Health;
}

afterEach(() => resetHealthCache());

describe('/health shares one probe', () => {
  it('answers from the same probe inside the window', async () => {
    const a = await health();
    const b = await health();
    expect(b.checkedAt).toBe(a.checkedAt);
    expect(b.dependencies).toEqual(a.dependencies);
  }, 20_000);

  it('runs one probe for callers that arrive together', async () => {
    const all = await Promise.all(Array.from({ length: 8 }, () => health()));
    expect(new Set(all.map((h) => h.checkedAt)).size).toBe(1);
  }, 20_000);

  it('probes again once the cache is reset', async () => {
    const a = await health();
    await new Promise((r) => setTimeout(r, 5));
    resetHealthCache();
    const b = await health();
    expect(b.checkedAt).not.toBe(a.checkedAt);
  }, 20_000);
});
