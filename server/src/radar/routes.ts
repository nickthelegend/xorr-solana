// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Radar's HTTP surface (2026-12-05). Public market reads, like the rest of `/market/*`: no user data, no wallet.
 *
 *   GET  /market/radar?size=25&limit=20   the ranked scan (radar.ts)
 *   GET  /market/radar/:token?size=25     one token by CoinGecko id or Solana mint, with a live Jupiter quote
 *   POST /market/radar/ask {question, history?}   the agent answering with Radar's tools (ask.ts), 8 per 10 minutes per caller
 *   POST /market/radar/:token/simulate {size}     the pitched buy as a real Jupiter transaction, simulated on mainnet (simulate.ts)
 *   GET  /market/radar/track-record               how past scans did afterwards, on CoinGecko onchain OHLCV (history.ts)
 *   POST /market/radar/watch {items}              a saved watchlist checked against CoinGecko, with the alerts that fire (alerts.ts)
 *   GET  /market/radar/alerts/telegram            whether Telegram alerts are set up here (telegram.ts)
 *   POST /market/radar/alerts/telegram {code, items}   link a watchlist to a Telegram chat; "Setup required" without a bot
 *
 * Errors are CoinGecko's or Jupiter's own words with their status; a missing key says "Setup required".
 */
import { Hono } from 'hono';
import { z, ZodError } from 'zod';
import { CoinGeckoError } from './coingecko.js';
import { detail, scan } from './radar.js';
import { ask, SetupRequired } from './ask.js';
import { simulateBuy } from './simulate.js';
import { solanaCoinIndex } from './coingecko.js';
import { trackRecord } from './history.js';
import { ALERT_RULES, checkWatchlist, type AlertRule } from './alerts.js';
import { linkWatchlist, telegramStatus, TelegramSetupRequired } from './telegram.js';

export const radarRoutes = new Hono();

radarRoutes.onError((e, c) => {
  if (e instanceof ZodError) return c.json({ error: 'Invalid Radar request', detail: e.issues[0]?.message ?? null }, 400);
  if (e instanceof SetupRequired) return c.json({ error: e.message }, 503);
  if (e instanceof TelegramSetupRequired) return c.json({ error: e.message }, 503);
  if (e instanceof CoinGeckoError) return c.json({ error: e.message.replace(/https?:\/\/\S+/g, '').trim() }, e.status);
  return c.json({ error: e instanceof Error ? e.message.replace(/https?:\/\/\S+/g, '').trim() : 'Radar failed' }, 502);
});

const size = z.coerce.number().min(1).max(10_000).default(25);

radarRoutes.get('/market/radar', async (c) => {
  const q = z.object({ size, limit: z.coerce.number().int().min(1).max(50).default(20) }).parse(c.req.query());
  c.header('cache-control', 'public, max-age=30');
  return c.json(await scan({ sizeUsd: q.size, limit: q.limit }));
});

radarRoutes.get('/market/radar/track-record', async (c) => {
  c.header('cache-control', 'public, max-age=300');
  return c.json(await trackRecord());
});

const mintSchema = z.string().min(32).max(44).regex(/^[1-9A-HJ-NP-Za-km-z]+$/);
const watchItems = z
  .array(z.object({ mint: mintSchema, liquidityAtSave: z.number().positive().nullable().optional(), rules: z.array(z.enum(ALERT_RULES as [AlertRule, ...AlertRule[]])).optional() }))
  .max(20);

radarRoutes.post('/market/radar/watch', async (c) => {
  const body = z.object({ items: watchItems }).parse(await c.req.json().catch(() => ({})));
  return c.json(await checkWatchlist(body.items));
});

radarRoutes.get('/market/radar/alerts/telegram', async (c) => c.json(await telegramStatus()));

radarRoutes.post('/market/radar/alerts/telegram', async (c) => {
  const body = z.object({ code: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/), items: watchItems.min(1) }).parse(await c.req.json().catch(() => ({})));
  return c.json(await linkWatchlist(body.code, body.items));
});

radarRoutes.get('/market/radar/:token', async (c) => {
  const token = z.string().min(2).max(64).regex(/^[A-Za-z0-9._-]+$/).parse(c.req.param('token'));
  const q = z.object({ size }).parse(c.req.query());
  c.header('cache-control', 'public, max-age=30');
  return c.json(await detail(token, { sizeUsd: q.size }));
});

