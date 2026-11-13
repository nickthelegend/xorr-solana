/**
 * What the market terminal shows about a meme beyond its price (2026-11-14), each from a free source that has it:
 *
 *   - token info: GeckoTerminal `/tokens/:mint/info` — links (website, X, Telegram, Discord), description, holder count
 *     and how concentrated the holders are, the developer's holding, mint and freeze authority, launchpad progress;
 *   - recent trades and the busiest traders among them: GeckoTerminal `/pools/:pool/trades`, its last 300 trades of
 *     the last day, so "top traders" is said as exactly that window and nothing longer;
 *   - top holders: the chain itself, `getTokenLargestAccounts` and each account's owner, on the mainnet RPC.
 *
 * Every figure is the source's; a field the source leaves empty stays null.
 */
import { PublicKey, type ParsedAccountData } from '@solana/web3.js';
import { MemeError, cached, cachedOrLast, connection, json, mintKey, numberOrNull } from './shared.js';

const BASE = 'https://api.geckoterminal.com/api/v2/networks/solana';

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}
function httpsUrl(v: unknown): string | null {
  const s = str(v);
  return s && /^https:\/\/[^\s]+$/i.test(s) ? s : null;
}
/** A handle as GeckoTerminal stores it (no @, no URL), or null for anything else. */
function handle(v: unknown): string | null {
  const s = str(v)?.replace(/^@/, '');
  return s && /^[A-Za-z0-9_]{1,64}$/.test(s) ? s : null;
}

export type TokenInfo = {
  mint: string;
  /** The token's logo as GeckoTerminal serves it (https only), or null. */
  image: string | null;
  description: string | null;
  links: { kind: 'website' | 'x' | 'telegram' | 'discord' | 'farcaster'; url: string; label: string }[];
  holders: {
    count: number | null;
    top10Pct: number | null;
    next10Pct: number | null;
    next20Pct: number | null;
    restPct: number | null;
    updatedAt: string | null;
  } | null;
  developer: { address: string | null; holdingPct: number | null };
  mintAuthority: 'revoked' | 'active' | null;
  freezeAuthority: 'revoked' | 'active' | null;
  honeypot: 'yes' | 'no' | 'unknown';
  score: number | null;
  verified: boolean;
  categories: string[];
  launchpad: { graduationPct: number | null; completed: boolean; completedAt: string | null } | null;
  source: 'GeckoTerminal token info';
  observedAt: string;
};

function authority(v: unknown): TokenInfo['mintAuthority'] {
  return v === 'no' ? 'revoked' : v === 'yes' ? 'active' : null;
}

export function parseTokenInfo(mint: string, a: Record<string, unknown>): Omit<TokenInfo, 'observedAt'> {
  const links: TokenInfo['links'] = [];
  for (const w of Array.isArray(a.websites) ? a.websites : []) {
    const url = httpsUrl(w);
    if (url) links.push({ kind: 'website', url, label: new URL(url).hostname.replace(/^www\./, '') });
  }
  const x = handle(a.twitter_handle);
  if (x) links.push({ kind: 'x', url: `https://x.com/${x}`, label: `@${x}` });
  const tg = handle(a.telegram_handle);
  if (tg) links.push({ kind: 'telegram', url: `https://t.me/${tg}`, label: `t.me/${tg}` });
  const discord = httpsUrl(a.discord_url);
  if (discord) links.push({ kind: 'discord', url: discord, label: 'Discord' });
  const farcaster = httpsUrl(a.farcaster_url);
  if (farcaster) links.push({ kind: 'farcaster', url: farcaster, label: 'Farcaster' });

  const h = (a.holders ?? null) as { count?: unknown; distribution_percentage?: Record<string, unknown>; last_updated?: unknown } | null;
  const dist = h?.distribution_percentage ?? {};
  const lp = (a.launchpad_details ?? null) as Record<string, unknown> | null;
  const honeypot = a.is_honeypot === 'yes' || a.is_honeypot === true ? 'yes' : a.is_honeypot === 'no' || a.is_honeypot === false ? 'no' : 'unknown';
  return {
    mint,
    image: httpsUrl(a.image_url),
    description: str(a.description)?.slice(0, 600) ?? null,
    links,
    holders: h
      ? {
          count: numberOrNull(h.count),
          top10Pct: numberOrNull(dist.top_10),
          next10Pct: numberOrNull(dist['11_20']),
          next20Pct: numberOrNull(dist['21_40']),
          restPct: numberOrNull(dist.rest),
          updatedAt: str(h.last_updated),
        }
      : null,
    developer: { address: str(a.developer_address), holdingPct: numberOrNull(a.developer_holding_percentage) },
    mintAuthority: authority(a.mint_authority),
    freezeAuthority: authority(a.freeze_authority),
    honeypot,
    score: numberOrNull(a.gt_score),
    verified: a.gt_verified === true,
    categories: Array.isArray(a.categories) ? a.categories.filter((c): c is string => typeof c === 'string').slice(0, 6) : [],
    launchpad: lp
      ? {
          graduationPct: numberOrNull(lp.graduation_percentage),
          completed: lp.completed === true,
          completedAt: str(lp.completed_at),
        }
      : null,
    source: 'GeckoTerminal token info',
  };
}

/** Held ten minutes: links and holder counts move slowly, and GeckoTerminal's minute budget is small. */
export function tokenInfo(mint: string): Promise<TokenInfo> {
  mintKey(mint);
  return cachedOrLast(`gecko:info:${mint}`, 10 * 60_000, 60 * 60_000, async () => {
    const doc = await json<{ data?: { attributes?: Record<string, unknown> } }>(`${BASE}/tokens/${mint}/info`, 'GeckoTerminal');
    const a = doc?.data?.attributes;
    if (!a) throw new MemeError('GeckoTerminal malformed token info');
    return { ...parseTokenInfo(mint, a), observedAt: new Date().toISOString() };
  });
}

