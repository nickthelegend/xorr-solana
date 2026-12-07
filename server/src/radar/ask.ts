// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Ask Radar (2026-12-05): the XORR agent answers trading questions with CoinGecko data, through tools it calls in the
 * open. Claude Haiku decides which tool to call; each call and its result go back to the screen, so the person sees
 * the figures the answer was built from. The agent can pitch a trade; it cannot place one. Taking the trade is the
 * person's own tap on the ticket, signed by their own wallet.
 *
 * Without ANTHROPIC_API_KEY this answers "Setup required: ANTHROPIC_API_KEY" and nothing else.
 */
import { detail, jupiterQuote, scan } from './radar.js';
import { solanaCoinIndex } from './coingecko.js';
import { simulateBuy } from './simulate.js';
import { trackRecord } from './history.js';

const MODEL = process.env.XORR_ANTHROPIC_MODEL ?? 'claude-haiku-5-5';
const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const MAX_TURNS = 5;

export class SetupRequired extends Error {}

const TOOLS = [
  {
    name: 'radar_scan',
    description:
      "Scan CoinGecko for Solana long-tail tokens moving now: trending searches, the Solana Meme and Solana Ecosystem categories, onchain pool liquidity and buyer/seller flow. Returns ranked rows with a 0-100 score, verdict (take/watch/pass/avoid), plain reasons, risk flags and a pitched size.",
    input_schema: {
      type: 'object',
      properties: {
        sizeUsd: { type: 'number', description: 'Trade size in USD to pitch from (default 25).' },
        limit: { type: 'number', description: 'How many rows (default 8, max 20).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'radar_token',
    description:
      'Everything Radar knows about one Solana token by CoinGecko id, symbol or mint: market data, score, flags, 7-day hourly price, exchanges it trades on, its Solana pools, and a live Jupiter quote for the pitched size.',
    input_schema: {
      type: 'object',
      properties: { token: { type: 'string', description: 'CoinGecko coin id (e.g. "dogwifcoin"), a ticker (e.g. "WIF") or a Solana mint.' }, sizeUsd: { type: 'number' } },
      required: ['token'],
      additionalProperties: false,
    },
  },
  {
    name: 'jupiter_quote',
    description: 'A live Jupiter quote on Solana mainnet: how much of a token a given USDC amount buys right now, with price impact and route. A read; nothing is signed.',
    input_schema: {
      type: 'object',
      properties: { token: { type: 'string', description: 'CoinGecko id, ticker or Solana mint.' }, usd: { type: 'number' } },
      required: ['token', 'usd'],
      additionalProperties: false,
    },
  },
  {
    name: 'jupiter_dry_run',
    description:
      'Build the real Jupiter swap transaction for a USDC buy of a token and simulate it on Solana mainnet (nothing signed or sent): whether it would execute right now, the slot, compute units and programs. Runs as a public USDC-holding wallet.',
    input_schema: {
      type: 'object',
      properties: { token: { type: 'string', description: 'CoinGecko id, ticker or Solana mint.' }, usd: { type: 'number' } },
      required: ['token', 'usd'],
      additionalProperties: false,
    },
  },
  {
    name: 'radar_track_record',
    description:
      "How Radar's past scans did afterwards: each scan's rows graded on CoinGecko's onchain hourly OHLCV 1h, 4h and 24h later (entry and exit from finished candles only). Median move and share up for Radar's #1, Take+Watch, Pass, Avoid and every row, with the data window and how many rows are still waiting.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
] as const;

const SYSTEM = `You are XORR's trading agent, answering with Radar: CoinGecko market, trending and onchain data for Solana long-tail tokens.
Always call a tool before stating any figure, and use only figures the tools returned. Keep answers short: at most four sentences or five bullet lines.
When a token looks good, pitch it in this form: "Take this trade: buy $N of SYMBOL." followed by the two or three strongest reasons and any risk flag.
When it does not, say why in plain words. If asked whether a trade would go through, call jupiter_dry_run and report the result and slot. If asked how Radar has done, call radar_track_record and give the sample sizes and window with the figures; with few graded rows, say the sample is small. You cannot place trades; the person taps Buy on the ticket and signs with their own wallet.
Say "CoinGecko" when you cite market or trending data. Plain text only: no markdown, no asterisks or headings; start list lines with "- ". No emojis.
Earlier answers in the conversation start with the [tool ...] calls they made; their figures came from those calls.`;

type Block = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> };
type Msg = { role: 'user' | 'assistant'; content: string | unknown[] };
export type ToolCall = { name: string; input: Record<string, unknown>; ok: boolean; summary: string };
export type AskAnswer = { answer: string; toolCalls: ToolCall[]; model: string };

/** Resolve a ticker, id or mint to a CoinGecko id with a Solana mint. Tickers prefer the busiest long-tail match in the scan. */
async function resolveToken(token: string): Promise<string> {
  const t = token.trim();
  const index = await solanaCoinIndex();
  if (index.byId.has(t) || index.byMint.has(t)) return t;
  const sym = t.replace(/^\$/, '').toUpperCase();
  const s = await scan({ limit: 50 });
  const hit = s.rows.find((r) => r.symbol === sym);
  if (hit) return hit.coinId;
  throw new Error(`No Solana token "${token}" in CoinGecko's list or today's Radar scan; ask with its CoinGecko id or mint`);
}

async function runTool(name: string, input: Record<string, unknown>): Promise<{ result: unknown; summary: string }> {
  if (name === 'radar_scan') {
    const s = await scan({ sizeUsd: Number(input.sizeUsd) || 25, limit: Math.min(20, Number(input.limit) || 8) });
    const rows = s.rows.map((r) => ({ symbol: r.symbol, coinId: r.coinId, score: r.score, verdict: r.verdict, priceUsd: r.priceUsd, change1hPct: r.change1hPct, change24hPct: r.change24hPct, liquidityUsd: r.liquidityUsd, trendingRank: r.trendingRank, reasons: r.reasons, flags: r.flags.map((f) => f.text), pitch: r.pitch }));
    return { result: { at: s.at, source: s.source.market, rows }, summary: `${rows.length} tokens · top ${rows.slice(0, 3).map((r) => `${r.symbol} ${r.score}`).join(', ')}` };
  }
  if (name === 'radar_token') {
    const d = await detail(await resolveToken(String(input.token)), { sizeUsd: Number(input.sizeUsd) || 25 });
    const { chart, ...rest } = d;
    const first = chart[0]?.[1], last = chart.at(-1)?.[1];
    return {
      result: { ...rest, chart: { points: chart.length, firstUsd: first, lastUsd: last, weekChangePct: first && last ? ((last - first) / first) * 100 : null } },
      summary: `${d.row.symbol} · score ${d.row.score} · ${d.row.verdict}${'error' in d.quote ? '' : ` · Jupiter quote ${d.quote.outUi?.toFixed(2) ?? d.quote.outAmount} for $${d.quote.inUsdc}`}`,
    };
  }
  if (name === 'jupiter_quote') {
    const id = await resolveToken(String(input.token));
    const index = await solanaCoinIndex();
    const usd = Math.max(1, Math.min(10_000, Number(input.usd) || 25));
    const q = await jupiterQuote(index.byId.get(id)!, usd, null);
    return { result: q, summary: `$${usd} USDC → ${q.outAmount} raw units · impact ${q.priceImpactPct?.toFixed(3) ?? '?'}% · ${q.route.join(' → ')}` };
  }
  if (name === 'jupiter_dry_run') {
    const id = await resolveToken(String(input.token));
    const index = await solanaCoinIndex();
    const usd = Math.max(1, Math.min(1_000, Number(input.usd) || 25));
    const sim = await simulateBuy(index.byId.get(id)!, usd);
    const { logsTail, ...result } = sim;
    void logsTail;
    return { result, summary: `${sim.ok ? 'executes' : `fails (${sim.error})`} on mainnet · slot ${sim.slot} · ${sim.unitsConsumed ?? '?'} CU · ${sim.route.join(' → ')}` };
  }
  if (name === 'radar_track_record') {
    const t = await trackRecord();
    const { recent, ...result } = t;
    const best = (['h24', 'h4', 'h1'] as const).find((h) => t.stats[h].all.n > 0);
    return {
      result: { ...result, recent: recent.slice(0, 6) },
      summary: best ? `${t.snapshots} scans · ${best.slice(1)}h: #1 median ${t.stats[best].top.medianPct ?? '—'}% (n ${t.stats[best].top.n}), every row ${t.stats[best].all.medianPct}% (n ${t.stats[best].all.n})` : `${t.snapshots} scans · nothing graded yet`,
    };
  }
  throw new Error(`Unknown tool ${name}`);
}

async function call(messages: Msg[]): Promise<{ content: Block[]; stop_reason: string }> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new SetupRequired('Setup required: ANTHROPIC_API_KEY');
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 700, system: SYSTEM, tools: TOOLS, messages }),
    signal: AbortSignal.timeout(45_000),
  });
  const j = (await res.json().catch(() => ({}))) as { content?: Block[]; stop_reason?: string; error?: { message?: string } };
  if (!res.ok || !j.content) throw new Error(`Claude ${res.status}: ${j.error?.message ?? 'no answer'}`);
  return { content: j.content, stop_reason: j.stop_reason ?? 'end_turn' };
}

