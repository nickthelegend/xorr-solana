// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Radar watchlist alerts (2026-12-07): saved tokens checked against CoinGecko, three rules.
 *
 *   volume     the top Solana pool's last-hour volume is at least 3× its 24h hourly pace, and at least $5,000
 *   liquidity  the token's onchain liquidity is down 20% or more since it was saved (the browser sends that baseline)
 *   ath        CoinGecko's price is within 1% of its all-time high, or the high was set in the last 24 hours
 *
 * Reads: `/coins/markets?ids=` (price, ATH) and `/onchain/networks/solana/tokens/multi/` (pools, liquidity, volume),
 * one of each per check whatever the list's length, cached for minutes. The browser checks while Radar is open and
 * raises a notification; Telegram (telegram.ts) runs the same check on the server for a linked chat.
 */
import { CoinGeckoError, marketsFor, onchainTokens, radarSource, solanaCoinIndex } from './coingecko.js';

export type AlertRule = 'volume' | 'liquidity' | 'ath';
export const ALERT_RULES: AlertRule[] = ['volume', 'liquidity', 'ath'];
export type WatchItem = { mint: string; liquidityAtSave?: number | null; rules?: AlertRule[] };
export type Alert = { rule: AlertRule; text: string };
export type WatchState = {
  mint: string;
  coinId: string | null;
  symbol: string;
  name: string;
  imageUrl: string | null;
  priceUsd: number | null;
  change1hPct: number | null;
  change24hPct: number | null;
  liquidityUsd: number | null;
  volumeH1Usd: number | null;
  volume24hUsd: number | null;
  athUsd: number | null;
  athDate: string | null;
  athChangePct: number | null;
  alerts: Alert[];
};
export type WatchCheck = { at: string; source: ReturnType<typeof radarSource>; items: WatchState[] };

const VOLUME_MULTIPLE = 3;
const VOLUME_FLOOR_USD = 5_000;
const LIQUIDITY_DROP_PCT = 20;
const ATH_WITHIN_PCT = 1;
const DAY = 86_400_000;

const usd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)}m` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : n >= 1 ? `$${n.toFixed(2)}` : `$${n.toPrecision(3)}`);

/** The rules that fire for one token now. Pure, so it is tested on its own. */
export function fired(s: Omit<WatchState, 'alerts'>, item: WatchItem, now = Date.now()): Alert[] {
  const rules = new Set(item.rules?.length ? item.rules : ALERT_RULES);
  const out: Alert[] = [];
  if (rules.has('volume') && s.volumeH1Usd != null && s.volume24hUsd != null && s.volume24hUsd > 0) {
    const pace = s.volume24hUsd / 24;
    const multiple = s.volumeH1Usd / pace;
    if (s.volumeH1Usd >= VOLUME_FLOOR_USD && multiple >= VOLUME_MULTIPLE) out.push({ rule: 'volume', text: `${s.symbol} volume spike: ${usd(s.volumeH1Usd)} in the last hour, ${multiple.toFixed(1)}× its 24h pace` });
  }
  if (rules.has('liquidity') && s.liquidityUsd != null && item.liquidityAtSave && item.liquidityAtSave > 0) {
    const drop = (1 - s.liquidityUsd / item.liquidityAtSave) * 100;
    if (drop >= LIQUIDITY_DROP_PCT) out.push({ rule: 'liquidity', text: `${s.symbol} liquidity down ${drop.toFixed(0)}%: ${usd(s.liquidityUsd)}, from ${usd(item.liquidityAtSave)} when saved` });
  }
  if (rules.has('ath') && s.athUsd != null) {
    const recent = s.athDate != null && now - Date.parse(s.athDate) < DAY;
    const near = s.athChangePct != null && s.athChangePct >= -ATH_WITHIN_PCT;
    if (recent || near) out.push({ rule: 'ath', text: `${s.symbol} at an all-time high on CoinGecko: ${usd(s.athUsd)}` });
  }
  return out;
}

/** Check up to 20 saved tokens. */
export async function checkWatchlist(items: WatchItem[], now = Date.now()): Promise<WatchCheck> {
  const list = items.slice(0, 20);
  const index = await solanaCoinIndex();
  const ids = list.map((i) => index.byMint.get(i.mint)).filter((x): x is string => Boolean(x));
  if (!ids.length && list.length) throw new CoinGeckoError('CoinGecko lists none of these Solana tokens', 404);
  const markets = new Map((await marketsFor(ids)).map((m) => [m.id, m]));
  const chain = await onchainTokens(list.map((i) => i.mint));
  const states = list.map((item): WatchState => {
    const coinId = index.byMint.get(item.mint) ?? null;
    const m = coinId ? markets.get(coinId) : undefined;
    const c = chain.get(item.mint);
    const top = c?.pools.slice().sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0))[0];
    const base = {
      mint: item.mint,
      coinId,
      symbol: (m?.symbol ?? '?').toUpperCase(),
      name: m?.name ?? item.mint,
      imageUrl: m?.image ?? c?.imageUrl ?? null,
      priceUsd: m?.current_price ?? c?.priceUsd ?? null,
      change1hPct: m?.price_change_percentage_1h_in_currency ?? null,
      change24hPct: m?.price_change_percentage_24h_in_currency ?? null,
      liquidityUsd: c?.liquidityUsd ?? null,
      volumeH1Usd: top?.volumeH1Usd ?? null,
      volume24hUsd: top?.volume24hUsd ?? null,
      athUsd: m?.ath ?? null,
      athDate: m?.ath_date ?? null,
      athChangePct: m?.ath_change_percentage ?? null,
    };
    return { ...base, alerts: fired(base, item, now) };
  });
  return { at: new Date(now).toISOString(), source: radarSource(), items: states };
}
