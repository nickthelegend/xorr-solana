/**
 * The signed-in person's own records (2026-11-13): their trade history, their watchlist, and the counts the Home
 * checklist completes from. Every path needs a session; every read is scoped to the caller's own user and wallet.
 *
 * Kept apart from `trade.ts` on purpose: that router answers every failure as "Trade unavailable", which is the right
 * sentence for an order and the wrong one for a history that could not be read.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import { one, tx } from '../db/index.js';
import { query } from '../db/index.js';
import { requireUser } from '../auth/middleware.js';
import { currentWallet, requireWallet } from './wallet-context.js';
import { countFills, fillsToCsv, getFill, listFills } from '../trade/fills.js';

export const meRoutes = new Hono();

/**
 * The wallet's own trades, newest first: every order this app sent that the chain confirmed, with what it filled at.
 * `before` pages back by landing time. Read for the signed-in wallet whatever cluster it is on, so a history stays
 * readable on a wallet that cannot trade.
 */
meRoutes.get('/trade/fills', async (c) => {
  const owner = (await requireWallet(c)).address;
  const limit = z.coerce.number().int().min(1).max(200).default(100).parse(c.req.query('limit') ?? undefined);
  const before = z.string().datetime().optional().parse(c.req.query('before') ?? undefined);
  return c.json({ fills: await listFills(owner, limit, before) });
});

/** The same history as a spreadsheet, for an accountant or a tax tool: one row per fill, every figure as booked. */
meRoutes.get('/trade/fills.csv', async (c) => {
  const owner = (await requireWallet(c)).address;
  return c.body(fillsToCsv(await listFills(owner, 5000)), 200, {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': 'attachment; filename="xorr-trades.csv"',
  });
});

meRoutes.get('/trade/fills/:signature', async (c) => {
  const owner = (await requireWallet(c)).address;
  const signature = z
    .string()
    .regex(/^[1-9A-HJ-NP-Za-km-z]{64,90}$/)
    .parse(c.req.param('signature'));
  const fill = await getFill(owner, signature);
  return fill ? c.json(fill) : c.json({ error: 'not_found', detail: 'No trade with that signature in this wallet.' }, 404);
});

/**
 * What the getting-started checklist completes from, counted where each fact lives: trades this app booked, calls
 * copied in a crew (a copy is a trade from the member's own wallet), crews joined, devices that can receive a push, and
 * price alerts set. Funding and the agent's limits are read from the chain by the app, not here.
 */
meRoutes.get('/me/checklist', async (c) => {
  const { userId } = requireUser(c);
  const wallet = await currentWallet(c);
  const row = await one<{ crews: number; copies: number; devices: number; alerts: number }>(
    `SELECT (SELECT count(*) FROM crew_members WHERE user_id = $1)::int AS crews,
            (SELECT count(*) FROM crew_copies WHERE user_id = $1)::int AS copies,
            (SELECT count(*) FROM devices WHERE wallet_id = $2)::int AS devices,
            (SELECT count(*) FROM alerts WHERE wallet_id = $2 AND enabled)::int AS alerts`,
    [userId, wallet?.id ?? null],
  );
  return c.json({
    hasWallet: Boolean(wallet),
    trades: wallet ? await countFills(wallet.address) : 0,
    copies: row?.copies ?? 0,
    crews: row?.crews ?? 0,
    devices: row?.devices ?? 0,
    alerts: row?.alerts ?? 0,
  });
});

/* ------------------------------------------------------------------ watchlist */

export const MAX_WATCHLIST = 60;

const WatchItem = z
  .object({
    kind: z.enum(['stocks', 'memes', 'perps']),
    market: z.string().trim().min(1).max(150),
    venue: z.string().trim().min(1).max(40),
    name: z.string().trim().min(1).max(80),
  })
  .strict();

type WatchRow = { kind: 'stocks' | 'memes' | 'perps'; market: string; venue: string; name: string };

async function readWatchlist(userId: string) {
  const rows = await query<WatchRow>(
    `SELECT kind, market, venue, name FROM watchlist_items WHERE user_id = $1 ORDER BY position, added_at`,
    [userId],
  );
  return rows.map((r) => ({ kind: r.kind, market: r.market, venue: r.venue, name: r.name }));
}

/** The markets this person starred, in their order. The same list on every device they sign in on. */
meRoutes.get('/watchlist/items', async (c) => {
  const { userId } = requireUser(c);
  return c.json({ items: await readWatchlist(userId) });
});

/**
 * Save the whole list, in order. Whole rather than a moved pair, so the server never holds an order the client did
 * not send; in one transaction, so a failed write leaves the old list rather than none. The first copy of a market
 * keeps its place.
 */
meRoutes.put('/watchlist/items', async (c) => {
  const { userId } = requireUser(c);
  const body = z
    .object({ items: z.array(WatchItem).max(MAX_WATCHLIST) })
    .strict()
    .parse(await c.req.json());
  const seen = new Set<string>();
  const items = body.items.filter((i) => {
    const k = `${i.kind}:${i.market}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  await tx(async (client) => {
    /*
     * One save per person at a time. Two saves at once (two devices, two quick taps on arrange) each deleted the list
     * and inserted their own; the second's insert met the first's committed rows on the primary key and failed. Held to
     * the end of the transaction, so the later save simply replaces the earlier one.
     */
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('watchlist_items'), hashtext($1))`, [userId]);
    await client.query(`DELETE FROM watchlist_items WHERE user_id = $1`, [userId]);
    for (const [position, i] of items.entries()) {
      await client.query(
        `INSERT INTO watchlist_items (user_id, kind, market, venue, name, position) VALUES ($1,$2,$3,$4,$5,$6)`,
        [userId, i.kind, i.market, i.venue, i.name, position],
      );
    }
  });
  return c.json({ items: await readWatchlist(userId) });
});
