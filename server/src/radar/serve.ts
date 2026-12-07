// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Radar on its own (2026-12-05): the same `/market/radar*` routes the executor mounts, without the executor's database,
 * chain or sessions, so the feature can be run and judged from a clean checkout:
 *
 *   cd server && npx tsx src/radar/serve.ts            # http://localhost:8798/market/radar
 *   COINGECKO_API_KEY=… COINGECKO_PLAN=demo|pro         # optional; keyless works at CoinGecko's public rate limit
 *   ANTHROPIC_API_KEY=…                                # optional; Ask Radar answers "Setup required" without it
 *
 * Point the web app at it with NEXT_PUBLIC_API_URL=http://localhost:8798.
 */
import 'dotenv/config';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { radarRoutes } from './routes.js';
import { radarSource } from './coingecko.js';
import { warmPayers } from './simulate.js';
import { startRecorder } from './history.js';
import { startTelegram } from './telegram.js';
import { scan } from './radar.js';

const app = new Hono();
app.use('*', cors({ origin: (o) => o ?? '*', allowMethods: ['GET', 'POST', 'OPTIONS'] }));
app.get('/health', (c) => c.json({ ok: true, radar: radarSource(), ask: Boolean(process.env.ANTHROPIC_API_KEY) }));
app.route('/', radarRoutes);
app.notFound((c) => c.json({ error: `Radar-only server: ${c.req.path} is served by the full XORR executor` }, 404));

const port = Number(process.env.PORT ?? 8798);
serve({ fetch: app.fetch, port });
if (process.env.RADAR_WARM_PAYERS !== '0') warmPayers();
if (process.env.RADAR_RECORD !== '0') startRecorder(() => scan({ sizeUsd: 25, limit: 20 }));
startTelegram();
console.log(`Radar on http://localhost:${port} · ${radarSource().market} · ${radarSource().onchain} · Ask Radar ${process.env.ANTHROPIC_API_KEY ? 'on' : 'needs ANTHROPIC_API_KEY'}`);
