/**
 * Meme market data for the web terminal (2026-11-14), beside `routes/memes.ts` rather than in it:
 *
 *   GET /memes/sparklines?pools=a,b&window=h1|h6|h24  stored 5-minute closes per pool (`venues/memes/series.ts`)
 *   GET /memes/tokens/:mint/info                      links, holders, developer, authorities (GeckoTerminal)
 *   GET /memes/tokens/:mint/holders                   the 20 largest token accounts and owners (Solana RPC)
 *   GET /memes/pools/:pool/trades                     the last trades and the busiest traders in them (GeckoTerminal)
 *
 * Each behind a session: they spend a small shared upstream budget, and the sparkline route queues work for the
 * scheduler. Errors are said in the source's words, as `routes/memes.ts` says them.
 */
import { Hono } from 'hono';
import { z, ZodError } from 'zod';
import { MemeError, mintKey } from '../venues/memes/shared.js';
import { SERIES_WINDOWS, requestSeries, MAX_POOLS, type SeriesWindow } from '../venues/memes/series.js';
import { poolTrades, tokenInfo, topHolders } from '../venues/memes/token-data.js';

export const memesDataRoutes = new Hono();

const key = z.string().max(44).refine((s) => {
  try {
    mintKey(s);
    return true;
  } catch {
    return false;
  }
}, 'Invalid Solana address');

memesDataRoutes.onError((e, c) => {
  if (e instanceof ZodError) return c.json({ error: 'Invalid memes request', detail: e.issues[0]?.message ?? null }, 400);
  if (e instanceof MemeError) return c.json({ error: e.message }, e.status);
  return c.json({ error: 'Live memes data unavailable; try again shortly' }, 502);
});

memesDataRoutes.get('/memes/sparklines', async (c) => {
  const q = z
    .object({
      pools: z
        .string()
        .min(1)
        .transform((s) => s.split(',').map((p) => p.trim()).filter(Boolean))
        .pipe(z.array(key).min(1).max(MAX_POOLS)),
      window: z.enum(Object.keys(SERIES_WINDOWS) as [SeriesWindow, ...SeriesWindow[]]).default('h24'),
    })
    .parse(c.req.query());
  return c.json(await requestSeries(q.pools, q.window));
});

memesDataRoutes.get('/memes/tokens/:mint/info', async (c) => c.json(await tokenInfo(key.parse(c.req.param('mint')))));

memesDataRoutes.get('/memes/tokens/:mint/holders', async (c) =>
  c.json(await topHolders(key.parse(c.req.param('mint')))),
);

memesDataRoutes.get('/memes/pools/:pool/trades', async (c) => c.json(await poolTrades(key.parse(c.req.param('pool')))));
