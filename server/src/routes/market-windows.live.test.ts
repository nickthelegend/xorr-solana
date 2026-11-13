/**
 * `GET /market/windows` against its real sources: CoinGecko's 1-day OHLC for a perp major's spot reference, and the
 * executor's own recorded Jupiter prices in Postgres for an xStock (read only: that series feeds the agents too).
 *
 *   cd server && DATABASE_URL=postgres://$USER@localhost:5432/xorr_v2_local XORR_TEST_NO_ENV_FILE=1 \
 *     DOTENV_CONFIG_PATH=/dev/null XORR_CHAIN=solana-localnet npx vitest run src/routes/market-windows.live.test.ts
 */
import { Hono } from 'hono';
import { afterAll, describe, expect, it } from 'vitest';
import { pool, query } from '../db/index.js';
import { marketWindowRoutes, windowChanges } from './market-windows.js';

const app = new Hono();
app.route('/', marketWindowRoutes);
const get = async (path: string) => {
  const res = await app.request(path);
  return { status: res.status, body: (await res.json()) as any };
};

/** A synthetic symbol nothing else uses, so the readings written here are this file's alone. */
const run = Date.now();

describe('windowChanges', () => {
  const at = (minAgo: number, usd: number) => ({ at: run - minAgo * 60_000, usd });
  it('measures each window from the newest point at least that old, and says the span', () => {
    const c = windowChanges([at(24 * 60, 100), at(6 * 60, 110), at(60, 120), at(5, 125), at(0, 150)]);
    expect(c.h24!.pct).toBeCloseTo(50);
    expect(c.h6!.pct).toBeCloseTo((150 / 110 - 1) * 100);
    expect(c.h1!.pct).toBeCloseTo(25);
    expect(c.m5!.pct).toBeCloseTo(20);
    expect(c.m5!.spanMs).toBe(5 * 60_000);
  });
  it('gives no change for a window the series does not reach back to, rather than a shorter one', () => {
    const c = windowChanges([at(65, 100), at(30, 105), at(0, 110)]);
    expect(c.h6).toBeNull();
    expect(c.h24).toBeNull();
    expect(c.m5).toBeNull();
    expect(c.h1!.spanMs).toBe(65 * 60_000);
    // An hour measured over 90 minutes is not an hour: past a quarter of the window, no change is given.
    expect(windowChanges([at(90, 100), at(0, 110)]).h1).toBeNull();
  });
  it('refuses an anchor far beyond the window: 30-minute candles cannot give a 5-minute change', () => {
    const c = windowChanges([at(60, 100), at(30, 101), at(0, 102)]);
    expect(c.m5).toBeNull();
    expect(c.h1).not.toBeNull();
  });
});

describe('GET /market/windows', () => {
  it('asks for symbols', async () => {
    expect((await get('/market/windows')).status).toBe(400);
  });

  it('answers a perp major from CoinGecko 30-minute candles: 1h and 6h changes, no 5-minute one', async () => {
    const r = await get('/market/windows?symbols=SOL');
    expect(r.status).toBe(200);
    if (r.body.unavailable.SOL) {
      // CoinGecko's public tier limits by IP; the refusal is named rather than turned into a number.
      expect(r.body.unavailable.SOL).toMatch(/429|rate|unavailable|timed out|limit|still being fetched/i);
      return;
    }
    const sol = r.body.windows.SOL;
    expect(sol.source).toMatch(/CoinGecko/);
    expect(sol.points.length).toBeGreaterThan(10);
    expect(sol.points.length).toBeLessThanOrEqual(48);
    expect(sol.change.m5).toBeNull();
    expect(sol.change.h1.spanMs).toBeGreaterThanOrEqual(3_600_000);
    expect(Number.isFinite(sol.change.h6.pct)).toBe(true);
  }, 30_000);

  describe('an xStock, from the executor\'s recorded prices', () => {
    afterAll(async () => {
      await pool.end();
    });

    it('reports only the windows its real readings reach, each with the span it was measured over', async () => {
      const [{ n } = { n: 0 }] = await query<{ n: number }>(
        `SELECT count(*)::int AS n FROM price_observations WHERE symbol = 'NVDAx' AND at > now() - interval '25 hours'`,
      );
      const r = await get('/market/windows?symbols=NVDAx,NOPE');
      expect(r.status).toBe(200);
      expect(r.body.unavailable.NOPE).toBe('No series for this symbol');
      const x = r.body.windows.NVDAx;
      expect(x.source).toBe('XORR-recorded Jupiter prices');
      expect(x.points.length).toBe(Math.min(n, 48));
      for (const [, usd] of x.points) expect(usd).toBeGreaterThan(0);
      const bounds = { m5: [5, 7.5], h1: [60, 75], h6: [360, 450], h24: [23 * 60, 30 * 60] } as const;
      for (const [w, [lo, hi]] of Object.entries(bounds)) {
        const c = x.change[w];
        if (c === null) continue;
        expect(c.spanMs / 60_000, w).toBeGreaterThanOrEqual(lo);
        expect(c.spanMs / 60_000, w).toBeLessThanOrEqual(hi);
      }
    });
  });
});