export type PoolTrade = {
  at: string;
  side: 'buy' | 'sell';
  usd: number | null;
  tokenAmount: number | null;
  priceUsd: number | null;
  trader: string;
  tx: string;
};
export type TopTrader = { trader: string; buys: number; sells: number; boughtUsd: number; soldUsd: number; netUsd: number };
export type PoolTrades = {
  pool: string;
  trades: PoolTrade[];
  /** The busiest traders in `trades`, by USD traded. Covers only those trades, which `window` states. */
  topTraders: TopTrader[];
  window: { trades: number; from: string | null; to: string | null };
  source: 'GeckoTerminal pool trades (last 300 in 24h)';
  observedAt: string;
};

export function parseTrades(list: unknown[]): PoolTrade[] {
  const out: PoolTrade[] = [];
  for (const raw of list) {
    const a = (raw as { attributes?: Record<string, unknown> })?.attributes;
    if (!a) continue;
    const side = a.kind === 'buy' ? 'buy' : a.kind === 'sell' ? 'sell' : null;
    const trader = str(a.tx_from_address);
    const tx = str(a.tx_hash);
    const at = str(a.block_timestamp);
    if (!side || !trader || !tx || !at || a.is_anomalous === true) continue;
    out.push({
      at,
      side,
      usd: numberOrNull(a.volume_in_usd),
      // A buy receives the pool's base token; a sell gives it.
      tokenAmount: numberOrNull(side === 'buy' ? a.to_token_amount : a.from_token_amount),
      priceUsd: numberOrNull(side === 'buy' ? a.price_to_in_usd : a.price_from_in_usd),
      trader,
      tx,
    });
  }
  return out.sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
}

export function topTraders(trades: readonly PoolTrade[], limit = 10): TopTrader[] {
  const by = new Map<string, TopTrader>();
  for (const t of trades) {
    const r = by.get(t.trader) ?? { trader: t.trader, buys: 0, sells: 0, boughtUsd: 0, soldUsd: 0, netUsd: 0 };
    if (t.side === 'buy') {
      r.buys += 1;
      r.boughtUsd += t.usd ?? 0;
    } else {
      r.sells += 1;
      r.soldUsd += t.usd ?? 0;
    }
    r.netUsd = r.soldUsd - r.boughtUsd;
    by.set(t.trader, r);
  }
  return [...by.values()].sort((a, b) => b.boughtUsd + b.soldUsd - (a.boughtUsd + a.soldUsd)).slice(0, limit);
}

/** Held thirty seconds: a trade tape a few seconds behind is still the tape. */
export function poolTrades(pool: string): Promise<PoolTrades> {
  mintKey(pool);
  return cachedOrLast(`gecko:trades:${pool}`, 45_000, 10 * 60_000, async () => {
    const doc = await json<{ data?: unknown }>(`${BASE}/pools/${pool}/trades`, 'GeckoTerminal');
    if (!Array.isArray(doc?.data)) throw new MemeError('GeckoTerminal malformed trades');
    const trades = parseTrades(doc.data);
    return {
      pool,
      trades: trades.slice(0, 100),
      topTraders: topTraders(trades),
      window: { trades: trades.length, from: trades.at(-1)?.at ?? null, to: trades[0]?.at ?? null },
      source: 'GeckoTerminal pool trades (last 300 in 24h)' as const,
      observedAt: new Date().toISOString(),
    };
  });
}

export type TopHolders = {
  mint: string;
  supply: number | null;
  holders: { account: string; owner: string | null; amount: number; pct: number | null }[];
  source: 'Solana RPC getTokenLargestAccounts';
  observedAt: string;
};

/** The 20 largest token accounts and who owns each, from the chain. Held two minutes. */
export function topHolders(mint: string): Promise<TopHolders> {
  const key = mintKey(mint);
  return cached(`chain:holders:${mint}`, 120_000, async () => {
    const conn = await connection();
    let largest: Awaited<ReturnType<typeof conn.getTokenLargestAccounts>>;
    let supply: Awaited<ReturnType<typeof conn.getTokenSupply>>;
    try {
      [largest, supply] = await Promise.all([conn.getTokenLargestAccounts(key), conn.getTokenSupply(key)]);
    } catch (e) {
      if (e instanceof MemeError) throw e;
      const limited = /429|Too many requests/i.test(e instanceof Error ? e.message : String(e));
      throw new MemeError(
        limited
          ? 'The mainnet RPC refused getTokenLargestAccounts (HTTP 429); the public endpoint limits it, so set MEMES_RPC to an RPC provider that serves it'
          : 'Mainnet RPC could not list the largest holders',
        limited ? 409 : 502,
      );
    }
    const accounts = largest.value.map((a) => a.address);
    const parsed = accounts.length
      ? await conn.getMultipleParsedAccounts(accounts).catch(() => ({ value: [] as null[] }))
      : { value: [] };
    const total = supply.value.uiAmount;
    return {
      mint,
      supply: total,
      holders: largest.value.map((a, i) => {
        const data = parsed.value[i]?.data as ParsedAccountData | undefined;
        const owner = (data?.parsed as { info?: { owner?: unknown } } | undefined)?.info?.owner;
        const amount = a.uiAmount ?? 0;
        return {
          account: a.address.toBase58(),
          owner: typeof owner === 'string' && owner.length >= 32 ? new PublicKey(owner).toBase58() : null,
          amount,
          pct: total && total > 0 ? (amount / total) * 100 : null,
        };
      }),
      source: 'Solana RPC getTokenLargestAccounts' as const,
      observedAt: new Date().toISOString(),
    };
  });
}