const asked = new Map<string, number[]>();
const ASK_WINDOW_MS = 10 * 60_000;
const ASK_MAX = Number(process.env.RADAR_ASK_MAX ?? 8);
const simulated = new Map<string, number[]>();
const ASK_DAILY = Number(process.env.RADAR_ASK_DAILY_MAX ?? 300);
const SIM_DAILY = Number(process.env.RADAR_SIM_DAILY_MAX ?? 1_000);
const daily = { day: '', ask: 0, sim: 0 };

/** The caller for rate limits: the proxy's X-Real-IP when hosted (Traefik sets it), else the first X-Forwarded-For hop. */
function caller(realIp?: string, forwarded?: string): string {
  return realIp?.trim() || forwarded?.split(',')[0]?.trim() || 'local';
}

/** A whole-server cap per UTC day, so a hosted demo has a bounded bill; false when today's budget is spent. */
function dailyBudget(kind: 'ask' | 'sim'): boolean {
  const day = new Date().toISOString().slice(0, 10);
  if (daily.day !== day) Object.assign(daily, { day, ask: 0, sim: 0 });
  if (daily[kind] >= (kind === 'ask' ? ASK_DAILY : SIM_DAILY)) return false;
  daily[kind] += 1;
  return true;
}

/** Per-caller budget over ten minutes; null when allowed, else the seconds to wait. */
function spend(book: Map<string, number[]>, who: string, max: number): number | null {
  const now = Date.now();
  const recent = (book.get(who) ?? []).filter((t) => now - t < ASK_WINDOW_MS);
  if (recent.length >= max) return Math.ceil((recent[0]! + ASK_WINDOW_MS - now) / 1000);
  book.set(who, [...recent, now]);
  if (book.size > 5_000) for (const [k, v] of book) if (!v.some((t) => now - t < ASK_WINDOW_MS)) book.delete(k);
  return null;
}

radarRoutes.post('/market/radar/:token/simulate', async (c) => {
  const token = z.string().min(2).max(64).regex(/^[A-Za-z0-9._-]+$/).parse(c.req.param('token'));
  const body = z.object({ size }).parse(await c.req.json().catch(() => ({})));
  const who = caller(c.req.header('x-real-ip'), c.req.header('x-forwarded-for'));
  const wait = spend(simulated, who, 20);
  if (wait != null) {
    c.header('retry-after', String(wait));
    return c.json({ error: 'Radar simulates 20 trades per 10 minutes per visitor; try again shortly' }, 429);
  }
  if (!dailyBudget('sim')) return c.json({ error: "Radar's dry-runs for today are used up; they reset at 00:00 UTC" }, 429);
  const index = await solanaCoinIndex();
  const mint = index.byId.get(token) ?? (index.byMint.has(token) ? token : null);
  if (!mint) throw new CoinGeckoError(`CoinGecko lists no Solana token for ${token}`, 404);
  return c.json(await simulateBuy(mint, body.size));
});

radarRoutes.post('/market/radar/ask', async (c) => {
  const body = z
    .object({
      question: z.string().trim().min(2).max(500),
      history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(2_000) })).max(12).default([]),
    })
    .parse(await c.req.json().catch(() => ({})));
  const who = caller(c.req.header('x-real-ip'), c.req.header('x-forwarded-for'));
  const now = Date.now();
  const recent = (asked.get(who) ?? []).filter((t) => now - t < ASK_WINDOW_MS);
  if (recent.length >= ASK_MAX) {
    c.header('retry-after', String(Math.ceil((recent[0]! + ASK_WINDOW_MS - now) / 1000)));
    return c.json({ error: `Radar answers ${ASK_MAX} questions per 10 minutes per visitor; try again shortly` }, 429);
  }
  asked.set(who, [...recent, now]);
  if (asked.size > 5_000) for (const [k, v] of asked) if (!v.some((t) => now - t < ASK_WINDOW_MS)) asked.delete(k);
  if (!dailyBudget('ask')) return c.json({ error: "Ask Radar's questions for today are used up; they reset at 00:00 UTC" }, 429);
  return c.json(await ask(body.question, body.history));
});
