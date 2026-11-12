/**
 * Cost basis and realised P&L from your own fills (2026-11-13), at average cost.
 *
 * Every booked fill carries the units and the money the confirmed transaction moved (`server/src/trade/fills.ts`), so a
 * stock's or a meme's basis can be kept from them: a buy adds units at what was paid, a sale takes units off at the
 * average and books the difference as realised. Stocks are kept in dollars and memes in SOL, each in the unit it was
 * paid in, never converted at a price the fill did not use.
 *
 * Two honest limits. A sale of more units than these fills bought (a holding that came from elsewhere, or a fill whose
 * transaction could not be read) marks the market's basis incomplete, and its realised figure leaves that part out. And
 * perps and prediction shares are not here: their entry lives in the venue's account, and the venue reports their P&L.
 */
import type { Fill } from '@/data/me';

export type Basis = {
  kind: 'stocks' | 'memes';
  market: string;
  unit: 'USD' | 'SOL';
  /** Units these fills leave held, and what they cost. */
  units: number;
  cost: number;
  /** Realised on sales, in `unit`. */
  realised: number;
  bought: number;
  sold: number;
  /** A sale or a fill these figures could not account for. */
  incomplete: boolean;
};

export function basisFromFills(fills: readonly Fill[]): Basis[] {
  const by = new Map<string, Basis>();
  const ordered = fills.slice().sort((a, b) => a.landedAt.localeCompare(b.landedAt) || a.slot - b.slot);
  for (const f of ordered) {
    if (f.kind !== 'stocks' && f.kind !== 'memes') continue;
    const key = `${f.kind}:${f.market}`;
    const b =
      by.get(key) ??
      ({
        kind: f.kind,
        market: f.market,
        unit: f.kind === 'stocks' ? 'USD' : 'SOL',
        units: 0,
        cost: 0,
        realised: 0,
        bought: 0,
        sold: 0,
        incomplete: false,
      } satisfies Basis);
    by.set(key, b);
    if (f.units == null || f.notional == null || f.notionalUnit !== b.unit) {
      b.incomplete = true;
      continue;
    }
    if (f.side === 'buy') {
      b.units += f.units;
      b.cost += f.notional;
      b.bought += f.units;
    } else if (f.side === 'sell') {
      b.sold += f.units;
      const covered = Math.min(f.units, b.units);
      if (covered < f.units - 1e-12) b.incomplete = true;
      const avg = b.units > 0 ? b.cost / b.units : 0;
      // Only the part these fills bought has a known cost; its share of the proceeds is what is realised.
      const proceeds = f.units > 0 ? f.notional * (covered / f.units) : 0;
      b.realised += proceeds - avg * covered;
      b.cost -= avg * covered;
      b.units -= covered;
      if (b.units < 1e-12) {
        b.units = 0;
        b.cost = 0;
      }
    }
  }
  return [...by.values()];
}

/** Realised P&L in dollars across stocks, and in SOL across memes, with whether any market's figure is incomplete. */
export function realisedTotals(bases: readonly Basis[]) {
  const usd = bases.filter((b) => b.unit === 'USD');
  const sol = bases.filter((b) => b.unit === 'SOL');
  return {
    usd: usd.reduce((s, b) => s + b.realised, 0),
    sol: sol.reduce((s, b) => s + b.realised, 0),
    anyUsd: usd.some((b) => b.sold > 0),
    anySol: sol.some((b) => b.sold > 0),
    incomplete: bases.some((b) => b.incomplete),
  };
}

/**
 * Unrealised on a stock held now: its value at the live price against the cost of the units these fills bought.
 * Null when the chain holds more than the fills account for — part of the holding has no known cost.
 */
export function unrealised(b: Basis | undefined, heldUnits: number, valueUsd: number | null): number | null {
  if (!b || b.unit !== 'USD' || valueUsd == null || b.units <= 0) return null;
  if (heldUnits > b.units * 1.0001) return null;
  // Held fewer than bought (sent away, say): the held units at the fills' average cost.
  const cost = heldUnits < b.units ? (b.cost / b.units) * heldUnits : b.cost;
  return valueUsd - cost;
}
