// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Radar against the real CoinGecko API, GeckoTerminal/CoinGecko onchain data and Jupiter's live quote. No mocks.
 * Run: LIVE=1 npx vitest run src/radar/radar.live.test.ts  (add ANTHROPIC_API_KEY for the Ask Radar case).
 * Writes the scan it saw to docs/proof/radar-scan.json at the repo root.
 */
import { describe, expect, it } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { radarRoutes } from './routes.js';
import type { RadarDetail, RadarScan } from './radar.js';

const live = process.env.LIVE === '1' ? describe : describe.skip;
const root = fileURLToPath(new URL('../../../', import.meta.url));

live('Radar on live CoinGecko data', () => {
  let s: RadarScan;

  it('scans Solana long-tail tokens from CoinGecko trending, categories and onchain pools', async () => {
    const res = await radarRoutes.request('/market/radar?size=25&limit=20');
    expect(res.status).toBe(200);
    s = (await res.json()) as RadarScan;
    expect(s.source.attribution).toBe('Data provided by CoinGecko');
    expect(s.counts.trending).toBeGreaterThan(0);
    expect(s.counts.categoryCoins).toBeGreaterThan(50);
    expect(s.counts.withPools).toBeGreaterThan(5);
    expect(s.rows.length).toBeGreaterThan(5);
    for (const r of s.rows) {
      expect(r.mint).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
      expect(r.marketCapRank == null || r.marketCapRank > 50).toBe(true);
      expect(['take', 'watch', 'pass', 'avoid']).toContain(r.verdict);
      expect(r.pitch.line.length).toBeGreaterThan(10);
    }
    const sorted = s.rows.map((r) => r.score);
    expect(sorted).toEqual([...sorted].sort((a, b) => b - a));
    await mkdir(`${root}docs/proof`, { recursive: true });
    await writeFile(`${root}docs/proof/radar-scan.json`, JSON.stringify(s, null, 2) + '\n');
  }, 120_000);

  it('opens the top token with its chart, exchanges, pools and a live Jupiter quote', async () => {
    const top = s.rows.find((r) => r.liquidityUsd != null && r.liquidityUsd > 100_000) ?? s.rows[0]!;
    const open = async () => {
      const res = await radarRoutes.request(`/market/radar/${top.mint}?size=25`);
      expect(res.status).toBe(200);
      return (await res.json()) as RadarDetail;
    };
    let d = await open();
    // The keyless tier allows only a few calls a minute: a part it refused comes back named in notes. Wait out the
    // window once and ask again, so the proof shows the whole token, not the fallback.
    if (d.notes.length) {
      expect(d.notes.join(' ')).toMatch(/CoinGecko/);
      await new Promise((r) => setTimeout(r, 65_000));
      d = await open();
    }
    expect(d.notes).toEqual([]);
    expect(d.row.coinId).toBe(top.coinId);
    expect(d.chart.length).toBeGreaterThan(100);
    expect(d.venues.length).toBeGreaterThan(0);
    expect(d.pools.length).toBeGreaterThan(0);
    if ('error' in d.quote) throw new Error(`Jupiter quote failed: ${d.quote.error}`);
    expect(BigInt(d.quote.outAmount) > 0n).toBe(true);
    expect(d.quote.route.length).toBeGreaterThan(0);
    await writeFile(`${root}docs/proof/radar-token.json`, JSON.stringify({ ...d, chart: { points: d.chart.length, first: d.chart[0], last: d.chart.at(-1) } }, null, 2) + '\n');
  }, 240_000);

  it('runs the pitched buy as a real Jupiter transaction in a mainnet simulation', async () => {
    const top = s.rows.find((r) => r.liquidityUsd != null && r.liquidityUsd > 100_000) ?? s.rows[0]!;
    const res = await radarRoutes.request(`/market/radar/${top.mint}/simulate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ size: 25 }) });
    expect(res.status).toBe(200);
    const sim = (await res.json()) as { ok: boolean; error: string | null; slot: number; unitsConsumed: number | null; programs: string[]; txSha256: string; wallet: string };
    expect(sim.error).toBeNull();
    expect(sim.ok).toBe(true);
    expect(sim.slot).toBeGreaterThan(0);
    expect(sim.programs).toContain('Jupiter v6');
    expect(sim.txSha256).toMatch(/^[0-9a-f]{64}$/);
    await writeFile(`${root}docs/proof/radar-simulation.json`, JSON.stringify({ symbol: top.symbol, mint: top.mint, ...sim }, null, 2) + '\n');
  }, 120_000);

  it('checks a watchlist against CoinGecko and names the alerts that fire', async () => {
    const picks = s.rows.filter((r) => r.liquidityUsd != null).slice(0, 3);
    // A baseline twice today's liquidity: the liquidity rule must fire for each, read from CoinGecko's onchain data.
    const items = picks.map((r) => ({ mint: r.mint, liquidityAtSave: r.liquidityUsd! * 2 }));
    const res = await radarRoutes.request('/market/radar/watch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }) });
    expect(res.status).toBe(200);
    const w = (await res.json()) as { items: { mint: string; symbol: string; priceUsd: number | null; liquidityUsd: number | null; athUsd: number | null; alerts: { rule: string }[] }[] };
    expect(w.items.map((i) => i.mint)).toEqual(picks.map((r) => r.mint));
    for (const i of w.items) {
      expect(i.priceUsd).toBeGreaterThan(0);
      expect(i.liquidityUsd).toBeGreaterThan(0);
      expect(i.athUsd).toBeGreaterThan(0);
      expect(i.alerts.map((a) => a.rule)).toContain('liquidity');
    }
    await writeFile(`${root}docs/proof/radar-watch.json`, JSON.stringify({ request: items, ...w }, null, 2) + '\n');
  }, 120_000);

  it('grades past scans on CoinGecko onchain OHLCV, out of sample', async () => {
    const res = await radarRoutes.request('/market/radar/track-record');
    expect(res.status).toBe(200);
    const t = (await res.json()) as { snapshots: number; window: { from: string }; stats: Record<string, { all: { n: number; medianPct: number | null } }>; recent: { entry: number }[] };
    expect(t.snapshots).toBeGreaterThanOrEqual(3);
    expect(t.window.from).toBe('2026-12-07T10:23:32.710Z');
    expect(t.stats.h1!.all.n).toBeGreaterThan(20);
    expect(t.recent.every((g) => g.entry > 0)).toBe(true);
    await writeFile(`${root}docs/proof/radar-track-record.json`, JSON.stringify(t, null, 2) + '\n');
  }, 600_000);

  it('says Setup required for Telegram alerts when the server has no bot', async () => {
    if (process.env.TELEGRAM_BOT_TOKEN) return;
    const res = await radarRoutes.request('/market/radar/alerts/telegram', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'abcdefghijklmnop', items: [{ mint: s.rows[0]!.mint }] }) });
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: string }).error).toMatch(/^Setup required: TELEGRAM_BOT_TOKEN/);
  }, 30_000);

  it('refuses an unknown token in CoinGecko\'s words', async () => {
    const res = await radarRoutes.request('/market/radar/So11111111111111111111111111111111111111113');
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: string }).error).toMatch(/CoinGecko lists no Solana token/);
  }, 60_000);

  (process.env.ANTHROPIC_API_KEY ? it : it.skip)('answers a question by calling Radar tools in the open', async () => {
    const res = await radarRoutes.request('/market/radar/ask', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: 'What is the best long-tail Solana trade right now for $25?' }),
    });
    expect(res.status).toBe(200);
    const a = (await res.json()) as { answer: string; toolCalls: { name: string; ok: boolean }[] };
    expect(a.toolCalls.length).toBeGreaterThan(0);
    expect(a.toolCalls.every((t) => t.ok)).toBe(true);
    expect(a.answer).toMatch(/CoinGecko|Take this trade|Avoid|Watch|Pass/);
    await writeFile(`${root}docs/proof/radar-ask.json`, JSON.stringify(a, null, 2) + '\n');
  }, 180_000);
});
