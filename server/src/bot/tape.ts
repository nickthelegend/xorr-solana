/**
 * What the chat agent can see of today's market, and which of the names it says the app can open (2026-11-13).
 *
 * The voice gate forbids figures, so an answer like "GOOGLx is rising" left the person to go and find the price. The
 * reply now carries `mentions`: every instrument it named that the app lists right now, so the client can put the live
 * quote under the sentence. The figures come from the same feeds the Trade tab reads, never from the model.
 *
 * Names only go into the prompt. Every source is raced against a short deadline; a slow feed costs that list, never
 * the answer.
 */
import { xStockCatalog } from '../venues/xstocks-catalog.js';
import { feed as memeFeed } from '../venues/memes/gecko.js';

export type Mention = {
  symbol: string;
  kind: 'stocks' | 'perps' | 'memes';
  /** What the app's asset page is keyed by: the stock symbol or the meme's mint. A perp's base; the app resolves its market. */
  market: string;
  venue: string;
  image?: string | null;
};

/** The perps majors the app lists first. Bare tickers, as people say them. */
export const PERP_MAJORS = ['SOL', 'BTC', 'ETH', 'HYPE'] as const;

const DEADLINE_MS = 2_500;

function withDeadline<T>(p: Promise<T>): Promise<T | undefined> {
  return Promise.race([
    p.catch(() => undefined),
    new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), DEADLINE_MS)),
  ]);
}

export type Tape = {
  /** One paragraph for the prompt, names only. Empty when every feed was slow. */
  prompt: string;
  /** Everything the reply may name that the app can open. */
  known: Mention[];
};

export async function marketTape(): Promise<Tape> {
  const [stocks, memes] = await Promise.all([withDeadline(xStockCatalog()), withDeadline(memeFeed('trending'))]);
  // Perps first: a meme sharing a major's ticker is far less likely to be what the reply meant.
  const known: Mention[] = PERP_MAJORS.map((m) => ({ symbol: m, kind: 'perps' as const, market: m, venue: 'best' }));
  const lines: string[] = [];

  if (stocks?.length) {
    const moved = stocks
      .filter((r): r is typeof r & { change24hPct: number } => r.change24hPct !== null)
      .sort((a, b) => b.change24hPct - a.change24hPct);
    const up = moved.filter((r) => r.change24hPct > 0).slice(0, 3).map((r) => r.symbol);
    const down = moved.filter((r) => r.change24hPct < 0).slice(-3).reverse().map((r) => r.symbol);
    lines.push(
      `Tokenized stocks: ${up.length ? `rising most, ${up.join(', ')}` : 'nothing is rising'}; ${down.length ? `falling most, ${down.join(', ')}` : 'nothing is falling'}.`,
    );
    for (const r of stocks) known.push({ symbol: r.symbol, kind: 'stocks', market: r.symbol, venue: 'jupiter' });
  }

  const pools = memes?.pools ?? [];
  if (pools.length) {
    const hot = pools.slice(0, 5).map((p) => p.symbol);
    lines.push(`Memecoins trending on Solana right now: ${hot.join(', ')}.`);
    for (const p of pools.slice(0, 20)) {
      known.push({ symbol: p.symbol, kind: 'memes', market: p.mint, venue: 'jupiter', image: p.imageUrl ?? null });
    }
  }

  lines.push(`Perpetuals the app lists first: ${PERP_MAJORS.join(', ')}.`);

  return { prompt: lines.length ? ` Today, from the live feeds: ${lines.join(' ')}` : '', known };
}

/**
 * The instruments a reply names, in the order it names them, at most four.
 *
 * Matched as whole words and case-sensitively for short tickers, so "sol" in "solid" or "ETH" in "method" never
 * counts. A meme and a perp can share a ticker; `known` lists the perps first, so a
 * major is read as the perp.
 */
export function mentionsIn(text: string, known: readonly Mention[]): Mention[] {
  const found: { at: number; m: Mention }[] = [];
  const seen = new Set<string>();
  for (const m of known) {
    if (seen.has(m.symbol)) continue;
    if (m.symbol.length < 2) continue;
    const escaped = m.symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^A-Za-z0-9$])\\$?${escaped}(?![A-Za-z0-9])`);
    const hit = re.exec(text);
    if (!hit) continue;
    seen.add(m.symbol);
    found.push({ at: hit.index, m });
  }
  return found.sort((a, b) => a.at - b.at).slice(0, 4).map((f) => f.m);
}