export async function ask(question: string, history: { role: 'user' | 'assistant'; text: string }[] = []): Promise<AskAnswer> {
  const messages: Msg[] = [...history.slice(-6).map((h) => ({ role: h.role, content: h.text })), { role: 'user', content: question }];
  const toolCalls: ToolCall[] = [];
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const r = await call(messages);
    const uses = r.content.filter((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
    if (r.stop_reason !== 'tool_use' || !uses.length) {
      const answer = r.content.filter((b): b is Extract<Block, { type: 'text' }> => b.type === 'text').map((b) => b.text).join('\n').trim();
      return { answer: answer || 'No answer.', toolCalls, model: MODEL };
    }
    messages.push({ role: 'assistant', content: r.content });
    const results: unknown[] = [];
    for (const u of uses) {
      try {
        const { result, summary } = await runTool(u.name, u.input);
        toolCalls.push({ name: u.name, input: u.input, ok: true, summary });
        results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(result).slice(0, 24_000) });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        toolCalls.push({ name: u.name, input: u.input, ok: false, summary: msg });
        results.push({ type: 'tool_result', tool_use_id: u.id, content: msg, is_error: true });
      }
    }
    messages.push({ role: 'user', content: results });
  }
  return { answer: 'I ran out of steps before finishing; ask a narrower question.', toolCalls, model: MODEL };
}
