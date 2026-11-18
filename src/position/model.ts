/**
 * One position, read the way an exchange's position page reads it (2026-11-19, after Clashy's trade page): its side and
 * leverage, its profit and ROI, the price it was opened at and the live or exit price, size, margin, liquidation, when
 * it opened and how long it has been held.
 *
 * Two sources, one shape:
 *   - a venue's own position read (`/perps/<venue>/positions?owner=`), the person's or any public wallet's: open, live;
 *   - one of the person's booked fills (`/trade/fills/<signature>`): what that transaction did.
 *
 * Venues report different fields, so every figure here is either one the venue gave or arithmetic on two it gave (a
 * mark from the entry and the P&L, a leverage from size over margin). A figure nothing gave stays null and the page
 * says so; nothing is filled in from a guess. Pure, so it is tested on Node.
 */
import type { Fill } from '@/data/me';

/** A position row as any of the perps venues answers it; every field past market and side is optional. */
export type RawVenuePosition = {
  market: string;
  side: string;
  position?: string;
  publicKey?: string;
  positionPubkey?: string;
  traderPdaIndex?: number;
  subaccountIndex?: number;
  baseUnits?: number | null;
  sizeUsd?: number | null;
  notionalUsd?: number | null;
  entryPrice?: number | null;
  markPrice?: number | null;
  liquidationPrice?: number | null;
  unrealizedPnlUsd?: number | null;
  collateralUsd?: number | null;
  marginUsd?: number | null;
  leverage?: number | null;
  totalFeesUsd?: number | null;
  openedAt?: number | null;
  isolated?: boolean;
};

export type PositionView = {
  source: 'venue' | 'fill';
  venue: string;
  market: string;
  /** The base asset, "SOL" for SOL-PERP: what the candles are read for. */
  base: string;
  /** Null for a spot fill (a stock or meme bought or sold), which has no side. */
  side: 'long' | 'short' | null;
  status: 'open' | 'closed' | 'filled';
  entry: number | null;
  exit: number | null;
  mark: number | null;
  liq: number | null;
  units: number | null;
  sizeUsd: number | null;
  marginUsd: number | null;
  leverage: number | null;
  /** Cross margin: the whole account backs the position, so it has no margin or leverage of its own. */
  cross: boolean;
  pnlUsd: number | null;
  feesUsd: number | null;
  openedAt: number | null;
  closedAt: number | null;
  /** A booked fill's transaction, for its receipt. */
  signature?: string;
  /** The account to close from, where the venue names one. */
  position?: string;
  traderPdaIndex?: number;
  subaccountIndex?: number;
};

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const positive = (v: unknown): number | null => {
  const n = num(v);
  return n != null && n > 0 ? n : null;
};

export const baseOf = (market: string) => market.replace(/[-/].*$/, '').toUpperCase();

export function sideOf(side: string): 'long' | 'short' | null {
  const s = side.toLowerCase();
  return s === 'long' || s === 'bid' || s === 'buy' ? 'long' : s === 'short' || s === 'ask' ? 'short' : null;
}

/** A venue's open position, in the page's shape. */
export function fromVenue(venue: string, r: RawVenuePosition): PositionView {
  const side = sideOf(r.side);
  const dir = side === 'short' ? -1 : 1;
  const entry = positive(r.entryPrice);
  const pnl = num(r.unrealizedPnlUsd);
  let units = positive(r.baseUnits);
  const sizeGiven = positive(r.sizeUsd) ?? positive(r.notionalUsd);
  if (units == null && sizeGiven != null && entry != null) units = sizeGiven / entry;
  // The mark the venue quoted, or the one its P&L was taken at: entry plus the P&L per unit, in the position's direction.
  const mark = positive(r.markPrice) ?? (entry != null && units != null && pnl != null ? entry + pnl / (units * dir) : null);
  const sizeUsd = sizeGiven ?? (units != null && (mark ?? entry) != null ? units * (mark ?? entry)! : null);
  const marginUsd = positive(r.collateralUsd) ?? positive(r.marginUsd);
  const cross = r.isolated === false && marginUsd == null;
  const leverage = positive(r.leverage) ?? (marginUsd != null && sizeUsd != null ? sizeUsd / marginUsd : null);
  return {
    source: 'venue',
    venue,
    market: r.market,
    base: baseOf(r.market),
    side,
    status: 'open',
    entry,
    exit: null,
    mark,
    liq: positive(r.liquidationPrice),
    units,
    sizeUsd,
    marginUsd,
    leverage,
    cross,
    pnlUsd: pnl,
    feesUsd: num(r.totalFeesUsd),
    openedAt: positive(r.openedAt),
    closedAt: null,
    position: r.positionPubkey ?? r.position ?? r.publicKey,
    traderPdaIndex: r.traderPdaIndex,
    subaccountIndex: r.subaccountIndex,
  };
}

