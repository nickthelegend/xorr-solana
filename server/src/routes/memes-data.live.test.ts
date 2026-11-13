/**
 * Meme terminal data routes (`memes-data.ts`) against the real sources: GeckoTerminal for series, token info and
 * trades, the mainnet RPC for top holders, and a real Postgres with `20261113T202334-meme-pool-series.sql` applied.
 * Nothing is mocked; the session is the one the auth middleware would set, as in `crews.live.test.ts`.
 *
 *   cd server && DATABASE_URL=postgres://$USER@localhost:5432/xorr_v2_local XORR_TEST_NO_ENV_FILE=1 \
 *     DOTENV_CONFIG_PATH=/dev/null npx vitest run src/routes/memes-data.live.test.ts
 *
 * GeckoTerminal allows about ten keyless calls a minute per IP; this file makes four or five, and waits a minute out
 * once if a call is refused (a running local server's sweep shares the same budget).
 */
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool, query } from '../db/index.js';
import { authMiddleware } from '../auth/middleware.js';
import { memesDataRoutes } from './memes-data.js';
import { feed } from '../venues/memes/gecko.js';
import { seriesSweep, windowCloses } from '../venues/memes/series.js';

const app = new Hono();
app.use('*', async (c, next) => {
  if (c.req.header('x-test-user')) c.set('user', { userId: 'did:privy:memes-data-live' });
  await next();
});
app.route('/', memesDataRoutes);

const signed = { 'x-test-user': '1' };
const limited = (text: unknown) => /HTTP 429/.test(String(text ?? ''));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** GeckoTerminal's minute limit is per IP and shared with anything else here; a refusal waits the minute out once. */
async function get(path: string, headers: Record<string, string> = signed) {
  for (let attempt = 0; ; attempt += 1) {
    const res = await app.request(path, { headers });
    const body = (await res.json().catch(() => null)) as any;
    if (attempt === 0 && res.status === 502 && limited(body?.error)) {
      await wait(61_000);
      continue;
    }
    return { status: res.status, body };
  }
}

let poolAddress = '';
let mint = '';

beforeAll(async () => {
  const live = await feed('trending');
  expect(live.pools.length).toBeGreaterThan(0);
  // The busiest pool in the trending feed: it has trades and candles in every window.
  const busiest = [...live.pools].sort((a, b) => (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0))[0]!;
  poolAddress = busiest.pool;
  mint = busiest.mint;
  await query(`DELETE FROM meme_pool_series WHERE pool = $1`, [poolAddress]);
}, 30_000);

afterAll(async () => {
  await query(`DELETE FROM meme_pool_series WHERE pool = $1`, [poolAddress]);
  await pool.end();
});

describe('the feed', () => {
  it('carries GeckoTerminal\'s own 5m, 1h, 6h and 24h buys, sells, volume and change on every pool', async () => {
    const live = await feed('trending');
    const p = live.pools.find((x) => x.pool === poolAddress) ?? live.pools[0]!;
    for (const w of ['m5', 'h1', 'h6', 'h24'] as const) {
      const win = p.windows[w];
      expect(win, w).toBeDefined();
      expect(win!.buys).toBeTypeOf('number');
      expect(win!.sells).toBeTypeOf('number');
      expect(win!.volumeUsd).toBeTypeOf('number');
    }
    // A day's trades include the last hour's.
    expect(p.windows.h24!.buys! + p.windows.h24!.sells!).toBeGreaterThanOrEqual(p.windows.h1!.buys! + p.windows.h1!.sells!);
  });
});

