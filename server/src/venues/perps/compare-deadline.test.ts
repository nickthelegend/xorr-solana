import { afterAll, describe, expect, it, vi } from 'vitest';

/*
 * The perps comparison bounds each venue's quote (2026-11-19): with a 1 ms deadline no venue can answer in time, so the
 * comparison must come back at once with every venue listed as not compared and no best venue, instead of waiting for
 * the slowest. The venues' real adapters are called (and not awaited); nothing is mocked.
 */
const saved = process.env.PERPS_QUOTE_DEADLINE_MS;
afterAll(() => {
  if (saved === undefined) delete process.env.PERPS_QUOTE_DEADLINE_MS;
  else process.env.PERPS_QUOTE_DEADLINE_MS = saved;
  vi.resetModules();
});

describe('perps comparison deadline', () => {
  it('answers without the venues that miss it', async () => {
    process.env.PERPS_QUOTE_DEADLINE_MS = '1';
    vi.resetModules();
    const { compare, venueIds } = await import('./index.js');
    const t0 = performance.now();
    const out = await compare({ market: 'SOL', side: 'long', usd: 100, leverage: 2 });
    expect(performance.now() - t0).toBeLessThan(1_000);
    expect(out.best).toBeNull();
    expect(out.alternatives.map((a) => a.venue).sort()).toEqual([...venueIds].sort());
    expect(out.alternatives.every((a) => !a.ok)).toBe(true);
    expect(out.alternatives.some((a) => 'error' in a && a.error === 'No live quote within 0.001 s; not compared')).toBe(true);
  }, 60_000);
});