/**
 * One booked fill. A perp open is the position as that transaction opened it; a close is its exit; a spot buy or sale
 * has no side. The profit of a single fill is not recorded (a perp's entry and P&L live in the venue's account), so it
 * stays null here and the page shows what the fill moved instead.
 */
export function fromFill(f: Fill): PositionView {
  const at = Date.parse(f.landedAt);
  const perp = f.kind === 'perps';
  const side = perp ? sideOf(f.side) : null;
  const closing = f.side === 'close';
  const usd = f.notionalUnit === 'USD' ? num(f.notional) : null;
  const margin = perp && f.amountUnit !== '%' ? positive(Number(f.amount)) : null;
  return {
    source: 'fill',
    venue: f.venue,
    market: f.market,
    base: baseOf(f.market),
    side,
    status: closing ? 'closed' : 'filled',
    entry: closing ? null : positive(f.priceUnit === 'USD' ? f.price : null),
    exit: closing ? positive(f.priceUnit === 'USD' ? f.price : null) : null,
    mark: null,
    liq: null,
    units: positive(f.units),
    sizeUsd: usd ?? (margin != null && f.leverage ? margin * f.leverage : null),
    marginUsd: margin,
    leverage: positive(f.leverage),
    cross: false,
    pnlUsd: null,
    feesUsd: null,
    openedAt: closing || !Number.isFinite(at) ? null : at,
    closedAt: closing && Number.isFinite(at) ? at : null,
    signature: f.signature,
  };
}

/**
 * Profit over what was put in, as a percent: on the margin where the position has one, else on its size (a cross
 * position, which the page labels "on size"). Null when there is nothing to divide by.
 */
export function roiOf(v: Pick<PositionView, 'pnlUsd' | 'marginUsd' | 'sizeUsd'>): { pct: number; basis: 'margin' | 'size' } | null {
  if (v.pnlUsd == null) return null;
  if (v.marginUsd) return { pct: (v.pnlUsd / v.marginUsd) * 100, basis: 'margin' };
  // The size now includes the P&L; what was put at risk is the size it opened at.
  const opened = v.sizeUsd != null ? v.sizeUsd - v.pnlUsd : null;
  return opened && opened > 0 ? { pct: (v.pnlUsd / opened) * 100, basis: 'size' } : null;
}

/** "3 min", "5h 04m", "183d 2h". */
export function heldFor(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 1) return 'under a minute';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${String(m % 60).padStart(2, '0')}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

/** The candle feed's day windows (`/market/ohlc?days=`); the smallest that covers the hold with a margin either side. */
const WINDOWS = [1, 7, 30, 90, 180, 365] as const;
export function chartDays(openedAt: number | null, closedAt: number | null, now: number): number {
  if (openedAt == null) return 7;
  const span = Math.max((closedAt ?? now) - openedAt, 3_600_000);
  const need = (now - openedAt + span * 0.15) / 86_400_000;
  return WINDOWS.find((d) => d >= need) ?? 365;
}

export type OhlcRow = [t: number, o: number, h: number, l: number, c: number];

/** The candles around the hold: from a little before it opened to a little after it closed (or now). */
export function holdWindow(rows: readonly OhlcRow[], openedAt: number | null, closedAt: number | null, now: number): OhlcRow[] {
  const clean = rows.filter((r) => r.length >= 5 && r.slice(0, 5).every(Number.isFinite)).sort((a, b) => a[0] - b[0]);
  if (openedAt == null || clean.length < 3) return clean;
  const end = closedAt ?? now;
  const pad = Math.max((end - openedAt) * 0.12, 3 * ((clean[1]![0] - clean[0]![0]) || 3_600_000));
  const kept = clean.filter((r) => r[0] >= openedAt - pad && r[0] <= end + pad);
  return kept.length >= 3 ? kept : clean;
}