describe('GET /memes/sparklines', () => {
  it('needs a session (the real auth middleware answers 401 without one)', async () => {
    const guarded = new Hono();
    guarded.use('*', authMiddleware);
    guarded.route('/', memesDataRoutes);
    const res = await guarded.request(`/memes/sparklines?pools=${poolAddress}`);
    expect(res.status).toBe(401);
  });

  it('refuses no pools, a bad address and an unknown window', async () => {
    expect((await get('/memes/sparklines')).status).toBe(400);
    expect((await get('/memes/sparklines?pools=not-an-address')).status).toBe(400);
    expect((await get(`/memes/sparklines?pools=${poolAddress}&window=m1`)).status).toBe(400);
  });

  it('queues a pool it has no series for, and serves GeckoTerminal\'s closes once the sweep fetched them', async () => {
    const first = await get(`/memes/sparklines?pools=${poolAddress}&window=h6`);
    expect(first.status).toBe(200);
    expect(first.body.pending).toEqual([poolAddress]);
    expect(first.body.series).toEqual({});
    const queued = await query<{ requested_at: Date; closes: unknown }>(
      `SELECT requested_at, closes FROM meme_pool_series WHERE pool = $1`,
      [poolAddress],
    );
    expect(queued).toHaveLength(1);
    expect(queued[0]!.closes).toBeNull();

    // This sweep, or a running server's leader sweeping the same table, fetches it.
    await seriesSweep();
    const read = () =>
      query<{ fetched_at: Date | null; last_error: string | null }>(
        `SELECT fetched_at, last_error FROM meme_pool_series WHERE pool = $1`,
        [poolAddress],
      );
    let stored = await read();
    if (stored[0]!.fetched_at === null) {
      // Refused (429) or no budget left this minute: the sweep waits for the next one, and so does this test.
      await wait(61_000);
      await query(`UPDATE meme_pool_series SET failed_at = NULL WHERE pool = $1`, [poolAddress]);
      await seriesSweep();
      stored = await read();
    }
    expect(stored[0]!.last_error).toBeNull();
    expect(stored[0]!.fetched_at).not.toBeNull();

    const second = await get(`/memes/sparklines?pools=${poolAddress}&window=h6`);
    expect(second.body.pending).toEqual([]);
    const s = second.body.series[poolAddress];
    expect(s.closes.length).toBeGreaterThan(1);
    expect(s.closes.length).toBeLessThanOrEqual(48);
    expect(s.closes.every((c: number) => c > 0)).toBe(true);
    // Six hours, ending now: the first close is no older than the window, the last is recent.
    expect(Date.now() / 1000 - s.from).toBeLessThanOrEqual(6 * 3600 + 60);
    expect(s.to).toBeGreaterThanOrEqual(s.from);

    const day = await get(`/memes/sparklines?pools=${poolAddress}&window=h24`);
    expect(day.body.series[poolAddress].from).toBeLessThanOrEqual(s.from);
  }, 150_000);

  it('thins a window evenly to 48 points and keeps the newest', () => {
    const now = 1_800_000_000;
    const closes = Array.from({ length: 288 }, (_, i) => [now - (287 - i) * 300, i + 1] as [number, number]);
    const w = windowCloses(closes, 'h24', now);
    expect(w).toHaveLength(48);
    expect(w.at(-1)).toEqual(closes.at(-1));
    expect(windowCloses(closes, 'h1', now)).toHaveLength(13);
  });
});

describe('GET /memes/tokens/:mint/info', () => {
  it('answers GeckoTerminal\'s token info: holders, authorities and only https links', async () => {
    const r = await get(`/memes/tokens/${mint}/info`);
    expect(r.status).toBe(200);
    expect(r.body.mint).toBe(mint);
    expect(r.body.source).toBe('GeckoTerminal token info');
    for (const l of r.body.links) expect(l.url).toMatch(/^https:\/\//);
    expect(['revoked', 'active', null]).toContain(r.body.mintAuthority);
    if (r.body.holders) expect(r.body.holders.count === null || r.body.holders.count > 0).toBe(true);
  }, 90_000);

  it('refuses an address that is not one', async () => {
    expect((await get('/memes/tokens/xyz/info')).status).toBe(400);
  });
});

describe('GET /memes/pools/:pool/trades', () => {
  it('lists the latest trades newest first and ranks traders within exactly those trades', async () => {
    const r = await get(`/memes/pools/${poolAddress}/trades`);
    expect(r.status).toBe(200);
    expect(r.body.trades.length).toBeGreaterThan(0);
    const times = r.body.trades.map((t: { at: string }) => Date.parse(t.at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    for (const t of r.body.trades.slice(0, 10)) {
      expect(['buy', 'sell']).toContain(t.side);
      expect(t.tx.length).toBeGreaterThan(60);
    }
    const counted = r.body.topTraders.reduce((a: number, t: { buys: number; sells: number }) => a + t.buys + t.sells, 0);
    expect(counted).toBeLessThanOrEqual(r.body.window.trades);
    expect(r.body.window.trades).toBeLessThanOrEqual(300);
  }, 90_000);
});

describe('GET /memes/tokens/:mint/holders', () => {
  it('lists the largest accounts from the chain, or says the RPC refused the call', async () => {
    const r = await get(`/memes/tokens/${mint}/holders`);
    if (r.status === 200) {
      expect(r.body.holders.length).toBeGreaterThan(0);
      expect(r.body.source).toBe('Solana RPC getTokenLargestAccounts');
    } else {
      // The public mainnet endpoint limits this method; the refusal names it and what fixes it.
      expect(r.status).toBe(409);
      expect(r.body.error).toMatch(/getTokenLargestAccounts.*MEMES_RPC/);
    }
  }, 30_000);
});
