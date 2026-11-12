/**
 * The signed-in person's own records (2026-11-13): trade history and receipts, the watchlist, and the counts the Home
 * checklist completes from. Every path needs a session (`server/src/routes/me.ts`).
 */
import { api } from './api';

export type Fill = {
  signature: string;
  kind: 'stocks' | 'memes' | 'perps' | 'predict';
  market: string;
  venue: string;
  side: string;
  /** What the order asked for, in `amountUnit`: USDC for a stock buy, shares for a sale, SOL for a meme buy, % for a meme sale. */
  amount: string;
  amountUnit: string;
  leverage: number | null;
  /** Read from the confirmed transaction's balance changes; null when it could not be read or the venue keeps it. */
  units: number | null;
  price: number | null;
  priceUnit: 'USD' | 'SOL' | null;
  notional: number | null;
  notionalUnit: 'USD' | 'SOL' | null;
  xorrFee: { bps: number; display: string | null } | null;
  networkFeeSol: number | null;
  slot: number;
  landedAt: string;
  solscan: string;
};

export type Checklist = {
  hasWallet: boolean;
  trades: number;
  copies: number;
  crews: number;
  devices: number;
  alerts: number;
};

export type WatchKind = 'stocks' | 'memes' | 'perps';
export type WatchItem = { kind: WatchKind; market: string; venue: string; name: string };

export const me = {
  fills: (before?: string) =>
    api.get<{ fills: Fill[] }>(`/trade/fills?limit=100${before ? `&before=${encodeURIComponent(before)}` : ''}`),
  fill: (signature: string) => api.get<Fill>(`/trade/fills/${encodeURIComponent(signature)}`),
  checklist: () => api.get<Checklist>('/me/checklist'),
  watchlist: () => api.get<{ items: WatchItem[] }>('/watchlist/items'),
  saveWatchlist: (items: WatchItem[]) => api.put<{ items: WatchItem[] }>('/watchlist/items', { items }),
};

/** "Bought", "Sold", "Opened long" — a fill's side in a word or two. */
export function fillVerb(f: Pick<Fill, 'kind' | 'side'>): string {
  switch (f.side) {
    case 'buy':
      return 'Bought';
    case 'sell':
      return 'Sold';
    case 'long':
      return 'Opened long';
    case 'short':
      return 'Opened short';
    case 'close':
      return 'Closed';
    case 'tpsl':
      return 'Set TP/SL';
    case 'yes':
      return 'Bought Yes';
    case 'no':
      return 'Bought No';
    case 'claim':
      return 'Claimed';
    default:
      return f.side;
  }
}
