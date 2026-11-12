/**
 * Where the money sits, by asset class (2026-11-13): stocks, memes, prediction shares, perps, cash and SOL, each read
 * where it lives and valued at a live price.
 *
 *   - Cash and stocks: the chain balance (`/wallet/balance`), xStocks at their Jupiter price.
 *   - SOL: the wallet's SOL at the live SOL perp mark. The balance total leaves SOL out (it pays fees), so it is shown
 *     beside the total rather than inside it.
 *   - Memes: every meme you bought through XORR or starred, its token account read on the chain, at its pool price.
 *   - Predictions: XORR Markets shares at the market's current odds.
 *   - Perps: the venues report a position's P&L but not its margin, so perps carry their unrealised P&L and no value.
 *
 * A class whose read failed says so, and its share is left out of the total rather than counted as zero.
 */
import { useMemo } from 'react';
import { repos } from '@/data';
import { useAsync } from '@/data/useAsync';
import { useCachedAsync } from '@/data/cache';
import { me } from '@/data/me';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { usePositionBook } from '@/trade/Positions';
import { useStore } from '@/state/store';
import { useWatchlist } from '@/watch/watchlist';
import { setupRequired } from '@/ui';

export type ClassKey = 'cash' | 'stocks' | 'memes' | 'predictions' | 'sol' | 'perps';
export type AssetClass = {
  key: ClassKey;
  label: string;
  /** Live value in dollars; null when the class is not valued (perps) or its read failed. */
  value: number | null;
  /** Unrealised P&L the venue reports, for perps. */
  pnl?: number | null;
  count: number;
  note?: string;
  error?: Error;
};

export function useAllocation() {
  const address = useStore((s) => s.wallet?.address);
  const balance = useAsync(() => repos.portfolio.balance(), [address]);
  const perpsList = useCachedAsync('perps:palette', () => shellApi.allPerps(), []);
  const fills = useAsync(() => me.fills(), [address]);
  const starred = useWatchlist((s) => s.items);
  const { state: perpBook } = usePositionBook({ kind: 'perps' });
  const { state: predBook } = usePositionBook({ kind: 'predict', source: 'pmamm' });
  const predMarkets = useCachedAsync('predict:pmamm:markets', () => shellApi.predictions(), []);

  const mints = useMemo(() => {
    const set = new Set<string>();
    for (const f of fills.data?.fills ?? []) if (f.kind === 'memes') set.add(f.market);
    for (const w of starred) if (w.kind === 'memes') set.add(w.market);
    return [...set].slice(0, 12);
  }, [fills.data, starred]);
  const memeHoldings = useAsync(async () => {
    const rows = await Promise.all(
      mints.map(async (mint) => {
        const b = await memes.balance(mint);
        const units = Number(b.balanceRaw) / 10 ** b.decimals;
        if (!units) return null;
        const page = await memes.token(mint).catch(() => null);
        const px = page?.market?.priceUsd ?? null;
        return { mint, symbol: page?.market?.symbol ?? `${mint.slice(0, 4)}…`, units, usd: px == null ? null : units * px };
      }),
    );
    return rows.filter((r): r is NonNullable<typeof r> => r != null);
  }, [mints.join(',')]);

  const classes = useMemo<AssetClass[]>(() => {
    const b = balance.data;
    const holdings = b?.holdings ?? [];
    const stocks = holdings.filter((h) => !['USDC', 'SOL'].includes(h.symbol) && h.units > 0);
    const solUnits = holdings.find((h) => h.symbol === 'SOL')?.units ?? 0;
    const solMark =
      perpsList.data?.rows.find(({ row }) => /^SOL[-/]/.test(row.market))?.row.markPrice ?? null;
    const perps = perpBook.loading ? [] : (perpBook.data ?? []).flatMap((v) => v.positions);
    // A venue that is not set up on this deployment is not a failed read; one that did not answer is.
    const perpErr =
      perpBook.error ?? (perpBook.data ?? []).find((v) => v.error && !setupRequired(v.error))?.error;
    const preds = predBook.loading ? [] : (predBook.data ?? []).flatMap((v) => v.positions);
    const odds = new Map((predMarkets.data?.markets ?? []).map((m) => [m.market, m]));
    let predValue: number | null = 0;
    for (const p of preds) {
      const m = odds.get(p.asset.market);
      const yes = Number(/YES ([\d.]+)/.exec(p.detail)?.[1] ?? 0);
      const no = Number(/NO ([\d.]+)/.exec(p.detail)?.[1] ?? 0);
      if (!m) {
        predValue = null;
        break;
      }
      predValue += (yes * m.yesCents + no * m.noCents) / 100;
    }
    const memeRows = memeHoldings.data ?? [];
    const memeValue = memeRows.some((r) => r.usd == null) ? null : memeRows.reduce((s, r) => s + (r.usd ?? 0), 0);
    return [
      {
        key: 'cash',
        label: 'Cash',
        value: b ? b.cash + b.agents : null,
        count: 1,
        note: b && b.agents ? 'USDC, including your agent wallets' : 'USDC',
        error: balance.error,
      },
      {
        key: 'stocks',
        label: 'Stocks',
        value: b ? stocks.reduce((s, h) => s + (Number.isFinite(h.usd) ? h.usd : 0), 0) : null,
        count: stocks.length,
        note: 'xStocks at their Jupiter price',
        error: balance.error,
      },
      {
        key: 'memes',
        label: 'Memes',
        value: memeHoldings.error ? null : memeValue,
        count: memeRows.length,
        note: memeValue == null && memeRows.length ? 'A meme here has no pool price' : 'Memes you bought or starred, at pool price',
        error: memeHoldings.error,
      },
      {
        key: 'predictions',
        label: 'Predictions',
        value: predBook.error || predMarkets.error ? null : predValue,
        count: preds.length,
        note: predValue == null ? 'A market’s odds could not be read' : 'XORR Markets shares at today’s odds',
        error: predBook.error ?? predMarkets.error,
      },
      {
        key: 'sol',
        label: 'SOL',
        value: solMark == null ? null : solUnits * solMark,
        count: solUnits > 0 ? 1 : 0,
        note: 'Pays network fees; outside the balance total',
        error: balance.error ?? perpsList.error,
      },
      {
        key: 'perps',
        label: 'Perps',
        value: null,
        pnl: perps.length ? perps.reduce((s, p) => s + (p.pnl ?? 0), 0) : null,
        count: perps.length,
        note: 'Venues report P&L, not margin, so perps are not valued here',
        error: perpErr,
      },
    ];
  }, [balance.data, balance.error, perpsList.data, perpsList.error, perpBook, predBook, predMarkets.data, predMarkets.error, memeHoldings.data, memeHoldings.error]);

  const valued = classes.filter((c) => c.value != null && c.value > 0);
  const total = valued.reduce((s, c) => s + c.value!, 0);
  const loading = balance.loading || fills.loading || memeHoldings.loading || perpBook.loading || predBook.loading;
  return { classes, total, loading, fills, balance };
}
